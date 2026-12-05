import { appointmentCheckoutAttemptId, appointmentCheckoutState, stripeCheckoutId, stripeMerchantId } from "./stripe-appointment-checkout.js"

const PURPOSE = "class_group_v1"
export const CLASS_ATTENDEE_CHECKOUT_PURPOSE = "class_attendee_v1"
const GROUP_CHECKOUT_EVENTS = ["checkout.session.completed", "checkout.session.expired"]
const ATTENDEE_CHECKOUT_EVENTS = [...GROUP_CHECKOUT_EVENTS, "checkout.session.async_payment_failed", "checkout.session.async_payment_succeeded"]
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
  return buildClassCheckout(order, origin + "/book/class-group/" + order.id, PURPOSE, "class_group_checkout_")
}

/** Each attempt charges exactly one share; the return points to its account-scoped share. */
export function buildClassAttendeeCheckout(attempt, origin) {
  if (!appointmentCheckoutAttemptId(attempt.id) || !appointmentCheckoutAttemptId(attempt.shareId)
    || !stripeMerchantId(attempt.merchantAccountId) || !validClassGroupSeatPrice(attempt.amountCents, "usd")) {
    throw new Error("Invalid class share checkout.")
  }
  return buildClassCheckout({ ...attempt, seatCount: 1, seatPriceCents: attempt.amountCents },
    origin + "/book/class-share/" + attempt.shareId, CLASS_ATTENDEE_CHECKOUT_PURPOSE, "class_attendee_checkout_")
}

function buildClassCheckout(order, receipt, purpose, keyPrefix) {
  return {
    options: { stripeAccount: order.merchantAccountId, idempotencyKey: keyPrefix + order.id },
    params: {
      mode: /** @type {const} */ ("payment"),
      payment_method_types: [/** @type {const} */ ("card")],
      adaptive_pricing: { enabled: false },
      expires_at: Math.floor(+order.expiresAt / 1000),
      client_reference_id: order.id,
      metadata: { purpose, attempt_ref: order.id },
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
  return classCheckoutStripeEvent(event, livemode, PURPOSE, GROUP_CHECKOUT_EVENTS)
}

export function classAttendeeStripeEvent(event, livemode) {
  return classCheckoutStripeEvent(event, livemode, CLASS_ATTENDEE_CHECKOUT_PURPOSE, ATTENDEE_CHECKOUT_EVENTS)
}

function classCheckoutStripeEvent(event, livemode, purpose, eventTypes) {
  const session = event?.data?.object
  if (!eventTypes.includes(event?.type)
    || !stripeMerchantId(event.account) || event.livemode !== livemode || session?.livemode !== livemode
    || session.metadata?.purpose !== purpose || !appointmentCheckoutAttemptId(session.client_reference_id)
    || session.metadata.attempt_ref !== session.client_reference_id || !stripeCheckoutId(session.id)) return null
  return { orderId: session.client_reference_id, sessionId: session.id, merchantAccountId: event.account, type: event.type }
}

/** Verify exact scope, amount, deadline and paid intent using the same Stripe contract as appointments. */
export function classGroupCheckoutState(order, session) {
  return appointmentCheckoutState({ ...order, currency: "usd", bookingExpiresAt: order.expiresAt }, session, "", PURPOSE)
}

/** Release a share only after Stripe verifies an unpaid terminal Checkout. */
export function classAttendeeCheckoutState(attempt, session, eventType = "") {
  const state = appointmentCheckoutState({ ...attempt, currency: "usd", bookingExpiresAt: attempt.expiresAt }, session, eventType,
    CLASS_ATTENDEE_CHECKOUT_PURPOSE)
  const intent = session.payment_intent
  if (state.state === "EXPIRED" && intent != null
    && (intent.amount_received !== 0 || intent.currency !== "usd" || intent.livemode !== attempt.livemode
      || !["canceled", "requires_payment_method"].includes(intent.status))) {
    throw new Error("Stripe has not verified expiry of the class share.")
  }
  return state
}
