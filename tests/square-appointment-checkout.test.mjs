import { appointmentMerchantReviewKey, appointmentMerchantTerms } from "../lib/practice-appointment-ownership.ts"
import { boundedWebhookBody } from "../lib/practice-payments/bounded-webhook-body.js"
import test from "node:test"
import assert from "node:assert/strict"
import { readFile } from "node:fs/promises"
import { createCompiledModuleLoader } from "./helpers/compiled-module.mjs"
import * as prepayment from "../lib/practice-payments/booking-prepayment.js"
import * as cardReserve from "../lib/practice-payments/booking-card-reserve.js"
import * as paymentDomain from "../lib/practice-payments/domain.js"
import * as contract from "../lib/practice-payments/square-appointment-contract.js"
import { createHmac } from "node:crypto"
import { readSquareEvent, squareAuthorizationUrl, squareCheckoutRequest, squareLocationReady, squarePaymentOutcome } from "../lib/practice-payments/square-appointment-contract.js"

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
  assert.deepEqual(checkout.checkout_options, {
    allow_tipping: false, enable_coupon: false, enable_loyalty: false, redirect_url: "https://app.example/return",
  })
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
    revokedAt: null, paymentId: "fixture-payment", orderId: "fixture-order", locationId: null,
  })
  assert.equal(readSquareEvent(body + " ", signature, url, key), null)
  assert.equal(readSquareEvent(body, signature, "https://unrelated.example/webhook", key), null)
})

test("only the exact completed, reread payment and order can settle an operation", () => {
  assert.equal(squarePaymentOutcome(operation, order, payment, "fixture-payment"), "paid")
  assert.equal(squarePaymentOutcome({ ...operation, orderId: null }, order, payment, "fixture-payment"), "paid")
  for (const change of [{ status: "APPROVED" }, { location_id: "unrelated" }, { id: "different" },
    { total_money: { amount: 9000, currency: "USD" } }, { amount_money: { amount: 8750, currency: "CAD" } }]) {
    assert.equal(squarePaymentOutcome(operation, order, { ...payment, ...change }, "fixture-payment"), null)
  }
  assert.equal(squarePaymentOutcome(operation, { ...order, reference_id: "unrelated" }, payment, "fixture-payment"), null)
  for (const status of ["FAILED", "CANCELED"]) {
    assert.equal(squarePaymentOutcome(operation, order, { ...payment, status }, "fixture-payment"), "unpaid")
  }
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


test("signed revocation uses the nested timestamp even when the envelope was created later", () => {
  const url = "https://app.example/api/appointments/square/webhook"
  const key = "synthetic-example"
  const event = { event_id: "fixture-revocation", merchant_id: "fixture-merchant", type: "oauth.authorization.revoked",
    created_at: "2026-12-01T13:00:02.500Z",
    data: { type: "revocation", id: "fixture-record", object: { revocation: { revoked_at: "2026-12-01T13:00:00.246373287Z" } } } }
  const read = () => {
    const body = JSON.stringify(event)
    return readSquareEvent(body, createHmac("sha256", key).update(url + body).digest("base64"), url, key)
  }
  assert.equal(read()?.revokedAt, "2026-12-01T13:00:00.246373287Z")
  event.data.object.revocation.revoked_at = "2026-12-01"
  assert.equal(read(), null)
})


const servicePath = "lib/practice-payments/square-appointment-service.ts"
const serviceSource = await readFile(new URL("../" + servicePath, import.meta.url), "utf8")
const load = createCompiledModuleLoader(import.meta.url)
const policyPath = "lib/practice-payments/square-booking-policy.ts"
const bookingPolicy = load(await readFile(new URL("../" + policyPath, import.meta.url), "utf8"), policyPath, {
  "server-only": {}, "./booking-prepayment": prepayment, "./booking-card-reserve": cardReserve, "./domain": paymentDomain,
})
const config = { enabled: true, mode: "sandbox", applicationId: "fixture-app", origin: "https://app.example" }
const consent = { merchantRef: "fixture-ref", sellerName: "Recorded business", locationName: "Recorded location", amountCents: 8750 }
const scope = { userId: "buyer" }
const hostedUrl = "https://sandbox.square.link/u/fixture"
class SquareInvalidCursorError extends Error {}

function squareServiceFixture({ sale = {}, paymentHold } = {}) {
  const merchant = {
    id: consent.merchantRef, practiceId: "seller", merchantId: "fixture-merchant", locationId: operation.locationId,
    mode: config.mode, applicationId: config.applicationId, sellerName: consent.sellerName, locationName: consent.locationName,
    collectionEnabled: true, revokedAt: null, authorizedAt: new Date("2026-12-01T13:00:00.500Z"), confirmedById: "owner",
  }
  const appointment = {
    id: "appointment", practiceId: "practice", originalMerchantPracticeId: "seller", originalMerchantLabel: merchant.sellerName,
    originalSquareMerchant: merchant, bookingGroupId: null, status: "CONFIRMED", departures: [], serviceItems: [],
  }
  const hold = paymentHold && { bookingGroupId: "booking-group", anchorAppointmentId: appointment.id, paymentProvider: "SQUARE",
    policyVersion: prepayment.FULL_PREPAYMENT_POLICY, expiresAt: new Date(Date.now() + 120_000), state: "AWAITING_PAYMENT",
    merchantRef: merchant.id, merchantAccountId: merchant.merchantId, sellerIdentityKey: bookingPolicy.squareBookingSellerKey(merchant),
    livemode: false, amountCents: 8750, squareLocationId: merchant.locationId, squareLocationName: merchant.locationName,
    ...paymentHold }
  if (hold) Object.assign(appointment, { bookingGroupId: hold.bookingGroupId, status: "REQUESTED", bookingGroup: { prepayment: hold } })
  const state = { hold, row: null, scoped: true, preflight: true, commits: [], events: [], writes: [], paths: [], ...sale }
  let transaction = Promise.resolve()
  let appointmentLocked = false
  let practicesLocked = false
  const locksHeld = () => assert.ok(appointmentLocked && practicesLocked)
  const db = {
    $transaction(callback) {
      const run = transaction.then(async () => {
        const previous = structuredClone(state.row)
        try {
          const result = await callback(db)
          state.commits.push(structuredClone(state.row))
          if (state.row?.dispatchStartedAt && !previous?.dispatchStartedAt && state.onFence) state.onFence()
          return result
        } catch (error) {
          state.row = previous
          throw error
        } finally {
          appointmentLocked = false
          practicesLocked = false
        }
      })
      transaction = run.catch(() => {})
      return run
    },
    $queryRaw: async (sql) => {
      assert.ok(practicesLocked && sql.join("?").includes('FROM "Appointment"'))
      appointmentLocked = true
      return [{ id: appointment.id }]
    },
    appointment: { findFirst: async ({ where, select }) => {
      if (!state.scoped || (where.practiceClient && where.practiceClient.userId !== scope.userId)) return null
      if (select.originalSquareMerchant) locksHeld()
      return { ...appointment, squarePayment: state.row }
    } },
    bookingPrepayment: { findUnique: async () => hold ?? null },
    appointmentSquarePayment: {
      create: async ({ data }) => {
        locksHeld()
        assert.equal(state.row, null)
        state.row = { dispatchStartedAt: null, orderId: null, paidAt: null, linkId: null,
          checkoutSearchCursor: null, checkoutSearchOffset: 0, orderCanceledAt: null, ...data }
        return state.row
      },
      findUnique: async ({ where }) => {
        if (where.mode_orderId) return state.row?.orderId === where.mode_orderId.orderId
          ? { ...state.row, appointment: { practiceId: appointment.practiceId } } : null
        locksHeld()
        return state.row
      },
      findFirst: async ({ where }) => {
        assert.ok(practicesLocked)
        return state.row?.dispatchStartedAt && where.merchantRef === merchant.id
          && (!where.id || state.row.id === where.id) ? state.row : null
      },
      updateMany: async ({ where, data }) => {
        locksHeld()
        assert.deepEqual(where, { id: state.row.id, dispatchStartedAt: null, linkId: null, orderId: null, paidAt: null })
        state.row = { ...state.row, ...data }
        return { count: 1 }
      },
      update: async ({ where, data }) => {
        assert.ok(practicesLocked)
        assert.equal(where.id, state.row.id)
        state.row = { ...state.row, ...data }
        state.writes.push(data)
        return state.row
      },
    },
    practiceSquareMerchant: {
      findFirst: async () => ({ practiceId: merchant.practiceId }),
      findUniqueOrThrow: async () => { assert.ok(practicesLocked); return merchant },
      update: async ({ data }) => { assert.ok(practicesLocked); Object.assign(merchant, data) },
    },
    appointmentSquareEvent: {
      findUnique: async ({ where }) => state.events.find((event) => event.eventId === where.mode_eventId.eventId),
      create: async ({ data }) => { state.events.push(data) },
    },
  }
  const providerOrder = () => ({ ...order, reference_id: state.row.id, ...state.orderOverride })
  const link = { id: "fixture-link", order_id: order.id, url: hostedUrl }
  const api = load(serviceSource, servicePath, {
    "server-only": {},
    "@/lib/prisma": { prisma: db },
    "./appointment-stripe-service": { appointmentStripeAmount: () => 8750 },
    "./booking-prepayment-service": {
      lockBookingPrepayment: async (_tx, groupId) => {
        assert.ok(practicesLocked && hold)
        assert.equal(groupId, hold.bookingGroupId)
        return hold
      },
      settleBookingPrepayment: async (_tx, bookingHold, outcome) => {
        assert.ok(practicesLocked && bookingHold === hold)
        hold.state = prepayment.bookingPrepaymentOutcome(hold.state, hold.expiresAt, outcome)
        if (hold.state === "CONFIRMED") appointment.status = "CONFIRMED"
        return []
      },
    },
    "./booking-prepayment": prepayment,
    "./booking-card-reserve": cardReserve,
    "./square-booking-policy": bookingPolicy,
    "@/lib/calendar-sync-service": { pushCalendarEventToGoogleBestEffort: async () => undefined },
    "./square-appointment-merchant": {
      lockSquarePractices: async (_db, source, seller) => {
        assert.ok(source === appointment.practiceId ? seller === merchant.practiceId : source === merchant.practiceId)
        practicesLocked = true
      },
      authorizedSquareSeller: async () => { assert.ok(practicesLocked); return "original-seller-token" },
      currentSquareOwner: async () => { locksHeld(); return { id: "owner" } },
      verifySquareCollection: async () => {
        locksHeld()
        if (!state.preflight) throw new Error("temporary preflight failure")
        return "original-seller-token"
      },
    },
    "./square-appointment-contract": contract,
    "./square-appointment-provider": {
      SQUARE_PAYMENT_PATH: "/calendar/square-appointment-payment",
      SquareInvalidCursorError,
      squareHostedUrl: (_config, url) => url === hostedUrl ? url : null,
      squareRequest: async (_config, path, token, body) => {
        assert.equal(token, "original-seller-token")
        assert.ok(practicesLocked)
        state.paths.push(path)
        if (body?.idempotency_key) {
          locksHeld()
          assert.ok(state.commits.at(-1).dispatchStartedAt instanceof Date)
          assert.equal(body.idempotency_key, state.row.id)
          if (state.lostReply) throw new Error("ambiguous reply")
          return { payment_link: link }
        }
        if (path.startsWith("/v2/online-checkout/payment-links?")) {
          const cursor = new URL(path, config.origin).searchParams.get("cursor")
          return state.catalog ? state.catalog(cursor, link) : { payment_links: state.catalogMissing ? [] : [link] }
        }
        if (path === "/v2/orders/batch-retrieve") {
          assert.equal(body.location_id, operation.locationId)
          assert.ok(body.order_ids.length <= 100)
          return { orders: body.order_ids.includes(order.id) ? [providerOrder()] : [] }
        }
        if (path === "/v2/orders/" + order.id) return { order: providerOrder() }
        if (path === "/v2/payments/" + payment.id) return { payment: { ...payment, status: state.paymentStatus ?? payment.status } }
        assert.fail("unexpected Square request " + path)
      },
    },
  })
  return { api, state, merchant, open: () => api.openSquareAppointmentCheckout(config, scope, appointment.id, consent),
    refresh: () => api.refreshSquareAppointmentStatus(config, scope, appointment.id),
    webhook: (signal) => api.reconcileSquareAppointmentEvent(config, {
      type: "payment.updated", merchantId: merchant.merchantId, orderId: order.id, locationId: merchant.locationId, ...signal,
    }) }
}

test("a temporary preflight failure leaves an unspent claim and concurrent retries send one checkout", async () => {
  const { state, open } = squareServiceFixture({ sale: { preflight: false } })
  assert.equal(await open(), null)
  const id = state.row.id
  assert.equal(state.row.dispatchStartedAt, null)
  assert.deepEqual(state.paths, [])
  state.preflight = true
  const replies = await Promise.all([open(), open(), open()])
  assert.ok(replies.includes(hostedUrl))
  assert.equal(state.row.id, id)
  assert.deepEqual(state.paths, ["/v2/online-checkout/payment-links", "/v2/orders/" + order.id])
  assert.equal(await open(), hostedUrl)
})

test("losing collection authority after the fence safely releases the unsent claim", async () => {
  const { state, open } = squareServiceFixture()
  state.onFence = () => { state.scoped = false }
  assert.equal(await open(), null)
  assert.equal(state.row.dispatchStartedAt, null)
  assert.deepEqual(state.paths, [])
  state.scoped = true
  delete state.onFence
  assert.equal(await open(), hostedUrl)
})

test("an ambiguous checkout is never posted again and recovery rejects a mismatched amount", async () => {
  const { state, open, refresh } = squareServiceFixture({ sale: { lostReply: true, catalogMissing: true } })
  await assert.rejects(open(), /ambiguous reply/)
  assert.equal(await open(), null)
  await refresh()
  assert.equal(state.row.orderId, null)
  state.catalogMissing = false
  state.orderOverride = { total_money: { amount: 1, currency: "USD" } }
  await refresh()
  assert.equal(state.row.orderId, null)
  state.orderOverride = {}
  state.scoped = false
  const calls = state.paths.length
  await refresh()
  assert.equal(state.paths.length, calls)
  state.scoped = true
  await refresh()
  assert.equal(state.row.checkoutUrl, hostedUrl)
  assert.equal(await open(), hostedUrl)
  assert.equal(state.paths.filter((path) => path === "/v2/online-checkout/payment-links").length, 1)
})

test("a delayed revocation cannot revoke a newer grant within the same second", async () => {
  const { api, state, merchant } = squareServiceFixture()
  const ids = { merchantId: merchant.merchantId, type: "oauth.authorization.revoked" }
  await api.reconcileSquareAppointmentEvent(config, { ...ids, eventId: "older", revokedAt: "2026-12-01T13:00:00.246373287Z" })
  assert.equal(merchant.revokedAt, null)
  assert.equal(merchant.collectionEnabled, true)
  await api.reconcileSquareAppointmentEvent(config, { ...ids, eventId: "newer", revokedAt: "2026-12-01T13:00:00.501Z" })
  assert.equal(merchant.revokedAt.toISOString(), "2026-12-01T13:00:00.501Z")
  assert.equal(merchant.collectionEnabled, false)
  assert.equal(state.events.length, 2)
})

test("terminal unpaid tenders consume their own event and a later exact tender repairs the original receipt", async () => {
  const { api, state, merchant, open, refresh } = squareServiceFixture({ sale: { lostReply: true, paymentStatus: "APPROVED" } })
  await assert.rejects(open(), /ambiguous reply/)
  const signal = (eventId) => ({ type: "payment.updated", eventId, merchantId: merchant.merchantId, paymentId: payment.id, orderId: order.id })
  await assert.rejects(api.reconcileSquareAppointmentEvent(config, signal("pending")), /outcome/)
  assert.equal(state.events.length, 0)
  state.paymentStatus = "FAILED"
  await api.reconcileSquareAppointmentEvent(config, signal("failed"))
  state.paymentStatus = "CANCELED"
  await api.reconcileSquareAppointmentEvent(config, signal("cancelled"))
  assert.equal(state.row.orderId, order.id)
  assert.equal(state.row.paidAt, null)
  assert.equal(state.events.length, 2)
  state.orderOverride = { tenders: [{ payment_id: payment.id }] }
  state.catalogMissing = true
  state.paymentStatus = "COMPLETED"
  await refresh()
  assert.equal(state.row.paymentId, payment.id)
  assert.ok(state.row.paidAt instanceof Date)
  assert.equal(state.paths.filter((path) => path === "/v2/online-checkout/payment-links").length, 1)
})


const bookingPath = "app/calendar/actions/booking-prepayment.ts"
const bookingSource = await readFile(new URL("../" + bookingPath, import.meta.url), "utf8")

test("booking policy can use a ready practitioner-only Square route and keeps existing defaults available", async () => {
  let locked = false
  let squareDefault = null
  let squareConfig = { ...config, cardReserveEnabled: true }
  let stripeAvailable = true
  let practitioners = []
  const changes = []
  const db = {
    $transaction: async (callback) => {
      try { return await callback(db) } finally { locked = false }
    },
    practiceSquareMerchant: { findUnique: async () => { assert.ok(locked); return squareDefault } },
    practiceMembership: { findMany: async () => { assert.ok(locked); return practitioners } },
    practice: {
      update: async ({ data }) => { assert.ok(locked); changes.push(data); return { slug: "practice" } },
    },
  }
  const { savePracticeBookingPaymentMode } = load(bookingSource, bookingPath, {
    "next/navigation": { redirect: (location) => { throw new Error(location) } },
    "@/lib/prisma": { prisma: db },
    "@/lib/practice-payments/booking-prepayment-service": { prepaymentDeadline: () => new Date() },
    "@/lib/practice-payments/stripe-appointment-provider": { appointmentStripeCreationConfig: () => stripeAvailable ? {} : null },
    "@/lib/practice-payments/booking-card-reserve": { cardReservePolicy: () => ({}) },
    "@/lib/practice-payments/card-reserve-settings": {},
    "@/lib/practice-payments/domain": { parseMoneyCents: () => 1000 },
    "@/lib/practice-payments/square-appointment-provider": { squareConfig: () => squareConfig },
    "@/lib/practice-payments/square-booking-policy": bookingPolicy,
    "./access": {
      currentUserId: async () => "owner", fieldString: (data, key) => data.get(key) ?? "",
      lockCalendarOperatorAccess: async (_tx, practiceId, userId, roles) => {
        assert.deepEqual([practiceId, userId, roles], ["practice", "owner", ["OWNER"]])
        locked = true
      },
    },
    "./revalidation": { revalidateCalendarRoutes: () => {} },
  })
  const form = new FormData()
  form.set("practiceId", "practice")
  form.set("cardReserveCancelHours", "24")
  form.set("cardReserveGraceMinutes", "10")
  squareDefault = { useForNewAppointments: true, id: "merchant", merchantId: "seller", applicationId: config.applicationId,
    mode: config.mode, locationId: "location", locationName: "Location", sellerName: "Seller",
    collectionEnabled: true, confirmedById: "owner", cardReserveAuthorized: false }
  form.set("bookingPaymentMode", "FULL_PREPAYMENT")
  await assert.rejects(savePracticeBookingPaymentMode(form), /^Error: \/calendar\/booking\?practice=practice$/)
  form.set("bookingPaymentMode", "CARD_TO_RESERVE")
  await assert.rejects(savePracticeBookingPaymentMode(form), /payment=square-routes/)
  squareDefault.cardReserveAuthorized = true
  await assert.rejects(savePracticeBookingPaymentMode(form), /^Error: \/calendar\/booking\?practice=practice$/)
  const practitionerMerchant = { ...squareDefault, useForNewAppointments: false, cardReserveAuthorized: false,
    practice: { independentOwnerId: "practitioner", memberships: [{ userId: "owner" }, { userId: "practitioner" }] } }
  squareDefault = null
  stripeAvailable = false
  await assert.rejects(savePracticeBookingPaymentMode(form), /payment=square-routes/)
  practitioners = [{ userId: "practitioner", role: "THERAPIST", practitionerSquareMerchant: practitionerMerchant }]
  await assert.rejects(savePracticeBookingPaymentMode(form), /payment=square-routes/)
  form.set("bookingPaymentMode", "FULL_PREPAYMENT")
  await assert.rejects(savePracticeBookingPaymentMode(form), /^Error: \/calendar\/booking\?practice=practice$/)
  form.set("bookingPaymentMode", "CARD_TO_RESERVE")
  practitionerMerchant.cardReserveAuthorized = true
  await assert.rejects(savePracticeBookingPaymentMode(form), /^Error: \/calendar\/booking\?practice=practice$/)
  practitionerMerchant.practice.memberships.shift()
  await assert.rejects(savePracticeBookingPaymentMode(form), /payment=square-routes/)
  stripeAvailable = true
  squareConfig = null
  await assert.rejects(savePracticeBookingPaymentMode(form), /^Error: \/calendar\/booking\?practice=practice$/)
  form.set("bookingPaymentMode", "PAY_AT_APPOINTMENT")
  await assert.rejects(savePracticeBookingPaymentMode(form), /^Error: \/calendar\/booking\?practice=practice$/)
  assert.deepEqual(changes.map(({ bookingPaymentMode }) => bookingPaymentMode),
    ["FULL_PREPAYMENT", "CARD_TO_RESERVE", "FULL_PREPAYMENT", "CARD_TO_RESERVE", "CARD_TO_RESERVE", "PAY_AT_APPOINTMENT"])
})


test("Square full prepayment confirms once from the original exact payment and ignores older unpaid tenders", async () => {
  const { state, open, webhook } = squareServiceFixture({ paymentHold: {} })
  assert.equal(await open(), hostedUrl)
  assert.equal(state.hold.state, "AWAITING_PAYMENT")
  state.paymentStatus = "FAILED"
  await webhook({ paymentId: payment.id, eventId: "failed" })
  assert.equal(state.row.paidAt, null)
  assert.equal(state.hold.state, "AWAITING_PAYMENT")
  state.paymentStatus = "COMPLETED"
  await webhook({ paymentId: payment.id, eventId: "completed" })
  assert.equal(state.hold.state, "CONFIRMED")
  assert.equal(state.row.paymentId, payment.id)
  const receipt = state.row.paidAt
  state.paymentStatus = "FAILED"
  await webhook({ paymentId: payment.id, eventId: "reordered" })
  await webhook({ paymentId: payment.id, eventId: "completed" })
  assert.equal(state.row.paidAt, receipt)
})

test("Square full prepayment cannot start before approval and retains a late receipt for review", async () => {
  const { state, open, webhook } = squareServiceFixture({ paymentHold: { state: "AWAITING_APPROVAL" } })
  assert.equal(await open(), null)
  state.hold.state = "AWAITING_PAYMENT"
  assert.equal(await open(), hostedUrl)
  state.hold.expiresAt = new Date(Date.now() - 1000)
  assert.equal(await open(), null)
  await webhook({ paymentId: payment.id, eventId: "late" })
  assert.equal(state.hold.state, "PAID_REVIEW")
  assert.equal(state.row.paymentId, payment.id)
})

test("lost-link checks resume beyond their first two pages and accept entries beyond Square's advisory limit", async () => {
  const { state, open, refresh } = squareServiceFixture({ sale: { lostReply: true } })
  const other = (prefix, count) => Array.from({ length: count }, (_, i) => ({
    id: prefix + "-link-" + i, order_id: prefix + "-order-" + i, url: hostedUrl,
  }))
  state.catalog = (cursor, link) => {
    if (cursor === null) return { payment_links: other("first", 100), cursor: "second" }
    if (cursor === "second") return { payment_links: other("second", 100), cursor: "third" }
    assert.equal(cursor, "third")
    return { payment_links: [...other("last", 200), link] }
  }
  await assert.rejects(open(), /ambiguous reply/)
  await refresh()
  assert.equal(state.row.checkoutSearchCursor, "third")
  assert.equal(state.row.checkoutUrl, undefined)
  await refresh()
  assert.equal(state.row.checkoutSearchCursor, "third")
  assert.equal(state.row.checkoutSearchOffset, 200)
  assert.equal(state.row.checkoutUrl, undefined)
  await refresh()
  assert.equal(state.row.checkoutSearchCursor, null)
  assert.equal(state.row.checkoutSearchOffset, 0)
  assert.equal(state.row.checkoutUrl, hostedUrl)
  assert.equal(state.paths.filter((path) => path === "/v2/online-checkout/payment-links").length, 1)
})

test("only the exact terminal canceled order without tenders closes the original unpaid checkout", async () => {
  const { state, open, refresh } = squareServiceFixture()
  assert.equal(await open(), hostedUrl)
  const id = state.row.id
  for (const orderOverride of [
    { state: "OPEN", tenders: [] },
    { state: "CANCELED", reference_id: "different-operation" },
    { state: "CANCELED", total_money: { amount: 1, currency: "USD" } },
    { state: "CANCELED", tenders: [{ payment_id: "different-payment" }] },
  ]) {
    state.orderOverride = orderOverride
    await refresh()
    assert.equal(state.row.orderCanceledAt ?? null, null)
  }
  state.orderOverride = { state: "CANCELED", tenders: [] }
  await refresh()
  assert.ok(state.row.orderCanceledAt instanceof Date)
  assert.equal(state.row.id, id)
  assert.equal(state.row.orderId, order.id)
  assert.equal(state.row.linkId, "fixture-link")
  assert.equal(state.row.paidAt, null)
  const count = state.paths.length
  assert.equal(await open(), null)
  await refresh()
  assert.equal(state.paths.length, count)
  assert.equal(state.paths.filter((path) => path === "/v2/online-checkout/payment-links").length, 1)
})


test("an explicitly invalid saved cursor restarts discovery and a transient provider error preserves progress", async () => {
  const { state, open, refresh } = squareServiceFixture({ sale: { lostReply: true } })
  state.catalog = (cursor) => ({ payment_links: [], cursor: cursor ? "saved-cursor" : "second" })
  await assert.rejects(open(), /ambiguous reply/)
  await refresh()
  assert.equal(state.row.checkoutSearchCursor, "saved-cursor")
  state.catalog = () => { throw new Error("temporary catalog failure") }
  await assert.rejects(refresh(), /temporary catalog failure/)
  assert.equal(state.row.checkoutSearchCursor, "saved-cursor")
  state.catalog = () => { throw new SquareInvalidCursorError("expired provider cursor") }
  await refresh()
  assert.equal(state.row.checkoutSearchCursor, null)
  assert.equal(state.row.checkoutSearchOffset, 0)
  assert.equal(state.row.orderCanceledAt, null)
  state.catalog = (cursor, link) => {
    assert.equal(cursor, null)
    return { payment_links: [link] }
  }
  await refresh()
  assert.equal(state.row.checkoutUrl, hostedUrl)
  assert.equal(state.paths.filter((path) => path === "/v2/online-checkout/payment-links").length, 1)
})
