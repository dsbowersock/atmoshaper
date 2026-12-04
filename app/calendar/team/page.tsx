import Link from "next/link"
import { getCurrentRscSession } from "@/lib/rsc-session"
import { isCalendarDatabaseReady } from "@/lib/calendar-readiness"
import { getPracticeInvitationDelivery } from "@/lib/practice-invitation-mail"
import { FEATURE_KEYS } from "@/lib/membership"
import { hasPracticeSchedulingFeature } from "@/lib/practice-scheduling-access"
import { calendarPracticeHref, calendarPracticeRoleLabel } from "@/lib/calendar-practice-navigation"
import { prisma } from "@/lib/prisma"
import { sponsorshipEnabled } from "@/lib/supporter-sponsorship/terms"
import { SponsorshipTermsOptions } from "../sponsorship/terms-options"
import { AppSurface } from "@/components/ui/app-surface"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { CalendarOperatorShell } from "../calendar-operator-shell"
import { managePracticeInvitationAction, managePracticeMemberAction } from "./actions"

import { PracticeHandoverPanel } from "./handover-panel"

const statuses = {
  sent: "Invitation email sent.",
  revoked: "Invitation revoked.",
  unavailable: "That invitation is unavailable. Refresh the invitation list and try again.",
  denied: "Only a practice owner can manage invitations.",
  featureUnavailable: "This practice’s membership coverage does not currently include invitations.",
  invalid: "Enter one valid email address and choose Therapist or Staff.",
  alreadyIssued: "An invitation is already pending for this address. Use Resend to replace its link.",
  deliveryFailed: "The email could not be confirmed as delivered. Use Resend to replace the previous link.",
  sponsorshipUnavailable: "That sponsorship option is unavailable.",
  sponsorshipPaymentPending: "Sponsorship payment needs to be resolved before changing this invitation.",
  deliveryDisabled: "Practice invitation email is unavailable in this environment.",
  "member-denied": "Only a practice owner can manage another member.",
  "member-unavailable": "That team member or ownership offer is unavailable.",
  "member-removed": "Access and public booking ended. Review upcoming appointments in Appointment handoffs.",
  "member-removed-package": "Access and public booking ended. Contact affected clients to coordinate their linked visits and review separate appointments in Appointment handoffs.",
  "member-removed-couples": "Access and public booking ended. Assign coverage for linked visits in Calendar and review separate appointments in Appointment handoffs.",
  "ownership-offered": "Ownership offer saved. Future bookings stay practice-owned until the practitioner accepts.",
  "ownership-accepted": "Future bookings under this agreement will be practitioner-owned.",
  "ownership-reset": "Future bookings will be practice-owned.",
} as const

/** Reads the selected workspace through current practice membership before listing any invitations. */
export default async function PracticeTeamPage({ searchParams }: {
  searchParams?: Promise<{ practice?: string; status?: string; handover?: string }>
}) {
  const [session, params] = await Promise.all([getCurrentRscSession(), searchParams])
  const requestedPractice = params?.practice
  const membership = session?.user?.id && await isCalendarDatabaseReady()
    ? await prisma.practiceMembership.findFirst({
      where: {
        userId: session.user.id,
        ...(requestedPractice ? { practiceId: requestedPractice } : {}),
      },
      select: { practiceId: true, role: true, supporterBillingGrant: { select: { membershipId: true } }, practice: { select: { name: true, timezone: true, billingDelegatedAt: true } } },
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
  const canBill = Boolean(membership.supporterBillingGrant || (isOwner && !practice.billingDelegatedAt))
  const hasSponsorshipReceipts = !canBill && session?.user?.id && await prisma.practiceSupporterSponsorship.findFirst({
    where: { practiceId, payerUserId: session.user.id, firstPaidAt: { not: null } }, select: { id: true },
  })
  const canInvite = isOwner && await hasPracticeSchedulingFeature(prisma, practiceId, FEATURE_KEYS.practiceInvitations)
  const canDeliver = canInvite && Boolean(session?.user?.emailVerified && getPracticeInvitationDelivery(session.user.id))
  const invitations = isOwner ? await prisma.practiceInvitation.findMany({
    where: { practiceId },
    orderBy: [{ createdAt: "desc" }, { id: "desc" }],
    select: { id: true, email: true, role: true, expiresAt: true, revokedAt: true, acceptedAt: true, revision: true },
  }) : []
  const teamRows = role === "STAFF" ? [] : await prisma.practiceMembership.findMany({
    where: { practiceId, ...(isOwner ? { role: { not: "OWNER" } } : { userId: session!.user.id, role: "THERAPIST" }) },
    select: {
      id: true, userId: true, role: true, practitionerOwnershipOfferedAt: true, practitionerOwnershipAcceptedAt: true,
      user: { select: { name: true, email: true } },
    },
    orderBy: [{ createdAt: "asc" }, { id: "asc" }],
  })
  const status = params?.status && Object.hasOwn(statuses, params.status) ? statuses[params.status as keyof typeof statuses] : null
  const today = new Date()

  return (
    <CalendarOperatorShell width="standard">
      <Button asChild variant="outline" className="self-end">
        <Link href={calendarPracticeHref("/calendar", practiceId)}>Back to Calendar</Link>
      </Button>
      <Button asChild variant="outline" className="self-end">
        <Link href={calendarPracticeHref("/calendar/handoffs", practiceId)}>Appointment handoffs</Link>
      </Button>
      {((canBill && sponsorshipEnabled()) || hasSponsorshipReceipts) && (
        <Button asChild variant="outline" className="self-end">
          <Link href={calendarPracticeHref("/calendar/sponsorship", practiceId)}>{canBill ? "Supporter sponsorship" : "Sponsorship receipts"}</Link>
        </Button>
      )}
      {isOwner && (
        <Button asChild variant="outline" className="self-end">
          <Link href={calendarPracticeHref("/calendar/team/permissions", practiceId)}>Calendar permissions</Link>
        </Button>
      )}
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
            {canDeliver && canBill && sponsorshipEnabled() && <SponsorshipTermsOptions optional />}
            <Button type="submit" disabled={!canDeliver}>Send invitation</Button>
            {!canDeliver && <p className="text-sm text-muted-foreground">{statuses.deliveryDisabled}</p>}
          </form>
        )}
      </AppSurface>
      {session?.user?.id && <PracticeHandoverPanel practiceId={practiceId} actorId={session.user.id}
        isOwner={isOwner} canBill={canBill} isVerified={Boolean(session.user.emailVerified)} status={params?.handover} />}
      {teamRows.length > 0 && (
        <AppSurface title={isOwner ? "Current team members" : "Appointment ownership"}>
          <ul className="space-y-3">
            {teamRows.map((member) => (
              <li key={member.id} className="space-y-2 rounded-md border p-3">
                <p>{member.user.name ?? member.user.email ?? "Practice member"} · {calendarPracticeRoleLabel(member.role)}</p>
                {member.role === "THERAPIST" && <p className="text-sm text-muted-foreground">
                  {member.practitionerOwnershipAcceptedAt ? "Future bookings are practitioner-owned."
                    : member.practitionerOwnershipOfferedAt ? "An offer to make future bookings practitioner-owned is pending."
                      : "Future bookings are practice-owned."}
                </p>}
                <form action={managePracticeMemberAction} className="flex flex-wrap gap-2">
                  <input type="hidden" name="practiceId" value={practiceId} />
                  <input type="hidden" name="memberId" value={member.userId} />
                  <input type="hidden" name="offerVersion" value={member.practitionerOwnershipOfferedAt?.toISOString() ?? ""} />
                  {member.role === "THERAPIST" && isOwner && !member.practitionerOwnershipOfferedAt &&
                    <Button type="submit" variant="outline" name="operation" value="offer">Offer practitioner ownership</Button>}
                  {member.role === "THERAPIST" && isOwner && member.practitionerOwnershipOfferedAt &&
                    <Button type="submit" variant="outline" name="operation" value="reset">Restore practice ownership for future bookings</Button>}
                  {!isOwner && member.practitionerOwnershipOfferedAt && !member.practitionerOwnershipAcceptedAt &&
                    <Button type="submit" name="operation" value="accept">Accept ownership of future bookings</Button>}
                  {isOwner && <Button type="submit" variant="destructive" name="operation" value="remove">Remove member</Button>}
                </form>
              </li>
            ))}
          </ul>
        </AppSurface>
      )}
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
