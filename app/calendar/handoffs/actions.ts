"use server"

import { redirect } from "next/navigation"
import { revalidatePath } from "next/cache"
import { getCurrentSession } from "@/auth"
import { getAuthSecret } from "@/lib/auth-env"
import { isCalendarDatabaseReady } from "@/lib/calendar-readiness"
import { updatePracticeAppointmentHandoff } from "@/lib/practice-departures"
import { notifyPracticeDepartureClients } from "@/lib/practice-departure-mail"
import { prisma } from "@/lib/prisma"
import { fieldString } from "../actions/access"
import { assertNoCalendarEventConflict, assertProviderAvailability } from "../actions/availability"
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
    || (operation !== "confirm" && operation !== "claim" && operation !== "refresh" && operation !== "cancel" && operation !== "reassign")) {
    redirect(`${destination}?status=handoff-unavailable`)
  }
  if (guestToken && operation !== "confirm") redirect(`${destination}?status=handoff-unavailable`)

  const userId = session?.user?.id
  const result = await prisma.$transaction((tx) => updatePracticeAppointmentHandoff(tx, {
    id, revision, operation,
    actor: userId ? { id: userId, email: session.user.email ?? null, emailVerified: Boolean(session.user.emailVerified) } : null,
    guestToken, guestSecret: getAuthSecret(),
    therapistId: operation === "reassign" ? fieldString(formData, "therapistId") : undefined,
    async checkReassignment(tx, handoff, therapistId) {
      const practiceId = handoff.appointment.practiceId
      const member = await tx.practiceMembership.findFirst({
        where: { practiceId, userId: therapistId, role: { in: ["OWNER", "THERAPIST"] } },
        select: { practice: { select: { timezone: true } } },
      })
      if (!member) throw new Error("Choose a therapist who currently belongs to this practice.")
      const startsAt = handoff.originalStartsAt
      const endsAt = handoff.originalEndsAt
      await assertProviderAvailability({ db: tx, practiceId, therapistId, startsAt, endsAt, timezone: member.practice.timezone })
      await assertNoCalendarEventConflict({ db: tx, practiceId, ownerUserId: therapistId, startsAt, endsAt, excludeEventId: handoff.appointment.eventId })
    },
  }))
  revalidateCalendarRoutes()
  revalidatePath("/calendar/handoffs")
  if (userId) await notifyPracticeDepartureClients(result.noticeIds, userId)
  query.set("status", result.status)
  if (guestToken && result.status !== "TRANSFERRED") query.set("notice", guestToken)
  redirect(`${destination}?${query}`)
}
