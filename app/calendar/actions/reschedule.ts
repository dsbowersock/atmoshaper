import "server-only"

import { randomUUID } from "node:crypto"
import { revalidatePath } from "next/cache"
import { after } from "next/server"
import { Prisma } from "@prisma/client"
import { captureWaitlistCalendarBlockRelease, captureWaitlistCancellationRelease, queueWaitlistCapacityRelease } from "@/lib/booking-waitlist-openings"
import { dispatchWaitlistCancellationReleases } from "@/lib/booking-waitlist-mail"
import { prisma } from "@/lib/prisma"
import { dateValue } from "@/lib/calendar"
import { assertCalendarDatabaseReady } from "@/lib/calendar-readiness"
import { pushCalendarEventToGoogleBestEffort } from "@/lib/calendar-sync-service"
import { canRescheduleCalendarEvent } from "@/lib/calendar-workspace"
import { classAttendanceWindow, countClassSeatCommitments, lockClassEnrollment } from "@/lib/class-booking"
import { resolveClassLocalStart } from "@/lib/class-recurrence"
import { fixedLocationAvailability, fixedLocationHours } from "@/lib/fixed-practice-locations"
import {
  assertNoCalendarEventConflict,
  assertNoResourceWindowConflict,
  assertProviderAvailability,
  lockAppointmentSchedulingRows,
} from "./availability"
import { writeCalendarAuditAndNotifications } from "./audit"
import { revalidateCalendarRoutes } from "./revalidation"
import {
  STAFF_ROLES,
  assertPracticeAccess,
  assertCalendarLocationChange,
  currentUserId,
  formOrObjectValue,
} from "./access"

export class CalendarRescheduleError extends Error {}

type CalendarActionDb = typeof prisma | Prisma.TransactionClient

const RESCHEDULE_EVENT_INCLUDE = {
  practice: { select: { slug: true, timezone: true } },
  resourceBookings: { select: { id: true, resourceId: true, startsAt: true, endsAt: true } },
  appointment: {
    include: {
      fixedLocation: { select: { timezone: true, weeklyHours: true } },
      practiceClient: { select: { userId: true } },
      bookingGroup: { select: { couplesBooking: true, successiveVisitOptionKey: true, concurrentPackageOptionKey: true, prepayment: { select: { state: true } } } },
      departures: { where: { state: { notIn: ["RESOLVED", "CANCELLED"] } }, select: { id: true }, take: 1 },
    },
  },
  personalBlock: true,
  class: true,
} satisfies Prisma.CalendarEventInclude

async function getRescheduleEvent(db: CalendarActionDb, eventId: string) {
  return db.calendarEvent.findUnique({
    where: { id: eventId },
    include: RESCHEDULE_EVENT_INCLUDE,
  })
}

function hasStaleRescheduleSnapshot(
  currentEvent: Awaited<ReturnType<typeof getRescheduleEvent>>,
  snapshot: NonNullable<Awaited<ReturnType<typeof getRescheduleEvent>>>,
) {
  if (!currentEvent) return true

  const roomSignature = (bookings: typeof snapshot.resourceBookings) =>
    JSON.stringify(bookings.map(({ id, resourceId, startsAt, endsAt }) => [id, resourceId, startsAt, endsAt]).sort())
  const currentRooms = roomSignature(currentEvent.resourceBookings)
  const snapshotRooms = roomSignature(snapshot.resourceBookings)

  return currentEvent.startsAt.getTime() !== snapshot.startsAt.getTime()
    || currentEvent.endsAt.getTime() !== snapshot.endsAt.getTime()
    || currentEvent.appointment?.fixedLocationId !== snapshot.appointment?.fixedLocationId
    || currentEvent.status !== snapshot.status
    || currentEvent.ownerUserId !== snapshot.ownerUserId
    || currentEvent.blocksAvailability !== snapshot.blocksAvailability
    || currentRooms !== snapshotRooms
}

/**
 * Reschedules an existing calendar event from FormData or an object payload.
 * Requires event id and start/end timestamps; optionally honors manual
 * outside-availability confirmation while preserving conflict checks, cascaded
 * child-record updates, sanitized audit writes, notifications, revalidation, and
 * a locked in-transaction editability recheck so stale drag submissions cannot
 * overwrite a concurrent cancel, ownership change, or earlier reschedule.
 * The recurring class roster passes its rendered reservation as an additional
 * stale-edit check and submits a local attendance start.
 */
export async function rescheduleCalendarEvent(
  input: FormData | Record<string, unknown>,
  classSession?: { expectedStartsAt: string; expectedEndsAt: string },
) {
  const userId = await currentUserId()
  await assertCalendarDatabaseReady()
  const eventId = formOrObjectValue(input, "eventId")
  const startsAtValue = formOrObjectValue(input, "startsAt")
  const endsAtValue = formOrObjectValue(input, "endsAt")
  const allowOutsideAvailability = ["true", "1", "on"].includes(formOrObjectValue(input, "allowOutsideAvailability"))

  if (!eventId || !startsAtValue || (!classSession && !endsAtValue)) {
    throw new CalendarRescheduleError("Choose a calendar event and valid start/end time.")
  }

  const event = await getRescheduleEvent(prisma, eventId)

  if (!event) {
    throw new CalendarRescheduleError("Choose a valid calendar event.")
  }

  const membership = await assertPracticeAccess(event.practiceId, userId, STAFF_ROLES)
  await assertCalendarLocationChange(prisma, event.practiceId, userId, event.appointment?.fixedLocationId ?? null)
  if (!canRescheduleCalendarEvent({ role: membership.role, actorUserId: userId, event })) {
    throw new CalendarRescheduleError("You do not have access to reschedule this event.")
  }
  if (!event.ownerUserId) {
    throw new CalendarRescheduleError("This event does not have a provider schedule owner.")
  }

  let startsAt: Date
  let endsAt: Date
  if (classSession) {
    if (!event.class?.seriesId) throw new CalendarRescheduleError("Choose a recurring class session.")
    if (event.startsAt.toISOString() !== classSession.expectedStartsAt || event.endsAt.toISOString() !== classSession.expectedEndsAt) {
      throw new CalendarRescheduleError("This session time changed. Reload the roster and try again.")
    }
    const newSessionStart = resolveClassLocalStart(startsAtValue, event.timezone)
    if (!newSessionStart) throw new CalendarRescheduleError("Choose a valid start time that occurs once in the practice time zone.")
    const offset = +newSessionStart - +classAttendanceWindow({ ...event.class, event }).startsAt
    startsAt = new Date(+event.startsAt + offset)
    endsAt = new Date(+event.endsAt + offset)
  } else {
    startsAt = dateValue(startsAtValue)
    endsAt = dateValue(endsAtValue)
  }
  if (endsAt <= startsAt) {
    throw new CalendarRescheduleError("Calendar event end time must be after start time.")
  }

  const snapshotOwnerUserId = event.ownerUserId
  const snapshotResourceIds = event.resourceBookings.map((booking) => booking.resourceId)

  const { rescheduledEvent, releaseId } = await prisma.$transaction(async (tx) => {
    await lockAppointmentSchedulingRows(tx, {
      practiceId: event.practiceId,
      therapistId: snapshotOwnerUserId,
      resourceIds: snapshotResourceIds,
      startsAt,
      endsAt,
      eventIds: [event.id],
      operator: { userId, roles: STAFF_ROLES },
    })

    const currentEvent = await getRescheduleEvent(tx, event.id)

    if (!currentEvent) {
      throw new CalendarRescheduleError("Choose a valid calendar event.")
    }
    await assertCalendarLocationChange(tx, currentEvent.practiceId, userId, currentEvent.appointment?.fixedLocationId ?? null)
    const prepayment = currentEvent.appointment?.bookingGroup?.prepayment
    if (prepayment?.state === "AWAITING_APPROVAL" || prepayment?.state === "AWAITING_PAYMENT") {
      throw new CalendarRescheduleError("Decline the pending booking before changing its time.")
    }
    // Until class changes have their own participant workflow, retain the booked time.
    if (currentEvent.class) {
      await lockClassEnrollment(tx, currentEvent.class.id, currentEvent.practiceId)
      if (await countClassSeatCommitments(tx, currentEvent.class.id) > 0) {
        throw new CalendarRescheduleError("This class has reserved seats. Its booked time cannot be moved here.")
      }
    }
    if (currentEvent.appointment?.departures.length) {
      throw new CalendarRescheduleError("Resolve this appointment from Appointment handoffs.")
    }

    const currentMembership = await tx.practiceMembership.findUnique({
      where: {
        practiceId_userId: {
          practiceId: currentEvent.practiceId,
          userId,
        },
      },
    })

    if (!currentMembership || !STAFF_ROLES.includes(currentMembership.role)) {
      throw new CalendarRescheduleError("You do not have access to this practice calendar.")
    }
    if (!canRescheduleCalendarEvent({ role: currentMembership.role, actorUserId: userId, event: currentEvent })) {
      throw new CalendarRescheduleError("You do not have access to reschedule this event.")
    }
    if (hasStaleRescheduleSnapshot(currentEvent, event)) {
      throw new CalendarRescheduleError("This calendar event changed before your reschedule was saved. Refresh the calendar and try again.")
    }
    if (currentEvent.class?.seriesId && (+endsAt - +startsAt !== +currentEvent.endsAt - +currentEvent.startsAt)) {
      throw new CalendarRescheduleError("Move the class session without changing its duration.")
    }
    if (!currentEvent.ownerUserId) {
      throw new CalendarRescheduleError("This event does not have a provider schedule owner.")
    }

    const currentOwnerUserId = currentEvent.ownerUserId
    const changedTime = +currentEvent.startsAt !== +startsAt || +currentEvent.endsAt !== +endsAt
    const movedBy = +startsAt - +currentEvent.startsAt
    const hasPhaseWindows = currentEvent.resourceBookings.some((booking) =>
      booking.startsAt > currentEvent.startsAt || booking.endsAt < currentEvent.endsAt)
    if (hasPhaseWindows && +endsAt - +currentEvent.endsAt !== movedBy) {
      throw new CalendarRescheduleError("Move the service without changing the duration of its room reservations.")
    }
    const nextRoomBookings = currentEvent.resourceBookings.map((booking) => ({
      id: booking.id, resourceId: booking.resourceId,
      startsAt: hasPhaseWindows ? new Date(+booking.startsAt + movedBy) : startsAt,
      endsAt: hasPhaseWindows ? new Date(+booking.endsAt + movedBy) : endsAt,
    }))

    // A move uses the venue's current hours, including the whole reserved interval.
    const venue = currentEvent.appointment?.fixedLocation
    if (changedTime && venue && !fixedLocationAvailability({
      timezone: venue.timezone, weeklyHours: fixedLocationHours(venue.weeklyHours),
    })(startsAt, endsAt)) {
      throw new CalendarRescheduleError("The location is closed during part of this appointment.")
    }
    if (currentEvent.kind === "APPOINTMENT" || currentEvent.kind === "CLASS") {
      await assertProviderAvailability({
        db: tx,
        practiceId: currentEvent.practiceId,
        therapistId: currentOwnerUserId,
        startsAt,
        endsAt,
        timezone: currentEvent.practice.timezone,
        spanLocalDays: Boolean(currentEvent.appointment?.fixedLocationId),
        allowOutsideAvailability,
      })
    }

    await assertNoCalendarEventConflict({
      db: tx,
      ownerUserId: currentOwnerUserId,
      startsAt,
      endsAt,
      excludeEventId: currentEvent.id,
    })
    await assertNoResourceWindowConflict({ db: tx, windows: nextRoomBookings, excludeEventId: currentEvent.id })

    const appointment = currentEvent.appointment
    // Preserve the client offsets on a calendar move. Existing appointments
    // without a separate client interval have zero offsets.
    const appointmentTimes = appointment ? {
      startsAt: new Date(startsAt.getTime() + appointment.startsAt.getTime() - currentEvent.startsAt.getTime()),
      endsAt: new Date(endsAt.getTime() + appointment.endsAt.getTime() - currentEvent.endsAt.getTime()),
    } : null
    if (appointmentTimes && appointmentTimes.endsAt <= appointmentTimes.startsAt) {
      throw new CalendarRescheduleError("Allow enough time for the appointment and its private buffers.")
    }

    // A Calendar event can move more than once. Each committed move gets a
    // release of the previously occupied interval, while an unchanged edit gets none.
    const released = !changedTime ? [] : appointment
      ? await captureWaitlistCancellationRelease(tx, [currentEvent.id])
      : await captureWaitlistCalendarBlockRelease(tx, currentEvent.id)

    await tx.calendarEvent.update({
      where: { id: currentEvent.id },
      data: { startsAt, endsAt },
    })

    if (appointment && appointmentTimes) {
      // Changing either client endpoint ends the original fee authorization.
      const changedAcceptedTime = appointment.cardReserveOriginalStart && !appointment.cardReserveFeeRevokedAt
        && (+appointment.startsAt !== +appointmentTimes.startsAt || +appointment.endsAt !== +appointmentTimes.endsAt)
      await tx.appointment.update({
        where: { id: appointment.id },
        data: {
          ...appointmentTimes,
          // Confirmation and arrival belong to the old reservation when its time changes.
          ...(changedTime && { clientConfirmedAt: null, checkedInAt: null, serviceStartedAt: null }),
          ...(changedAcceptedTime && { cardReserveFeeRevokedAt: new Date() }),
        },
      })
    }

    if (currentEvent.personalBlock) {
      await tx.calendarBlock.update({
        where: { id: currentEvent.personalBlock.id },
        data: { startsAt, endsAt },
      })
    }

    if (hasPhaseWindows) {
      // Move the leading edge first so a repeated room cannot collide with its old row.
      nextRoomBookings.sort((first, second) => Math.sign(movedBy) * (+second.startsAt - +first.startsAt))
      for (const booking of nextRoomBookings) {
        await tx.calendarResourceBooking.update({
          where: { id: booking.id }, data: { startsAt: booking.startsAt, endsAt: booking.endsAt },
        })
      }
    } else {
      await tx.calendarResourceBooking.updateMany({
        where: { eventId: currentEvent.id }, data: { startsAt, endsAt },
      })
    }

    await writeCalendarAuditAndNotifications(tx, {
      practiceId: currentEvent.practiceId,
      eventId: currentEvent.id,
      actorUserId: userId,
      action: "calendar.event.reschedule",
      recipientUserIds: [
        currentEvent.ownerUserId,
        currentEvent.appointment?.practiceClient.userId,
      ].filter(Boolean) as string[],
      payload: {
        title: currentEvent.title,
        kind: currentEvent.kind,
        startsAt: startsAt.toISOString(),
        endsAt: endsAt.toISOString(),
      },
      notificationPayload: appointmentTimes ? {
        title: currentEvent.title,
        kind: currentEvent.kind,
        startsAt: appointmentTimes.startsAt.toISOString(),
        endsAt: appointmentTimes.endsAt.toISOString(),
      } : undefined,
    })

    return {
      rescheduledEvent: currentEvent,
      releaseId: released.length ? await queueWaitlistCapacityRelease(tx, `move:${randomUUID()}`, released) : null,
    }
  })

  await pushCalendarEventToGoogleBestEffort(rescheduledEvent.id)
  if (releaseId) after(() => dispatchWaitlistCancellationReleases([releaseId]))

  revalidateCalendarRoutes(rescheduledEvent.practice.slug)
  if (rescheduledEvent.class?.seriesId) revalidatePath("/calendar/classes/[eventId]", "page")
  return { ok: true }
}
