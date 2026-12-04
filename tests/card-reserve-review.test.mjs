import * as calendarPermissions from "../lib/calendar-location-permissions.js"
import * as classGroupCheckout from "../lib/practice-payments/class-group-checkout.js"
import * as fixedPracticeLocations from "../lib/fixed-practice-locations.ts"
import { boundedWebhookBody } from "../lib/practice-payments/bounded-webhook-body.js"
import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import test from "node:test"
import Stripe from "stripe"
import * as cardPolicy from "../lib/practice-payments/booking-card-reserve.js"
import * as prepaymentPolicy from "../lib/practice-payments/booking-prepayment.js"
import * as checkout from "../lib/practice-payments/stripe-appointment-checkout.js"
import * as domain from "../lib/practice-payments/domain.js"
import * as providerContracts from "../lib/practice-payments/provider-contracts.js"
import { createAppointmentPilotModuleLoader } from "./helpers/appointment-pilot.mjs"
import { createElement, findElement } from "./helpers/compiled-module.mjs"

const loadCompiled = createAppointmentPilotModuleLoader(import.meta.url)
function load(relative, dependencies) {
  return loadCompiled(readFileSync(new URL(relative, import.meta.url), "utf8"), relative, {
    "server-only": {},
    "@/lib/calendar-sync-service": { pushCalendarEventToGoogleBestEffort: async () => {} },
    "./booking-card-reserve": cardPolicy,
    "./booking-prepayment": prepaymentPolicy,
    "./stripe-appointment-checkout": checkout,
    "./domain": domain,
    ...dependencies,
  })
}

const at = (time) => new Date(time)
const startsAt = at("2026-12-01T15:00:00Z")
const mode = false
const operationId = "b1996376-c9f6-4976-aa02-65fd172f9718"
const merchantAccountId = "acct_fixture"
const seller = { sellerName: "Public Seller", statementDescriptor: "PUBLIC SELLER" }
const merchant = { id: "merchant1", practiceId: "practice1", accountId: merchantAccountId,
  livemode: mode, collectionEnabled: true, sellerIdentityKey: "seller-key",
  practice: { independentOwnerId: null, memberships: [{ id: "member1" }] } }
const feeOperation = () => ({ operationId, appointmentId: "appointment1", state: "RECOVERY_REQUIRED",
  paymentIntentId: "pi_original", amountCents: 2500, outcome: "NO_SHOW", dispatchStartedAt: startsAt,
  recoverySequence: 1, recoveryStartedAt: null, recoverySessionId: null })

function fixture() {
  const consent = { ...seller, bookingGroupId: "group1", feeCents: 2500, cancelHours: 24, graceMinutes: 10,
    authorizedAt: at("2026-11-28T12:00:00Z"), verifiedAt: at("2026-11-28T12:00:00Z"),
    dispatchStartedAt: at("2026-11-28T12:00:00Z"), customerId: "cus_fixture", setupIntentId: "seti_fixture", paymentMethodId: "pm_fixture" }
  const hold = { bookingGroupId: "group1", anchorAppointmentId: "appointment1", policyVersion: cardPolicy.CARD_RESERVE_POLICY,
    state: "CONFIRMED", merchantRef: "merchant1", merchantAccountId, livemode: mode, expiresAt: at("2026-11-28T15:00:00Z"),
    sellerIdentityKey: "seller-key", cardConsent: consent }
  const row = { id: "appointment1", practiceId: "practice1", therapistId: "owner1",
    bookingGroupId: "group1", bookingGroup: { createdById: "buyer1", prepayment: hold },
    practice: { timezone: "America/New_York" }, practiceClient: { userId: "buyer1" }, practiceClientId: "client1",
    originalMerchantPracticeId: "practice1", servicePriceCents: 8000, serviceCurrency: "USD",
    eventId: "event1", createdAt: at("2026-11-28T11:00:00Z"), departures: [], stripePayment: null,
    status: "CONFIRMED", startsAt, cardReserveOriginalStart: startsAt, noShowFee: null }
  const events = []
  const waitlistEvents = []
  const afterResponse = []
  let insideTransaction = false
  let releasedResources = false
  const db = {
    appointment: {
      findFirst: async () => row,
      update: async ({ data }) => { Object.assign(row, data) },
    },
    calendarEvent: { update: async ({ data }) => { events.push(data.status) } },
    calendarResourceBooking: { deleteMany: async () => { releasedResources = true } },
    practiceMembership: { findUnique: async () => ({ id: "member1", role: "OWNER" }) },
    practiceStripeMerchant: { findFirst: async () => merchant, findUnique: async () => merchant },
    practiceStripeNoShowGrant: { findUnique: async () => null },
    appointmentNoShowFee: {
      findUnique: async () => row.noShowFee && { ...row.noShowFee },
      create: async ({ data }) => {
        assert.equal(row.noShowFee, null, "One fee operation per appointment")
        row.noShowFee = { ...data, operationId }
        return { ...row.noShowFee }
      },
      update: async ({ data }) => {
        if (data.recoverySequence) data.recoverySequence = row.noShowFee.recoverySequence + data.recoverySequence.increment
        row.noShowFee = { ...row.noShowFee, ...data }
      },
      upsert: async ({ create, update }) => {
        events.push(update.state)
        row.noShowFee = row.noShowFee ? { ...row.noShowFee, ...update } : { ...create, operationId }
      },
    },
    $queryRaw: async () => [],
    $transaction: async (run) => {
      insideTransaction = true
      try { return await run(db) } finally { insideTransaction = false }
    },
  }
  const dependencies = {
    "next/server": { after: (callback) => { assert.equal(insideTransaction, false); afterResponse.push(callback) } },
    "@/lib/booking-waitlist-openings": {
      captureWaitlistCancellationRelease: async (tx, ids) => {
        assert.equal(tx, db)
        assert.equal(insideTransaction, true)
        assert.equal(row.status, "CONFIRMED")
        assert.equal(events.includes("CANCELLED"), false)
        assert.equal(releasedResources, false)
        assert.deepEqual(ids, [row.eventId])
        waitlistEvents.push("captured")
        return [{ id: row.eventId }]
      },
      queueWaitlistCancellationRelease: async (tx, released) => {
        assert.equal(tx, db)
        assert.equal(insideTransaction, true)
        assert.equal(row.status, "CANCELLED")
        assert.equal(events.includes("CANCELLED"), true)
        assert.equal(releasedResources, true)
        assert.deepEqual(released, [{ id: row.eventId }])
        waitlistEvents.push("queued")
        return row.eventId
      },
    },
    "@/lib/booking-waitlist-mail": { dispatchWaitlistCancellationReleases: async (ids) => {
      assert.equal(insideTransaction, false)
      assert.deepEqual(ids, [row.eventId])
      waitlistEvents.push("dispatched")
    } },
    "@/lib/calendar-location-permissions": calendarPermissions, "@/lib/prisma": { prisma: db },
    "./booking-prepayment-service": { lockBookingPrepayment: async () => hold },
    "@/app/calendar/actions/audit": { writeCalendarAuditAndNotifications: async (_tx, event) => { events.push(event.action) } },
    "./appointment-stripe-service": { isCurrentStripeSellerConfirmation: async () => true },
    "./stripe-appointment-provider": { verifyStripeMerchant: async () => ({ state: "READY", seller }),
      stripeSellerIdentityKey: () => "seller-key", APPOINTMENT_PAYMENT_PATH: "/payments",
      stripeHostedUrl: (url) => url },
  }
  const review = load("../lib/practice-payments/no-show-fee-review.ts", dependencies)
  const stripeFee = load("../lib/practice-payments/no-show-fee-stripe.ts", {
    ...dependencies, stripe: Stripe, "./no-show-fee-review": review, "./provider-contracts": providerContracts,
  })
  const recovery = load("../lib/practice-payments/no-show-fee-recovery.ts", {
    ...dependencies, "./no-show-fee-review": review, "./no-show-fee-stripe": stripeFee,
  })
  return { events, db, row, consent, hold, dependencies, review, stripeFee, recovery, waitlistEvents, afterResponse, insideTransaction: () => insideTransaction }
}

test("a paused Stripe fee page can check its started checkout without opening a new checkout", async () => {
  const { row, review, recovery } = fixture()
  row.status = "NO_SHOW"
  row.noShowFee = { ...feeOperation(), state: "RECOVERY_READY", recoveryStartedAt: startsAt, recoverySessionId: "cs_test_fixture" }
  const { default: FeePayment } = load("../app/calendar/no-show-fees/payment/page.tsx", {
    "react/jsx-runtime": { jsx: createElement, jsxs: createElement },
    "next/link": "a",
    "@/components/ui/app-surface": { AppSurface: "main" },
    "@/components/ui/button": { Button: "button" },
    "@/lib/rsc-session": { getCurrentRscSession: async () => ({ user: { id: "buyer1" } }) },
    "@/lib/practice-payments/domain": domain,
    "@/lib/practice-payments/stripe-appointment-provider": {
      APPOINTMENT_PAYMENT_PATH: "/calendar/appointment-payments",
      appointmentStripeConfig: () => ({ stripe: {}, livemode: false }),
      appointmentStripeCreationConfig: () => null,
    },
    "@/lib/practice-payments/no-show-fee-review": review,
    "@/lib/practice-payments/no-show-fee-recovery": recovery,
    "@/lib/practice-payments/square-appointment-provider": { squareConfig: () => null },
    "@/app/calendar/actions/no-show-fees": {},
  })
  const render = () => FeePayment({ searchParams: Promise.resolve({ appointment: row.id }) })
  const page = await render()
  assert.equal(findElement(page, (node) => node.type === "form"), null)
  assert.equal(findElement(page, (node) => node.type === "a" && node.props.children === "Check payment status")?.props.href,
    "/calendar/no-show-fees/payment?appointment=appointment1&session_id=cs_test_fixture")
  row.noShowFee.recoverySessionId = null
  assert.equal(findElement(await render(), (node) => node.type === "a" && node.props.children === "Check payment status"), null)
})

test("recording an outcome preserves an unresolved ordinary Checkout and honors the accepted grace", async () => {
  const { row, events, review } = fixture()
  const record = (outcome, clock) => review.recordCardReserveOutcome("owner1", "practice1", row.id, outcome, "", () => at(clock))
  assert.equal(await record("NO_SHOW", "2026-12-01T15:09:59Z"), "grace-pending")
  for (const state of ["RESERVED", "PENDING"]) {
    row.stripePayment = { attempts: [{ state, dispatchStartedAt: startsAt }] }
    assert.equal(await record("NO_SHOW", "2026-12-01T15:10:00Z"), "checkout-pending")
    assert.equal(await record("CANCELLED", "2026-12-01T15:10:00Z"), "checkout-pending")
    assert.equal(row.status, "CONFIRMED")
  }
  assert.deepEqual(events, [])
  row.stripePayment.attempts[0].state = "EXPIRED"
  assert.equal(await record("NO_SHOW", "2026-12-01T15:10:00Z"), "outcome-saved")
  assert.equal(row.status, "NO_SHOW")
})

test("a card-reserve review cancellation queues the waitlist release before dispatching it after commit", async () => {
  const { row, review, waitlistEvents, afterResponse, consent } = fixture()
  const verifiedAt = consent.verifiedAt
  assert.equal(await review.recordCardReserveOutcome("owner1", "practice1", row.id, "CANCELLED", "", () => at("2026-12-01T14:00:00Z")), "outcome-saved")
  assert.deepEqual(waitlistEvents, ["captured", "queued"])
  assert.equal(row.noShowFee, null)
  assert.equal(consent.verifiedAt, verifiedAt)
  for (const run of afterResponse) await run()
  assert.deepEqual(waitlistEvents, ["captured", "queued", "dispatched"])
})

test("staff entry preserves the client's actual cancellation, and unknown occurrence confers no fee", async () => {
  for (const [reported, existing, expected] of [
    ["2026-11-30T10:00", null, "2026-11-30T15:00:00.000Z"],
    ["2026-12-01T08:00", at("2026-11-30T14:30:00Z"), "2026-11-30T14:30:00.000Z"],
    ["", null, null],
  ]) {
    const { row, review } = fixture()
    row.cardReserveCancelledAt = existing
    const now = () => at("2026-12-01T14:00:00Z")
    assert.equal(await review.recordCardReserveOutcome("owner1", "practice1", row.id, "CANCELLED", reported, now), "outcome-saved")
    assert.equal(row.cardReserveCancelledAt?.toISOString() ?? null, expected)
    const result = review.reviewedAppointmentFee(row, now())
    if (expected) {
      assert.equal(result.eligible, false)
      assert.match(result.reason, /allowed notice/)
    } else {
      assert.equal(result, null)
    }
  }
  const { row, review } = fixture()
  assert.equal(await review.recordCardReserveOutcome("owner1", "practice1", row.id, "CANCELLED", "2026-12-01T10:00",
    () => at("2026-12-01T14:00:00Z")), "invalid-cancellation-time")
  assert.equal(row.status, "CONFIRMED")
})

test("recorded seconds preserve creation, acceptance and the cancellation deadline within a minute", async () => {
  for (const [reported, expected, created, accepted, eligible] of [
    ["10:00:00", "15:00:00", "14:59:54", "14:59:58", false],
    ["10:00:10", "15:00:10", "15:00:02", "15:00:04", true],
  ]) {
    const { row, consent, review } = fixture()
    row.createdAt = at("2026-11-30T" + created + "Z")
    consent.authorizedAt = at("2026-11-30T" + accepted + "Z")
    const now = () => at("2026-12-01T14:00:00Z")
    assert.equal(await review.recordCardReserveOutcome("owner1", "practice1", row.id, "CANCELLED", "2026-11-30T" + reported, now), "outcome-saved")
    assert.equal(row.cardReserveCancelledAt.toISOString(), "2026-11-30T" + expected + ".000Z")
    const result = review.reviewedAppointmentFee(row, now())
    assert.equal(result.eligible, eligible)
    if (!eligible) assert.match(result.reason, /allowed notice/)
  }
})

function providerFeeIntent(status) {
  return { id: "pi_original", livemode: mode, currency: "usd", amount: 2500,
    customer: "cus_fixture", amount_received: status === "succeeded" ? 2500 : 0,
    metadata: { operation_ref: operationId }, status }
}

function noShowChargeFixture() {
  const state = fixture()
  const { row, consent, db } = state
  row.status = "NO_SHOW"
  row.startsAt = row.cardReserveOriginalStart = new Date(Date.now() - 15 * 60_000)
  consent.authorizedAt = consent.verifiedAt = new Date(row.startsAt.getTime() - 60_000)
  // Serialize the simulated database transactions to model the real appointment lock.
  let last = Promise.resolve()
  const transaction = db.$transaction
  db.$transaction = (run) => {
    const result = last.then(() => transaction(run))
    last = result.catch(() => {})
    return result
  }
  return state
}

test("a Stripe waitlist booking with an accepted waiver cannot reserve a fee", async () => {
  const { row, consent, stripeFee } = fixture()
  row.status = "NO_SHOW"
  consent.waitlistFeeWaiverOpeningId = "claimed-opening"
  const decide = (decision) => stripeFee.decideAppointmentFee("owner1", "practice1", "appointment1", decision, 2500, null)
  await assert.rejects(decide("charge"), /Review the current fee/)
  await assert.rejects(decide("waive"), /Review the current fee/)
  assert.equal(row.noShowFee, null)
})

test("a valid no-show fee cannot be reserved while Stripe collection is off", async () => {
  const { row, stripeFee, events } = noShowChargeFixture()
  await assert.rejects(stripeFee.decideAppointmentFee("owner1", "practice1", row.id, "charge", 2500, null),
    /unavailable for online collection/)
  assert.equal(row.noShowFee, null)
  assert.deepEqual(events, [])
})

test("an authorized Stripe no-show charge reuses the original consent and key after an ambiguous response", async () => {
  const { row, stripeFee, events } = noShowChargeFixture()
  const charges = new Map()
  const sends = []
  const config = { livemode: mode, stripe: { paymentIntents: {
    create: async (request, options) => {
      sends.push({ request, options })
      const previous = charges.get(options.idempotencyKey)
      if (previous) return previous
      charges.set(options.idempotencyKey, providerFeeIntent("succeeded"))
      throw new Error("The processor response was lost")
    },
    retrieve: async (id, _params, { stripeAccount }) => {
      assert.equal(stripeAccount, merchantAccountId)
      assert.equal(id, "pi_original")
      return charges.get(operationId)
    },
  } } }
  const decide = (decision) => stripeFee.decideAppointmentFee("owner1", "practice1", row.id, decision, 2500, config)
  await assert.rejects(decide("charge"), /response was lost/)
  assert.equal(row.noShowFee.state, "RESERVED")
  await assert.rejects(decide("waive"), /existing operation/)
  await decide("charge")
  await decide("charge")
  assert.equal(charges.size, 1)
  assert.deepEqual(sends, Array(2).fill({
    request: { amount: 2500, currency: "usd", customer: "cus_fixture", payment_method: "pm_fixture",
      confirm: true, off_session: true, metadata: { operation_ref: operationId } },
    options: { stripeAccount: merchantAccountId, idempotencyKey: operationId },
  }))
  assert.equal(row.noShowFee.state, "PAID")
  assert.equal(row.noShowFee.paymentIntentId, "pi_original")
  assert.deepEqual(events, ["calendar.no_show_fee.charge_authorized", "calendar.no_show_fee.paid"])
})

test("the first committed Stripe fee decision wins simultaneous charge and waiver", async () => {
  for (const first of ["charge", "waive"]) {
    const { row, stripeFee } = noShowChargeFixture()
    let sends = 0
    const intent = providerFeeIntent("succeeded")
    const config = { livemode: mode, stripe: { paymentIntents: {
      create: async () => { sends++; return intent },
      retrieve: async () => intent,
    } } }
    const decide = (decision) => stripeFee.decideAppointmentFee("owner1", "practice1", row.id, decision, 2500, config)
    const [winner, other] = await Promise.allSettled([decide(first), decide(first === "charge" ? "waive" : "charge")])
    assert.equal(winner.status, "fulfilled")
    if (first === "charge") assert.match(other.reason?.message, /existing operation/)
    else assert.equal(other.status, "fulfilled")
    assert.equal(row.noShowFee.state, first === "charge" ? "PAID" : "WAIVED")
    assert.equal(sends, first === "charge" ? 1 : 0)
  }
})

test("missing or revoked Stripe fee consent and ungranted staff cannot reserve a fee", async () => {
  for (const restriction of ["missing consent", "revoked consent", "ungranted staff"]) {
    const { consent, db, row, stripeFee } = noShowChargeFixture()
    if (restriction === "missing consent") consent.authorizedAt = null
    if (restriction === "revoked consent") row.cardReserveFeeRevokedAt = startsAt
    if (restriction === "ungranted staff") {
      db.practiceMembership.findUnique = async () => ({ id: "staff", role: "STAFF" })
      db.practiceStripeMerchant.findFirst = async () => ({ ...merchant, practice: { memberships: [] } })
    }
    const config = { livemode: mode, stripe: { paymentIntents: {
      create: async () => assert.fail("An unauthorized fee cannot reach Stripe"),
    } } }
    for (const decision of ["charge", "waive"]) {
      await assert.rejects(stripeFee.decideAppointmentFee("actor", "practice1", row.id, decision, 2500, config), /Fee review is unavailable/)
    }
    assert.equal(row.noShowFee, null)
  }
})

test("a Stripe decline keeps the original fee unpaid and recoverable", async () => {
  const { row, stripeFee, events } = noShowChargeFixture()
  const intent = providerFeeIntent("requires_payment_method")
  const config = { livemode: mode, stripe: { paymentIntents: {
    create: async () => {
      throw new Stripe.errors.StripeCardError({ type: "card_error", code: "card_declined", payment_intent: intent })
    },
    retrieve: async () => intent,
  } } }
  await stripeFee.decideAppointmentFee("owner1", "practice1", row.id, "charge", 2500, config)
  assert.equal(row.noShowFee.state, "RECOVERY_REQUIRED")
  assert.equal(row.noShowFee.paymentIntentId, "pi_original")
  assert.equal(row.noShowFee.paidAt, undefined)
  assert.deepEqual(events, ["calendar.no_show_fee.charge_authorized", "calendar.no_show_fee.payment_needed"])
})

test("merchant waiver cancels a verified original decline or authentication request under the recovery lock", async () => {
  for (const initialStatus of ["requires_payment_method", "requires_action"]) {
    const { row, events, stripeFee, insideTransaction } = fixture()
    row.status = "NO_SHOW"
    row.noShowFee = feeOperation()
    let status = initialStatus
    const config = { livemode: mode, stripe: { paymentIntents: {
      retrieve: async (id, _params, options) => {
        assert.equal(id, "pi_original")
        assert.equal(options.stripeAccount, merchantAccountId)
        assert.equal(insideTransaction(), true)
        return providerFeeIntent(status)
      },
      cancel: async (id, _params, options) => {
        assert.equal(id, "pi_original")
        assert.deepEqual(options, { stripeAccount: merchantAccountId, idempotencyKey: "cancel_fee_" + operationId })
        assert.equal(insideTransaction(), true)
        status = "canceled"
        events.push("processor-canceled")
      },
    } } }
    await stripeFee.decideAppointmentFee("owner1", "practice1", row.id, "waive", 2500, config)
    assert.equal(row.noShowFee.state, "WAIVED")
    assert.equal(row.noShowFee.paymentIntentId, "pi_original")
    await stripeFee.decideAppointmentFee("owner1", "practice1", row.id, "waive", 2500, config)
    assert.deepEqual(events, ["processor-canceled", "WAIVED", "calendar.no_show_fee.waived"])
  }
})

test("a paid race records the original receipt, and an existing buyer Checkout claim blocks waiver", async () => {
  const { row, events, stripeFee } = fixture()
  row.status = "NO_SHOW"
  row.noShowFee = { ...feeOperation(), recoveryStartedAt: startsAt }
  let status = "requires_action"
  let reads = 0
  const config = { livemode: mode, stripe: { paymentIntents: {
    retrieve: async () => { reads++; return providerFeeIntent(status) },
    cancel: async () => { status = "succeeded"; throw new Error("Already paid") },
  } } }
  await assert.rejects(stripeFee.decideAppointmentFee("owner1", "practice1", row.id, "waive", 2500, config), /existing operation/)
  assert.equal(reads, 0)
  row.noShowFee.recoveryStartedAt = null
  await stripeFee.decideAppointmentFee("owner1", "practice1", row.id, "waive", 2500, config)
  assert.equal(row.noShowFee.state, "PAID")
  assert.equal(row.noShowFee.paymentIntentId, "pi_original")
  assert.ok(row.noShowFee.paidAt)
  assert.deepEqual(events, ["calendar.no_show_fee.paid"])
})

function setupInProgress() {
  const state = fixture()
  const { db, consent, hold, dependencies } = state
  hold.state = "AWAITING_PAYMENT"
  consent.verifiedAt = null
  db.bookingCardConsent = {
    findUnique: async () => ({ ...consent, hold }),
    update: async ({ data }) => Object.assign(consent, data),
  }
  db.bookingPrepayment = { findFirst: async () => hold }
  hold.anchorAppointment = { practiceId: hold.merchantRef === "merchant1" ? "practice1" : "practice2",
    originalMerchantPracticeId: "practice1", status: "REQUESTED" }
  const setup = load("../lib/practice-payments/booking-card-stripe.ts", {
    ...dependencies,
    "./booking-prepayment-service": {
      ...dependencies["./booking-prepayment-service"],
      settleBookingCardReserve: async (_tx, hold, result) => {
        hold.state = result === "SAVED" ? "CONFIRMED" : "RELEASED"
        return result === "SAVED" ? ["event1"] : []
      },
    },
  })
  return { ...state, setup }
}

test("first card dispatch fences the shared hold before Stripe and retries the original customer key", async () => {
  const { db, consent, hold, setup, insideTransaction } = setupInProgress()
  Object.assign(consent, { authorizedAt: null, dispatchStartedAt: null, customerId: null })
  hold.expiresAt = new Date(Date.now() + 90 * 60_000)
  let fenced = false
  let fenceWrites = 0
  db.bookingPrepayment.update = async ({ where, data }) => {
    assert.equal(insideTransaction(), true)
    assert.deepEqual(where, { bookingGroupId: hold.bookingGroupId })
    assert.deepEqual(data, { state: "AWAITING_PAYMENT" })
    fenceWrites++
    fenced = true
  }
  const keys = []
  const config = { livemode: mode, origin: "https://example.test", stripe: { customers: { create: async (_input, options) => {
    assert.equal(insideTransaction(), false)
    assert.ok(fenced && consent.dispatchStartedAt)
    keys.push(options.idempotencyKey)
    throw new Error("simulated dispatch interruption")
  } } } }
  for (let count = 0; count < 2; count++) {
    await assert.rejects(setup.startBookingCardSetup("buyer1", "appointment1", seller, config), /dispatch interruption/)
  }
  assert.deepEqual(keys, ["card_reserve_customer_group1", "card_reserve_customer_group1"])
  assert.equal(fenceWrites, 1)
})

test("Stripe card setup rejects stale seller consent and reopening reuses the only setup session", async () => {
  const { db, consent, hold, setup } = setupInProgress()
  Object.assign(consent, { authorizedAt: null, dispatchStartedAt: null, customerId: null })
  hold.expiresAt = new Date(Date.now() + 60 * 60_000)
  db.bookingPrepayment.update = async () => {}
  db.bookingCardConsent.updateMany = async ({ data }) => {
    Object.assign(consent, data)
    return { count: 1 }
  }
  let createdCustomer = 0
  let createdSession = 0
  let session
  const url = "https://checkout.stripe.com/c/pay/cs_test_reserve"
  const config = { livemode: mode, origin: "https://example.test", stripe: {
    customers: { create: async (_input, { stripeAccount }) => {
      assert.equal(stripeAccount, merchantAccountId)
      createdCustomer++
      return { id: "cus_fixture", livemode: mode }
    } },
    checkout: { sessions: {
      create: async (input, options) => {
        assert.deepEqual(options, { stripeAccount: merchantAccountId, idempotencyKey: "card_reserve_setup_group1" })
        assert.equal(input.mode, "setup")
        assert.equal(input.line_items, undefined)
        createdSession++
        session = { ...input, livemode: mode, id: "cs_test_reserve", status: "open", url }
        return session
      },
      retrieve: async (id, _params, { stripeAccount }) => {
        assert.equal(id, "cs_test_reserve")
        assert.equal(stripeAccount, merchantAccountId)
        return session
      },
    } },
  } }
  const start = (submitted) => setup.startBookingCardSetup("buyer1", "appointment1", submitted, config)
  await assert.rejects(start({ ...seller, statementDescriptor: "OLD SELLER" }), /Review the collecting business/)
  assert.equal(createdCustomer, 0)
  assert.equal(consent.authorizedAt, null)
  assert.equal(await start(seller), url)
  assert.equal(await start(seller), url)
  assert.equal(createdCustomer, 1)
  assert.equal(createdSession, 1)
  assert.equal(hold.state, "AWAITING_PAYMENT")
  assert.equal(consent.verifiedAt, null)
})

function stripeIngress({ setup, stripeFee, recovery }, read) {
  const stripeSdk = new Stripe("sk_test_fixture")
  const webhookSecret = "whsec_card_reserve_fixture"
  let reads = 0
  const stripe = { webhooks: stripeSdk.webhooks, checkout: { sessions: { retrieve: async () => {
    reads++
    return read()
  } } } }
  const { POST } = load("../app/api/appointments/stripe/webhook/route.ts", {
    "@/lib/practice-payments/bounded-webhook-body": { boundedWebhookBody },
    "@/lib/practice-payments/class-group-checkout": classGroupCheckout,
    "@/lib/practice-payments/stripe-appointment-provider": { appointmentStripeConfig: () => ({ stripe, webhookSecret, livemode: mode }) },
    "@/lib/practice-payments/stripe-appointment-checkout": checkout,
    "@/lib/practice-payments/appointment-stripe-service": {},
    "@/lib/practice-payments/booking-card-stripe": setup,
    "@/lib/practice-payments/no-show-fee-stripe": stripeFee,
    "@/lib/practice-payments/no-show-fee-recovery": recovery,
  })
  return {
    reads: () => reads,
    deliver: async (type, session) => {
      const payload = JSON.stringify({ type, account: merchantAccountId, livemode: mode, data: { object: session } })
      return (await POST(new Request("https://example.test/webhook", { method: "POST", body: payload,
        headers: { "stripe-signature": stripe.webhooks.generateTestHeaderString({ payload, secret: webhookSecret }) } }))).status
    },
  }
}

test("a terminal setup webhook retries an open or wrong terminal snapshot and accepts a finalized replay", async () => {
  const state = setupInProgress()
  const metadata = { card_reserve_ref: "group1" }
  let session = { id: "cs_test_setup1", mode: "setup", status: "open", livemode: mode, metadata,
    customer: "cus_fixture", client_reference_id: "appointment1", expires_at: +state.hold.expiresAt / 1000 }
  const ingress = stripeIngress(state, () => session)
  assert.equal(await ingress.deliver("checkout.session.completed", session), 503)
  assert.equal(await ingress.deliver("checkout.session.expired", session), 503)
  session = { ...session, status: "expired" }
  assert.equal(await ingress.deliver("checkout.session.completed", session), 503)
  session = { ...session, status: "complete", setup_intent: { id: "seti_fixture", usage: "off_session",
    status: "succeeded", livemode: mode, customer: "cus_fixture", metadata,
    payment_method: { id: "pm_fixture", livemode: mode, type: "card", customer: "cus_fixture" } } }
  assert.equal(await ingress.deliver("checkout.session.completed", session), 204)
  assert.ok(state.consent.verifiedAt)
  assert.equal(await ingress.deliver("checkout.session.completed", session), 204)
  assert.equal(ingress.reads(), 4)
})

test("a Stripe setup decline, verification prompt, or abandonment cannot confirm a reservation", async () => {
  const state = setupInProgress()
  const { consent, hold, setup } = state
  const metadata = { card_reserve_ref: "group1" }
  const session = { id: "cs_test_setup1", mode: "setup", status: "open", livemode: mode, metadata,
    customer: "cus_fixture", client_reference_id: "appointment1", expires_at: +hold.expiresAt / 1000 }
  consent.sessionId = session.id
  const read = { checkout: { sessions: { retrieve: async () => session } } }
  for (const status of ["requires_payment_method", "requires_action", null]) {
    session.setup_intent = status && { id: "seti_fixture", status, livemode: mode, customer: "cus_fixture", metadata }
    await setup.reconcileClientCardSetup(read, mode, "buyer1", "appointment1", session.id)
    assert.equal(hold.state, "AWAITING_PAYMENT")
    assert.equal(consent.verifiedAt, null)
  }
  session.status = "expired"
  assert.equal(await stripeIngress(state, () => session).deliver("checkout.session.expired", session), 204)
  assert.equal(hold.state, "RELEASED")
  assert.equal(consent.verifiedAt, null)
})

test("a terminal recovery webhook retries until paid or safely expired and leaves finalized replays alone", async () => {
  const state = setupInProgress()
  state.hold.state = "CONFIRMED"
  state.consent.verifiedAt = startsAt
  state.row.noShowFee = { ...feeOperation(), state: "RECOVERY_READY", recoveryStartedAt: startsAt }
  const metadata = { purpose: "no_show_fee_recovery_v1", fee_ref: operationId, sequence: "1" }
  let session = { id: "cs_test_recover1", mode: "payment", status: "open", livemode: mode, metadata, currency: "usd",
    amount_total: 2500, customer: "cus_fixture", client_reference_id: operationId, payment_status: "unpaid", payment_intent: null }
  const ingress = stripeIngress(state, () => session)
  assert.equal(await ingress.deliver("checkout.session.completed", session), 503)
  assert.equal(await ingress.deliver("checkout.session.expired", session), 503)
  session = { ...session, status: "complete" }
  assert.equal(await ingress.deliver("checkout.session.completed", session), 503)
  session = { ...session, status: "expired", payment_intent: providerFeeIntent("requires_action") }
  assert.equal(await ingress.deliver("checkout.session.expired", session), 503)
  session = { ...session, status: "complete", payment_status: "paid",
    payment_intent: { ...providerFeeIntent("succeeded"), id: "pi_recovery", metadata } }
  assert.equal(await ingress.deliver("checkout.session.completed", session), 204)
  assert.equal(state.row.noShowFee.state, "PAID")
  assert.equal(state.row.noShowFee.recoveryPaymentIntentId, "pi_recovery")
  assert.equal(await ingress.deliver("checkout.session.completed", session), 204)
  assert.equal(ingress.reads(), 5)
})

function rescheduleFixture() {
  const state = fixture()
  const { row, db } = state
  row.endsAt = at("2026-12-01T16:00:00Z")
  const event = { id: "event1", practiceId: row.practiceId, practice: row.practice, ownerUserId: "owner1",
    resourceBookings: [], status: "CONFIRMED", blocksAvailability: true, kind: "APPOINTMENT", startsAt, endsAt: row.endsAt,
    appointment: row }
  db.calendarEvent.findUnique = async () => structuredClone(event)
  db.calendarEvent.update = async ({ data }) => Object.assign(event, data)
  db.calendarResourceBooking.updateMany = async () => {}
  const { rescheduleCalendarEvent } = load("../app/calendar/actions/reschedule.ts", {
    "next/cache": { revalidatePath: () => {} },
    "@/lib/prisma": { prisma: db },
    "@/lib/calendar": { dateValue: (value) => new Date(value) },
    "@/lib/fixed-practice-locations": fixedPracticeLocations,
    "@/lib/calendar-readiness": { assertCalendarDatabaseReady: async () => {} },
    "@/lib/calendar-workspace": { canRescheduleCalendarEvent: () => true },
    "@/lib/booking-waitlist-openings": { captureWaitlistCancellationRelease: async () => [] },
    "@/lib/class-booking": {},
    "@/lib/class-recurrence": {},
    "./availability": {
      assertNoCalendarEventConflict: async () => {}, assertNoResourceWindowConflict: async () => {},
      assertProviderAvailability: async () => {}, lockAppointmentSchedulingRows: async () => {},
    },
    "./audit": { writeCalendarAuditAndNotifications: async () => {} },
    "./revalidation": { revalidateCalendarRoutes: () => {} },
    "./access": { assertCalendarLocationChange: async () => {}, STAFF_ROLES: ["OWNER"], assertPracticeAccess: async () => ({ role: "OWNER" }),
      currentUserId: async () => "owner1", formOrObjectValue: (input, name) => input[name] || "" },
  })
  return { ...state, event, rescheduleCalendarEvent }
}

test("changing only the end, then returning to the accepted timing, leaves fee consent revoked", async () => {
  const { row, review, rescheduleCalendarEvent } = rescheduleFixture()
  const originalEnd = row.endsAt
  row.clientConfirmedAt = at("2026-11-30T15:00:00Z")
  row.checkedInAt = startsAt
  row.serviceStartedAt = startsAt
  const originalProgress = [row.clientConfirmedAt, row.checkedInAt, row.serviceStartedAt]
  const reschedule = (end) => rescheduleCalendarEvent({ eventId: "event1", startsAt: startsAt.toISOString(), endsAt: end })
  await reschedule(originalEnd.toISOString())
  assert.equal(review.hasOriginalFeeContext(row), true)
  assert.deepEqual([row.clientConfirmedAt, row.checkedInAt, row.serviceStartedAt], originalProgress)
  await reschedule("2026-12-01T16:15:00Z")
  assert.deepEqual([row.clientConfirmedAt, row.checkedInAt, row.serviceStartedAt], [null, null, null])
  const revokedAt = row.cardReserveFeeRevokedAt
  assert.ok(revokedAt)
  await reschedule(originalEnd.toISOString())
  assert.equal(row.cardReserveFeeRevokedAt, revokedAt)
  assert.equal(row.cardReserveOriginalStart, startsAt)
  assert.equal(review.hasOriginalFeeContext(row), false)
})

test("a fixed-location move must fit current venue hours across midnight in the venue's timezone", async () => {
  const { row, event, rescheduleCalendarEvent } = rescheduleFixture()
  event.practice = { timezone: "UTC" }
  row.fixedLocationId = "venue"
  row.fixedLocation = { timezone: "America/New_York", weeklyHours: [
    { dayOfWeek: 1, startMinute: 1380, endMinute: 1440 },
    { dayOfWeek: 2, startMinute: 30, endMinute: 90 },
  ] }
  row.bookingLocationHours = row.fixedLocation.weeklyHours.map((window) => ({ ...window, startMinute: 0 }))
  const input = { eventId: event.id, startsAt: "2031-01-07T04:30:00Z", endsAt: "2031-01-07T05:30:00Z", allowOutsideAvailability: "true" }

  await assert.rejects(rescheduleCalendarEvent(input), /location is closed during part of this appointment/)
  assert.equal(event.startsAt, startsAt)
  row.fixedLocation.weeklyHours[1].startMinute = 0
  assert.deepEqual(await rescheduleCalendarEvent(input), { ok: true })
  assert.equal(+event.startsAt, +at(input.startsAt))
})
