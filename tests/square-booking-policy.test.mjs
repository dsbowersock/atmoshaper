import assert from "node:assert/strict"
import test from "node:test"
import { squareAuthorizationUrl, squareFeePaymentOutcome, squareSavedCardMatches } from "../lib/practice-payments/square-appointment-contract.js"

test("an existing checkout grant does not request customer access until the seller opts in", () => {
  const config = { applicationId: "app", mode: "sandbox", api: "https://connect.squareupsandbox.com", origin: "https://app.example" }
  const scopes = (card) => new URL(squareAuthorizationUrl(config, "state", "/callback", card)).searchParams.get("scope").split(" ")
  assert.equal(scopes(false).some((scope) => scope.startsWith("CUSTOMERS_")), false)
  assert.deepEqual(scopes(true), [...scopes(false), "CUSTOMERS_READ", "CUSTOMERS_WRITE"])
})

test("Square's saved-card syntax and references stay bound to one merchant and booking customer", () => {
  const card = { id: "ccof:opaque", enabled: true, customer_id: "customer-1", reference_id: "setup-1", merchant_id: "merchant-1" }
  assert.equal(squareSavedCardMatches(card, "customer-1", "setup-1", "merchant-1"), true)
  assert.equal(squareSavedCardMatches(card, "customer-2", "setup-1", "merchant-1"), false)
  assert.equal(squareSavedCardMatches(card, "customer-1", "setup-2", "merchant-1"), false)
  assert.equal(squareSavedCardMatches(card, "customer-1", "setup-1", "merchant-2"), false)
  assert.equal(squareSavedCardMatches({ ...card, enabled: false }, "customer-1", "setup-1", "merchant-1"), false)
})

test("a saved-card fee settles only against its original customer, location, amount and operation", () => {
  const operation = { operationId: "fee-1", customerId: "customer-1", locationId: "location-1", amountCents: 2500 }
  const payment = { id: "payment-1", reference_id: "fee-1", customer_id: "customer-1", location_id: "location-1",
    amount_money: { amount: 2500, currency: "USD" }, total_money: { amount: 2500, currency: "USD" }, status: "COMPLETED" }
  assert.equal(squareFeePaymentOutcome(operation, payment, "payment-1"), "PAID")
  assert.equal(squareFeePaymentOutcome(operation, { ...payment, customer_id: "customer-2" }, "payment-1"), null)
  assert.equal(squareFeePaymentOutcome(operation, { ...payment, amount_money: { amount: 2400, currency: "USD" } }, "payment-1"), null)
  assert.equal(squareFeePaymentOutcome(operation, { ...payment, status: "FAILED" }, "payment-1"), "RECOVERY_READY")
  assert.equal(squareFeePaymentOutcome(operation, { ...payment, status: "APPROVED" }, "payment-1"), null)
})

import { readFile } from "node:fs/promises"
import { createAppointmentPilotModuleLoader, withAppointmentPilot } from "./helpers/appointment-pilot.mjs"
import * as calendarLocationPermissions from "../lib/calendar-location-permissions.js"
import * as prepayment from "../lib/practice-payments/booking-prepayment.js"
import * as cardReserve from "../lib/practice-payments/booking-card-reserve.js"
import * as domain from "../lib/practice-payments/domain.js"
import * as contract from "../lib/practice-payments/square-appointment-contract.js"
import * as requestContracts from "../lib/practice-payments/provider-contracts.js"
import { renderToStaticMarkup } from "react-dom/server"

const load = createAppointmentPilotModuleLoader(import.meta.url)
const source = (name) => readFile(new URL("../" + name, import.meta.url), "utf8")
const policyPath = "lib/practice-payments/square-booking-policy.ts"
const policy = load(await source(policyPath), policyPath, {
  "server-only": {}, "./booking-card-reserve": cardReserve, "./booking-prepayment": prepayment, "./domain": domain,
})
const cardPath = "lib/practice-payments/booking-card-square.ts"
const cardSource = await source(cardPath)
const feePath = "lib/practice-payments/no-show-fee-square.ts"
const feeSource = await source(feePath)
const reviewPath = "lib/practice-payments/no-show-fee-review.ts"
const reviewSource = await source(reviewPath)

const config = { enabled: true, cardReserveEnabled: true, mode: "sandbox", applicationId: "fixture-app" }
const merchant = { id: "merchant-ref", practiceId: "practice", applicationId: config.applicationId,
  mode: config.mode, merchantId: "seller", locationId: "location", collectionEnabled: true, cardReserveAuthorized: true,
  confirmedById: "owner", sellerName: "Recorded seller", locationName: "Recorded location",
  authorizedAt: new Date(Date.now() - 60_000), practice: { independentOwnerId: "owner", memberships: [] } }
const merchantKey = policy.squareBookingSellerKey(merchant)
const feeOperationId = "7832b65c-8f71-4fae-bd25-9da229f65eb6"
class Declined extends Error {}

function cardApplication({ replyLost = false, declines = false, permissions = ["CUSTOMERS_READ", "CUSTOMERS_WRITE"],
  state = "AWAITING_PAYMENT" } = {}) {
  const currentMerchant = { ...merchant }
  const hold = { bookingGroupId: "group", paymentProvider: "SQUARE", policyVersion: cardReserve.CARD_RESERVE_POLICY,
    state, merchantRef: merchant.id, merchantAccountId: merchant.merchantId, sellerIdentityKey: merchantKey,
    squareLocationId: merchant.locationId, squareLocationName: merchant.locationName,
    expiresAt: new Date(Date.now() + 120_000), livemode: false,
    cardConsent: { termsKey: "displayed-terms", sellerName: merchant.sellerName },
    anchorAppointment: { practiceId: "practice", originalMerchantPracticeId: "practice", status: "REQUESTED", originalSquareMerchant: currentMerchant } }
  const calls = []
  let processorCard
  const db = {
    bookingPrepayment: { findFirst: async ({ where }) => where.bookingGroup.createdById === "buyer" ? hold : null },
    bookingCardConsent: { update: async ({ data }) => Object.assign(hold.cardConsent, data) },
    $transaction: async (callback) => callback(db),
  }
  const api = load(cardSource, cardPath, {
    "server-only": {}, "@/lib/prisma": { prisma: db },
    "@/lib/calendar-sync-service": { pushCalendarEventToGoogleBestEffort: async () => undefined },
    "./booking-card-reserve": cardReserve, "./square-appointment-contract": contract, "./square-booking-policy": policy,
    "./booking-prepayment-service": { lockBookingPrepayment: async () => hold,
      settleBookingCardReserve: async (_tx, current, signal) => {
        assert.equal(current.state, "AWAITING_PAYMENT")
        assert.equal(signal, "SAVED")
        current.state = "CONFIRMED"
        return ["calendar-event"]
      },
    },
    "./square-appointment-merchant": { lockSquarePractices: async () => undefined,
      verifySquareCollection: async () => "seller-token", authorizedSquareSeller: async () => "seller-token" },
    "./square-appointment-provider": { SquareCardRejectedError: Declined, verifySquareToken: async () => permissions,
      squareRequest: async (_config, path, token, body) => {
        assert.equal(token, "seller-token")
        calls.push(path)
        if (path === "/v2/customers") {
          assert.deepEqual(Object.keys(body).sort(), ["company_name", "idempotency_key", "reference_id"])
          return { customer: { id: "customer", reference_id: body.reference_id } }
        }
        if (path === "/v2/cards") {
          assert.equal(body.source_id, "cnon:synthetic")
          assert.equal(hold.cardConsent.dispatchStartedAt instanceof Date, true)
          if (declines) {
            declines = false
            throw new Declined()
          }
          processorCard = { ...body.card, enabled: true, merchant_id: merchant.merchantId, id: "ccof:opaque" }
          if (replyLost) throw new Error("lost response")
          return { card: processorCard }
        }
        if (path.startsWith("/v2/cards?")) return { cards: [processorCard] }
        assert.fail(path)
      },
    },
  })
  const save = (userId = "buyer", termsKey = "displayed-terms") =>
    api.saveSquareBookingCard(config, userId, "appointment", { termsKey, sellerKey: merchantKey }, "cnon:synthetic")
  return { hold, currentMerchant, calls, save, check: () => api.checkSquareBookingCard(config, "buyer", "appointment") }
}

test("Square card setup requires the original signed-in buyer, approval and current consent", async () => {
  const { calls, hold, save } = cardApplication({ state: "AWAITING_APPROVAL" })
  await assert.rejects(save(), /current booking/)
  hold.state = "AWAITING_PAYMENT"
  await assert.rejects(save("different-buyer"), /unavailable/)
  await assert.rejects(save("buyer", "stale-terms"), /current booking/)
  await withAppointmentPilot({ practiceId: "practice", ownerId: "owner", buyerId: "approved-buyer" }, async () => {
    await assert.rejects(save(), /unavailable/)
    assert.equal(hold.cardConsent.dispatchStartedAt, undefined)
  })
  assert.deepEqual(calls, [])
  await save()
  assert.deepEqual(calls, ["/v2/customers", "/v2/cards"])
  assert.equal(hold.state, "CONFIRMED")
  assert.equal(hold.cardConsent.squareCardId, "ccof:opaque")
  assert.doesNotMatch(JSON.stringify(hold.cardConsent), /cnon:synthetic/)
})

test("a lost Square card response confirms only after finding the original saved card and never dispatches again", async () => {
  const { calls, hold, currentMerchant, save, check } = cardApplication({ replyLost: true })
  await assert.rejects(save(), /lost response/)
  assert.equal(hold.state, "AWAITING_PAYMENT")
  await save()
  Object.assign(currentMerchant, { sellerName: "Renamed business", locationName: "Other location", locationId: "other-location" })
  await assert.rejects(save(), /current booking/)
  await check()
  assert.equal(hold.state, "CONFIRMED")
  assert.equal(hold.cardConsent.sellerName, merchant.sellerName)
  await check()
  assert.equal(calls.filter((path) => path === "/v2/cards").length, 1)
  assert.equal(calls.filter((path) => path.startsWith("/v2/cards?")).length, 1)
})

test("Square identity survives display renames while new setup still requires the reviewed terms", async () => {
  const { calls, currentMerchant, save } = cardApplication()
  currentMerchant.sellerName = "Renamed business"
  assert.equal(policy.squareBookingSellerKey(currentMerchant), merchantKey)
  assert.notEqual(policy.squarePractitionerPolicyKey(currentMerchant), policy.squarePractitionerPolicyKey(merchant))
  await assert.rejects(save(), /current booking/)
  assert.deepEqual(calls, [])
})

test("Square cannot save a card with only a legacy write grant or after the booking hold expires", async () => {
  const { calls, hold, save, check } = cardApplication({ permissions: ["CUSTOMERS_WRITE"] })
  await assert.rejects(save(), /permission is unavailable/)
  assert.equal(hold.state, "AWAITING_PAYMENT")
  assert.equal(hold.cardConsent.dispatchStartedAt, undefined)
  hold.expiresAt = new Date(Date.now() - 1)
  await assert.rejects(save(), /current booking/)
  await check()
  assert.deepEqual(calls, [])
  assert.equal(hold.cardConsent.verifiedAt, undefined)
})

test("leaving Square card setup unsubmitted produces no card or payment when the hold expires", async () => {
  const { calls, hold, check } = cardApplication()
  await check()
  assert.equal(hold.state, "AWAITING_PAYMENT")
  hold.expiresAt = new Date(Date.now() - 1)
  await check()
  assert.equal(hold.cardConsent.authorizedAt, undefined)
  assert.equal(hold.cardConsent.verifiedAt, undefined)
  assert.equal(hold.cardConsent.squareCardId, undefined)
  assert.deepEqual(calls, [])
})

test("a confirmed Square setup decline leaves the hold open for one newly authorized card save", async () => {
  const { calls, hold, save, check } = cardApplication({ declines: true })
  await assert.rejects(save(), /Square declined/)
  assert.equal(hold.state, "AWAITING_PAYMENT")
  assert.equal(hold.cardConsent.dispatchStartedAt, null)
  assert.equal(hold.cardConsent.authorizedAt, null)
  await check()
  await save()
  assert.deepEqual(calls, ["/v2/customers", "/v2/cards", "/v2/cards"])
  assert.equal(hold.state, "CONFIRMED")
  await assert.rejects(save(), /current booking/)
  assert.equal(calls.length, 3)
})

test("Square verification-required errors can clear a setup claim while ambiguous errors preserve it", async (t) => {
  const path = "lib/practice-payments/square-appointment-provider.ts"
  const provider = load(await source(path), path, {
    "server-only": {}, "@/lib/auth-security": {}, "./square-appointment-contract": contract,
  })
  const sandbox = { api: "https://connect.squareupsandbox.com" }
  const fetch = t.mock.method(globalThis, "fetch")
  const rejectWith = (code, status = 400) => fetch.mock.mockImplementation(async () =>
    Response.json({ errors: [{ code }] }, { status }))
  rejectWith("CARD_DECLINED_VERIFICATION_REQUIRED")
  await assert.rejects(provider.squareRequest(sandbox, "/v2/cards", "test-token", {}), provider.SquareCardRejectedError)
  rejectWith("INTERNAL_SERVER_ERROR", 500)
  await assert.rejects(provider.squareRequest(sandbox, "/v2/cards", "test-token", {}), (error) =>
    error instanceof Error && !(error instanceof provider.SquareCardRejectedError))
})

function feeApplication({ fail = false, ordinaryPayment = null, lostCreate = false } = {}) {
  const currentMerchant = { ...merchant }
  const startsAt = new Date(Date.now() - 7_200_000)
  const hold = { bookingGroupId: "group", paymentProvider: "SQUARE", policyVersion: cardReserve.CARD_RESERVE_POLICY,
    state: "CONFIRMED", merchantRef: merchant.id, merchantAccountId: merchant.merchantId,
    sellerIdentityKey: merchantKey, livemode: false, squareLocationId: merchant.locationId, cardConsent: {
      customerId: "customer", squareSetupRef: "setup", squareCardId: "ccof:opaque", sellerName: merchant.sellerName,
      authorizedAt: new Date(Date.now() - 100_000_000), verifiedAt: new Date(Date.now() - 100_000_000),
      feeCents: 2500, cancelHours: 24, graceMinutes: 10,
    } }
  const appointment = { id: "appt", practiceId: merchant.practiceId, eventId: "event", bookingGroupId: "group",
    status: "NO_SHOW", originalMerchantPracticeId: "practice", originalSquareMerchantId: merchant.id,
    practiceClientId: "client", servicePriceCents: 8750, serviceCurrency: "USD", startsAt,
    cardReserveOriginalStart: startsAt, departures: [], noShowFee: null, squarePayment: ordinaryPayment,
    bookingGroup: { prepayment: hold }, practiceClient: { userId: "buyer" } }
  const calls = []
  let providerStatus = "COMPLETED"
  let pending = Promise.resolve()
  const db = {
    $transaction: (callback) => {
      const current = pending.then(() => callback(db))
      pending = current.catch(() => {})
      return current
    },
    $queryRaw: async () => [],
    appointment: { findFirst: async () => appointment },
    practiceMembership: { findUnique: async ({ where }) => ({ id: where.practiceId_userId.userId, role: "STAFF" }) },
    practiceSquareMerchant: { findFirst: async () => currentMerchant, findUnique: async () => currentMerchant },
    practiceSquareNoShowGrant: { findUnique: async ({ where }) => where.membershipId_merchantId.membershipId === "granted" ? {} : null },
    appointmentNoShowFee: {
      findUnique: async ({ where }) => where.operationId === feeOperationId
        ? { appointmentId: appointment.id, operationId: feeOperationId } : null,
      upsert: async ({ create, update }) => {
        appointment.noShowFee = appointment.noShowFee ? { ...appointment.noShowFee, ...update } : { ...create, operationId: feeOperationId }
        return appointment.noShowFee
      },
      update: async ({ data }) => Object.assign(appointment.noShowFee, data),
    },
  }
  const shared = {
    "server-only": {}, "@/lib/prisma": { prisma: db }, "./booking-card-reserve": cardReserve,
    "@/lib/calendar-location-permissions": calendarLocationPermissions,
    "./domain": domain, "./booking-prepayment-service": { lockBookingPrepayment: async () => hold },
    "@/app/calendar/actions/audit": { writeCalendarAuditAndNotifications: async () => undefined },
    "@/lib/booking-waitlist-openings": {},
    "@/lib/calendar-sync-service": {},
  }
  const review = load(reviewSource, reviewPath, shared)
  const api = load(feeSource, feePath, {
    ...shared,
    "./no-show-fee-review": review,
    "./no-show-fee-stripe": { feeAudit: async () => undefined }, "./provider-contracts": requestContracts,
    "./square-appointment-contract": contract, "./square-booking-policy": policy,
    "./square-appointment-merchant": { authorizedSquareSeller: async () => "seller-token",
      verifySquareCollection: async () => "seller-token" },
    "./square-appointment-provider": { SquareFeeDeclinedError: Declined,
      squareRequest: async (_config, path, token, body) => {
        assert.equal(token, "seller-token")
        calls.push(path)
        const payment = { id: "fee-payment", reference_id: feeOperationId, customer_id: "customer",
          location_id: "location", status: providerStatus, amount_money: { amount: 2500, currency: "USD" },
          total_money: { amount: 2500, currency: "USD" } }
        if (path === "/v2/payments") {
          assert.equal(body.source_id, "ccof:opaque")
          assert.equal(body.location_id, merchant.locationId)
          assert.equal(body.idempotency_key, feeOperationId)
          assert.equal(appointment.noShowFee.dispatchStartedAt instanceof Date, true)
          if (fail) throw new Declined("declined")
          if (lostCreate) throw new Error("lost response")
        }
        return { payment }
      } },
  })
  const decide = (decision, userId = "granted", amount = 2500) =>
    api.decideSquareAppointmentFee(userId, "practice", "appt", decision, amount, config)
  const event = (overrides = {}) => api.reconcileSquareFeeEvent(config, { type: "payment.updated", merchantId: merchant.merchantId,
    paymentId: "fee-payment", locationId: merchant.locationId, referenceId: feeOperationId, ...overrides })
  return { appointment, currentMerchant, calls, decide, event, status: (value) => { providerStatus = value } }
}

test("a Square fee decline leaves the original amount unpaid and a separate authorized waiver closes it", async () => {
  const { appointment, calls, decide } = feeApplication({ fail: true })
  await withAppointmentPilot({ practiceId: "practice", ownerId: "owner", buyerId: "buyer" }, async () => {
    await assert.rejects(decide("charge"), /unavailable/)
    await assert.rejects(decide("waive"), /unavailable/)
    assert.equal(appointment.noShowFee, null)
    assert.deepEqual(calls, [])
  })
  await assert.rejects(decide("charge", "reception-without-fee-grant"), /unavailable/)
  await assert.rejects(decide("charge", "granted", 2700), /original fee/)
  await decide("charge")
  assert.equal(appointment.noShowFee.state, "RECOVERY_READY")
  assert.equal(appointment.noShowFee.amountCents, 2500)
  assert.equal(appointment.noShowFee.paidAt, undefined)
  await decide("charge")
  await decide("waive")
  assert.equal(appointment.noShowFee.state, "WAIVED")
  assert.deepEqual(calls, ["/v2/payments"])
})

test("an ambiguous Square fee settles only for the original seller and a duplicate or older event keeps the receipt", async () => {
  const { appointment, currentMerchant, calls, decide, event, status } = feeApplication({ lostCreate: true })
  await assert.rejects(decide("charge"), /lost response/)
  await decide("charge")
  assert.deepEqual(calls, ["/v2/payments"])
  await assert.rejects(decide("waive"), /yet to verify/)
  await event({ merchantId: "unrelated-seller" })
  assert.equal(appointment.noShowFee.state, "RESERVED")
  Object.assign(currentMerchant, { sellerName: "Renamed business", locationName: "Other location", locationId: "other-location" })
  await event({ locationId: currentMerchant.locationId })
  assert.equal(appointment.noShowFee.state, "RESERVED")
  await event()
  await decide("charge")
  const paidAt = appointment.noShowFee.paidAt
  status("FAILED")
  await event()
  assert.equal(appointment.noShowFee.state, "PAID")
  assert.equal(appointment.noShowFee.paidAt, paidAt)
  assert.deepEqual(calls, ["/v2/payments", "/v2/payments/fee-payment"])
})

test("a simultaneous Square charge and waiver have one terminal decision and at most one provider charge", async () => {
  for (const [first, second] of [["charge", "waive"], ["waive", "charge"]]) {
    const { appointment, calls, decide } = feeApplication()
    const results = await Promise.allSettled([decide(first), decide(second)])
    assert.equal(results[0].status, "fulfilled")
    assert.equal(appointment.noShowFee.state, first === "charge" ? "PAID" : "WAIVED")
    await decide("charge")
    assert.equal(calls.filter((path) => path === "/v2/payments").length, first === "charge" ? 1 : 0)
  }
})

test("a Square waitlist booking with an accepted waiver never opens a fee operation", async () => {
  const { appointment, calls, decide } = feeApplication()
  appointment.bookingGroup.prepayment.cardConsent.waitlistFeeWaiverOpeningId = "claimed-opening"
  await assert.rejects(decide("charge"), /original fee/)
  await assert.rejects(decide("waive"), /original fee/)
  assert.equal(appointment.noShowFee, null)
  assert.deepEqual(calls, [])
})

test("Square fee review without verified consent cannot dispatch or waive", async () => {
  const { appointment, calls, decide } = feeApplication()
  appointment.bookingGroup.prepayment.cardConsent.verifiedAt = null
  await assert.rejects(decide("charge"), /unavailable/)
  await assert.rejects(decide("waive"), /unavailable/)
  assert.equal(appointment.noShowFee, null)
  assert.deepEqual(calls, [])
})

test("a new Square fee uses the original location while waiver survives a change in current location", async () => {
  const { appointment, currentMerchant, calls, decide } = feeApplication()
  Object.assign(currentMerchant, { sellerName: "Renamed business", locationName: "Other location", locationId: "other-location" })
  await assert.rejects(decide("charge"), /collection unavailable/)
  await decide("waive")
  assert.equal(appointment.noShowFee.state, "WAIVED")
  assert.deepEqual(calls, [])
})

test("prior verified Square collection is applied before a separate fee dispatch", async () => {
  const { calls, decide } = feeApplication({ ordinaryPayment: {
    merchantRef: merchant.id, merchantId: merchant.merchantId, mode: config.mode, currency: "USD",
    paidAt: new Date(), paymentId: "appointment-payment", amountCents: 8750,
  } })
  await assert.rejects(decide("charge"), /original fee/)
  assert.deepEqual(calls, [])
})

test("Square's buyer fee status shows the signed collecting business, amount and outcome", async () => {
  const { appointment } = feeApplication()
  const feePagePath = "app/calendar/no-show-fees/payment/page.tsx"
  const { default: feePayment } = load(await source(feePagePath), feePagePath, {
    "next/link": "a",
    "next/navigation": {},
    "@/components/ui/app-surface": { AppSurface: "section" },
    "@/components/ui/button": { Button: "button" },
    "@/lib/rsc-session": { getCurrentRscSession: async () => ({ user: { id: "buyer" } }) },
    "@/lib/practice-payments/domain": domain,
    "@/lib/practice-payments/stripe-appointment-provider": { appointmentStripeConfig: () => null },
    "@/lib/practice-payments/no-show-fee-review": {
      findBuyerFeeAppointment: async (userId) => { assert.equal(userId, "buyer"); return appointment },
      cardReserveScope: () => ({ hold: appointment.bookingGroup.prepayment, consent: appointment.bookingGroup.prepayment.cardConsent }),
    },
    "@/lib/practice-payments/no-show-fee-recovery": {},
    "@/lib/practice-payments/square-appointment-provider": { squareConfig: () => config },
    "@/app/calendar/actions/no-show-fees": {},
  })
  for (const [state, status] of [["RESERVED", "Square has yet to verify this fee."], ["WAIVED", "The collecting business waived the fee."]]) {
    appointment.noShowFee = { outcome: "NO_SHOW", state, amountCents: 2500 }
    const html = renderToStaticMarkup(await feePayment({ searchParams: Promise.resolve({ appointment: appointment.id }) }))
    assert.match(html, /No-show fee · Recorded seller/)
    assert.match(html, /<dd>\$25\.00<\/dd>/)
    assert.ok(html.includes('<p role="status">' + status + '</p>'))
  }
})
