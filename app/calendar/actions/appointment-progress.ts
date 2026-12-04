"use server"

import { revalidatePath } from "next/cache"
import { after } from "next/server"
import { captureWaitlistCancellationRelease, queueWaitlistCancellationRelease } from "@/lib/booking-waitlist-openings"
import { dispatchWaitlistCancellationReleases } from "@/lib/booking-waitlist-mail"
import { pushCalendarEventToGoogleBestEffort } from "@/lib/calendar-sync-service"
import { readCreditCancellationPolicy } from "@/lib/practice-payments/booking-credit-cancellation"
import { recordBookingCreditCancellation } from "@/lib/practice-payments/booking-credit-cancellation-write"
import { lockBookingPrepayment } from "@/lib/practice-payments/booking-prepayment-service"
import { writeCalendarAuditAndNotifications } from "./audit"
import { revalidateCalendarRoutes } from "./revalidation"
import { getCurrentSession } from "@/auth"
import { appointmentProgress, canManageAppointmentProgress } from "@/lib/appointment-progress"
import { recordAppointmentProgress, type AppointmentProgressCommand } from "@/lib/appointment-progress-write"
import { canAccessAppointmentPilotRecord } from "@/lib/practice-payments/pilot-access"
import { lockPractitionerCalendar } from "@/lib/practitioner-calendar-lock"
import { prisma } from "@/lib/prisma"
import { assertCalendarLocationChange, lockCalendarOperatorAccess, STAFF_ROLES } from "./access"

export type CalendarAppointmentCommand = AppointmentProgressCommand | "cancel-credit-booking" | "record-no-show"

/** Calendar staff must control the current workspace and therapist before accessing visit progress. */
export async function updateCalendarAppointmentProgress(input: {
  practiceId: string; eventId: string; scheduledRevision: string; command: CalendarAppointmentCommand
}) {
  if (!input || !["check-in", "start-service", "cancel-credit-booking", "record-no-show"].includes(input.command)
    || ![input.practiceId, input.eventId, input.scheduledRevision].every((value) => typeof value === "string" && value.length <= 191)) return null
  try {
    const userId = (await getCurrentSession())?.user?.id
    const { practiceId, eventId, scheduledRevision, command } = input
    if (!userId || !canAccessAppointmentPilotRecord("owner", userId, practiceId)) return null

    const result = await prisma.$transaction(async (tx) => {
      const initial = await tx.appointment.findFirst({
        where: { practiceId, event: { id: eventId, practiceId, kind: "APPOINTMENT" },
          practice: { memberships: { some: { userId, role: { in: [...STAFF_ROLES] } } } } },
        select: { id: true, therapistId: true, bookingGroupId: true,
          practice: { select: { memberships: { where: { userId }, select: { role: true } } } } },
      })
      const initialRole = initial?.practice.memberships[0]?.role
      if (!initial || !initialRole || !canManageAppointmentProgress(initialRole, userId, initial.therapistId)) return null
      await lockPractitionerCalendar(tx, [initial.therapistId])
      const { role } = await lockCalendarOperatorAccess(tx, practiceId, userId, STAFF_ROLES)
      const recordsOutcome = command === "cancel-credit-booking" || command === "record-no-show"
      if (recordsOutcome && initial.bookingGroupId) await lockBookingPrepayment(tx, initial.bookingGroupId)
      await tx.$queryRaw`SELECT id FROM "CalendarEvent" WHERE id = ${eventId} AND "practiceId" = ${practiceId} FOR UPDATE`
      await tx.$queryRaw`SELECT id FROM "Appointment" WHERE id = ${initial.id} FOR UPDATE`
      const appointment = await tx.appointment.findFirst({
        where: { id: initial.id, practiceId, therapistId: initial.therapistId, event: { id: eventId, practiceId, kind: "APPOINTMENT" } },
        include: {
          event: { select: { status: true, blocksAvailability: true, updatedAt: true } },
          departures: { where: { state: { notIn: ["RESOLVED", "CANCELLED"] } }, select: { id: true }, take: 1 },
          bookingGroup: { select: { prepayment: { select: { state: true } }, creditRedemption: {
            select: { commitmentId: true, cancellationPolicy: true, cancellationOutcome: true, giftState: true },
          } } },
          practiceClient: { select: { userId: true } },
          practice: { select: { slug: true } },
          stripePayment: { select: { paidAt: true, attempts: {
            where: { state: { in: ["RESERVED", "PENDING"] } }, select: { id: true }, take: 1,
          } } },
          squarePayment: { select: { paidAt: true, orderCanceledAt: true } },
        },
      })
      if (!appointment || !canManageAppointmentProgress(role, userId, appointment.therapistId)
        || appointment.event.updatedAt.toISOString() !== scheduledRevision) return null
      await assertCalendarLocationChange(tx, practiceId, userId, appointment.fixedLocationId)

      const now = new Date()
      const progress = appointmentProgress(appointment, now)
      if (!progress) return null
      if (recordsOutcome) {
        const credit = appointment.bookingGroup?.creditRedemption
        const noShow = command === "record-no-show"
        if (appointment.checkedInAt || appointment.serviceStartedAt || (noShow && now < appointment.startsAt)
          || credit?.commitmentId !== appointment.id || credit.cancellationOutcome
          || (credit.giftState && credit.giftState !== "APPLIED") || !readCreditCancellationPolicy(credit.cancellationPolicy)
          || (appointment.stripePayment && !appointment.stripePayment.paidAt && appointment.stripePayment.attempts.length)
          || (appointment.squarePayment && !appointment.squarePayment.paidAt && !appointment.squarePayment.orderCanceledAt)) return null
        const release = noShow ? [] : await captureWaitlistCancellationRelease(tx, [eventId], now)
        const recorded = await recordBookingCreditCancellation(tx, {
          practiceId, purchaserUserId: appointment.practiceClient.userId, startsAt: appointment.startsAt, recordedAt: now,
          commitment: { appointmentId: appointment.id, bookingGroupId: appointment.bookingGroupId }, reason: noShow ? "no-show" : "cancel",
        })
        if (!recorded) return null
        const status = noShow ? "NO_SHOW" : "CANCELLED"
        await tx.appointment.update({ where: { id: appointment.id }, data: { status } })
        await tx.calendarEvent.update({ where: { id: eventId }, data: { status, blocksAvailability: false } })
        await tx.calendarResourceBooking.deleteMany({ where: { eventId } })
        if (appointment.bookingGroupId) {
          await tx.bookingGroup.update({ where: { id: appointment.bookingGroupId }, data: { status: "CANCELLED" } })
        }
        await writeCalendarAuditAndNotifications(tx, {
          practiceId, eventId, actorUserId: userId, action: "calendar.appointment.credit_outcome",
          recipientUserIds: appointment.practiceClient.userId ? [appointment.practiceClient.userId] : [],
          payload: { appointmentId: appointment.id, status, outcome: recorded.outcome, creditRestored: recorded.restored },
        })
        return { status, practiceSlug: appointment.practice.slug, waitlistReleaseId: await queueWaitlistCancellationRelease(tx, release) }
      }
      const checkIn = command === "check-in"
      const alreadyRecorded = checkIn ? appointment.checkedInAt : appointment.serviceStartedAt
      if (alreadyRecorded) return progress.state
      if (!(checkIn ? progress.canCheckIn : progress.canStartService)) return null

      await recordAppointmentProgress(tx, appointment, command, now, userId)
      return checkIn ? "CHECKED_IN" : "IN_SERVICE"
    })
    if (result && typeof result === "object") {
      const { waitlistReleaseId } = result
      if (waitlistReleaseId) after(() => dispatchWaitlistCancellationReleases([waitlistReleaseId]))
      if (result.status === "CANCELLED") await pushCalendarEventToGoogleBestEffort(eventId)
      revalidateCalendarRoutes(result.practiceSlug)
    }
    if (result) {
      revalidatePath("/calendar")
      revalidatePath("/calendar/my-bookings")
    }
    return typeof result === "object" && result ? result.status : result
  } catch {
    return null
  }
}
