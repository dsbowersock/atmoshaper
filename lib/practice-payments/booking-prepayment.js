import { calculatePaymentPortion, MAX_PAYMENT_CENTS } from "./domain.js"

export const FULL_PREPAYMENT_POLICY = "full-prepayment-v1"
export const BOOKING_DEPOSIT_POLICY = "booking-deposit-v1"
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
    OR: [
      {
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
      },
      {
        // A mixed gift request must still have time to open a complete checkout window.
        state: /** @type {const} */ ("AWAITING_APPROVAL"),
        policyVersion: FULL_PREPAYMENT_POLICY,
        bookingGroup: { creditRedemption: { giftState: /** @type {const} */ ("RESERVED") } },
        anchorAppointment: { event: { startsAt: { lt: new Date(now.getTime() + MINIMUM_HOLD_MINUTES * MINUTE) } } },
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
  return total >= 50 && total <= MAX_PAYMENT_CENTS ? total : null
}

/** Online payment policies require the ordinary payment hold, including a $0 card reservation. */
export function requiresOnlineBookingPayment(mode) {
  return mode === "FULL_PREPAYMENT" || mode === "CARD_TO_RESERVE" || mode === "DEPOSIT"
}

/**
 * A percentage uses basis points so two decimal places never need floating-point price math.
 * @param {{ bookingDepositFixedCents?: number | null, bookingDepositBasisPoints?: number | null }} settings
 */
export function bookingDepositPolicy({ bookingDepositFixedCents: fixed, bookingDepositBasisPoints: basisPoints }) {
  if (fixed != null && basisPoints == null && Number.isSafeInteger(fixed) && fixed >= 50 && fixed < MAX_PAYMENT_CENTS) {
    return { kind: /** @type {const} */ ("fixed"), value: fixed }
  }
  if (basisPoints != null && fixed == null && Number.isSafeInteger(basisPoints) && basisPoints >= 1 && basisPoints <= 9999) {
    return { kind: /** @type {const} */ ("percent"), value: basisPoints }
  }
  return null
}

/** Charge one deposit per booking and round percentage ties up to the next cent. */
export function bookingDepositQuote(items, policy) {
  const totalCents = fullPrepaymentAmount(items)
  if (!policy || totalCents === null) return null
  const amountCents = calculatePaymentPortion(totalCents, policy)
  if (amountCents < 50 || amountCents >= totalCents) return null
  return { amountCents, totalCents, balanceCents: totalCents - amountCents }
}

/** Bind what was reviewed, including policy changes that happen to produce the same amount. */
export function bookingDepositTermsKey(policy, quote) {
  return [policy.kind, policy.value, quote.totalCents, quote.amountCents].join(":")
}

/** A successful response can settle only an active hold. A verified late receipt is retained for review. */
export function bookingPrepaymentOutcome(state, expiresAt, receiptState, now = new Date()) {
  if (state === "CONFIRMED" || state === "PAID_REVIEW") return state
  const active = state === "AWAITING_PAYMENT" && expiresAt && expiresAt > now
  if (receiptState === "PAID") return active ? "CONFIRMED" : "PAID_REVIEW"
  if (state === "AWAITING_PAYMENT" && (!active || receiptState === "EXPIRED" || receiptState === "FAILED")) return "RELEASED"
  return state
}
