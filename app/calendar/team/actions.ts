"use server"

import { cookies } from "next/headers"
import { clearPracticeInvitationHandoff, PRACTICE_INVITATION_LOGIN_PATH, PRACTICE_INVITATION_PATH, readPracticeInvitationHandoff, writePracticeInvitationHandoff } from "@/lib/practice-invitation-handoff"
import { revalidatePath } from "next/cache"
import { redirect } from "next/navigation"
import { getCurrentSession } from "@/auth"
import { isCalendarDatabaseReady } from "@/lib/calendar-readiness"
import { acceptPracticeInvitation, managePracticeInvitation, validPracticeInviteToken } from "@/lib/practice-invitations"
import { withPracticeInvitationTransaction } from "@/lib/practice-invitation-transaction"
import { sponsorshipTerms } from "@/lib/supporter-sponsorship/terms"
import { getPracticeInvitationDelivery } from "@/lib/practice-invitation-mail"
import { calendarPracticeHref } from "@/lib/calendar-practice-navigation"
import { clearSidebarCalendarContextCache } from "@/lib/sidebar-calendar-context"
import { fieldString } from "../actions/access"
import { prisma } from "@/lib/prisma"
import { managePracticeDepartureMember, RejectedDepartureWrite } from "@/lib/practice-departures"
import { notifyPracticeDepartureClients } from "@/lib/practice-departure-mail"
import { revalidateCalendarRoutes } from "../actions/revalidation"
import { withSupporterSponsorshipTransaction } from "@/lib/supporter-sponsorship/transaction"
import { sponsorshipRenewalEnabled } from "@/lib/supporter-sponsorship/terms"

const teamHref = (practiceId: string, status: string) => calendarPracticeHref("/calendar/team", practiceId, { status })

/** Rechecks the Owner or invited Therapist in the selected practice on every submission. */
export async function managePracticeMemberAction(formData: FormData) {
  const session = await getCurrentSession()
  if (!session?.user?.id) redirect("/login")
  const practiceId = fieldString(formData, "practiceId")
  const memberId = fieldString(formData, "memberId")
  const operation = fieldString(formData, "operation")
  if (!practiceId || !memberId || !(await isCalendarDatabaseReady())) redirect("/calendar/team?status=unavailable")
  if (operation !== "offer" && operation !== "accept" && operation !== "reset" && operation !== "remove" && operation !== "leave") {
    redirect(teamHref(practiceId, "invalid"))
  }
  if (operation === "leave" && (!sponsorshipRenewalEnabled() || fieldString(formData, "confirmLeave") !== "yes")) {
    redirect(teamHref(practiceId, "invalid"))
  }

  const actorId = session.user.id
  const result = await withSupporterSponsorshipTransaction(prisma, (tx) => managePracticeDepartureMember(tx, {
    practiceId, memberId, actorId, operation, offerVersion: fieldString(formData, "offerVersion"),
  })).catch((error) => {
    if (error instanceof RejectedDepartureWrite) return { status: error.status, noticeIds: [] }
    throw error
  })
  if (["member-removed", "member-removed-couples", "member-removed-package", "member-left"].includes(result.status)) {
    clearSidebarCalendarContextCache(memberId)
    revalidateCalendarRoutes()
    revalidatePath("/calendar/handoffs")
  }
  revalidatePath("/calendar/team")
  await notifyPracticeDepartureClients(result.noticeIds, actorId)
  if (result.status === "member-left") redirect("/calendar/sponsorship?status=member-left")
  redirect(teamHref(practiceId, result.status))
}

/** Each submission rechecks the owner in the selected practice before changing an invitation. */
export async function managePracticeInvitationAction(formData: FormData) {
  const session = await getCurrentSession()
  if (!session?.user?.id) redirect("/login")
  const practiceId = fieldString(formData, "practiceId")
  if (!practiceId || !(await isCalendarDatabaseReady())) redirect("/calendar/team?status=unavailable")
  const operation = fieldString(formData, "operation")
  if (operation !== "send" && operation !== "revoke" && operation !== "resend") redirect(teamHref(practiceId, "invalid"))

  const termsSelection = operation === "send" ? fieldString(formData, "sponsorshipTerms") : ""
  const [choice, interval] = termsSelection.split("/")
  const sponsorship = termsSelection ? sponsorshipTerms(choice, interval) : undefined
  if (termsSelection && !sponsorship) redirect(teamHref(practiceId, "sponsorshipUnavailable"))

  const actor = { actorId: session.user.id, practiceId }
  const input: Parameters<typeof managePracticeInvitation>[0] = operation === "send"
    ? { ...actor, operation, email: fieldString(formData, "email"), role: fieldString(formData, "role"), sponsorship: sponsorship ?? undefined }
    : { ...actor, operation, id: fieldString(formData, "invitationId"), revision: Number(fieldString(formData, "revision")) }
  const status = await managePracticeInvitation(input, {
    transaction: withPracticeInvitationTransaction,
    deliver: session.user.emailVerified ? getPracticeInvitationDelivery(actor.actorId) : undefined,
    lifetimeHours: Number(process.env.PRACTICE_INVITATION_LIFETIME_HOURS),
  })
  revalidatePath("/calendar/team")
  redirect(teamHref(practiceId, status))
}

/** Accepts only through a user submission. Visiting an email link grants nothing. */
export async function acceptPracticeInvitationAction(formData: FormData) {
  const session = await getCurrentSession()
  const cookieStore = await cookies()
  const token = fieldString(formData, "token") || readPracticeInvitationHandoff(cookieStore)
  if (!token || !validPracticeInviteToken(token) || !(await isCalendarDatabaseReady())) redirect(`${PRACTICE_INVITATION_PATH}?status=unavailable`)
  if (!session?.user?.id) {
    if (!writePracticeInvitationHandoff(cookieStore, token)) redirect(`${PRACTICE_INVITATION_PATH}?status=unavailable`)
    redirect(PRACTICE_INVITATION_LOGIN_PATH)
  }

  const result = await acceptPracticeInvitation({ actorId: session.user.id, token }, {
    transaction: withPracticeInvitationTransaction,
  })
  clearPracticeInvitationHandoff(cookieStore)
  if (result.status === "sponsorship-pending") redirect("/calendar/sponsorship?status=role-accepted")
  if (result.status !== "accepted") redirect(`${PRACTICE_INVITATION_PATH}?status=${result.status}`)
  clearSidebarCalendarContextCache(session.user.id)
  revalidatePath("/calendar")
  redirect(calendarPracticeHref("/calendar", result.practiceId))
}
