import { appointmentCheckoutAttemptId, appointmentCheckoutState, stripeCheckoutId, stripeMerchantId } from "./stripe-appointment-checkout.js"

const PURPOSE = "class_group_v1"
export const MAX_CLASS_GROUP_SEATS = 12
export const CLASS_GROUP_CHECKOUT_MS = 35 * 60_000
export const CLASS_GROUP_DISPATCH_MS = 4 * 60_000

/** Lock the price to a supported per-seat amount for any permitted group size. */
export function validClassGroupSeatPrice(amount, currency) {
  return Number.isSafeInteger(amount) && amount >= 50
    && amount * MAX_CLASS_GROUP_SEATS <= 99_999_999 && currency?.toLowerCase() === "usd"
}

/** Names identify seats, including distinct attendees who share an exact name. */
export function parseClassGroupAttendees(entries, agreed) {
  if (!agreed || entries.length < 1 || entries.length > MAX_CLASS_GROUP_SEATS) return null
  const names = entries.map((entry) => typeof entry === "string" ? entry.trim() : "")
  return names.every((name) => name.length >= 1 && name.length <= 120 && !/\p{Cc}/u.test(name)) ? names : null
}

/** One deterministic direct charge to the class's frozen seller. Attendee names stay in AtmoShaper. */
export function buildClassGroupCheckout(order, origin) {
  if (!appointmentCheckoutAttemptId(order.id) || !stripeMerchantId(order.merchantAccountId)
    || !validClassGroupSeatPrice(order.seatPriceCents, "usd") || !Number.isInteger(order.seatCount)
    || order.seatCount < 1 || order.seatCount > MAX_CLASS_GROUP_SEATS
    || order.amountCents !== order.seatCount * order.seatPriceCents) throw new Error("Invalid class checkout.")
  const receipt = origin + "/book/class-group/" + order.id
  return {
    options: { stripeAccount: order.merchantAccountId, idempotencyKey: "class_group_checkout_" + order.id },
    params: {
      mode: /** @type {const} */ ("payment"),
      payment_method_types: [/** @type {const} */ ("card")],
      adaptive_pricing: { enabled: false },
      expires_at: Math.floor(+order.expiresAt / 1000),
      client_reference_id: order.id,
      metadata: { purpose: PURPOSE, attempt_ref: order.id },
      line_items: [{ quantity: order.seatCount, price_data: {
        currency: "usd", unit_amount: order.seatPriceCents, product_data: { name: "Class enrollment" },
      } }],
      success_url: receipt + "?session_id={CHECKOUT_SESSION_ID}",
      cancel_url: receipt,
    },
  }
}

/** A signed event only names the session to retrieve within the frozen connected account. */
export function classGroupStripeEvent(event, livemode) {
  const session = event?.data?.object
  if (!["checkout.session.completed", "checkout.session.expired"].includes(event?.type)
    || !stripeMerchantId(event.account) || event.livemode !== livemode || session?.livemode !== livemode
    || session.metadata?.purpose !== PURPOSE || !appointmentCheckoutAttemptId(session.client_reference_id)
    || session.metadata.attempt_ref !== session.client_reference_id || !stripeCheckoutId(session.id)) return null
  return { orderId: session.client_reference_id, sessionId: session.id, merchantAccountId: event.account, type: event.type }
}

/** Verify exact scope, amount, deadline and paid intent using the same Stripe contract as appointments. */
export function classGroupCheckoutState(order, session) {
  return appointmentCheckoutState({ ...order, currency: "usd", bookingExpiresAt: order.expiresAt }, session, "", PURPOSE)
}
