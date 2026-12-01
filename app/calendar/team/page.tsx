import Link from "next/link"
import { getCurrentRscSession } from "@/lib/rsc-session"
import { isCalendarDatabaseReady } from "@/lib/calendar-readiness"
import { getPracticeInvitationDelivery } from "@/lib/practice-invitation-mail"
import { FEATURE_KEYS, getUserEntitlementState } from "@/lib/membership"
import { calendarPracticeHref, calendarPracticeRoleLabel } from "@/lib/calendar-practice-navigation"
import { prisma } from "@/lib/prisma"
import { AppSurface } from "@/components/ui/app-surface"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { CalendarOperatorShell } from "../calendar-operator-shell"
import { managePracticeInvitationAction } from "./actions"

const statuses = {
  sent: "Invitation email sent.",
  revoked: "Invitation revoked.",
  unavailable: "That invitation is unavailable. Refresh the invitation list and try again.",
  denied: "Only a practice owner can manage invitations.",
  featureUnavailable: "Your membership does not currently include practice invitations.",
  invalid: "Enter one valid email address and choose Therapist or Staff.",
  alreadyIssued: "An invitation is already pending for this address. Use Resend to replace its link.",
  deliveryFailed: "The email could not be confirmed as delivered. Use Resend to replace the previous link.",
  deliveryDisabled: "Practice invitation email is unavailable in this environment.",
} as const

/** Reads the selected workspace through current practice membership before listing any invitations. */
export default async function PracticeTeamPage({ searchParams }: {
  searchParams?: Promise<{ practice?: string; status?: string }>
}) {
  const [session, params] = await Promise.all([getCurrentRscSession(), searchParams])
  const requestedPractice = params?.practice
  const membership = session?.user?.id && await isCalendarDatabaseReady()
    ? await prisma.practiceMembership.findFirst({
      where: {
        userId: session.user.id,
        ...(requestedPractice ? { practiceId: requestedPractice } : {}),
      },
      select: { practiceId: true, role: true, practice: { select: { name: true, timezone: true } } },
      orderBy: [{ createdAt: "asc" }, { id: "asc" }],
    }) : null

  if (!membership) {
    return (
      <CalendarOperatorShell width="standard">
        <AppSurface title="Practice team" description="Choose a practice you belong to in Calendar.">
          <Button asChild variant="outline"><Link href="/calendar">Open Calendar</Link></Button>
        </AppSurface>
      </CalendarOperatorShell>
    )
  }

  const { practiceId, practice, role } = membership
  const isOwner = role === "OWNER"
  const entitlements = isOwner && session?.user?.id ? await getUserEntitlementState(prisma, session.user.id) : null
  const canInvite = entitlements?.hasFeature(FEATURE_KEYS.practiceInvitations) ?? false
  const canDeliver = canInvite && Boolean(session?.user?.emailVerified && getPracticeInvitationDelivery(session.user.id))
  const invitations = isOwner ? await prisma.practiceInvitation.findMany({
    where: { practiceId },
    orderBy: [{ createdAt: "desc" }, { id: "desc" }],
    select: { id: true, email: true, role: true, expiresAt: true, revokedAt: true, acceptedAt: true, revision: true },
  }) : []
  const status = params?.status && Object.hasOwn(statuses, params.status) ? statuses[params.status as keyof typeof statuses] : null
  const today = new Date()

  return (
    <CalendarOperatorShell width="standard">
      <Button asChild variant="outline" className="self-end">
        <Link href={calendarPracticeHref("/calendar", practiceId)}>Back to Calendar</Link>
      </Button>
      <AppSurface title={practice.name} description={`Your practice role is ${calendarPracticeRoleLabel(role)}.`}>
        {status && <p role="status">{status}</p>}
        {isOwner && !canInvite && (
          <p className="text-sm text-muted-foreground">{statuses.featureUnavailable}{" "}
            <Link className="underline" href="/pricing">See membership options</Link>
          </p>
        )}
        {canInvite && (
          <form action={managePracticeInvitationAction} className="grid max-w-md gap-3">
            <input type="hidden" name="practiceId" value={practiceId} />
            <input type="hidden" name="operation" value="send" />
            <div className="space-y-1">
              <Label htmlFor="practice-invitation-email">Teammate email</Label>
              <Input id="practice-invitation-email" name="email" type="email" maxLength={320} required disabled={!canDeliver} />
            </div>
            <div className="space-y-1">
              <Label htmlFor="practice-invitation-role">Practice role</Label>
              <select className="block w-full rounded-md border bg-background p-2" id="practice-invitation-role" name="role" required disabled={!canDeliver}>
                <option value="THERAPIST">Therapist</option>
                <option value="STAFF">Staff</option>
              </select>
            </div>
            <Button type="submit" disabled={!canDeliver}>Send invitation</Button>
            {!canDeliver && <p className="text-sm text-muted-foreground">{statuses.deliveryDisabled}</p>}
          </form>
        )}
      </AppSurface>
      {isOwner && invitations.length > 0 && (
        <AppSurface title="Invitations">
          <ul className="space-y-3">
            {invitations.map((invite) => (
              <li key={invite.id} className="flex flex-wrap items-center justify-between gap-2 rounded-md border p-3">
                <div className="min-w-0 break-words">
                  <p>{invite.email}</p>
                  <p className="text-sm text-muted-foreground">
                    {calendarPracticeRoleLabel(invite.role)} · {invite.acceptedAt ? "Accepted"
                      : invite.revokedAt ? "Revoked"
                        : invite.expiresAt <= today ? "Expired"
                          : `Expires ${invite.expiresAt.toLocaleString("en-US", { timeZone: practice.timezone, timeZoneName: "short" })}`}
                  </p>
                </div>
                {!invite.acceptedAt && (
                  <form action={managePracticeInvitationAction} className="flex gap-2">
                    <input type="hidden" name="practiceId" value={practiceId} />
                    <input type="hidden" name="invitationId" value={invite.id} />
                    <input type="hidden" name="revision" value={invite.revision} />
                    {canDeliver && <Button type="submit" variant="outline" name="operation" value="resend">Resend</Button>}
                    {!invite.revokedAt && invite.expiresAt > today
                      && <Button type="submit" variant="outline" name="operation" value="revoke">Revoke</Button>}
                  </form>
                )}
              </li>
            ))}
          </ul>
        </AppSurface>
      )}
    </CalendarOperatorShell>
  )
}
