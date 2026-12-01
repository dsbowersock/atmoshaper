"use server"

import { revalidatePath } from "next/cache"
import { redirect } from "next/navigation"
import { getCurrentSession } from "@/auth"
import { isCalendarDatabaseReady } from "@/lib/calendar-readiness"
import { acceptPracticeInvitation, managePracticeInvitation, validPracticeInviteToken } from "@/lib/practice-invitations"
import { withPracticeInvitationTransaction } from "@/lib/practice-invitation-transaction"
import { getPracticeInvitationDelivery } from "@/lib/practice-invitation-mail"
import { calendarPracticeHref } from "@/lib/calendar-practice-navigation"
import { clearSidebarCalendarContextCache } from "@/lib/sidebar-calendar-context"
import { fieldString } from "../actions/access"

const teamHref = (practiceId: string, status: string) => calendarPracticeHref("/calendar/team", practiceId, { status })

/** Each submission rechecks the owner in the selected practice before changing an invitation. */
export async function managePracticeInvitationAction(formData: FormData) {
  const session = await getCurrentSession()
  if (!session?.user?.id) redirect("/login")
  const practiceId = fieldString(formData, "practiceId")
  if (!practiceId || !(await isCalendarDatabaseReady())) redirect("/calendar/team?status=unavailable")
  const operation = fieldString(formData, "operation")
  if (operation !== "send" && operation !== "revoke" && operation !== "resend") redirect(teamHref(practiceId, "invalid"))

  const actor = { actorId: session.user.id, practiceId }
  const input: Parameters<typeof managePracticeInvitation>[0] = operation === "send"
    ? { ...actor, operation, email: fieldString(formData, "email"), role: fieldString(formData, "role") }
    : { ...actor, operation, id: fieldString(formData, "invitationId"), revision: Number(fieldString(formData, "revision")) }
  const status = await managePracticeInvitation(input, {
    transaction: withPracticeInvitationTransaction,
    deliver: getPracticeInvitationDelivery(),
    lifetimeHours: Number(process.env.PRACTICE_INVITATION_LIFETIME_HOURS),
  })
  revalidatePath("/calendar/team")
  redirect(teamHref(practiceId, status))
}

/** Accepts only through a user submission. Visiting an email link grants nothing. */
export async function acceptPracticeInvitationAction(formData: FormData) {
  const session = await getCurrentSession()
  const token = fieldString(formData, "token")
  if (!validPracticeInviteToken(token) || !(await isCalendarDatabaseReady())) redirect("/calendar/invitation?status=unavailable")
  if (!session?.user?.id) redirect(`/login?callbackUrl=${encodeURIComponent(`/calendar/invitation?token=${token}`)}`)

  const result = await acceptPracticeInvitation({ actorId: session.user.id, token }, {
    transaction: withPracticeInvitationTransaction,
  })
  if (result.status !== "accepted") redirect(`/calendar/invitation?status=${result.status}`)
  clearSidebarCalendarContextCache(session.user.id)
  revalidatePath("/calendar")
  redirect(calendarPracticeHref("/calendar", result.practiceId))
}
