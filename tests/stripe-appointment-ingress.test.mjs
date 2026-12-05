import * as calendarPermissions from "../lib/calendar-location-permissions.js"
import * as classGroupCheckout from "../lib/practice-payments/class-group-checkout.js"
import { boundedWebhookBody } from "../lib/practice-payments/bounded-webhook-body.js"
import { readFileSync } from "node:fs"
import test from "node:test"
import assert from "node:assert/strict"
import Stripe from "stripe"
import * as checkout from "../lib/practice-payments/stripe-appointment-checkout.js"
import * as providerContracts from "../lib/practice-payments/provider-contracts.js"
import * as cardPolicy from "../lib/practice-payments/booking-card-reserve.js"
import * as prepayment from "../lib/practice-payments/booking-prepayment.js"
import { createAppointmentPilotModuleLoader, loadAppointmentPilotAccess, withAppointmentPilot } from "./helpers/appointment-pilot.mjs"

const loadCompiled = createAppointmentPilotModuleLoader(import.meta.url)
function moduleWith(relative, dependencies) {
  return loadCompiled(readFileSync(new URL(relative, import.meta.url), "utf8"), relative, {
    "@/lib/calendar-sync-service": { pushCalendarEventToGoogleBestEffort: async () => {} },
    "@/lib/booking-waitlist-mail": { dispatchWaitlistCancellationReleases: async () => {} },
    "./booking-prepayment": {},
    "./booking-prepayment-service": {},
    "./booking-card-reserve": cardPolicy,
    "@/lib/practice-payments/booking-card-stripe": { stripeCardSetupSignal: () => null },
    "@/lib/practice-payments/no-show-fee-recovery": { stripeFeeRecoverySignal: () => null },
    "@/lib/practice-payments/no-show-fee-stripe": { reconcileFeeIntentEvent: async () => {} },
    ...dependencies,
  })
}

const attemptId = "b1996376-c9f6-4976-aa02-65fd172f9718"
const stripe = new Stripe("sk_test_synthetic_only")

function useStripeSettings(t, settings) {
  for (const [name, value] of Object.entries(settings)) {
    const previous = process.env[name]
    if (value === undefined) delete process.env[name]
    else process.env[name] = value
    t.after(() => {
      if (previous === undefined) delete process.env[name]
      else process.env[name] = previous
    })
  }
}

test("public Stripe admission is opt-in and limited to the same booking and seller workspace", async (t) => {
  useStripeSettings(t, {
    ATMO_APPOINTMENT_STRIPE_ENABLED: "1",
    ATMO_APPOINTMENT_STRIPE_MODE: "live",
    ATMO_APPOINTMENT_STRIPE_SETUP_ONLY: "0",
    ATMO_APPOINTMENT_STRIPE_PUBLIC_WORKSPACE_ID: "public-workspace",
    ATMO_APPOINTMENT_PILOT_WORKSPACE_ID: undefined,
    ATMO_APPOINTMENT_PILOT_OWNER_USER_ID: undefined,
    ATMO_APPOINTMENT_PILOT_BUYER_USER_ID: undefined,
  })
  const access = loadAppointmentPilotAccess()
  const db = { practice: { findFirst: async () => assert.fail("public access does not query the pilot owner") } }
  assert.equal(access.isAppointmentPilotPractice("public-workspace"), false)
  assert.equal(await access.appointmentPilotBookingAccess(db, "public-workspace", null), "public")
  assert.equal(access.canStartStripeAppointmentPayment("owner", "owner", "public-workspace"), true)
  assert.equal(await access.isCurrentStripeAppointmentActor(db, "buyer", "buyer", "public-workspace"), true)
  assert.equal(access.canStartStripeAppointmentPayment("buyer", null, "public-workspace"), false)
  assert.equal(access.canStartStripeAppointmentPayment("buyer", "buyer", "other-workspace"), false)
  assert.equal(access.canStartStripeAppointmentPayment("buyer", "buyer", "public-workspace", "other-workspace"), false)
  assert.equal(access.canStartAppointmentPilotPayment("buyer", "buyer", "public-workspace"), false)
  assert.equal(await access.isCurrentAppointmentPilotActor(db, "buyer", "buyer", "public-workspace"), false)
  const { canStartClientStripeCheckout } = moduleWith("../lib/practice-payments/appointment-stripe-service.ts", {
    "server-only": {}, "@/lib/calendar-location-permissions": calendarPermissions, "@/lib/prisma": {},
    "./stripe-appointment-checkout": checkout, "./stripe-appointment-provider": {},
  })
  const appointment = { practiceId: "public-workspace", originalMerchantPracticeId: "public-workspace" }
  assert.equal(canStartClientStripeCheckout(appointment, "buyer"), false)
  assert.equal(canStartClientStripeCheckout({ ...appointment, bookingGroup: {
    prepayment: { paymentProvider: "STRIPE", policyVersion: "full-prepayment-v1", state: "AWAITING_PAYMENT" },
  } }, "buyer"), true)
  assert.equal(canStartClientStripeCheckout({ ...appointment, bookingGroup: {
    prepayment: { paymentProvider: "SQUARE", policyVersion: "full-prepayment-v1", state: "AWAITING_PAYMENT" },
  } }, "buyer"), false)
  assert.equal(canStartClientStripeCheckout({ ...appointment, bookingGroup: {
    prepayment: { paymentProvider: "STRIPE", policyVersion: "card-to-reserve-v1", state: "CONFIRMED" },
  } }, "buyer"), false)

  await withAppointmentPilot({ practiceId: "private-practice", ownerId: "private-owner", buyerId: "private-buyer" }, async () => {
    assert.equal(access.canStartStripeAppointmentPayment("buyer", "buyer", "public-workspace"), false)
    assert.equal(access.canStartStripeAppointmentPayment("buyer", "private-buyer", "private-practice"), true)
  })
  await withAppointmentPilot({ practiceId: "private-practice" }, async () => {
    assert.equal(access.canStartStripeAppointmentPayment("buyer", "buyer", "public-workspace"), false)
  })
  process.env.ATMO_APPOINTMENT_STRIPE_SETUP_ONLY = "1"
  assert.equal(access.canStartStripeAppointmentPayment("buyer", "buyer", "public-workspace"), false)
})

test("public booking payment methods depend on the practice's confirmed live Stripe seller", async () => {
  const provider = moduleWith("../lib/practice-payments/stripe-appointment-provider.ts", {
    "server-only": {}, "./provider-contracts": providerContracts, "./stripe-appointment-checkout": checkout,
  })
  const seller = { sellerName: "Synthetic Business", statementDescriptor: "SYNTHETIC BUSINESS" }
  const merchant = {
    accountId: "acct_synthetic", kind: "EXISTING_STANDARD", livemode: true, collectionEnabled: true,
    sellerConfirmedById: "owner", practice: { memberships: [{ userId: "owner" }] },
    sellerIdentityKey: provider.stripeSellerIdentityKey("acct_synthetic", seller),
  }
  const db = { practiceStripeMerchant: { findUnique: async ({ where }) => {
    assert.equal(where.practiceId, "public-workspace")
    return merchant
  } } }
  const account = {
    id: merchant.accountId, type: "standard", country: "US", charges_enabled: true, payouts_enabled: true,
    capabilities: { card_payments: "active" },
    controller: {
      stripe_dashboard: { type: "full" }, requirement_collection: "stripe",
      losses: { payments: "stripe" }, fees: { payer: "account" },
    },
    business_profile: { name: seller.sellerName },
    settings: { payments: { statement_descriptor: seller.statementDescriptor } },
  }
  const config = { livemode: true, stripe: { accounts: { retrieve: async (id) => {
    assert.equal(id, merchant.accountId)
    return account
  } } } }
  assert.equal(await provider.publicStripeBookingReady(db, "public-workspace", config), true)
  account.payouts_enabled = false
  assert.equal(await provider.publicStripeBookingReady(db, "public-workspace", config), false)
  account.payouts_enabled = true
  account.business_profile.name = "Changed seller"
  assert.equal(await provider.publicStripeBookingReady(db, "public-workspace", config), false)
  account.business_profile.name = seller.sellerName
  merchant.practice.memberships = []
  assert.equal(await provider.publicStripeBookingReady(db, "public-workspace", config), false)
})

test("the opted-in owner can save each Stripe policy only while the practice's own seller is ready", async (t) => {
  useStripeSettings(t, {
    ATMO_APPOINTMENT_STRIPE_ENABLED: "1", ATMO_APPOINTMENT_STRIPE_MODE: "live", ATMO_APPOINTMENT_STRIPE_SETUP_ONLY: "0",
    ATMO_APPOINTMENT_STRIPE_PUBLIC_WORKSPACE_ID: "public-workspace",
    ATMO_APPOINTMENT_PILOT_WORKSPACE_ID: undefined, ATMO_APPOINTMENT_PILOT_OWNER_USER_ID: undefined,
    ATMO_APPOINTMENT_PILOT_BUYER_USER_ID: undefined,
  })
  let ready = false
  let currentOwner = true
  let savedMode = "PAY_AT_APPOINTMENT"
  let savedSettings
  const tx = { practice: { update: async ({ data }) => {
    savedMode = data.bookingPaymentMode
    savedSettings = data
    return { slug: "public-workspace" }
  } } }
  const { savePracticeBookingPaymentMode } = moduleWith("../app/calendar/actions/booking-prepayment.ts", {
    "next/navigation": { redirect: (url) => { throw new Error(url) } },
    "@/lib/prisma": { prisma: { $transaction: async (run) => run(tx) } },
    "@/lib/practice-payments/booking-prepayment": prepayment,
    "@/lib/practice-payments/booking-prepayment-service": {
      prepaymentDeadline: () => new Date(),
      stripeBookingDepositAvailable: async (_, practiceId, livemode, ownMerchantOnly) => {
        assert.deepEqual([practiceId, livemode, ownMerchantOnly], ["public-workspace", true, true])
        return true
      },
    },
    "@/lib/practice-payments/stripe-appointment-provider": {
      appointmentStripeCreationConfig: () => ({ livemode: true }),
      publicStripeBookingReady: async () => ready,
    },
    "@/lib/practice-payments/booking-card-reserve": cardPolicy,
    "@/lib/practice-payments/card-reserve-settings": {},
    "@/lib/practice-payments/square-appointment-provider": { squareConfig: () => assert.fail("Public Stripe excludes Square") },
    "@/lib/practice-payments/square-booking-policy": {},
    "@/lib/practice-payments/domain": { parseMoneyCents: (value) => Number(value) * 100 },
    "./access": {
      currentUserId: async () => "owner", fieldString: (form, key) => form.get(key) ?? "",
      lockCalendarOperatorAccess: async () => { if (!currentOwner) throw new Error("Owner access required") },
    },
    "./revalidation": { revalidateCalendarRoutes: () => {} },
  })
  const form = new FormData()
  for (const [field, value] of Object.entries({
    practiceId: "public-workspace", bookingPaymentMode: "FULL_PREPAYMENT",
    depositKind: "fixed", depositValue: "20", cardReserveFee: "25", cardReserveCancelHours: "24", cardReserveGraceMinutes: "15",
    waiveWaitlistBookingFees: "on",
  })) form.set(field, value)
  const save = () => savePracticeBookingPaymentMode({ status: "idle" }, form)
  assert.match((await save()).message, /collecting business is unavailable/)
  assert.equal(savedMode, "PAY_AT_APPOINTMENT")
  ready = true
  currentOwner = false
  assert.equal((await save()).status, "error")
  assert.equal(savedMode, "PAY_AT_APPOINTMENT")
  currentOwner = true
  for (const mode of ["FULL_PREPAYMENT", "DEPOSIT", "CARD_TO_RESERVE", "PAY_AT_APPOINTMENT"]) {
    form.set("bookingPaymentMode", mode)
    if (mode === "CARD_TO_RESERVE") {
      form.set("cardReserveFee", "invalid")
      assert.match((await save()).message, /fee of at least/)
      assert.equal(savedMode, "DEPOSIT")
      form.set("cardReserveFee", "25")
    }
    assert.deepEqual(await save(), { status: "saved", message: "Booking payment policy saved." })
    assert.equal(savedMode, mode)
    if (mode === "CARD_TO_RESERVE") {
      assert.equal(savedSettings.cardReserveCancelHours, 24)
      assert.equal(savedSettings.cardReserveGraceMinutes, 15)
      assert.equal(savedSettings.waiveWaitlistBookingFees, true)
    } else {
      for (const term of ["cardReserveCancelHours", "cardReserveGraceMinutes", "waiveWaitlistBookingFees"]) {
        assert.equal(Object.hasOwn(savedSettings, term), false)
      }
    }
  }
})

test("Stripe setup and restricted collection use separate credentials and enrollment permissions", async (t) => {
  useStripeSettings(t, {
    ATMO_APPOINTMENT_STRIPE_SETUP_ONLY: "1",
    ATMO_APPOINTMENT_STRIPE_ENABLED: "0",
    ATMO_APPOINTMENT_STRIPE_MODE: "live",
    ATMO_APPOINTMENT_STRIPE_SETUP_KEY: undefined,
    ATMO_APPOINTMENT_STRIPE_SECRET_KEY: "sk_live_synthetic_only",
    ATMO_APPOINTMENT_STRIPE_ORIGIN: "https://atmoshaper.example",
    ATMO_APPOINTMENT_STRIPE_CONNECT_CLIENT_ID: "ca_synthetic",
    ATMO_APPOINTMENT_STRIPE_WEBHOOK_SECRET: undefined,
  })
  const provider = moduleWith("../lib/practice-payments/stripe-appointment-provider.ts", {
    "server-only": {}, "./provider-contracts": providerContracts, "./stripe-appointment-checkout": checkout,
  })
  const seller = { sellerName: "Synthetic Business", statementDescriptor: "SYNTHETIC BUSINESS" }
  const merchant = { id: "connection", accountId: null, livemode: true, kind: "HOSTED_V2", createdAt: new Date() }
  let userId = "owner"
  let currentOwner = true
  let transactions = 0
  let created = 0
  let confirmed = 0
  let checkoutStarts = 0
  const tx = { practiceStripeMerchant: {
    upsert: async () => merchant,
    findUniqueOrThrow: async () => merchant,
    update: async ({ data }) => {
      if (data.accountId) merchant.accountId = data.accountId
      if (data.sellerConfirmedById) confirmed += 1
    },
  } }
  const actions = moduleWith("../app/calendar/actions/stripe-appointment.ts", {
    "next/navigation": { redirect: (url) => { throw new Error(url) } },
    "@/auth": { getCurrentSession: async () => ({ user: { id: userId } }) },
    "@/lib/prisma": { prisma: { $transaction: (run) => { transactions += 1; return run(tx) } } },
    "@/app/calendar/actions/access": {
      fieldString: (form, key) => form.get(key) ?? "",
      lockCalendarOperatorAccess: async () => { if (!currentOwner) throw new Error("removed Owner") },
    },
    "@/lib/practice-payments/stripe-appointment-provider": {
      ...provider,
      createHostedMerchant: async () => { created += 1; return "acct_synthetic" },
      createHostedMerchantLink: async () => "https://connect.stripe.com/setup/s/synthetic",
      verifyStripeMerchant: async () => ({ state: "READY", seller }),
    },
    "@/lib/practice-payments/appointment-stripe-service": {
      startAppointmentCheckout: async () => { checkoutStarts += 1 },
    },
  })
  const form = new FormData()
  form.set("practiceId", "workspace")
  form.set("choice", "hosted")
  await withAppointmentPilot({}, async () => {
    await assert.rejects(actions.enrollPracticeStripeMerchant(form), /stripe-payments/)
    assert.equal(transactions, 0)
  })
  await withAppointmentPilot({ practiceId: "workspace", ownerId: "owner", buyerId: "buyer" }, async () => {
    // Enrollment must never borrow the full-access collection key.
    assert.equal(provider.appointmentStripeEnrollmentConfig(), null)
    process.env.ATMO_APPOINTMENT_STRIPE_SETUP_KEY = "sk_live_synthetic_only"
    assert.equal(provider.appointmentStripeEnrollmentConfig(), null)
    process.env.ATMO_APPOINTMENT_STRIPE_SETUP_KEY = "rk_test_synthetic_only"
    assert.equal(provider.appointmentStripeEnrollmentConfig(), null)
    process.env.ATMO_APPOINTMENT_STRIPE_SETUP_KEY = "rk_live_synthetic_only"
    assert.equal(provider.appointmentStripeEnrollmentConfig().setupOnly, true)
    assert.equal(provider.appointmentStripeEnrollmentConfig().oauthClientId, "")
    assert.equal(provider.appointmentStripeCreationConfig(), null)
    assert.equal(provider.appointmentStripeConfig(), null)
    const pilot = loadAppointmentPilotAccess()
    assert.equal(await pilot.appointmentPilotBookingAccess({}, "workspace", "buyer"), "denied")
    process.env.ATMO_APPOINTMENT_STRIPE_ENABLED = "1"
    process.env.ATMO_APPOINTMENT_STRIPE_WEBHOOK_SECRET = "whsec_synthetic_only"
    assert.equal(provider.appointmentStripeCreationConfig(), null)
    assert.equal(provider.appointmentStripeConfig().livemode, true)

    userId = "buyer"
    await assert.rejects(actions.enrollPracticeStripeMerchant(form), /stripe-payments/)
    userId = "owner"
    form.set("practiceId", "other-workspace")
    await assert.rejects(actions.enrollPracticeStripeMerchant(form), /stripe-payments/)
    form.set("practiceId", "workspace")
    form.set("choice", "existing")
    await assert.rejects(actions.enrollPracticeStripeMerchant(form), /stripe-payments/)
    assert.equal(transactions, 0)

    form.set("choice", "hosted")
    currentOwner = false
    await assert.rejects(actions.enrollPracticeStripeMerchant(form), /status=unavailable/)
    assert.equal(created, 0)
    currentOwner = true
    await assert.rejects(actions.enrollPracticeStripeMerchant(form), /connect\.stripe\.com\/setup/)
    await assert.rejects(actions.enrollPracticeStripeMerchant(form), /connect\.stripe\.com\/setup/)
    assert.equal(created, 1)
    form.set("sellerIdentityKey", provider.stripeSellerIdentityKey(merchant.accountId, seller))
    await assert.rejects(actions.confirmPracticeStripeSeller(form), /status=seller-confirmed/)
    assert.equal(confirmed, 1)

    userId = "buyer"
    form.set("appointmentId", "synthetic-appointment")
    form.set("cardSetupAuthorized", "yes")
    await assert.rejects(actions.beginAppointmentStripePayment(form), /\/calendar\/appointment-payments/)
    assert.equal(checkoutStarts, 0)
    const { beginBookingCardSetup } = moduleWith("../app/calendar/actions/booking-card-reserve.ts", {
      "next/navigation": { redirect: (url) => { throw new Error(url) } },
      "./access": { currentUserId: async () => userId, fieldString: (input, key) => input.get(key) ?? "" },
      "@/lib/practice-payments/stripe-appointment-provider": provider,
      "@/lib/practice-payments/booking-card-stripe": { startBookingCardSetup: () => assert.fail("card setup dispatched") },
    })
    await assert.rejects(beginBookingCardSetup(form), /Review and authorize card setup/)
  })
  delete process.env.ATMO_APPOINTMENT_STRIPE_SETUP_ONLY
  delete process.env.ATMO_APPOINTMENT_STRIPE_SECRET_KEY
  assert.equal(provider.appointmentStripeCreationConfig(), null)
  assert.equal(provider.appointmentStripeConfig(), null)
  process.env.ATMO_APPOINTMENT_STRIPE_SECRET_KEY = "sk_live_synthetic_only"
  assert.equal(provider.appointmentStripeCreationConfig().oauthClientId, "ca_synthetic")
  assert.equal(provider.appointmentStripeEnrollmentConfig().setupOnly, false)
  assert.equal(provider.appointmentStripeEnrollmentConfig().hostedEnrollmentEnabled, true)

  process.env.ATMO_APPOINTMENT_STRIPE_SECRET_KEY = "rk_live_collection_fixture"
  assert.equal(provider.appointmentStripeCreationConfig()?.livemode, true)
  assert.equal(provider.appointmentStripeCreationConfig().oauthClientId, "")
  assert.equal(provider.appointmentStripeEnrollmentConfig().hostedEnrollmentEnabled, false)
  userId = "owner"
  const beforeRestrictedEnrollment = transactions
  await withAppointmentPilot({ practiceId: "workspace", ownerId: "owner", buyerId: "buyer" }, async () => {
    for (const choice of ["hosted", "existing"]) {
      form.set("choice", choice)
      await assert.rejects(actions.enrollPracticeStripeMerchant(form), /stripe-payments\?practice=workspace$/)
    }
  })
  assert.equal(transactions, beforeRestrictedEnrollment)

  process.env.ATMO_APPOINTMENT_STRIPE_ENABLED = "0"
  assert.equal(provider.appointmentStripeCreationConfig(), null)
  assert.equal(provider.appointmentStripeConfig()?.webhookSecret, "whsec_synthetic_only")
  process.env.ATMO_APPOINTMENT_STRIPE_SECRET_KEY = process.env.ATMO_APPOINTMENT_STRIPE_SETUP_KEY
  assert.equal(provider.appointmentStripeConfig(), null)
  for (const invalid of ["rk_test_collection_fixture", "rk_live_", "pk_live_fixture", ""]) {
    process.env.ATMO_APPOINTMENT_STRIPE_SECRET_KEY = invalid
    assert.equal(provider.appointmentStripeConfig(), null)
  }
  process.env.ATMO_APPOINTMENT_STRIPE_MODE = "test"
  process.env.ATMO_APPOINTMENT_STRIPE_ENABLED = "1"
  process.env.ATMO_APPOINTMENT_STRIPE_SECRET_KEY = "rk_test_collection_fixture"
  assert.equal(provider.appointmentStripeCreationConfig()?.livemode, false)
  delete process.env.ATMO_APPOINTMENT_STRIPE_WEBHOOK_SECRET
  assert.equal(provider.appointmentStripeConfig(), null)
})

test("Accounts v2 accepts Stripe's Connect setup address with strict origin and path checks", async () => {
  const { createHostedMerchantLink } = moduleWith("../lib/practice-payments/stripe-appointment-provider.ts", {
    "server-only": {}, "./provider-contracts": providerContracts, "./stripe-appointment-checkout": checkout,
  })
  const fixture = { account: "acct_TestSeller", livemode: false }
  const open = (url) => createHostedMerchantLink({
    v2: { core: { accountLinks: { create: async () => ({ ...fixture, url }) } } },
  }, fixture.account, "https://example.test/calendar/stripe-payments", false)
  for (const valid of ["https://connect.stripe.com/setup/s/synthetic", "https://accounts.stripe.com/synthetic"]) {
    assert.equal(await open(valid), valid)
  }
  for (const invalid of ["https://connect.stripe.com/oauth/authorize", "http://connect.stripe.com/setup/s/synthetic",
    "https://connect.stripe.com.example.test/setup/s/synthetic", "https://remark@connect.stripe.com/setup/s/synthetic"]) {
    await assert.rejects(open(invalid), /did not return a supported hosted page/)
  }
})
const webhookSecret = "whsec_synthetic_connect_fixture"
const config = { stripe, webhookSecret, livemode: false }
const openSession = {
  id: "cs_test_synthetic", mode: "payment", livemode: false,
  client_reference_id: attemptId, metadata: { purpose: "appointment_v1", attempt_ref: attemptId },
  status: "open", payment_status: "unpaid", payment_intent: null, amount_total: 10700, currency: "usd",
}

const { verifyStripeMerchant, stripeSellerIdentityKey } = moduleWith("../lib/practice-payments/stripe-appointment-provider.ts", {
  "server-only": {}, "./stripe-appointment-checkout": checkout, "./provider-contracts": providerContracts,
})

test("both Stripe account paths require the exact account's public seller and statement descriptor", async () => {
  const accountId = "acct_synthetic"
  const account = { id: accountId, type: "standard", country: "US", charges_enabled: true, payouts_enabled: true,
    controller: { stripe_dashboard: { type: "full" }, requirement_collection: "stripe", losses: { payments: "stripe" }, fees: { payer: "account" } },
    capabilities: { card_payments: "active" },
    company: { name: "Private legal name" },
    business_profile: { name: "Public Seller" }, settings: { payments: { statement_descriptor: "PUBLIC SELLER" } },
  }
  const hosted = { id: accountId, livemode: false, dashboard: "full", applied_configurations: ["merchant"],
    defaults: { responsibilities: { fees_collector: "stripe", losses_collector: "stripe" } },
    configuration: { merchant: { capabilities: { card_payments: { status: "active" }, stripe_balance: { payouts: { status: "active" } } } } },
  }
  for (const kind of ["HOSTED_V2", "EXISTING_STANDARD"]) {
    const connection = { accountId, livemode: false, kind }
    const projection = structuredClone(account)
    const mock = {
      accounts: { retrieve: async (id) => { assert.equal(id, accountId); return projection } },
      v2: { core: { accounts: { retrieve: async (id) => { assert.equal(id, accountId); return hosted } } } },
    }
    assert.deepEqual(await verifyStripeMerchant(mock, connection, false), {
      state: "READY", seller: { sellerName: "Public Seller", statementDescriptor: "PUBLIC SELLER" },
    })
    projection.business_profile.name = null
    assert.deepEqual(await verifyStripeMerchant(mock, connection, false), { state: "SETUP_REQUIRED" })
  }
})

test("paused Connect ingress accepts a restricted key and signed retries for the original account", async (t) => {
  useStripeSettings(t, {
    ATMO_APPOINTMENT_STRIPE_ENABLED: "0",
    ATMO_APPOINTMENT_STRIPE_MODE: "test",
    ATMO_APPOINTMENT_STRIPE_SECRET_KEY: "rk_test_collection_fixture",
    ATMO_APPOINTMENT_STRIPE_SETUP_KEY: undefined,
    ATMO_APPOINTMENT_STRIPE_WEBHOOK_SECRET: webhookSecret,
  })
  const provider = moduleWith("../lib/practice-payments/stripe-appointment-provider.ts", {
    "server-only": {}, "./provider-contracts": providerContracts, "./stripe-appointment-checkout": checkout,
  })
  assert.equal(provider.appointmentStripeCreationConfig(), null)
  const signals = []
  const { POST } = moduleWith("../app/api/appointments/stripe/webhook/route.ts", {
    "@/lib/practice-payments/bounded-webhook-body": { boundedWebhookBody },
    "@/lib/practice-payments/class-group-checkout": classGroupCheckout,
    "@/lib/practice-payments/stripe-appointment-provider": provider,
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
  await withAppointmentPilot({ practiceId: "private-practice" }, async () => {
    assert.equal((await POST(signedRequest(JSON.stringify(event), "whsec_unrelated_fixture"))).status, 400)
    assert.equal((await POST(signedRequest(JSON.stringify(event)))).status, 503)
    assert.equal((await POST(signedRequest(JSON.stringify(event)))).status, 204)
  })
  assert.deepEqual(signals, Array.from({ length: 2 }, () => ({
    attemptId, sessionId: openSession.id, merchantAccountId: "acct_synthetic", type: event.type,
  })))
})

test("existing-account callback consumes its OAuth handoff once even when Stripe's response is lost", async () => {
  let exchanges = 0
  let claimed = false
  let accountId = null
  let released = false
  const merchant = {
    practiceId: "practice_fixture", kind: "EXISTING_STANDARD", accountId,
    livemode: false, oauthOwnerId: "owner_fixture", oauthExpiresAt: new Date(Date.now() + 60_000),
  }
  const tx = { practiceStripeMerchant: {
    findUnique: async ({ where }) => !released && where.oauthState === attemptId
      ? { ...merchant, accountId, oauthClaimedAt: claimed ? new Date() : null } : null,
    deleteMany: async ({ where }) => {
      if (claimed || where.oauthState !== attemptId || where.oauthOwnerId !== merchant.oauthOwnerId
        || where.oauthClaimedAt !== null || where.livemode !== false) return { count: 0 }
      released = true
      return { count: 1 }
    },
    findFirst: async ({ where }) => claimed && where.oauthState === attemptId ? { practiceId: merchant.practiceId } : null,
    updateMany: async ({ where, data }) => {
      if (data.oauthState) {
        if (claimed && where.oauthClaimedAt === null) return { count: 0 }
        claimed = false
        return { count: 1 }
      }
      if (claimed || where.oauthState !== attemptId || where.oauthOwnerId !== "owner_fixture"
        || where.oauthClaimedAt !== null || !data.oauthClaimedAt) return { count: 0 }
      claimed = true
      return { count: 1 }
    },
    update: async ({ data }) => { accountId = data.accountId },
    upsert: async () => ({ ...merchant, id: "merchant_fixture", oauthClaimedAt: claimed ? new Date() : null }),
  } }
  const provider = {
    PRACTICE_STRIPE_PATH: "/calendar/stripe-payments",
    appointmentStripeEnrollmentConfig: () => ({
      oauthClientId: "ca_synthetic", livemode: false, origin: "https://atmoshaper.example",
      stripe: { oauth: { token: async () => { exchanges += 1; throw new Error("lost fixture reply") } } },
    }),
    appointmentStripeCreationConfig: () => provider.appointmentStripeEnrollmentConfig(),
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
  const denial = "https://atmoshaper.example/calendar/stripe-payments/callback?error=access_denied&state=" + attemptId
  await withAppointmentPilot({ practiceId: "different-practice", ownerId: merchant.oauthOwnerId, buyerId: "approved-buyer" }, async () => {
    assert.doesNotMatch((await GET(new Request(url))).headers.get("location"), /practice=|status=/)
    assert.equal(claimed, false)
    assert.equal(exchanges, 0)
  })
  assert.doesNotMatch((await GET(new Request(denial + "&code=ac_synthetic"))).headers.get("location"), /declined/)
  assert.doesNotMatch((await GET(new Request(denial + "&error=access_denied"))).headers.get("location"), /declined/)
  const result = await GET(new Request(url))
  assert.match(result.headers.get("location"), /status=unavailable/)
  assert.equal((await GET(new Request(url))).status, 307)
  assert.doesNotMatch((await GET(new Request(denial))).headers.get("location"), /declined/)
  const { enrollPracticeStripeMerchant } = moduleWith("../app/calendar/actions/stripe-appointment.ts", {
    "next/navigation": { redirect: (url) => { throw new Error(url) } },
    "@/auth": { getCurrentSession: async () => ({ user: { id: "owner_fixture" } }) },
    "@/lib/prisma": { prisma: { $transaction: (run) => run(tx) } },
    "@/app/calendar/actions/access": {
      lockCalendarOperatorAccess: async () => undefined,
      fieldString: (form, key) => form.get(key),
    },
    "@/lib/practice-payments/stripe-appointment-provider": provider,
    "@/lib/practice-payments/appointment-stripe-service": {},
  })
  const replacement = new FormData()
  replacement.set("practiceId", merchant.practiceId)
  replacement.set("choice", "existing")
  await assert.rejects(enrollPracticeStripeMerchant(replacement), /status=unavailable/)
  assert.equal(claimed, true)
  assert.equal(exchanges, 1)
  assert.equal(accountId, null)
  assert.equal(released, false)
  // Independently exercise the same callback with a still-unclaimed reservation.
  claimed = false
  assert.match((await GET(new Request(denial))).headers.get("location"), /status=declined/)
  assert.equal(released, true)
  assert.equal(exchanges, 1)
})

test("only a current Owner can confirm the exact public seller shown for a practice", async () => {
  const seller = { sellerName: "Public Seller", statementDescriptor: "PUBLIC SELLER" }
  const merchant = { practiceId: "practice_fixture", accountId: "acct_synthetic" }
  const sellerIdentityKey = stripeSellerIdentityKey(merchant.accountId, seller)
  const writes = []
  let actor = "therapist_fixture"
  let current = seller
  const tx = {
    practiceStripeMerchant: {
      findUniqueOrThrow: async ({ where }) => { assert.equal(where.practiceId, merchant.practiceId); return merchant },
      update: async (change) => writes.push(change),
    },
  }
  const { confirmPracticeStripeSeller } = moduleWith("../app/calendar/actions/stripe-appointment.ts", {
    "next/navigation": { redirect: (url) => { throw new Error(url) } },
    "@/auth": { getCurrentSession: async () => ({ user: { id: actor } }) },
    "@/lib/prisma": { prisma: { $transaction: (run) => run(tx) } },
    "@/app/calendar/actions/access": {
      lockCalendarOperatorAccess: async (_tx, practiceId, userId, roles) => {
        assert.equal(practiceId, merchant.practiceId)
        assert.deepEqual(roles, ["OWNER"])
        if (userId !== "owner_fixture") throw new Error("fixture denied")
      },
      fieldString: (form, key) => form.get(key),
    },
    "@/lib/practice-payments/stripe-appointment-provider": {
      PRACTICE_STRIPE_PATH: "/calendar/stripe-payments",
      appointmentStripeEnrollmentConfig: () => config,
      stripeSellerIdentityKey,
      verifyStripeMerchant: async () => ({ state: "READY", seller: current }),
    },
    "@/lib/practice-payments/appointment-stripe-service": {},
  })
  const confirmation = new FormData()
  confirmation.set("practiceId", merchant.practiceId)
  confirmation.set("sellerIdentityKey", sellerIdentityKey)
  await assert.rejects(confirmPracticeStripeSeller(confirmation), /status=unavailable/)
  actor = "owner_fixture"
  current = { ...seller, sellerName: "Changed Seller" }
  await assert.rejects(confirmPracticeStripeSeller(confirmation), /status=unavailable/)
  assert.deepEqual(writes, [])
  current = seller
  await assert.rejects(confirmPracticeStripeSeller(confirmation), /status=seller-confirmed/)
  assert.deepEqual(writes, [{ where: { practiceId: merchant.practiceId },
    data: { sellerIdentityKey, sellerConfirmedById: "owner_fixture" } }])
})

test("live enablement without complete pilot settings cannot open merchant enrollment", async (t) => {
  const settings = {
    ATMO_APPOINTMENT_STRIPE_MODE: "live",
    ATMO_APPOINTMENT_STRIPE_ENABLED: "1",
  }
  for (const [name, value] of Object.entries(settings)) {
    const previous = process.env[name]
    process.env[name] = value
    t.after(() => {
      if (previous === undefined) delete process.env[name]
      else process.env[name] = previous
    })
  }
  let transactions = 0
  const { enrollPracticeStripeMerchant } = moduleWith("../app/calendar/actions/stripe-appointment.ts", {
    "next/navigation": { redirect: (url) => { throw new Error(url) } },
    "@/auth": { getCurrentSession: async () => ({ user: { id: "owner" } }) },
    "@/lib/prisma": { prisma: { $transaction: async () => { transactions += 1 } } },
    "@/app/calendar/actions/access": { fieldString: (form, key) => form.get(key) },
    "@/lib/practice-payments/stripe-appointment-provider": {
      PRACTICE_STRIPE_PATH: "/calendar/stripe-payments",
      // Hosted enrollment is enabled so the missing pilot scope is what blocks it.
      appointmentStripeEnrollmentConfig: () => ({ livemode: true, hostedEnrollmentEnabled: true }),
    },
    "@/lib/practice-payments/appointment-stripe-service": {},
  })
  const form = new FormData()
  form.set("practiceId", "workspace")
  form.set("choice", "hosted")
  await withAppointmentPilot({}, async () => {
    await assert.rejects(enrollPracticeStripeMerchant(form), /stripe-payments\?practice=workspace$/)
    assert.equal(transactions, 0)
  })
})

test("receipt reconciliation keeps one payment through pending, success, replay and a late failure", async () => {
  const payment = { appointmentId: "appointment_fixture", merchantAccountId: "acct_synthetic",
    livemode: false, amountCents: 10700, currency: "usd", paymentIntentId: null, paidAt: null }
  let attempt = { id: attemptId, appointmentId: payment.appointmentId, sessionId: openSession.id, state: "PENDING", payment,
    dispatchStartedAt: new Date(),
    sellerName: "Seller at consent", statementDescriptor: "SELLER AT CONSENT" }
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
    "server-only": {}, "@/lib/calendar-location-permissions": calendarPermissions, "@/lib/prisma": { prisma: db },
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
  assert.equal(payment.sellerName, "Seller at consent")
  assert.equal(payment.statementDescriptor, "SELLER AT CONSENT")
  assert.equal(attempt.state, "PAID")
})

test("unready or changed seller evidence cannot leave a dispatch reservation", async () => {
  const seller = { sellerName: "Public Seller", statementDescriptor: "PUBLIC SELLER" }
  const merchant = { id: "merchant_fixture", practiceId: "practice_fixture", accountId: "acct_synthetic",
    livemode: false, sellerConfirmedById: "owner_fixture",
    sellerIdentityKey: stripeSellerIdentityKey("acct_synthetic", seller),
  }
  const writes = []
  let currentOwner = true
  const db = {
    $transaction: (run) => run(db),
    $queryRaw: async () => [],
    practiceMembership: { findFirst: async () => currentOwner ? { id: "owner-membership" } : null },
    appointment: { findFirst: async () => ({
      id: "appointment_fixture", practiceId: merchant.practiceId, status: "CONFIRMED",
      originalMerchantPracticeId: merchant.practiceId, originalMerchantLabel: "Booked Practice",
      originalStripeMerchantId: merchant.id,
      practice: { stripeMerchant: merchant }, departures: [], serviceItems: [{ servicePriceCents: 10700, serviceCurrency: "USD" }],
      stripePayment: null,
    }) },
    appointmentStripePayment: { create: async () => writes.push("payment") },
    appointmentStripeCheckoutAttempt: { create: async () => writes.push("attempt") },
  }
  let verification
  const { startAppointmentCheckout } = moduleWith("../lib/practice-payments/appointment-stripe-service.ts", {
    "server-only": {}, "@/lib/calendar-location-permissions": calendarPermissions, "@/lib/prisma": { prisma: db },
    "./stripe-appointment-checkout": checkout,
    "./stripe-appointment-provider": {
      APPOINTMENT_PAYMENT_PATH: "/calendar/appointment-payments",
      stripeSellerIdentityKey,
      verifyStripeMerchant: async () => verification,
    },
  })
  const consent = { merchantRef: merchant.id, ...seller,
    sellerIdentityKey: stripeSellerIdentityKey(merchant.accountId, seller), amountCents: 10700 }
  const config = { stripe: {}, livemode: false, origin: "https://atmoshaper.example" }
  verification = { state: "READY", seller }
  for (const pilot of [
    { practiceId: merchant.practiceId, ownerId: "owner_fixture", buyerId: "other_buyer" },
    { practiceId: "different_workspace", ownerId: "owner_fixture", buyerId: "buyer_fixture" },
    { practiceId: merchant.practiceId, ownerId: "buyer_fixture", buyerId: "buyer_fixture" },
  ]) {
    await withAppointmentPilot(pilot, async () => {
      await assert.rejects(startAppointmentCheckout("buyer_fixture", "appointment_fixture", consent, config), /unavailable/)
      assert.deepEqual(writes, [])
    })
  }
  for (const evidence of [
    { state: "SETUP_REQUIRED" },
    { state: "READY", seller: { ...seller, statementDescriptor: "CHANGED SELLER" } },
  ]) {
    verification = evidence
    await assert.rejects(startAppointmentCheckout("buyer_fixture", "appointment_fixture", consent, config), /unavailable/)
  }
  verification = { state: "READY", seller }
  currentOwner = false
  await assert.rejects(startAppointmentCheckout("buyer_fixture", "appointment_fixture", consent, config), /unavailable/)
  assert.deepEqual(writes, [])
})

test("a handoff proposal can interrupt an undispatched attempt but a committed claim preserves exact-key recovery", async () => {
  const seller = { sellerName: "Public Seller", statementDescriptor: "PUBLIC SELLER" }
  const merchant = { id: "merchant_fixture", practiceId: "practice_fixture", accountId: "acct_synthetic", livemode: false,
    sellerConfirmedById: "owner_fixture", sellerIdentityKey: stripeSellerIdentityKey("acct_synthetic", seller) }
  const config = { livemode: false, origin: "https://atmoshaper.example" }
  const consent = { merchantRef: merchant.id, ...seller, sellerIdentityKey: merchant.sellerIdentityKey, amountCents: 10700 }
  for (const interruptedAfter of [1, 2]) {
    let phases = 0
    let departureState = null
    let paidScope
    let attempt
    const createKeys = []
    const db = {
      $queryRaw: async () => [],
      $transaction: async (run) => {
        phases += 1
        if (interruptedAfter === 2 && phases === 3) throw new Error("fixture process loss before Stripe POST")
        const result = await run(db)
        if (phases === interruptedAfter) departureState = "AWAITING_CLIENT"
        return result
      },
      practiceMembership: { findFirst: async () => ({ id: "owner-membership" }) },
      appointment: { findFirst: async () => ({
        id: "appointment_fixture", practiceId: merchant.practiceId, status: "CONFIRMED",
        originalMerchantPracticeId: merchant.practiceId, originalMerchantLabel: "Booked Practice",
        originalStripeMerchantId: merchant.id,
        practice: { stripeMerchant: merchant },
        departures: departureState ? [{ state: departureState, proposedMerchantPracticeId: "other_practice" }] : [],
        serviceItems: [{ servicePriceCents: 10700, serviceCurrency: "USD" }],
        stripePayment: paidScope ? { ...paidScope, attempts: [attempt] } : null,
      }) },
      appointmentStripePayment: { create: async ({ data }) => { paidScope = data } },
      appointmentStripeCheckoutAttempt: {
        create: async ({ data }) => {
          assert.equal(attempt, undefined)
          attempt = { id: attemptId, state: "RESERVED", sessionId: null, dispatchStartedAt: null, createdAt: new Date(), ...data }
          return attempt
        },
        findUniqueOrThrow: async () => ({ ...attempt, payment: paidScope }),
        update: async ({ data }) => (attempt = { ...attempt, ...data }),
      },
    }
    const { startAppointmentCheckout } = moduleWith("../lib/practice-payments/appointment-stripe-service.ts", {
      "server-only": {}, "@/lib/calendar-location-permissions": calendarPermissions, "@/lib/prisma": { prisma: db }, "./stripe-appointment-checkout": checkout,
      "./stripe-appointment-provider": {
        APPOINTMENT_PAYMENT_PATH: "/calendar/appointment-payments", stripeSellerIdentityKey,
        verifyStripeMerchant: async () => ({ state: "READY", seller }), stripeHostedUrl: (url) => url,
      },
    })
    const url = "https://checkout.stripe.com/c/pay/cs_test_synthetic"
    const stripe = { checkout: { sessions: {
      create: async (_params, options) => { createKeys.push(options.idempotencyKey); return openSession },
      retrieve: async () => ({ ...openSession, url }),
    } } }
    const buy = () => startAppointmentCheckout("buyer_fixture", "appointment_fixture", consent, { ...config, stripe })
    await assert.rejects(buy(), interruptedAfter === 1 ? /unavailable/ : /fixture process loss/)
    assert.deepEqual(createKeys, [])
    if (interruptedAfter === 1) {
      assert.equal(attempt.dispatchStartedAt, null)
      await assert.rejects(buy(), /unavailable/)
      departureState = "TRANSFERRED"
      attempt.state = "VOIDED"
      await assert.rejects(buy(), /unavailable/)
      assert.deepEqual(createKeys, [])
    } else {
      assert.ok(attempt.dispatchStartedAt instanceof Date)
      assert.equal(await buy(), null)
      assert.deepEqual(createKeys, [])
      // The crashed first dispatcher cannot void after its exclusive window has expired.
      attempt.dispatchStartedAt = new Date(Date.now() - 31_000)
      assert.equal(await buy(), url)
      assert.deepEqual(createKeys, ["appointment_checkout_" + attemptId])
      departureState = "TRANSFERRED"
      await assert.rejects(buy(), /unavailable/)
    }
  }
})

test("a timeout after Stripe creates Checkout replays the original request and rechecks the session", async () => {
  const seller = { sellerName: "Public Seller", statementDescriptor: "PUBLIC SELLER" }
  const payment = { appointmentId: "appointment_fixture", merchantAccountId: "acct_synthetic",
    livemode: false, amountCents: 10700, currency: "usd", paymentIntentId: null, paidAt: null }
  let attempt = {
    id: attemptId, appointmentId: payment.appointmentId, sessionId: null, sequence: 1, state: "RESERVED", payment,
    returnUrl: "https://atmoshaper.example/calendar/appointment-payments", dispatchStartedAt: null, createdAt: new Date(), ...seller,
  }
  const merchant = { id: "merchant_fixture", practiceId: "practice_fixture", accountId: "acct_synthetic", livemode: false,
    sellerConfirmedById: "owner_fixture", sellerIdentityKey: stripeSellerIdentityKey("acct_synthetic", seller) }
  const db = {
    $transaction: (run) => run(db),
    $queryRaw: async () => [],
    practiceMembership: { findFirst: async () => ({ id: "owner-membership" }) },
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
    "server-only": {}, "@/lib/calendar-location-permissions": calendarPermissions, "@/lib/prisma": { prisma: db },
    "./stripe-appointment-checkout": checkout,
    "./stripe-appointment-provider": {
      APPOINTMENT_PAYMENT_PATH: "/calendar/appointment-payments",
      stripeHostedUrl: (url) => url,
      stripeSellerIdentityKey,
      verifyStripeMerchant: async () => ({ state: "READY", seller }),
    },
  })
  const calls = []
  const dispatches = new Map()
  const cached = { ...openSession, url: "https://checkout.stripe.com/c/pay/cs_test_synthetic" }
  const mockStripe = { checkout: { sessions: {
    create: async (params, options) => {
      calls.push(["create", options])
      const prior = dispatches.get(options.idempotencyKey)
      if (prior) {
        assert.deepEqual(params, prior)
        return cached
      }
      // The processor made a session before the caller lost the response.
      dispatches.set(options.idempotencyKey, structuredClone(params))
      throw new Error("Stripe response timed out")
    },
    retrieve: async (id, _params, options) => {
      calls.push(["retrieve", id, options])
      return { ...cached, status: "expired", url: null }
    },
  } } }
  const buy = () => startAppointmentCheckout("buyer_fixture", payment.appointmentId, {
    merchantRef: merchant.id, ...seller, sellerIdentityKey: merchant.sellerIdentityKey, amountCents: 10700,
  }, { stripe: mockStripe, livemode: false, origin: "https://atmoshaper.example" })
  await assert.rejects(buy(), /Stripe response timed out/)
  assert.equal(attempt.state, "RESERVED")
  assert.equal(attempt.sessionId, null)
  assert.ok(attempt.dispatchStartedAt instanceof Date)
  assert.equal(attempt.firstDispatchToken, null)
  assert.equal(attempt.sequence, 1)
  assert.equal(await buy(), null)
  assert.equal(dispatches.size, 1)
  assert.equal(attempt.state, "EXPIRED")
  assert.deepEqual(calls, [
    ["create", { stripeAccount: "acct_synthetic", idempotencyKey: "appointment_checkout_" + attemptId }],
    ["create", { stripeAccount: "acct_synthetic", idempotencyKey: "appointment_checkout_" + attemptId }],
    ["retrieve", openSession.id, { stripeAccount: "acct_synthetic" }],
  ])
})
