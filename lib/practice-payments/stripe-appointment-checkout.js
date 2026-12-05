import { formatPaymentMoney } from "./domain.js"

const APPOINTMENT_CHECKOUT_PURPOSE = "appointment_v1"
/** Replay exact Stripe dispatch keys only inside the application's conservative window. */
export const STRIPE_SAFE_REPLAY_MS = 23 * 60 * 60 * 1000
const CONNECT_CHECKOUT_EVENTS = new Set([
  "checkout.session.completed", "checkout.session.async_payment_succeeded",
  "checkout.session.async_payment_failed", "checkout.session.expired",
])

export const stripeMerchantId = (value) => typeof value === "string" && /^acct_[a-zA-Z0-9]{1,100}$/.test(value)
export const stripeCheckoutId = (value) => typeof value === "string" && /^cs_(test|live)_[a-zA-Z0-9]{1,180}$/.test(value)
export const appointmentCheckoutAttemptId = (value) => typeof value === "string" && /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/.test(value)

/** Build the exact request for the frozen merchant and the attempt's saved browser-return contract. */
export function buildAppointmentCheckout(scope, returnUrl, scopedCancelReturn = false) {
  if (!stripeMerchantId(scope.merchantAccountId) || !appointmentCheckoutAttemptId(scope.id)
    || scope.currency !== "usd" || !Number.isSafeInteger(scope.amountCents)
    || scope.amountCents < 50 || scope.amountCents > 99_999_999) {
    throw new Error("Invalid appointment Checkout scope.")
  }
  const product = scope.depositTotalCents == null ? { name: "Appointment payment" } : {
    name: "Appointment deposit",
    description: "Remaining balance at the appointment " + formatPaymentMoney(scope.depositTotalCents - scope.amountCents),
  }
  return {
    options: { stripeAccount: scope.merchantAccountId, idempotencyKey: "appointment_checkout_" + scope.id },
    params: {
      mode: /** @type {const} */ ("payment"),
      ...(scope.bookingExpiresAt ? {
        expires_at: Math.floor(scope.bookingExpiresAt.getTime() / 1000),
        payment_method_types: [/** @type {const} */ ("card")],
      } : {}),
      client_reference_id: scope.id,
      metadata: { purpose: APPOINTMENT_CHECKOUT_PURPOSE, attempt_ref: scope.id },
      line_items: [{ quantity: 1, price_data: {
        currency: scope.currency, unit_amount: scope.amountCents,
        product_data: product,
      } }],
      success_url: returnUrl + "?attempt=" + scope.id + "&session_id={CHECKOUT_SESSION_ID}",
      cancel_url: scopedCancelReturn ? returnUrl + "?checkout=" + scope.id : returnUrl,
    },
  }
}

/** Call only after verifying the raw body with the dedicated Connect endpoint secret. */
export function stripeAppointmentEvent(event, livemode) {
  const session = event?.data?.object
  const attemptId = session?.metadata?.attempt_ref
  if (!CONNECT_CHECKOUT_EVENTS.has(event?.type) || !stripeMerchantId(event.account)
    || event.livemode !== livemode || session?.livemode !== livemode || session.mode !== "payment"
    || session.metadata?.purpose !== APPOINTMENT_CHECKOUT_PURPOSE || !appointmentCheckoutAttemptId(attemptId)
    || session.client_reference_id !== attemptId || !stripeCheckoutId(session.id)) return null
  return { attemptId, sessionId: session.id, merchantAccountId: event.account, type: event.type }
}

/** Interpret an account-scoped Checkout retrieval. Browser and event payloads alone cannot mark paid. */
export function appointmentCheckoutState(scope, session, eventType = "", purpose = APPOINTMENT_CHECKOUT_PURPOSE) {
  if (!stripeCheckoutId(session?.id) || (scope.sessionId && scope.sessionId !== session.id)
    || session.mode !== "payment" || session.livemode !== scope.livemode
    || session.client_reference_id !== scope.id || session.metadata?.attempt_ref !== scope.id
    || session.metadata?.purpose !== purpose
    || session.amount_total !== scope.amountCents || session.currency !== scope.currency
    || (scope.bookingExpiresAt && session.expires_at !== Math.floor(scope.bookingExpiresAt.getTime() / 1000))) {
    throw new Error("Stripe Checkout does not match the saved appointment payment.")
  }
  const intent = session.payment_intent
  if (session.status === "complete" && session.payment_status === "paid") {
    if (intent?.status !== "succeeded" || intent.amount_received !== scope.amountCents
      || intent.currency !== scope.currency || intent.livemode !== scope.livemode
      || typeof intent.id !== "string" || !/^pi_[a-zA-Z0-9]{1,150}$/.test(intent.id)) {
      throw new Error("Stripe has not verified the saved appointment payment.")
    }
    return { state: /** @type {const} */ ("PAID"), paymentIntentId: intent.id }
  }
  if (session.status === "expired" && session.payment_status === "unpaid") {
    return { state: /** @type {const} */ ("EXPIRED") }
  }
  if (eventType === "checkout.session.async_payment_failed" && session.status === "complete"
        && session.payment_status === "unpaid" && ["requires_payment_method", "canceled"].includes(intent?.status)
    && intent.amount_received === 0 && intent.currency === scope.currency && intent.livemode === scope.livemode) {
    return { state: /** @type {const} */ ("FAILED") }
  }
  return { state: /** @type {const} */ ("PENDING") }
}
