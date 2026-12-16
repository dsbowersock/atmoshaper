import assert from "node:assert/strict"
import { describe, it } from "node:test"
import {
  EMPTY_BACKGROUND_COMMERCE_STATE,
  backgroundCardCommerceState,
  backgroundCommerceReducer,
  buildBackgroundCartAuthReturnPath,
  formatCommerceAmount,
  hasActivePermanentOwnership,
  normalizeBackgroundCommerceSnapshot,
  shouldApplyPreferenceOwnershipProof,
} from "../lib/background-commerce-client.js"

const EMPTY_SNAPSHOT = {
  creditBalance: 0,
  ownedBackgroundIds: [],
  ownerships: [],
  cart: {
    items: [],
    reservedOrder: null,
    subtotalAmount: 0,
    currency: "usd",
    notices: [],
  },
  recentOrders: [],
}

function snapshot(overrides = {}) {
  return {
    ...structuredClone(EMPTY_SNAPSHOT),
    ...overrides,
  }
}

describe("background commerce snapshot normalization", () => {
  it("returns a safe empty public shape for invalid payloads", () => {
    assert.deepEqual(normalizeBackgroundCommerceSnapshot(null), EMPTY_SNAPSHOT)
    assert.deepEqual(normalizeBackgroundCommerceSnapshot("invalid"), EMPTY_SNAPSHOT)
    assert.deepEqual(normalizeBackgroundCommerceSnapshot([]), EMPTY_SNAPSHOT)
  })

  it("normalizes public fields, money, ownership, cart order, and recent-order limits", () => {
    const value = normalizeBackgroundCommerceSnapshot({
      creditBalance: -3,
      ownedBackgroundIds: ["aurora", "", "aurora", "photon", 7],
      ownerships: [
        {
          backgroundId: "aurora",
          source: "purchase",
          status: "active",
          acquiredAt: "2026-07-20T10:00:00.000Z",
          stripePaymentIntentId: "pi_private",
        },
        {
          backgroundId: "photon",
          source: "credit",
          status: "refund_pending",
          acquiredAt: "2026-07-20T11:00:00.000Z",
        },
        { backgroundId: "unknown", source: "gift", status: "active", acquiredAt: "not-a-date" },
      ],
      cart: {
        items: [
          {
            productType: "background",
            productKey: "zeta",
            displayName: "Zeta",
            unitAmount: 100,
            currency: "usd",
            availableForPurchase: true,
            internalId: "private",
          },
          {
            productType: "background",
            productKey: "alpha",
            displayName: "Alpha",
            unitAmount: 100.5,
            currency: "usd",
            availableForPurchase: true,
          },
          {
            productType: "background",
            productKey: "alpha",
            displayName: "Duplicate",
            unitAmount: 100,
            currency: "usd",
            availableForPurchase: true,
          },
        ],
        reservedOrder: {
          orderId: "order-reserved",
          expiresAt: "2026-07-22T20:00:00.000Z",
          stripeCheckoutSessionId: "cs_private",
        },
        subtotalAmount: 200,
        currency: "CAD",
        notices: [
          { code: "OWNED_ITEM_REMOVED", productKey: "owned", detail: "private" },
          { code: "UNKNOWN_NOTICE", productKey: "ignored" },
        ],
      },
      recentOrders: Array.from({ length: 14 }, (_, index) => ({
        id: `order-${index}`,
        status: index === 0 ? "PAID" : "EXPIRED",
        itemCount: 1,
        subtotalAmount: 100,
        taxAmount: 0,
        totalAmount: 100,
        currency: "usd",
        createdAt: new Date(Date.UTC(2026, 6, 20, 12, index)).toISOString(),
        customerEmail: "private@example.test",
      })),
      privateRoot: "remove-me",
    })

    assert.equal(value.creditBalance, 0)
    assert.deepEqual(value.ownedBackgroundIds, ["aurora", "photon"])
    assert.deepEqual(value.ownerships, [
      {
        backgroundId: "aurora",
        source: "purchase",
        status: "active",
        acquiredAt: "2026-07-20T10:00:00.000Z",
      },
      {
        backgroundId: "photon",
        source: "credit",
        status: "refund_pending",
        acquiredAt: "2026-07-20T11:00:00.000Z",
      },
    ])
    assert.deepEqual(value.cart.items.map(({ productKey }) => productKey), ["alpha", "zeta"])
    assert.equal(value.cart.items[0].unitAmount, 100)
    assert.equal(value.cart.subtotalAmount, 200)
    assert.equal(value.cart.currency, "usd")
    assert.deepEqual(value.cart.reservedOrder, {
      orderId: "order-reserved",
      expiresAt: "2026-07-22T20:00:00.000Z",
    })
    assert.deepEqual(value.cart.notices, [{ code: "OWNED_ITEM_REMOVED", productKey: "owned" }])
    assert.equal(value.recentOrders.length, 10)
    assert.doesNotMatch(
      JSON.stringify(value),
      /pi_private|cs_private|private@example|privateRoot|internalId|detail/,
    )
  })

  it("normalizes the full frozen reservation without replacing the live cart", () => {
    const frozen = { productType: "background", productKey: "aurora", displayName: "Aurora",
      unitAmount: 100, currency: "usd", availableForPurchase: false }
    const quote = { currency: "usd", subtotalAmount: 100, items: [{ ...frozen, internalId: "private-line" }] }
    const reservation = { orderId: "order-reserved", expiresAt: "2026-07-22T20:00:00.000Z" }
    const later = { ...frozen, productKey: "nomad", displayName: "Nomad", availableForPurchase: true }
    const normalize = (reviewedCart, collectionOfferRevision) => normalizeBackgroundCommerceSnapshot({
      cart: {
        items: [frozen, later],
        subtotalAmount: 200,
        reservedOrder: { ...reservation, reviewedCart, collectionOfferRevision, stripeCheckoutSessionId: "private-session" },
      },
    }).cart
    const cart = normalize(quote)
    assert.deepEqual(cart.reservedOrder, { ...reservation, reviewedCart: { ...quote, items: [frozen] } })
    assert.deepEqual(cart.items.map(({ productKey }) => productKey), ["aurora", "nomad"])
    assert.equal(cart.subtotalAmount, 200)
    for (const malformed of [
      { ...quote, subtotalAmount: 200 },
      { ...quote, currency: "eur" },
      { ...quote, items: [{ ...frozen, currency: "eur" }] },
      { ...quote, items: [frozen, frozen] },
    ]) assert.deepEqual(normalize(malformed).reservedOrder, reservation)
    const collectionOfferRevision = "a".repeat(64)
    assert.deepEqual(normalize(quote, collectionOfferRevision).reservedOrder, { ...reservation, collectionOfferRevision })
  })

  it("rejects invalid cart prices instead of presenting them as free", () => {
    const invalidLine = normalizeBackgroundCommerceSnapshot({
      cart: {
        items: [
          {
            productType: "background",
            productKey: "negative",
            displayName: "Negative",
            unitAmount: -1,
            availableForPurchase: true,
          },
          {
            productType: "background",
            productKey: "valid",
            displayName: "Valid",
            unitAmount: 100,
            availableForPurchase: true,
          },
        ],
        subtotalAmount: 100,
      },
    })
    assert.deepEqual(invalidLine.cart.items.map(({ productKey }) => productKey), ["valid"])

    const invalidSubtotal = normalizeBackgroundCommerceSnapshot({
      cart: {
        items: [{
          productType: "background",
          productKey: "valid",
          displayName: "Valid",
          unitAmount: 100,
          availableForPurchase: true,
        }],
        reservedOrder: { orderId: "order", expiresAt: "2026-07-24T12:00:00.000Z" },
        subtotalAmount: -1,
        notices: [{ code: "OWNED_ITEM_REMOVED", productKey: "owned" }],
      },
    })
    assert.deepEqual(invalidSubtotal.cart, EMPTY_SNAPSHOT.cart)
  })

  it("accepts only known ownership statuses and nonnegative integer counts", () => {
    const value = normalizeBackgroundCommerceSnapshot({
      creditBalance: 2.8,
      ownerships: [
        { backgroundId: "a", source: "credit", status: "active", acquiredAt: "2026-07-20T10:00:00.000Z" },
        { backgroundId: "b", source: "purchase", status: "dispute_suspended", acquiredAt: "2026-07-20T10:00:00.000Z" },
        { backgroundId: "c", source: "purchase", status: "refund_revoked", acquiredAt: "2026-07-20T10:00:00.000Z" },
        { backgroundId: "d", source: "purchase", status: "dispute_revoked", acquiredAt: "2026-07-20T10:00:00.000Z" },
        { backgroundId: "e", source: "purchase", status: "retired", acquiredAt: "2026-07-20T10:00:00.000Z" },
        { backgroundId: "f", source: "purchase", status: "private_status", acquiredAt: "2026-07-20T10:00:00.000Z" },
      ],
      recentOrders: [{ id: "order", status: "PAID", itemCount: -2, subtotalAmount: -1, taxAmount: 2.5, totalAmount: 100, currency: "usd", createdAt: "invalid" }],
    })

    assert.equal(value.creditBalance, 0)
    assert.deepEqual(value.ownerships.map(({ status }) => status), [
      "active",
      "dispute_suspended",
      "refund_revoked",
      "dispute_revoked",
      "retired",
    ])
    assert.deepEqual(value.recentOrders, [])
  })
})

describe("commerce amount formatting", () => {
  it("formats integer cents as USD without trusting invalid input", () => {
    assert.equal(formatCommerceAmount(0), "$0.00")
    assert.equal(formatCommerceAmount(100), "$1.00")
    assert.equal(formatCommerceAmount(12345, "USD"), "$123.45")
    assert.equal(formatCommerceAmount(-1), "$0.00")
    assert.equal(formatCommerceAmount(1.5), "$0.00")
    assert.equal(formatCommerceAmount(100, "cad"), "$1.00")
  })
})

describe("background cart authentication return paths", () => {
  it("preserves the originating route and picker query while requesting the cart to reopen", () => {
    assert.equal(
      buildBackgroundCartAuthReturnPath(
        "/clock",
        "source=music&returnTo=%2Fmusic&panel=background",
      ),
      "/clock?source=music&returnTo=%2Fmusic&panel=background&commerceCart=open",
    )
    assert.equal(
      buildBackgroundCartAuthReturnPath("/chimer", ""),
      "/chimer?commerceCart=open",
    )
  })

  it("falls back to an app-local route for unsafe paths", () => {
    assert.equal(
      buildBackgroundCartAuthReturnPath("https://example.com", "panel=background"),
      "/?panel=background&commerceCart=open",
    )
  })

  it("allows colons as ordinary app-local path characters", () => {
    assert.equal(
      buildBackgroundCartAuthReturnPath("/reports/2026:07", "panel=background"),
      "/reports/2026:07?panel=background&commerceCart=open",
    )
  })

  it("rejects alternate unsafe paths and replaces stale cart markers", () => {
    for (const unsafePath of ["//example.com", "/\\example.com", "/\n//example.com"]) {
      assert.equal(
        buildBackgroundCartAuthReturnPath(unsafePath, "panel=background"),
        "/?panel=background&commerceCart=open",
      )
    }

    assert.equal(
      buildBackgroundCartAuthReturnPath(
        "/clock",
        "commerceCart=closed&panel=background",
      ),
      "/clock?commerceCart=open&panel=background",
    )

    assert.equal(
      buildBackgroundCartAuthReturnPath(
        "/clock",
        "commerceCart=open&panel=background",
        false,
      ),
      "/clock?panel=background",
    )

    const duplicateMarkerPath = buildBackgroundCartAuthReturnPath(
      "/clock#stale-cart",
      "panel=background&commerceCart=closed&commerceCart=open",
    )
    const duplicateMarkerUrl = new URL(duplicateMarkerPath, "https://massagelab.local")
    assert.equal(duplicateMarkerUrl.pathname, "/clock")
    assert.equal(duplicateMarkerUrl.hash, "")
    assert.equal(duplicateMarkerUrl.searchParams.get("panel"), "background")
    assert.deepEqual(duplicateMarkerUrl.searchParams.getAll("commerceCart"), ["open"])

    const markerRemovedPath = buildBackgroundCartAuthReturnPath(
      "/clock#stale-cart",
      "panel=background&commerceCart=closed&commerceCart=open",
      false,
    )
    const markerRemovedUrl = new URL(markerRemovedPath, "https://massagelab.local")
    assert.equal(markerRemovedUrl.pathname, "/clock")
    assert.equal(markerRemovedUrl.hash, "")
    assert.equal(markerRemovedUrl.searchParams.get("panel"), "background")
    assert.deepEqual(markerRemovedUrl.searchParams.getAll("commerceCart"), [])
  })
})

describe("background commerce reducer", () => {
  it("applies preference ownership only against the commerce revision it observed", () => {
    assert.equal(shouldApplyPreferenceOwnershipProof(4, 4), true)
    assert.equal(shouldApplyPreferenceOwnershipProof(4, 5), false)
    assert.equal(shouldApplyPreferenceOwnershipProof(-1, -1), false)
    assert.equal(shouldApplyPreferenceOwnershipProof("4", 4), false)
  })

  it("uses full snapshots and rejects stale fetch responses", () => {
    const loadingOne = backgroundCommerceReducer(EMPTY_BACKGROUND_COMMERCE_STATE, {
      type: "fetch-begin",
      requestId: "fetch-1",
    })
    const loadingTwo = backgroundCommerceReducer(loadingOne, {
      type: "fetch-begin",
      requestId: "fetch-2",
    })
    const stale = backgroundCommerceReducer(loadingTwo, {
      type: "fetch-success",
      requestId: "fetch-1",
      snapshot: snapshot({ creditBalance: 1 }),
    })
    assert.equal(stale, loadingTwo)

    const ready = backgroundCommerceReducer(stale, {
      type: "fetch-success",
      requestId: "fetch-2",
      snapshot: snapshot({ creditBalance: 2 }),
    })
    assert.equal(ready.status, "ready")
    assert.equal(ready.snapshot.creditBalance, 2)
    assert.equal(ready.pendingAction, null)
    assert.equal(ready.error, null)
  })

  it("preserves the last good snapshot through retryable failures", () => {
    const good = {
      status: "ready",
      snapshot: snapshot({ creditBalance: 2 }),
      pendingAction: null,
      error: null,
    }
    const mutating = backgroundCommerceReducer(good, {
      type: "mutation-begin",
      requestId: "mutation-1",
      action: "add-to-cart",
    })
    const failed = backgroundCommerceReducer(mutating, {
      type: "mutation-failure",
      requestId: "mutation-1",
      error: { code: "NETWORK_ERROR", message: "Try again." },
    })

    assert.equal(failed.status, "error")
    assert.equal(failed.snapshot.creditBalance, 2)
    assert.deepEqual(failed.error, { code: "NETWORK_ERROR", message: "Try again." })

    const redirecting = backgroundCommerceReducer(failed, {
      type: "checkout-redirect-begin",
      requestId: "checkout-1",
    })
    assert.equal(redirecting.status, "redirecting")
    const recovered = backgroundCommerceReducer(redirecting, {
      type: "checkout-redirect-failure",
      requestId: "checkout-1",
      error: { code: "CHECKOUT_UNAVAILABLE", message: "Checkout is unavailable." },
    })
    assert.equal(recovered.snapshot.creditBalance, 2)
    assert.equal(recovered.status, "error")
  })

  it("clears an exhausted credit balance only for the matching redemption response", () => {
    const good = {
      status: "ready",
      snapshot: snapshot({ creditBalance: 2 }),
      pendingAction: null,
      error: null,
    }
    const mutating = backgroundCommerceReducer(good, {
      type: "mutation-begin",
      requestId: "redeem-1",
      action: "redeem-credit",
    })
    const noCredits = {
      type: "mutation-failure",
      requestId: "redeem-1",
      error: { code: "NO_CREDITS_REMAINING", message: "No purchase credits remain." },
    }
    assert.equal(backgroundCommerceReducer(mutating, { ...noCredits, requestId: "redeem-0" }), mutating)
    const exhausted = backgroundCommerceReducer(mutating, noCredits)
    assert.deepEqual(exhausted.snapshot, { ...good.snapshot, creditBalance: 0 })
    const reloading = backgroundCommerceReducer(exhausted, { type: "fetch-begin", requestId: "fetch-1" })
    const refreshed = backgroundCommerceReducer(reloading, {
      type: "fetch-success",
      requestId: "fetch-1",
      snapshot: snapshot({ creditBalance: 1 }),
    })
    assert.equal(refreshed.snapshot.creditBalance, 1)
  })

  it("preserves mutation success when only its follow-up refresh fails", () => {
    const good = {
      status: "ready",
      snapshot: snapshot({ creditBalance: 2 }),
      pendingAction: null,
      error: null,
    }
    const mutating = backgroundCommerceReducer(good, {
      type: "mutation-begin",
      requestId: "mutation-refresh-1",
      action: "add-to-cart",
    })
    const refreshFailed = backgroundCommerceReducer(mutating, {
      type: "mutation-refresh-failure",
      requestId: "mutation-refresh-1",
      error: { code: "NETWORK_ERROR", message: "Current cart could not be refreshed." },
    })

    assert.equal(refreshFailed.status, "ready")
    assert.equal(refreshFailed.snapshot.creditBalance, 2)
    assert.equal(refreshFailed.pendingAction, null)
    assert.deepEqual(refreshFailed.error, {
      code: "NETWORK_ERROR",
      message: "Current cart could not be refreshed.",
    })
  })

  it("replaces rather than patches the snapshot after a mutation", () => {
    const state = {
      status: "ready",
      snapshot: snapshot({ creditBalance: 2, ownedBackgroundIds: ["old"] }),
      pendingAction: null,
      error: null,
    }
    const mutating = backgroundCommerceReducer(state, {
      type: "mutation-begin",
      requestId: "redeem-1",
      action: "redeem-credit",
    })
    const next = backgroundCommerceReducer(mutating, {
      type: "mutation-success",
      requestId: "redeem-1",
      snapshot: snapshot({ creditBalance: 1, ownedBackgroundIds: ["new"] }),
    })

    assert.deepEqual(next.snapshot.ownedBackgroundIds, ["new"])
    assert.equal(next.snapshot.creditBalance, 1)
  })

  it("reconciles newer ownership without inventing acquisition evidence", () => {
    const state = {
      status: "ready",
      snapshot: snapshot({
        creditBalance: 2,
        ownedBackgroundIds: ["revoked", "retained"],
        ownerships: [
          {
            backgroundId: "revoked",
            source: "purchase",
            status: "active",
            acquiredAt: "2026-07-20T10:00:00.000Z",
          },
          {
            backgroundId: "retained",
            source: "credit",
            status: "active",
            acquiredAt: "2026-07-20T11:00:00.000Z",
          },
          {
            backgroundId: "pending-reversal",
            source: "purchase",
            status: "refund_pending",
            acquiredAt: "2026-07-20T12:00:00.000Z",
          },
          {
            backgroundId: "restored",
            source: "purchase",
            status: "dispute_suspended",
            acquiredAt: "2026-07-20T13:00:00.000Z",
          },
        ],
      }),
      pendingAction: null,
      error: null,
    }
    const next = backgroundCommerceReducer(state, {
      type: "ownership-reconcile",
      ownedBackgroundIds: ["retained", "newly-owned", "restored"],
    })

    assert.deepEqual(next.snapshot.ownedBackgroundIds, ["retained", "newly-owned", "restored"])
    assert.deepEqual(
      next.snapshot.ownerships.map((ownership) => ownership.backgroundId),
      ["retained", "pending-reversal"],
    )
    assert.equal(next.snapshot.creditBalance, 2)
    assert.equal(backgroundCardCommerceState({
      background: { id: "pending-reversal", enabled: true, requiresSubscription: true },
      access: { canUse: true, accessSource: "subscription" },
      snapshot: next.snapshot,
    }).state, "included-subscription")
    assert.equal(backgroundCardCommerceState({
      background: { id: "restored", enabled: true, requiresSubscription: true },
      access: { canUse: true, accessSource: "ownership" },
      snapshot: next.snapshot,
    }).state, "owned")
  })
})

describe("background card commerce states", () => {
  const premium = { id: "premium", enabled: true, requiresSubscription: true }
  const free = { id: "free", enabled: true, requiresSubscription: false }

  it("resolves free, active ownership, subscription, and locked states", () => {
    assert.equal(backgroundCardCommerceState({
      background: free,
      access: { canUse: true, accessSource: "free" },
      snapshot: snapshot(),
    }).state, "free")

    for (const [source, state] of [["credit", "owned-credit"], ["purchase", "owned-purchase"]]) {
      const result = backgroundCardCommerceState({
        background: premium,
        access: { canUse: true, accessSource: "ownership" },
        snapshot: snapshot({
          creditBalance: 0,
          ownerships: [{ backgroundId: "premium", source, status: "active", acquiredAt: "2026-07-20T10:00:00.000Z" }],
        }),
      })
      assert.equal(result.state, state)
      assert.equal(result.canSelect, true)
    }

    const included = backgroundCardCommerceState({
      background: premium,
      access: { canUse: true, accessSource: "subscription" },
      snapshot: snapshot(),
    })
    assert.equal(included.state, "included-subscription")
    assert.equal(included.canSelect, true)
    assert.equal(included.showKeepPermanently, true)

    const temporary = backgroundCardCommerceState({
      background: premium,
      access: { canUse: true, accessSource: "temporary" },
      snapshot: snapshot(),
    })
    assert.equal(temporary.state, "included-temporary")
    assert.equal(temporary.canSelect, true)
    assert.equal(temporary.showKeepPermanently, true)
    assert.doesNotMatch(temporary.state, /subscription|membership/)

    const complimentary = backgroundCardCommerceState({
      background: premium,
      access: { canUse: true, accessSource: "complimentary" },
      snapshot: snapshot(),
    })
    assert.equal(complimentary.state, "included-complimentary")
    assert.equal(complimentary.canSelect, true)
    assert.equal(complimentary.showKeepPermanently, false)

    const administrative = backgroundCardCommerceState({
      background: premium,
      access: { canUse: true, accessSource: "admin" },
      snapshot: snapshot(),
    })
    assert.equal(administrative.state, "included-admin")
    assert.equal(administrative.canSelect, true)
    assert.equal(administrative.showKeepPermanently, true)

    const transientlyOwned = backgroundCardCommerceState({
      background: premium,
      access: { canUse: true, accessSource: "ownership" },
      snapshot: snapshot(),
    })
    assert.equal(transientlyOwned.state, "owned")
    assert.equal(transientlyOwned.canSelect, true)
    assert.equal(transientlyOwned.showKeepPermanently, false)
    assert.equal(transientlyOwned.ownershipSource, null)

    assert.equal(backgroundCardCommerceState({
      background: premium,
      access: { canUse: false, accessSource: "locked" },
      snapshot: snapshot({ creditBalance: 2 }),
    }).state, "locked-credit-available")
    assert.equal(backgroundCardCommerceState({
      background: premium,
      access: { canUse: false, accessSource: "locked" },
      snapshot: snapshot({ creditBalance: 0 }),
    }).state, "locked-no-credit")
  })

  it("shows an active collection acquisition as permanent and preserves membership after collection reversal", () => {
    const collection = {
      backgroundId: premium.id,
      source: "collection",
      status: "active",
      acquiredAt: "2026-07-20T10:00:00.000Z",
    }
    const cardFor = (access, row) => backgroundCardCommerceState({
      background: premium,
      access,
      snapshot: snapshot({ ownerships: [row] }),
    })
    const active = cardFor({ canUse: false, accessSource: "locked" }, collection)
    assert.equal(active.state, "owned-purchase")
    assert.equal(active.canSelect, true)
    assert.equal(active.ownershipSource, "collection")
    assert.equal(hasActivePermanentOwnership(active), true)

    const reversed = { ...collection, status: "refund_revoked" }
    const included = cardFor({ canUse: true, accessSource: "subscription" }, reversed)
    assert.equal(included.state, "included-subscription")
    assert.equal(included.canSelect, true)
    assert.equal(included.showKeepPermanently, true)
    assert.equal(hasActivePermanentOwnership(included), false)
    assert.equal(cardFor({ canUse: false, accessSource: "locked" }, reversed).state, "locked-no-credit")
  })

  it("keeps subscription access independent of pending refunds and reports cart/reservation state", () => {
    const unavailable = backgroundCardCommerceState({
      background: premium,
      access: { canUse: true, accessSource: "subscription" },
      snapshot: snapshot({
        ownerships: [{
          backgroundId: "premium",
          source: "purchase",
          status: "refund_pending",
          acquiredAt: "2026-07-20T10:00:00.000Z",
        }],
      }),
    })
    assert.equal(unavailable.state, "included-subscription")
    assert.equal(unavailable.canSelect, true)
    assert.equal(unavailable.showKeepPermanently, false)
    assert.equal(hasActivePermanentOwnership(unavailable), false)

    const inCart = backgroundCardCommerceState({
      background: premium,
      access: { canUse: false, accessSource: "locked" },
      snapshot: snapshot({
        creditBalance: 1,
        cart: {
          items: [{ productType: "background", productKey: "premium", displayName: "Premium", unitAmount: 100, currency: "usd", availableForPurchase: false }],
          reservedOrder: { orderId: "order", expiresAt: "2026-07-22T20:00:00.000Z" },
          subtotalAmount: 100,
          currency: "usd",
          notices: [],
        },
      }),
    })
    assert.equal(inCart.isInCart, true)
    assert.equal(inCart.isReserved, true)
    assert.equal(inCart.canSelect, false)
  })

  for (const status of ["refund_pending", "refund_revoked", "dispute_suspended", "dispute_revoked", "retired"]) {
    for (const source of ["subscription", "temporary", "admin"]) {
      it(`preserves independent ${source} access with ${status} ownership`, () => {
        const result = backgroundCardCommerceState({
          background: premium,
          access: { canUse: true, accessSource: source },
          snapshot: snapshot({ ownerships: [{ backgroundId: premium.id, source: "purchase", status, acquiredAt: "2026-07-20T10:00:00.000Z" }] }),
        })
        assert.equal(result.state, `included-${source}`)
        assert.equal(result.canSelect, true)
        assert.equal(result.ownershipStatus, status)
        assert.equal(hasActivePermanentOwnership(result), false)
        assert.equal(result.showKeepPermanently, false)
      })
    }
    it(`never revives ${status} ownership from a stale ownership-only bridge`, () => {
      const result = backgroundCardCommerceState({
        background: premium,
        access: { canUse: true, accessSource: "ownership" },
        snapshot: snapshot({ ownerships: [{ backgroundId: premium.id, source: "purchase", status, acquiredAt: "2026-07-20T10:00:00.000Z" }] }),
      })
      assert.equal(result.canSelect, false)
      assert.equal(result.state, "unavailable")
      assert.equal(hasActivePermanentOwnership(result), false)
    })
    it(`keeps free access without permanent ownership when ${status} has a stale ownership-only bridge`, () => {
      const result = backgroundCardCommerceState({
        background: free,
        access: { canUse: true, accessSource: "ownership" },
        snapshot: snapshot({ ownerships: [{ backgroundId: free.id, source: "purchase", status, acquiredAt: "2026-07-20T10:00:00.000Z" }] }),
      })
      assert.equal(result.state, "free")
      assert.equal(result.canSelect, true)
      assert.equal(result.ownershipStatus, status)
      assert.equal(hasActivePermanentOwnership(result), false)
      assert.equal(result.showKeepPermanently, false)
    })
  }

  it("keeps enabled free access independent of inactive ownership", () => {
    const result = backgroundCardCommerceState({
      background: free,
      access: { canUse: true, accessSource: "free" },
      snapshot: snapshot({ ownerships: [{ backgroundId: free.id, source: "purchase", status: "retired", acquiredAt: "2026-07-20T10:00:00.000Z" }] }),
    })
    assert.equal(result.state, "free")
    assert.equal(result.canSelect, true)
    assert.equal(hasActivePermanentOwnership(result), false)
    assert.equal(result.showKeepPermanently, false)
  })

  it("requires both an enabled registry entry and a usable independent premium grant", () => {
    const revoked = snapshot({ ownerships: [{ backgroundId: premium.id, source: "purchase", status: "refund_revoked", acquiredAt: "2026-07-20T10:00:00.000Z" }] })
    for (const source of ["subscription", "temporary", "admin"]) {
      assert.equal(backgroundCardCommerceState({ background: premium, access: { canUse: false, accessSource: source }, snapshot: revoked }).canSelect, false)
      assert.equal(backgroundCardCommerceState({ background: { ...premium, enabled: false }, access: { canUse: true, accessSource: source }, snapshot: revoked }).canSelect, false)
    }
  })
})
