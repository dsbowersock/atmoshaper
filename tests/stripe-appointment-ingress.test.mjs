import { readFileSync } from "node:fs"
import test from "node:test"
import assert from "node:assert/strict"
import Stripe from "stripe"
import * as checkout from "../lib/practice-payments/stripe-appointment-checkout.js"
import { createCompiledModuleLoader } from "./helpers/compiled-module.mjs"

const loadCompiled = createCompiledModuleLoader(import.meta.url)
function moduleWith(relative, dependencies) {
  return loadCompiled(readFileSync(new URL(relative, import.meta.url), "utf8"), relative, dependencies)
}

const attemptId = "b1996376-c9f6-4976-aa02-65fd172f9718"
const stripe = new Stripe("sk_test_synthetic_only")
const webhookSecret = "whsec_synthetic_connect_fixture"
const config = { stripe, webhookSecret, livemode: false }
const openSession = {
  id: "cs_test_synthetic", mode: "payment", livemode: false,
  client_reference_id: attemptId, metadata: { purpose: "appointment_v1", attempt_ref: attemptId },
  status: "open", payment_status: "unpaid", payment_intent: null, amount_total: 10700, currency: "usd",
}

test("Connect ingress bounds and authenticates the raw body, scopes the account and asks for delivery retry", async () => {
  const signals = []
  const { POST } = moduleWith("../app/api/appointments/stripe/webhook/route.ts", {
    "@/lib/practice-payments/stripe-appointment-provider": { appointmentStripeConfig: () => config },
    "@/lib/practice-payments/stripe-appointment-checkout": checkout,
    "@/lib/practice-payments/appointment-stripe-service": {
      reconcileAppointmentCheckout: async (_stripe, _livemode, signal) => {
        signals.push(signal)
        if (signals.length === 1) throw new Error("temporary fixture failure")
      },
    },
  })
  const event = { type: "checkout.session.completed", account: "acct_synthetic", livemode: false, data: { object: openSession } }
  const signedRequest = (payload, secret = webhookSecret) => new Request("https://atmoshaper.example/api/appointments/stripe/webhook", {
    method: "POST", body: payload,
    headers: { "stripe-signature": stripe.webhooks.generateTestHeaderString({ payload, secret }) },
  })
  assert.equal((await POST(signedRequest(JSON.stringify(event), "whsec_unrelated_fixture"))).status, 400)
  assert.equal((await POST(signedRequest("a".repeat(128 * 1024 + 1)))).status, 400)
  assert.equal((await POST(signedRequest(JSON.stringify({ ...event, account: undefined })))).status, 204)
  assert.equal(signals.length, 0)
  assert.equal((await POST(signedRequest(JSON.stringify(event)))).status, 503)
  assert.equal((await POST(signedRequest(JSON.stringify(event)))).status, 204)
  assert.deepEqual(signals, Array.from({ length: 2 }, () => ({
    attemptId, sessionId: openSession.id, merchantAccountId: "acct_synthetic", type: event.type,
  })))
})

test("existing-account callback consumes its OAuth handoff once even when Stripe's response is lost", async () => {
  let exchanges = 0
  let claimed = false
  let accountId = null
  const merchant = {
    practiceId: "practice_fixture", kind: "EXISTING_STANDARD", accountId,
    livemode: false, oauthOwnerId: "owner_fixture", oauthExpiresAt: new Date(Date.now() + 60_000),
  }
  const tx = { practiceStripeMerchant: {
    findUnique: async () => ({ ...merchant, accountId, oauthClaimedAt: claimed ? new Date() : null }),
    findFirst: async ({ where }) => claimed && where.oauthState === attemptId ? { practiceId: merchant.practiceId } : null,
    updateMany: async ({ where, data }) => {
      if (claimed || where.oauthState !== attemptId || where.oauthOwnerId !== "owner_fixture"
        || where.oauthClaimedAt !== null || !data.oauthClaimedAt) return { count: 0 }
      claimed = true
      return { count: 1 }
    },
    update: async ({ data }) => { accountId = data.accountId },
  } }
  const provider = {
    PRACTICE_STRIPE_PATH: "/calendar/stripe-payments",
    appointmentStripeCreationConfig: () => ({
      oauthClientId: "ca_synthetic", livemode: false, origin: "https://atmoshaper.example",
      stripe: { oauth: { token: async () => { exchanges += 1; throw new Error("lost fixture reply") } } },
    }),
  }
  const flow = moduleWith("../lib/practice-payments/appointment-stripe-merchant.ts", {
    "server-only": {},
    "./stripe-appointment-checkout": checkout, "./stripe-appointment-provider": provider,
  })
  const { GET } = moduleWith("../app/calendar/stripe-payments/callback/route.ts", {
    "@/auth": { getCurrentSession: async () => ({ user: { id: "owner_fixture" } }) },
    "@/lib/prisma": { prisma: { ...tx, $transaction: (run) => run(tx) } },
    "@/app/calendar/actions/access": { lockCalendarOperatorAccess: async () => undefined },
    "@/lib/practice-payments/appointment-stripe-merchant": flow,
    "@/lib/practice-payments/stripe-appointment-provider": provider,
  })
  const url = "https://atmoshaper.example/calendar/stripe-payments/callback?code=ac_synthetic&state=" + attemptId
  const result = await GET(new Request(url))
  assert.match(result.headers.get("location"), /status=unavailable/)
  assert.equal((await GET(new Request(url))).status, 307)
  assert.equal(exchanges, 1)
  assert.equal(accountId, null)
})

test("receipt reconciliation keeps one payment through pending, success, replay and a late failure", async () => {
  const payment = { appointmentId: "appointment_fixture", merchantAccountId: "acct_synthetic",
    livemode: false, amountCents: 10700, currency: "usd", paymentIntentId: null, paidAt: null }
  let attempt = { id: attemptId, appointmentId: payment.appointmentId, sessionId: openSession.id, state: "PENDING", payment }
  let receiptWrites = 0
  let providerReads = 0
  const db = {
    $transaction: (run) => run(db),
    $queryRaw: async () => [],
    appointmentStripeCheckoutAttempt: {
      findUnique: async () => attempt, findUniqueOrThrow: async () => attempt,
      update: async ({ data }) => { attempt = { ...attempt, ...data } },
    },
    appointmentStripePayment: { update: async ({ data }) => { receiptWrites += 1; Object.assign(payment, data) } },
  }
  const { reconcileAppointmentCheckout } = moduleWith("../lib/practice-payments/appointment-stripe-service.ts", {
    "server-only": {}, "@/lib/prisma": { prisma: db },
    "./stripe-appointment-checkout": checkout, "./stripe-appointment-provider": {},
  })
  let session = openSession
  const localStripe = { checkout: { sessions: { retrieve: async (id, params, options) => {
    providerReads += 1
    assert.equal(id, openSession.id)
    assert.deepEqual(params, { expand: ["payment_intent"] })
    assert.deepEqual(options, { stripeAccount: "acct_synthetic" })
    return session
  } } } }
  const signal = { attemptId, sessionId: openSession.id, merchantAccountId: "acct_synthetic", type: "checkout.session.completed" }
  await reconcileAppointmentCheckout(localStripe, false, { ...signal, merchantAccountId: "acct_foreign" })
  assert.equal(providerReads, 0)
  await reconcileAppointmentCheckout(localStripe, false, signal)
  await assert.rejects(reconcileAppointmentCheckout(localStripe, false, { ...signal, type: "checkout.session.async_payment_succeeded" }))
  assert.equal(receiptWrites, 0)
  session = { ...openSession, status: "complete", payment_status: "paid", payment_intent: {
    id: "pi_synthetic", status: "succeeded", amount_received: 10700, currency: "usd", livemode: false,
  } }
  await reconcileAppointmentCheckout(localStripe, false, { ...signal, type: "checkout.session.async_payment_succeeded" })
  await reconcileAppointmentCheckout(localStripe, false, signal)
  await reconcileAppointmentCheckout(localStripe, false, { ...signal, type: "checkout.session.async_payment_failed" })
  assert.equal(receiptWrites, 1)
  assert.equal(payment.paymentIntentId, "pi_synthetic")
  assert.equal(attempt.state, "PAID")
})

test("a cached create reply must recheck the scoped Checkout before returning an obsolete URL", async () => {
  const payment = { appointmentId: "appointment_fixture", merchantAccountId: "acct_synthetic",
    livemode: false, amountCents: 10700, currency: "usd", paymentIntentId: null, paidAt: null }
  let attempt = {
    id: attemptId, appointmentId: payment.appointmentId, sessionId: null, sequence: 1, state: "RESERVED", payment,
    returnUrl: "https://atmoshaper.example/calendar/appointment-payments", createdAt: new Date(),
  }
  const merchant = { id: "merchant_fixture", accountId: "acct_synthetic", livemode: false }
  const db = {
    $transaction: (run) => run(db),
    $queryRaw: async () => [],
    appointment: { findFirst: async () => ({
      id: payment.appointmentId, practiceId: "practice_fixture", status: "CONFIRMED",
      originalMerchantPracticeId: "practice_fixture", originalMerchantLabel: "Fixture practice",
      practice: { stripeMerchant: merchant }, departures: [], serviceItems: [{ servicePriceCents: 10700, serviceCurrency: "USD" }],
      stripePayment: { ...payment, attempts: [attempt] },
    }) },
    appointmentStripeCheckoutAttempt: {
      findUniqueOrThrow: async () => attempt,
      update: async ({ data }) => { attempt = { ...attempt, ...data } },
    },
  }
  const { startAppointmentCheckout } = moduleWith("../lib/practice-payments/appointment-stripe-service.ts", {
    "server-only": {}, "@/lib/prisma": { prisma: db },
    "./stripe-appointment-checkout": checkout,
    "./stripe-appointment-provider": {
      APPOINTMENT_PAYMENT_PATH: "/calendar/appointment-payments",
      stripeHostedUrl: (url) => url,
      verifyStripeMerchant: async () => "READY",
    },
  })
  const calls = []
  const cached = { ...openSession, url: "https://checkout.stripe.com/c/pay/cs_test_synthetic" }
  const mockStripe = { checkout: { sessions: {
    create: async (_params, options) => { calls.push(["create", options]); return cached },
    retrieve: async (id, _params, options) => {
      calls.push(["retrieve", id, options])
      return { ...cached, status: "expired", url: null }
    },
  } } }
  const result = await startAppointmentCheckout("buyer_fixture", payment.appointmentId, {
    merchantRef: merchant.id, merchantLabel: "Fixture practice", amountCents: 10700,
  }, { stripe: mockStripe, livemode: false, origin: "https://atmoshaper.example" })
  assert.equal(result, null)
  assert.equal(attempt.state, "EXPIRED")
  assert.deepEqual(calls, [
    ["create", { stripeAccount: "acct_synthetic", idempotencyKey: "appointment_checkout_" + attemptId }],
    ["retrieve", openSession.id, { stripeAccount: "acct_synthetic" }],
  ])
})
