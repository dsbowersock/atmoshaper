import test from "node:test"
import assert from "node:assert/strict"
import {
  appointmentCheckoutState, buildAppointmentCheckout, stripeAppointmentEvent,
} from "../lib/practice-payments/stripe-appointment-checkout.js"

const scope = {
  id: "b1996376-c9f6-4976-aa02-65fd172f9718",
  merchantAccountId: "acct_synthetic",
  livemode: false,
  amountCents: 10700,
  currency: "usd",
}
const session = {
  id: "cs_test_synthetic", mode: "payment", livemode: false,
  client_reference_id: scope.id, metadata: { purpose: "appointment_v1", attempt_ref: scope.id },
  amount_total: 10700, currency: "usd", status: "complete", payment_status: "paid",
  payment_intent: { id: "pi_synthetic", status: "succeeded", amount_received: 10700, currency: "usd", livemode: false },
}
const event = { type: "checkout.session.completed", account: "acct_synthetic", livemode: false, data: { object: session } }

test("confirmed appointment Checkout bills the bound merchant through a direct charge with frozen total", () => {
  const checkout = buildAppointmentCheckout(scope, "https://atmoshaper.example/calendar/appointment-payments");
  assert.equal(checkout.options.stripeAccount, "acct_synthetic")
  assert.equal(checkout.options.idempotencyKey, "appointment_checkout_" + scope.id)
  assert.equal(checkout.params.line_items[0].price_data.unit_amount, 10700)
  assert.equal(checkout.params.line_items[0].price_data.product_data.name, "Appointment payment")
  assert.equal(checkout.params.payment_intent_data, undefined)
  assert.equal(checkout.params.success_url, "https://atmoshaper.example/calendar/appointment-payments?attempt=" + scope.id + "&session_id={CHECKOUT_SESSION_ID}")
})

test("new Checkout shares a generic cancellation return without changing older idempotent requests", () => {
  const returnUrl = "https://atmoshaper.example/calendar/appointment-payments"
  const legacy = buildAppointmentCheckout(scope, returnUrl)
  const current = buildAppointmentCheckout(scope, returnUrl, true)
  assert.equal(legacy.params.cancel_url, returnUrl)
  assert.equal(current.params.cancel_url, returnUrl + "?checkout=" + scope.id)
  assert.equal(current.params.success_url, legacy.params.success_url)
  assert.deepEqual(current.options, legacy.options)
})

test("the signed ingress only recognizes marked sessions in the expected connected-account environment", () => {
  assert.deepEqual(stripeAppointmentEvent(event, false), {
    attemptId: scope.id, sessionId: "cs_test_synthetic", merchantAccountId: "acct_synthetic", type: "checkout.session.completed",
  })
  for (const input of [
    { ...event, account: undefined },
    { ...event, livemode: true },
    { ...event, type: "checkout.session.custom" },
    { ...event, data: { object: { ...session, metadata: {} } } },
  ]) assert.equal(stripeAppointmentEvent(input, false), null)
})

test("a browser return or delayed completion stays pending until Stripe confirms the exact payment", () => {
  const pending = { ...session, payment_status: "unpaid", payment_intent: { ...session.payment_intent, status: "processing" } }
  assert.deepEqual(appointmentCheckoutState(scope, pending), { state: "PENDING" })
  assert.deepEqual(appointmentCheckoutState(scope, session), { state: "PAID", paymentIntentId: "pi_synthetic" })
  for (const tampered of [
    { ...session, amount_total: 1 }, { ...session, currency: "cad" },
    { ...session, livemode: true }, { ...session, client_reference_id: "other" },
    { ...session, payment_intent: { ...session.payment_intent, amount_received: 1 } },
  ]) assert.throws(() => appointmentCheckoutState(scope, tampered))
})

test("an expired session or definitively failed delayed payment releases retries", () => {
  assert.deepEqual(appointmentCheckoutState(scope, {
    ...session, status: "expired", payment_status: "unpaid", payment_intent: null,
  }), { state: "EXPIRED" })
  const failed = { ...session, payment_status: "unpaid", payment_intent: { ...session.payment_intent, status: "requires_payment_method", amount_received: 0 } }
  assert.deepEqual(appointmentCheckoutState(scope, failed), { state: "PENDING" })
  assert.deepEqual(appointmentCheckoutState(scope, failed, "checkout.session.async_payment_failed"), { state: "FAILED" })
  assert.deepEqual(appointmentCheckoutState(scope, session, "checkout.session.async_payment_failed"), { state: "PAID", paymentIntentId: "pi_synthetic" })
})
