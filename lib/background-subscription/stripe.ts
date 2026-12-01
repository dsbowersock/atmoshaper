import { createHash } from "node:crypto"
import type Stripe from "stripe"
import { BACKGROUND_SUBSCRIPTION_LEVEL } from "../membership.js"
import { BACKGROUND_SUBSCRIPTION_PURPOSE } from "./config.ts"

type StripeBackgroundCheckout = Pick<Stripe, "checkout" | "prices" | "subscriptions">
type BackgroundOffer = { priceId: string; taxCode: string }
type CheckoutRequest = {
  userId: string
  customerId: string
  offer: BackgroundOffer
  successUrl: string
  cancelUrl: string
}

export function processorId(object: unknown): string | null {
  if (typeof object === "string") return object || null
  return object && typeof object === "object" && "id" in object && typeof object.id === "string"
    ? object.id || null
    : null
}

export function backgroundIdempotencyKey(operation: string, ...parts: string[]) {
  return `atmoshaper-backgrounds-${operation}-${createHash("sha256").update(JSON.stringify(parts)).digest("hex")}`
}

export function isTerminalBackgroundSubscription(status: string) {
  return status === "canceled" || status === "incomplete_expired"
}

function matchBackgroundSession(session: Stripe.Checkout.Session, input: CheckoutRequest) {
  return session.mode === "subscription"
    && processorId(session.customer) === input.customerId
    && session.client_reference_id === input.userId
    && session.metadata?.purpose === BACKGROUND_SUBSCRIPTION_PURPOSE
    && session.metadata.userId === input.userId
}

async function verifiedPrice(stripe: StripeBackgroundCheckout, offer: BackgroundOffer) {
  const price = await stripe.prices.retrieve(offer.priceId, { expand: ["product"] })
  const product = price.product
  if (price.id !== offer.priceId || !price.active || price.type !== "recurring"
    || price.recurring?.usage_type !== "licensed" || price.billing_scheme !== "per_unit"
    || typeof price.unit_amount !== "number" || price.unit_amount <= 0
    || !product || typeof product === "string" || !("active" in product) || !product.active
    || product.metadata.purpose !== BACKGROUND_SUBSCRIPTION_PURPOSE
    || processorId(product.tax_code) !== offer.taxCode) {
    throw new Error("Background subscription Price and tax classification are unavailable.")
  }
}

/**
 * The isolated customer has one Checkout lineage. Reuse its open session and
 * derive a single create key from the latest terminal session, so concurrent
 * requests and ambiguous responses cannot open parallel payable sessions.
 */
export async function startStripeBackgroundCheckout(stripe: StripeBackgroundCheckout, input: CheckoutRequest) {
  const { customerId, userId, offer, successUrl, cancelUrl } = input
  const subscriptions = await stripe.subscriptions.list({ customer: customerId, status: "all", limit: 100 })
  if (subscriptions.has_more) throw new Error("Background subscription history could not be fully verified.")
  if (subscriptions.data.some(({ status }) => !isTerminalBackgroundSubscription(status))) {
    return { kind: "manage" } as const
  }

  const sessions = await stripe.checkout.sessions.list({ customer: customerId, limit: 2 })
  const latest = sessions.data[0]
  if (latest) {
    if (!matchBackgroundSession(latest, input)) throw new Error("Background Checkout ownership could not be verified.")
    if (latest.status === "open") {
      const current = await stripe.checkout.sessions.retrieve(latest.id)
      if (current.id !== latest.id) throw new Error("Background Checkout identity changed.")
      if (current.status !== "open") return { kind: "manage" } as const
      return confirmedCheckout(current, input)
    }
    if (latest.status === "complete") {
      // Read the exact subscription when an older subscription could have
      // fallen outside the first list after the initial Checkout confirmation.
      const subscriptionId = processorId(latest.subscription)
      const subscription = subscriptions.data.find(({ id }) => id === subscriptionId)
      if (!subscription || !isTerminalBackgroundSubscription(subscription.status)) {
        return { kind: "manage" } as const
      }
    } else if (latest.status !== "expired") {
      throw new Error("Background Checkout state could not be verified.")
    }
  }

  await verifiedPrice(stripe, offer)
  const metadata = {
    purpose: BACKGROUND_SUBSCRIPTION_PURPOSE,
    userId,
    membershipLevel: BACKGROUND_SUBSCRIPTION_LEVEL,
    backgroundPriceId: offer.priceId,
  }
  const created = await stripe.checkout.sessions.create({
    mode: "subscription",
    customer: customerId,
    client_reference_id: userId,
    automatic_tax: { enabled: true },
    billing_address_collection: "required",
    customer_update: { address: "auto" },
    payment_method_types: ["card"],
    success_url: successUrl,
    cancel_url: cancelUrl,
    line_items: [{ price: offer.priceId, quantity: 1 }],
    metadata,
    subscription_data: { metadata },
  }, { idempotencyKey: backgroundIdempotencyKey("checkout", customerId, latest?.id ?? "first") })
  const current = await stripe.checkout.sessions.retrieve(created.id)
  if (current.id !== created.id) throw new Error("Background Checkout identity changed.")
  if (current.status !== "open") return { kind: "manage" } as const
  return confirmedCheckout(current, input)
}

function confirmedCheckout(session: Stripe.Checkout.Session, input: CheckoutRequest) {
  if (!session.url || !matchBackgroundSession(session, input)
    || session.metadata?.backgroundPriceId !== input.offer.priceId) {
    throw new Error("Background Checkout no longer matches the authorized offer.")
  }
  return { kind: "checkout", url: session.url } as const
}

/** Verify the dedicated Portal exposes cancellation, renewal recovery, and receipts. */
export async function verifyBackgroundPortal(stripe: Pick<Stripe, "billingPortal">, configurationId: string) {
  const configuration = await stripe.billingPortal.configurations.retrieve(configurationId)
  const features = configuration.features
  if (configuration.id !== configurationId || !configuration.active
    || !features.invoice_history.enabled || !features.payment_method_update.enabled
    || !features.subscription_cancel.enabled || features.subscription_cancel.mode !== "at_period_end"
    || features.subscription_update.enabled) {
    throw new Error("Background subscription Portal settings are unavailable.")
  }
}
