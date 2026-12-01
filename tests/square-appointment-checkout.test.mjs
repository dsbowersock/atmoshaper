import { appointmentMerchantReviewKey, appointmentMerchantTerms } from "../lib/practice-appointment-ownership.ts"
import { boundedWebhookBody } from "../lib/practice-payments/bounded-webhook-body.js"
import test from "node:test"
import assert from "node:assert/strict"
import { createHmac } from "node:crypto"
import { readSquareEvent, squareAuthorizationUrl, squareCheckoutRequest, squareLocationReady, squarePaymentMatches } from "../lib/practice-payments/square-appointment-contract.js"

const operation = { id: "7832b65c-8f71-4fae-bd25-9da229f65eb6", locationId: "fixture-location", orderId: "fixture-order", amountCents: 8750, currency: "USD" }
const payment = { id: "fixture-payment", order_id: "fixture-order", location_id: "fixture-location", status: "COMPLETED", amount_money: { amount: 8750, currency: "USD" }, total_money: { amount: 8750, currency: "USD" } }
const order = { id: "fixture-order", reference_id: operation.id, location_id: "fixture-location", total_money: { amount: 8750, currency: "USD" } }

test("one persisted operation produces a neutral USD checkout for its recorded location", () => {
  const checkout = squareCheckoutRequest(operation, "https://app.example/return")
  assert.equal(checkout.idempotency_key, "7832b65c-8f71-4fae-bd25-9da229f65eb6")
  assert.deepEqual(checkout.order, {
    location_id: "fixture-location", reference_id: operation.id,
    line_items: [{ name: "Appointment payment", quantity: "1", base_price_money: { amount: 8750, currency: "USD" } }],
  })
  assert.equal(checkout.checkout_options.allow_tipping, false)
})

test("Square readiness requires ownership, active status, USD and card processing", () => {
  const location = { id: "fixture-location", status: "ACTIVE", merchant_id: "fixture-merchant", currency: "USD", capabilities: ["CREDIT_CARD_PROCESSING"] }
  assert.equal(squareLocationReady(location, "fixture-merchant"), true)
  for (const change of [{ status: "INACTIVE" }, { merchant_id: "unrelated" }, { capabilities: [] }, { currency: "CAD" }]) {
    assert.equal(squareLocationReady({ ...location, ...change }, "fixture-merchant"), false)
  }
})

test("signed ingress authenticates the canonical notification URL and raw body", () => {
  const body = JSON.stringify({ event_id: "fixture-event", type: "payment.updated", merchant_id: "fixture-merchant",
    data: { id: "fixture-payment", object: { payment: { id: "fixture-payment", order_id: "fixture-order" } } } })
  const url = "https://app.example/api/appointments/square/webhook"
  const key = "synthetic-example"
  const signature = createHmac("sha256", key).update(url + body).digest("base64")
  assert.deepEqual(readSquareEvent(body, signature, url, key), {
    eventId: "fixture-event", merchantId: "fixture-merchant", type: "payment.updated",
    createdAt: null, paymentId: "fixture-payment", orderId: "fixture-order", locationId: null,
  })
  assert.equal(readSquareEvent(body + " ", signature, url, key), null)
  assert.equal(readSquareEvent(body, signature, "https://unrelated.example/webhook", key), null)
})

test("only the exact completed, reread payment and order can settle an operation", () => {
  assert.equal(squarePaymentMatches(operation, order, payment, "fixture-payment"), true)
  assert.equal(squarePaymentMatches({ ...operation, orderId: null }, order, payment, "fixture-payment"), true)
  for (const change of [{ status: "APPROVED" }, { location_id: "unrelated" }, { id: "different" },
    { total_money: { amount: 9000, currency: "USD" } }, { amount_money: { amount: 8750, currency: "CAD" } }]) {
    assert.equal(squarePaymentMatches(operation, order, { ...payment, ...change }, "fixture-payment"), false)
  }
  assert.equal(squarePaymentMatches(operation, { ...order, reference_id: "unrelated" }, payment, "fixture-payment"), false)
})


test("Square prompts a fresh production seller login and uses the sandbox session in development", () => {
  const base = { applicationId: "fixture-app", origin: "https://app.example" }
  const path = "/calendar/square-payments/callback"
  const sandbox = new URL(squareAuthorizationUrl({ ...base, mode: "sandbox", api: "https://connect.squareupsandbox.com" }, "fixture-state", path))
  const production = new URL(squareAuthorizationUrl({ ...base, mode: "production", api: "https://connect.squareup.com" }, "fixture-state", path))
  assert.equal(sandbox.searchParams.get("session"), "true")
  assert.equal(production.searchParams.get("session"), "false")
  assert.equal(sandbox.searchParams.get("redirect_uri"), "https://app.example" + path)
  assert.equal(sandbox.searchParams.get("state"), "fixture-state")
  assert.equal(sandbox.searchParams.get("scope"), "MERCHANT_PROFILE_READ ORDERS_READ ORDERS_WRITE PAYMENTS_READ PAYMENTS_WRITE")
})

test("streamed oversized events stop reading before signature verification", async () => {
  let cancelled = false
  const body = new ReadableStream({
    start(controller) {
      controller.enqueue(new Uint8Array(100 * 1024))
      controller.enqueue(new Uint8Array(40 * 1024))
    },
    cancel() { cancelled = true },
  })
  await assert.rejects(boundedWebhookBody(new Request("https://app.example/webhook", { method: "POST", body, duplex: "half" })), /too large/)
  assert.equal(cancelled, true)
})

test("Square is selected explicitly, preserves disabled destinations, and does not replace accepted practitioner Stripe routing", () => {
  const practice = { id: "host", name: "Host Practice",
    squareMerchant: { id: "host-square", practiceId: "host", sellerName: "Host Business", useForNewAppointments: false } }
  const stripe = { id: "practitioner-stripe", practiceId: "independent", practice: { name: "Independent Practice" } }
  const square = { id: "practitioner-square", practiceId: "independent", sellerName: "Independent Business", useForNewAppointments: false, collectionEnabled: false }
  const before = appointmentMerchantTerms(practice, null)
  assert.equal(before.originalSquareMerchantId, null)
  const switched = { ...practice, squareMerchant: { ...practice.squareMerchant, useForNewAppointments: true, collectionEnabled: false } }
  const host = appointmentMerchantTerms(switched, null)
  assert.equal(host.originalSquareMerchantId, "host-square")
  assert.equal(host.originalMerchantLabel, "Host Business")
  assert.notEqual(appointmentMerchantReviewKey(host), appointmentMerchantReviewKey(before))
  assert.equal(appointmentMerchantTerms(switched, stripe).originalStripeMerchantId, "practitioner-stripe")
  const practitioner = appointmentMerchantTerms(switched, null, square)
  assert.equal(practitioner.originalSquareMerchantId, "practitioner-square")
  assert.equal(practitioner.originalMerchantPracticeId, "independent")
})
