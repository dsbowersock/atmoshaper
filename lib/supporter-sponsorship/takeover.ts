import type { PracticeSupporterSponsorship, Prisma, PrismaClient } from "@prisma/client"
import type Stripe from "stripe"
import { hasProviderPersonalFunding, readSponsorshipCheckout } from "./checkout.ts"
import { canManageSupporterSponsorship, isPracticeSponsorshipPractitioner } from "./offers.ts"
import { processorId, SPONSORED_RECOVERY_MS, SPONSORSHIP_PURPOSE, sponsorshipInvoiceSubscription } from "./payment.ts"
import { confirmSponsorshipPrice, sponsorshipTerms } from "./terms.ts"
import { withSupporterSponsorshipTransaction } from "./transaction.ts"

export const DISPATCH_KEY_SAFE_MS = 20 * 3_600_000
const DISPATCH_TIMEOUT_MS = 8_000

/** Revalidate the exact accepted terms and membership in the same serializable write as each provider intent. */
async function currentTakeover(tx: Prisma.TransactionClient, offer: PracticeSupporterSponsorship, sessionId: string) {
  const { payerUserId, beneficiaryUserId } = offer
  if (!payerUserId || !beneficiaryUserId) return null
  const [current, claim, member, authority] = await Promise.all([
    tx.practiceSupporterSponsorship.findUnique({ where: { id: offer.id }, include: { invitation: true } }),
    tx.supporterFundingClaim.findUnique({ where: { userId: beneficiaryUserId } }),
    tx.practiceMembership.findUnique({ where: { practiceId_userId: { practiceId: offer.practiceId, userId: beneficiaryUserId } } }),
    canManageSupporterSponsorship(tx, { actorId: payerUserId, practiceId: offer.practiceId }),
  ])
  if (!current || current.state !== "CHECKOUT_PENDING" || current.renewalStopRequestedAt || current.providerEndedAt
    || current.stripeSubscriptionId || !current.payerAuthorizedAt || !current.billingAcceptanceId || !current.sponsorshipAcceptedAt
    || current.payerUserId !== payerUserId || current.beneficiaryUserId !== beneficiaryUserId
    || current.priceId !== offer.priceId || current.amountCents !== offer.amountCents || current.interval !== offer.interval
    || current.stripeCustomerId !== offer.stripeCustomerId || (current.stripeCheckoutSessionId && current.stripeCheckoutSessionId !== sessionId)
    || current.scheduledStartAt?.getTime() !== offer.scheduledStartAt?.getTime()
    || current.replacesSelfSubscriptionId !== offer.replacesSelfSubscriptionId
    || current.replacesSelfCustomerId !== offer.replacesSelfCustomerId || current.replacesSelfPriceId !== offer.replacesSelfPriceId
    || claim?.sponsorshipId !== offer.id || !authority) return null
  const invite = current.invitation
  // The role was accepted while the invite was usable. The billing date can be months later.
  if (invite ? !current.roleAcceptedAt || current.roleAcceptedAt >= invite.expiresAt || invite.revokedAt || invite.acceptedAt
    || invite.practiceId !== offer.practiceId || invite.role !== "THERAPIST" : !isPracticeSponsorshipPractitioner(member?.role)) return null
  return current
}

async function readOriginalSubscription(stripe: Stripe, offer: PracticeSupporterSponsorship) {
  const { scheduledStartAt, replacesSelfSubscriptionId, replacesSelfCustomerId, replacesSelfPriceId } = offer
  if (!scheduledStartAt || !replacesSelfSubscriptionId || !replacesSelfCustomerId || !replacesSelfPriceId) return null
  const old = await stripe.subscriptions.retrieve(replacesSelfSubscriptionId)
  const [item] = old.items.data
  if (old.id !== replacesSelfSubscriptionId || processorId(old.customer) !== replacesSelfCustomerId
    || (old.metadata.purpose && old.metadata.purpose !== "membership") || old.items.has_more || old.items.data.length !== 1
    || item.price.id !== replacesSelfPriceId || item.current_period_end !== scheduledStartAt.getTime() / 1000 || old.schedule
    || await hasProviderPersonalFunding(stripe, replacesSelfCustomerId, replacesSelfSubscriptionId)) return null
  return old
}

/** A frozen cancellation date and fully accounted original invoices are required before a new payer can fund this period. */
export async function originalTakeoverFundingEnded(stripe: Stripe, offer: PracticeSupporterSponsorship, original?: Stripe.Subscription) {
  const boundary = (offer.scheduledStartAt?.getTime() ?? 0) / 1000
  const old = original ?? await readOriginalSubscription(stripe, offer)
  if (!old || old.status !== "canceled" || (old.cancel_at !== boundary && old.ended_at !== boundary)) return false
  const priorInvoices = await stripe.invoices.list({ subscription: old.id, limit: 100 })
  return !priorInvoices.has_more && priorInvoices.data.every((invoice) => sponsorshipInvoiceSubscription(invoice) === old.id
    && processorId(invoice.customer) === offer.replacesSelfCustomerId
    && (invoice.status === "void" || (invoice.status === "paid" && !invoice.lines.has_more && invoice.lines.data.length
      && invoice.lines.data.every(({ period }) => period.end <= boundary))))
}

/** Verify the dedicated replacement customer independently of the original setup session. */
export async function readTakeoverCustomer(stripe: Stripe, offer: PracticeSupporterSponsorship) {
  if (!offer.stripeCustomerId) return null
  const customer = await stripe.customers.retrieve(offer.stripeCustomerId)
  return !customer.deleted && customer.id === offer.stripeCustomerId && customer.metadata.purpose === SPONSORSHIP_PURPOSE
    && customer.metadata.sponsorshipId === offer.id ? customer : null
}

/** Stripe can restart an old cancellation from a previously issued Portal. Require terminal evidence before payment. */
export async function advanceScheduledSponsorship(db: PrismaClient, stripe: Stripe, offer: PracticeSupporterSponsorship,
  now: Date, env = process.env,
) {
  const started = performance.now()
  const { scheduledStartAt, stripeCustomerId } = offer
  if (offer.state !== "CHECKOUT_PENDING" || offer.renewalStopRequestedAt || offer.providerEndedAt || offer.stripeSubscriptionId
    || !scheduledStartAt || !stripeCustomerId || now.getTime() >= scheduledStartAt.getTime() + SPONSORED_RECOVERY_MS) return false

  const session = await readSponsorshipCheckout(stripe, offer, ["setup_intent.payment_method"])
  if (session?.status !== "complete" || session.subscription) return false
  const setup = session.setup_intent
  if (!setup || typeof setup === "string" || setup.status !== "succeeded" || setup.usage !== "off_session"
    || processorId(setup.customer) !== stripeCustomerId || setup.metadata?.purpose !== SPONSORSHIP_PURPOSE
    || setup.metadata.sponsorshipId !== offer.id) return false
  const method = setup.payment_method
  if (!method || typeof method === "string" || method.type !== "card" || processorId(method.customer) !== stripeCustomerId) return false
  const customer = await readTakeoverCustomer(stripe, offer)
  if (!customer?.address?.country || !customer.address.postal_code) return false

  const terms = sponsorshipTerms(offer.amountChoiceId, offer.interval, env)
  if (terms?.priceId !== offer.priceId || terms.amountCents !== offer.amountCents
    || !(await confirmSponsorshipPrice(stripe, terms))) return false

  const boundary = scheduledStartAt.getTime() / 1000
  const old = await readOriginalSubscription(stripe, offer)
  if (!old) return false
  const recoveryUntil = new Date(scheduledStartAt.getTime() + SPONSORED_RECOVERY_MS)

  if (scheduledStartAt > now) {
    if (old.status !== "active" || (old.cancel_at && old.cancel_at !== boundary)) return false
    const authorized = await withSupporterSponsorshipTransaction(db, async (tx) => {
      const current = await currentTakeover(tx, offer, session.id)
      if (!current) return false
      // Departure and invite revocation contend on this row before the stop can leave the database.
      if (!current.scheduledSelfStopAuthorizedAt) await tx.practiceSupporterSponsorship.update({
        where: { id: offer.id }, data: { scheduledSelfStopAuthorizedAt: now, stripeCheckoutSessionId: session.id },
      })
      return true
    })
    if (!authorized) return false
    const stopped = old.cancel_at === boundary || old.cancel_at_period_end ? old : await stripe.subscriptions.update(old.id,
      { cancel_at: boundary, proration_behavior: "none" }, { idempotencyKey: `atmoshaper-supporter-takeover:${offer.id}:stop-self` })
    if (stopped.id !== old.id || processorId(stopped.customer) !== offer.replacesSelfCustomerId
      || (stopped.cancel_at !== boundary && !(stopped.cancel_at_period_end
        && stopped.items.data[0]?.current_period_end === boundary))) return false
    const recorded = await db.practiceSupporterSponsorship.updateMany({
      where: { id: offer.id, state: "CHECKOUT_PENDING", renewalStopRequestedAt: null, scheduledCardReadyAt: null },
      data: { scheduledCardReadyAt: now, recoveryUntil },
    })
    return Boolean(recorded.count)
  }

  if (!(offer.scheduledSelfStopAuthorizedAt || offer.scheduledCardReadyAt)
    || !(await originalTakeoverFundingEnded(stripe, offer, old))) return false

  const dispatch = await withSupporterSponsorshipTransaction(db, async (tx) => {
    const current = await currentTakeover(tx, offer, session.id)
    if (!current || !(current.scheduledSelfStopAuthorizedAt || current.scheduledCardReadyAt)) return null
    if (current.scheduledDispatchAt) return current.scheduledDispatchAt
    await tx.practiceSupporterSponsorship.update({ where: { id: offer.id },
      data: { scheduledDispatchAt: now, scheduledCardReadyAt: current.scheduledCardReadyAt ?? now, recoveryUntil },
    })
    return now
  })
  if (!dispatch) return false

  const metadata = { purpose: SPONSORSHIP_PURPOSE, sponsorshipId: offer.id }
  const siblings = await stripe.subscriptions.list({ customer: stripeCustomerId, status: "all", limit: 2 })
  if (siblings.has_more || siblings.data.length > 1) return false
  let next = siblings.data[0]
  if (!next) {
    // Once Stripe may have pruned the idempotency key, recover by read only.
    const writeTime = now.getTime() + performance.now() - started
    if (writeTime + DISPATCH_TIMEOUT_MS >= Math.min(recoveryUntil.getTime(), dispatch.getTime() + DISPATCH_KEY_SAFE_MS)) return false
    next = await stripe.subscriptions.create({ customer: stripeCustomerId, default_payment_method: method.id,
      items: [{ price: offer.priceId, quantity: 1 }], automatic_tax: { enabled: true },
      collection_method: "charge_automatically", payment_behavior: "allow_incomplete", metadata,
    }, { idempotencyKey: `atmoshaper-supporter-takeover:${offer.id}:replacement`, timeout: DISPATCH_TIMEOUT_MS, maxNetworkRetries: 0 })
  }
  if (processorId(next.customer) !== stripeCustomerId || next.metadata.purpose !== SPONSORSHIP_PURPOSE
    || next.metadata.sponsorshipId !== offer.id) return false
  await db.practiceSupporterSponsorship.updateMany({ where: { id: offer.id, stripeSubscriptionId: null },
    data: { stripeSubscriptionId: next.id } })
  return true
}
