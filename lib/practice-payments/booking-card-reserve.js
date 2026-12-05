import { calculatePaymentPortion, validatePaymentPolicy } from "./domain.js"
import { stripeCheckoutId } from "./stripe-appointment-checkout.js"
import { getTimeZoneOffsetMs } from "../calendar.js"

export const CARD_RESERVE_POLICY = "card-to-reserve-v1"

export function noShowGraceEndsAt(startsAt, graceMinutes) {
  return new Date(startsAt.getTime() + graceMinutes * 60_000)
}

/** A reported practice-local time, with optional seconds, must identify exactly one real instant. */
export function verifiedCancellationTime(value, timeZone, now = new Date()) {
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(?::\d{2})?$/.test(value)) return null
  const timestamp = value.length === 16 ? value + ":00" : value
  const local = new Date(timestamp + ".000Z")
  if (!Number.isFinite(local.getTime()) || local.toISOString().slice(0, 19) !== timestamp) return null
  const localTime = local.getTime()
  const day = 86_400_000
  const offsets = new Set([localTime - day, localTime, localTime + day].map((time) =>
    getTimeZoneOffsetMs(new Date(time), timeZone)))
  const matches = [...offsets].map((offset) => new Date(localTime - offset))
    .filter((instant) => instant.getTime() + getTimeZoneOffsetMs(instant, timeZone) === localTime)
  return matches.length === 1 && matches[0] <= now ? matches[0] : null
}

/** Projection shared by the booking picker and the locked create path. */
export function practiceCardReserveTerms(practice) {
  return { feeCents: practice.cardReserveFeeCents, cancelHours: practice.cardReserveCancelHours,
    graceMinutes: practice.cardReserveGraceMinutes }
}

/** The business explicitly configures all three terms. Zero is valid only for timing. */
export function cardReservePolicy(terms) {
  const { feeCents, cancelHours, graceMinutes } = terms ?? {}
  if (!Number.isInteger(feeCents) || feeCents < 50 || feeCents > 99_999_999
    || !Number.isInteger(cancelHours) || cancelHours < 0 || cancelHours > 720
    || !Number.isInteger(graceMinutes) || graceMinutes < 0 || graceMinutes > 1440) return null
  return validatePaymentPolicy({ version: CARD_RESERVE_POLICY, mode: "card", noShowProtection: true,
    fee: { kind: "fixed", value: feeCents }, cancelHours, graceMinutes })
}

/** Each appointment has its own capped fee. One Setup Session belongs to one collecting business. */
export function cardReserveQuote(rows, terms, waitlistFeeWaived = false) {
  const policy = cardReservePolicy(terms)
  if (!policy || !rows.length || !rows[0].merchantRef || rows.some((row) => (
    row.merchantRef !== rows[0].merchantRef || !Number.isSafeInteger(row.amountCents)
    || row.amountCents < 0 || row.amountCents > 99_999_999 || row.currency?.toLowerCase() !== "usd"
  ))) return null
  const totalCents = rows.reduce((sum, row) => sum + row.amountCents, 0)
  if (totalCents < 50 || totalCents > 99_999_999) return null
  const feeCaps = rows.map(({ amountCents }) => waitlistFeeWaived ? 0 : calculatePaymentPortion(amountCents, policy.fee))
  return { totalCents, feeCaps, maximumFeeCents: feeCaps.reduce((a, b) => a + b, 0), dueNowCents: 0 }
}

/** Browser display fingerprint. Booking creation recomputes it from the locked practice. */
export function cardReserveTermsKey(terms, quote, waitlistFeeWaived = false) {
  const key = [terms.feeCents, terms.cancelHours, terms.graceMinutes, ...quote.feeCaps]
  // A waiver is distinct from a price-capped fee that happens to be zero.
  if (waitlistFeeWaived) key.push("waitlist-fee-waived")
  return JSON.stringify(key)
}

/** Official SDK expansions can return IDs or objects in reference fields. */
export function stripeObjectId(reference) {
  return typeof reference === "string" ? reference : reference?.id
}

export function matchesCardSetupSession(expected, session) {
  return stripeCheckoutId(session?.id) && (!expected.sessionId || expected.sessionId === session.id)
    && session.mode === "setup" && session.livemode === expected.livemode
    && session.client_reference_id === expected.anchorAppointmentId && session.metadata?.card_reserve_ref === expected.bookingGroupId
    && stripeObjectId(session.customer) === expected.customerId
    && session.expires_at === Math.floor(expected.expiresAt.getTime() / 1000)
}

/** A return, open Session, or successful SetupIntent for a different customer confers no authority. */
export function verifiedCardSetup(expected, session) {
  if (!matchesCardSetupSession(expected, session) || session.status !== "complete") return null
  const intent = session.setup_intent
  const method = intent?.payment_method
  if (intent?.status !== "succeeded" || intent.usage !== "off_session" || intent.livemode !== expected.livemode
    || intent.metadata?.card_reserve_ref !== expected.bookingGroupId || stripeObjectId(intent.customer) !== expected.customerId
    || !/^seti_[A-Za-z0-9]{1,150}$/.test(intent.id) || method?.type !== "card" || method.livemode !== expected.livemode
    || stripeObjectId(method.customer) !== expected.customerId || !/^pm_[A-Za-z0-9]{1,150}$/.test(method.id)) return null
  return { setupIntentId: intent.id, paymentMethodId: method.id }
}

/** The same operation remains reserved through ambiguous outcomes and processing. */
export function verifiedFeeIntentOutcome(expected, intent) {
  if (!intent || !/^pi_[A-Za-z0-9]{1,150}$/.test(intent.id)
    || (expected.paymentIntentId && expected.paymentIntentId !== intent.id)
    || intent.livemode !== expected.livemode || intent.currency !== "usd" || intent.amount !== expected.amountCents
    || stripeObjectId(intent.customer) !== expected.customerId || intent.metadata?.operation_ref !== expected.operationId) return null
  if (intent.status === "succeeded") return intent.amount_received === expected.amountCents ? "PAID" : null
  if (intent.amount_received !== 0) return null
  if (intent.status === "canceled") return "RECOVERY_READY"
  if (intent.status === "requires_payment_method" || intent.status === "requires_action") return "RECOVERY_REQUIRED"
  return "RESERVED"
}
