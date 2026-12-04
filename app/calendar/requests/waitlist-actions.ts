"use server"

import { after } from "next/server"
import { redirect } from "next/navigation"
import { currentUserId, fieldString, operationalCalendarNote, PRACTICE_SCHEDULING_ROLES } from "@/app/calendar/actions/access"
import { deliverWaitlistOpeningNotices } from "@/lib/booking-waitlist-notice-delivery"
import { validWaitlistOpeningId } from "@/lib/booking-waitlist-openings"
import { createStaffWaitlistOpening, withdrawStaffWaitlistOpening } from "@/lib/booking-waitlist-staff"
import { deliverWaitlistWithdrawals } from "@/lib/booking-waitlist-withdrawal-delivery"
import { assertCalendarDatabaseReady } from "@/lib/calendar-readiness"
import { canAccessAppointmentPilotRecord, isAppointmentPilotPractice } from "@/lib/practice-payments/pilot-access"
import { prisma } from "@/lib/prisma"

function waitlistResult(practiceId: string, status: string): never {
  redirect(`/calendar/requests?${new URLSearchParams({ practice: practiceId, waitlistStatus: status })}`)
}

async function readOperator(formData: FormData) {
  const actorUserId = await currentUserId()
  await assertCalendarDatabaseReady()
  const practiceId = fieldString(formData, "practiceId")
  const membership = await prisma.practiceMembership.findFirst({
    where: { practiceId, userId: actorUserId, role: { in: isAppointmentPilotPractice(practiceId) ? ["OWNER"] : [...PRACTICE_SCHEDULING_ROLES] } },
    select: { id: true },
  })
  if (!membership || !canAccessAppointmentPilotRecord("owner", actorUserId, practiceId)) waitlistResult(practiceId, "unavailable")
  return { practiceId, actorUserId }
}

function selectionReason(formData: FormData, practiceId: string) {
  let reason: string | null = null
  try {
    reason = operationalCalendarNote(formData, "reason")
  } catch {
    waitlistResult(practiceId, "reason")
  }
  if (!reason || reason.length > 300) waitlistResult(practiceId, "reason")
  return reason
}

/** Record the reason for choosing a client and queue their exact opening after commit. */
export async function sendStaffWaitlistOpening(formData: FormData) {
  const operator = await readOperator(formData)
  const { practiceId } = operator
  const id = fieldString(formData, "openingId")
  const entryId = fieldString(formData, "entryId")
  const providerUserId = fieldString(formData, "providerUserId")
  const fixedLocationId = fieldString(formData, "fixedLocationId") || null
  const localStart = fieldString(formData, "startsAt")
  const openingInstant = fieldString(formData, "openingInstant")
  const mode = fieldString(formData, "mode")
  if (!validWaitlistOpeningId(id) || !entryId || !providerUserId || (fixedLocationId && fixedLocationId.length > 191)
    || (mode !== "ALERT" && mode !== "TIMED")) {
    waitlistResult(practiceId, "unavailable")
  }
  const releaseId = await createStaffWaitlistOpening({
    ...operator, id, entryId, providerUserId, fixedLocationId, localStart, openingInstant, mode, reason: selectionReason(formData, practiceId),
  })
  if (!releaseId) waitlistResult(practiceId, "unavailable")
  after(() => deliverWaitlistOpeningNotices([releaseId]))
  waitlistResult(practiceId, "queued")
}

/** Only the selected opening is withdrawn. Delivery receives the notice identity, with no staff reason. */
export async function withdrawStaffWaitlistOpeningAction(formData: FormData) {
  const operator = await readOperator(formData)
  const { practiceId } = operator
  const noticeId = fieldString(formData, "noticeId")
  if (!validWaitlistOpeningId(noticeId)) waitlistResult(practiceId, "unavailable")
  const withdrawn = await withdrawStaffWaitlistOpening({ ...operator, noticeId, reason: selectionReason(formData, practiceId) })
  if (!withdrawn) waitlistResult(practiceId, "unavailable")
  after(() => deliverWaitlistWithdrawals([withdrawn]))
  waitlistResult(practiceId, "withdrawn")
}
