"use server"

import { redirect } from "next/navigation"
import { revalidatePath } from "next/cache"
import { getCurrentSession } from "@/auth"
import { getAuthSecret } from "@/lib/auth-env"
import { isCalendarDatabaseReady } from "@/lib/calendar-readiness"
import { pushCalendarEventToGoogleBestEffort, reconcileReassignedGoogleCalendarEvent } from "@/lib/calendar-sync-service"
import { proposePracticeAppointmentChange, RejectedDepartureWrite, updatePracticeAppointmentHandoff } from "@/lib/practice-departures"
import { notifyPracticeDepartureClients } from "@/lib/practice-departure-mail"
import { prisma } from "@/lib/prisma"
import { withSupporterSponsorshipTransaction } from "@/lib/supporter-sponsorship/transaction"
import { fieldString } from "../actions/access"
import { assertNoCalendarEventConflict, assertNoResourceWindowConflict, assertProviderAvailability, lockAppointmentSchedulingRows } from "../actions/availability"
import { revalidateCalendarRoutes } from "../actions/revalidation"

/** Applies a signed-in or guest submission only against the current notice revision. */
export async function updateAppointmentHandoffAction(formData: FormData) {
  const session = await getCurrentSession()
  const id = fieldString(formData, "handoffId")
  const revision = Number(fieldString(formData, "revision"))
  const operation = fieldString(formData, "operation")
  const guestToken = fieldString(formData, "guest").slice(0, 86)
  const practiceId = fieldString(formData, "practiceId")
  const query = new URLSearchParams()
  if (practiceId) query.set("practice", practiceId)
  if (!guestToken && !session?.user?.id) redirect("/login?callbackUrl=%2Fcalendar%2Fhandoffs")
  const destination = guestToken ? "/calendar/handoffs/guest" : "/calendar/handoffs"
  if (!id || !Number.isSafeInteger(revision) || revision < 1 || !(await isCalendarDatabaseReady())
    || (operation !== "confirm" && operation !== "claim" && operation !== "refresh" && operation !== "cancel"
      && operation !== "reassign" && operation !== "approve" && operation !== "decline" && operation !== "retry-notice" && operation !== "revoke-proposal")) {
    redirect(`${destination}?status=handoff-unavailable`)
  }
  if (guestToken && operation !== "confirm") redirect(`${destination}?status=handoff-unavailable`)

  const userId = session?.user?.id
  const result = await withSupporterSponsorshipTransaction(prisma, (tx) => updatePracticeAppointmentHandoff(tx, {
    id, revision, operation, practiceId,
    actor: !guestToken && userId ? { id: userId, email: session.user.email ?? null, emailVerified: Boolean(session.user.emailVerified) } : null,
    guestToken, guestSecret: getAuthSecret(),
    therapistId: operation === "reassign" ? fieldString(formData, "therapistId") : undefined,
    async checkTransferredApproval(tx, handoff) {
      // The calendar event includes prep and cleanup around the client appointment.
      const { eventId, event: { startsAt, endsAt } } = handoff.appointment
      try {
        await assertNoCalendarEventConflict({ db: tx, ownerUserId: handoff.practitionerId, startsAt, endsAt, excludeEventId: eventId })
      } catch {
        throw new RejectedDepartureWrite("appointment-time-unavailable")
      }
    },
    async checkReassignment(tx, handoff, therapistId) {
      const { practiceId, practice, event, eventId, fixedLocationId } = handoff.appointment
      const { startsAt, endsAt } = event
      // Check the rooms already booked for this appointment. Keep its service and room snapshots intact.
      const resourceIds = event.resourceBookings.map(({ resourceId }) => resourceId)
      try {
        await lockAppointmentSchedulingRows(tx, {
          practiceId, therapistId, resourceIds, startsAt, endsAt, eventIds: [eventId],
          practitionerLocked: true, requirePracticeTherapist: true,
        })
        if (resourceIds.length > 0 && await tx.calendarResource.count({ where: { id: { in: resourceIds }, practiceId, active: true } }) !== new Set(resourceIds).size) {
          throw new RejectedDepartureWrite("reassignment-unavailable")
        }
        await assertProviderAvailability({ db: tx, practiceId, therapistId, startsAt, endsAt, timezone: practice.timezone,
          spanLocalDays: Boolean(fixedLocationId) })
        await assertNoCalendarEventConflict({ db: tx, ownerUserId: therapistId, startsAt, endsAt, excludeEventId: eventId })
        await assertNoResourceWindowConflict({ db: tx, windows: event.resourceBookings, excludeEventId: eventId })
      } catch {
        throw new RejectedDepartureWrite("reassignment-unavailable")
      }
    },
  })).catch((error) => {
    if (error instanceof RejectedDepartureWrite) return { status: error.status, noticeIds: [], calendarEventId: undefined, previousCalendarOwnerId: undefined }
    throw error
  })
  if (result.calendarEventId && result.previousCalendarOwnerId) {
    await reconcileReassignedGoogleCalendarEvent(result.calendarEventId, result.previousCalendarOwnerId)
  } else if (result.calendarEventId) {
    await pushCalendarEventToGoogleBestEffort(result.calendarEventId)
  }
  revalidateCalendarRoutes()
  revalidatePath("/calendar/handoffs")
  const delivered = !guestToken && userId && await notifyPracticeDepartureClients(result.noticeIds, userId)
  let status = result.status
  if (status === "notice-retry") status = delivered ? "notice-delivered" : "notice-undelivered"
  query.set("status", status)
  if (guestToken) query.set("notice", guestToken)
  redirect(`${destination}?${query}`)
}

/** Submit the selected appointment from Calendar's workspace handoff queue. */
export async function proposePracticeAppointmentChangeAction(form: FormData) {
  const session = await getCurrentSession()
  if (!session?.user?.id) redirect("/login?callbackUrl=%2Fcalendar%2Fhandoffs")
  const actorId = session.user.id
  const practiceId = fieldString(form, "practiceId")
  const appointmentId = fieldString(form, "appointmentId")
  const kind = fieldString(form, "kind")
  const expectedVenue = fieldString(form, "expectedVenue")
  const expectedStartsAt = fieldString(form, "expectedStartsAt")
  const params = new URLSearchParams({ practice: practiceId, status: "handoff-unavailable" })
  if (practiceId && appointmentId && expectedStartsAt && (kind === "VENUE" || kind === "LAPSE") && session.user.emailVerified
    && await isCalendarDatabaseReady()) {
    const result = await withSupporterSponsorshipTransaction(prisma, (tx) =>
      proposePracticeAppointmentChange(tx, { actorId, practiceId, appointmentId, kind, expectedVenue, expectedStartsAt }),
    ).catch((error) => {
      if (error instanceof RejectedDepartureWrite) return { status: error.status, noticeIds: [] }
      throw error
    })
    params.set("status", result.status)
    await notifyPracticeDepartureClients(result.noticeIds, actorId)
    revalidatePath("/calendar/handoffs")
  }
  redirect(`/calendar/handoffs?${params}`)
}
