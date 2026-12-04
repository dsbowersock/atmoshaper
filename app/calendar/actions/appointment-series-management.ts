import "server-only"

import { createHash, randomUUID } from "node:crypto"
import { Prisma } from "@prisma/client"
import { revalidatePath } from "next/cache"
import { redirect, unstable_rethrow } from "next/navigation"
import { after } from "next/server"
import { appointmentSeriesPath } from "@/lib/appointment-series-display"
import { appointmentSeriesLocalStart, shiftAppointmentSeriesStart } from "@/lib/appointment-series-schedule"
import { dispatchWaitlistCancellationReleases } from "@/lib/booking-waitlist-mail"
import { captureWaitlistCancellationRelease, queueWaitlistCancellationRelease, queueWaitlistCapacityRelease } from "@/lib/booking-waitlist-openings"
import { assertCalendarDatabaseReady } from "@/lib/calendar-readiness"
import { canChangeCalendarLocation } from "@/lib/calendar-location-permissions"
import { ExternalCalendarBusyConflictError } from "@/lib/calendar-sync-conflicts"
import { pushCalendarEventToGoogleBestEffort } from "@/lib/calendar-sync-service"
import { canRescheduleCalendarEvent } from "@/lib/calendar-workspace"
import { availabilityInTimeZone, fixedLocationHours, fixedLocationRulesForDate } from "@/lib/fixed-practice-locations"
import { lockPractitionerCalendar } from "@/lib/practitioner-calendar-lock"
import { prisma } from "@/lib/prisma"
import { assertPracticeAccess, currentUserId, fieldString, getCalendarLocationAccess, lockCalendarOperatorAccess, STAFF_ROLES } from "./access"
import { writeCalendarAuditAndNotifications } from "./audit"
import {
  assertNoCalendarEventConflict, assertNoResourceWindowConflict, assertProviderAvailability,
  CalendarReservationConflictError, lockAppointmentSchedulingBusySources, lockAppointmentSchedulingRows,
  OutsideProviderAvailabilityError, sweepAppointmentSchedulingPrepayments,
} from "./availability"
import { revalidateCalendarRoutes } from "./revalidation"

const scopes = ["one", "following", "series"] as const
type Scope = typeof scopes[number]
type Access = Awaited<ReturnType<typeof getCalendarLocationAccess>>
type Db = Prisma.TransactionClient

function readOccurrences(db: Db, practiceId: string, seriesId: string) {
  return db.appointment.findMany({
    where: { practiceId, seriesId, seriesPosition: { not: null } },
    select: {
      id: true, updatedAt: true, seriesPosition: true, eventId: true, therapistId: true,
      startsAt: true, endsAt: true, status: true, serviceStartedAt: true,
      fixedLocationId: true, bookingTimezone: true, bookingGroupId: true, mobileVisitAddress: true,
      cardReserveOriginalStart: true, cardReserveFeeRevokedAt: true,
      fixedLocation: { select: { timezone: true, weeklyHours: true } },
      departures: { where: { state: { notIn: ["RESOLVED", "CANCELLED"] } }, select: { id: true }, take: 1 },
      practice: { select: { slug: true, timezone: true } },
      event: { select: {
        practiceId: true, kind: true, ownerUserId: true, startsAt: true, endsAt: true,
        timezone: true, status: true, blocksAvailability: true, updatedAt: true,
        resourceBookings: { orderBy: { id: "asc" }, select: {
          id: true, resourceId: true, startsAt: true, endsAt: true,
          resource: { select: { practiceId: true, active: true } },
        } },
      } },
    },
    orderBy: { seriesPosition: "asc" },
  })
}

type Occurrence = Awaited<ReturnType<typeof readOccurrences>>[number]

class SeriesChangeError extends Error {}

function eligible(row: Occurrence, now: Date) {
  return row.status === "CONFIRMED" && row.startsAt > now && !row.serviceStartedAt
}

/** Scope follows the original position, even if an earlier edit moved an occurrence out of date order. */
function selectScope(rows: Occurrence[], anchor: Occurrence, scope: Scope, now: Date) {
  if (!eligible(anchor, now)) return []
  return rows.filter((row) => eligible(row, now)
    && (scope === "series" || (scope === "one" ? row.id === anchor.id : row.seriesPosition! >= anchor.seriesPosition!)))
}

function canChange(row: Occurrence, access: Access, practiceId: string, userId: string) {
  return canChangeCalendarLocation(access, row.fixedLocationId)
    && row.event.practiceId === practiceId && row.event.kind === "APPOINTMENT"
    && row.event.ownerUserId === row.therapistId && row.event.status === "CONFIRMED"
    && !row.departures.length && !row.bookingGroupId && !row.mobileVisitAddress
    && canRescheduleCalendarEvent({ role: access.role, actorUserId: userId, event: row.event })
}

/** Bind the displayed scope to its membership and schedule, including independent room changes. */
function revision(rows: Occurrence[]) {
  return createHash("sha256").update(JSON.stringify(rows.map((row) => [
    row.id, row.updatedAt, row.seriesPosition, row.therapistId, row.startsAt, row.endsAt, row.status,
    row.fixedLocationId, row.bookingTimezone, row.fixedLocation, row.practice.timezone, row.event,
  ]))).digest("hex")
}

/** Supply scope options only when the viewer can change every current member of that scope. */
export async function appointmentSeriesChangeOptions(db: Db, practiceId: string, seriesId: string, userId: string, access: Access) {
  const rows = await readOccurrences(db, practiceId, seriesId)
  const now = new Date()
  return new Map(rows.flatMap((anchor) => {
    const options = scopes.flatMap((scope) => {
      const selected = selectScope(rows, anchor, scope, now)
      return selected.length && selected.every((row) => canChange(row, access, practiceId, userId))
        ? [{ scope, count: selected.length, revision: revision(selected) }] : []
    })
    return options.length ? [[anchor.id, options] as const] : []
  }))
}

function occurrenceTimezone(row: Occurrence) {
  return row.bookingTimezone ?? row.event.timezone
}

function planMove(row: Occurrence, originalAnchor: string, target: string, now: Date) {
  const timezone = occurrenceTimezone(row)
  const local = appointmentSeriesLocalStart(row.startsAt, timezone)
  const clientStartsAt = shiftAppointmentSeriesStart(originalAnchor, target, row.startsAt, timezone)
  if (!clientStartsAt) throw new SeriesChangeError(`${local.slice(0, 10)} cannot move to a skipped or repeated local time. Choose a different time.`)
  const offset = +clientStartsAt - +row.startsAt
  // Move the reserved window and its existing room phases with the client-facing time.
  const startsAt = new Date(+row.event.startsAt + offset)
  const endsAt = new Date(+row.event.endsAt + offset)
  if (startsAt <= now) throw new SeriesChangeError(`${local.slice(0, 10)} must move to a future appointment time.`)
  const windows = row.event.resourceBookings.map(({ id, resourceId, startsAt, endsAt }) => ({
    id, resourceId, startsAt: new Date(+startsAt + offset), endsAt: new Date(+endsAt + offset),
  }))
  return { row, offset, startsAt, endsAt, clientStartsAt, clientEndsAt: new Date(+row.endsAt + offset), windows }
}

type Move = ReturnType<typeof planMove>
type Window = { startsAt: Date; endsAt: Date }

function overlaps(first: Window, second: Window) {
  return first.startsAt < second.endsAt && second.startsAt < first.endsAt
}

async function checkMove(tx: Db, practiceId: string, move: Move, previouslyChecked: Move[], excludedEventIds: string[], now: Date) {
  const { row, startsAt, endsAt, windows } = move
  const venue = row.fixedLocation
  if (startsAt <= now) throw new CalendarReservationConflictError("Choose a future appointment time.")
  if (venue && !availabilityInTimeZone(venue.timezone, (date) =>
    fixedLocationRulesForDate(fixedLocationHours(venue.weeklyHours), date))(startsAt, endsAt)) {
    throw new CalendarReservationConflictError("The location is closed during part of this appointment.")
  }
  if (row.event.resourceBookings.some(({ resource }) => resource.practiceId !== practiceId || !resource.active)) {
    throw new CalendarReservationConflictError("A required room or resource is no longer available.")
  }
  if (previouslyChecked.some((other) => (row.therapistId === other.row.therapistId && overlaps(move, other))
    || windows.some((window) => other.windows.some((reserved) => reserved.resourceId === window.resourceId && overlaps(window, reserved))))) {
    throw new CalendarReservationConflictError("The new time overlaps another appointment in this change.")
  }
  await assertProviderAvailability({
    db: tx, practiceId, therapistId: row.therapistId, startsAt, endsAt,
    timezone: row.practice.timezone, spanLocalDays: Boolean(venue),
  })
  await assertNoCalendarEventConflict({ db: tx, ownerUserId: row.therapistId, startsAt, endsAt, excludeEventIds: excludedEventIds })
  await assertNoResourceWindowConflict({ db: tx, windows, excludeEventIds: excludedEventIds })
}

/** Use the ordinary Calendar move and cancellation effects while retaining appointment and payment identities. */
async function writeOccurrenceChange(tx: Db, practiceId: string, userId: string, row: Occurrence, now: Date, move?: Move) {
  const event = await tx.calendarEvent.update({
    where: { id: row.eventId },
    data: move ? { startsAt: move.startsAt, endsAt: move.endsAt, blocksAvailability: row.event.blocksAvailability }
      : { status: "CANCELLED", blocksAvailability: false },
    select: { title: true },
  })
  const appointment = await tx.appointment.update({
    where: { id: row.id },
    select: { practiceClient: { select: { userId: true } } },
    data: move ? {
      startsAt: move.clientStartsAt, endsAt: move.clientEndsAt, clientConfirmedAt: null, checkedInAt: null, serviceStartedAt: null,
      ...(row.cardReserveOriginalStart && !row.cardReserveFeeRevokedAt && { cardReserveFeeRevokedAt: now }),
    } : { status: "CANCELLED", ...(row.cardReserveOriginalStart && { cardReserveCancelledAt: now }) },
  })
  if (move) {
    const { offset, windows } = move
    // Move the leading room window first to avoid colliding with another old phase of the same room.
    windows.sort((first, second) => Math.sign(offset) * (+second.startsAt - +first.startsAt))
    for (const { id, startsAt, endsAt } of windows) {
      await tx.calendarResourceBooking.update({ where: { id }, data: { startsAt, endsAt } })
    }
  } else {
    await tx.calendarResourceBooking.deleteMany({ where: { eventId: row.eventId } })
  }
  await writeCalendarAuditAndNotifications(tx, {
    practiceId, eventId: row.eventId, actorUserId: userId,
    action: move ? "calendar.event.reschedule" : "calendar.appointment.cancel",
    recipientUserIds: [row.therapistId, appointment.practiceClient.userId].filter((id): id is string => Boolean(id)),
    payload: { appointmentId: row.id, kind: "APPOINTMENT", title: event.title,
      startsAt: (move?.clientStartsAt ?? row.startsAt).toISOString(),
      endsAt: (move?.clientEndsAt ?? row.endsAt).toISOString(), timezone: occurrenceTimezone(row),
      ...(!move && { status: "CANCELLED" }),
    },
  })
}

/** Check ordinary checkout under the Practice and Appointment locks shared with dispatch. */
async function fenceSeriesCancellationCheckouts(tx: Db, appointmentIds: string[]) {
  const unresolved = await tx.appointment.findFirst({
    where: {
      id: { in: appointmentIds },
      OR: [
        { stripePayment: { paidAt: null, attempts: { some: { OR: [
          { state: "PENDING" },
          { state: "RESERVED", dispatchStartedAt: { not: null } },
        ] } } } },
        { squarePayment: { paidAt: null, dispatchStartedAt: { not: null }, orderCanceledAt: null } },
      ],
    },
    select: { id: true },
  })
  if (unresolved) {
    throw new SeriesChangeError("A payment checkout is still unresolved for a selected appointment. Review its payment status before cancelling.")
  }
  // Retire unused Stripe preparations before releasing any reservation. Square requires a
  // current eligible appointment before it can claim an undispatched operation.
  await tx.appointmentStripeCheckoutAttempt.updateMany({
    where: { appointmentId: { in: appointmentIds }, payment: { paidAt: null }, state: "RESERVED", dispatchStartedAt: null },
    data: { state: "VOIDED" },
  })
}

async function changeOccurrences(
  userId: string, practiceId: string, seriesId: string, anchorId: string, scope: Scope,
  renderedRevision: string, change: "move" | "cancel", target: string,
) {
  const stale = () => new SeriesChangeError("The selected appointments changed. Reload the series and review the change again.")
  function selectedFrom(rows: Occurrence[], now: Date) {
    const anchor = rows.find(({ id }) => id === anchorId)
    if (!anchor) throw stale()
    const selected = selectScope(rows, anchor, scope, now)
    if (!selected.length || revision(selected) !== renderedRevision) throw stale()
    return { selected, anchor }
  }

  const initial = selectedFrom(await readOccurrences(prisma, practiceId, seriesId), new Date()).selected
  const therapistIds = [...new Set(initial.map(({ therapistId }) => therapistId))].sort()
  return prisma.$transaction(async (tx) => {
    await lockPractitionerCalendar(tx, therapistIds)
    await lockCalendarOperatorAccess(tx, practiceId, userId, STAFF_ROLES)
    const access = await getCalendarLocationAccess(tx, practiceId, userId)
    const now = new Date()
    const { selected, anchor } = selectedFrom(await readOccurrences(tx, practiceId, seriesId), now)
    if (!selected.every((row) => canChange(row, access, practiceId, userId))) {
      throw new SeriesChangeError("You do not have permission to change every selected appointment.")
    }

    const originalAnchor = appointmentSeriesLocalStart(anchor.startsAt, occurrenceTimezone(anchor))
    if (change === "move" && target === originalAnchor) throw new SeriesChangeError("Choose a different date or time.")
    const moves = change === "move" ? selected.map((row) => planMove(row, originalAnchor, target, now)) : []
    const resourceIds = selected.flatMap(({ event }) => event.resourceBookings.map(({ resourceId }) => resourceId))
    const eventIds = selected.map(({ eventId }) => eventId)
    const lockSlots = [...selected.map(({ event }) => event), ...moves]
    if (moves.length) await sweepAppointmentSchedulingPrepayments(tx, moves.map(({ row, startsAt, endsAt }) => ({
      therapistId: row.therapistId, resourceIds: row.event.resourceBookings.map(({ resourceId }) => resourceId), startsAt, endsAt,
    })))
    await lockAppointmentSchedulingBusySources(tx, therapistIds)
    for (const therapistId of therapistIds) {
      await lockAppointmentSchedulingRows(tx, {
        practiceId, therapistId, resourceIds, eventIds, practitionerLocked: true, sequenceLocksHeld: true,
        startsAt: lockSlots[0].startsAt, endsAt: lockSlots[0].endsAt, lockSlots,
        requirePracticeTherapist: change === "move",
      })
    }
    await tx.$queryRaw(Prisma.sql`
      SELECT id FROM "Appointment"
      WHERE id IN (${Prisma.join(selected.map(({ id }) => id))})
      ORDER BY id FOR UPDATE
    `)
    // Read again after the event, room, and appointment locks before using the reviewed schedule.
    const lockedAt = new Date()
    const current = selectedFrom(await readOccurrences(tx, practiceId, seriesId), lockedAt).selected
    if (!current.every((row) => canChange(row, access, practiceId, userId))) {
      throw new SeriesChangeError("You do not have permission to change every selected appointment.")
    }
    if (change === "cancel") await fenceSeriesCancellationCheckouts(tx, current.map(({ id }) => id))

    const checked: Move[] = []
    for (const move of moves) {
      try {
        await checkMove(tx, practiceId, move, checked, eventIds, lockedAt)
        checked.push(move)
      } catch (error) {
        const reason = error instanceof ExternalCalendarBusyConflictError ? "The provider is busy at this time."
          : error instanceof CalendarReservationConflictError || error instanceof OutsideProviderAvailabilityError ? error.message : null
        if (!reason) throw error
        const date = appointmentSeriesLocalStart(move.clientStartsAt, occurrenceTimezone(move.row)).slice(0, 10)
        throw new SeriesChangeError(`Appointment on ${date} could not be moved. ${reason}`)
      }
    }

    const released = await captureWaitlistCancellationRelease(tx, eventIds, lockedAt)
    if (moves.length > 1) {
      // One new slot may replace another selected event's old slot. Remove the old intervals from the immediate
      // provider exclusion constraint until their checked replacements are written in this same transaction.
      await tx.calendarEvent.updateMany({ where: { id: { in: eventIds } }, data: { blocksAvailability: false } })
    }
    for (const [index, row] of current.entries()) {
      const move = moves[index]
      // Snapshot and earlier writes can cross the original or replacement start.
      const writeTime = new Date()
      if (row.startsAt <= writeTime) throw stale()
      if (move && move.startsAt <= writeTime) {
        const date = appointmentSeriesLocalStart(move.clientStartsAt, occurrenceTimezone(row)).slice(0, 10)
        throw new SeriesChangeError(`Appointment on ${date} could not be moved. Choose a future appointment time.`)
      }
      await writeOccurrenceChange(tx, practiceId, userId, row, lockedAt, move)
    }
    const releaseId = change === "cancel"
      ? await queueWaitlistCancellationRelease(tx, released)
      : await queueWaitlistCapacityRelease(tx, `move:${randomUUID()}`, released)
    return { eventIds, releaseId, slug: anchor.practice.slug }
  }, { timeout: 20_000 })
}

export type SeriesChangeState = { error: string }

/** Recalculate the selected scope server-side and commit all its appointment changes together. */
export async function submitAppointmentSeriesChange(
  practiceId: string, seriesId: string, anchorId: string, formData: FormData,
): Promise<SeriesChangeState> {
  try {
    const userId = await currentUserId()
    await assertCalendarDatabaseReady()
    await assertPracticeAccess(practiceId, userId)
    const scope = scopes.find((value) => value === fieldString(formData, "scope"))
    const change = fieldString(formData, "change")
    if (!scope || (change !== "move" && change !== "cancel")) throw new SeriesChangeError("Choose an appointment change and scope.")
    const { eventIds, releaseId, slug } = await changeOccurrences(
      userId, practiceId, seriesId, anchorId, scope, fieldString(formData, "revision"), change, fieldString(formData, "startsAt"),
    )
    after(async () => {
      await Promise.all(eventIds.map((eventId) => pushCalendarEventToGoogleBestEffort(eventId)))
    })
    if (releaseId) after(() => dispatchWaitlistCancellationReleases([releaseId]))
    revalidateCalendarRoutes(slug)
    revalidatePath("/calendar/appointment-series/[seriesId]", "page")
    redirect(`${appointmentSeriesPath(seriesId, practiceId)}&change=${change}`)
  } catch (error) {
    unstable_rethrow(error)
    return { error: error instanceof SeriesChangeError ? error.message : "The series could not be changed. Reload and try again." }
  }
}
