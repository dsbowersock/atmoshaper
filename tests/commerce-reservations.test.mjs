import assert from "node:assert/strict"
import { describe, it } from "node:test"
import {
  cancelPreparedOrder,
  expirePreparedOrders,
  prepareBackgroundOrder,
} from "../lib/commerce/order-service.ts"
import { COMMERCE_ERROR_CODES, CommerceError } from "../lib/commerce/errors.ts"
import { addCommerceCartItem, getCommerceCartSnapshot, removeCommerceCartItem } from "../lib/commerce/cart-service.ts"
import { createBackgroundCheckoutPostHandler, releaseBackgroundCheckoutOrder } from "../app/api/background-commerce/checkout/handlers.ts"
import { DIGITAL_PURCHASES_REFUNDS_VERSION, requiredLegalDocumentsForEvent } from "../lib/legal-documents.js"
import { reviewedBackgroundCartScope } from "../lib/commerce/reviewed-cart-scope.ts"

const PREMIUM_A = "massage-lab-aurora"
const PREMIUM_B = "massage-lab-photon-beam"
const NOW = new Date("2026-07-21T12:00:00.000Z")
const LEGAL_ACCEPTANCE = Object.freeze({
  documentIds: ["terms:current", "privacy:current", "digital-purchases-refunds:current"],
  documentVersions: {
    terms: "current",
    privacy: "current",
    "digital-purchases-refunds": "current",
  },
  acceptedAt: NOW.toISOString(),
  combinedConsentAccepted: true,
})

function uniqueConflict(target = ["userId"]) {
  return Object.assign(new Error("unique constraint failed"), {
    code: "P2002",
    meta: { modelName: "CommerceOrder", target },
  })
}

function createReservationDatabase({
  emailVerified = true,
  productKeys = [PREMIUM_A, PREMIUM_B],
  orderCreateConflict = null,
} = {}) {
  const cart = { id: "cart-1", userId: "user-1", currency: "usd", createdAt: NOW }
  const state = {
    emailVerified,
    cart,
    items: productKeys.map((productKey, index) => ({
      id: "cart-item-" + (index + 1),
      cartId: cart.id,
      productType: "background",
      productKey,
      quantity: 1,
      createdAt: new Date(NOW.getTime() + index),
    })),
    ownerships: [],
    orders: [],
    events: [],
    transactionCalls: 0,
    nextCartItemId: productKeys.length + 1,
    nextOrderId: 1,
    orderUpdateFilters: [],
    orderCreateConflict,
  }

  function activeAt(order, now) {
    return ["PREPARING", "AWAITING_PAYMENT"].includes(order.status)
      && order.reservationExpiresAt
      && order.reservationExpiresAt > now
  }

  function copyOrder(order) {
    return { ...order, items: order.items.map((item) => ({ ...item })) }
  }

  function matchesOrder(order, where) {
    if (where.id && order.id !== where.id) return false
    if (where.userId && order.userId !== where.userId) return false
    if (where.OR && !where.OR.some((clause) => (
      (!clause.status || order.status === clause.status)
      && (!clause.reservationExpiresAt?.gt || order.reservationExpiresAt > clause.reservationExpiresAt.gt)
    ))) return false
    if (Object.hasOwn(where, "stripeCheckoutSessionId") && order.stripeCheckoutSessionId !== where.stripeCheckoutSessionId) return false
    if (typeof where.status === "string" && order.status !== where.status) return false
    if (where.status?.in && !where.status.in.includes(order.status)) return false
    if (where.reservationExpiresAt?.gt && !(order.reservationExpiresAt > where.reservationExpiresAt.gt)) return false
    if (where.reservationExpiresAt?.lte && !(order.reservationExpiresAt <= where.reservationExpiresAt.lte)) return false
    return true
  }

  function commitOrder(data) {
    const id = "order-" + state.nextOrderId++
    const order = {
      id,
      publicId: "public-" + id,
      createdAt: new Date(),
      updatedAt: new Date(),
      ...data,
      items: (data.items?.create ?? []).map((item, index) => ({
        id: id + "-item-" + (index + 1),
        orderId: id,
        createdAt: new Date(),
        ...item,
      })),
    }
    state.orders.push(order)
    return order
  }

  const tx = {
    user: {
      async findUnique({ where }) {
        return where.id === "user-1"
          ? { emailVerified: state.emailVerified ? new Date("2026-07-01T00:00:00.000Z") : null }
          : null
      },
    },
    commerceCart: {
      async upsert() {
        return { ...state.cart }
      },
    },
    commerceCartItem: {
      async findMany({ where }) {
        return state.items
          .filter((item) => item.cartId === where.cartId)
          .sort((left, right) => left.createdAt - right.createdAt || left.id.localeCompare(right.id))
          .map((item) => ({ ...item }))
      },
      async upsert({ where, create, update }) {
        const key = where.cartId_productType_productKey
        const current = state.items.find((item) => item.cartId === key.cartId
          && item.productType === key.productType && item.productKey === key.productKey)
        if (current) {
          Object.assign(current, update)
          return current
        }
        const sequence = state.nextCartItemId++
        const row = { ...create, id: "cart-item-" + sequence, createdAt: new Date(NOW.getTime() + sequence - 1) }
        state.items.push(row)
        return row
      },
      async deleteMany({ where }) {
        const before = state.items.length
        const ids = new Set(where.id?.in ?? [])
        state.items = state.items.filter((item) => {
          if (where.cartId && item.cartId !== where.cartId) return true
          if (where.productType && item.productType !== where.productType) return true
          if (where.productKey && item.productKey !== where.productKey) return true
          if (ids.size && !ids.has(item.id)) return true
          return false
        })
        return { count: before - state.items.length }
      },
    },
    backgroundOwnership: {
      async findMany({ where }) {
        const keys = new Set(where.backgroundKey?.in ?? [])
        return state.ownerships.filter((row) => row.userId === where.userId && keys.has(row.backgroundKey))
      },
    },
    commerceOrderItem: {
      async findMany() { return [] },
      async findFirst() { return null },
    },
    commerceOrder: {
      async findFirst({ where }) {
        const order = state.orders.find((candidate) => matchesOrder(candidate, where))
        return order ? copyOrder(order) : null
      },
      async findUnique({ where }) {
        const order = state.orders.find((candidate) => candidate.id === where.id)
        return order ? copyOrder(order) : null
      },
      async findMany({ where }) {
        return state.orders.filter((order) => matchesOrder(order, where)).map(copyOrder)
      },
      async create({ data }) {
        if (state.orderCreateConflict) {
          const conflict = state.orderCreateConflict
          state.orderCreateConflict = null
          if (conflict.commitData) commitOrder(conflict.commitData)
          throw conflict.error
        }
        if (state.orders.some((order) => activeAt(order, NOW))) {
          throw uniqueConflict(["CommerceOrder_one_active_per_user_key"])
        }
        return copyOrder(commitOrder(data))
      },
      async updateMany({ where, data }) {
        state.orderUpdateFilters.push(where)
        let count = 0
        for (const order of state.orders) {
          if (!matchesOrder(order, where)) continue
          Object.assign(order, data, { updatedAt: new Date() })
          count += 1
        }
        return { count }
      },
    },
    commerceEvent: {
      async create({ data }) {
        const event = { id: "event-" + (state.events.length + 1), ...data }
        state.events.push(event)
        return event
      },
    },
  }

  const database = {
    async $transaction(callback, options) {
      state.transactionCalls += 1
      assert.equal(options?.isolationLevel, "Serializable")
      return callback(tx)
    },
  }

  return { database, state, commitOrder }
}

function prepareInput(database, overrides = {}) {
  return {
    prismaClient: database,
    userId: "user-1",
    purchaseCountry: "us",
    legalAcceptance: LEGAL_ACCEPTANCE,
    returnPath: "/account/billing?tab=cart",
    now: NOW,
    ...overrides,
  }
}

async function rejectsWithCode(operation, code) {
  await assert.rejects(operation, (error) => {
    assert.ok(error instanceof CommerceError)
    assert.equal(error.code, code)
    return true
  })
}

describe("background order reservations", () => {
  it("freezes a reviewed collection as one line and does not resume a changed scope", async () => {
    const { database, state } = createReservationDatabase({ productKeys: [] })
    const offer = {
      revision: "a".repeat(64),
      unitAmount: 1500,
      currency: "usd",
      backgrounds: [{ id: PREMIUM_A, label: "Interstellar" }],
    }
    const first = await prepareBackgroundOrder(prepareInput(database, { collectionOffer: offer }))
    const retry = await prepareBackgroundOrder(prepareInput(database, { collectionOffer: offer }))
    assert.equal(first.orderId, retry.orderId)
    assert.deepEqual(first.items.map(({ productType, unitAmount }) => [productType, unitAmount]), [["background_collection", 1500]])
    assert.deepEqual(state.orders[0].items[0].collectionBackgroundKeys, [PREMIUM_A])
    await rejectsWithCode(
      () => prepareBackgroundOrder(prepareInput(database, { collectionOffer: {
        ...offer,
        revision: "b".repeat(64),
        backgrounds: [...offer.backgrounds, { id: PREMIUM_B, label: "Photon Beam" }],
      } })),
      COMMERCE_ERROR_CODES.RESERVED_CART,
    )
    await rejectsWithCode(() => prepareBackgroundOrder(prepareInput(database)), COMMERCE_ERROR_CODES.RESERVED_CART)
    assert.deepEqual(state.orders[0].items[0].collectionBackgroundKeys, [PREMIUM_A])
  })
  it("rejects an equal-priced Clock cart replacement before reserving payment", async () => {
    const { database, state } = createReservationDatabase({ productKeys: [PREMIUM_B] })
    const scopeFor = (productKey) => reviewedBackgroundCartScope({
      currency: "usd",
      subtotalAmount: 100,
      items: [{ productKey, unitAmount: 100, currency: "usd" }],
    })
    await rejectsWithCode(
      () => prepareBackgroundOrder(prepareInput(database, { reviewedCartScope: scopeFor(PREMIUM_A) })),
      COMMERCE_ERROR_CODES.STALE_CONCURRENCY,
    )
    assert.equal(state.orders.length, 0)
    assert.equal(state.events.length, 0)
    assert.equal(state.items[0].productKey, PREMIUM_B)

    const input = prepareInput(database, { reviewedCartScope: scopeFor(PREMIUM_B) })
    const prepared = await prepareBackgroundOrder(input)
    assert.equal(prepared.items[0].productKey, PREMIUM_B)
    assert.equal((await prepareBackgroundOrder(input)).orderId, prepared.orderId)
    await rejectsWithCode(
      () => prepareBackgroundOrder(prepareInput(database, { reviewedCartScope: scopeFor(PREMIUM_A) })),
      COMMERCE_ERROR_CODES.STALE_CONCURRENCY,
    )
    assert.equal(state.orders.length, 1)
    assert.equal(state.events.length, 1)
  })

  it("projects a live frozen Clock reservation while retaining a newly added SKU", async () => {
    const { database, state } = createReservationDatabase({ productKeys: [PREMIUM_A] })
    const input = prepareInput(database)
    const reserved = await prepareBackgroundOrder(input)
    const cart = await addCommerceCartItem({
      prismaClient: database, userId: "user-1", now: NOW, productType: "background", productKey: PREMIUM_B,
    })
    // The live cart stays editable independently of the frozen payment snapshot.
    assert.deepEqual(cart.items.map(({ productKey }) => productKey), [PREMIUM_A, PREMIUM_B])
    await rejectsWithCode(
      () => prepareBackgroundOrder({ ...input, reviewedCartScope: reviewedBackgroundCartScope(cart) }),
      COMMERCE_ERROR_CODES.STALE_CONCURRENCY,
    )
    const frozen = cart.reservedOrder.reviewedCart
    assert.deepEqual(frozen?.items.map(({ productKey, unitAmount, currency }) => ({ productKey, unitAmount, currency })), [
      { productKey: PREMIUM_A, unitAmount: 100, currency: "usd" },
    ])
    const scope = reviewedBackgroundCartScope(frozen, reserved.orderId)
    assert.equal((await prepareBackgroundOrder({ ...input, reviewedCartScope: scope })).orderId, reserved.orderId)
    const wrongMoney = { ...frozen, currency: "eur" }
    await rejectsWithCode(
      () => prepareBackgroundOrder({ ...input, reviewedCartScope: reviewedBackgroundCartScope(wrongMoney, reserved.orderId) }),
      COMMERCE_ERROR_CODES.STALE_CONCURRENCY,
    )
    assert.equal(state.orders.length, 1)
    assert.deepEqual(state.items.map(({ productKey }) => productKey), [PREMIUM_A, PREMIUM_B])
    await cancelPreparedOrder({ prismaClient: database, userId: "user-1", orderId: reserved.orderId, now: NOW })
    // Match the old SKU and price again to isolate the old reservation identity.
    const liveA = await removeCommerceCartItem({
      prismaClient: database, userId: "user-1", now: NOW, productType: "background", productKey: PREMIUM_B,
    })
    assert.deepEqual(liveA.items.map(({ productKey }) => productKey), [PREMIUM_A])
    await rejectsWithCode(
      () => prepareBackgroundOrder({ ...input, reviewedCartScope: scope }),
      COMMERCE_ERROR_CODES.STALE_CONCURRENCY,
    )
    assert.equal(state.orders.length, 1)
  })

  it("releases only the expired sessionless reservation on mismatched Clock review, then requires a fresh scope", async () => {
    for (const mode of ["expired", "live", "bound", "session-race", "expiry-race"]) {
      const { database, state } = createReservationDatabase({ productKeys: [PREMIUM_A] })
      const input = prepareInput(database)
      const reservation = await prepareBackgroundOrder(input)
      const old = state.orders[0]
      old.status = "AWAITING_PAYMENT"
      old.stripeCheckoutSessionId = mode === "bound" ? "cs_test_already_bound" : null
      const now = mode === "live" ? NOW : new Date(NOW.getTime() + 31 * 60_000)
      const cart = await addCommerceCartItem({
        prismaClient: database, userId: "user-1", now, productType: "background", productKey: PREMIUM_B,
      })
      const scope = reviewedBackgroundCartScope(cart)
      let releaseAttempts = 0
      let providerCalls = 0
      const handler = createBackgroundCheckoutPostHandler({
        now: () => now,
        catalogReady: true,
        siteUrl: "https://clock.test",
        env: {
          NODE_ENV: "production", STRIPE_SECRET_KEY: "sk_test_clock", STRIPE_WEBHOOK_SECRET: "whsec_clock",
          BACKGROUND_COMMERCE_PURCHASING_ENABLED: "true", BACKGROUND_COMMERCE_PRICE_CENTS: "100",
          BACKGROUND_COMMERCE_PURCHASE_COUNTRIES: "US",
          BACKGROUND_COMMERCE_DIGITAL_PURCHASE_DOCUMENT_VERSION: DIGITAL_PURCHASES_REFUNDS_VERSION,
          BACKGROUND_COMMERCE_WEBHOOK_READY: "true", BACKGROUND_COMMERCE_RECONCILIATION_READY: "true",
          BACKGROUND_COMMERCE_TAX_MODE: "stripe", BACKGROUND_COMMERCE_TAX_PRODUCT_CODE: "txcd_10000000",
          BACKGROUND_COMMERCE_TAX_PROVIDER_READY: "true", BACKGROUND_COMMERCE_TAX_REGISTRATIONS_READY: "true",
        },
        getSessionUserId: async () => "user-1",
        loadUser: async () => ({ id: "user-1", name: null, email: "clock@example.invalid", emailVerified: NOW }),
        prepareOrder: (request) => prepareBackgroundOrder({ ...request, prismaClient: database }),
        loadOrder: async (orderId) => state.orders.find(({ id }) => id === orderId) ?? null,
        releaseUnpaidOrder: (request) => {
          releaseAttempts++
          assert.equal(request.orderId, reservation.orderId)
          assert.equal(request.expectedSessionId, null)
          assert.equal(request.reservationExpiresAtLte, now)
          if (mode === "session-race") old.stripeCheckoutSessionId = "cs_test_late_binding"
          if (mode === "expiry-race") old.reservationExpiresAt = new Date(now.getTime() + 60_000)
          return releaseBackgroundCheckoutOrder(database, request)
        },
        ensureCustomer: async () => { providerCalls++; throw Error("Unexpected checkout customer preparation") },
        createCheckoutSession: async () => { providerCalls++; throw Error("Unexpected checkout creation") },
        retrieveCheckoutSession: async () => { providerCalls++; throw Error("Unexpected checkout retrieval") },
      })
      const response = await handler(new Request("https://clock.test/api/background-commerce/checkout", {
        method: "POST",
        body: JSON.stringify({
          acceptedLegalDocuments: requiredLegalDocumentsForEvent("digital-purchase")
            .map(({ key, version }) => `${key}:${version}`),
          combinedConsentAccepted: true, purchaseCountry: "US", reviewedCartScope: scope,
        }),
      }))
      assert.equal(response.status, 409, mode)
      assert.equal((await response.json()).error, COMMERCE_ERROR_CODES.STALE_CONCURRENCY, mode)
      assert.equal(providerCalls, 0, mode)
      assert.equal(state.orders.length, 1, mode)
      assert.equal(releaseAttempts, ["expired", "session-race", "expiry-race"].includes(mode) ? 1 : 0, mode)
      assert.equal(old.status, mode === "expired" ? "PAYMENT_FAILED" : "AWAITING_PAYMENT", mode)
      assert.equal(state.events.filter(({ reasonCode }) => reasonCode === "SESSIONLESS_CHECKOUT_EXPIRED").length,
        mode === "expired" ? 1 : 0, mode)
      if (mode === "expired") {
        // Keep the write guard even when the earlier read found no provider session.
        assert.equal(state.orderUpdateFilters.length, 1)
        assert.equal(state.orderUpdateFilters[0].stripeCheckoutSessionId, null)
        const refreshed = await getCommerceCartSnapshot({ prismaClient: database, userId: "user-1", now })
        assert.equal(refreshed.reservedOrder, null)
        await rejectsWithCode(() => prepareBackgroundOrder({
          ...input, now, reviewedCartScope: reviewedBackgroundCartScope(reservation, reservation.orderId),
        }), COMMERCE_ERROR_CODES.STALE_CONCURRENCY)
        const replacement = await prepareBackgroundOrder({
          ...input, now, reviewedCartScope: reviewedBackgroundCartScope(refreshed),
        })
        assert.deepEqual(replacement.items.map(({ productKey }) => productKey), [PREMIUM_A, PREMIUM_B])
      }
    }
  })

  it("creates one 30-minute reservation with immutable one-dollar item snapshots", async () => {
    const { database, state } = createReservationDatabase()

    const prepared = await prepareBackgroundOrder(prepareInput(database))

    assert.equal(prepared.status, "PREPARING")
    assert.equal(prepared.expiresAt, "2026-07-21T12:30:00.000Z")
    assert.equal(prepared.subtotalAmount, 200)
    assert.equal(prepared.currency, "usd")
    assert.deepEqual(prepared.items.map((item) => item.productKey), [PREMIUM_A, PREMIUM_B])
    assert.ok(prepared.items.every((item) => item.unitAmount === 100 && item.quantity === 1))
    assert.equal(state.orders.length, 1)
    assert.equal(state.items.length, 2, "preparing an order must not clear its cart rows")
    assert.deepEqual(state.orders[0].legalAcceptance, LEGAL_ACCEPTANCE)
    assert.equal(state.orders[0].purchaseCountry, "US")
    assert.equal(state.orders[0].returnPath, "/account/billing")
    assert.equal(
      state.orders[0].items.every((item) => !Object.hasOwn(item, "userId")),
      true,
      "Prisma nested item creation derives userId from the parent composite relation",
    )
    assert.equal(state.events[0].eventType, "ORDER_PREPARED")
  })

  it("returns the same active reservation for repeated and concurrent-style double submits", async () => {
    const { database, state } = createReservationDatabase()

    const first = await prepareBackgroundOrder(prepareInput(database))
    state.items.push({
      id: "cart-item-later",
      cartId: "cart-1",
      productType: "background",
      productKey: "massage-lab-vortex",
      quantity: 1,
      createdAt: new Date(NOW.getTime() + 10),
    })
    const repeated = await prepareBackgroundOrder(prepareInput(database))

    assert.equal(repeated.orderId, first.orderId)
    assert.deepEqual(repeated.items.map((item) => item.productKey), [PREMIUM_A, PREMIUM_B])
    assert.equal(state.orders.length, 1)
    assert.equal(state.events.filter((event) => event.eventType === "ORDER_PREPARED").length, 1)
  })

  it("recovers the matching active order after the database partial index wins a race", async () => {
    const rivalData = {
      userId: "user-1",
      status: "PREPARING",
      fulfillmentStatus: "PENDING",
      currency: "usd",
      subtotalCents: 100,
      taxCents: 0,
      totalCents: 100,
      reservationExpiresAt: new Date("2026-07-21T12:30:00.000Z"),
      legalAcceptance: LEGAL_ACCEPTANCE,
      purchaseCountry: "US",
      returnPath: "/",
      items: {
        create: [{
          userId: "user-1",
          productType: "background",
          productKey: PREMIUM_A,
          displayName: "Aurora",
          unitPriceCents: 100,
          quantity: 1,
          allocatedTaxCents: 0,
          lineTotalCents: 100,
          currency: "usd",
          fulfillmentAdapterVersion: "background-v1",
        }],
      },
    }
    const { database, state } = createReservationDatabase({
      productKeys: [PREMIUM_A],
      orderCreateConflict: {
        error: uniqueConflict(["CommerceOrder_one_active_per_user_key"]),
        commitData: rivalData,
      },
    })

    const recovered = await prepareBackgroundOrder(prepareInput(database))

    assert.equal(recovered.orderId, "order-1")
    assert.equal(state.orders.length, 1)
  })

  it("cancels only the user's prepared order, releases its rows, and preserves history", async () => {
    const { database, state } = createReservationDatabase()
    const prepared = await prepareBackgroundOrder(prepareInput(database))

    const canceled = await cancelPreparedOrder({
      prismaClient: database,
      userId: "user-1",
      orderId: prepared.orderId,
      now: new Date("2026-07-21T12:05:00.000Z"),
    })

    assert.equal(canceled.status, "CANCELED")
    assert.equal(state.orders[0].status, "CANCELED")
    assert.equal(state.orders[0].reservationExpiresAt, null)
    assert.equal(state.orders[0].items.length, 2)
    assert.equal(state.items.length, 2)
    assert.equal(state.events.at(-1).eventType, "ORDER_CANCELED")

    const replacement = await prepareBackgroundOrder(prepareInput(database, {
      now: new Date("2026-07-21T12:06:00.000Z"),
    }))
    assert.notEqual(replacement.orderId, prepared.orderId)
    assert.equal(state.orders.length, 2)
  })

  it("expires due reservations without deleting history or touching later reservations", async () => {
    const { database, state, commitOrder } = createReservationDatabase({ productKeys: [PREMIUM_A] })
    const expired = commitOrder({
      userId: "user-1",
      status: "PREPARING",
      reservationExpiresAt: new Date("2026-07-21T11:59:00.000Z"),
      items: { create: [{ userId: "user-1", productType: "background", productKey: PREMIUM_A }] },
    })
    const later = commitOrder({
      userId: "user-2",
      status: "PREPARING",
      reservationExpiresAt: new Date("2026-07-21T12:10:00.000Z"),
      items: { create: [] },
    })
    const awaitingPayment = commitOrder({
      userId: "user-3",
      status: "AWAITING_PAYMENT",
      reservationExpiresAt: new Date("2026-07-21T11:58:00.000Z"),
      items: { create: [] },
    })

    const result = await expirePreparedOrders({ prismaClient: database, now: NOW })

    assert.deepEqual(result.expiredOrderIds, [expired.id])
    assert.equal(state.orders.find((order) => order.id === expired.id).status, "EXPIRED")
    assert.equal(state.orders.find((order) => order.id === expired.id).reservationExpiresAt, null)
    assert.equal(state.orders.find((order) => order.id === later.id).status, "PREPARING")
    assert.equal(state.orders.find((order) => order.id === awaitingPayment.id).status, "AWAITING_PAYMENT")
    assert.equal(
      state.orders.find((order) => order.id === awaitingPayment.id).reservationExpiresAt.toISOString(),
      "2026-07-21T11:58:00.000Z",
    )
    assert.equal(state.orders.length, 3)
    assert.equal(state.events.at(-1).eventType, "ORDER_EXPIRED")
  })

  it("never revives an expired order when the same cart is prepared again", async () => {
    const { database, state } = createReservationDatabase({ productKeys: [PREMIUM_A] })
    const first = await prepareBackgroundOrder(prepareInput(database))
    await expirePreparedOrders({
      prismaClient: database,
      now: new Date("2026-07-21T12:31:00.000Z"),
    })

    const second = await prepareBackgroundOrder(prepareInput(database, {
      now: new Date("2026-07-21T12:31:00.000Z"),
    }))

    assert.notEqual(second.orderId, first.orderId)
    assert.equal(state.orders.find((order) => order.id === first.orderId).status, "EXPIRED")
    assert.equal(state.orders.length, 2)
  })

  it("fails closed for unverified, empty, unconsented, or unsupported-country preparation", async () => {
    const unverified = createReservationDatabase({ emailVerified: false })
    await rejectsWithCode(
      () => prepareBackgroundOrder(prepareInput(unverified.database)),
      COMMERCE_ERROR_CODES.EMAIL_VERIFICATION_REQUIRED,
    )

    const empty = createReservationDatabase({ productKeys: [] })
    await rejectsWithCode(
      () => prepareBackgroundOrder(prepareInput(empty.database)),
      COMMERCE_ERROR_CODES.EMPTY_CART,
    )

    const unconsented = createReservationDatabase()
    await rejectsWithCode(
      () => prepareBackgroundOrder(prepareInput(unconsented.database, {
        legalAcceptance: { ...LEGAL_ACCEPTANCE, combinedConsentAccepted: false },
      })),
      COMMERCE_ERROR_CODES.LEGAL_CONSENT_REQUIRED,
    )

    const unsupported = createReservationDatabase()
    await rejectsWithCode(
      () => prepareBackgroundOrder(prepareInput(unsupported.database, { purchaseCountry: "CA" })),
      COMMERCE_ERROR_CODES.COUNTRY_UNAVAILABLE,
    )
  })

  it("requires document IDs and version entries to be an exact one-to-one set", async () => {
    const invalidEvidence = [
      {
        ...LEGAL_ACCEPTANCE,
        documentVersions: {
          terms: "current",
          "digital-purchases-refunds": "current",
        },
      },
      {
        ...LEGAL_ACCEPTANCE,
        documentVersions: {
          ...LEGAL_ACCEPTANCE.documentVersions,
          "membership-billing-refunds": "current",
        },
      },
      {
        ...LEGAL_ACCEPTANCE,
        documentIds: [
          "terms:current",
          "privacy:stale",
          "digital-purchases-refunds:current",
        ],
      },
    ]

    for (const legalAcceptance of invalidEvidence) {
      const { database } = createReservationDatabase()
      await rejectsWithCode(
        () => prepareBackgroundOrder(prepareInput(database, { legalAcceptance })),
        COMMERCE_ERROR_CODES.LEGAL_CONSENT_REQUIRED,
      )
    }
  })

  it("does not hide unrelated uniqueness failures as successful double submits", async () => {
    for (const target of [["publicId"], ["id", "userId"]]) {
      const { database } = createReservationDatabase({
        orderCreateConflict: { error: uniqueConflict(target) },
      })

      await rejectsWithCode(
        () => prepareBackgroundOrder(prepareInput(database)),
        COMMERCE_ERROR_CODES.UNKNOWN,
      )
    }
  })
})
