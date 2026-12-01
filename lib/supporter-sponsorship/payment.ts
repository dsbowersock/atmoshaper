export const SPONSORSHIP_PURPOSE = "supporter_sponsorship"
export const SPONSORED_RECOVERY_MS = 7 * 86_400_000
export { STRIPE_SPONSORSHIP_INVOICE_EVENTS as SPONSORSHIP_INVOICE_EVENTS } from "../stripe-webhook-contract.js"

type InvoiceOffer = { id: string; priceId: string; amountCents: number; stripeCustomerId: string | null }
type StripeReference = string | { id: string } | null
export type SponsorshipInvoice = {
  id?: string
  customer: StripeReference
  currency: string
  subtotal: number
  amount_due: number
  amount_paid: number
  status?: string | null
  attempted: boolean
  collection_method: string
  billing_reason: string | null
  parent?: { subscription_details?: { subscription: StripeReference } | null } | null
  status_transitions: { paid_at: number | null }
  lines?: { has_more?: boolean; data: {
    period: { start: number; end: number }
    amount: number
    quantity: number | null
    pricing?: { price_details?: { price: StripeReference } | null } | null
    parent?: { subscription_item_details?: { subscription: string | null; proration: boolean } | null } | null
  }[] }
}
export type SponsorshipSubscription = {
  id: string
  customer: StripeReference
  metadata: Record<string, string>
  status: string
  items: { has_more?: boolean; data: {
    price: { id: string; currency: string; unit_amount: number | null }
    quantity?: number
    current_period_start: number
    current_period_end: number
  }[] }
}

export function processorId(ref?: StripeReference) {
  return typeof ref === "string" ? ref : ref?.id
}

export function sponsorshipInvoiceSubscription(invoice: SponsorshipInvoice) {
  return processorId(invoice.parent?.subscription_details?.subscription)
}

function validSeconds(value: number | null): value is number {
  return Number.isSafeInteger(value) && value! > 0 && value! < 8_640_000_000_000
}

function matchesSponsorshipInvoice(offer: InvoiceOffer, invoice: SponsorshipInvoice, subscription: SponsorshipSubscription) {
  const [item] = subscription.items.data
  return Boolean(invoice.id && offer.stripeCustomerId && subscription.metadata.purpose === SPONSORSHIP_PURPOSE
    && subscription.metadata.sponsorshipId === offer.id && subscription.id === sponsorshipInvoiceSubscription(invoice)
    && processorId(invoice.customer) === offer.stripeCustomerId && processorId(subscription.customer) === offer.stripeCustomerId
    && invoice.collection_method === "charge_automatically" && invoice.currency === "usd"
    && invoice.subtotal === offer.amountCents && invoice.amount_due >= offer.amountCents
    && !subscription.items.has_more && subscription.items.data.length === 1
    && item?.price.id === offer.priceId && item.price.currency === "usd" && item.price.unit_amount === offer.amountCents
    && item.quantity === 1)
}

/** Matches current Stripe evidence to the payer's frozen first-payment contract. */
export function sponsorshipInvoiceOutcome(
  eventType: string, offer: InvoiceOffer, invoice: SponsorshipInvoice, subscription: SponsorshipSubscription,
) {
  const [item] = subscription.items.data
  if (!invoice.id || invoice.billing_reason !== "subscription_create"
    || !matchesSponsorshipInvoice(offer, invoice, subscription)) return null

  const identity = { invoiceId: invoice.id, subscriptionId: subscription.id }
  if (eventType === "invoice.payment_failed" && invoice.status === "open" && invoice.attempted && invoice.amount_paid === 0) {
    return { kind: "failed", ...identity } as const
  }
  const paidAt = invoice.status_transitions.paid_at
  if (eventType !== "invoice.payment_succeeded" || invoice.status !== "paid" || !invoice.attempted
    || invoice.amount_paid < invoice.amount_due || subscription.status !== "active"
    || !validSeconds(paidAt) || !validSeconds(item.current_period_start) || !validSeconds(item.current_period_end)
    || item.current_period_start > paidAt || paidAt >= item.current_period_end) return null

  return {
    kind: "paid", ...identity, paidAt: new Date(paidAt * 1000),
    startsAt: new Date(item.current_period_start * 1000),
    paidThrough: new Date(item.current_period_end * 1000),
  } as const
}

/** A delayed recurring invoice proves its own service period, even after the subscription item has advanced. */
export function sponsorshipRenewalOutcome(
  eventType: string, offer: InvoiceOffer, invoice: SponsorshipInvoice, subscription: SponsorshipSubscription,
) {
  const lines = invoice.lines
  if (!invoice.id || invoice.billing_reason !== "subscription_cycle" || !matchesSponsorshipInvoice(offer, invoice, subscription)
    || !lines || lines.has_more || lines.data.length !== 1) return null
  const [line] = lines.data
  const details = line.parent?.subscription_item_details
  if (details?.subscription !== subscription.id || details.proration || line.amount !== offer.amountCents
    || line.quantity !== 1 || processorId(line.pricing?.price_details?.price) !== offer.priceId
    || !validSeconds(line.period.start) || !validSeconds(line.period.end) || line.period.end <= line.period.start
    || !invoice.attempted) return null

  const startsAt = new Date(line.period.start * 1000)
  const identity = { invoiceId: invoice.id, startsAt }
  if (eventType === "invoice.payment_failed" && invoice.status === "open" && invoice.amount_paid === 0) {
    return { kind: "failed", ...identity } as const
  }
  const paidAt = invoice.status_transitions.paid_at
  if (eventType !== "invoice.payment_succeeded" || invoice.status !== "paid" || invoice.amount_paid < invoice.amount_due
    || !validSeconds(paidAt) || paidAt < line.period.start || paidAt >= line.period.end) return null

  return { kind: "paid", ...identity, paidThrough: new Date(line.period.end * 1000) } as const
}
