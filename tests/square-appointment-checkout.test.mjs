import * as calendarPermissions from "../lib/calendar-location-permissions.js"
import { appointmentMerchantReviewKey, appointmentMerchantTerms } from "../lib/practice-appointment-ownership.ts"
import { boundedWebhookBody } from "../lib/practice-payments/bounded-webhook-body.js"
import test from "node:test"
import assert from "node:assert/strict"
import { readFile } from "node:fs/promises"
import { createAppointmentPilotModuleLoader, withAppointmentPilot } from "./helpers/appointment-pilot.mjs"
import * as prepayment from "../lib/practice-payments/booking-prepayment.js"
import * as cardReserve from "../lib/practice-payments/booking-card-reserve.js"
import * as paymentDomain from "../lib/practice-payments/domain.js"
import * as contract from "../lib/practice-payments/square-appointment-contract.js"
import { createHash, createHmac } from "node:crypto"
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

test("optional processors and practitioner choices resolve the exact destination for a new appointment", () => {
  const unconnected = { id: "host", name: "Host Practice" }
  const ownStripe = { id: "host-stripe", accountId: "acct_host", collectionEnabled: false }
  const stripeOnly = { ...unconnected, stripeMerchant: ownStripe }
  const squareOnly = { ...unconnected,
    squareMerchant: { id: "host-square", practiceId: "host", sellerName: "Host Business", useForNewAppointments: true } }
  const practice = { ...stripeOnly,
    squareMerchant: { id: "host-square", practiceId: "host", sellerName: "Host Business", useForNewAppointments: false } }
  const stripe = { id: "practitioner-stripe", practiceId: "independent", accountId: "acct_independent", practice: { name: "Independent Practice" } }
  const square = { id: "practitioner-square", practiceId: "independent", sellerName: "Independent Business", useForNewAppointments: false, collectionEnabled: false }
  assert.deepEqual(appointmentMerchantTerms(unconnected, null), { originalMerchantPracticeId: "host",
    originalMerchantLabel: "Host Practice", originalStripeMerchantId: null, originalSquareMerchantId: null })
  assert.equal(appointmentMerchantTerms(stripeOnly, null).originalStripeMerchantId, "host-stripe")
  assert.equal(appointmentMerchantTerms(squareOnly, null).originalSquareMerchantId, "host-square")
  const before = appointmentMerchantTerms(practice, null)
  assert.equal(before.originalSquareMerchantId, null)
  assert.equal(before.originalStripeMerchantId, "host-stripe")
  const switched = { ...practice, squareMerchant: { ...practice.squareMerchant, useForNewAppointments: true, collectionEnabled: false } }
  const host = appointmentMerchantTerms(switched, null)
  assert.equal(host.originalSquareMerchantId, "host-square")
  assert.equal(host.originalMerchantLabel, "Host Business")
  assert.notEqual(appointmentMerchantReviewKey(host), appointmentMerchantReviewKey(before))
  assert.equal(appointmentMerchantTerms(switched, stripe).originalStripeMerchantId, "practitioner-stripe")
  const reserved = appointmentMerchantTerms(switched, { ...stripe, accountId: null })
  assert.equal(reserved.originalStripeMerchantId, null)
  assert.equal(reserved.originalSquareMerchantId, null)
  assert.equal(reserved.originalMerchantPracticeId, "independent")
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
const load = createAppointmentPilotModuleLoader(import.meta.url)

test("Square OAuth cannot claim prior authorization state belonging to another workspace", async () => {
  let claims = 0
  const db = {
    practiceSquareMerchant: { findFirst: async () => ({ practiceId: "old-workspace" }) },
    $transaction: async () => { claims += 1 },
  }
  const path = "lib/practice-payments/square-appointment-merchant.ts"
  const { finishSquareOAuth } = load(await readFile(new URL("../" + path, import.meta.url), "utf8"), path, {
    "server-only": {}, "@/lib/prisma": { prisma: db }, "./square-appointment-contract": contract,
    "./square-appointment-provider": {},
  })
  await withAppointmentPilot({ practiceId: "private-workspace", ownerId: "owner", buyerId: "buyer" }, async () => {
    const state = "x".repeat(43)
    assert.equal(await finishSquareOAuth({ mode: "sandbox", applicationId: "synthetic" }, "owner", { state, code: "synthetic" }), null)
    assert.equal(claims, 0)
  })
})

test("an expired Square OAuth attempt cannot exchange its authorization code", async () => {
  const expiredAt = new Date(Date.now() - 60_000)
  let exchanges = 0
  const tx = {
    $queryRaw: async () => [],
    practiceMembership: { findFirst: async () => ({ id: "fixture-owner-membership" }) },
    practiceSquareMerchant: {
      updateMany: async ({ where }) => ({ count: where.oauthExpiresAt?.gt > expiredAt ? 0 : 1 }),
      findFirst: async () => ({ practiceId: "private-workspace" }),
    },
  }
  const db = {
    practiceSquareMerchant: { findFirst: async () => ({ practiceId: "private-workspace" }) },
    $transaction: (callback) => callback(tx),
  }
  const path = "lib/practice-payments/square-appointment-merchant.ts"
  const { finishSquareOAuth } = load(await readFile(new URL("../" + path, import.meta.url), "utf8"), path, {
    "server-only": {}, "@/lib/prisma": { prisma: db }, "./square-appointment-contract": contract,
    "./square-appointment-provider": { exchangeSquareToken: async () => { exchanges += 1 } },
  })
  await withAppointmentPilot({ practiceId: "private-workspace", ownerId: "owner", buyerId: "buyer" }, async () => {
    assert.equal(await finishSquareOAuth({ mode: "sandbox", applicationId: "synthetic" }, "owner",
      { state: "x".repeat(43), code: "synthetic" }), null)
    assert.equal(exchanges, 0)
  })
})

test("Square fee recovery finds an exact payment on a later page without holding database locks", async () => {
  const fee = { operationId: operation.id, state: "RESERVED", amountCents: operation.amountCents, dispatchStartedAt: new Date("2026-12-01T12:00Z") }
  const matching = { ...payment, reference_id: fee.operationId, customer_id: "fixture-customer" }
  const appointment = { id: "fee-appointment", practiceId: "fixture-practice", fixedLocationId: "east", noShowFee: fee }
  const merchant = { id: "fixture-merchant-row", practiceId: appointment.practiceId, practice: { memberships: [{}] } }
  const hold = { paymentProvider: "SQUARE", merchantRef: merchant.id, merchantAccountId: "fixture-merchant", livemode: false }
  const requests = []
  const updates = []
  let inTransaction = false
  let revokeOnLock = false
  let staffLocations = ["east"]
  const db = {
    practiceSquareMerchant: { findFirst: async () => merchant },
    practiceSquareNoShowGrant: { findUnique: async () => ({ membershipId: "fixture-member" }) },
    appointmentNoShowFee: { update: async ({ data }) => { assert.ok(inTransaction); updates.push(data) } },
    async $transaction(callback) {
      inTransaction = true
      try { return await callback(db) } finally { inTransaction = false }
    },
  }
  const path = "lib/practice-payments/no-show-fee-square.ts"
  const service = load(await readFile(new URL("../" + path, import.meta.url), "utf8"), path, {
    "server-only": {}, "@/lib/prisma": { prisma: db }, "./provider-contracts": {},
    "@/lib/calendar-location-permissions": calendarPermissions,
    "./no-show-fee-stripe": { feeAudit: async () => {} },
    "./no-show-fee-review": {
      cardReserveScope: () => ({ hold, merchantPracticeId: merchant.practiceId, consent: { squareCardId: "fixture-card", customerId: matching.customer_id } }),
      feeCalendarRole: async () => ({
        id: "fixture-member", role: "STAFF",
        access: { view: { allLocations: false, locationIds: staffLocations, unassigned: false } },
      }),
      hasOriginalFeeContext: () => true,
      findFeeAppointment: async () => appointment,
      lockFeeAppointment: async () => {
        if (revokeOnLock) staffLocations = ["west"]
        return appointment
      },
    },
    "./square-appointment-merchant": { authorizedSquareSeller: async () => "fixture-token" },
    "./square-appointment-contract": contract,
    "./square-booking-policy": { originalSquareBookingLocation: () => operation.locationId },
    "./square-appointment-provider": {
      async squareRequest(_config, path) {
        requests.push(path)
        const url = new URL(path, "https://example.test")
        if (url.pathname === "/v2/payments") {
          assert.equal(inTransaction, false)
          assert.equal(url.searchParams.get("location_id"), operation.locationId)
          return url.searchParams.has("cursor") ? { payments: [matching] } : { payments: [], cursor: "page-2" }
        }
        assert.ok(inTransaction)
        return { payment: matching }
      },
    },
  })

  await service.checkSquareFeeStatus({}, "fixture-owner", appointment.practiceId, appointment.id)

  assert.equal(requests.length, 3)
  assert.match(requests[1], /cursor=page-2$/)
  assert.equal(requests[2], "/v2/payments/" + matching.id)
  assert.equal(updates[0].state, "PAID")
  assert.equal(updates[0].squarePaymentId, matching.id)

  // The original merchant grant remains in force after Calendar visibility is revoked.
  requests.length = 0
  updates.length = 0
  revokeOnLock = true
  await service.checkSquareFeeStatus({}, "fixture-staff", appointment.practiceId, appointment.id)
  assert.deepEqual(requests, [])
  assert.deepEqual(updates, [])
  await assert.rejects(() => service.checkSquareFeeStatus({}, "fixture-staff", appointment.practiceId, appointment.id), /Fee review unavailable/)
  for (const decision of ["charge", "waive"]) {
    await assert.rejects(() => service.decideSquareAppointmentFee(
      "fixture-staff", appointment.practiceId, appointment.id, decision, fee.amountCents, {},
    ), /Fee review unavailable/)
  }
})
const policyPath = "lib/practice-payments/square-booking-policy.ts"
const bookingPolicy = load(await readFile(new URL("../" + policyPath, import.meta.url), "utf8"), policyPath, {
  "server-only": {}, "./booking-prepayment": prepayment, "./booking-card-reserve": cardReserve, "./domain": paymentDomain,
})
const config = { enabled: true, mode: "sandbox", applicationId: "fixture-app", origin: "https://app.example" }
const consent = { merchantRef: "fixture-ref", sellerName: "Recorded business", locationName: "Recorded location", amountCents: 8750 }
const scope = { userId: "buyer" }
const hostedUrl = "https://sandbox.square.link/u/fixture"
class SquareInvalidCursorError extends Error {}

function squareServiceFixture({ sale = {}, paymentHold, creditRedemption, giftCents, buyerUserId = scope.userId, sellerPracticeId = "seller" } = {}) {
  const merchant = {
    id: consent.merchantRef, practiceId: sellerPracticeId, merchantId: "fixture-merchant", locationId: operation.locationId,
    mode: config.mode, applicationId: config.applicationId, sellerName: consent.sellerName, locationName: consent.locationName,
    collectionEnabled: true, revokedAt: null, authorizedAt: new Date("2026-12-01T13:00:00.500Z"), confirmedById: "owner",
  }
  const appointment = {
    id: "appointment", practiceId: "practice", originalMerchantPracticeId: sellerPracticeId, originalMerchantLabel: merchant.sellerName,
    originalSquareMerchant: merchant, practiceClient: { userId: buyerUserId }, bookingGroupId: null, status: "CONFIRMED", departures: [], serviceItems: [],
  }
  const hold = paymentHold && { bookingGroupId: "booking-group", anchorAppointmentId: appointment.id, paymentProvider: "SQUARE",
    policyVersion: prepayment.FULL_PREPAYMENT_POLICY, expiresAt: new Date(Date.now() + 120_000), state: "AWAITING_PAYMENT",
    merchantRef: merchant.id, merchantAccountId: merchant.merchantId, sellerIdentityKey: bookingPolicy.squareBookingSellerKey(merchant),
    livemode: false, amountCents: 8750, squareLocationId: merchant.locationId, squareLocationName: merchant.locationName,
    ...paymentHold }
  if (hold) Object.assign(appointment, { bookingGroupId: hold.bookingGroupId, status: "REQUESTED",
    bookingGroup: { practiceId: appointment.practiceId, prepayment: hold } })
  if (creditRedemption) Object.assign(appointment, {
    bookingGroupId: "booking-group",
    bookingGroup: { practiceId: appointment.practiceId, creditRedemption: { id: "paid-by-package" } },
  })
  if (giftCents) {
    const merchantKey = createHash("sha256")
      .update(JSON.stringify([sellerPracticeId, "SQUARE", bookingPolicy.squareBookingSellerKey(merchant)]))
      .digest("hex")
    appointment.bookingGroup.creditRedemption = {
      commitmentId: appointment.id, merchantPracticeId: sellerPracticeId, merchantProvider: "SQUARE", merchantRef: merchant.id,
      merchantKey, giftState: "RESERVED", amountCents: giftCents, serviceAmountCents: consent.amountCents, currency: "USD",
    }
  }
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
          if (state.row?.expiryDeleteStartedAt && !previous?.expiryDeleteStartedAt && state.onExpiryFence) state.onExpiryFence()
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
    practice: { findFirst: async () => ({ id: appointment.practiceId }) },
    practiceMembership: { findUnique: async () => ({ role: "OWNER" }) },
    bookingPrepayment: { findUnique: async () => hold ?? null },
    appointmentSquarePayment: {
      findMany: async ({ where }) => {
        if (!state.row || !hold) return []
        const policyVersion = where.appointment.bookingPrepaymentAnchor.policyVersion
        const eligible = typeof policyVersion === "string" ? policyVersion === hold.policyVersion : policyVersion.in.includes(hold.policyVersion)
        return eligible ? [{ ...state.row, appointment: { practiceId: appointment.practiceId,
          originalMerchantPracticeId: merchant.practiceId, bookingGroupId: hold.bookingGroupId } }] : []
      },
      create: async ({ data }) => {
        locksHeld()
        assert.equal(state.row, null)
        state.row = { dispatchStartedAt: null, orderId: null, paidAt: null, linkId: null,
          checkoutSearchCursor: null, checkoutSearchOffset: 0, orderCanceledAt: null,
          expiryCheckAfter: null, expiryDeleteStartedAt: null, ...data }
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
  db.bookingCreditRedemption = { fields: { amountCents: "fixture-amount" } }
  const providerOrder = () => ({ ...order, reference_id: state.row.id, ...state.orderOverride })
  const link = { id: "fixture-link", order_id: order.id, url: hostedUrl }
  const api = load(serviceSource, servicePath, {
    "server-only": {},
    "@/lib/calendar-location-permissions": calendarPermissions, "@/lib/prisma": { prisma: db },
    "./appointment-stripe-service": { appointmentStripeAmount: () => 8750 },
    "./booking-prepayment-service": {
      lockBookingPrepayment: async (_tx, groupId) => {
        assert.ok(practicesLocked)
        assert.equal(groupId, appointment.bookingGroupId)
        return hold ?? null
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
      authorizedSquareSeller: async () => {
        assert.ok(practicesLocked)
        if (state.authorizationUnavailable) throw new Error("seller authorization unavailable")
        return "original-seller-token"
      },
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
      deleteSquarePaymentLink: async (_config, token, id) => {
        locksHeld()
        assert.equal(token, "original-seller-token")
        assert.equal(id, link.id)
        assert.ok(state.commits.at(-1).expiryDeleteStartedAt instanceof Date)
        state.paths.push("DELETE " + id)
        state.orderOverride = { ...state.orderOverride, state: "CANCELED" }
        if (state.onDelete) await state.onDelete()
        return { id, cancelled_order_id: order.id }
      },
      squareRequest: async (_config, path, token, body) => {
        assert.equal(token, "original-seller-token")
        assert.ok(practicesLocked)
        state.paths.push(path)
        if (body?.idempotency_key) {
          locksHeld()
          assert.ok(state.commits.at(-1).dispatchStartedAt instanceof Date)
          assert.equal(body.idempotency_key, state.row.id)
          if (giftCents) assert.equal(body.order.line_items[0].base_price_money.amount, consent.amountCents - giftCents)
          if (paymentHold?.policyVersion === prepayment.BOOKING_DEPOSIT_POLICY) {
            assert.equal(body.order.line_items[0].base_price_money.amount, hold.amountCents)
          }
          if (state.lostReply) throw new Error("ambiguous reply")
          return { payment_link: link }
        }
        if (path.startsWith("/v2/online-checkout/payment-links?")) {
          const cursor = new URL(path, config.origin).searchParams.get("cursor")
          return state.catalog ? state.catalog(cursor, link) : { payment_links: state.catalogMissing ? [] : [link] }
        }
        if (path === "/v2/online-checkout/payment-links/" + link.id) return { payment_link: { ...link, ...state.linkOverride } }
        if (path === "/v2/orders/batch-retrieve") {
          assert.equal(body.location_id, operation.locationId)
          assert.ok(body.order_ids.length <= 100)
          return { orders: body.order_ids.includes(order.id) ? [providerOrder()] : [] }
        }
        if (path === "/v2/orders/" + order.id) {
          if (state.orderUnavailable) throw new Error("order unavailable")
          return { order: providerOrder() }
        }
        if (path === "/v2/payments/" + payment.id) return { payment: { ...payment, status: state.paymentStatus ?? payment.status, ...state.paymentOverride } }
        assert.fail("unexpected Square request " + path)
      },
    },
  })
  return { api, state, merchant, open: (quoted = consent) => api.openSquareAppointmentCheckout(config, scope, appointment.id, quoted),
    refresh: () => api.refreshSquareAppointmentStatus(config, scope, appointment.id),
    expire: () => api.expireSquareBookingPrepayments(config),
    webhook: (signal) => api.reconcileSquareAppointmentEvent(config, {
      type: "payment.updated", merchantId: merchant.merchantId, orderId: order.id, locationId: merchant.locationId, ...signal,
    }) }
}

test("Square creates no checkout for a service settled by a booking package", async () => {
  const { open, state } = squareServiceFixture({ creditRedemption: true })
  assert.equal(await open(), null)
  assert.equal(state.row, null)
  assert.deepEqual(state.paths, [])
})

test("Square confirms only the gift remainder for the original seller and location", async () => {
  const remainder = { ...consent, amountCents: 2250 }
  const money = { amount: 2250, currency: "USD" }
  const { merchant, state, open, webhook } = squareServiceFixture({
    giftCents: 6500, paymentHold: { amountCents: 2250 },
    sale: { orderOverride: { total_money: money }, paymentOverride: { amount_money: money, total_money: money } },
  })

  assert.equal(await open(), null)
  const originalLocation = merchant.locationId
  merchant.locationId = "replacement-location"
  assert.equal(await open(remainder), null)
  merchant.locationId = originalLocation
  assert.equal(await open(remainder), hostedUrl)
  assert.equal(await open(remainder), hostedUrl)
  assert.equal(state.paths.filter((path) => path === "/v2/online-checkout/payment-links").length, 1)
  await webhook({ eventId: "gift-remainder", paymentId: payment.id })
  await webhook({ eventId: "gift-remainder", paymentId: payment.id })
  assert.equal(state.row.amountCents, 2250)
  assert.equal(state.row.paymentId, payment.id)
  assert.ok(state.row.paidAt instanceof Date)
  assert.equal(state.hold.state, "CONFIRMED")
  assert.equal(state.events.length, 1)
})

test("Square checkout cannot cross the private pilot's recorded merchant workspace", async () => {
  const { api, open, state } = squareServiceFixture()
  await withAppointmentPilot({ practiceId: "practice", ownerId: "owner", buyerId: scope.userId }, async () => {
    assert.equal(await open(), null)
    assert.equal(state.row, null)
    assert.deepEqual(state.paths, [])
    assert.deepEqual(await api.listSquareAppointments({ userId: "staff", practiceId: "practice" }, config), { rows: [], hasOlder: false })
  })
})

test("Square reception can only start checkout for the pilot Buyer", async () => {
  const reception = { userId: "owner", practiceId: "practice" }
  const wrong = squareServiceFixture({ sellerPracticeId: "practice", buyerUserId: "another-buyer" })
  const approved = squareServiceFixture({ sellerPracticeId: "practice" })
  await withAppointmentPilot({ practiceId: "practice", ownerId: "owner", buyerId: scope.userId }, async () => {
    assert.equal(await wrong.api.openSquareAppointmentCheckout(config, reception, "appointment", consent), null)
    assert.equal(wrong.state.row, null)
    assert.deepEqual(wrong.state.paths, [])
    assert.equal(await approved.api.openSquareAppointmentCheckout(config, reception, "appointment", consent), hostedUrl)
  })
})

test("Square receipt detail requires the current private pilot Owner and Calendar visibility", async () => {
  const { api } = squareServiceFixture({ sellerPracticeId: "practice" })
  const member = { role: "STAFF", calendarAccessOverride: { view: { allLocations: false, locationIds: ["east"], unassigned: false } } }
  let condition
  const db = {
    practiceMembership: { findUnique: async () => member },
    appointment: { findFirst: async ({ where }) => { condition = where; return null } },
  }
  await withAppointmentPilot({ practiceId: "practice", ownerId: "owner", buyerId: scope.userId }, async () => {
    await api.loadSquareAppointment({ userId: "owner", practiceId: "practice" }, "appointment", config, db)
  })

  assert.equal(condition.id, "appointment")
  const [merchantScope, calendarScope] = condition.AND
  const privatePractice = merchantScope.AND[0].OR.find(({ practiceId }) => practiceId === "practice")
  assert.deepEqual(privatePractice.practice.memberships, { some: { userId: "owner", role: "OWNER" } })
  assert.deepEqual(calendarScope.AND[0], { fixedLocationId: { in: ["east"] } })
})

test("the expiry worker closes the exact abandoned prepayment link only after its hold deadline", async () => {
  const { state, open, expire } = squareServiceFixture({ paymentHold: {} })
  assert.equal(await open(), hostedUrl)
  state.orderOverride = { state: "DRAFT" }
  await expire()
  assert.equal(state.hold.state, "AWAITING_PAYMENT")
  assert.ok(!state.paths.some((path) => path.startsWith("DELETE")))
  state.hold.expiresAt = new Date(Date.now() - 1000)
  await expire()
  assert.equal(state.hold.state, "RELEASED")
  assert.ok(state.row.orderCanceledAt instanceof Date)
  assert.equal(state.paths.filter((path) => path.startsWith("DELETE")).length, 1)
  await expire()
  assert.equal(state.paths.filter((path) => path.startsWith("DELETE")).length, 1)
})

test("a payment that races expiry cancellation remains an exact merchant review receipt", async () => {
  const { state, open, expire, webhook } = squareServiceFixture({ paymentHold: {} })
  await open()
  state.hold.expiresAt = new Date(Date.now() - 1000)
  state.orderOverride = { state: "DRAFT" }
  state.onDelete = () => { state.orderOverride.tenders = [{ payment_id: payment.id }] }
  const results = await Promise.all([expire(), expire()])
  assert.equal(results.reduce((sum, run) => sum + run.paidReview, 0), 1)
  assert.equal(state.row.paymentId, payment.id)
  assert.equal(state.hold.state, "PAID_REVIEW")
  assert.ok(state.paths.includes("/v2/payments/" + payment.id))
  assert.equal(state.paths.filter((path) => path.startsWith("DELETE")).length, 1)
  await webhook({ eventId: "late-replay", paymentId: payment.id })
  assert.equal(state.hold.state, "PAID_REVIEW")
  assert.equal(state.writes.filter((write) => write.paymentId === payment.id).length, 1)
})

test("a tender that appears after the canceled-order read still goes to merchant review", async () => {
  const { state, open, expire } = squareServiceFixture({ paymentHold: {} })
  await open()
  state.hold.expiresAt = new Date(Date.now() - 1000)
  state.orderOverride = { state: "DRAFT" }
  assert.equal((await expire()).closed, 1)
  state.row.expiryCheckAfter = new Date(Date.now() - 1000)
  state.orderOverride.tenders = [{ payment_id: payment.id }]
  assert.equal((await expire()).paidReview, 1)
  assert.equal(state.row.paymentId, payment.id)
  assert.equal(state.hold.state, "PAID_REVIEW")
  assert.equal(state.paths.filter((path) => path.startsWith("DELETE")).length, 1)
})

test("a lost cancellation reply recovers by reading the original order without sending a second DELETE", async () => {
  const { state, open, expire } = squareServiceFixture({ paymentHold: {} })
  await open()
  state.hold.expiresAt = new Date(Date.now() - 1000)
  state.orderOverride = { state: "OPEN" }
  state.onDelete = () => {
    state.orderUnavailable = true
    throw new Error("cancellation reply lost")
  }
  assert.equal((await expire()).manualReview, 1)
  assert.equal(state.hold.state, "RELEASED")
  assert.equal(state.row.orderCanceledAt, null)
  state.row.expiryCheckAfter = new Date(Date.now() - 1000)
  state.orderUnavailable = false
  assert.equal((await expire()).closed, 1)
  assert.ok(state.row.orderCanceledAt instanceof Date)
  assert.equal(state.paths.filter((path) => path.startsWith("DELETE")).length, 1)
})

test("expiry still releases the booking when the original authorization or link cannot be verified", async () => {
  const { state, merchant, open, expire } = squareServiceFixture({ paymentHold: {} })
  await open()
  state.hold.expiresAt = new Date(Date.now() - 1000)
  state.orderOverride = { state: "DRAFT" }
  state.authorizationUnavailable = true
  assert.equal((await expire()).pending, 1)
  assert.equal(state.hold.state, "RELEASED")
  assert.equal(state.row.expiryDeleteStartedAt, null)
  state.authorizationUnavailable = false
  state.row.expiryCheckAfter = new Date(Date.now() - 1000)
  state.linkOverride = { order_id: "unrelated-order" }
  assert.equal((await expire()).pending, 1)
  assert.equal(state.row.expiryDeleteStartedAt, null)
  state.row.expiryCheckAfter = new Date(Date.now() - 1000)
  state.linkOverride = {}
  merchant.locationId = "new-location"
  assert.equal((await expire()).closed, 1)
  assert.equal(state.paths.filter((path) => path.startsWith("DELETE")).length, 1)
})

test("when the seller authorization disappears after the fence, the unsent cancellation can recover", async () => {
  const { state, open, expire } = squareServiceFixture({ paymentHold: {} })
  await open()
  state.hold.expiresAt = new Date(Date.now() - 1000)
  state.orderOverride = { state: "DRAFT" }
  state.onExpiryFence = () => { state.authorizationUnavailable = true }
  assert.equal((await expire()).pending, 1)
  assert.equal(state.row.expiryDeleteStartedAt, null)
  assert.ok(!state.paths.some((path) => path.startsWith("DELETE")))
  state.authorizationUnavailable = false
  delete state.onExpiryFence
  state.row.expiryCheckAfter = new Date(Date.now() - 1000)
  assert.equal((await expire()).closed, 1)
  assert.equal(state.paths.filter((path) => path.startsWith("DELETE")).length, 1)
})

test("an expired booking recovers its lost checkout response before canceling the link", async () => {
  const { state, open, expire } = squareServiceFixture({ sale: { lostReply: true }, paymentHold: {} })
  await assert.rejects(open(), /ambiguous reply/)
  state.hold.expiresAt = new Date(Date.now() - 1000)
  state.orderOverride = { state: "DRAFT" }
  assert.equal((await expire()).closed, 1)
  assert.equal(state.row.orderId, order.id)
  assert.equal(state.row.linkId, "fixture-link")
  assert.equal(state.paths.filter((path) => path === "/v2/online-checkout/payment-links").length, 1)
})

test("only an authenticated scheduler can run Square expiry", async () => {
  const routePath = "app/api/appointments/square/expire-prepayments/route.ts"
  const route = load(await readFile(new URL("../" + routePath, import.meta.url), "utf8"), routePath, {
    "@/lib/practice-payments/square-appointment-provider": { squareConfig: () => config },
    "@/lib/practice-payments/square-appointment-service": { expireSquareBookingPrepayments: async () => ({ closed: 1, failed: 0 }) },
  })
  const name = "ATMO_APPOINTMENT_SQUARE_EXPIRY_SECRET"
  const saved = process.env[name]
  const request = (token) => new Request(config.origin + "/api/appointments/square/expire-prepayments", {
    method: "POST", headers: { authorization: "Bearer " + token },
  })
  try {
    delete process.env[name]
    assert.equal((await route.POST(request("scheduler-fixture"))).status, 404)
    process.env[name] = "scheduler-fixture"
    assert.equal((await route.POST(request("wrong"))).status, 401)
    const result = await route.POST(request("scheduler-fixture"))
    assert.equal(result.status, 200)
    assert.deepEqual(await result.json(), { closed: 1, failed: 0 })
  } finally {
    if (saved === undefined) delete process.env[name]
    else process.env[name] = saved
  }
})

test("Square cancellation sends a DELETE to the exact link using the seller token", async (t) => {
  const providerPath = "lib/practice-payments/square-appointment-provider.ts"
  const { deleteSquarePaymentLink } = load(await readFile(new URL("../" + providerPath, import.meta.url), "utf8"), providerPath, {
    "server-only": {}, "@/lib/auth-security": {}, "./square-appointment-contract": contract,
  })
  const api = "https://square-api.example"
  const fetchMock = t.mock.method(globalThis, "fetch", async () =>
    Response.json({ id: "fixture-link", cancelled_order_id: order.id }))
  const reply = await deleteSquarePaymentLink({ ...config, api }, "original-seller-token", "fixture-link")
  assert.deepEqual(reply, { id: "fixture-link", cancelled_order_id: order.id })
  assert.equal(fetchMock.mock.callCount(), 1)
  const [url, request] = fetchMock.mock.calls[0].arguments
  assert.equal(url, api + "/v2/online-checkout/payment-links/fixture-link")
  assert.equal(request.method, "DELETE")
  assert.equal(request.headers.Authorization, "Bearer original-seller-token")
  assert.equal(request.body, undefined)
})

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

test("a Square pause rejects fresh checkout and recovers a started payment after an outage", async () => {
  const paused = { ...config, enabled: false }
  const fresh = squareServiceFixture()
  assert.equal(await fresh.api.openSquareAppointmentCheckout(paused, scope, "appointment", consent), null)
  assert.deepEqual(fresh.state.paths, [])

  const { api, state, merchant, open } = squareServiceFixture()
  assert.equal(await open(), hostedUrl)
  const operationId = state.row.id
  state.orderOverride = { tenders: [{ payment_id: payment.id }] }
  state.orderUnavailable = true
  const refresh = () => api.refreshSquareAppointmentStatus(paused, scope, "appointment")
  await assert.rejects(refresh(), /order unavailable/)
  assert.equal(state.row.paidAt, null)

  state.orderUnavailable = false
  await refresh()
  assert.equal(state.row.id, operationId)
  assert.equal(state.row.merchantId, merchant.merchantId)
  assert.equal(state.row.paymentId, payment.id)
  assert.ok(state.row.paidAt instanceof Date)
  assert.equal(state.paths.filter((path) => path === "/v2/online-checkout/payment-links").length, 1)
})

test("a delayed revocation cannot revoke a newer grant within the same second", async () => {
  const { api, state, merchant } = squareServiceFixture()
  Object.assign(merchant, {
    encryptedAccessToken: "fixture-encrypted-access",
    encryptedRefreshToken: "fixture-encrypted-refresh",
    tokenExpiresAt: new Date("2026-12-31T13:00:00.500Z"),
  })
  const ids = { merchantId: merchant.merchantId, type: "oauth.authorization.revoked" }
  await api.reconcileSquareAppointmentEvent(config, { ...ids, eventId: "older", revokedAt: "2026-12-01T13:00:00.246373287Z" })
  assert.equal(merchant.revokedAt, null)
  assert.equal(merchant.collectionEnabled, true)
  assert.equal(merchant.encryptedRefreshToken, "fixture-encrypted-refresh")
  await api.reconcileSquareAppointmentEvent(config, { ...ids, eventId: "newer", revokedAt: "2026-12-01T13:00:00.501Z" })
  assert.equal(merchant.revokedAt.toISOString(), "2026-12-01T13:00:00.501Z")
  assert.equal(merchant.collectionEnabled, false)
  assert.equal(merchant.encryptedAccessToken, null)
  assert.equal(merchant.encryptedRefreshToken, null)
  assert.equal(merchant.tokenExpiresAt, null)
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

test("duplicate checkout submissions and reordered notifications preserve one confirmed appointment receipt", async () => {
  const { state, open, webhook } = squareServiceFixture()
  const responses = await Promise.all([open(), open()])
  assert.ok(responses.includes(hostedUrl) && responses.every((url) => url === null || url === hostedUrl))
  assert.equal(await open(), hostedUrl)
  assert.equal(state.paths.filter((path) => path === "/v2/online-checkout/payment-links").length, 1)

  await webhook({ eventId: "completion", paymentId: payment.id })
  assert.equal(state.row.paymentId, payment.id)
  const paidAt = state.row.paidAt
  assert.ok(paidAt instanceof Date)

  // A late notification for the settled payment cannot replace its verified receipt.
  await webhook({ type: "payment.created", eventId: "older-created", paymentId: payment.id })
  await webhook({ eventId: "completion", paymentId: payment.id })
  assert.equal(state.row.paymentId, payment.id)
  assert.equal(state.row.paidAt, paidAt)
  assert.deepEqual(state.events.map((event) => event.eventId), ["completion", "older-created"])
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
      findUnique: async () => {
        assert.ok(locked)
        return { squareMerchant: squareDefault, memberships: [{ role: "OWNER", userId: "owner" }, ...practitioners] }
      },
      update: async ({ data }) => { assert.ok(locked); changes.push(data); return { slug: "practice" } },
    },
  }
  const { savePracticeBookingPaymentMode } = load(bookingSource, bookingPath, {
    "next/navigation": { redirect: (location) => { throw new Error(location) } },
    "@/lib/prisma": { prisma: db },
    "@/lib/practice-payments/booking-prepayment": prepayment,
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
  form.set("bookingPaymentMode", "DEPOSIT")
  form.set("depositKind", "fixed")
  form.set("depositValue", "10.00")
  stripeAvailable = false
  await assert.rejects(savePracticeBookingPaymentMode(form), /^Error: \/calendar\/booking\?practice=practice$/)
  assert.equal(changes.at(-1).bookingDepositFixedCents, 1000)
  squareDefault.confirmedById = "former-owner"
  await assert.rejects(savePracticeBookingPaymentMode(form), /payment=square-routes/)
  squareDefault.confirmedById = "owner"
  form.set("bookingPaymentMode", "CARD_TO_RESERVE")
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
    ["FULL_PREPAYMENT", "DEPOSIT", "CARD_TO_RESERVE", "FULL_PREPAYMENT", "CARD_TO_RESERVE", "CARD_TO_RESERVE", "PAY_AT_APPOINTMENT"])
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

test("Square deposit checkout charges the held portion and settles the original location after a failed tender", async () => {
  const { state, merchant, open, webhook } = squareServiceFixture({
    paymentHold: { policyVersion: prepayment.BOOKING_DEPOSIT_POLICY, depositTotalCents: 12000 },
  })
  assert.equal(await open(), hostedUrl)
  assert.equal(state.row.amountCents, 8750)
  assert.equal(state.hold.state, "AWAITING_PAYMENT")
  state.paymentStatus = "FAILED"
  await webhook({ paymentId: payment.id, eventId: "deposit-failed" })
  assert.equal(state.row.paidAt, null)
  assert.equal(state.hold.state, "AWAITING_PAYMENT")
  assert.equal(await open(), hostedUrl)
  merchant.locationId = "replacement-location"
  state.paymentStatus = "COMPLETED"
  await webhook({ paymentId: payment.id, eventId: "deposit-wrong-location", locationId: merchant.locationId })
  assert.equal(state.row.paidAt, null)
  assert.equal(state.hold.state, "AWAITING_PAYMENT")
  await webhook({ paymentId: payment.id, eventId: "deposit-paid", locationId: operation.locationId })
  assert.equal(state.hold.state, "CONFIRMED")
  assert.equal(state.row.paymentId, payment.id)
  assert.equal(state.row.locationId, operation.locationId)
  await webhook({ paymentId: payment.id, eventId: "deposit-paid", locationId: operation.locationId })
  assert.equal(state.writes.filter(({ paymentId }) => paymentId === payment.id).length, 1)
  assert.equal(state.paths.filter((path) => path === "/v2/online-checkout/payment-links").length, 1)
})

test("Square expires an abandoned deposit checkout and retains a verified late payment for merchant review", async () => {
  const { state, open, expire, webhook } = squareServiceFixture({
    paymentHold: { policyVersion: prepayment.BOOKING_DEPOSIT_POLICY, depositTotalCents: 12000, state: "AWAITING_APPROVAL" },
  })
  assert.equal(await open(), null)
  state.hold.state = "AWAITING_PAYMENT"
  assert.equal(await open(), hostedUrl)
  state.hold.expiresAt = new Date(Date.now() - 1000)
  state.orderOverride = { state: "DRAFT" }
  assert.equal((await expire()).closed, 1)
  assert.equal(state.hold.state, "RELEASED")
  assert.ok(state.row.orderCanceledAt)
  await webhook({ paymentId: payment.id, eventId: "deposit-late" })
  assert.equal(state.hold.state, "PAID_REVIEW")
  assert.equal(state.row.paymentId, payment.id)
})

test("Square full prepayment cannot start before approval and retains a late receipt for review", async () => {
  const { state, open, webhook } = squareServiceFixture({ paymentHold: { state: "AWAITING_APPROVAL" } })
  assert.equal(await open(), null)
  state.hold.state = "AWAITING_PAYMENT"
  assert.equal(await open(), hostedUrl)
  state.hold.expiresAt = new Date(Date.now() - 1000)
  assert.equal(await open(), null)
  await webhook({ paymentId: payment.id, eventId: "unrelated-seller", merchantId: "other-seller" })
  await webhook({ paymentId: payment.id, eventId: "unrelated-location", locationId: "other-location" })
  assert.equal(state.hold.state, "AWAITING_PAYMENT")
  assert.equal(state.row.paidAt, null)
  assert.equal(state.events.length, 0)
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
