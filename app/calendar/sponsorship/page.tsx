import { getAccountTabHref } from "@/lib/account-page"
import Link from "next/link"
import { prisma } from "@/lib/prisma"
import { getCurrentRscSession } from "@/lib/rsc-session"
import { isCalendarDatabaseReady } from "@/lib/calendar-readiness"
import { legalDocumentAcceptanceId, requiredLegalDocumentsForEvent } from "@/lib/legal-documents"
import { PRIVATE_ROUTE_METADATA } from "@/lib/seo"
import { sponsorshipEnabled, sponsorshipRenewalEnabled } from "@/lib/supporter-sponsorship/terms"
import { isPracticeSponsorshipPractitioner } from "@/lib/supporter-sponsorship/offers"
import { selfPaidRenewalForTakeover } from "@/lib/supporter-sponsorship/funding"
import { Button } from "@/components/ui/button"
import { AppSurface } from "@/components/ui/app-surface"
import { CalendarOperatorShell } from "../calendar-operator-shell"
import { managePracticeMemberAction } from "../team/actions"
import {
  decideSponsorshipAction, manageSupporterBillingGrantAction, offerSponsorshipAction, practiceSponsorshipBillingAction,
} from "./actions"
import { SponsorshipTermsOptions, sponsorshipAmount } from "./terms-options"

export const metadata = PRIVATE_ROUTE_METADATA

const messages: Record<string, string> = {
  "role-accepted": "Practice role accepted. You can now decide on the separate Supporter sponsorship offer.",
  accepted: "Sponsorship accepted. The payer can now authorize and complete Checkout.",
  "funding-in-use": "An existing membership or checkout needs to be resolved before starting this sponsorship.",
  offered: "Sponsorship offered.",
  "already-offered": "This practitioner already has an offer in this practice.",
  withdrawn: "Sponsorship offer withdrawn.",
  unavailable: "This sponsorship action is unavailable.",
  "authority-updated": "Sponsorship billing permission updated.",
  "takeover-accepted": "Renewal takeover accepted. The practice payer can now authorize the charge and set up its card.",
  "renewal-ending": "The sponsorship renewal stop is queued. The practitioner keeps paid coverage and their workspace role.",
  "member-left": "You left the practice. Your workspace access ended and any sponsorship renewal stop has been queued.",
}

const billingMessages: Record<string, string> = {
  "payment-pending": "Awaiting Stripe confirmation of the first payment.",
  "checkout-expired": "The checkout expired. Offer sponsorship again to start a new checkout.",
  "needs-reconciliation": "This checkout needs review before another charge can be attempted.",
  "billing-unavailable": "Sponsorship billing is temporarily unavailable.",
  "takeover-pending": "The card is ready for verification. The practice can only be charged after the previous payer’s subscription ends.",
}

type PracticeOffer = {
  id: string
  state: string
  payerUserId: string | null
  expectedPayerUserId: string | null
  firstInvoiceId: string | null
  amountCents: number
  interval: string
  firstPaidAt: Date | null
  paidThrough: Date | null
  scheduledStartAt: Date | null
  scheduledCardReadyAt: Date | null
  recoveryUntil: Date | null
  renewalInvoiceId: string | null
  renewalStopRequestedAt: Date | null
  renewalStopConfirmedAt: Date | null
  providerEndedAt: Date | null
  beneficiary: { name: string | null; email: string | null } | null
  invitation: { email: string } | null
}

function date(value: Date) {
  return new Intl.DateTimeFormat("en-US", { dateStyle: "medium", timeZone: "UTC" }).format(value)
}

function renewalDate(value: Date) {
  return `${new Intl.DateTimeFormat("en-US", { dateStyle: "medium", timeStyle: "short", timeZone: "UTC" }).format(value)} UTC`
}

/** Uses the signed-in practice membership or beneficiary account before selecting offer information. */
export default async function PracticeSponsorshipPage({ searchParams }: {
  searchParams: Promise<{ practice?: string; status?: string }>
}) {
  const [session, params] = await Promise.all([getCurrentRscSession(), searchParams])
  const actorId = session?.user?.id
  const available = actorId && session.user.emailVerified && await isCalendarDatabaseReady()
  const practice = params.practice
  const enabled = sponsorshipEnabled()
  const message = params.status && Object.hasOwn(messages, params.status) ? messages[params.status] : null

  return (
    <CalendarOperatorShell width="standard">
      <Button asChild variant="outline" className="self-end">
        <Link href={practice ? `/calendar/team?practice=${encodeURIComponent(practice)}` : getAccountTabHref("membership", "/calendar/sponsorship")}>
          {practice ? "Back to practice team" : "Back to membership"}
        </Link>
      </Button>
      <AppSurface title="Supporter sponsorship">
        {message && <p role="status">{message}</p>}
        {!available && <p>Sign in with a verified email to view sponsorship.</p>}
        {available && practice && <PracticeSponsorships actorId={actorId} practiceId={practice} enabled={enabled} status={params.status} />}
        {available && !practice && <PersonalSponsorships actorId={actorId} enabled={enabled} />}
      </AppSurface>
    </CalendarOperatorShell>
  )
}

async function PersonalSponsorships({ actorId, enabled }: { actorId: string; enabled: boolean }) {
  const now = new Date()
  const [rows, takeover, roles] = await Promise.all([prisma.practiceSupporterSponsorship.findMany({
    where: { beneficiaryUserId: actorId, state: { not: "CANCELED" } },
    select: { id: true, state: true, coverageStartsAt: true, paidThrough: true, scheduledStartAt: true,
      recoveryUntil: true, renewalStopRequestedAt: true, providerEndedAt: true, practiceId: true,
      practice: { select: { name: true } } },
    orderBy: { createdAt: "desc" },
  }),
  enabled && sponsorshipRenewalEnabled() ? selfPaidRenewalForTakeover(prisma, actorId, now) : null,
  prisma.practiceMembership.findMany({ where: { userId: actorId, role: "THERAPIST" }, select: { practiceId: true } }),
  ])
  if (!rows.length) return <p>You have no sponsorship offers or coverage.</p>
  return (
    <ul className="space-y-3">
      {rows.map((row) => (
        <li key={row.id} className="space-y-2 rounded-md border p-3">
          <p className="font-medium">{row.practice.name}</p>
          {row.state === "ACTIVE" && row.coverageStartsAt && row.paidThrough ? (
            <p>Supporter coverage from {date(row.coverageStartsAt)} through {date(row.paidThrough)}.</p>
          ) : row.state === "OFFERED" ? (
            <p>The practice has offered to pay for your Supporter membership.</p>
          ) : (
            <p>Your sponsorship is awaiting payment confirmation.</p>
          )}
          {row.scheduledStartAt && row.state !== "ACTIVE" && <p>Selected renewal {renewalDate(row.scheduledStartAt)}.</p>}
          {row.renewalStopRequestedAt && !row.providerEndedAt && <p>Your sponsorship is scheduled to end. Coverage continues through the dates shown.</p>}
          {row.recoveryUntil && row.recoveryUntil > now && row.paidThrough && row.paidThrough <= now && (
            <p>Your Supporter access continues through {renewalDate(row.recoveryUntil)} while your practice reviews coverage.</p>
          )}
          {row.providerEndedAt && <>
            <p>This sponsorship ended. Review coverage options to start new activity that requires Supporter.</p>
            <Button asChild variant="outline"><Link href={getAccountTabHref("membership", "/calendar/sponsorship")}>Review self-payment options</Link></Button>
          </>}
          {(row.state === "OFFERED" || row.state === "ACCEPTED") && (
            <form action={decideSponsorshipAction} className="flex flex-wrap gap-2">
              <input type="hidden" name="sponsorshipId" value={row.id} />
              {row.state === "OFFERED" && enabled && (takeover ? <>
                <input type="hidden" name="expectedRenewal" value={takeover.scheduledStartAt.toISOString()} />
                <p className="basis-full">Your paid coverage continues until {renewalDate(takeover.scheduledStartAt)}. Accepting authorizes your current plan to end on that date once the practice sets up its card.</p>
                <Button name="decision" value="accept">Accept takeover at renewal</Button>
              </> : <Button name="decision" value="accept">Accept sponsorship</Button>)}
              <Button name="decision" value="decline" variant="outline">Decline sponsorship</Button>
            </form>
          )}
          {sponsorshipRenewalEnabled() && row.state === "ACTIVE" && roles.some(({ practiceId }) => practiceId === row.practiceId) && (
            <form action={managePracticeMemberAction}>
              <input type="hidden" name="practiceId" value={row.practiceId} />
              <input type="hidden" name="memberId" value={actorId} />
              <label className="flex items-start gap-2 pb-2"><input type="checkbox" name="confirmLeave" value="yes" required />
                <span>I understand my workspace access ends immediately when I leave.</span>
              </label>
              <Button name="operation" value="leave" variant="outline">Leave practice</Button>
            </form>
          )}
        </li>
      ))}
    </ul>
  )
}

async function PracticeSponsorships({ actorId, practiceId, enabled, status }: {
  actorId: string; practiceId: string; enabled: boolean; status?: string
}) {
  const authority = await prisma.practiceMembership.findUnique({
    where: { practiceId_userId: { practiceId, userId: actorId } },
    select: { role: true, supporterBillingGrant: { select: { membershipId: true } }, practice: { select: { name: true, billingDelegatedAt: true } } },
  })
  if (!authority) {
    return <p>Practice sponsorship requires a current billing role.</p>
  }
  const canManage = Boolean(authority.supporterBillingGrant || (authority.role === "OWNER" && !authority.practice.billingDelegatedAt))
  const [rows, members, invitations] = await Promise.all([
    prisma.practiceSupporterSponsorship.findMany({
      where: { practiceId, state: { not: "CANCELED" }, ...(canManage ? {} : { payerUserId: actorId, firstPaidAt: { not: null } }) },
      select: {
        id: true, state: true, payerUserId: true, expectedPayerUserId: true, firstInvoiceId: true, amountCents: true, interval: true,
        scheduledStartAt: true, scheduledCardReadyAt: true, recoveryUntil: true, renewalInvoiceId: true,
        renewalStopRequestedAt: true, renewalStopConfirmedAt: true, providerEndedAt: true,
        firstPaidAt: true, paidThrough: true, beneficiary: { select: { name: true, email: true } }, invitation: { select: { email: true } },
      },
      orderBy: { createdAt: "desc" },
    }),
    enabled && canManage ? prisma.practiceMembership.findMany({
      where: { practiceId, userId: { not: actorId } },
      select: { id: true, userId: true, role: true, supporterBillingGrant: { select: { membershipId: true } }, user: { select: { name: true, email: true } } },
    }) : [],
    enabled && canManage ? prisma.practiceInvitation.findMany({
      where: { practiceId, role: "THERAPIST", acceptedAt: null, revokedAt: null, expiresAt: { gt: new Date() } },
      select: { id: true, email: true },
    }) : [],
  ])
  const practitioners = members.filter((member) => isPracticeSponsorshipPractitioner(member.role))
  const grantableMembers = members.filter(({ role }) => role !== "OWNER")
  return (
    <div className="space-y-4">
      <h2 className="font-medium">{authority.practice.name}</h2>
      {status && Object.hasOwn(billingMessages, status) && <p role="status">{billingMessages[status]}</p>}
      {rows.length > 0 ? (
        <ul className="space-y-3">{rows.map((row) =>
          <BillingOffer key={row.id} row={row} actorId={actorId} practiceId={practiceId} enabled={enabled && canManage} canManage={canManage} />,
        )}</ul>
      ) : <p>No sponsorships have been offered.</p>}
      {practitioners.length > 0 && (
        <form action={offerSponsorshipAction} className="grid gap-2 rounded-md border p-3">
          <input type="hidden" name="practiceId" value={practiceId} />
          <label className="grid gap-1">Practitioner
            <select name="beneficiaryUserId" defaultValue="" required className="rounded-md border bg-background p-2">
              <option value="" disabled>Choose a practitioner</option>
              {practitioners.map((member) => <option key={member.id} value={member.userId}>{member.user.name ?? member.user.email}</option>)}
            </select>
          </label>
          <SponsorshipTermsOptions />
          <Button>Offer sponsorship</Button>
        </form>
      )}
      {invitations.length > 0 && (
        <form action={offerSponsorshipAction} className="grid gap-2 rounded-md border p-3">
          <input type="hidden" name="practiceId" value={practiceId} />
          <label className="grid gap-1">Pending therapist invitation
            <select name="invitationId" defaultValue="" required className="rounded-md border bg-background p-2">
              <option value="" disabled>Choose an invitation</option>
              {invitations.map((invite) => <option key={invite.id} value={invite.id}>{invite.email}</option>)}
            </select>
          </label>
          <SponsorshipTermsOptions />
          <Button>Add sponsorship to invitation</Button>
        </form>
      )}
      {authority.role === "OWNER" && !authority.practice.billingDelegatedAt && grantableMembers.length > 0 && (
        <div className="space-y-2">
          <h3 className="font-medium">Sponsorship billing permissions</h3>
          {grantableMembers.map((member) => (
            <form action={manageSupporterBillingGrantAction} key={member.id} className="flex flex-wrap items-center gap-2">
              <input type="hidden" name="practiceId" value={practiceId} />
              <input type="hidden" name="membershipId" value={member.id} />
              <span>{member.user.name ?? member.user.email}</span>
              <Button variant="outline" name="operation" value={member.supporterBillingGrant ? "revoke" : "grant"}>
                {member.supporterBillingGrant ? "Remove billing permission" : "Grant billing permission"}
              </Button>
            </form>
          ))}
        </div>
      )}
    </div>
  )
}

function BillingOffer({ row, actorId, practiceId, enabled, canManage }: { row: PracticeOffer; actorId: string; practiceId: string; enabled: boolean; canManage: boolean }) {
  const isPayer = row.payerUserId === actorId
  const authorizing = enabled && row.state === "ACCEPTED" && (!row.expectedPayerUserId || row.expectedPayerUserId === actorId)
  const pending = row.state === "CHECKOUT_PENDING" || row.state === "FIRST_PAYMENT_FAILED"
  const ending = row.renewalStopRequestedAt && !row.providerEndedAt
  const recoverable = row.recoveryUntil && row.recoveryUntil > new Date()
  return (
    <li className="space-y-2 rounded-md border p-3">
      <p className="font-medium">{row.beneficiary?.name ?? row.beneficiary?.email ?? row.invitation?.email}</p>
      <p>{sponsorshipAmount(row.amountCents, row.interval)} plus applicable tax.</p>
      {row.state === "OFFERED" && <p>Awaiting practitioner consent.</p>}
      {row.state === "ACCEPTED" && <p>Practitioner accepted. Awaiting payer authorization.</p>}
      {pending && <p>{isPayer && row.state === "FIRST_PAYMENT_FAILED"
        ? "First payment failed. Open the invoice to recover payment."
        : "Awaiting first payment confirmation."}</p>}
      {row.state === "ACTIVE" && row.firstPaidAt && row.paidThrough && <p>First payment {date(row.firstPaidAt)}. Paid through {date(row.paidThrough)}.</p>}
      {row.scheduledStartAt && row.state !== "ACTIVE" && <p>Selected renewal {renewalDate(row.scheduledStartAt)}.</p>}
      {row.scheduledCardReadyAt && pending && <p>Awaiting the previous coverage end and first payment confirmation.</p>}
      {isPayer && row.renewalInvoiceId && recoverable && <p>Renewal payment needs attention by {renewalDate(row.recoveryUntil!)}.</p>}
      {ending && <p>{row.renewalStopConfirmedAt ? "Renewal stop confirmed." : "Renewal stop queued."}</p>}
      {row.providerEndedAt && <p>This sponsorship ended.</p>}
      <form action={practiceSponsorshipBillingAction} className="flex flex-wrap gap-2">
        <input type="hidden" name="practiceId" value={practiceId} />
        <input type="hidden" name="sponsorshipId" value={row.id} />
        {authorizing && (
          <div className="grow space-y-2">
            {row.scheduledStartAt && <input type="hidden" name="expectedRenewal" value={row.scheduledStartAt.toISOString()} />}
            <label className="flex items-start gap-2">
              <input type="checkbox" name="recurringAuthorized" value="yes" required />
              <span>I authorize the practice’s recurring charge of {sponsorshipAmount(row.amountCents, row.interval)} plus applicable tax{row.scheduledStartAt ? ` starting at renewal on ${renewalDate(row.scheduledStartAt)}` : ""}, renewing each {row.interval} until canceled.</span>
            </label>
            {requiredLegalDocumentsForEvent("checkout").map((document) => (
              <label key={document.key} className="flex items-start gap-2">
                <input type="checkbox" name="acceptedLegalDocuments" value={legalDocumentAcceptanceId(document)} required />
                <span>I accept the <Link className="underline" href={`/legal/${document.slug}`}>{document.shortLabel}</Link>.</span>
              </label>
            ))}
            <Button name="operation" value="checkout">{row.scheduledStartAt ? "Authorize and set up card" : "Authorize and open Stripe Checkout"}</Button>
          </div>
        )}
        {enabled && isPayer && row.state === "CHECKOUT_PENDING" && !ending && !row.scheduledCardReadyAt && <Button name="operation" value="checkout">Continue Stripe Checkout</Button>}
        {isPayer && ((canManage && recoverable && row.renewalInvoiceId) || row.firstInvoiceId && (canManage || row.firstPaidAt)) && <Button name="operation" value="invoice" variant="outline">Open Stripe invoice</Button>}
        {canManage && sponsorshipRenewalEnabled() && row.state === "ACTIVE" && !ending && !row.providerEndedAt && (
          <Button name="operation" value="end-renewal" variant="outline" formNoValidate>End renewal and keep practice role</Button>
        )}
        {canManage && (row.state === "OFFERED" || row.state === "ACCEPTED") &&
          <Button name="operation" value="withdraw" variant="outline" formNoValidate>Withdraw offer</Button>}
      </form>
    </li>
  )
}
