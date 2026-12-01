import assert from "node:assert/strict"
import { createHmac, randomBytes } from "node:crypto"
import { readFile } from "node:fs/promises"
import { describe, it } from "node:test"
import { resolveBackgroundAccessForUser } from "../lib/commerce/background-access.ts"
import { resolveCommerceProduct } from "../lib/commerce/catalog.ts"
import { fulfillBackgroundPurchase } from "../lib/commerce/fulfillment-service.ts"
import {
  BACKGROUND_PURCHASE_PURPOSE,
  classifyStripeCheckoutSessionPurpose,
  verifyStripeWebhookSignature,
} from "../lib/stripe-billing.js"
import * as webhookContract from "../lib/stripe-webhook-contract.js"
import { createCompiledModuleLoader } from "./helpers/compiled-module.mjs"

const clone = globalThis.structuredClone

function orderItem(id, productKey, overrides = {}) {
  return {
    id,
    orderId: "order_1",
    userId: "user_1",
    productType: "background",
    productKey,
    displayName: productKey === "aurora" ? "Aurora" : "Vortex",
    unitPriceCents: 100,
    quantity: 1,
    allocatedTaxCents: 0,
    lineTotalCents: 100,
    currency: "usd",
    fulfillmentAdapterVersion: "background-v1",
    fulfillmentStatus: "PENDING",
    fulfilledAt: null,
    ...overrides,
  }
}

function initialState() {
  return {
    subscriptions: [],
    order: {
      id: "order_1",
      userId: "user_1",
      status: "AWAITING_PAYMENT",
      fulfillmentStatus: "PENDING",
      currency: "usd",
      subtotalCents: 200,
      taxCents: 0,
      totalCents: 200,
      stripeCheckoutSessionId: null,
      reservationExpiresAt: new Date("2026-07-21T15:30:00.000Z"),
      purchaseCountry: "US",
      fulfillmentStartedAt: null,
      fulfilledAt: null,
      failureCode: null,
      items: [orderItem("item_1", "aurora"), orderItem("item_2", "vortex")],
    },
    stripeCustomer: { userId: "user_1", stripeCustomerId: "cus_1" },
    payments: [],
    ownerships: [],
    receipts: [],
    cart: { id: "cart_1", userId: "user_1" },
    cartItems: [
      { id: "cart_item_1", cartId: "cart_1", productType: "background", productKey: "aurora" },
      { id: "cart_item_2", cartId: "cart_1", productType: "background", productKey: "vortex" },
    ],
    events: [],
  }
}

function matchesValue(actual, expected) {
  if (expected && typeof expected === "object" && !Array.isArray(expected)) {
    if ("in" in expected) return expected.in.includes(actual)
    if ("notIn" in expected) return !expected.notIn.includes(actual)
  }
  return actual === expected
}

function createPrismaDouble(seed = initialState()) {
  const state = clone(seed)
  const tx = {
    user: {
      findUnique: async ({ where }) => where.id === state.order.userId
        ? { emailVerified: new Date(), roles: [] }
        : null,
    },
    membershipSubscription: {
      findMany: async ({ where }) => where.userId === state.order.userId ? clone(state.subscriptions) : [],
    },
    studentAccess: { findUnique: async () => null },
    temporaryFeatureGrant: { findMany: async () => [] },
    backgroundCreditWallet: { findUnique: async () => null },
    commerceWebhookReceipt: {
      findUnique: async ({ where }) => state.receipts.find((receipt) => (
        receipt.provider === where.provider_providerEventId.provider
        && receipt.providerEventId === where.provider_providerEventId.providerEventId
      )) ?? null,
      create: async ({ data }) => {
        if (state.receipts.some((receipt) => (
          receipt.provider === data.provider && receipt.providerEventId === data.providerEventId
        ))) {
          throw Object.assign(new Error("duplicate receipt"), {
            code: "P2002",
            meta: { modelName: "CommerceWebhookReceipt", target: ["provider", "providerEventId"] },
          })
        }
        const receipt = { id: "receipt_" + (state.receipts.length + 1), ...clone(data) }
        state.receipts.push(receipt)
        return receipt
      },
      update: async ({ where, data }) => {
        const receipt = state.receipts.find((candidate) => candidate.id === where.id)
        Object.assign(receipt, clone(data))
        return receipt
      },
    },
    commerceOrder: {
      findFirst: async () => null,
      findUnique: async ({ where }) => {
        if (where.id && where.id !== state.order?.id) return null
        return state.order ? clone(state.order) : null
      },
      updateMany: async ({ where, data }) => {
        if (!state.order || (where.id && where.id !== state.order.id)) return { count: 0 }
        for (const [key, expected] of Object.entries(where)) {
          if (key === "id") continue
          if (!matchesValue(state.order[key], expected)) return { count: 0 }
        }
        if (state.loseNextOrderTransition) {
          state.loseNextOrderTransition = false
          state.order.status = "PAID"
          state.order.fulfillmentStatus = "FULFILLED"
          return { count: 0 }
        }
        Object.assign(state.order, clone(data))
        return { count: 1 }
      },
    },
    stripeCustomer: {
      findUnique: async ({ where }) => (
        where.userId === state.stripeCustomer?.userId ? clone(state.stripeCustomer) : null
      ),
    },
    commercePayment: {
      upsert: async ({ where, create, update }) => {
        const index = state.payments.findIndex((payment) => (
          payment.stripePaymentIntentId === where.stripePaymentIntentId
        ))
        if (index >= 0) {
          Object.assign(state.payments[index], clone(update))
          return clone(state.payments[index])
        }
        const payment = { id: "payment_" + (state.payments.length + 1), ...clone(create) }
        state.payments.push(payment)
        return clone(payment)
      },
    },
    backgroundOwnership: {
      findUnique: async ({ where: { userId_backgroundKey: key } }) => clone(
        state.ownerships.find((row) => row.userId === key.userId && row.backgroundKey === key.backgroundKey) ?? null,
      ),
      findMany: async ({ where }) => state.ownerships.filter((ownership) => (
        ownership.userId === where.userId
        && where.backgroundKey.in.includes(ownership.backgroundKey)
      )).map((ownership) => clone(ownership)),
      createMany: async ({ data }) => {
        state.ownerships.push(...data.map((ownership, index) => ({
          id: "ownership_" + (state.ownerships.length + index + 1),
          ...clone(ownership),
        })))
        return { count: data.length }
      },
    },
    commerceOrderItem: {
      findFirst: async ({ where }) => clone(state.order?.items.find((item) => (
        item.userId === where.userId && item.productType === where.productType
        && item.collectionAccessStatus === where.collectionAccessStatus
        && item.collectionBackgroundKeys?.includes(where.collectionBackgroundKeys.has)
      )) ?? null),
      updateMany: async ({ where, data }) => {
        let count = 0
        for (const item of state.order?.items ?? []) {
          if (where.orderId && item.orderId !== where.orderId) continue
          if (typeof where.id === "string" && item.id !== where.id) continue
          if (where.id?.in && !where.id.in.includes(item.id)) continue
          if (where.fulfillmentStatus && !matchesValue(item.fulfillmentStatus, where.fulfillmentStatus)) continue
          if (
            where.allocatedTaxCents !== undefined
            && !matchesValue(item.allocatedTaxCents, where.allocatedTaxCents)
          ) continue
          if (
            where.lineTotalCents !== undefined
            && !matchesValue(item.lineTotalCents, where.lineTotalCents)
          ) continue
          Object.assign(item, clone(data))
          count += 1
        }
        return { count }
      },
    },
    commerceCart: {
      findUnique: async ({ where }) => (
        where.userId === state.cart?.userId ? clone(state.cart) : null
      ),
    },
    commerceCartItem: {
      deleteMany: async ({ where }) => {
        const before = state.cartItems.length
        state.cartItems = state.cartItems.filter((item) => !(
          item.cartId === where.cartId
          && where.OR.some((key) => (
            item.productType === key.productType && item.productKey === key.productKey
          ))
        ))
        return { count: before - state.cartItems.length }
      },
    },
    commerceEvent: {
      create: async ({ data }) => {
        const event = { id: "commerce_event_" + (state.events.length + 1), ...clone(data) }
        state.events.push(event)
        return event
      },
    },
  }

  return {
    state,
    prismaClient: {
      $transaction: async (callback) => {
        const snapshot = clone(state)
        try {
          return await callback(tx)
        } catch (error) {
          for (const key of Object.keys(state)) delete state[key]
          Object.assign(state, snapshot)
          throw error
        }
      },
    },
  }
}

function lineItem(productKey, displayName) {
  return {
    id: "li_" + productKey,
    object: "item",
    amount_discount: 0,
    amount_subtotal: 100,
    amount_tax: 0,
    amount_total: 100,
    currency: "usd",
    description: displayName,
    quantity: 1,
    price: {
      id: "price_" + productKey,
      object: "price",
      active: true,
      currency: "usd",
      unit_amount: 100,
      product: {
        id: "prod_" + productKey,
        object: "product",
        active: true,
        name: displayName,
        tax_code: "txcd_10000000",
        metadata: { productType: "background", productKey, taxCode: "txcd_10000000" },
      },
      tax_behavior: "exclusive",
    },
  }
}

function paidSession(overrides = {}) {
  const metadata = {
    purpose: "background_purchase",
    orderId: "order_1",
    userId: "user_1",
    schemaVersion: "2",
    taxMode: "stripe",
    taxCode: "txcd_10000000",
    taxBehavior: "exclusive",
  }
  return {
    id: "cs_1",
    object: "checkout.session",
    created: 1784646000,
    mode: "payment",
    status: "complete",
    payment_status: "paid",
    automatic_tax: { enabled: true, status: "complete" },
    customer: "cus_1",
    customer_details: {
      address: { country: "US" },
      email: "buyer@example.test",
      name: "Buyer",
    },
    currency: "usd",
    amount_subtotal: 200,
    amount_total: 200,
    total_details: { amount_discount: 0, amount_shipping: 0, amount_tax: 0 },
    payment_intent: {
      id: "pi_1",
      object: "payment_intent",
      status: "succeeded",
      amount: 200,
      amount_received: 200,
      currency: "usd",
      customer: "cus_1",
      metadata,
    },
    metadata,
    line_items: {
      object: "list",
      data: [lineItem("aurora", "Aurora"), lineItem("vortex", "Vortex")],
      has_more: false,
      url: "/v1/checkout/sessions/cs_1/line_items",
    },
    ...overrides,
  }
}

async function fulfill(prismaClient, eventId, session = paidSession(), eventType = "checkout.session.completed") {
  return fulfillBackgroundPurchase({
    prismaClient,
    eventId,
    eventType,
    eventCreatedAt: new Date("2026-07-21T15:00:00.000Z"),
    session,
  })
}

/** Keeps signature verification and fulfillment real while serving one fictional Stripe session. */
async function createSignedCheckoutFixture(prismaClient, session) {
  const secret = randomBytes(32).toString("hex")
  const routePath = "../app/api/billing/webhook/route.ts"
  const source = await readFile(new URL(routePath, import.meta.url), "utf8")
  const load = createCompiledModuleLoader(import.meta.url)
  const retrievals = []
  const { POST } = load(source, routePath, {
    "next/server": { NextResponse: Response },
    "@/lib/stripe-billing": {
      BACKGROUND_PURCHASE_PURPOSE,
      classifyStripeCheckoutSessionPurpose,
      getStripeWebhookSecret: () => secret,
      verifyStripeWebhookSignature,
      retrieveBackgroundPurchaseCheckoutSessionForFulfillment: async (id) => {
        retrievals.push(id)
        return session
      },
    },
    "@/lib/account-surface-data": { clearAccountSurfaceDataCache() {} },
    "@/lib/commerce/fulfillment-service": { fulfillBackgroundPurchase },
    "@/lib/commerce/reversal-service": {},
    "@/lib/membership-webhook-service": {},
    "@/lib/background-subscription/webhook": await import("../lib/background-subscription/webhook.ts"),
    "@/lib/supporter-sponsorship/payment": await import("../lib/supporter-sponsorship/payment.ts"),
    "@/lib/supporter-sponsorship/settlement": {},
    "@/lib/sidebar-calendar-context": {},
    "@/lib/prisma": { prisma: prismaClient },
    "@/lib/safe-error-code": {},
    "@/lib/stripe-webhook-contract": webhookContract,
  })
  const body = JSON.stringify({
    id: "evt_individual_background_purchase",
    type: "checkout.session.completed",
    created: session.created,
    data: { object: { id: session.id, mode: "payment", metadata: session.metadata } },
  })
  return {
    retrievals,
    deliver({ tamper = false } = {}) {
      const timestamp = Math.floor(Date.now() / 1000)
      const signature = createHmac("sha256", secret).update(`${timestamp}.${body}`).digest("hex")
      return POST(new Request("https://example.invalid/api/billing/webhook", {
        method: "POST",
        headers: { "stripe-signature": `t=${timestamp},v1=${signature}` },
        body: tamper ? `${body} ` : body,
      }))
    },
  }
}

describe("background purchase fulfillment", () => {
  it("grants the frozen collection through a signed paid checkout once, including an already owned item", async () => {
    const revision = "a".repeat(64)
    const key = "permanent-background-collection"
    const label = "Permanent background collection"
    const seed = initialState()
    seed.order.items = [orderItem("item_collection", key, {
      productType: "background_collection",
      displayName: label,
      unitPriceCents: 1500,
      lineTotalCents: 1500,
      fulfillmentAdapterVersion: "background-collection-v1",
      collectionOfferRevision: revision,
      collectionBackgroundKeys: ["massage-lab-aurora", "massage-lab-dotted-glow"],
      collectionAccessStatus: null,
    })]
    seed.order.subtotalCents = seed.order.totalCents = 1500
    seed.ownerships.push({ userId: "user_1", backgroundKey: "massage-lab-aurora", source: "PURCHASE", status: "ACTIVE" })
    const line = lineItem(key, label)
    line.amount_subtotal = line.amount_total = line.price.unit_amount = 1500
    Object.assign(line.price.product.metadata, { productType: "background_collection", collectionOfferRevision: revision })
    const session = paidSession({ amount_subtotal: 1500, amount_total: 1500 })
    session.payment_intent.amount = session.payment_intent.amount_received = 1500
    session.line_items.data = [line]
    const { prismaClient, state } = createPrismaDouble(seed)
    const fixture = await createSignedCheckoutFixture(prismaClient, session)
    const access = (backgroundId) => resolveBackgroundAccessForUser({ prismaClient, userId: "user_1", backgroundId })

    assert.equal((await fixture.deliver({ tamper: true })).status, 400)
    assert.equal((await access("massage-lab-dotted-glow")).canUse, false)
    assert.equal((await fixture.deliver()).status, 200)
    assert.equal((await fixture.deliver()).status, 200)
    assert.equal((await access("massage-lab-dotted-glow")).isPermanentlyOwned, true)
    assert.equal((await access("massage-lab-photon-beam")).canUse, false)
    assert.equal(state.ownerships.length, 1)
    assert.equal(state.receipts.length, 1)
    assert.equal(state.events.filter(({ eventType }) => eventType === "BACKGROUND_PURCHASE_FULFILLED").length, 1)
  })
  it("keeps one individually purchased background after Supporter lapses", async () => {
    const purchased = resolveCommerceProduct("background", "massage-lab-aurora")
    const includedOnly = resolveCommerceProduct("background", "massage-lab-dotted-glow")
    const seed = initialState()
    seed.order.items = [orderItem("item_1", purchased.productKey, { displayName: purchased.displayName })]
    seed.order.subtotalCents = 100
    seed.order.totalCents = 100
    seed.cartItems = [{ ...seed.cartItems[0], productKey: purchased.productKey }]
    seed.subscriptions = [{ status: "active", membershipLevel: "SUPPORTER", currentPeriodEnd: new Date("2099-01-01") }]
    const { prismaClient, state } = createPrismaDouble(seed)
    const access = (backgroundId) => resolveBackgroundAccessForUser({
      prismaClient, userId: seed.order.userId, backgroundId,
    })
    const before = await access(purchased.productKey)
    assert.equal(before.accessSource, "subscription")
    assert.equal(before.isPermanentlyOwned, false)
    assert.equal(before.purchaseEligibility.eligible, true)

    const session = paidSession({ amount_subtotal: 100, amount_total: 100 })
    session.line_items.data = [lineItem(purchased.productKey, purchased.displayName)]
    session.payment_intent.amount = 100
    session.payment_intent.amount_received = 100
    const webhook = await createSignedCheckoutFixture(prismaClient, session)

    assert.equal((await webhook.deliver({ tamper: true })).status, 400)
    assert.deepEqual(webhook.retrievals, [])
    assert.equal((await access(purchased.productKey)).isPermanentlyOwned, false)

    assert.equal((await webhook.deliver()).status, 200)
    assert.equal((await access(purchased.productKey)).accessSource, "ownership")
    assert.equal((await webhook.deliver()).status, 200)

    state.subscriptions[0].currentPeriodEnd = new Date("2000-01-01")
    const after = await access(purchased.productKey)
    assert.equal(after.isPermanentlyOwned, true)
    assert.equal(after.accessSource, "ownership")
    assert.equal(after.canUse, true)
    assert.equal(after.canCustomizeColors, true)
    assert.equal(after.purchaseEligibility.eligible, false)
    assert.equal((await access(includedOnly.productKey)).canUse, false)
    assert.deepEqual(state.ownerships.map((row) => [row.backgroundKey, row.source]), [
      [purchased.productKey, "PURCHASE"],
    ])
    assert.equal(state.order.status, "PAID")
    assert.equal(state.order.items[0].unitPriceCents, 100)
    assert.equal(state.payments.length, 1)
    assert.equal(state.receipts.length, 1)
  })

  it("atomically binds and fulfills a valid paid session", async () => {
    const { prismaClient, state } = createPrismaDouble()

    const result = await fulfill(prismaClient, "evt_paid")

    assert.deepEqual(result, { orderId: "order_1", userId: "user_1", status: "FULFILLED", changed: true })
    assert.equal(state.order.stripeCheckoutSessionId, "cs_1")
    assert.equal(state.order.status, "PAID")
    assert.equal(state.order.fulfillmentStatus, "FULFILLED")
    assert.deepEqual(state.order.items.map((item) => item.fulfillmentStatus), ["FULFILLED", "FULFILLED"])
    assert.deepEqual(state.ownerships.map((ownership) => [ownership.backgroundKey, ownership.source]), [
      ["aurora", "PURCHASE"],
      ["vortex", "PURCHASE"],
    ])
    assert.deepEqual(state.payments.map((payment) => payment.status), ["SUCCEEDED"])
    assert.equal(state.receipts.length, 1)
    assert.equal(state.receipts[0].processedAt instanceof Date, true)
    assert.deepEqual(state.cartItems, [])
  })

  it("atomically snapshots nonzero Stripe Tax totals before paid fulfillment", async () => {
    const { prismaClient, state } = createPrismaDouble()
    const session = paidSession()
    session.line_items.data[0].amount_tax = 8
    session.line_items.data[0].amount_total = 108
    session.line_items.data[1].amount_tax = 7
    session.line_items.data[1].amount_total = 107
    session.total_details.amount_tax = 15
    session.amount_total = 215
    session.payment_intent.amount = 215
    session.payment_intent.amount_received = 215

    const result = await fulfill(prismaClient, "evt_taxed", session)

    assert.equal(result.status, "FULFILLED")
    assert.equal(state.order.taxCents, 15)
    assert.equal(state.order.totalCents, 215)
    assert.deepEqual(
      state.order.items.map((item) => [item.allocatedTaxCents, item.lineTotalCents]),
      [[8, 108], [7, 107]],
    )
    assert.equal(state.payments[0].amountCents, 215)
    assert.equal(
      state.events.filter((event) => event.eventType === "BACKGROUND_ORDER_TAX_RECONCILED").length,
      1,
    )
  })

  for (const [name, change] of [
    ["disabled automatic tax", (session) => { session.automatic_tax.enabled = false }],
    ["incomplete automatic tax", (session) => { session.automatic_tax.status = "requires_location_inputs" }],
    ["changed product tax code", (session) => { session.line_items.data[0].price.product.tax_code = "txcd_other" }],
    ["legacy but internally consistent tax code", (session) => {
      session.metadata.taxCode = "txcd_10202003"
      session.payment_intent.metadata.taxCode = "txcd_10202003"
      for (const item of session.line_items.data) {
        item.price.product.tax_code = "txcd_10202003"
        item.price.product.metadata.taxCode = "txcd_10202003"
      }
    }],
    ["unsupported discount", (session) => { session.total_details.amount_discount = 1 }],
  ]) {
    it("requires review without ownership for " + name, async () => {
      const { prismaClient, state } = createPrismaDouble()
      const session = paidSession()
      change(session)

      const result = await fulfill(prismaClient, "evt_tax_" + name.replaceAll(" ", "_"), session)

      assert.equal(result.status, "REVIEW_REQUIRED")
      assert.equal(state.order.status, "REVIEW_REQUIRED")
      assert.equal(state.order.taxCents, 0)
      assert.equal(state.ownerships.length, 0)
    })
  }

  it("returns the committed result for repeated event delivery", async () => {
    const { prismaClient, state } = createPrismaDouble()

    await fulfill(prismaClient, "evt_paid")
    const before = clone(state)
    const result = await fulfill(prismaClient, "evt_paid")

    assert.equal(result.status, "FULFILLED")
    assert.equal(result.changed, false)
    assert.deepEqual(state, before)
  })

  it("records a second receipt without duplicating fulfillment for the same session", async () => {
    const { prismaClient, state } = createPrismaDouble()

    await fulfill(prismaClient, "evt_paid_1")
    const result = await fulfill(prismaClient, "evt_paid_2")

    assert.equal(result.changed, false)
    assert.equal(state.receipts.length, 2)
    assert.equal(state.ownerships.length, 2)
    assert.equal(state.events.filter((event) => event.eventType === "BACKGROUND_PURCHASE_FULFILLED").length, 1)
  })

  it("does not let late failed or expired events regress a paid fulfilled order", async () => {
    const { prismaClient, state } = createPrismaDouble()
    await fulfill(prismaClient, "evt_succeeded", paidSession(), "checkout.session.async_payment_succeeded")

    const unpaid = paidSession({ payment_status: "unpaid" })
    await fulfill(prismaClient, "evt_failed", unpaid, "checkout.session.async_payment_failed")
    await fulfill(prismaClient, "evt_expired", { ...unpaid, status: "expired" }, "checkout.session.expired")

    assert.equal(state.order.status, "PAID")
    assert.equal(state.order.fulfillmentStatus, "FULFILLED")
    assert.deepEqual(state.payments.map((payment) => payment.status), ["SUCCEEDED"])
    assert.equal(state.ownerships.length, 2)
  })

  it("allows a paid async success to recover an earlier payment-failed order", async () => {
    const { prismaClient, state } = createPrismaDouble()
    await fulfill(
      prismaClient,
      "evt_failed",
      paidSession({ payment_status: "unpaid" }),
      "checkout.session.async_payment_failed",
    )
    assert.equal(state.order.status, "PAYMENT_FAILED")

    await fulfill(
      prismaClient,
      "evt_succeeded",
      paidSession(),
      "checkout.session.async_payment_succeeded",
    )

    assert.equal(state.order.status, "PAID")
    assert.equal(state.order.fulfillmentStatus, "FULFILLED")
  })

  it("converges failed and expired delivery orders on payment failed", async () => {
    const unpaid = paidSession({ payment_status: "unpaid" })
    const first = createPrismaDouble()
    await fulfill(first.prismaClient, "evt_failed_first", unpaid, "checkout.session.async_payment_failed")
    await fulfill(
      first.prismaClient,
      "evt_expired_second",
      { ...unpaid, status: "expired" },
      "checkout.session.expired",
    )

    const second = createPrismaDouble()
    await fulfill(
      second.prismaClient,
      "evt_expired_first",
      { ...unpaid, status: "expired" },
      "checkout.session.expired",
    )
    await fulfill(second.prismaClient, "evt_failed_second", unpaid, "checkout.session.async_payment_failed")

    assert.equal(first.state.order.status, "PAYMENT_FAILED")
    assert.equal(second.state.order.status, "PAYMENT_FAILED")
  })

  it("expires a trusted unpaid Session without final customer or payment details", async () => {
    const { prismaClient, state } = createPrismaDouble()
    const session = paidSession({
      status: "expired",
      payment_status: "unpaid",
      customer_details: null,
      payment_intent: null,
    })

    const result = await fulfill(
      prismaClient,
      "evt_expired_without_details",
      session,
      "checkout.session.expired",
    )

    assert.equal(result.status, "EXPIRED")
    assert.equal(result.changed, true)
    assert.equal(state.order.status, "EXPIRED")
    assert.equal(state.order.fulfillmentStatus, "PENDING")
    assert.equal(state.order.stripeCheckoutSessionId, "cs_1")
    assert.equal(state.order.reservationExpiresAt, null)
    assert.equal(state.ownerships.length, 0)
    assert.equal(state.payments.length, 0)
  })

  it("does not let a late completed-pending event revive a failed order", async () => {
    const { prismaClient, state } = createPrismaDouble()
    const unpaid = paidSession({ payment_status: "unpaid" })
    await fulfill(prismaClient, "evt_failed_first", unpaid, "checkout.session.async_payment_failed")
    await fulfill(prismaClient, "evt_pending_late", unpaid, "checkout.session.completed")

    assert.equal(state.order.status, "PAYMENT_FAILED")
  })

  it("does not downgrade payment when an unpaid transition loses to paid fulfillment", async () => {
    const seed = initialState()
    seed.loseNextOrderTransition = true
    seed.payments.push({
      id: "payment_1",
      orderId: "order_1",
      stripePaymentIntentId: "pi_1",
      status: "SUCCEEDED",
      amountCents: 200,
      currency: "usd",
      paidAt: new Date("2026-07-21T15:00:00.000Z"),
      failureCode: null,
    })
    const { prismaClient, state } = createPrismaDouble(seed)

    await fulfill(
      prismaClient,
      "evt_lost_unpaid",
      paidSession({ payment_status: "unpaid" }),
      "checkout.session.async_payment_failed",
    )

    assert.equal(state.order.status, "PAID")
    assert.equal(state.payments[0].status, "SUCCEEDED")
  })

  it("acknowledges an unknown explicit purpose without domain mutation", async () => {
    const { prismaClient, state } = createPrismaDouble()
    const result = await fulfill(prismaClient, "evt_unknown", paidSession({
      metadata: { purpose: "unexpected_flow", orderId: "order_1", userId: "user_1", schemaVersion: "2" },
    }))

    assert.equal(result.status, "IGNORED")
    assert.equal(state.order.status, "AWAITING_PAYMENT")
    assert.equal(state.ownerships.length, 0)
  })

  it("acknowledges an unknown order without mutating another order", async () => {
    const { prismaClient, state } = createPrismaDouble()
    const result = await fulfill(prismaClient, "evt_unknown_order", paidSession({
      metadata: { purpose: "background_purchase", orderId: "order_other", userId: "user_1", schemaVersion: "2" },
    }))

    assert.equal(result.status, "IGNORED")
    assert.equal(state.order.status, "AWAITING_PAYMENT")
    assert.equal(state.ownerships.length, 0)
  })

  for (const [name, change] of [
    ["user metadata", (session) => { session.metadata.userId = "user_other" }],
    ["customer", (session) => { session.customer = "cus_other" }],
    ["currency", (session) => { session.currency = "cad" }],
    ["total", (session) => { session.amount_total = 199 }],
    ["item key", (session) => { session.line_items.data[0].price.product.metadata.productKey = "other" }],
    ["line amount", (session) => { session.line_items.data[0].amount_total = 99 }],
    ["purchase country", (session) => { session.customer_details.address.country = "CA" }],
  ]) {
    it("moves the known order to review without ownership when " + name + " mismatches", async () => {
      const { prismaClient, state } = createPrismaDouble()
      const session = paidSession()
      change(session)

      const result = await fulfill(prismaClient, "evt_" + name.replaceAll(" ", "_"), session)

      assert.equal(result.status, "REVIEW_REQUIRED")
      assert.equal(state.order.status, "REVIEW_REQUIRED")
      assert.equal(state.order.fulfillmentStatus, "FAILED")
      assert.equal(state.ownerships.length, 0)
      assert.equal(state.cartItems.length, 2)
    })
  }

  it("preserves credit ownership conflicts and avoids partial purchase fulfillment", async () => {
    const seed = initialState()
    seed.ownerships.push({
      id: "ownership_credit",
      userId: "user_1",
      backgroundKey: "aurora",
      source: "CREDIT_REDEMPTION",
      sourceCreditEntryId: "credit_entry_1",
      sourceOrderItemId: null,
      status: "ACTIVE",
    })
    const { prismaClient, state } = createPrismaDouble(seed)

    const result = await fulfill(prismaClient, "evt_credit_conflict")

    assert.equal(result.status, "REVIEW_REQUIRED")
    assert.equal(state.order.status, "REVIEW_REQUIRED")
    assert.equal(state.ownerships.length, 1)
    assert.equal(state.ownerships[0].source, "CREDIT_REDEMPTION")
    assert.equal(state.order.items[0].fulfillmentStatus, "FAILED")
    assert.equal(state.order.items[1].fulfillmentStatus, "PENDING")
    assert.equal(state.payments[0].status, "SUCCEEDED")
  })

  it("marks review before granting anything when one item cannot use the fulfillment adapter", async () => {
    const seed = initialState()
    seed.order.items[1].fulfillmentAdapterVersion = "unsupported-v2"
    const { prismaClient, state } = createPrismaDouble(seed)

    const result = await fulfill(prismaClient, "evt_bad_adapter")

    assert.equal(result.status, "REVIEW_REQUIRED")
    assert.equal(state.order.status, "REVIEW_REQUIRED")
    assert.equal(state.ownerships.length, 0)
    assert.deepEqual(state.order.items.map((item) => item.fulfillmentStatus), ["PENDING", "FAILED"])
  })
})
