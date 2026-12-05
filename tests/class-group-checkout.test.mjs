import assert from "node:assert/strict"
import test from "node:test"
import { buildClassGroupCheckout, classGroupCheckoutState, classGroupStripeEvent, parseClassGroupAttendees } from "../lib/practice-payments/class-group-checkout.js"

const id = "86b4472b-03fc-44dc-bb6e-afac95210b9c"
const sessionId = "cs_test_Group1"
const account = "acct_TestClass"
const expiresAt = new Date("2026-12-05T15:00:00.000Z")
const order = {
  id, sessionId, expiresAt, merchantAccountId: account, amountCents: 3900, seatPriceCents: 1300, seatCount: 3, livemode: false,
}
const session = {
  id: sessionId, mode: "payment", livemode: false, client_reference_id: id,
  metadata: { purpose: "class_group_v1", attempt_ref: id },
  currency: "usd", amount_total: 3900, expires_at: 1796482800, status: "complete", payment_status: "paid",
  payment_intent: { id: "pi_ClassGroup1", status: "succeeded", livemode: false, amount_received: 3900, currency: "usd" },
}

test("one checkout charges the verified seller for all named seats without sending attendee data", () => {
  const attendeeNames = ["Synthetic Attendee Cedar", "Synthetic Attendee Quartz", "Synthetic Attendee Nimbus"]
  const checkout = buildClassGroupCheckout({ ...order, attendeeNames }, "https://booking.example.invalid")
  const request = JSON.stringify(checkout)
  for (const name of attendeeNames) assert.equal(request.includes(name), false)
  assert.deepEqual(checkout.options, { stripeAccount: account, idempotencyKey: "class_group_checkout_" + id })
  assert.deepEqual(checkout.params.line_items, [{
    quantity: 3,
    price_data: { currency: "usd", unit_amount: 1300, product_data: { name: "Class enrollment" } },
  }])
  assert.deepEqual(checkout.params.adaptive_pricing, { enabled: false })
  assert.deepEqual(checkout.params.metadata, { purpose: "class_group_v1", attempt_ref: id })
  assert.equal(checkout.params.success_url, "https://booking.example.invalid/book/class-group/" + id + "?session_id={CHECKOUT_SESSION_ID}")
  assert.throws(() => buildClassGroupCheckout({ ...order, amountCents: 1300 }, "https://booking.example.invalid"))
})

test("only the exact verified full settlement can confirm attendees", () => {
  assert.deepEqual(classGroupCheckoutState(order, session), { state: "PAID", paymentIntentId: "pi_ClassGroup1" })
  assert.deepEqual(classGroupCheckoutState(order, { ...session, status: "open", payment_status: "unpaid" }), { state: "PENDING" })
  assert.deepEqual(classGroupCheckoutState(order, { ...session, status: "expired", payment_status: "unpaid" }), { state: "EXPIRED" })
  assert.throws(() => classGroupCheckoutState(order, { ...session, amount_total: 1300 }))
  assert.throws(() => classGroupCheckoutState(order, { ...session, id: "cs_test_Another" }))
  assert.throws(() => classGroupCheckoutState(order, { ...session, metadata: { ...session.metadata, purpose: "appointment_v1" } }))
  assert.throws(() => classGroupCheckoutState(order, { ...session, payment_intent: { ...session.payment_intent, amount_received: 1300 } }))
})

test("permitted attendees retain their order and require names and booking permission", () => {
  assert.deepEqual(parseClassGroupAttendees([" Ada Lee ", "Luis García", "Ada Lee"], true), ["Ada Lee", "Luis García", "Ada Lee"])
  assert.equal(parseClassGroupAttendees(["Ada Lee", "  "], true), null)
  assert.equal(parseClassGroupAttendees(["Ada Lee"], false), null)
  assert.equal(parseClassGroupAttendees(Array(13).fill("Ada Lee"), true), null)
})

test("the dedicated Stripe dispatcher rejects unrelated events and keeps the original seller", () => {
  const event = { account, livemode: false, type: "checkout.session.completed", data: { object: session } }
  assert.deepEqual(classGroupStripeEvent(event, false), { orderId: id, sessionId, merchantAccountId: account, type: "checkout.session.completed" })
  assert.equal(classGroupStripeEvent({ ...event, account: undefined }, false), null)
  assert.equal(classGroupStripeEvent({ ...event, type: "payment_intent.succeeded" }, false), null)
  assert.equal(classGroupStripeEvent(event, true), null)
})
