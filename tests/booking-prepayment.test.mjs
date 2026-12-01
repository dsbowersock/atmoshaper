import assert from "node:assert/strict"
import test from "node:test"
import { appointmentCheckoutState, buildAppointmentCheckout } from "../lib/practice-payments/stripe-appointment-checkout.js"
import { bookingPrepaymentDeadline, bookingPrepaymentOutcome, fullPrepaymentAmount } from "../lib/practice-payments/booking-prepayment.js"

test("a prepayment hold needs explicit duration and enough Stripe checkout time before the visit", () => {
  const now = new Date("2026-11-30T12:00:00.000Z")
  const visit = new Date("2026-11-30T13:00:00.000Z")
  assert.equal(bookingPrepaymentDeadline(undefined, visit, now), null)
  assert.equal(bookingPrepaymentDeadline("30", visit, now), null)
  assert.equal(bookingPrepaymentDeadline("1441", visit, now), null)
  assert.equal(bookingPrepaymentDeadline("45", visit, now)?.toISOString(), "2026-11-30T12:45:00.000Z")
  assert.equal(bookingPrepaymentDeadline("90", visit, now)?.toISOString(), "2026-11-30T13:00:00.000Z")
  assert.equal(bookingPrepaymentDeadline("45", new Date("2026-11-30T12:31:00.000Z"), now), null)
})

test("a same-merchant sequence pays the full recorded total and mixed business terms cannot charge", () => {
  const first = { amountCents: 7500, currency: "usd", merchantRef: "synthetic-one" }
  const second = { amountCents: 2500, currency: "USD", merchantRef: "synthetic-one" }
  assert.equal(fullPrepaymentAmount([first, second]), 10000)
  assert.equal(fullPrepaymentAmount([first, { ...second, merchantRef: "synthetic-two" }]), null)
  assert.equal(fullPrepaymentAmount([first, { ...second, amountCents: null }]), null)
})

test("only verified payment before a still-active deadline confirms, and late funds go to review", () => {
  const deadline = new Date("2026-11-30T13:00:00.000Z")
  const before = new Date("2026-11-30T12:59:59.000Z")
  assert.equal(bookingPrepaymentOutcome("AWAITING_PAYMENT", deadline, "PAID", before), "CONFIRMED")
  assert.equal(bookingPrepaymentOutcome("AWAITING_PAYMENT", deadline, "PENDING", before), "AWAITING_PAYMENT")
  assert.equal(bookingPrepaymentOutcome("AWAITING_PAYMENT", deadline, "FAILED", before), "RELEASED")
  assert.equal(bookingPrepaymentOutcome("AWAITING_PAYMENT", deadline, "EXPIRED", before), "RELEASED")
  assert.equal(bookingPrepaymentOutcome("AWAITING_PAYMENT", deadline, "PENDING", deadline), "RELEASED")
  assert.equal(bookingPrepaymentOutcome("AWAITING_PAYMENT", deadline, "PAID", deadline), "PAID_REVIEW")
  assert.equal(bookingPrepaymentOutcome("RELEASED", deadline, "PAID", before), "PAID_REVIEW")
  assert.equal(bookingPrepaymentOutcome("AWAITING_APPROVAL", null, "PENDING", before), "AWAITING_APPROVAL")
  assert.equal(bookingPrepaymentOutcome("CONFIRMED", deadline, "EXPIRED", before), "CONFIRMED")
})

test("prepayment fixes the hosted card deadline in the idempotent request and in receipt verification", () => {
  const bookingExpiresAt = new Date("2026-11-30T13:00:00.000Z")
  const scope = {
    id: "b1996376-c9f6-4976-aa02-65fd172f9718",
    merchantAccountId: "acct_synthetic",
    currency: "usd",
    amountCents: 12000,
    livemode: false,
    bookingExpiresAt,
  }
  const returnUrl = "https://synthetic.example/calendar/appointment-payments"
  const first = buildAppointmentCheckout(scope, returnUrl, true)
  assert.equal(first.params.expires_at, 1796043600)
  assert.deepEqual(first.params.payment_method_types, ["card"])
  assert.deepEqual(buildAppointmentCheckout(scope, returnUrl, true), first)
  const matching = {
    id: "cs_test_synthetic", expires_at: 1796043600, mode: "payment", livemode: false,
    status: "expired", payment_status: "unpaid", amount_total: 12000, currency: "usd",
    client_reference_id: scope.id, metadata: { purpose: "appointment_v1", attempt_ref: scope.id },
  }
  assert.deepEqual(appointmentCheckoutState(scope, matching), { state: "EXPIRED" })
  assert.throws(() => appointmentCheckoutState(scope, { ...matching, expires_at: matching.expires_at + 1 }), /does not match/)
})
