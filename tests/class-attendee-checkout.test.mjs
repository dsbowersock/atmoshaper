import assert from "node:assert/strict"
import test from "node:test"
import { buildClassAttendeeCheckout, classAttendeeCheckoutState, classAttendeeStripeEvent } from "../lib/practice-payments/class-group-checkout.js"

const shareId = "86b4472b-03fc-44dc-bb6e-afac95210b9c"
const id = "8db4472b-03fc-44dc-bb6e-afac95210b9a"
const merchant = "acct_OriginalClassSeller"
const checkout = {
  id, shareId, amountCents: 1500, merchantAccountId: merchant, livemode: false,
  expiresAt: new Date("2026-12-05T15:00:00.000Z"),
}
const session = {
  id: "cs_test_OneShare", mode: "payment", livemode: false, currency: "usd", amount_total: 1500, expires_at: 1796482800,
  client_reference_id: id, metadata: { purpose: "class_attendee_v1", attempt_ref: id },
  status: "complete", payment_status: "paid",
  payment_intent: { id: "pi_OneShare", status: "succeeded", livemode: false, amount_received: 1500, currency: "usd" },
}

test("an attendee Checkout collects the single frozen share with an independent replay key and receipt path", () => {
  const { options, params } = buildClassAttendeeCheckout(checkout, "https://bookings.example.invalid")
  assert.deepEqual(options, { stripeAccount: merchant, idempotencyKey: "class_attendee_checkout_" + id })
  assert.deepEqual(params.line_items, [{ quantity: 1, price_data: {
    currency: "usd", unit_amount: 1500, product_data: { name: "Class enrollment" },
  } }])
  assert.deepEqual(params.metadata, { purpose: "class_attendee_v1", attempt_ref: id })
  assert.equal(params.success_url, "https://bookings.example.invalid/book/class-share/" + shareId + "?session_id={CHECKOUT_SESSION_ID}")
  assert.equal(params.cancel_url, "https://bookings.example.invalid/book/class-share/" + shareId)
})

test("a signed event identifies only its own attendee attempt and the account-scoped read verifies settlement", () => {
  const event = { type: "checkout.session.completed", account: merchant, livemode: false, data: { object: session } }
  assert.deepEqual(classAttendeeStripeEvent(event, false), {
    orderId: id, sessionId: "cs_test_OneShare", merchantAccountId: merchant, type: "checkout.session.completed",
  })
  assert.equal(classAttendeeStripeEvent(event, true), null)
  assert.deepEqual(classAttendeeCheckoutState(checkout, session), { state: "PAID", paymentIntentId: "pi_OneShare" })
  assert.throws(() => classAttendeeCheckoutState(checkout, { ...session, amount_total: 3000 }))
  assert.throws(() => classAttendeeCheckoutState(checkout, { ...session, metadata: { ...session.metadata, purpose: "class_group_v1" } }))
  const unpaid = { ...session, status: "open", payment_status: "unpaid", payment_intent: null }
  assert.deepEqual(classAttendeeCheckoutState(checkout, unpaid), { state: "PENDING" })
  assert.deepEqual(classAttendeeCheckoutState(checkout, { ...unpaid, status: "expired" }), { state: "EXPIRED" })
  assert.throws(() => classAttendeeCheckoutState(checkout, { ...unpaid, status: "expired", payment_intent: session.payment_intent }))
})

test("an unpaid started share remains held until the original Checkout verifies terminal failure", () => {
  const eventType = "checkout.session.async_payment_failed"
  const failed = { ...session, payment_status: "unpaid", payment_intent: {
    ...session.payment_intent, status: "requires_payment_method", amount_received: 0,
  } }
  const event = { type: eventType, account: merchant, livemode: false, data: { object: failed } }
  assert.equal(classAttendeeStripeEvent(event, false)?.type, eventType)
  assert.deepEqual(classAttendeeCheckoutState(checkout, failed), { state: "PENDING" })
  assert.deepEqual(classAttendeeCheckoutState(checkout, failed, eventType), { state: "FAILED" })
  assert.deepEqual(classAttendeeCheckoutState(checkout, { ...failed, payment_intent: null }, eventType), { state: "PENDING" })
})
