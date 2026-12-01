import type { PracticeSupporterSponsorship, Prisma, PrismaClient } from "@prisma/client"
import type Stripe from "stripe"
import { canManageSupporterSponsorship, cancelUnstartedSponsorship } from "./offers.ts"
import { closeUnfundedSponsorshipCheckout, readSponsorshipCheckout } from "./checkout.ts"
import { processorId, SPONSORED_RECOVERY_MS, SPONSORSHIP_PURPOSE, sponsorshipInvoiceSubscription } from "./payment.ts"
import { reconcileSupporterSponsorship } from "./settlement.ts"
import { DISPATCH_KEY_SAFE_MS, originalTakeoverFundingEnded, readTakeoverCustomer } from "./takeover.ts"
import { withSupporterSponsorshipTransaction } from "./transaction.ts"

type Sponsorship = Pick<PracticeSupporterSponsorship,
  "id" | "state" | "beneficiaryUserId" | "paidThrough" | "renewalStopRequestedAt" | "providerEndedAt">

/** Leave the funding claim in place until the provider confirms the old payer can no longer be charged. */
export async function recordRenewalEnd(tx: Prisma.TransactionClient, offer: Sponsorship, now: Date) {
  if (offer.renewalStopRequestedAt || offer.providerEndedAt) return
  if (offer.state === "OFFERED" || offer.state === "ACCEPTED") {
    await cancelUnstartedSponsorship(tx, offer.id)
    return
  }
  const recorded = await tx.practiceSupporterSponsorship.updateMany({
    where: { id: offer.id, state: offer.state, renewalStopRequestedAt: null, providerEndedAt: null },
    data: { renewalStopRequestedAt: now },
  })
  if (recorded.count && offer.beneficiaryUserId && offer.paidThrough) {
    await tx.supporterSponsorshipNotice.createMany({ skipDuplicates: true, data: [{
      sponsorshipId: offer.id, recipientUserId: offer.beneficiaryUserId,
      kind: "RENEWAL_ENDING", coverageBoundary: offer.paidThrough,
    }] })
  }
}

/** A current practice billing administrator can stop sponsorship without changing workspace access. */
export async function requestSponsorshipRenewalEnd(tx: Prisma.TransactionClient, input: {
  actorId: string; practiceId: string; sponsorshipId: string
}, now = new Date()) {
  if (!(await canManageSupporterSponsorship(tx, input))) return "denied"
  const offer = await tx.practiceSupporterSponsorship.findUnique({ where: { id: input.sponsorshipId, practiceId: input.practiceId } })
  if (!offer || offer.state !== "ACTIVE" || offer.providerEndedAt) return "unavailable"
  await recordRenewalEnd(tx, offer, now)
  return "renewal-ending"
}

/** Queue the funding stop in the same transaction as roster departure. No network call can delay access removal. */
export async function endSponsorshipOnDeparture(tx: Prisma.TransactionClient, practiceId: string, userId: string, now: Date) {
  const offers = await tx.practiceSupporterSponsorship.findMany({
    where: { practiceId, beneficiaryUserId: userId, state: { not: "CANCELED" }, providerEndedAt: null },
  })
  for (const offer of offers) await recordRenewalEnd(tx, offer, now)
}

const TERMINAL_STATUSES = new Set(["canceled", "incomplete_expired"])

/** Release an empty dispatch only after all POSTs are fenced by both deadlines and fresh provider reads. */
async function closeEmptyTakeoverDispatch(db: Pick<PrismaClient, "$transaction">, stripe: Stripe,
  offer: PracticeSupporterSponsorship, now: Date) {
  if (!offer.scheduledStartAt || !(offer.scheduledDispatchAt || offer.scheduledSelfStopAuthorizedAt)
    || now.getTime() < Math.max((offer.scheduledDispatchAt?.getTime() ?? 0) + DISPATCH_KEY_SAFE_MS,
      offer.scheduledStartAt.getTime() + SPONSORED_RECOVERY_MS)
    || !(await readTakeoverCustomer(stripe, offer)) || !(await originalTakeoverFundingEnded(stripe, offer))) return null
  const recoveryUntil = new Date(offer.scheduledStartAt.getTime() + SPONSORED_RECOVERY_MS)
  return withSupporterSponsorshipTransaction(db, async (tx) => {
    const stored = await tx.practiceSupporterSponsorship.updateMany({
      where: { id: offer.id, state: "CHECKOUT_PENDING", stripeSubscriptionId: null, firstInvoiceId: null,
        providerEndedAt: null, scheduledDispatchAt: offer.scheduledDispatchAt, scheduledSelfStopAuthorizedAt: offer.scheduledSelfStopAuthorizedAt },
      data: { state: "CANCELED", providerEndedAt: now, scheduledCardReadyAt: offer.scheduledCardReadyAt ?? now, recoveryUntil },
    })
    if (!stored.count) return null
    await tx.supporterFundingClaim.deleteMany({ where: { sponsorshipId: offer.id } })
    return offer.beneficiaryUserId
  })
}

/** A replacement payer must wait until Stripe can no longer collect for the previous sponsor. */
export async function reconcileSponsorshipRenewalEnd(
  db: Pick<PrismaClient, "practiceSupporterSponsorship" | "$transaction">, stripe: Stripe, offer: PracticeSupporterSponsorship, now: Date,
) {
  const expiredRecovery = Boolean(offer.recoveryUntil && offer.recoveryUntil <= now)
  const pendingFirstPayment = offer.state === "CHECKOUT_PENDING" || offer.state === "FIRST_PAYMENT_FAILED"
  const missedTakeover = Boolean(pendingFirstPayment && offer.scheduledStartAt
    && offer.scheduledStartAt.getTime() + SPONSORED_RECOVERY_MS <= now.getTime())
  if (offer.providerEndedAt || !offer.beneficiaryUserId) return null

  let subscriptionId = offer.stripeSubscriptionId
  const stopping = Boolean(offer.renewalStopRequestedAt || expiredRecovery || missedTakeover)
  if (pendingFirstPayment && offer.stripeCustomerId) {
    let session = await readSponsorshipCheckout(stripe, offer)
    if (session?.status === "open" && stopping && !subscriptionId && !offer.scheduledDispatchAt) {
      const expired = await stripe.checkout.sessions.expire(session.id)
      if (expired.id !== session.id || expired.status !== "expired" || expired.subscription) return null
      session = expired
    }
    if (!subscriptionId && !offer.scheduledDispatchAt && !offer.scheduledSelfStopAuthorizedAt && session && !session.subscription
      && (session.status === "expired" || (stopping && session.mode === "setup" && session.status === "complete"))) {
      return closeUnfundedSponsorshipCheckout(db, offer.id)
    }
    if (!offer.scheduledStartAt) {
      const sessionSubscriptionId = processorId(session?.subscription)
      if (session?.status !== "complete" || !sessionSubscriptionId
        || (subscriptionId && sessionSubscriptionId !== subscriptionId)) return null
      subscriptionId = sessionSubscriptionId
    } else if (!stopping && (session?.status !== "complete" || session.subscription)) {
      return null
    }
  }
  if (!subscriptionId && offer.stripeCustomerId && (offer.scheduledDispatchAt || (stopping && offer.scheduledSelfStopAuthorizedAt))) {
    const result = await stripe.subscriptions.list({ customer: offer.stripeCustomerId, status: "all", limit: 2 })
    if (result.has_more || result.data.length > 1) return null
    if (!result.data.length) return closeEmptyTakeoverDispatch(db, stripe, offer, now)
    subscriptionId = result.data[0].id
  }
  if (!subscriptionId || !offer.stripeCustomerId) return null
  const subscription = await stripe.subscriptions.retrieve(subscriptionId)
  if (subscription.id !== subscriptionId || processorId(subscription.customer) !== offer.stripeCustomerId
    || subscription.metadata.purpose !== SPONSORSHIP_PURPOSE || subscription.metadata.sponsorshipId !== offer.id) return null

  const keepThrough = offer.paidThrough && offer.paidThrough > now
  if (keepThrough && !TERMINAL_STATUSES.has(subscription.status)) {
    if (!stopping) return null
    const periodEnd = subscription.items.data[0]?.current_period_end
    if (subscription.items.has_more || subscription.items.data.length !== 1 || periodEnd !== offer.paidThrough!.getTime() / 1000) return null
    const stopped = subscription.cancel_at_period_end ? subscription : await stripe.subscriptions.update(subscriptionId,
      { cancel_at_period_end: true }, { idempotencyKey: `atmoshaper-supporter-end:${offer.id}:${periodEnd}` })
    if (stopped.cancel_at_period_end) await db.practiceSupporterSponsorship.updateMany({
      where: { id: offer.id, paidThrough: offer.paidThrough, renewalStopConfirmedAt: null }, data: { renewalStopConfirmedAt: now },
    })
    return null
  }
  if (keepThrough || (!pendingFirstPayment && offer.recoveryUntil && offer.recoveryUntil > now && !stopping)) return null

  const listRelevantInvoices = async () => {
    // Include drafts and open invoices for the exact subscription. No bounded
    // query may approve a replacement if Stripe reports additional pages.
    const result = await stripe.invoices.list({ subscription: subscriptionId, limit: 100 })
    if (result.has_more || result.data.some((invoice) => sponsorshipInvoiceSubscription(invoice) !== subscriptionId
      || processorId(invoice.customer) !== offer.stripeCustomerId)) return null
    return result.data
  }
  const invoices = await listRelevantInvoices()
  if (!invoices) return null
  const provider = { invoice: (id: string) => stripe.invoices.retrieve(id), subscription: (id: string) => stripe.subscriptions.retrieve(id) }
  for (const invoice of invoices) {
    if (pendingFirstPayment && invoice.billing_reason !== "subscription_create") continue
    const event = invoice.status === "paid" ? "invoice.payment_succeeded"
      : invoice.status === "open" && !stopping ? "invoice.payment_failed" : null
    if (!event) continue
    const changed = await reconcileSupporterSponsorship(db, provider, event, invoice.id, now)
    if (changed) return changed
  }
  if (!stopping && !TERMINAL_STATUSES.has(subscription.status)) return null

  const terminal = TERMINAL_STATUSES.has(subscription.status) ? subscription : await stripe.subscriptions.cancel(subscriptionId,
    { invoice_now: false, prorate: false })
  if (!TERMINAL_STATUSES.has(terminal.status)) return null

  const afterCancel = await listRelevantInvoices()
  if (!afterCancel) return null
  for (const invoice of afterCancel) {
    if (invoice.status === "open" || invoice.status === "uncollectible") {
      const voided = await stripe.invoices.voidInvoice(invoice.id, {}, { idempotencyKey: `atmoshaper-supporter-void:${offer.id}:${invoice.id}` })
      if (voided.status !== "void") return null
    } else if (invoice.status === "draft") {
      const finalized = await stripe.invoices.finalizeInvoice(invoice.id, { auto_advance: false }, {
        idempotencyKey: `atmoshaper-supporter-freeze:${offer.id}:${invoice.id}`,
      })
      if (finalized.status !== "open") return null
      const voided = await stripe.invoices.voidInvoice(invoice.id, {}, { idempotencyKey: `atmoshaper-supporter-void:${offer.id}:${invoice.id}` })
      if (voided.status !== "void") return null
    } else if (invoice.status === "paid") {
      const renewed = await reconcileSupporterSponsorship(db, provider, "invoice.payment_succeeded", invoice.id, now)
      if (renewed) return renewed
      // A paid but unreconciled charge at the boundary also fences replacement.
      const historicallyPaid = offer.state === "ACTIVE" && (invoice.id === offer.firstInvoiceId
        || (offer.paidThrough && !invoice.lines.has_more && invoice.lines.data.length > 0
          && invoice.lines.data.every(({ period }) => period.end * 1000 <= offer.paidThrough!.getTime())))
      if (!historicallyPaid && invoice.amount_paid > 0) return null
    } else if (invoice.status !== "void") return null
  }

  if (offer.recoveryUntil && offer.recoveryUntil > now) return null

  return withSupporterSponsorshipTransaction(db, async (tx) => {
    const stored = await tx.practiceSupporterSponsorship.updateMany({
      where: { id: offer.id, state: offer.state, providerEndedAt: null, paidThrough: offer.paidThrough, recoveryUntil: offer.recoveryUntil },
      data: { providerEndedAt: now, renewalStopConfirmedAt: now,
        ...(offer.state !== "ACTIVE" && { state: "CANCELED" as const }) },
    })
    if (!stored.count) return null
    await tx.supporterFundingClaim.deleteMany({ where: { sponsorshipId: offer.id } })
    return offer.beneficiaryUserId
  })
}
