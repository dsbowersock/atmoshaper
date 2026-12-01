export const FULL_PREPAYMENT_POLICY = "full-prepayment-v1"
const MINUTE = 60_000
const STRIPE_MIN_REMAINING = 31 * MINUTE

/** Reserve a complete Stripe window, capped at the appointment's start. Deployment must supply the duration. */
export function bookingPrepaymentDeadline(duration, startsAt, now = new Date()) {
  if (typeof duration !== "string" || !/^[1-9]\d{1,3}$/.test(duration)
    || Number(duration) < 32 || Number(duration) > 1440) return null
  const end = Math.min(startsAt.getTime(), now.getTime() + Number(duration) * MINUTE)
  return end - now.getTime() >= 32 * MINUTE ? new Date(Math.floor(end / 1000) * 1000) : null
}

export function canDispatchPrepayment(expiresAt, now = new Date()) {
  return expiresAt.getTime() - now.getTime() >= STRIPE_MIN_REMAINING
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
