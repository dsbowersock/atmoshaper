import type { PracticeSupporterSponsorship, PrismaClient } from "@prisma/client"
import type Stripe from "stripe"
import { hasProviderPersonalFunding } from "./checkout.ts"
import { canManageSupporterSponsorship } from "./offers.ts"
import { SPONSORED_RECOVERY_MS, SPONSORSHIP_PURPOSE, sponsorshipInvoiceSubscription } from "./payment.ts"
import { processorId } from "./renewal.ts"
import { confirmSponsorshipPrice, sponsorshipTerms } from "./terms.ts"
import { withSupporterSponsorshipTransaction } from "./transaction.ts"

const DISPATCH_KEY_SAFE_MS = 20 * 3_600_000

/** Stripe can restart an old cancellation from a previously issued Portal. Require terminal evidence before payment. */
export async function advanceScheduledSponsorship(db: PrismaClient, stripe: Stripe, offer: PracticeSupporterSponsorship,
  now: Date, env = process.env,
) {
  const { scheduledStartAt, replacesSelfSubscriptionId, replacesSelfCustomerId, replacesSelfPriceId,
    stripeCustomerId, stripeCheckoutSessionId, payerUserId, beneficiaryUserId } = offer
  if (offer.state !== "CHECKOUT_PENDING" || offer.renewalStopRequestedAt || offer.providerEndedAt || offer.stripeSubscriptionId
    || !offer.payerAuthorizedAt || !offer.billingAcceptanceId || !offer.sponsorshipAcceptedAt || !scheduledStartAt
    || !replacesSelfSubscriptionId || !replacesSelfCustomerId || !replacesSelfPriceId || !stripeCustomerId
    || !stripeCheckoutSessionId || !payerUserId || !beneficiaryUserId || now.getTime() >= scheduledStartAt.getTime() + SPONSORED_RECOVERY_MS
    || !(await canManageSupporterSponsorship(db, { actorId: payerUserId, practiceId: offer.practiceId }))) return false

  const session = await stripe.checkout.sessions.retrieve(stripeCheckoutSessionId, { expand: ["setup_intent.payment_method"] })
  if (session.id !== stripeCheckoutSessionId || session.status !== "complete" || session.mode !== "setup"
    || processorId(session.customer) !== stripeCustomerId || session.metadata?.purpose !== SPONSORSHIP_PURPOSE
    || session.metadata.sponsorshipId !== offer.id) return false
  const setup = session.setup_intent
  if (!setup || typeof setup === "string" || setup.status !== "succeeded" || setup.usage !== "off_session"
    || processorId(setup.customer) !== stripeCustomerId || setup.metadata?.purpose !== SPONSORSHIP_PURPOSE
    || setup.metadata.sponsorshipId !== offer.id) return false
  const method = setup.payment_method
  if (!method || typeof method === "string" || method.type !== "card" || processorId(method.customer) !== stripeCustomerId) return false
  const customer = await stripe.customers.retrieve(stripeCustomerId)
  if (customer.deleted || !customer.address?.country || !customer.address.postal_code) return false

  const boundary = scheduledStartAt.getTime() / 1000
  const old = await stripe.subscriptions.retrieve(replacesSelfSubscriptionId)
  const [item] = old.items.data
  if (old.id !== replacesSelfSubscriptionId || processorId(old.customer) !== replacesSelfCustomerId
    || (old.metadata.purpose && old.metadata.purpose !== "membership") || old.items.has_more || old.items.data.length !== 1
    || item.price.id !== replacesSelfPriceId || item.current_period_end !== boundary || old.schedule
    || await hasProviderPersonalFunding(stripe, replacesSelfCustomerId, replacesSelfSubscriptionId)) return false

  if (scheduledStartAt > now) {
    if (old.status !== "active" && old.status !== "canceled") return false
    const stopped = old.cancel_at_period_end || old.status === "canceled" ? old : await stripe.subscriptions.update(old.id,
      { cancel_at_period_end: true }, { idempotencyKey: `atmoshaper-supporter-takeover:${offer.id}:stop-self` })
    if (!stopped.cancel_at_period_end && stopped.status !== "canceled") return false
    const recorded = await db.practiceSupporterSponsorship.updateMany({
      where: { id: offer.id, state: "CHECKOUT_PENDING", renewalStopRequestedAt: null, scheduledCardReadyAt: null },
      data: { scheduledCardReadyAt: now, recoveryUntil: new Date(scheduledStartAt.getTime() + SPONSORED_RECOVERY_MS) },
    })
    return Boolean(recorded.count)
  }

  if (!offer.scheduledCardReadyAt || old.status !== "canceled") return false
  const priorInvoices = await stripe.invoices.list({ subscription: old.id, limit: 100 })
  if (priorInvoices.has_more || priorInvoices.data.some((invoice) => sponsorshipInvoiceSubscription(invoice) !== old.id
    || processorId(invoice.customer) !== replacesSelfCustomerId
    || (invoice.status !== "void" && (invoice.status !== "paid" || invoice.lines.has_more || !invoice.lines.data.length
      || invoice.lines.data.some(({ period }) => period.end > boundary))))) return false

  const terms = sponsorshipTerms(offer.amountChoiceId, offer.interval, env)
  if (terms?.priceId !== offer.priceId || terms.amountCents !== offer.amountCents
    || !(await confirmSponsorshipPrice(stripe, terms))) return false

  const dispatch = await withSupporterSponsorshipTransaction(db, async (tx) => {
    const [current, claim, member, authority] = await Promise.all([
      tx.practiceSupporterSponsorship.findUnique({ where: { id: offer.id }, include: { invitation: true } }),
      tx.supporterFundingClaim.findUnique({ where: { userId: beneficiaryUserId } }),
      tx.practiceMembership.findUnique({ where: { practiceId_userId: { practiceId: offer.practiceId, userId: beneficiaryUserId } } }),
      canManageSupporterSponsorship(tx, { actorId: payerUserId, practiceId: offer.practiceId }),
    ])
    if (!current || current.state !== "CHECKOUT_PENDING" || current.renewalStopRequestedAt || current.stripeSubscriptionId
      || claim?.sponsorshipId !== offer.id || !authority
      || (current.invitation ? !current.roleAcceptedAt || current.invitation.revokedAt : member?.role !== "THERAPIST")) return null
    if (current.scheduledDispatchAt) return current.scheduledDispatchAt
    await tx.practiceSupporterSponsorship.update({ where: { id: offer.id }, data: { scheduledDispatchAt: now } })
    return now
  })
  if (!dispatch) return false

  const metadata = { purpose: SPONSORSHIP_PURPOSE, sponsorshipId: offer.id }
  const siblings = await stripe.subscriptions.list({ customer: stripeCustomerId, status: "all", limit: 2 })
  if (siblings.has_more || siblings.data.length > 1) return false
  let next = siblings.data[0]
  if (!next) {
    // Once Stripe may have pruned the idempotency key, recover by read only.
    if (now.getTime() - dispatch.getTime() >= DISPATCH_KEY_SAFE_MS) return false
    next = await stripe.subscriptions.create({ customer: stripeCustomerId, default_payment_method: method.id,
      items: [{ price: offer.priceId, quantity: 1 }], automatic_tax: { enabled: true },
      collection_method: "charge_automatically", payment_behavior: "allow_incomplete", metadata,
    }, { idempotencyKey: `atmoshaper-supporter-takeover:${offer.id}:replacement` })
  }
  if (processorId(next.customer) !== stripeCustomerId || next.metadata.purpose !== SPONSORSHIP_PURPOSE
    || next.metadata.sponsorshipId !== offer.id) return false
  await db.practiceSupporterSponsorship.updateMany({ where: { id: offer.id, stripeSubscriptionId: null },
    data: { stripeSubscriptionId: next.id } })
  return true
}
