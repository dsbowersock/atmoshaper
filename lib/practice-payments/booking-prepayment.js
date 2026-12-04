export const FULL_PREPAYMENT_POLICY = "full-prepayment-v1"
const MINUTE = 60_000
const STRIPE_MIN_REMAINING = 31 * MINUTE
const MINIMUM_HOLD_MINUTES = 36

/** Reserve a complete Stripe window, capped at the appointment's start. Deployment must supply the duration. */
export function bookingPrepaymentDeadline(duration, startsAt, now = new Date()) {
  if (typeof duration !== "string" || !/^[1-9]\d{1,3}$/.test(duration)
    || Number(duration) < MINIMUM_HOLD_MINUTES || Number(duration) > 1440) return null
  const end = Math.min(startsAt.getTime(), now.getTime() + Number(duration) * MINUTE)
  return end - now.getTime() >= MINIMUM_HOLD_MINUTES * MINUTE ? new Date(Math.floor(end / 1000) * 1000) : null
}

/** Last claim time that leaves the ordinary booking a complete checkout window. */
export function bookingPrepaymentClaimCutoff(startsAt) {
  return new Date(startsAt.getTime() - MINIMUM_HOLD_MINUTES * MINUTE)
}

/** Use the same configured hold window when evaluating availability and reserving a booking. */
export function prepaymentDeadline(startsAt, now = new Date()) {
  return bookingPrepaymentDeadline(process.env.ATMO_BOOKING_PREPAYMENT_HOLD_MINUTES, startsAt, now)
}

/** Leave one minute of margin over Stripe's 30-minute session minimum. */
export function bookingPrepaymentCheckoutStartBy(expiresAt) {
  return new Date(expiresAt.getTime() - STRIPE_MIN_REMAINING)
}

export function canDispatchPrepayment(expiresAt, now = new Date()) {
  return now < bookingPrepaymentCheckoutStartBy(expiresAt)
}

/** Availability readers and locked expiry writers share the dispatch-evidence boundary. */
export function elapsedBookingPrepaymentWhere(now) {
  return {
    state: /** @type {const} */ ("AWAITING_PAYMENT"),
    OR: [
      { expiresAt: { lte: now } },
      {
        paymentProvider: "STRIPE",
        expiresAt: { lte: new Date(now.getTime() + STRIPE_MIN_REMAINING) },
        OR: [{ cardConsent: { is: null } }, { cardConsent: { dispatchStartedAt: null } }],
        anchorAppointment: { OR: [
          { stripePayment: null },
          { stripePayment: { paidAt: null, attempts: { none: { OR: [
            { dispatchStartedAt: { not: null } },
            { sessionId: { not: null } },
          ] } } } },
        ] },
      },
    ],
  }
}

/** One charge represents every recorded service row from a single business. */
export function fullPrepaymentAmount(items) {
  if (!items.length || !items[0].merchantRef || items.some((item) => (
    item.merchantRef !== items[0].merchantRef || !Number.isSafeInteger(item.amountCents)
    || item.amountCents < 0 || item.currency?.toLowerCase() !== "usd"
  ))) return null
  const total = items.reduce((sum, item) => sum + item.amountCents, 0)
  return total >= 50 && total <= 99_999_999 ? total : null
}

/** A successful response can settle only an active hold. A verified late receipt is retained for review. */
export function bookingPrepaymentOutcome(state, expiresAt, receiptState, now = new Date()) {
  if (state === "CONFIRMED" || state === "PAID_REVIEW") return state
  const active = state === "AWAITING_PAYMENT" && expiresAt && expiresAt > now
  if (receiptState === "PAID") return active ? "CONFIRMED" : "PAID_REVIEW"
  if (state === "AWAITING_PAYMENT" && (!active || receiptState === "EXPIRED" || receiptState === "FAILED")) return "RELEASED"
  return state
}
