import assert from "node:assert/strict"
import test from "node:test"
import { buildEntitlements, FEATURE_KEYS, resolveMembershipPricingMode } from "../lib/membership.js"

const now = new Date("2026-12-01T12:00:00Z")
const periodEnd = new Date("2027-01-01T12:00:00Z")
const background = { membershipLevel: "BACKGROUNDS", status: "active", currentPeriodEnd: periodEnd }

test("a background subscription grants the premium feature without granting Supporter or practice features", () => {
  const result = buildEntitlements({ subscriptions: [background], now })
  assert.deepEqual(result.features, ["calendar_basic_scheduling", FEATURE_KEYS.premiumBackgrounds])
  assert.equal(result.paidLevel, null)
  assert.equal(resolveMembershipPricingMode({ signedIn: true, subscriptions: [background] }), "checkout")
})

test("a failed or canceled background renewal removes only the background subscription's coverage", () => {
  const supporter = { membershipLevel: "SUPPORTER", status: "active", currentPeriodEnd: periodEnd }
  const premium = (subscriptions) => buildEntitlements({ subscriptions, now }).featureAccess.find(
    (feature) => feature.featureKey === FEATURE_KEYS.premiumBackgrounds,
  )
  assert.deepEqual(premium([supporter, background]).sources, [
    { source: "membership", expiresAt: periodEnd.toISOString() },
    { source: "background_subscription", expiresAt: periodEnd.toISOString() },
  ])
  for (const status of ["past_due", "unpaid", "canceled"]) {
    assert.equal(premium([{ ...background, status }]), undefined)
    assert.deepEqual(premium([supporter, { ...background, status }]).sources, [
      { source: "membership", expiresAt: periodEnd.toISOString() },
    ])
  }
  assert.equal(premium([{ ...background, currentPeriodEnd: now }]), undefined)
  assert.equal(premium([{ ...background, currentPeriodEnd: null }]), undefined)
})

test("background Checkout warns covered users before consent or processor work and binds redirects to the signed-in account", async () => {
  const { createBackgroundSubscriptionHandlers } = await import("../lib/background-subscription/handlers.ts")
  const { checkout, portal } = createBackgroundSubscriptionHandlers({
    getSiteUrl: () => "https://example.com",
    getVerifiedUserId: async () => "user-from-session",
    checkoutAvailable: () => true,
    loadPurchaseState: async (userId) => {
      assert.equal(userId, "user-from-session")
      return "covered"
    },
    recordConsent: async () => assert.fail("covered customers should not record purchase consent"),
    startCheckout: async () => assert.fail("covered customers should never open Checkout"),
    openPortal: async (userId) => {
      assert.equal(userId, "user-from-session")
      return "https://billing.example.com/portal"
    },
  })
  const form = (path, origin = "https://example.com") => new Request(`https://example.com/${path}`, {
    method: "POST",
    headers: { origin },
    body: new URLSearchParams({ userId: "other-user", priceId: "price_client_supplied" }),
  })
  assert.equal(new URL((await checkout(form("checkout"))).headers.get("location")).searchParams.get("backgroundBilling"), "covered")
  assert.equal(new URL((await checkout(form("checkout", "https://elsewhere.example"))).headers.get("location")).searchParams.get("backgroundBilling"), "invalid")
  assert.equal((await portal(form("portal"))).headers.get("location"), "https://billing.example.com/portal")
})

const syntheticOffer = { priceId: "price_background_fixture", taxCode: "txcd_12345678" }
const checkoutInput = {
  userId: "user_background_fixture",
  customerId: "cus_background_fixture",
  offer: syntheticOffer,
  successUrl: "https://example.com/account?backgroundBilling=pending",
  cancelUrl: "https://example.com/account?backgroundBilling=cancelled",
}

function stripeCheckoutFixture() {
  const attempts = new Map()
  const subscriptions = []
  const sessions = []
  let creates = 0
  const stripe = {
    prices: { retrieve: async (id) => ({
      id, active: true, type: "recurring", recurring: { usage_type: "licensed" },
      billing_scheme: "per_unit", unit_amount: 321, product: { active: true, tax_code: syntheticOffer.taxCode, metadata: { purpose: "background_subscription" } },
    }) },
    subscriptions: { list: async () => ({ data: [...subscriptions], has_more: false }) },
    checkout: { sessions: {
      list: async () => ({ data: [...sessions] }),
      retrieve: async (id) => sessions.find((row) => row.id === id),
      create: async (payload, { idempotencyKey }) => {
        assert.equal(payload.mode, "subscription")
        assert.deepEqual(payload.automatic_tax, { enabled: true })
        assert.deepEqual(payload.line_items, [{ price: syntheticOffer.priceId, quantity: 1 }])
        assert.deepEqual(payload.subscription_data.metadata, payload.metadata)
        if (attempts.has(idempotencyKey)) return attempts.get(idempotencyKey)
        const id = `cs_fixture_${++creates}`
        const row = { ...payload, id, status: "open", url: `https://checkout.example.com/${id}` }
        attempts.set(idempotencyKey, row)
        sessions.unshift(row)
        return row
      },
    } },
  }
  return { stripe, attempts, subscriptions, sessions }
}

test("parallel Checkout requests converge on one payable session and reuse it after a lost response", async () => {
  const { startStripeBackgroundCheckout } = await import("../lib/background-subscription/stripe.ts")
  const { stripe, attempts, sessions } = stripeCheckoutFixture()
  const [first, second] = await Promise.all([
    startStripeBackgroundCheckout(stripe, checkoutInput),
    startStripeBackgroundCheckout(stripe, checkoutInput),
  ])
  assert.equal(first.kind, "checkout")
  assert.deepEqual(second, first)
  assert.equal(attempts.size, 1)
  assert.deepEqual(await startStripeBackgroundCheckout(stripe, checkoutInput), first)
  sessions[0].status = "expired"
  const next = await startStripeBackgroundCheckout(stripe, checkoutInput)
  assert.equal(next.kind, "checkout")
  assert.notEqual(next.url, first.url)
  assert.equal(attempts.size, 2)
})

test("provider evidence blocks a second subscription while local renewal status is stale", async () => {
  const { startStripeBackgroundCheckout } = await import("../lib/background-subscription/stripe.ts")
  const { stripe, attempts, subscriptions, sessions } = stripeCheckoutFixture()
  await startStripeBackgroundCheckout(stripe, checkoutInput)
  sessions[0].status = "complete"
  sessions[0].subscription = "sub_fixture"
  assert.deepEqual(await startStripeBackgroundCheckout(stripe, checkoutInput), { kind: "manage" })
  subscriptions.push({ id: "sub_fixture", status: "past_due" })
  assert.deepEqual(await startStripeBackgroundCheckout(stripe, checkoutInput), { kind: "manage" })
  assert.equal(attempts.size, 1)
  subscriptions[0].status = "canceled"
  assert.equal((await startStripeBackgroundCheckout(stripe, checkoutInput)).kind, "checkout")
  assert.equal(attempts.size, 2)
})

test("the Portal needs cancellation, payment recovery and invoices while plan changes remain disabled", async () => {
  const { verifyBackgroundPortal } = await import("../lib/background-subscription/stripe.ts")
  const features = {
    invoice_history: { enabled: true },
    payment_method_update: { enabled: true },
    subscription_cancel: { enabled: true, mode: "at_period_end" },
    subscription_update: { enabled: false },
  }
  const stripe = { billingPortal: { configurations: { retrieve: async (id) => ({ id, active: true, features }) } } }
  await verifyBackgroundPortal(stripe, "bpc_background_fixture")
  features.subscription_update.enabled = true
  await assert.rejects(verifyBackgroundPortal(stripe, "bpc_background_fixture"), /settings are unavailable/)
})

test("the standalone offer remains closed until its independent Price and tax approvals are configured", async () => {
  const { backgroundSubscriptionConfig } = await import("../lib/background-subscription/config.ts")
  const env = {
    BACKGROUND_SUBSCRIPTION_CHECKOUT_ENABLED: "true", BACKGROUND_SUBSCRIPTION_STRIPE_PORTAL_ID: "bpc_fixture",
    BACKGROUND_SUBSCRIPTION_STRIPE_PRICE_ID: syntheticOffer.priceId, BACKGROUND_SUBSCRIPTION_STRIPE_TAX_CODE: syntheticOffer.taxCode,
    STRIPE_SECRET_KEY: "sk_test_synthetic", STRIPE_WEBHOOK_SECRET: "whsec_synthetic",
  }
  assert.deepEqual(backgroundSubscriptionConfig({}), { checkout: null, portal: null })
  assert.deepEqual(backgroundSubscriptionConfig(env), { checkout: null, portal: "bpc_fixture" })
  env.BACKGROUND_SUBSCRIPTION_TAX_REVIEWED = "true"
  assert.deepEqual(backgroundSubscriptionConfig(env), { checkout: syntheticOffer, portal: "bpc_fixture" })
})

test("an eligible verified account reaches background Checkout only after consent", async () => {
  const { createBackgroundSubscriptionHandlers } = await import("../lib/background-subscription/handlers.ts")
  const actions = []
  let signedIn = false
  let accepted = false
  const { checkout } = createBackgroundSubscriptionHandlers({
    getSiteUrl: () => "https://example.com",
    getVerifiedUserId: async () => signedIn ? "verified-account" : null,
    checkoutAvailable: () => true,
    loadPurchaseState: async (userId) => { actions.push(["access", userId]); return "eligible" },
    recordConsent: async (userId) => { actions.push(["consent", userId]); return accepted },
    startCheckout: async (userId, returnUrl) => {
      actions.push(["checkout", userId, returnUrl])
      return { kind: "checkout", url: "https://checkout.example.com/subscribe" }
    },
    openPortal: async () => assert.fail("a new buyer needs Checkout"),
  })
  const request = () => new Request("https://example.com/checkout", {
    method: "POST", headers: { origin: "https://example.com" }, body: new URLSearchParams(),
  })
  const notice = (response) => new URL(response.headers.get("location")).searchParams.get("backgroundBilling")
  assert.equal(notice(await checkout(request())), "verify-account")
  assert.deepEqual(actions, [])
  signedIn = true
  assert.equal(notice(await checkout(request())), "terms-required")
  assert.deepEqual(actions, [["access", "verified-account"], ["consent", "verified-account"]])
  accepted = true
  assert.equal((await checkout(request())).headers.get("location"), "https://checkout.example.com/subscribe")
  assert.deepEqual(actions.slice(-3), [
    ["access", "verified-account"], ["consent", "verified-account"],
    ["checkout", "verified-account", "https://example.com/account?tab=orders-invoices"],
  ])
})

test("the account purchase surface explains included access and keeps background billing manageable when grants overlap", async () => {
  const { readFileSync } = await import("node:fs")
  const { createCompiledModuleLoader, elementText, findElements, passThroughElement, createElement, renderFunctionComponents } =
    await import("./helpers/compiled-module.mjs")
  const { getLegalDocumentByKey, legalDocumentAcceptanceId } = await import("../lib/legal-documents.js")
  const { BACKGROUND_SUBSCRIPTION_LEVEL } = await import("../lib/membership.js")
  const { isTerminalBackgroundSubscription } = await import("../lib/background-subscription/stripe.ts")
  const path = "../components/account/BackgroundSubscriptionPanel.tsx"
  const div = passThroughElement("div")
  const { BackgroundSubscriptionPanel } = createCompiledModuleLoader(import.meta.url)(
    readFileSync(new URL(path, import.meta.url), "utf8"),
    path,
    {
      "react/jsx-runtime": { Fragment: Symbol(), jsx: createElement, jsxs: createElement },
      "next/link": { default: passThroughElement("a") },
      "@/components/ui/button": { Button: passThroughElement("button") },
      "@/components/ui/card": { Card: div, CardContent: div, CardDescription: div, CardHeader: div, CardTitle: div },
      "@/lib/legal-documents": { getLegalDocumentByKey, legalDocumentAcceptanceId },
      "@/lib/membership": { BACKGROUND_SUBSCRIPTION_LEVEL, FEATURE_KEYS },
      "@/lib/background-subscription/stripe": { isTerminalBackgroundSubscription },
      "@/lib/background-subscription/config": { backgroundSubscriptionConfig: () => ({ checkout: syntheticOffer, portal: "bpc_fixture" }) },
    },
  )
  const render = (subscriptions, verified = true) => renderFunctionComponents(BackgroundSubscriptionPanel({
    verified,
    summary: { subscriptions, entitlements: buildEntitlements({ subscriptions, now }) },
  }))
  const formActions = (element) => findElements(element, (child) => child.type === "form").map((form) => form.props.action)
  assert.deepEqual(formActions(render([])), ["/api/billing/background-subscription/checkout"])
  assert.deepEqual(formActions(render([], false)), [])
  const supporter = { membershipLevel: "SUPPORTER", status: "active", currentPeriodEnd: periodEnd }
  const included = render([supporter])
  assert.match(elementText(included), /already includes premium background access/i)
  assert.deepEqual(formActions(included), [])
  const overlap = render([supporter, { ...background, cancelAtPeriodEnd: true }])
  assert.match(elementText(overlap), /scheduled to end through 2027-01-01/i)
  assert.match(elementText(overlap), /already includes premium background access/i)
  assert.deepEqual(formActions(overlap), ["/api/billing/background-subscription/portal"])
})

test("standalone offline use ends at the verified paid-through boundary", async () => {
  const { offlinePremiumUntil } = await import("../lib/offline-background-access.js")
  const featureAccess = buildEntitlements({ subscriptions: [background], now }).featureAccess
  assert.equal(offlinePremiumUntil(featureAccess, now.getTime()), periodEnd.getTime())
  assert.equal(offlinePremiumUntil(featureAccess, periodEnd.getTime()), null)
})
