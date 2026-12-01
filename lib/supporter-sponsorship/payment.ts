export const SPONSORSHIP_PURPOSE = "supporter_sponsorship"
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

function stripeId(ref?: StripeReference) {
  return typeof ref === "string" ? ref : ref?.id
}

export function sponsorshipInvoiceSubscription(invoice: SponsorshipInvoice) {
  return stripeId(invoice.parent?.subscription_details?.subscription)
}

function validSeconds(value: number | null): value is number {
  return Number.isSafeInteger(value) && value! > 0 && value! < 8_640_000_000_000
}

/** Matches current Stripe evidence to the payer's frozen first-payment contract. */
export function sponsorshipInvoiceOutcome(
  eventType: string, offer: InvoiceOffer, invoice: SponsorshipInvoice, subscription: SponsorshipSubscription,
) {
  const [item] = subscription.items.data
  if (!invoice.id || !offer.stripeCustomerId || subscription.metadata.purpose !== SPONSORSHIP_PURPOSE
    || subscription.metadata.sponsorshipId !== offer.id || subscription.id !== sponsorshipInvoiceSubscription(invoice)
    || stripeId(invoice.customer) !== offer.stripeCustomerId || stripeId(subscription.customer) !== offer.stripeCustomerId
    || invoice.billing_reason !== "subscription_create" || invoice.collection_method !== "charge_automatically"
    || invoice.currency !== "usd" || invoice.subtotal !== offer.amountCents || invoice.amount_due < offer.amountCents
    || subscription.items.has_more || subscription.items.data.length !== 1
    || item?.price.id !== offer.priceId || item.price.currency !== "usd" || item.price.unit_amount !== offer.amountCents
    || item.quantity !== 1) return null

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
