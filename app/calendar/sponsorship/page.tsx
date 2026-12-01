import Link from "next/link"
import { prisma } from "@/lib/prisma"
import { getCurrentRscSession } from "@/lib/rsc-session"
import { isCalendarDatabaseReady } from "@/lib/calendar-readiness"
import { legalDocumentAcceptanceId, requiredLegalDocumentsForEvent } from "@/lib/legal-documents"
import { PRIVATE_ROUTE_METADATA } from "@/lib/seo"
import { sponsorshipEnabled } from "@/lib/supporter-sponsorship/terms"
import { Button } from "@/components/ui/button"
import { AppSurface } from "@/components/ui/app-surface"
import { CalendarOperatorShell } from "../calendar-operator-shell"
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
}

const billingMessages: Record<string, string> = {
  "payment-pending": "Awaiting Stripe confirmation of the first payment.",
  "checkout-expired": "The checkout expired. Offer sponsorship again to start a new checkout.",
  "needs-reconciliation": "This checkout needs review before another charge can be attempted.",
  "billing-unavailable": "Sponsorship billing is temporarily unavailable.",
}

type PracticeOffer = {
  id: string
  state: string
  payerUserId: string | null
  firstInvoiceId: string | null
  amountCents: number
  interval: string
  firstPaidAt: Date | null
  paidThrough: Date | null
  beneficiary: { name: string | null; email: string | null } | null
  invitation: { email: string } | null
}

function date(value: Date) {
  return new Intl.DateTimeFormat("en-US", { dateStyle: "medium", timeZone: "UTC" }).format(value)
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
        <Link href={practice ? `/calendar/team?practice=${encodeURIComponent(practice)}` : "/account?tab=membership"}>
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
  const rows = await prisma.practiceSupporterSponsorship.findMany({
    where: { beneficiaryUserId: actorId, state: { not: "CANCELED" } },
    select: { id: true, state: true, coverageStartsAt: true, paidThrough: true, practice: { select: { name: true } } },
    orderBy: { createdAt: "desc" },
  })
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
          {(row.state === "OFFERED" || row.state === "ACCEPTED") && (
            <form action={decideSponsorshipAction} className="flex flex-wrap gap-2">
              <input type="hidden" name="sponsorshipId" value={row.id} />
              {row.state === "OFFERED" && enabled && <Button name="decision" value="accept">Accept sponsorship</Button>}
              <Button name="decision" value="decline" variant="outline">Decline sponsorship</Button>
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
    select: { role: true, supporterBillingGrant: { select: { membershipId: true } }, practice: { select: { name: true } } },
  })
  if (!authority || (authority.role !== "OWNER" && !authority.supporterBillingGrant)) {
    return <p>Practice sponsorship requires a current billing role.</p>
  }
  const [rows, members, invitations] = await Promise.all([
    prisma.practiceSupporterSponsorship.findMany({
      where: { practiceId, state: { not: "CANCELED" } },
      select: {
        id: true, state: true, payerUserId: true, firstInvoiceId: true, amountCents: true, interval: true,
        firstPaidAt: true, paidThrough: true, beneficiary: { select: { name: true, email: true } }, invitation: { select: { email: true } },
      },
      orderBy: { createdAt: "desc" },
    }),
    enabled ? prisma.practiceMembership.findMany({
      where: { practiceId, role: { not: "OWNER" }, userId: { not: actorId } },
      select: { id: true, userId: true, role: true, supporterBillingGrant: { select: { membershipId: true } }, user: { select: { name: true, email: true } } },
    }) : [],
    enabled ? prisma.practiceInvitation.findMany({
      where: { practiceId, role: "THERAPIST", acceptedAt: null, revokedAt: null, expiresAt: { gt: new Date() } },
      select: { id: true, email: true },
    }) : [],
  ])
  const therapists = members.filter((member) => member.role === "THERAPIST")
  return (
    <div className="space-y-4">
      <h2 className="font-medium">{authority.practice.name}</h2>
      {status && Object.hasOwn(billingMessages, status) && <p role="status">{billingMessages[status]}</p>}
      {rows.length > 0 ? (
        <ul className="space-y-3">{rows.map((row) =>
          <BillingOffer key={row.id} row={row} actorId={actorId} practiceId={practiceId} enabled={enabled} />,
        )}</ul>
      ) : <p>No sponsorships have been offered.</p>}
      {therapists.length > 0 && (
        <form action={offerSponsorshipAction} className="grid gap-2 rounded-md border p-3">
          <input type="hidden" name="practiceId" value={practiceId} />
          <label className="grid gap-1">Therapist
            <select name="beneficiaryUserId" defaultValue="" required className="rounded-md border bg-background p-2">
              <option value="" disabled>Choose a therapist</option>
              {therapists.map((member) => <option key={member.id} value={member.userId}>{member.user.name ?? member.user.email}</option>)}
            </select>
          </label>
          <SponsorshipTermsOptions />
          <Button>Offer sponsorship to therapist</Button>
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
      {authority.role === "OWNER" && members.length > 0 && (
        <div className="space-y-2">
          <h3 className="font-medium">Sponsorship billing permissions</h3>
          {members.map((member) => (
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

function BillingOffer({ row, actorId, practiceId, enabled }: { row: PracticeOffer; actorId: string; practiceId: string; enabled: boolean }) {
  const isPayer = row.payerUserId === actorId
  const authorizing = enabled && row.state === "ACCEPTED"
  const pending = row.state === "CHECKOUT_PENDING" || row.state === "FIRST_PAYMENT_FAILED"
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
      <form action={practiceSponsorshipBillingAction} className="flex flex-wrap gap-2">
        <input type="hidden" name="practiceId" value={practiceId} />
        <input type="hidden" name="sponsorshipId" value={row.id} />
        {authorizing && (
          <div className="grow space-y-2">
            <label className="flex items-start gap-2">
              <input type="checkbox" name="recurringAuthorized" value="yes" required />
              <span>I authorize the practice’s recurring charge of {sponsorshipAmount(row.amountCents, row.interval)} plus applicable tax, renewing each {row.interval} until canceled.</span>
            </label>
            {requiredLegalDocumentsForEvent("checkout").map((document) => (
              <label key={document.key} className="flex items-start gap-2">
                <input type="checkbox" name="acceptedLegalDocuments" value={legalDocumentAcceptanceId(document)} required />
                <span>I accept the <Link className="underline" href={`/legal/${document.slug}`}>{document.shortLabel}</Link>.</span>
              </label>
            ))}
            <Button name="operation" value="checkout">Authorize and open Stripe Checkout</Button>
          </div>
        )}
        {enabled && isPayer && row.state === "CHECKOUT_PENDING" && <Button name="operation" value="checkout">Continue Stripe Checkout</Button>}
        {isPayer && row.firstInvoiceId && <Button name="operation" value="invoice" variant="outline">Open Stripe invoice</Button>}
        {(row.state === "OFFERED" || row.state === "ACCEPTED") &&
          <Button name="operation" value="withdraw" variant="outline" formNoValidate>Withdraw offer</Button>}
      </form>
    </li>
  )
}
