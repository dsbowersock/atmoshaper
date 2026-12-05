import assert from "node:assert/strict"
import test from "node:test"
import { cardReserveQuote, verifiedCardSetup, verifiedFeeIntentOutcome } from "../lib/practice-payments/booking-card-reserve.js"
import * as cardReserve from "../lib/practice-payments/booking-card-reserve.js"

test("staff can record a no-show at the accepted grace deadline", () => {
  const startsAt = new Date("2026-12-01T15:00:00Z")
  assert.equal(cardReserve.noShowGraceEndsAt(startsAt, 10).toISOString(), "2026-12-01T15:10:00.000Z")
})

test("reported cancellation preserves seconds and rejects ambiguous, nonexistent, or future practice times", () => {
  const now = new Date("2026-12-01T15:00:00Z")
  const occurrence = (value) => cardReserve.verifiedCancellationTime(value, "America/New_York", now)
  assert.equal(occurrence("2026-11-30T09:00")?.toISOString(), "2026-11-30T14:00:00.000Z")
  assert.equal(occurrence("2026-11-30T09:00:07")?.toISOString(), "2026-11-30T14:00:07.000Z")
  for (const invalid of ["", "2026-02-30T10:00", "2026-03-08T02:30", "2026-03-08T02:30:12",
    "2026-11-01T01:30", "2026-11-01T01:30:15", "2026-12-01T10:01", "2026-12-01T10:00:01", "2026-11-30T09:00:60"]) {
    assert.equal(occurrence(invalid), null, invalid)
  }
})

test("a card reservation shows each accepted fee cap and charges nothing at booking", () => {
  const rows = [
    { merchantRef: "business-a", amountCents: 8000, currency: "USD" },
    { merchantRef: "business-a", amountCents: 1200, currency: "USD" },
  ]
  const terms = { feeCents: 2500, cancelHours: 24, graceMinutes: 10 }
  assert.deepEqual(cardReserveQuote(rows, terms), {
    totalCents: 9200, feeCaps: [2500, 1200], maximumFeeCents: 3700, dueNowCents: 0,
  })
  assert.equal(cardReserveQuote([rows[0], { ...rows[1], merchantRef: "business-b" }], terms), null)
  assert.equal(cardReserveQuote(rows, { ...terms, cancelHours: null }), null)
})

test("a waitlist waiver shows zero fees and requires separately accepted terms", () => {
  const rows = [{ merchantRef: "business-a", amountCents: 8000, currency: "USD" }]
  const terms = { feeCents: 2500, cancelHours: 24, graceMinutes: 10 }
  const ordinary = cardReserveQuote(rows, terms)
  const waived = cardReserveQuote(rows, terms, true)
  assert.deepEqual(waived, { totalCents: 8000, feeCaps: [0], maximumFeeCents: 0, dueNowCents: 0 })
  assert.equal(cardReserve.cardReserveTermsKey(terms, ordinary), "[2500,24,10,2500]")
  assert.equal(cardReserve.cardReserveTermsKey(terms, waived, true), '[2500,24,10,0,"waitlist-fee-waived"]')
})

test("only a matching completed setup may release the verified card reference", () => {
  const expected = { bookingGroupId: "group1", anchorAppointmentId: "appointment1", sessionId: "cs_test_setup1", customerId: "cus_buyer1",
    livemode: false, expiresAt: new Date("2026-12-01T15:00:00Z") }
  const session = {
    id: "cs_test_setup1", metadata: { card_reserve_ref: "group1" }, mode: "setup", status: "complete",
    livemode: false, customer: "cus_buyer1", client_reference_id: "appointment1",
    expires_at: Date.parse("2026-12-01T15:00:00Z") / 1000,
    setup_intent: { id: "seti_reserve", customer: "cus_buyer1", livemode: false, status: "succeeded",
      usage: "off_session", metadata: { card_reserve_ref: "group1" },
      payment_method: { type: "card", id: "pm_reserve", customer: "cus_buyer1", livemode: false } },
  }
  assert.deepEqual(verifiedCardSetup(expected, session), { setupIntentId: "seti_reserve", paymentMethodId: "pm_reserve" })
  assert.equal(verifiedCardSetup(expected, { ...session, status: "open" }), null)
  assert.equal(verifiedCardSetup(expected, { ...session, setup_intent: { ...session.setup_intent, status: "requires_action" } }), null)
  assert.equal(verifiedCardSetup(expected, { ...session, setup_intent: { ...session.setup_intent,
    payment_method: { ...session.setup_intent.payment_method, customer: "cus_other" } } }), null)
  assert.equal(verifiedCardSetup(expected, { ...session, livemode: true }), null)
})

test("a no-show fee distinguishes authentication, processing and verified payment under its original key", () => {
  const expected = { operationId: "operation1", paymentIntentId: "pi_fee1", customerId: "cus_buyer1",
    livemode: false, amountCents: 1500 }
  const intent = { id: "pi_fee1", livemode: false, amount: 1500, currency: "usd", customer: "cus_buyer1",
    status: "requires_action", amount_received: 0, metadata: { operation_ref: "operation1" } }
  assert.equal(verifiedFeeIntentOutcome(expected, intent), "RECOVERY_REQUIRED")
  assert.equal(verifiedFeeIntentOutcome(expected, { ...intent, status: "requires_payment_method" }), "RECOVERY_REQUIRED")
  assert.equal(verifiedFeeIntentOutcome(expected, { ...intent, status: "processing" }), "RESERVED")
  assert.equal(verifiedFeeIntentOutcome(expected, { ...intent, status: "succeeded", amount_received: 1500 }), "PAID")
  assert.equal(verifiedFeeIntentOutcome(expected, { ...intent, status: "succeeded", amount_received: 1400 }), null)
  assert.equal(verifiedFeeIntentOutcome(expected, { ...intent, customer: "cus_other" }), null)
  assert.equal(verifiedFeeIntentOutcome(expected, { ...intent, id: "pi_other" }), null)
})
