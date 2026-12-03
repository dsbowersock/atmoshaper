import type { PracticeSupporterSponsorship, Prisma, PrismaClient } from "@prisma/client"
import type Stripe from "stripe"
import { acceptedDocumentIdsFromInput, missingRequiredLegalDocuments, recordLegalAcceptances } from "../legal-acceptance.js"
import { legalDocumentAcceptanceId, requiredLegalDocumentsForEvent } from "../legal-documents.js"
import { hasSubscriptionBlockingNewCheckout } from "../membership.js"
import { getPublicLaunchControls } from "../public-launch-controls.js"
import { classifyStripeCheckoutSessionPurpose } from "../stripe-billing.js"
import { canManageSupporterSponsorship, cancelUnstartedSponsorship, isPracticeSponsorshipPractitioner } from "./offers.ts"
import { processorId, SPONSORSHIP_PURPOSE } from "./payment.ts"
import { confirmSponsorshipPrice, sponsorshipRenewalEnabled, sponsorshipTerms } from "./terms.ts"
import { withSupporterSponsorshipTransaction } from "./transaction.ts"

type Input = {
  actorId: string; practiceId: string; sponsorshipId: string; returnUrl: string
  authorizationAccepted: boolean; legalAcceptedIds: unknown; expectedRenewal?: string
}

const CHECKOUT_EXPIRY_MINUTES = 60
const pending = (state: PracticeSupporterSponsorship["state"]) =>
  state === "CHECKOUT_PENDING" || state === "FIRST_PAYMENT_FAILED"

/** Recover only the original session from its dedicated customer. A truncated or conflicting list proves nothing. */
export async function readSponsorshipCheckout(stripe: Stripe, offer: PracticeSupporterSponsorship, expand?: string[]) {
  const customer = offer.stripeCustomerId
  if (!customer) return null
  let id = offer.stripeCheckoutSessionId
  if (!id) {
    const sessions = await stripe.checkout.sessions.list({ customer, limit: 2 })
    if (sessions.has_more || sessions.data.length !== 1) return null
    id = sessions.data[0].id
  }
  const session = await stripe.checkout.sessions.retrieve(id, expand ? { expand } : undefined)
  return session.id === id && processorId(session.customer) === customer
    && session.mode === (offer.scheduledStartAt ? "setup" : "subscription")
    && session.metadata?.purpose === SPONSORSHIP_PURPOSE && session.metadata.sponsorshipId === offer.id
    ? session : null
}

/** Keep expiry from releasing a claim when an authorized provider operation may still resolve. */
export async function closeUnfundedSponsorshipCheckout(db: Pick<PrismaClient, "$transaction">, id: string) {
  return withSupporterSponsorshipTransaction(db, async (tx) => {
    const offer = await tx.practiceSupporterSponsorship.findUnique({ where: { id } })
    if (offer?.state !== "CHECKOUT_PENDING" || offer.firstInvoiceId || offer.stripeSubscriptionId
      || offer.scheduledSelfStopAuthorizedAt || offer.scheduledDispatchAt) return null
    await cancelUnstartedSponsorship(tx, id)
    return offer.beneficiaryUserId
  })
}

/** Claims authorization before creating anything at Stripe. Recovery stays with the authorizing payer. */
export async function openSponsorshipCheckout(
  db: Pick<PrismaClient, "$transaction" | "practiceSupporterSponsorship">,
  stripe: Stripe,
  input: Input,
  { now = new Date(), env = process.env } = {},
) {
  if (!getPublicLaunchControls(env).supporterCheckoutOpen) return { status: "unavailable" } as const
  const first = await withSupporterSponsorshipTransaction(db, async (tx) => {
    if (!(await canManageSupporterSponsorship(tx, input))) return null
    const offer = await tx.practiceSupporterSponsorship.findUnique({
      where: { id: input.sponsorshipId, practiceId: input.practiceId },
      include: { beneficiary: { select: { stripeCustomer: true } } },
    })
    if (!offer || offer.renewalStopRequestedAt || (offer.state === "ACCEPTED" && !input.authorizationAccepted)
      || !offer.beneficiaryUserId || offer.beneficiaryUserId === input.actorId
      || (offer.payerUserId && offer.payerUserId !== input.actorId)
      || (offer.expectedPayerUserId && offer.expectedPayerUserId !== input.actorId)) return null
    return offer
  })
  if (!first) return { status: "unavailable" } as const
  const takeover = Boolean(first.scheduledStartAt)
  if (takeover && (!sponsorshipRenewalEnabled(env) || (first.state === "ACCEPTED"
    && (first.scheduledStartAt!.toISOString() !== input.expectedRenewal || first.scheduledStartAt! <= now)))) {
    return { status: "unavailable" } as const
  }

  const documents = requiredLegalDocumentsForEvent("checkout")
  if (first.state === "ACCEPTED") {
    const acceptedDocumentIds = acceptedDocumentIdsFromInput(input.legalAcceptedIds)
    if (missingRequiredLegalDocuments({ documents, acceptedDocumentIds }).length) return { status: "unavailable" } as const
    const terms = sponsorshipTerms(first.amountChoiceId, first.interval, env)
    if (terms?.priceId !== first.priceId || terms.amountCents !== first.amountCents) return { status: "unavailable" } as const
    const personalCustomer = first.beneficiary?.stripeCustomer?.stripeCustomerId
    if ((takeover && personalCustomer !== first.replacesSelfCustomerId)
      || (personalCustomer && await hasProviderPersonalFunding(stripe, personalCustomer, first.replacesSelfSubscriptionId ?? undefined))
      || !(await confirmSponsorshipPrice(stripe, terms))) return { status: "unavailable" } as const
  }
  const claimed = await withSupporterSponsorshipTransaction(db, async (tx) => {
    if (!(await canManageSupporterSponsorship(tx, input))) return null
    const offer = await tx.practiceSupporterSponsorship.findUnique({
      where: { id: first.id, practiceId: input.practiceId },
      include: { invitation: true, beneficiary: { select: { email: true, emailVerified: true } } },
    })
    const payer = await tx.user.findUnique({ where: { id: input.actorId }, select: { email: true, emailVerified: true } })
    if (!offer || offer.renewalStopRequestedAt || !payer?.email || !payer.emailVerified || !offer.beneficiaryUserId || !offer.beneficiary?.emailVerified
      || !offer.sponsorshipAcceptedAt || offer.beneficiaryUserId === input.actorId
      || (offer.payerUserId && offer.payerUserId !== input.actorId)
      || (offer.expectedPayerUserId && offer.expectedPayerUserId !== input.actorId)) return null
    if (pending(offer.state)) return offer
    if (offer.state !== "ACCEPTED" || !input.authorizationAccepted) return null
    const terms = sponsorshipTerms(offer.amountChoiceId, offer.interval, env)
    if (terms?.priceId !== offer.priceId || terms.amountCents !== offer.amountCents) return null

    const claim = await tx.supporterFundingClaim.findUnique({ where: { userId: offer.beneficiaryUserId } })
    const subscriptions = await tx.membershipSubscription.findMany({
      where: { userId: offer.beneficiaryUserId }, select: { status: true, membershipLevel: true, stripeSubscriptionId: true },
    })
    if (claim?.sponsorshipId !== offer.id || hasSubscriptionBlockingNewCheckout(subscriptions.filter((subscription) =>
      !offer.replacesSelfSubscriptionId || offer.replacesSelfSubscriptionId !== subscription.stripeSubscriptionId))
      || !(await beneficiaryStillEligible(tx, offer, now))) return null

    await recordLegalAcceptances({ prismaClient: tx, userId: input.actorId, documents })
    const updated = await tx.practiceSupporterSponsorship.update({
      where: { id: offer.id },
      data: {
        state: "CHECKOUT_PENDING", payerUserId: input.actorId, payerAuthorizedAt: now,
        billingAcceptanceId: documents.map(legalDocumentAcceptanceId).join(","),
        dispatchStartedAt: now, checkoutExpiresAt: new Date(now.getTime() + CHECKOUT_EXPIRY_MINUTES * 60_000),
      },
    })
    return updated
  })
  if (!claimed) return { status: "unavailable" } as const
  const offer = claimed
  const metadata = { purpose: SPONSORSHIP_PURPOSE, sponsorshipId: offer.id }

  if (offer.firstInvoiceId) return { status: "payment-pending" } as const
  if (!offer.checkoutExpiresAt || !offer.dispatchStartedAt) return { status: "unavailable" } as const
  let customerId = offer.stripeCustomerId
  if (!customerId) {
    // Create one customer per offer to keep both personal and other sponsored invoices private.
    // Stripe may prune keys after 24 hours, so recovery never re-creates an old customer.
    if (now >= offer.checkoutExpiresAt) return { status: "needs-reconciliation" } as const
    const customer = await stripe.customers.create({ metadata }, {
      idempotencyKey: `atmoshaper-supporter-sponsorship:${offer.id}:customer`,
    })
    customerId = customer.id
    await db.practiceSupporterSponsorship.updateMany({
      where: { id: offer.id, stripeCustomerId: null }, data: { stripeCustomerId: customerId },
    })
  }

  let session: Stripe.Checkout.Session | undefined
  if (offer.stripeCheckoutSessionId) {
    session = await stripe.checkout.sessions.retrieve(offer.stripeCheckoutSessionId)
  } else if (now.getTime() + 30 * 60_000 < offer.checkoutExpiresAt.getTime()) {
    session = await stripe.checkout.sessions.create({
      ...(takeover ? { mode: "setup", currency: "usd", setup_intent_data: { metadata } } : {
        mode: "subscription", automatic_tax: { enabled: true },
        line_items: [{ price: offer.priceId, quantity: 1 }], subscription_data: { metadata },
      }),
      customer: customerId, payment_method_types: ["card"],
      billing_address_collection: "required", customer_update: { address: "auto" },
      metadata,
      client_reference_id: offer.id, success_url: input.returnUrl, cancel_url: input.returnUrl,
      expires_at: Math.floor(offer.checkoutExpiresAt.getTime() / 1000),
    }, { idempotencyKey: `atmoshaper-supporter-sponsorship:${offer.id}:checkout` })
  } else {
    const sessions = await stripe.checkout.sessions.list({ customer: customerId, limit: 2 })
    if (sessions.has_more || sessions.data.length > 1) return { status: "needs-reconciliation" } as const
    session = sessions.data[0]
  }

  if (!session) {
    if (offer.checkoutExpiresAt <= now) return { status: "needs-reconciliation" } as const
    return { status: "payment-pending" } as const
  }
  if (processorId(session.customer) !== customerId || session.mode !== (takeover ? "setup" : "subscription")
    || session.metadata?.purpose !== SPONSORSHIP_PURPOSE || session.metadata.sponsorshipId !== offer.id) {
    return { status: "needs-reconciliation" } as const
  }
  await db.practiceSupporterSponsorship.updateMany({
    where: { id: offer.id, stripeCheckoutSessionId: null }, data: { stripeCheckoutSessionId: session.id },
  })
  if (session.status === "expired" && !session.subscription) {
    await closeUnfundedSponsorshipCheckout(db, offer.id)
    return { status: "checkout-expired" } as const
  }
  if (takeover && session.status === "complete") return { status: "takeover-pending" } as const
  const url = session.status === "open" ? stripeHostedUrl(session.url, "checkout.stripe.com") : null
  return url ? { status: "open", url } as const : { status: "payment-pending" } as const
}

async function beneficiaryStillEligible(
  tx: Prisma.TransactionClient, offer: PracticeSupporterSponsorship & {
    invitation: { email: string; role: string; acceptedAt: Date | null; expiresAt: Date; revokedAt: Date | null } | null
    beneficiary: { email: string | null } | null
  }, now: Date,
) {
  if (offer.invitation) {
    const invite = offer.invitation
    return Boolean(offer.roleAcceptedAt && !invite.revokedAt && !invite.acceptedAt
      && invite.expiresAt > now && invite.role === "THERAPIST"
      && invite.email === offer.beneficiary?.email?.trim().toLowerCase())
  }
  const member = await tx.practiceMembership.findUnique({
    where: { practiceId_userId: { practiceId: offer.practiceId, userId: offer.beneficiaryUserId! } },
  })
  return isPracticeSponsorshipPractitioner(member?.role)
}

/** Pre-feature sessions and provider-only subscriptions can outlive local membership snapshots. */
export async function hasProviderPersonalFunding(stripe: Stripe, customer: string, allowedSubscription?: string) {
  const [sessions, subscriptions] = await Promise.all([
    stripe.checkout.sessions.list({ customer, status: "open", limit: 100 }),
    stripe.subscriptions.list({ customer, status: "all", limit: 100 }),
  ])
  return sessions.has_more || subscriptions.has_more
    || sessions.data.some((entry) => classifyStripeCheckoutSessionPurpose(entry) === "membership")
    || hasSubscriptionBlockingNewCheckout(subscriptions.data.filter((entry) =>
      entry.id !== allowedSubscription && (!entry.metadata.purpose || entry.metadata.purpose === "membership"),
    ))
}

export function stripeHostedUrl(value: string | null | undefined, hostname: string) {
  if (!value) return null
  const parsed = URL.parse(value)
  return parsed?.protocol === "https:" && parsed.host === hostname && !parsed.username && !parsed.password ? parsed.href : null
}

/** The named payer retains their own paid receipt after changing workspace billing authority. */
export async function sponsorshipInvoiceUrl(
  db: Prisma.TransactionClient, stripe: Stripe, input: Pick<Input, "actorId" | "practiceId" | "sponsorshipId">,
) {
  const offer = await db.practiceSupporterSponsorship.findUnique({
    where: { id: input.sponsorshipId, practiceId: input.practiceId, payerUserId: input.actorId },
    select: { firstInvoiceId: true, renewalInvoiceId: true, recoveryUntil: true, stripeCustomerId: true, firstPaidAt: true },
  })
  if (!offer) return null
  const canManage = await canManageSupporterSponsorship(db, input)
  const activeRecovery = canManage && (!offer.recoveryUntil || offer.recoveryUntil > new Date())
  const invoiceId = activeRecovery ? offer.renewalInvoiceId ?? offer.firstInvoiceId : offer.firstPaidAt ? offer.firstInvoiceId : null
  if (!invoiceId) return null
  const invoice = await stripe.invoices.retrieve(invoiceId)
  if (!offer.stripeCustomerId || invoice.id !== invoiceId || processorId(invoice.customer) !== offer.stripeCustomerId) return null
  return stripeHostedUrl(invoice.hosted_invoice_url, "invoice.stripe.com")
}
