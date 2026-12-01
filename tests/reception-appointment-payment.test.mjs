import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import test from "node:test"
import * as checkout from "../lib/practice-payments/stripe-appointment-checkout.js"
import { createCompiledModuleLoader } from "./helpers/compiled-module.mjs"

const loadCompiled = createCompiledModuleLoader(import.meta.url)

function load(relative, dependencies = {}) {
  return loadCompiled(readFileSync(new URL(relative, import.meta.url), "utf8"), relative, dependencies)
}

test("bookings in one practice freeze two charging businesses independently of appointment ownership", async () => {
  const { snapshotAppointmentOwnership } = load("../lib/practice-appointment-ownership.ts")
  const practice = { name: "Shared Practice", publicLocationLabel: "Studio" }
  const members = {
    first: { role: "THERAPIST", practice },
    second: { role: "THERAPIST", practice, practitionerMerchant: { id: "solo_connection", practiceId: "solo", practice: { name: "Solo Massage" } } },
  }
  const tx = { practiceMembership: {
    findUnique: async ({ where }) => members[where.practiceId_userId.userId],
  } }
  const first = await snapshotAppointmentOwnership(tx, "shared", "first")
  const second = await snapshotAppointmentOwnership(tx, "shared", "second")
  assert.equal(first.originalMerchantPracticeId, "shared")
  assert.equal(first.originalMerchantLabel, "Shared Practice")
  assert.equal(second.originalMerchantPracticeId, "solo")
  assert.equal(second.originalMerchantLabel, "Solo Massage")
  assert.equal(second.originalStripeMerchantId, "solo_connection")
  assert.equal(second.bookingOwnership, "PRACTICE")
})

test("one front desk can collect ordinary payments for its two granted merchants only", async () => {
  const seller = { sellerName: "Public Seller", statementDescriptor: "PUBLIC SELLER" }
  const merchant = (practiceId) => ({ practiceId, id: practiceId + "_connection", accountId: "acct_" + practiceId,
    livemode: false, collectionEnabled: true, sellerConfirmedById: practiceId + "_owner", sellerIdentityKey: "key" })
  const merchants = { shared: merchant("shared"), solo: merchant("solo") }
  const appointments = Object.fromEntries([["first", "shared", 7500], ["second", "solo", 12000], ["other", "solo", 12000]].map(
    ([id, merchantPracticeId, amount]) => [id, {
      id, practiceId: id === "other" ? "alien" : "shared", therapistId: merchantPracticeId + "_owner", status: "CONFIRMED",
      originalMerchantPracticeId: merchantPracticeId, originalMerchantLabel: merchantPracticeId === "solo" ? "Solo Massage" : "Shared Practice",
      originalStripeMerchantId: merchants[merchantPracticeId].id, departures: [], practice: { stripeMerchant: merchants.shared },
      serviceItems: [{ servicePriceCents: amount, serviceCurrency: "USD" }],
    }],
  ))
  const payments = new Map()
  const attempts = new Map()
  const sessions = new Map()
  const dispatched = []
  const ids = ["a","b"].map((letter) => letter.repeat(8) + "-98de-4eb9-9d19-b988f048c686")
  const hostedUrl = "https://checkout.stripe.com/c/pay/fixture"
  let grants = ["shared_connection", "solo_connection"]
  let disableAtDispatch = false
  let phases = 0
  const db = {
    $queryRaw: async () => [],
    $transaction: async (run) => {
      const phase = ++phases
      const result = await run(db)
      if (disableAtDispatch && phase === 2) merchants.solo.collectionEnabled = false
      return result
    },
    practiceStripeMerchant: { findUnique: async ({ where }) => merchants[where.practiceId] },
    practiceMembership: {
      findFirst: async ({ where }) => where.role === "OWNER" ? { id: "seller_owner" } : null,
      findUnique: async ({ where }) => where.practiceId_userId.practiceId === "shared" && where.practiceId_userId.userId === "desk"
        ? { id: "desk_membership", role: "STAFF" } : null,
    },
    practiceStripeReceptionGrant: { findUnique: async ({ where }) => grants.includes(where.membershipId_merchantId.merchantId)
      ? { merchantId: where.membershipId_merchantId.merchantId } : null },
    appointment: { findFirst: async ({ where }) => {
      const row = appointments[where.id]
      if (!row || (where.practiceId ? row.practiceId !== where.practiceId : where.practiceClient.userId !== "signed_in_buyer")) return null
      const payment = payments.get(where.id)
      return { ...row, stripePayment: payment && { ...payment, attempts: [attempts.get(where.id)] } }
    } },
    appointmentStripePayment: {
      create: async ({ data }) => payments.set(data.appointmentId, data),
      update: async ({ where, data }) => Object.assign(payments.get(where.appointmentId), data),
    },
    appointmentStripeCheckoutAttempt: {
      create: async ({ data }) => {
        const attempt = { id: ids[attempts.size], state: "RESERVED", dispatchStartedAt: null, sessionId: null, ...data }
        attempts.set(data.appointmentId, attempt)
        return attempt
      },
      findUniqueOrThrow: async ({ where }) => {
        const attempt = [...attempts.values()].find((value) => value.id === where.id)
        return { ...attempt, payment: payments.get(attempt.appointmentId) }
      },
      findUnique: async ({ where }) => {
        const attempt = [...attempts.values()].find((value) => value.id === where.id)
        return attempt && { ...attempt, payment: payments.get(attempt.appointmentId) }
      },
      findFirst: async ({ where }) => {
        const attempt = [...attempts.values()].find((value) => value.id === where.id && value.sessionId === where.sessionId && value.dispatchStartedAt)
        if (!attempt || payments.get(attempt.appointmentId).livemode !== where.payment.livemode) return null
        return { ...attempt, payment: { ...payments.get(attempt.appointmentId), appointment: appointments[attempt.appointmentId] } }
      },
      update: async ({ where, data }) => Object.assign([...attempts.values()].find((value) => value.id === where.id), data),
    },
  }
  const { startAppointmentCheckout, reconcileReceptionCheckoutReturn } = load("../lib/practice-payments/appointment-stripe-service.ts", {
    "server-only": {}, "@/lib/prisma": { prisma: db }, "./stripe-appointment-checkout": checkout,
    "./stripe-appointment-provider": {
      APPOINTMENT_PAYMENT_PATH: "/calendar/appointment-payments", stripeSellerIdentityKey: () => "key", stripeHostedUrl: (url) => url,
      verifyStripeMerchant: async (_stripe, connection) => connection.collectionEnabled ? { state: "READY", seller } : { state: "DISABLED" },
    },
  })
  const stripe = { checkout: { sessions: {
    create: async (params, options) => {
      const amount = params.line_items[0].price_data.unit_amount
      dispatched.push([options.stripeAccount, amount])
      const session = { id: "cs_test_" + dispatched.length, mode: "payment", livemode: false, status: "open", payment_status: "unpaid",
        metadata: params.metadata, client_reference_id: params.client_reference_id, amount_total: amount, currency: "usd", payment_intent: null,
        url: hostedUrl }
      sessions.set(session.id, session)
      return session
    },
    retrieve: async (sessionId) => sessions.get(sessionId),
  } } }
  const collect = (id, merchantId, amountCents, practiceId = "shared", userId = "desk") => startAppointmentCheckout(
    userId, id, { ...seller, merchantRef: merchantId + "_connection", sellerIdentityKey: "key", amountCents },
    { stripe, livemode: false, origin: "https://atmoshaper.example" }, { practiceId },
  )
  await assert.rejects(collect("first", "shared", 1), /unavailable/)
  await assert.rejects(collect("other", "solo", 12000), /unavailable/)
  await assert.rejects(collect("first", "shared", 7500, "shared", "therapist"), /unavailable/)
  grants = ["shared_connection"]
  await assert.rejects(collect("second", "solo", 12000), /unavailable/)
  grants.push("solo_connection")
  appointments.second.status = "NO_SHOW"
  await assert.rejects(collect("second", "solo", 12000), /unavailable/)
  appointments.second.status = "CONFIRMED"
  merchants.solo.collectionEnabled = false
  await assert.rejects(collect("second", "solo", 12000), /unavailable/)
  assert.deepEqual(dispatched, [])
  merchants.solo.collectionEnabled = true
  phases = 0
  disableAtDispatch = true
  await assert.rejects(collect("second", "solo", 12000), /unavailable/)
  assert.deepEqual(dispatched, [])
  merchants.solo.collectionEnabled = true
  disableAtDispatch = false
  assert.equal(await collect("second", "solo", 12000), hostedUrl)
  assert.equal(await startAppointmentCheckout("signed_in_buyer", "second", {
    ...seller, merchantRef: "solo_connection", sellerIdentityKey: "key", amountCents: 12000,
  }, { stripe, livemode: false, origin: "https://atmoshaper.example" }), hostedUrl)
  assert.equal(await collect("first", "shared", 7500), hostedUrl)
  assert.deepEqual(dispatched, [["acct_solo", 12000], ["acct_shared", 7500]])
  assert.equal(payments.get("second").paidAt, undefined)
  for (const [appointmentId, suffix] of [["first", "2"], ["second", "1"]]) {
    const session = sessions.get("cs_test_" + suffix)
    session.status = "complete"
    session.payment_status = "paid"
    session.payment_intent = { id: "pi_fixture" + suffix, status: "succeeded", amount_received: session.amount_total,
      currency: "usd", livemode: false }
    const attempt = attempts.get(appointmentId)
    assert.equal(await reconcileReceptionCheckoutReturn(stripe, false, "unrelated", attempt.id, session.id), null)
    assert.equal(payments.get(appointmentId).paidAt, undefined)
    assert.deepEqual(await reconcileReceptionCheckoutReturn(stripe, false, "desk", attempt.id, session.id), { practiceId: "shared", appointmentId })
  }
  assert.equal(payments.get("first").paymentIntentId, "pi_fixture2")
  assert.equal(payments.get("second").paymentIntentId, "pi_fixture1")
})
