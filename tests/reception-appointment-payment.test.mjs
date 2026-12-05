import * as calendarPermissions from "../lib/calendar-location-permissions.js"
import * as fixedPracticeLocations from "../lib/fixed-practice-locations.ts"
import assert from "node:assert/strict"
import { createHash } from "node:crypto"
import { readFileSync } from "node:fs"
import test from "node:test"
import * as checkout from "../lib/practice-payments/stripe-appointment-checkout.js"
import * as prepaymentPolicy from "../lib/practice-payments/booking-prepayment.js"
import * as cardPolicy from "../lib/practice-payments/booking-card-reserve.js"
import { createAppointmentPilotModuleLoader, withAppointmentPilot } from "./helpers/appointment-pilot.mjs"
import { findElement } from "./helpers/compiled-module.mjs"

const loadCompiled = createAppointmentPilotModuleLoader(import.meta.url)

function load(relative, dependencies = {}) {
  return loadCompiled(readFileSync(new URL(relative, import.meta.url), "utf8"), relative, {
    "@/lib/calendar-sync-service": { pushCalendarEventToGoogleBestEffort: async () => {} },
    "./booking-prepayment": {},
    "./booking-prepayment-service": {},
    "./booking-card-reserve": cardPolicy,
    "@/lib/practice-payments/booking-card-reserve": cardPolicy,
    "@/app/calendar/actions/booking-card-reserve": {},
    "@/lib/practice-payments/booking-card-stripe": {},
    "@/lib/practice-payments/no-show-fee-recovery": {},
    "@/lib/practice-payments/no-show-fee-review": { NO_SHOW_FEE_PATH: "/calendar/no-show-fees" },
    "@/lib/practice-payments/booking-prepayment": prepaymentPolicy,
    "@/lib/practice-payments/booking-prepayment-service": {
      sweepExpiredBookingPrepayments: async () => {},
      listIndependentMerchantReviewReceipts: async () => ({ receipts: [], hasOlder: false }),
    },
    ...dependencies,
  })
}

test("bookings in one practice freeze two charging businesses independently of appointment ownership", async () => {
  const { snapshotAppointmentOwnership } = load("../lib/practice-appointment-ownership.ts")
  const practice = { name: "Shared Practice", publicLocationLabel: "Studio", stripeMerchant: { id: "reservation", accountId: null } }
  const members = {
    first: { role: "THERAPIST", practice },
    second: { role: "THERAPIST", practice, practitionerMerchant: { id: "solo_connection", practiceId: "solo", accountId: "acct_solo", practice: { name: "Solo Massage" } } },
  }
  const tx = { practiceMembership: {
    findUnique: async ({ where }) => members[where.practiceId_userId.userId],
  } }
  const first = await snapshotAppointmentOwnership(tx, "shared", "first")
  const second = await snapshotAppointmentOwnership(tx, "shared", "second")
  assert.equal(first.originalMerchantPracticeId, "shared")
  assert.equal(first.originalMerchantLabel, "Shared Practice")
  assert.equal(first.originalStripeMerchantId, null)
  assert.equal(second.originalMerchantPracticeId, "solo")
  assert.equal(second.originalMerchantLabel, "Solo Massage")
  assert.equal(second.originalStripeMerchantId, "solo_connection")
  assert.equal(second.bookingOwnership, "PRACTICE")
})

test("a newer Stripe connection cannot claim an unpaid appointment with no recorded processor", async () => {
  const merchant = { id: "host-stripe", practiceId: "host", accountId: "acct_host",
    livemode: false, collectionEnabled: true, createdAt: new Date("2026-11-04T12:00Z") }
  const fixture = {
    id: "booking", practiceId: "host", originalMerchantPracticeId: "host", originalMerchantLabel: "Original business",
    originalStripeMerchantId: null, originalSquareMerchantId: null, status: "CONFIRMED",
    createdAt: new Date("2026-11-02T12:00Z"),
    practice: { stripeMerchant: merchant }, departures: [],
    serviceItems: [{ servicePriceCents: 3400, serviceCurrency: "USD" }], stripePayment: null,
  }
  const db = { appointment: { findFirst: async () => fixture } }
  const { appointmentStripeQuote, loadPaymentAppointment } = load("../lib/practice-payments/appointment-stripe-service.ts", {
    "server-only": {}, "@/lib/calendar-location-permissions": calendarPermissions, "@/lib/prisma": { prisma: db }, "./stripe-appointment-checkout": checkout, "./stripe-appointment-provider": {},
  })
  const quote = async () => appointmentStripeQuote(await loadPaymentAppointment("buyer", "booking"))
  assert.equal(await quote(), null)
  fixture.stripePayment = { merchantAccountId: "acct_host", livemode: false, amountCents: 3400, currency: "usd", attempts: [] }
  assert.equal((await quote()).merchant.id, "host-stripe")
  fixture.stripePayment.merchantAccountId = "acct_other"
  assert.equal(await quote(), null)
  fixture.stripePayment = null
  fixture.createdAt = new Date("2026-11-06T12:00Z")
  assert.equal(await quote(), null, "a reservation timestamp cannot establish when Stripe connected")
  fixture.originalStripeMerchantId = "host-stripe"
  assert.equal((await quote()).merchantLabel, "Original business")
  fixture.bookingGroup = { creditRedemption: { id: "paid-by-package" } }
  const redeemed = await loadPaymentAppointment("buyer", "booking")
  assert.equal(appointmentStripeQuote(redeemed), null)
  assert.equal(appointmentStripeQuote(redeemed, true), null)
  delete fixture.bookingGroup
  merchant.collectionEnabled = false
  assert.equal(await quote(), null)
  merchant.collectionEnabled = true
  fixture.originalStripeMerchantId = null
  fixture.originalSquareMerchantId = "host-square"
  assert.equal(await quote(), null)
})

test("ordinary Stripe collection charges only the gift remainder through its original account", async () => {
  const merchant = { id: "studio-stripe", practiceId: "studio", accountId: "acct_original",
    livemode: false, collectionEnabled: true, sellerIdentityKey: "original-seller" }
  const merchantKey = createHash("sha256").update(JSON.stringify([
    merchant.practiceId, "STRIPE", merchant.id, merchant.accountId, "test", merchant.sellerIdentityKey,
  ])).digest("hex")
  const booking = {
    id: "appointment", practiceId: "studio", originalMerchantPracticeId: "studio", originalMerchantLabel: "Studio",
    originalStripeMerchantId: merchant.id, originalSquareMerchantId: null, status: "CONFIRMED",
    practice: { stripeMerchant: merchant }, departures: [],
    serviceItems: [{ servicePriceCents: 7200, serviceCurrency: "USD" }],
    bookingGroup: { creditRedemption: {
      commitmentId: "appointment", merchantPracticeId: "studio", merchantProvider: "STRIPE", merchantRef: merchant.id,
      merchantKey, giftState: "APPLIED", amountCents: 3400, serviceAmountCents: 7200, currency: "USD",
    } },
  }
  const db = { appointment: { findFirst: async () => booking } }
  const { appointmentStripeQuote, loadPaymentAppointment } = load("../lib/practice-payments/appointment-stripe-service.ts", {
    "server-only": {}, "@/lib/calendar-location-permissions": calendarPermissions, "@/lib/prisma": { prisma: db },
    "./stripe-appointment-checkout": checkout, "./stripe-appointment-provider": {},
  })

  const quote = async (reception = false) => appointmentStripeQuote(await loadPaymentAppointment("buyer", booking.id), reception)
  assert.equal((await quote())?.amountCents, 3800)
  assert.equal((await quote(true))?.amountCents, 3800)
  merchant.accountId = "acct_reconnected"
  assert.equal(await quote(), null)
  merchant.accountId = "acct_original"
  booking.bookingGroup.creditRedemption.amountCents = 7200
  assert.equal(await quote(), null)
})

test("one front desk can collect ordinary payments for its two granted merchants only", async () => {
  const seller = { sellerName: "Public Seller", statementDescriptor: "PUBLIC SELLER" }
  const merchant = (practiceId) => ({ practiceId, id: practiceId + "_connection", accountId: "acct_" + practiceId,
    livemode: false, collectionEnabled: true, sellerConfirmedById: practiceId + "_owner", sellerIdentityKey: "key" })
  const merchants = { shared: merchant("shared"), solo: merchant("solo") }
  const appointments = Object.fromEntries([["first", "shared", 7500], ["second", "solo", 12000], ["other", "solo", 12000]].map(
    ([id, merchantPracticeId, amount]) => [id, {
      id, practiceClient: { userId: "signed_in_buyer" }, practiceId: id === "other" ? "alien" : "shared", therapistId: merchantPracticeId + "_owner", status: "CONFIRMED",
      originalMerchantPracticeId: merchantPracticeId, originalMerchantLabel: merchantPracticeId === "solo" ? "Solo Massage" : "Shared Practice",
      originalStripeMerchantId: merchants[merchantPracticeId].id, departures: [], practice: { stripeMerchant: merchants.shared },
      serviceItems: [{ servicePriceCents: amount, serviceCurrency: "USD" }],
    }],
  ))
  const payments = new Map()
  const attempts = new Map()
  const sessions = new Map()
  const dispatched = []
  const ids = ["a", "b", "c", "d"].map((letter) => letter.repeat(8) + "-98de-4eb9-9d19-b988f048c686")
  let nextAttempt = 0
  const hostedUrl = "https://checkout.stripe.com/c/pay/fixture"
  let grants = ["shared_connection", "solo_connection"]
  let interruptAtDispatch
  let revokeBeforeRead = false
  let timeoutOnce = false
  const sessionByKey = new Map()
  function receptionMatches(row, scopes) {
    return scopes.some((scope) => {
      const member = scope.practice.memberships.some
      const grant = member.receptionGrants?.some.merchantId
      return (member.userId === "shared_owner" && member.role === "OWNER" && row.originalMerchantPracticeId === "shared")
        || member.userId === "desk" && grant && grants.includes(grant)
        && row.originalMerchantPracticeId === scope.originalMerchantPracticeId
        && (scope.OR ? scope.OR.some((term) => term.originalStripeMerchantId === row.originalStripeMerchantId)
          : row.originalStripeMerchantId === scope.originalStripeMerchantId)
    })
  }
  let phases = 0
  const db = {
    $queryRaw: async () => [],
    $transaction: async (run) => {
      const phase = ++phases
      const result = await run(db)
      if (interruptAtDispatch && phase === 2) interruptAtDispatch()
      return result
    },
    practice: { findFirst: async () => ({ id: "shared" }) },
    practiceStripeMerchant: { findUnique: async ({ where }) => merchants[where.practiceId] },
    practiceMembership: {
      findFirst: async ({ where }) => where.role === "OWNER" ? { id: "seller_owner" } : null,
      findUnique: async ({ where }) => where.practiceId_userId.practiceId === "shared" && (where.practiceId_userId.userId === "desk" || where.practiceId_userId.userId === "shared_owner")
        ? { id: "desk_membership", role: where.practiceId_userId.userId === "shared_owner" ? "OWNER" : "STAFF", receptionGrants: grants.map((merchantId) => ({
          merchantId, merchant: { practiceId: merchantId.replace("_connection", "") },
        })) } : null,
    },
    appointment: {
      findFirst: async ({ where }) => {
        const row = appointments[where.id]
        if (!row || (where.practiceId ? row.practiceId !== where.practiceId : where.practiceClient.userId !== "signed_in_buyer")) return null
        if (where.OR && !receptionMatches(row, where.OR)) return null
        const payment = payments.get(where.id)
        if (where.stripePayment && payment?.livemode !== where.stripePayment.livemode) return null
        return { ...row, stripePayment: payment && { ...payment, attempts: [attempts.get(where.id)] } }
      },
      findMany: async ({ where }) => {
        if (revokeBeforeRead) grants = ["shared_connection"]
        return Object.values(appointments).filter((row) => row.practiceId === where.practiceId
          && (!where.stripePayment || payments.get(row.id)?.livemode === where.stripePayment.livemode)
          && receptionMatches(row, where.AND[0].OR))
      },
    },
    appointmentStripePayment: {
      create: async ({ data }) => payments.set(data.appointmentId, data),
      update: async ({ where, data }) => Object.assign(payments.get(where.appointmentId), data),
    },
    appointmentStripeCheckoutAttempt: {
      create: async ({ data }) => {
        const attempt = { id: ids[nextAttempt++], state: "RESERVED", dispatchStartedAt: null, sessionId: null, ...data }
        attempts.set(data.appointmentId, attempt)
        return attempt
      },
      findUniqueOrThrow: async ({ where }) => {
        const attempt = [...attempts.values()].find((value) => value.id === where.id)
        return { ...attempt, payment: payments.get(attempt.appointmentId) }
      },
      findUnique: async ({ where, select }) => {
        const attempt = [...attempts.values()].find((value) => value.id === where.id)
        if (select && attempt) return { payment: { appointment: appointments[attempt.appointmentId] } }
        return attempt && { ...attempt, payment: payments.get(attempt.appointmentId) }
      },
      findFirst: async ({ where }) => {
        const attempt = [...attempts.values()].find((value) => value.id === where.id && value.sessionId && value.dispatchStartedAt)
        if (!attempt || (typeof where.sessionId === "string" && attempt.sessionId !== where.sessionId)
          || payments.get(attempt.appointmentId).livemode !== where.payment.livemode) return null
        const row = appointments[attempt.appointmentId]
        if (revokeBeforeRead) grants = ["shared_connection"]
        const access = where.payment.appointment
        if (row.practiceId !== access.practiceId || !receptionMatches(row, access.OR)) return null
        return { ...attempt, payment: payments.get(attempt.appointmentId) }
      },
      update: async ({ where, data }) => Object.assign([...attempts.values()].find((value) => value.id === where.id), data),
    },
  }
  db.bookingCreditRedemption = { fields: { amountCents: "fixture-amount" } }
  const { startAppointmentCheckout, listReceptionAppointments, locateReceptionCheckoutReturn, reconcileReceptionCheckoutReturn } = load("../lib/practice-payments/appointment-stripe-service.ts", {
    "server-only": {}, "@/lib/calendar-location-permissions": calendarPermissions, "@/lib/prisma": { prisma: db }, "./stripe-appointment-checkout": checkout,
    "./stripe-appointment-provider": {
      APPOINTMENT_PAYMENT_PATH: "/calendar/appointment-payments", stripeSellerIdentityKey: () => "key", stripeHostedUrl: (url) => url,
      verifyStripeMerchant: async (_stripe, connection) => connection.collectionEnabled ? { state: "READY", seller } : { state: "DISABLED" },
    },
  })
  const stripe = { checkout: { sessions: {
    create: async (params, options) => {
      const amount = params.line_items[0].price_data.unit_amount
      const previous = sessionByKey.get(options.idempotencyKey)
      if (previous) {
        assert.deepEqual(params, previous.params)
        return previous.session
      }
      assert.equal(params.cancel_url, "https://atmoshaper.example/calendar/appointment-payments?checkout=" + params.client_reference_id)
      dispatched.push([options.stripeAccount, amount])
      const session = { id: "cs_test_" + dispatched.length, mode: "payment", livemode: false, status: "open", payment_status: "unpaid",
        metadata: params.metadata, client_reference_id: params.client_reference_id, amount_total: amount, currency: "usd", payment_intent: null,
        url: hostedUrl }
      sessions.set(session.id, session)
      sessionByKey.set(options.idempotencyKey, { session, params })
      if (timeoutOnce) {
        timeoutOnce = false
        throw new Error("provider response timed out")
      }
      return session
    },
    retrieve: async (sessionId) => sessions.get(sessionId),
  } } }
  const collect = (id, merchantId, amountCents, practiceId = "shared", userId = "desk") => startAppointmentCheckout(
    userId, id, { ...seller, merchantRef: merchantId + "_connection", sellerIdentityKey: "key", amountCents },
    { stripe, livemode: false, origin: "https://atmoshaper.example" }, { practiceId },
  )
  await withAppointmentPilot({ practiceId: "shared", ownerId: "shared_owner", buyerId: "signed_in_buyer" }, async () => {
    await assert.rejects(collect("first", "shared", 7500), /unavailable/)
    await assert.rejects(collect("second", "solo", 12000), /unavailable/)
    appointments.first.practiceClient.userId = "another_buyer"
    await assert.rejects(collect("first", "shared", 7500, "shared", "shared_owner"), /unavailable/)
    appointments.first.practiceClient.userId = "signed_in_buyer"
    assert.deepEqual(dispatched, [])
    assert.equal(payments.size, 0)
  })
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
  interruptAtDispatch = () => { merchants.solo.collectionEnabled = false }
  await assert.rejects(collect("second", "solo", 12000), /unavailable/)
  assert.deepEqual(dispatched, [])
  assert.equal(attempts.get("second").state, "VOIDED")
  assert.equal(attempts.get("second").dispatchStartedAt, null)
  merchants.solo.collectionEnabled = true
  phases = 0
  interruptAtDispatch = () => { grants = ["shared_connection"] }
  await assert.rejects(collect("second", "solo", 12000), /unavailable/)
  assert.equal(attempts.get("second").state, "VOIDED")
  assert.deepEqual(dispatched, [])
  grants.push("solo_connection")
  interruptAtDispatch = undefined
  timeoutOnce = true
  await assert.rejects(collect("second", "solo", 12000), /provider response timed out/)
  const timedOut = attempts.get("second")
  assert.ok(timedOut.dispatchStartedAt)
  assert.equal(timedOut.state, "RESERVED")
  assert.equal(await collect("second", "solo", 12000), hostedUrl)
  assert.equal(attempts.get("second").id, timedOut.id)
  assert.equal(attempts.get("second").sequence, 3)
  assert.equal(await startAppointmentCheckout("signed_in_buyer", "second", {
    ...seller, merchantRef: "solo_connection", sellerIdentityKey: "key", amountCents: 12000,
  }, { stripe, livemode: false, origin: "https://atmoshaper.example" }), hostedUrl)
  assert.equal(await collect("first", "shared", 7500), hostedUrl)
  assert.deepEqual(dispatched, [["acct_solo", 12000], ["acct_shared", 7500]])
  assert.equal(payments.get("second").paidAt, undefined)
  assert.equal(await locateReceptionCheckoutReturn("unrelated", false, timedOut.id), null)
  assert.deepEqual(await locateReceptionCheckoutReturn("desk", false, timedOut.id), { practiceId: "shared", appointmentId: "second" })
  assert.equal(payments.get("second").paidAt, undefined)
  assert.deepEqual((await listReceptionAppointments("desk", "shared", 1, false)).appointments.map((row) => row.id), ["first", "second"])
  assert.deepEqual((await listReceptionAppointments("desk", "shared", 1, true)).appointments, [])
  revokeBeforeRead = true
  assert.deepEqual((await listReceptionAppointments("desk", "shared")).appointments.map((row) => row.id), ["first"])
  grants.push("solo_connection")
  assert.equal(await locateReceptionCheckoutReturn("desk", false, timedOut.id), null)
  grants.push("solo_connection")
  revokeBeforeRead = false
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

test("receipt-only reception can render a saved receipt and offers no creation or settings writes", async () => {
  const { calendarPracticeHref } = load("../lib/calendar-practice-navigation.ts")
  const appointment = {
    id: "first", startsAt: new Date("2026-11-30T12:00:00Z"), practiceClient: { displayName: "Client" },
    originalMerchantLabel: "Shared Practice", serviceName: "Massage",
    stripePayment: { amountCents: 7500, paidAt: new Date(), sellerName: "Public Seller", attempts: [] },
  }
  const readModes = []
  const { default: receptionPage } = load("../app/calendar/reception-payments/page.tsx", {
    "@/lib/practice-payments/square-appointment-provider": { squareConfig: () => null, SQUARE_PAYMENT_PATH: "/calendar/square-appointment-payment", SQUARE_RECEPTION_PATH: "/calendar/square-reception-payments" },
    "@/lib/practice-payments/square-appointment-service": {},
    "next/link": () => null, "next/navigation": { notFound: () => assert.fail("receipt route should stay available") },
    "@/app/calendar/actions/reception-payments": {}, "@/components/ui/app-surface": {}, "@/components/ui/button": {},
    "../appointment-refund-panel": { AppointmentRefundPanel: () => null },
    "@/lib/calendar-practice-navigation": { calendarPracticeHref },
    "@/lib/rsc-session": { getCurrentRscSession: async () => ({ user: { id: "owner" } }) },
    "@/lib/practice-payments/booking-prepayment-service": {
      listIndependentMerchantReviewReceipts: async (...scope) => {
        assert.deepEqual(scope, ["owner", "shared", false, 1])
        return { receipts: [{ paymentIntentId: "pi_late", amountCents: 10000, paidAt: new Date("2026-11-30T12:00:00Z") }], hasOlder: false }
      },
    },
    "@/lib/prisma": { prisma: { practiceMembership: { findUnique: async () => ({
      role: "OWNER", practice: { name: "Shared Practice", timezone: "America/New_York" },
    }) } } },
    "@/lib/practice-payments/appointment-stripe-service": {
      paymentRequiredHold: (row) => row.bookingGroup?.prepayment,
      listReceptionAppointments: async (_userId, _practiceId, _page, mode) => {
        readModes.push(mode)
        return { appointments: [appointment], hasOlder: false }
      },
      loadPaymentAppointment: async (_userId, _appointmentId, _db, scope) => {
        readModes.push(scope.receiptMode)
        return appointment
      },
    },
    "@/lib/practice-payments/stripe-appointment-provider": {
      PRACTICE_RECEPTION_PAYMENT_PATH: "/calendar/reception-payments",
      appointmentStripeCreationConfig: () => null, appointmentStripeConfig: () => ({ livemode: false }),
    },
  })
  const list = await receptionPage({ searchParams: Promise.resolve({ practice: "shared" }) })
  const detail = await receptionPage({ searchParams: Promise.resolve({ practice: "shared", appointment: "first" }) })
  assert.ok(findElement(list, (node) => node.props.href === "/calendar/reception-payments?appointment=first&practice=shared"))
  assert.ok(findElement(list, (node) => node.type === "code" && node.props.children === "pi_late"))
  assert.ok(findElement(detail, (node) => node.props.role === "status" && node.props.children[0] === "Stripe confirmed payment"))
  assert.equal(findElement(list, (node) => node.type === "form"), null)
  assert.equal(findElement(detail, (node) => node.type === "form"), null)
  assert.deepEqual(readModes, [false, false])
})

test("a canceled Checkout preserves the scope through sign-in without a Stripe Session ID", async () => {
  const { calendarPracticeHref } = load("../lib/calendar-practice-navigation.ts")
  const reference = "aaaaaaaa-98de-4eb9-9d19-b988f048c686"
  let userId
  let target
  const redirect = (location) => { throw Object.assign(new Error("redirect"), { location }) }
  const { default: appointmentPaymentsPage } = load("../app/calendar/appointment-payments/page.tsx", {
    "@/app/book/fixed-location-details": {},
    "@/lib/fixed-practice-locations": fixedPracticeLocations,
    "@/lib/practice-payments/square-appointment-provider": { squareConfig: () => null, SQUARE_PAYMENT_PATH: "/calendar/square-appointment-payment", SQUARE_RECEPTION_PATH: "/calendar/square-reception-payments" },
    "@/lib/practice-payments/square-appointment-service": {},
    "next/link": () => null, "next/navigation": { redirect },
    "@/app/calendar/actions/stripe-appointment": {}, "@/components/ui/app-surface": {}, "@/components/ui/button": {},
    "@/lib/calendar-practice-navigation": { calendarPracticeHref },
    "@/lib/prisma": { prisma: { appointment: { findMany: async () => [] } } },
    "@/lib/rsc-session": { getCurrentRscSession: async () => userId && ({ user: { id: userId } }) },
    "@/lib/practice-payments/appointment-stripe-service": {
      locateClientCheckoutReturn: async () => null,
      locateReceptionCheckoutReturn: async (actor, livemode, attemptId) => {
        assert.equal(livemode, false)
        assert.equal(attemptId, reference)
        return actor === "desk" ? target : null
      },
    },
    "@/lib/practice-payments/stripe-appointment-checkout": checkout,
    "@/lib/practice-payments/stripe-appointment-provider": {
      APPOINTMENT_PAYMENT_PATH: "/calendar/appointment-payments", PRACTICE_RECEPTION_PAYMENT_PATH: "/calendar/reception-payments",
      appointmentStripeCreationConfig: () => null, appointmentStripeConfig: () => ({ livemode: false }),
    },
  })
  const open = (params) => appointmentPaymentsPage({ searchParams: Promise.resolve(params) })
  const callback = "/calendar/appointment-payments?checkout=" + reference
  await assert.rejects(open({ checkout: reference }), { location: "/login?callbackUrl=" + encodeURIComponent(callback) })
  await assert.rejects(open({ attempt: reference, session_id: "cs_test_fixture" }), { location: "/login?callbackUrl=" + encodeURIComponent(callback) })
  target = { practiceId: "shared", appointmentId: "first" }
  userId = "desk"
  await assert.rejects(open({ checkout: reference }), { location: "/calendar/reception-payments?appointment=first&practice=shared" })
  userId = "unrelated"
  const fallback = await open({ checkout: reference })
  assert.equal(fallback.props.title, "Appointment payments")
  assert.equal(findElement(fallback, (node) => typeof node.props.href === "string" && node.props.href.includes("shared")), null)
})

test("buyers can find a payable non-anchor card-reserved service and see its current outcome", async () => {
  const policyVersion = cardPolicy.CARD_RESERVE_POLICY
  const prepayment = { policyVersion, state: "CONFIRMED", anchorAppointmentId: "anchor" }
  const practice = { name: "Practice", timezone: "America/New_York" }
  const appointment = { id: "addon", practiceId: "practice", originalMerchantPracticeId: "practice", practice,
    startsAt: new Date("2026-12-01T15:00:00Z"), bookingGroup: { prepayment } }
  const { canStartClientStripeCheckout } = load("../lib/practice-payments/appointment-stripe-service.ts", {
    "server-only": {}, "@/lib/calendar-location-permissions": calendarPermissions, "@/lib/prisma": {},
    "./stripe-appointment-checkout": checkout, "./stripe-appointment-provider": {},
  })
  const { default: appointmentPaymentsPage } = load("../app/calendar/appointment-payments/page.tsx", {
    "@/app/book/fixed-location-details": {},
    "@/lib/fixed-practice-locations": fixedPracticeLocations,
    "@/lib/practice-payments/square-appointment-provider": { squareConfig: () => null, SQUARE_PAYMENT_PATH: "/calendar/square-appointment-payment", SQUARE_RECEPTION_PATH: "/calendar/square-reception-payments" },
    "@/lib/practice-payments/square-appointment-service": {},
    "next/link": () => null, "next/navigation": {}, "@/app/calendar/actions/stripe-appointment": {},
    "@/components/ui/app-surface": {}, "@/components/ui/button": {}, "@/lib/calendar-practice-navigation": {},
    "@/lib/rsc-session": { getCurrentRscSession: async () => ({ user: { id: "buyer" } }) },
    "@/lib/prisma": { prisma: { appointment: { findMany: async ({ where }) => {
      assert.equal(where.practiceClient.userId, "buyer")
      if (where.practiceId?.not === "private-workspace") return []
      const eligible = where.OR.find((option) => option.status === "CONFIRMED")?.AND[0].OR
      return eligible?.some((option) => option.bookingGroup?.prepayment?.policyVersion === policyVersion
        && option.bookingGroup.prepayment.state === "CONFIRMED"
        && option.bookingGroup.prepayment.cardConsent?.verifiedAt.not === null) ? [appointment] : []
    } } } },
    "@/lib/practice-payments/appointment-stripe-service": {
      appointmentStripeQuote: (row) => row.status === "CONFIRMED" ? { amountCents: 2400, merchant: { id: "merchant" } } : null,
      canStartClientStripeCheckout,
      confirmedAppointmentStripeSeller: async () => ({ sellerName: "Practice" }),
      loadPaymentAppointment: async () => appointment,
    },
    "@/lib/practice-payments/booking-card-stripe": { loadClientCardHold: async () => null },
    "@/lib/practice-payments/stripe-appointment-checkout": checkout,
    "@/lib/practice-payments/stripe-appointment-provider": {
      APPOINTMENT_PAYMENT_PATH: "/calendar/appointment-payments",
      appointmentStripeCreationConfig: () => ({ livemode: false }), appointmentStripeConfig: () => ({ livemode: false }),
    },
  })
  const open = (params) => appointmentPaymentsPage({ searchParams: Promise.resolve(params) })
  const list = await open({})
  assert.ok(findElement(list, (node) => node.props.href === "/calendar/appointment-payments?appointment=addon"))
  await withAppointmentPilot({ practiceId: "private-workspace", ownerId: "pilot-owner", buyerId: "pilot-buyer" }, async () => {
    const privateList = await open({})
    assert.equal(findElement(privateList, (node) => node.props.href === "/calendar/appointment-payments?appointment=addon"), null)
  })
  for (const [status, message] of [
    ["CONFIRMED", "Stripe verified your card setup. Your appointment is confirmed."],
    ["NO_SHOW", "The practice marked this appointment as a no-show."],
    ["CANCELLED", "This appointment was canceled."],
  ]) {
    appointment.status = status
    const detail = await open({ appointment: "addon" })
    assert.ok(findElement(detail, (node) => node.props.role === "status" && node.props.children === message))
    if (status !== "CONFIRMED") {
      assert.equal(findElement(detail, (node) => node.props.role === "status"
        && typeof node.props.children === "string" && /is confirmed/.test(node.props.children)), null)
    }
  }
})

test("booking payment and card setup deadlines follow the appointment venue with a legacy practice fallback", async () => {
  const startsAt = new Date("2100-02-01T15:00:00Z")
  const expiresAt = new Date("2100-02-01T14:30:00Z")
  const prepayment = { state: "AWAITING_PAYMENT", anchorAppointmentId: "booking", expiresAt, cardConsent: {} }
  const appointment = {
    id: "booking", status: "REQUESTED", startsAt, practice: { timezone: "America/New_York" },
    bookingGroup: { prepayment },
  }
  const AppSurface = ({ children, description }) => [description, children]
  const { default: appointmentPaymentsPage } = load("../app/calendar/appointment-payments/page.tsx", {
    "@/app/book/fixed-location-details": {},
    "@/lib/fixed-practice-locations": fixedPracticeLocations,
    "@/lib/practice-payments/square-appointment-provider": { squareConfig: () => null, SQUARE_PAYMENT_PATH: "/square" },
    "@/lib/practice-payments/square-appointment-service": {},
    "next/link": () => null, "next/navigation": {},
    "@/lib/prisma": { prisma: {} },
    "@/app/calendar/actions/stripe-appointment": {},
    "@/components/ui/app-surface": { AppSurface }, "@/components/ui/button": {},
    "@/lib/calendar-practice-navigation": {},
    "@/lib/rsc-session": { getCurrentRscSession: async () => ({ user: { id: "buyer" } }) },
    "@/lib/practice-payments/appointment-stripe-service": {
      loadPaymentAppointment: async (userId, id) => {
        assert.equal(userId, "buyer")
        assert.equal(id, appointment.id)
        return appointment
      },
    },
    "@/lib/practice-payments/booking-card-stripe": { loadClientCardHold: async () => prepayment },
    "@/lib/practice-payments/stripe-appointment-checkout": checkout,
    "@/lib/practice-payments/stripe-appointment-provider": {
      APPOINTMENT_PAYMENT_PATH: "/calendar/appointment-payments",
      appointmentStripeCreationConfig: () => null, appointmentStripeConfig: () => ({ livemode: false }),
    },
  })
  const { renderToStaticMarkup } = await import("react-dom/server")
  for (const policyVersion of [prepaymentPolicy.FULL_PREPAYMENT_POLICY, cardPolicy.CARD_RESERVE_POLICY]) {
    prepayment.policyVersion = policyVersion
    for (const zone of ["America/Chicago", null]) {
      appointment.bookingTimezone = zone
      const page = renderToStaticMarkup(await appointmentPaymentsPage({ searchParams: Promise.resolve({ appointment: appointment.id }) }))
      const displayed = (instant, timeStyle = "short") => instant.toLocaleString("en-US", {
        dateStyle: "medium", timeStyle, timeZone: zone ?? appointment.practice.timezone,
      })
      assert.ok(page.includes(displayed(startsAt)))
      assert.ok(page.includes(displayed(prepaymentPolicy.bookingPrepaymentCheckoutStartBy(expiresAt), "medium")))
      assert.ok(page.includes(displayed(expiresAt)))
    }
  }
})
