import type { PracticeSupporterSponsorship, Prisma, PrismaClient } from "@prisma/client"
import type Stripe from "stripe"
import { canManageSupporterSponsorship, cancelUnstartedSponsorship } from "./offers.ts"
import { SPONSORED_RECOVERY_MS, SPONSORSHIP_PURPOSE, sponsorshipInvoiceSubscription } from "./payment.ts"
import { reconcileSupporterSponsorship } from "./settlement.ts"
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

export function processorId(value: string | { id: string } | null | undefined) {
  return typeof value === "string" ? value : value?.id
}

const TERMINAL_STATUSES = new Set(["canceled", "incomplete_expired"])

/** A replacement payer must wait until Stripe can no longer collect for the previous sponsor. */
export async function reconcileSponsorshipRenewalEnd(
  db: Pick<PrismaClient, "practiceSupporterSponsorship" | "$transaction">, stripe: Stripe, offer: PracticeSupporterSponsorship, now: Date,
) {
  const expiredRecovery = Boolean(offer.recoveryUntil && offer.recoveryUntil <= now)
  const missedTakeover = Boolean(offer.state === "CHECKOUT_PENDING" && offer.scheduledStartAt
    && offer.scheduledStartAt.getTime() + SPONSORED_RECOVERY_MS <= now.getTime())
  if (offer.providerEndedAt || !offer.beneficiaryUserId) return null

  let subscriptionId = offer.stripeSubscriptionId
  const stopping = Boolean(offer.renewalStopRequestedAt || expiredRecovery || missedTakeover)
  if (!subscriptionId && stopping && (offer.stripeCheckoutSessionId || offer.stripeCustomerId)) {
    let session: Stripe.Checkout.Session | null = offer.stripeCheckoutSessionId
      ? await stripe.checkout.sessions.retrieve(offer.stripeCheckoutSessionId) : null
    if (!session && offer.stripeCustomerId) {
      const result = await stripe.checkout.sessions.list({ customer: offer.stripeCustomerId, limit: 2 })
      if (result.has_more || result.data.length !== 1) return null
      session = result.data[0]
    }
    if (!session) return null
    if (session.metadata?.purpose !== SPONSORSHIP_PURPOSE || session.metadata.sponsorshipId !== offer.id
      || processorId(session.customer) !== offer.stripeCustomerId) return null
    if (session.status === "open") session = await stripe.checkout.sessions.expire(session.id)
    if ((session.status === "expired" || (session.mode === "setup" && session.status === "complete"))
      && !session.subscription && !offer.scheduledDispatchAt) {
      await withSupporterSponsorshipTransaction(db, async (tx) => {
        const latest = await tx.practiceSupporterSponsorship.findUnique({ where: { id: offer.id } })
        if (latest?.state === "CHECKOUT_PENDING" && !latest.firstInvoiceId && !latest.stripeSubscriptionId) {
          await cancelUnstartedSponsorship(tx, offer.id)
        }
      })
      return offer.beneficiaryUserId
    }
    subscriptionId = processorId(session.subscription) ?? null
  }
  if (!subscriptionId && offer.stripeCustomerId && offer.scheduledDispatchAt) {
    const result = await stripe.subscriptions.list({ customer: offer.stripeCustomerId, status: "all", limit: 2 })
    if (result.has_more || result.data.length !== 1) return null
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
  if (keepThrough || (offer.recoveryUntil && offer.recoveryUntil > now && !stopping)) return null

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
