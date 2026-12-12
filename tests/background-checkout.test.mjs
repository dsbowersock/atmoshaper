import assert from "node:assert/strict"
import { describe, it } from "node:test"
import * as commerceCatalog from "../lib/commerce/catalog.ts"
import { prepareBackgroundOrder } from "../lib/commerce/order-service.ts"
import { reviewedBackgroundCartScope } from "../lib/commerce/reviewed-cart-scope.ts"
import { COMMERCE_ERROR_CODES, CommerceError } from "../lib/commerce/errors.ts"
import { getBackgroundCollectionOffer } from "../lib/commerce/background-collection.ts"
import {
  assertBackgroundCommercePurchasingReady,
  createBackgroundPurchaseCheckoutSession,
  getBackgroundPurchaseCheckoutSessionEvidence,
} from "../lib/stripe-billing.js"
import { buildDigitalPurchaseConsent } from "../lib/legal-acceptance.js"
import {
  DIGITAL_PURCHASES_REFUNDS_VERSION,
  requiredLegalDocumentsForEvent,
} from "../lib/legal-documents.js"
import {
  createBackgroundCheckoutPostHandler,
  markBackgroundCheckoutIndeterminate,
  persistBackgroundCheckoutSession,
  releaseBackgroundCheckoutOrder,
} from "../app/api/background-commerce/checkout/handlers.ts"
import { createBackgroundCheckoutCancelPostHandler } from "../app/api/background-commerce/checkout/cancel/handlers.ts"

const NOW = new Date("2026-07-21T18:00:00.000Z")

function readyEnv(overrides = {}) {
  return {
    NODE_ENV: "production",
    STRIPE_SECRET_KEY: "sk_test_checkout",
    STRIPE_WEBHOOK_SECRET: "whsec_checkout",
    BACKGROUND_COMMERCE_PURCHASING_ENABLED: "true",
    BACKGROUND_COMMERCE_PRICE_CENTS: "100",
    BACKGROUND_COMMERCE_PURCHASE_COUNTRIES: "US",
    BACKGROUND_COMMERCE_DIGITAL_PURCHASE_DOCUMENT_VERSION: DIGITAL_PURCHASES_REFUNDS_VERSION,
    BACKGROUND_COMMERCE_WEBHOOK_READY: "true",
    BACKGROUND_COMMERCE_RECONCILIATION_READY: "true",
    BACKGROUND_COMMERCE_TAX_MODE: "stripe",
    BACKGROUND_COMMERCE_TAX_PRODUCT_CODE: "txcd_10000000",
    BACKGROUND_COMMERCE_TAX_PROVIDER_READY: "true",
    BACKGROUND_COMMERCE_TAX_REGISTRATIONS_READY: "true",
    ...overrides,
  }
}

function consentInput(overrides = {}) {
  const documents = requiredLegalDocumentsForEvent("digital-purchase")
  return {
    acceptedLegalDocuments: documents.map((document) => `${document.key}:${document.version}`),
    combinedConsentAccepted: true,
    purchaseCountry: "US",
    returnPath: "/clock",
    ...overrides,
  }
}

function currentConsent() {
  const input = consentInput()
  return buildDigitalPurchaseConsent({
    acceptedDocumentIds: input.acceptedLegalDocuments,
    combinedConsentAccepted: input.combinedConsentAccepted,
    now: NOW,
  })
}

function order(overrides = {}) {
  return {
    orderId: "order_123",
    publicId: "public_123",
    status: "PREPARING",
    expiresAt: new Date(NOW.getTime() + 30 * 60 * 1000).toISOString(),
    subtotalAmount: 200,
    currency: "usd",
    items: [
      {
        productType: "background",
        productKey: "aurora",
        displayName: "Aurora",
        unitAmount: 100,
        quantity: 1,
        currency: "usd",
      },
      {
        productType: "background",
        productKey: "vortex",
        displayName: "Vortex",
        unitAmount: 100,
        quantity: 1,
        currency: "usd",
      },
    ],
    ...overrides,
  }
}

function request(body) {
  return new Request("https://massagelab.test/api/background-commerce/checkout", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  })
}

it("forwards a reviewed Clock cart to preparation and creates no Checkout session on a stale scope", async () => {
  const scope = reviewedBackgroundCartScope(order())
  const env = readyEnv({
    BACKGROUND_COLLECTION_PURCHASING_ENABLED: "true",
    BACKGROUND_COLLECTION_PRICE_CENTS: "1500",
    BACKGROUND_COLLECTION_BACKGROUND_IDS: "massage-lab-aurora",
  })
  const { deps, calls } = checkoutHarness({ env })
  const handler = createBackgroundCheckoutPostHandler(deps)
  for (const payload of [
    consentInput({ reviewedCartScope: { items: [] } }),
    consentInput({ reviewedCartScope: scope, collectionOfferRevision: getBackgroundCollectionOffer(env).revision }),
    { resumeCollectionOrderId: "order_123", reviewedCartScope: scope },
  ]) {
    assert.equal((await handler(request(payload))).status, 409)
  }
  assert.deepEqual(calls, [])

  deps.prepareOrder = async (input) => {
    calls.push(["prepare", input.reviewedCartScope])
    throw new CommerceError({ code: COMMERCE_ERROR_CODES.STALE_CONCURRENCY })
  }
  const rejectStaleCart = createBackgroundCheckoutPostHandler(deps)
  const rejected = await rejectStaleCart(request(consentInput({ reviewedCartScope: scope })))
  assert.equal(rejected.status, 409)
  assert.equal((await rejected.json()).error, "STALE_CONCURRENCY")
  assert.deepEqual(calls, [["prepare", scope]])
})

it("does not prepare checkout for an unavailable or changed collection offer", async () => {
  for (const env of [
    readyEnv(),
    readyEnv({
      BACKGROUND_COLLECTION_PURCHASING_ENABLED: "true",
      BACKGROUND_COLLECTION_PRICE_CENTS: "1500",
      BACKGROUND_COLLECTION_BACKGROUND_IDS: "massage-lab-aurora",
    }),
  ]) {
    const { deps, calls } = checkoutHarness({ env })
    const handler = createBackgroundCheckoutPostHandler(deps)
    const response = await handler(request(consentInput({ collectionOfferRevision: "stale-offer" })))
    assert.ok(response.status >= 400)
    assert.equal(calls.length, 0)
  }
})

it("uses the reviewed collection's server-owned price and revision in Stripe Checkout", async () => {
  const env = readyEnv({
    BACKGROUND_COLLECTION_PURCHASING_ENABLED: "true",
    BACKGROUND_COLLECTION_PRICE_CENTS: "1500",
    BACKGROUND_COLLECTION_BACKGROUND_IDS: "massage-lab-aurora,massage-lab-dotted-glow",
  })
  const offer = getBackgroundCollectionOffer(env)
  assert.deepEqual(offer.backgrounds.map(({ label }) => label), ["Interstellar", "Shimmer"])
  const checkoutCalls = []
  const { deps } = checkoutHarness({
    env,
    prepareOrder: async ({ collectionOffer }) => {
      assert.deepEqual(collectionOffer, offer)
      return order({ items: [{
        productType: "background_collection",
        productKey: "permanent-background-collection",
        displayName: "Permanent background collection",
        unitAmount: collectionOffer.unitAmount,
        collectionOfferRevision: collectionOffer.revision,
        quantity: 1,
        currency: "usd",
      }] })
    },
    createCheckoutSession: async (input) => createBackgroundPurchaseCheckoutSession({
      ...input,
      stripeClient: { checkout: { sessions: { create: async (payload) => {
        checkoutCalls.push(payload)
        return { id: "cs_collection", url: "https://checkout.stripe.com/c/pay", expires_at: NOW.getTime() / 1000 + 1800 }
      } } } },
    }),
  })
  const handler = createBackgroundCheckoutPostHandler(deps)
  const response = await handler(request(consentInput({ collectionOfferRevision: offer.revision, unitAmount: 1 })))
  assert.equal(response.status, 200)
  assert.equal(checkoutCalls[0].line_items.length, 1)
  assert.equal(checkoutCalls[0].line_items[0].price_data.unit_amount, 1500)
  assert.equal(checkoutCalls[0].line_items[0].price_data.product_data.metadata.collectionOfferRevision, offer.revision)
})

it("resumes only the owner's live collection reservation using the frozen terms", async () => {
  const revision = "a".repeat(64)
  const accepted = {
    documentIds: ["digital-purchases-refunds:reserved-version"],
    documentVersions: { "digital-purchases-refunds": "reserved-version" },
    combinedConsentAccepted: true,
    acceptedAt: new Date(NOW.getTime() - 60_000).toISOString(),
  }
  const reserved = {
    id: "order_123", publicId: "public_123", userId: "user_123", status: "PREPARING",
    reservationExpiresAt: new Date(NOW.getTime() + 60_000),
    currency: "usd", purchaseCountry: "US", subtotalCents: 1500, legalAcceptance: accepted,
    items: [{
      productType: "background_collection", productKey: "permanent-background-collection",
      displayName: "Permanent background collection", unitPriceCents: 1500, quantity: 1, currency: "usd",
      collectionOfferRevision: revision, collectionBackgroundKeys: ["massage-lab-aurora"],
    }],
  }

  for (const [overrides, env, expectedStatus] of [
    [{}, readyEnv(), 200],
    [{}, readyEnv({
      BACKGROUND_COLLECTION_PURCHASING_ENABLED: "true",
      BACKGROUND_COLLECTION_PRICE_CENTS: "2500",
      BACKGROUND_COLLECTION_BACKGROUND_IDS: "massage-lab-dotted-glow",
    }), 200],
    [{ userId: "other_user" }, readyEnv(), 409],
    [{ status: "CANCELED" }, readyEnv(), 409],
    [{ status: "EXPIRED" }, readyEnv(), 409],
    [{ reservationExpiresAt: NOW }, readyEnv(), 409],
    [{}, readyEnv({ BACKGROUND_COMMERCE_PURCHASING_ENABLED: "false" }), 503],
  ]) {
    const checkoutCalls = []
    const { deps } = checkoutHarness({
      env,
      prepareOrder: (input) => prepareBackgroundOrder({
        ...input,
        prismaClient: { commerceOrder: { findUnique: async ({ where }) => {
          assert.equal(where.id, reserved.id)
          return { ...reserved, ...overrides }
        } } },
      }),
      createCheckoutSession: async (input) => {
        assert.deepEqual(input.legalConsent, accepted)
        return createBackgroundPurchaseCheckoutSession({
          ...input,
          stripeClient: { checkout: { sessions: { create: async (payload) => {
            checkoutCalls.push(payload)
            return { id: "cs_collection", url: "https://checkout.stripe.com/c/pay", expires_at: NOW.getTime() / 1000 + 1800 }
          } } } },
        })
      },
    })
    const response = await createBackgroundCheckoutPostHandler(deps)(request({ resumeCollectionOrderId: reserved.id }))
    assert.equal(response.status, expectedStatus)
    assert.equal(checkoutCalls.length, expectedStatus === 200 ? 1 : 0)
    if (expectedStatus === 200) {
      assert.equal(checkoutCalls[0].line_items[0].price_data.unit_amount, 1500)
      assert.equal(checkoutCalls[0].line_items[0].price_data.product_data.metadata.collectionOfferRevision, revision)
    }
  }
})

function checkoutHarness(overrides = {}) {
  const calls = []
  const preparedOrder = order()
  const deps = {
    env: readyEnv(),
    now: () => NOW,
    siteUrl: "https://massagelab.test",
    catalogReady: true,
    getSessionUserId: async () => "user_123",
    loadUser: async () => ({
      id: "user_123",
      email: "subscriber@example.com",
      name: "Subscriber",
      emailVerified: NOW,
    }),
    prepareOrder: async (input) => {
      calls.push(["prepare", input])
      return preparedOrder
    },
    ensureCustomer: async () => {
      calls.push(["customer"])
      return { stripeCustomerId: "cus_123" }
    },
    createCheckoutSession: async (input) => {
      calls.push(["stripe-create", input])
      return {
        id: "cs_123",
        url: "https://checkout.stripe.com/c/pay",
        expires_at: Math.floor(NOW.getTime() / 1000) + 1800,
        status: "open",
        payment_status: "unpaid",
      }
    },
    persistCheckoutSession: async (input) => {
      calls.push(["persist", input])
      return true
    },
    markCheckoutFailure: async (input) => {
      calls.push(["failure", input])
      return true
    },
    markCheckoutIndeterminate: async (input) => {
      calls.push(["indeterminate", input])
      return true
    },
    loadOrder: async () => ({
      id: "order_123",
      userId: "user_123",
      status: "AWAITING_PAYMENT",
      stripeCheckoutSessionId: "cs_123",
    }),
    retrieveCheckoutSession: async (sessionId) => {
      calls.push(["stripe-retrieve", sessionId])
      return {
        id: sessionId,
        url: "https://checkout.stripe.com/c/pay",
        status: "open",
        payment_status: "unpaid",
        customer_details: null,
      }
    },
    expireCheckoutSession: async (sessionId) => {
      calls.push(["stripe-expire", sessionId])
      return { id: sessionId, status: "expired", payment_status: "unpaid" }
    },
    releaseUnpaidOrder: async (input) => {
      calls.push(["release", input])
      return true
    },
    markReviewRequired: async (input) => {
      calls.push(["review", input])
      return true
    },
    ...overrides,
  }
  return { calls, deps, preparedOrder }
}

describe("background purchasing readiness", () => {
  it("exposes the canonical environment-only readiness contract without configuration values", () => {
    assert.equal(typeof commerceCatalog.getBackgroundCommercePurchaseReadiness, "function")
    assert.deepEqual(commerceCatalog.getBackgroundCommercePurchaseReadiness(readyEnv()), {
      ready: true,
      tax: { mode: "stripe", ready: true, taxCode: "txcd_10000000" },
    })
  })

  const invalidConfiguration = {
    BACKGROUND_COMMERCE_PURCHASING_ENABLED: "1",
    BACKGROUND_COMMERCE_PRICE_CENTS: "200",
    BACKGROUND_COMMERCE_PURCHASE_COUNTRIES: "US,CA",
    BACKGROUND_COMMERCE_DIGITAL_PURCHASE_DOCUMENT_VERSION: "stale",
    BACKGROUND_COMMERCE_WEBHOOK_READY: "yes",
    BACKGROUND_COMMERCE_RECONCILIATION_READY: "false",
    STRIPE_SECRET_KEY: "   ",
    STRIPE_WEBHOOK_SECRET: "   ",
    BACKGROUND_COMMERCE_TAX_MODE: "disabled",
    BACKGROUND_COMMERCE_TAX_PRODUCT_CODE: "txcd_other",
    BACKGROUND_COMMERCE_TAX_PROVIDER_READY: "1",
    BACKGROUND_COMMERCE_TAX_REGISTRATIONS_READY: "false",
  }

  for (const [key, invalidValue] of Object.entries(invalidConfiguration)) {
    for (const [caseName, value] of [["missing", undefined], ["invalid", invalidValue]]) {
      it(`keeps ${caseName} ${key} unavailable in the helper and billing assertion`, () => {
        const env = readyEnv({ [key]: value })
        assert.equal(commerceCatalog.getBackgroundCommercePurchaseReadiness(env).ready, false)
        assert.throws(() => assertBackgroundCommercePurchasingReady({
          env,
          purchaseCountry: "US",
          catalogReady: true,
          legalConsent: currentConsent(),
        }), { code: "TAX_NOT_READY", status: 503, message: "Purchases are temporarily unavailable." })
      })
    }
  }

  it("preserves accepted normalization and key-presence semantics without mutating the environment", () => {
    const env = Object.freeze(readyEnv({
      BACKGROUND_COMMERCE_PURCHASING_ENABLED: " TRUE ",
      BACKGROUND_COMMERCE_PRICE_CENTS: " 100 ",
      BACKGROUND_COMMERCE_PURCHASE_COUNTRIES: " , us, ",
      BACKGROUND_COMMERCE_WEBHOOK_READY: " TRUE ",
      BACKGROUND_COMMERCE_RECONCILIATION_READY: " TRUE ",
      STRIPE_SECRET_KEY: "present",
      STRIPE_WEBHOOK_SECRET: "present",
      BACKGROUND_COMMERCE_TAX_MODE: " STRIPE ",
      BACKGROUND_COMMERCE_TAX_PRODUCT_CODE: " txcd_10000000 ",
      BACKGROUND_COMMERCE_TAX_PROVIDER_READY: " TRUE ",
      BACKGROUND_COMMERCE_TAX_REGISTRATIONS_READY: " TRUE ",
    }))
    const result = commerceCatalog.getBackgroundCommercePurchaseReadiness(env)
    assert.equal(result.ready, true)
    assert.deepEqual(result.tax, commerceCatalog.getCommerceTaxReadiness(env))
    assert.deepEqual(assertBackgroundCommercePurchasingReady({
      env, purchaseCountry: "US", catalogReady: true, legalConsent: currentConsent(),
    }), result.tax)
  })

  it("preserves exact US-only configuration and untrimmed legal-version matching", () => {
    for (const countries of ["CA", "US,US", "", " , "]) {
      assert.equal(commerceCatalog.getBackgroundCommercePurchaseReadiness(readyEnv({
        BACKGROUND_COMMERCE_PURCHASE_COUNTRIES: countries,
      })).ready, false)
    }
    assert.equal(commerceCatalog.getBackgroundCommercePurchaseReadiness(readyEnv({
      BACKGROUND_COMMERCE_DIGITAL_PURCHASE_DOCUMENT_VERSION: ` ${DIGITAL_PURCHASES_REFUNDS_VERSION} `,
    })).ready, false)
  })

  it("retains the tax-readiness shape for incomplete tax configuration", () => {
    const env = readyEnv({ BACKGROUND_COMMERCE_TAX_MODE: undefined })
    assert.deepEqual(commerceCatalog.getBackgroundCommercePurchaseReadiness(env), {
      ready: false,
      tax: { mode: "disabled", ready: false, taxCode: null },
    })
  })

  it("still rejects request-country, catalog and consent failures after configuration passes", () => {
    const env = readyEnv()
    const legalConsent = currentConsent()
    assert.equal(commerceCatalog.getBackgroundCommercePurchaseReadiness(env).ready, true)
    const base = { env, purchaseCountry: "US", catalogReady: true, legalConsent }
    const failures = [
      { purchaseCountry: "CA" },
      { purchaseCountry: "us" },
      { purchaseCountry: undefined },
      { catalogReady: false },
      { catalogReady: "true" },
      { catalogReady: undefined },
      { legalConsent: null },
      { legalConsent: { ...legalConsent, combinedConsentAccepted: false } },
      { legalConsent: { ...legalConsent, acceptedAt: "invalid" } },
      { legalConsent: { ...legalConsent, documentIds: [] } },
      { legalConsent: { ...legalConsent, documentVersions: {} } },
    ]
    for (const failure of failures) {
      assert.throws(() => assertBackgroundCommercePurchasingReady({ ...base, ...failure }), {
        code: "TAX_NOT_READY", status: 503, message: "Purchases are temporarily unavailable.",
      })
    }
    assert.deepEqual(assertBackgroundCommercePurchasingReady(base), {
      mode: "stripe", ready: true, taxCode: "txcd_10000000",
    })
  })

  it("fails closed unless purchasing, legal, webhook, reconciliation, catalog, country, and tax are ready", () => {
    const legalConsent = currentConsent()
    const base = {
      env: readyEnv(),
      purchaseCountry: "US",
      legalConsent,
      catalogReady: true,
    }

    assert.doesNotThrow(() => assertBackgroundCommercePurchasingReady(base))

    const failures = [
      { env: readyEnv({ BACKGROUND_COMMERCE_PURCHASING_ENABLED: "false" }) },
      { env: readyEnv({ BACKGROUND_COMMERCE_PRICE_CENTS: "200" }) },
      { env: readyEnv({ BACKGROUND_COMMERCE_PURCHASE_COUNTRIES: "US,CA" }) },
      { env: readyEnv({ BACKGROUND_COMMERCE_DIGITAL_PURCHASE_DOCUMENT_VERSION: "stale" }) },
      { env: readyEnv({ BACKGROUND_COMMERCE_WEBHOOK_READY: "false" }) },
      { env: readyEnv({ BACKGROUND_COMMERCE_RECONCILIATION_READY: "false" }) },
      { env: readyEnv({ STRIPE_WEBHOOK_SECRET: "" }) },
      { catalogReady: false },
      { purchaseCountry: "CA" },
      { legalConsent: null },
      {
        env: readyEnv({
          BACKGROUND_COMMERCE_TAX_MODE: "stripe",
          BACKGROUND_COMMERCE_TAX_PRODUCT_CODE: "txcd_10000000",
          BACKGROUND_COMMERCE_TAX_PROVIDER_READY: "true",
          BACKGROUND_COMMERCE_TAX_REGISTRATIONS_READY: "false",
        }),
      },
    ]

    for (const failure of failures) {
      assert.throws(
        () => assertBackgroundCommercePurchasingReady({ ...base, ...failure }),
        /purchases are temporarily unavailable/i,
      )
    }
  })
})

describe("background Stripe Checkout adapter", () => {
  it("creates one fixed-price line per distinct background with stable metadata and a derived idempotency key", async () => {
    let capturedPayload
    let capturedOptions
    const session = await createBackgroundPurchaseCheckoutSession({
      orderId: "order_123",
      userId: "user_123",
      checkoutAttempt: 2,
      customerId: "cus_123",
      items: order().items,
      legalConsent: currentConsent(),
      purchaseCountry: "US",
      successUrl: "https://massagelab.test/account?backgroundPurchase=success&orderId=order_123",
      cancelUrl: "https://massagelab.test/account?backgroundPurchase=cancelled&orderId=order_123",
      now: NOW,
      env: readyEnv(),
      stripeClient: {
        checkout: {
          sessions: {
            create: async (payload, options) => {
              capturedPayload = payload
              capturedOptions = options
              return { id: "cs_123", url: "https://checkout.stripe.com/c/pay" }
            },
          },
        },
      },
    })

    assert.equal(session.url, "https://checkout.stripe.com/c/pay")
    assert.equal(capturedPayload.mode, "payment")
    assert.equal(capturedPayload.customer, "cus_123")
    assert.equal(capturedPayload.billing_address_collection, "required")
    assert.equal(capturedPayload.expires_at, Math.floor(NOW.getTime() / 1000) + 1800)
    assert.deepEqual(capturedPayload.automatic_tax, { enabled: true })
    assert.deepEqual(capturedPayload.customer_update, { address: "auto" })
    assert.deepEqual(capturedPayload.metadata, {
      purpose: "background_purchase",
      orderId: "order_123",
      userId: "user_123",
      schemaVersion: "2",
      taxMode: "stripe",
      taxCode: "txcd_10000000",
      taxBehavior: "exclusive",
    })
    assert.deepEqual(capturedPayload.payment_intent_data.metadata, capturedPayload.metadata)
    assert.equal(capturedPayload.line_items.length, 2)
    assert.deepEqual(capturedPayload.line_items.map((item) => ({
      name: item.price_data.product_data.name,
      amount: item.price_data.unit_amount,
      currency: item.price_data.currency,
      quantity: item.quantity,
      taxCode: item.price_data.product_data.tax_code,
      taxBehavior: item.price_data.tax_behavior,
    })), [
      {
        name: "Aurora",
        amount: 100,
        currency: "usd",
        quantity: 1,
        taxCode: "txcd_10000000",
        taxBehavior: "exclusive",
      },
      {
        name: "Vortex",
        amount: 100,
        currency: "usd",
        quantity: 1,
        taxCode: "txcd_10000000",
        taxBehavior: "exclusive",
      },
    ])
    assert.deepEqual(capturedOptions, {
      idempotencyKey: "background-purchase:order_123:attempt:2",
    })
    assert.equal(Object.hasOwn(capturedPayload, "client_reference_id"), false)
  })

  it("never creates paid checkout when automatic tax or its operator readiness is absent", async () => {
    for (const env of [
      readyEnv({ BACKGROUND_COMMERCE_TAX_MODE: "disabled" }),
      readyEnv({ BACKGROUND_COMMERCE_TAX_PRODUCT_CODE: "" }),
      readyEnv({ BACKGROUND_COMMERCE_TAX_PRODUCT_CODE: "digital-background" }),
      readyEnv({ BACKGROUND_COMMERCE_TAX_PROVIDER_READY: "false" }),
      readyEnv({ BACKGROUND_COMMERCE_TAX_REGISTRATIONS_READY: "false" }),
    ]) {
      let createCalls = 0
      await assert.rejects(
        () => createBackgroundPurchaseCheckoutSession({
          orderId: "order_tax",
          userId: "user_123",
          checkoutAttempt: 1,
          customerId: "cus_123",
          items: order({ items: order().items.slice(0, 1) }).items,
          legalConsent: currentConsent(),
          purchaseCountry: "US",
          successUrl: "https://massagelab.test/account",
          cancelUrl: "https://massagelab.test/account",
          now: NOW,
          env,
          stripeClient: {
            checkout: {
              sessions: {
                create: async () => {
                  createCalls += 1
                  return { id: "cs_tax", url: "https://checkout.stripe.com/c/tax" }
                },
              },
            },
          },
        }),
        (error) => error?.code === "TAX_NOT_READY",
      )
      assert.equal(createCalls, 0)
    }
  })

  it("retries a connection failure with the identical payload and idempotency key", async () => {
    const attempts = []
    const session = await createBackgroundPurchaseCheckoutSession({
      orderId: "order_connection_race",
      userId: "user_123",
      checkoutAttempt: 1,
      customerId: "cus_123",
      items: order({ items: order().items.slice(0, 1) }).items,
      legalConsent: currentConsent(),
      purchaseCountry: "US",
      successUrl: "https://massagelab.test/account?backgroundPurchase=success",
      cancelUrl: "https://massagelab.test/account?backgroundPurchase=cancelled",
      now: NOW,
      env: readyEnv(),
      stripeClient: {
        checkout: {
          sessions: {
            create: async (payload, options) => {
              attempts.push({ payload, options })
              if (attempts.length === 1) {
                throw Object.assign(new Error("connection lost after send"), {
                  type: "StripeConnectionError",
                })
              }
              return { id: "cs_connection_race", url: "https://checkout.stripe.com/c/recovered" }
            },
          },
        },
      },
    })

    assert.equal(session.id, "cs_connection_race")
    assert.equal(attempts.length, 2)
    assert.strictEqual(attempts[1].payload, attempts[0].payload)
    assert.strictEqual(attempts[1].options, attempts[0].options)
    assert.equal(attempts[0].options.idempotencyKey, "background-purchase:order_connection_race:attempt:1")
  })

  it("treats only retrieved US processor country evidence as fulfillment-safe", () => {
    assert.deepEqual(getBackgroundPurchaseCheckoutSessionEvidence({
      status: "complete",
      payment_status: "paid",
      customer_details: { address: { country: "us" } },
    }), {
      status: "complete",
      paymentStatus: "paid",
      purchaseCountry: "US",
      paid: true,
      reviewRequired: false,
    })
    for (const country of [null, "CA"]) {
      assert.equal(getBackgroundPurchaseCheckoutSessionEvidence({
        status: "complete",
        payment_status: "paid",
        customer_details: country ? { address: { country } } : null,
      }).reviewRequired, true)
    }
  })
})

describe("background checkout route", () => {
  it("requires a signed-in database-verified account and fresh explicit consent", async () => {
    const anonymous = checkoutHarness({ getSessionUserId: async () => null })
    let response = await createBackgroundCheckoutPostHandler(anonymous.deps)(request(consentInput()))
    assert.equal(response.status, 401)
    assert.deepEqual(await response.json(), {
      error: "AUTH_REQUIRED",
      message: "Sign in to continue.",
    })

    const unverified = checkoutHarness({
      loadUser: async () => ({
        id: "user_123",
        email: "user@example.com",
        name: "User",
        emailVerified: null,
      }),
    })
    response = await createBackgroundCheckoutPostHandler(unverified.deps)(request(consentInput()))
    assert.equal(response.status, 403)
    assert.equal((await response.json()).error, "EMAIL_VERIFICATION_REQUIRED")

    const staleConsent = checkoutHarness()
    response = await createBackgroundCheckoutPostHandler(staleConsent.deps)(request(consentInput({
      acceptedLegalDocuments: [],
    })))
    assert.equal(response.status, 400)
    assert.equal((await response.json()).error, "LEGAL_CONSENT_REQUIRED")
    assert.equal(staleConsent.calls.some(([name]) => name === "prepare"), false)

    const nonUs = checkoutHarness()
    response = await createBackgroundCheckoutPostHandler(nonUs.deps)(request(consentInput({
      purchaseCountry: "CA",
    })))
    assert.equal(response.status, 403)
    assert.equal((await response.json()).error, "COUNTRY_UNAVAILABLE")
  })

  it("prepares, creates, and conditionally associates Checkout outside database transactions", async () => {
    const harness = checkoutHarness()
    const response = await createBackgroundCheckoutPostHandler(harness.deps)(request(consentInput()))

    assert.equal(response.status, 200)
    assert.deepEqual(await response.json(), {
      url: "https://checkout.stripe.com/c/pay",
      orderId: "order_123",
    })
    assert.deepEqual(harness.calls.map(([name]) => name), [
      "prepare",
      "customer",
      "stripe-create",
      "persist",
    ])
    const prepareInput = harness.calls[0][1]
    assert.equal(prepareInput.userId, "user_123")
    assert.deepEqual(prepareInput.legalAcceptance, currentConsent())
    const checkoutInput = harness.calls[2][1]
    assert.equal(checkoutInput.customerId, "cus_123")
    assert.equal(checkoutInput.checkoutAttempt, 1)
    for (const [rawUrl, status] of [
      [checkoutInput.successUrl, "success"],
      [checkoutInput.cancelUrl, "cancelled"],
    ]) {
      const returnUrl = new URL(rawUrl)
      assert.equal(returnUrl.origin, "https://massagelab.test")
      assert.equal(returnUrl.pathname, "/account")
      assert.equal(returnUrl.searchParams.get("backgroundPurchase"), status)
      assert.equal(returnUrl.searchParams.get("orderId"), "order_123")
    }
  })

  it("starts the processor expiry after delayed customer setup and persists Stripe's exact deadline", async () => {
    const helperCreateNow = new Date(NOW.getTime() + 2 * 60 * 1000)
    let currentNow = NOW
    const stripeAttempts = []
    const persisted = []
    const harness = checkoutHarness({
      now: () => currentNow,
      ensureCustomer: async () => {
        harness.calls.push(["customer"])
        currentNow = helperCreateNow
        return { stripeCustomerId: "cus_123" }
      },
      createCheckoutSession: async (input) => createBackgroundPurchaseCheckoutSession({
        ...input,
        stripeClient: {
          checkout: {
            sessions: {
              create: async (payload, options) => {
                stripeAttempts.push({ payload, options })
                if (stripeAttempts.length === 1) {
                  throw Object.assign(new Error("connection lost after send"), {
                    type: "StripeConnectionError",
                  })
                }
                return {
                  id: "cs_delayed_setup",
                  url: "https://checkout.stripe.com/c/delayed",
                  expires_at: payload.expires_at,
                  status: "open",
                  payment_status: "unpaid",
                }
              },
            },
          },
        },
      }),
      persistCheckoutSession: async (input) => {
        harness.calls.push(["persist", input])
        persisted.push(input)
        return true
      },
    })

    const response = await createBackgroundCheckoutPostHandler(harness.deps)(request(consentInput()))

    assert.equal(response.status, 200)
    assert.equal(stripeAttempts.length, 2)
    assert.equal(
      stripeAttempts[0].payload.expires_at,
      Math.floor(helperCreateNow.getTime() / 1000) + 30 * 60,
    )
    assert.notEqual(
      stripeAttempts[0].payload.expires_at,
      Math.floor(new Date(harness.preparedOrder.expiresAt).getTime() / 1000),
    )
    assert.strictEqual(stripeAttempts[1].payload, stripeAttempts[0].payload)
    assert.strictEqual(stripeAttempts[1].options, stripeAttempts[0].options)
    assert.deepEqual(persisted, [{
      userId: "user_123",
      orderId: "order_123",
      sessionId: "cs_delayed_setup",
      expiresAt: new Date((Math.floor(helperCreateNow.getTime() / 1000) + 30 * 60) * 1000),
    }])
  })

  it("allows a subscriber to purchase permanent ownership without plan-name branching", async () => {
    const harness = checkoutHarness({
      loadUser: async () => ({
        id: "user_123",
        email: "subscriber@example.com",
        name: "Subscriber",
        emailVerified: NOW,
        membershipLevel: "SUPPORTER",
      }),
    })
    const response = await createBackgroundCheckoutPostHandler(harness.deps)(request(consentInput()))

    assert.equal(response.status, 200)
    assert.equal(harness.calls.some(([name]) => name === "stripe-create"), true)
  })

  it("returns a PREPARING order to a retryable state after Stripe creation fails", async () => {
    const harness = checkoutHarness({
      createCheckoutSession: async () => {
        throw new Error("processor secret that must not leak")
      },
    })
    const response = await createBackgroundCheckoutPostHandler(harness.deps)(request(consentInput()))
    const body = await response.json()

    assert.equal(response.status, 500)
    assert.deepEqual(body, {
      error: "UNKNOWN",
      message: "Unexpected commerce processing error.",
    })
    assert.equal(JSON.stringify(body).includes("processor secret"), false)
    assert.equal(harness.calls.some(([name]) => name === "failure"), true)
  })

  it("keeps indeterminate connection and 5xx creation outcomes reserved for reconciliation", async () => {
    for (const processorError of [
      Object.assign(new Error("connection outcome unknown"), {
        type: "StripeConnectionError",
      }),
      Object.assign(new Error("server outcome unknown"), {
        type: "StripeAPIError",
        statusCode: 500,
      }),
    ]) {
      const checkoutInputs = []
      const harness = checkoutHarness({
        createCheckoutSession: async (input) => {
          checkoutInputs.push(input)
          throw processorError
        },
      })
      const response = await createBackgroundCheckoutPostHandler(harness.deps)(request(consentInput()))

      assert.equal(response.status, 409)
      assert.deepEqual(await response.json(), {
        error: "PAYMENT_PENDING",
        message: "Your payment is still processing.",
      })
      assert.equal(checkoutInputs.length, 1)
      assert.equal(checkoutInputs[0].orderId, "order_123")
      assert.equal(checkoutInputs[0].checkoutAttempt, 1)
      assert.equal(harness.calls.some(([name]) => name === "indeterminate"), true)
      assert.equal(harness.calls.some(([name]) => name === "failure"), false)
      assert.equal(harness.calls.some(([name]) => name === "release"), false)
    }
  })

  it("protects an unbound indeterminate order until its original Checkout window expires", async () => {
    let currentNow = NOW
    let localOrder = {
      id: "order_123",
      userId: "user_123",
      status: "PREPARING",
      stripeCheckoutSessionId: null,
      reservationExpiresAt: new Date(NOW.getTime() + 30 * 60 * 1000),
    }
    const stripeAttempts = []
    const stripeClient = {
      checkout: {
        sessions: {
          create: async (payload, options) => {
            stripeAttempts.push({ payload, options })
            if (stripeAttempts.length <= 2) {
              throw Object.assign(new Error("connection outcome unknown"), {
                type: "StripeConnectionError",
              })
            }
            throw new Error("later browser request must not create another Session")
          },
        },
      },
    }
    const harness = checkoutHarness({
      now: () => currentNow,
      prepareOrder: async (input) => {
        harness.calls.push(["prepare", input])
        return { ...harness.preparedOrder, status: localOrder.status }
      },
      createCheckoutSession: async (input) => createBackgroundPurchaseCheckoutSession({
        ...input,
        stripeClient,
      }),
      markCheckoutIndeterminate: async (input) => {
        harness.calls.push(["indeterminate", input])
        localOrder = { ...localOrder, status: "AWAITING_PAYMENT" }
        return true
      },
      loadOrder: async () => localOrder,
      releaseUnpaidOrder: async (input) => {
        harness.calls.push(["release", input])
        localOrder = { ...localOrder, status: "PAYMENT_FAILED", reservationExpiresAt: null }
        return true
      },
    })
    const handler = createBackgroundCheckoutPostHandler(harness.deps)

    const firstResponse = await handler(request(consentInput()))
    assert.equal(firstResponse.status, 409)
    assert.equal((await firstResponse.json()).error, "PAYMENT_PENDING")
    assert.equal(localOrder.status, "AWAITING_PAYMENT")
    assert.equal(localOrder.stripeCheckoutSessionId, null)

    for (const elapsedMinutes of [1, 10]) {
      currentNow = new Date(NOW.getTime() + elapsedMinutes * 60 * 1000)
      const laterResponse = await handler(request(consentInput()))
      assert.equal(laterResponse.status, 409)
      assert.equal((await laterResponse.json()).error, "PAYMENT_PENDING")
      assert.equal(localOrder.status, "AWAITING_PAYMENT")
      assert.equal(localOrder.stripeCheckoutSessionId, null)
    }

    currentNow = new Date(NOW.getTime() + 31 * 60 * 1000)
    const expiredResponse = await handler(request(consentInput()))
    assert.equal(expiredResponse.status, 409)
    assert.equal((await expiredResponse.json()).error, "STALE_CONCURRENCY")
    assert.equal(localOrder.status, "PAYMENT_FAILED")
    const releaseInput = harness.calls.find(([name]) => name === "release")[1]
    assert.deepEqual(releaseInput.allowedStatuses, ["AWAITING_PAYMENT"])
    assert.equal(releaseInput.reasonCode, "SESSIONLESS_CHECKOUT_EXPIRED")
    assert.equal(releaseInput.reservationExpiresAtLte.toISOString(), currentNow.toISOString())

    assert.equal(stripeAttempts.length, 2)
    assert.equal(
      stripeAttempts[0].payload.expires_at,
      Math.floor(NOW.getTime() / 1000) + 30 * 60,
    )
    assert.strictEqual(stripeAttempts[1].payload, stripeAttempts[0].payload)
    assert.strictEqual(stripeAttempts[1].options, stripeAttempts[0].options)
    assert.equal(stripeAttempts[0].options.idempotencyKey, "background-purchase:order_123:attempt:1")
    assert.equal(harness.calls.filter(([name]) => name === "prepare").length, 4)
    assert.equal(harness.calls.filter(([name]) => name === "customer").length, 1)
    assert.equal(harness.calls.some(([name]) => name === "persist"), false)
  })

  it("retrieves a later bound order only when its Session identifier matches", async () => {
    const preparedOrder = order({ status: "AWAITING_PAYMENT" })
    const harness = checkoutHarness({
      prepareOrder: async (input) => {
        harness.calls.push(["prepare", input])
        return preparedOrder
      },
      loadOrder: async () => ({
        id: preparedOrder.orderId,
        userId: "user_123",
        status: "AWAITING_PAYMENT",
        stripeCheckoutSessionId: "cs_bound",
      }),
      createCheckoutSession: async () => {
        throw new Error("bound order must not create another Session")
      },
      retrieveCheckoutSession: async (sessionId) => {
        harness.calls.push(["stripe-retrieve", sessionId])
        return {
          id: sessionId,
          url: "https://checkout.stripe.com/c/bound",
          status: "open",
          payment_status: "unpaid",
        }
      },
    })

    const response = await createBackgroundCheckoutPostHandler(harness.deps)(request(consentInput()))

    assert.equal(response.status, 200)
    assert.deepEqual(await response.json(), {
      url: "https://checkout.stripe.com/c/bound",
      orderId: "order_123",
    })
    assert.deepEqual(harness.calls.filter(([name]) => name.startsWith("stripe")), [
      ["stripe-retrieve", "cs_bound"],
    ])
    assert.equal(harness.calls.some(([name]) => name === "customer"), false)
  })

  it("releases only definite Stripe request rejections without leaking processor details", async () => {
    const harness = checkoutHarness({
      createCheckoutSession: async () => {
        throw Object.assign(new Error("invalid processor detail"), {
          type: "StripeInvalidRequestError",
          statusCode: 400,
        })
      },
    })
    const response = await createBackgroundCheckoutPostHandler(harness.deps)(request(consentInput()))
    const body = await response.json()

    assert.equal(response.status, 500)
    assert.equal(body.error, "UNKNOWN")
    assert.equal(JSON.stringify(body).includes("invalid processor detail"), false)
    assert.equal(harness.calls.some(([name]) => name === "failure"), true)
    assert.equal(harness.calls.some(([name]) => name === "indeterminate"), false)
  })

  it("retrieves and expires an ID-bearing malformed Session before releasing its reservation", async () => {
    let retrievalCount = 0
    const harness = checkoutHarness({
      createCheckoutSession: async () => ({ id: "cs_malformed" }),
      loadOrder: async () => ({
        id: "order_123",
        userId: "user_123",
        status: "PREPARING",
        stripeCheckoutSessionId: null,
      }),
      retrieveCheckoutSession: async (sessionId) => {
        retrievalCount += 1
        harness.calls.push(["stripe-retrieve", sessionId])
        return retrievalCount === 1
          ? { id: sessionId, status: "open", payment_status: "unpaid" }
          : { id: sessionId, status: "expired", payment_status: "unpaid" }
      },
    })
    const response = await createBackgroundCheckoutPostHandler(harness.deps)(request(consentInput()))

    assert.equal(response.status, 409)
    assert.deepEqual(harness.calls.filter(([name]) => name.startsWith("stripe")).map(([name, value]) => [name, value]), [
      ["stripe-retrieve", "cs_malformed"],
      ["stripe-expire", "cs_malformed"],
      ["stripe-retrieve", "cs_malformed"],
    ])
    assert.equal(harness.calls.some(([name]) => name === "release"), true)
    assert.equal(harness.calls.some(([name]) => name === "failure"), false)
  })

  it("keeps malformed paid and async-pending Sessions reserved and monotonic", async () => {
    for (const processorSession of [
      {
        id: "cs_malformed",
        status: "complete",
        payment_status: "paid",
        customer_details: { address: { country: "US" } },
      },
      {
        id: "cs_malformed",
        status: "complete",
        payment_status: "unpaid",
        customer_details: { address: { country: "US" } },
      },
    ]) {
      const harness = checkoutHarness({
        createCheckoutSession: async () => ({ id: "cs_malformed" }),
        loadOrder: async () => ({
          id: "order_123",
          userId: "user_123",
          status: "PREPARING",
          stripeCheckoutSessionId: null,
        }),
        retrieveCheckoutSession: async () => processorSession,
      })
      const response = await createBackgroundCheckoutPostHandler(harness.deps)(request(consentInput()))

      assert.equal(response.status, 409)
      assert.equal((await response.json()).error, "PAYMENT_PENDING")
      assert.equal(harness.calls.some(([name]) => name === "indeterminate"), true)
      assert.equal(harness.calls.some(([name]) => name === "release"), false)
      assert.equal(harness.calls.some(([name]) => name === "failure"), false)
    }
  })

  it("expires an orphaned open Session before releasing a lost-race reservation", async () => {
    let retrievalCount = 0
    const harness = checkoutHarness({
      persistCheckoutSession: async () => false,
      loadOrder: async () => ({
        id: "order_123",
        userId: "user_123",
        status: "PREPARING",
        stripeCheckoutSessionId: null,
      }),
      retrieveCheckoutSession: async (sessionId) => {
        retrievalCount += 1
        harness.calls.push(["stripe-retrieve", sessionId])
        return retrievalCount === 1
          ? { id: sessionId, status: "open", payment_status: "unpaid", customer_details: null }
          : { id: sessionId, status: "expired", payment_status: "unpaid", customer_details: null }
      },
    })
    const response = await createBackgroundCheckoutPostHandler(harness.deps)(request(consentInput()))

    assert.equal(response.status, 409)
    const names = harness.calls.map(([name]) => name)
    assert.ok(names.indexOf("stripe-expire") > names.indexOf("stripe-retrieve"))
    assert.ok(names.indexOf("release") > names.indexOf("stripe-expire"))
  })

  it("retrieves a race-winning associated Session before returning its URL", async () => {
    const harness = checkoutHarness({
      persistCheckoutSession: async () => false,
    })
    const response = await createBackgroundCheckoutPostHandler(harness.deps)(request(consentInput()))

    assert.equal(response.status, 200)
    assert.deepEqual(await response.json(), {
      url: "https://checkout.stripe.com/c/pay",
      orderId: "order_123",
    })
    assert.equal(harness.calls.some(([name]) => name === "stripe-retrieve"), true)
    assert.equal(harness.calls.some(([name]) => name === "stripe-expire"), false)
  })

  it("never releases a paid lost-race Session and sends invalid final country to review", async () => {
    const harness = checkoutHarness({
      persistCheckoutSession: async () => false,
      loadOrder: async () => ({
        id: "order_123",
        userId: "user_123",
        status: "PREPARING",
        stripeCheckoutSessionId: null,
      }),
      retrieveCheckoutSession: async () => ({
        id: "cs_123",
        status: "complete",
        payment_status: "paid",
        customer_details: { address: { country: "CA" } },
      }),
    })
    const response = await createBackgroundCheckoutPostHandler(harness.deps)(request(consentInput()))

    assert.equal(response.status, 202)
    assert.equal((await response.json()).status, "REVIEW_REQUIRED")
    assert.equal(harness.calls.some(([name]) => name === "release"), false)
    assert.equal(harness.calls.some(([name]) => name === "review"), true)
  })
})

describe("background checkout cancellation", () => {
  it("releases a sessionless indeterminate order only after its local Checkout window expires", async () => {
    for (const [reservationExpiresAt, expectedStatus] of [
      [new Date(NOW.getTime() + 1), 409],
      [new Date(NOW.getTime() - 1), 200],
    ]) {
      const harness = checkoutHarness({
        loadOrder: async () => ({
          id: "order_123",
          userId: "user_123",
          status: "AWAITING_PAYMENT",
          stripeCheckoutSessionId: null,
          reservationExpiresAt,
        }),
      })
      const response = await createBackgroundCheckoutCancelPostHandler(harness.deps)(request({
        orderId: "order_123",
      }))

      assert.equal(response.status, expectedStatus)
      assert.equal(harness.calls.some(([name]) => name === "release"), expectedStatus === 200)
      if (expectedStatus === 200) {
        const releaseInput = harness.calls.find(([name]) => name === "release")[1]
        assert.deepEqual(releaseInput.allowedStatuses, ["AWAITING_PAYMENT"])
        assert.equal(releaseInput.reasonCode, "SESSIONLESS_CHECKOUT_EXPIRED")
        assert.equal(releaseInput.reservationExpiresAtLte.toISOString(), NOW.toISOString())
      }
    }
  })

  it("moves an indeterminate PREPARING order to durable AWAITING_PAYMENT state", async () => {
    const events = []
    const updates = []
    const prismaClient = {
      $transaction: async (callback) => callback({
        commerceOrder: {
          findUnique: async () => ({
            id: "order_123",
            userId: "user_123",
            status: "PREPARING",
            stripeCheckoutSessionId: null,
          }),
          updateMany: async (args) => {
            updates.push(args)
            return { count: 1 }
          },
        },
        commerceEvent: {
          create: async ({ data }) => {
            events.push(data)
            return data
          },
        },
      }),
    }

    assert.equal(await markBackgroundCheckoutIndeterminate(prismaClient, {
      userId: "user_123",
      orderId: "order_123",
      sessionId: "cs_indeterminate",
      reasonCode: "CHECKOUT_OUTCOME_INDETERMINATE",
    }), true)
    assert.equal(updates[0].data.status, "AWAITING_PAYMENT")
    assert.equal(updates[0].data.stripeCheckoutSessionId, "cs_indeterminate")
    assert.equal(Object.hasOwn(updates[0].data, "reservationExpiresAt"), false)
    assert.equal(events[0].eventType, "CHECKOUT_RECONCILIATION_REQUIRED")
  })

  it("binds a retried Session to the same indeterminate active order", async () => {
    const events = []
    const updates = []
    const prismaClient = {
      $transaction: async (callback) => callback({
        commerceOrder: {
          findUnique: async () => ({
            id: "order_123",
            userId: "user_123",
            status: "AWAITING_PAYMENT",
            stripeCheckoutSessionId: null,
          }),
          updateMany: async (args) => {
            updates.push(args)
            return { count: 1 }
          },
        },
        commerceEvent: {
          create: async ({ data }) => {
            events.push(data)
            return data
          },
        },
      }),
    }

    assert.equal(await persistBackgroundCheckoutSession(prismaClient, {
      userId: "user_123",
      orderId: "order_123",
      sessionId: "cs_recovered",
      expiresAt: new Date(NOW.getTime() + 30 * 60 * 1000),
    }), true)
    assert.equal(updates[0].where.status, "AWAITING_PAYMENT")
    assert.equal(updates[0].data.stripeCheckoutSessionId, "cs_recovered")
    assert.equal(events[0].eventType, "CHECKOUT_SESSION_RECOVERED")
  })

  it("records the exact won source state when an unpaid reservation is released", async () => {
    const events = []
    const updates = []
    const prismaClient = {
      $transaction: async (callback) => callback({
        commerceOrder: {
          findUnique: async () => ({
            id: "order_123",
            userId: "user_123",
            status: "AWAITING_PAYMENT",
            stripeCheckoutSessionId: "cs_123",
          }),
          updateMany: async (args) => {
            updates.push(args)
            return { count: 1 }
          },
        },
        commerceEvent: {
          create: async ({ data }) => {
            events.push(data)
            return data
          },
        },
      }),
    }

    assert.equal(await releaseBackgroundCheckoutOrder(prismaClient, {
      userId: "user_123",
      orderId: "order_123",
      expectedSessionId: "cs_123",
      allowedStatuses: ["PREPARING", "AWAITING_PAYMENT"],
      processorStatus: "expired",
      paymentStatus: "unpaid",
      terminalStatus: "CANCELED",
      reasonCode: "CUSTOMER_CANCELED",
    }), true)
    assert.equal(events[0].fromState, "AWAITING_PAYMENT")
    assert.deepEqual(updates[0].where.status, "AWAITING_PAYMENT")
  })

  it("expires and re-retrieves an open unpaid Session before conditional release", async () => {
    const harness = checkoutHarness()
    let retrievalCount = 0
    harness.deps.loadOrder = async () => ({
      id: "order_123",
      userId: "user_123",
      status: "AWAITING_PAYMENT",
      stripeCheckoutSessionId: "cs_123",
    })
    harness.deps.retrieveCheckoutSession = async (sessionId) => {
      retrievalCount += 1
      harness.calls.push(["stripe-retrieve", sessionId])
      return retrievalCount === 1
        ? { id: sessionId, status: "open", payment_status: "unpaid", customer_details: null }
        : { id: sessionId, status: "expired", payment_status: "unpaid", customer_details: null }
    }

    const response = await createBackgroundCheckoutCancelPostHandler(harness.deps)(request({
      orderId: "order_123",
    }))

    assert.equal(response.status, 200)
    assert.deepEqual(await response.json(), { orderId: "order_123", status: "CANCELED" })
    assert.deepEqual(harness.calls.filter(([name]) => name.startsWith("stripe")).map(([name]) => name), [
      "stripe-retrieve",
      "stripe-expire",
      "stripe-retrieve",
    ])
    assert.equal(harness.calls.at(-1)[0], "release")
  })

  it("does not release paid or async-pending Sessions", async () => {
    for (const processorSession of [
      {
        id: "cs_123",
        status: "complete",
        payment_status: "paid",
        customer_details: { address: { country: "US" } },
      },
      {
        id: "cs_123",
        status: "complete",
        payment_status: "unpaid",
        customer_details: { address: { country: "US" } },
      },
    ]) {
      const harness = checkoutHarness({
        retrieveCheckoutSession: async () => processorSession,
      })
      const response = await createBackgroundCheckoutCancelPostHandler(harness.deps)(request({
        orderId: "order_123",
      }))

      assert.equal(response.status, 409)
      assert.equal((await response.json()).error, "PAYMENT_PENDING")
      assert.equal(harness.calls.some(([name]) => name === "release"), false)
    }
  })

  it("re-retrieves after an expiration race and preserves the newly paid Session", async () => {
    let retrievalCount = 0
    const harness = checkoutHarness({
      retrieveCheckoutSession: async (sessionId) => {
        retrievalCount += 1
        return retrievalCount === 1
          ? { id: sessionId, status: "open", payment_status: "unpaid", customer_details: null }
          : {
              id: sessionId,
              status: "complete",
              payment_status: "paid",
              customer_details: { address: { country: "US" } },
            }
      },
      expireCheckoutSession: async () => {
        throw new Error("Session completed before expiration")
      },
    })
    const response = await createBackgroundCheckoutCancelPostHandler(harness.deps)(request({
      orderId: "order_123",
    }))

    assert.equal(response.status, 409)
    assert.equal((await response.json()).error, "PAYMENT_PENDING")
    assert.equal(retrievalCount, 2)
    assert.equal(harness.calls.some(([name]) => name === "release"), false)
  })

  it("rejects cancellation for an order not owned by the authenticated database user", async () => {
    const harness = checkoutHarness({
      loadOrder: async () => ({
        id: "order_123",
        userId: "someone_else",
        status: "AWAITING_PAYMENT",
        stripeCheckoutSessionId: "cs_123",
      }),
    })
    const response = await createBackgroundCheckoutCancelPostHandler(harness.deps)(request({
      orderId: "order_123",
    }))

    assert.equal(response.status, 409)
    assert.equal((await response.json()).error, "STALE_CONCURRENCY")
    assert.equal(harness.calls.some(([name]) => name.startsWith("stripe")), false)
  })
})
