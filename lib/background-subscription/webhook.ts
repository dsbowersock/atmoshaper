import { BACKGROUND_SUBSCRIPTION_LEVEL } from "../membership.js"
import type { processStripeMembershipEvent } from "../membership-webhook-service.ts"
import { normalizeStripeSubscription } from "../stripe-billing.js"
import { STRIPE_MEMBERSHIP_WEBHOOK_EVENTS } from "../stripe-webhook-contract.js"
import { BACKGROUND_SUBSCRIPTION_PURPOSE } from "./config.ts"
import { processorId } from "./stripe.ts"

type Authority = NonNullable<Parameters<typeof processStripeMembershipEvent>[0]["authority"]>
const SUBSCRIPTION_EVENTS = new Set<string>(STRIPE_MEMBERSHIP_WEBHOOK_EVENTS)

function record(value: unknown): Record<string, unknown> | null {
  return value && typeof value === "object" && !Array.isArray(value) ? value as Record<string, unknown> : null
}

export function isBackgroundSubscriptionStripeEvent(event: unknown) {
  const envelope = record(event)
  const type = envelope?.type
  const object = record(record(envelope?.data)?.object)
  const metadata = record(object?.metadata)
  return metadata?.purpose === BACKGROUND_SUBSCRIPTION_PURPOSE && (
    (type === "checkout.session.completed" && object?.mode === "subscription")
    || (typeof type === "string" && SUBSCRIPTION_EVENTS.has(type))
  )
}

/**
 * Recognizes one licensed item from the original Checkout Price. The signed
 * quantity and Price must still agree with the product marker written on the
 * subscription. Older subscriptions continue reconciling after Price rotation.
 */
export const backgroundSubscriptionAuthority: Authority = {
  membershipLevel: BACKGROUND_SUBSCRIPTION_LEVEL,
  findCustomer: (tx, stripeCustomerId) => tx.backgroundSubscriptionCustomer.findUnique({
    where: { stripeCustomerId }, select: { userId: true },
  }),
  normalize(subscription, env) {
    const metadata = record(subscription.metadata)
    const items = record(subscription.items)?.data
    if (metadata?.purpose !== BACKGROUND_SUBSCRIPTION_PURPOSE
      || metadata.membershipLevel !== BACKGROUND_SUBSCRIPTION_LEVEL
      || typeof metadata.userId !== "string" || !metadata.userId
      || !Array.isArray(items) || items.length !== 1 || items[0]?.quantity !== 1
      || !processorId(items[0]?.price) || metadata.backgroundPriceId !== processorId(items[0]?.price)) {
      return null
    }
    return normalizeStripeSubscription(subscription, {
      env,
      resolveLevel: () => BACKGROUND_SUBSCRIPTION_LEVEL,
    })
  },
}
