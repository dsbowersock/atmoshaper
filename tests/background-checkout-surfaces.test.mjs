import assert from "node:assert/strict"
import { readFile } from "node:fs/promises"
import { describe, it } from "node:test"
import {
  createCompiledModuleLoader,
  createElement,
  elementText,
  findElement,
  passThroughElement,
  renderFunctionComponents,
} from "./helpers/compiled-module.mjs"
import { settlesWithin } from "./helpers/async-control.mjs"
import { reviewedBackgroundCartScope } from "../lib/commerce/reviewed-cart-scope.ts"

const loadCompiledModule = createCompiledModuleLoader(import.meta.url)

const reviewPath = new URL("../components/backgrounds/BackgroundCheckoutReview.tsx", import.meta.url)
const compatibilityPath = new URL("../components/backgrounds/ClockBackgroundCompatibility.tsx", import.meta.url)
const cartPath = new URL("../components/backgrounds/BackgroundCommerceCart.tsx", import.meta.url)
const returnPath = new URL("../components/backgrounds/BackgroundCheckoutReturnStatus.tsx", import.meta.url)
const chimerPagePath = new URL("../app/chimer/chimer-screen.tsx", import.meta.url)
const setTimerPath = new URL("../app/chimer/set-timer.tsx", import.meta.url)

describe("background checkout review", () => {
  it("shows itemized $1 lines, U.S. and tax posture, and the current legal documents", async () => {
    const source = await readFile(reviewPath, "utf8")
    for (const copy of [
      "Review checkout",
      "U.S. only",
      "Applicable tax is calculated",
      "Digital Purchases & Refund Policy",
      "immediate digital delivery",
      "final-sale",
    ]) {
      assert.ok(source.toLowerCase().includes(copy.toLowerCase()), `Missing checkout copy: ${copy}`)
    }
    assert.match(source, /requiredLegalDocumentsForEvent\("digital-purchase"\)/)
    assert.match(source, /legalDocumentAcceptanceId/)
  })

  it("requires one unchecked combined consent and locks duplicate submission", async () => {
    const harness = await loadCheckoutReviewHarness()
    try {
      const initial = harness.render()
      const initialConsent = checkoutConsent(initial)
      const initialSubmit = checkoutSubmit(initial)
      assert.equal(initialConsent.props.checked, false)
      assert.equal(initialSubmit.props.disabled, true)

      initialConsent.props.onChange({ target: { checked: true } })
      const accepted = harness.render()
      assert.equal(checkoutConsent(accepted).props.checked, true)
      assert.equal(checkoutSubmit(accepted).props.disabled, false)

      checkoutSubmit(accepted).props.onClick()
      const pending = harness.render()
      assert.equal(checkoutSubmit(pending).props.disabled, true)
      assert.equal(elementText(checkoutSubmit(pending)), "Opening secure Checkout...")

      checkoutSubmit(pending).props.onClick()
      assert.deepEqual(harness.checkoutCalls, [{
        acceptedLegalDocuments: ["digital-purchases-refunds:2026-08-29"],
        combinedConsentAccepted: true,
        purchaseCountry: "US",
        returnPath: "/clock?panel=background",
        reviewedCartScope: reviewedBackgroundCartScope({
          currency: "usd",
          subtotalAmount: 100,
          items: [{ productKey: "background-one", unitAmount: 100, currency: "usd" }],
        }),
      }])
      assert.deepEqual(harness.storageWrites, [[
        "massagelab-background-checkout-return-v1",
        JSON.stringify({
          returnPath: "/clock?panel=background",
          backgroundIds: ["background-one"],
        }),
      ]])
      harness.acceptCheckoutOrder("new-order")
      assert.deepEqual(JSON.parse(harness.storageWrites[1][1]), {
        returnPath: "/clock?panel=background",
        backgroundIds: ["background-one"],
        orderId: "new-order",
      })
    } finally {
      harness.resolveCheckout()
      await new Promise((resolve) => setImmediate(resolve))
      harness.cleanup()
    }
  })

  it("requires new consent when the reviewed cart changes during a Clock preview", async () => {
    const harness = await loadCheckoutReviewHarness({
      backgroundPurchasesAvailable: true,
      background: { id: "massage-lab-aurora-bars", label: "Equalizer" },
    })
    try {
      checkoutConsent(harness.render()).props.onChange({ target: { checked: true } })
      const startPreview = () => {
        const button = findElement(harness.render(), (element) => element.type === "button"
          && /Try fullscreen preview/.test(elementText(element)))
        assert.ok(button)
        button.props.onClick()
        assert.match(elementText(harness.render()), /Fullscreen trial/)
      }

      startPreview()
      harness.endPreview()
      assert.equal(checkoutConsent(harness.render()).props.checked, true)

      const replacement = { id: "background-two", label: "Background Two" }
      for (const update of [harness.replaceCartItem, harness.addCartItem]) {
        startPreview()
        update(replacement)
        harness.render()
        harness.endPreview()
        const revisedReview = harness.render()
        assert.equal(checkoutConsent(revisedReview).props.checked, false)
        assert.equal(checkoutSubmit(revisedReview).props.disabled, true)
        checkoutSubmit(revisedReview).props.onClick()
        assert.deepEqual(harness.checkoutCalls, [])
        harness.replaceCartItem({ id: "massage-lab-aurora-bars", label: "Equalizer" })
        checkoutConsent(harness.render()).props.onChange({ target: { checked: true } })
      }
    } finally {
      harness.resolveCheckout()
      harness.cleanup()
    }
  })

  it("clears consent and refreshes when the server reports a stale reviewed cart", async () => {
    const harness = await loadCheckoutReviewHarness({
      backgroundPurchasesAvailable: true,
      checkoutError: Object.assign(new Error("Your cart changed. Please try again."), { code: "STALE_CONCURRENCY" }),
    })
    try {
      checkoutConsent(harness.render()).props.onChange({ target: { checked: true } })
      await checkoutSubmit(harness.render()).props.onClick()
      const revisedReview = harness.render()
      assert.equal(checkoutConsent(revisedReview).props.checked, false)
      assert.equal(checkoutSubmit(revisedReview).props.disabled, true)
      assert.match(elementText(revisedReview), /Your cart changed/)
      assert.equal(harness.refreshCalls, 1)
    } finally {
      harness.resolveCheckout()
      harness.cleanup()
    }
  })

  it("rejects unavailable direct submissions even with consent before storage or Checkout", async () => {
    for (const available of [false, undefined, "true"]) {
      const harness = await loadCheckoutReviewHarness({ backgroundPurchasesAvailable: available })
      try {
        checkoutConsent(harness.render()).props.onChange({ target: { checked: true } })
        const accepted = harness.render()
        assert.equal(checkoutSubmit(accepted).props.disabled, true)
        assert.match(elementText(accepted), /Background purchases are temporarily unavailable\./)
        checkoutSubmit(accepted).props.onClick()
        assert.equal(harness.storageWrites.length, 0)
        assert.equal(harness.checkoutCalls.length, 0)
      } finally { harness.resolveCheckout(); harness.cleanup() }
    }
  })

  it("keeps compatibility and the Clock trial visible when paid checkout is unavailable", async () => {
    for (const backgroundPurchasesAvailable of [true, false]) {
      const harness = await loadCheckoutReviewHarness({
        backgroundPurchasesAvailable,
        background: { id: "massage-lab-aurora-bars", label: "Equalizer" },
      })
      try {
        const review = harness.render()
        const notice = findElement(review, (element) => element.type === "section"
          && element.props["aria-label"] === "Observed Android limitations")
        assert.ok(notice)
        assert.match(elementText(notice), /Equalizer’s fallback animation repeatedly stalled/)
        assert.equal(elementText(notice).includes("You can still buy for another device."), backgroundPurchasesAvailable)
        assert.match(elementText(review), /try a fullscreen preview in your browser/)
        const previewButton = findElement(review, (element) => element.type === "button"
          && /Try fullscreen preview/.test(elementText(element)))
        assert.ok(previewButton)
        assert.equal(Boolean(previewButton.props.disabled), false)
        assert.equal(harness.checkoutCalls.length, 0)
      } finally {
        harness.resolveCheckout()
        harness.cleanup()
      }
    }
  })

  it("discloses the measured Orbits backdrop limitation before accepting Clock checkout", async () => {
    const background = { id: "massage-lab-vortex", label: "Orbits" }
    const harness = await loadCheckoutReviewHarness({ backgroundPurchasesAvailable: true, background })
    try {
      const review = harness.render()
      const notice = findElement(review, (element) => element.type === "section"
        && element.props["aria-label"] === "Observed Android limitations")
      assert.ok(notice)
      const warning = elementText(notice)
      assert.match(warning, /Orbits appeared as an unchanging white field/)
      assert.match(warning, /about 35 distinct background frames per second in the ending sample of a 20-minute test/)
      assert.match(warning, /WebView 119[.]0[.]6045[.]67, stock effect controls and an 846 × 412 CSS-pixel viewport at DPR 3[.]5/)
      assert.match(warning, /bright pink backdrop \(#F083B7\) and Motion On/)
      assert.match(warning, /fullscreen landscape.*installed Clock.*Galaxy Note 8 \(Android 9, WebView 119\)/)
      assert.match(warning, /You can still buy for another device/)
      assert.equal(checkoutSubmit(review).props.disabled, true)
      assert.equal(harness.checkoutCalls.length, 0)

      checkoutConsent(review).props.onChange({ target: { checked: true } })
      const accepted = harness.render()
      assert.equal(checkoutSubmit(accepted).props.disabled, false)
      checkoutSubmit(accepted).props.onClick()
      assert.equal(harness.checkoutCalls.length, 1)
      assert.equal(harness.checkoutCalls[0].reviewedCartScope, reviewedBackgroundCartScope({
        currency: "usd",
        subtotalAmount: 100,
        items: [{ productKey: background.id, unitAmount: 100, currency: "usd" }],
      }))
    } finally {
      harness.resolveCheckout()
      harness.cleanup()
    }
  })

  it("reviews the exact reserved Clock SKU even when another background was added", async () => {
    const background = { id: "massage-lab-aurora-bars", label: "Equalizer" }
    const reservation = {
      orderId: "order-synthetic",
      reviewedCart: {
        currency: "usd",
        subtotalAmount: 100,
        items: [{ productKey: background.id, displayName: background.label, unitAmount: 100, currency: "usd" }],
      },
    }
    const harness = await loadCheckoutReviewHarness({ backgroundPurchasesAvailable: true, background, reservedOrder: reservation })
    try {
      harness.addCartItem({ id: "massage-lab-pixel-blast", label: "Nomad" })
      const review = harness.render()
      const reviewed = findElement(review, (element) => element.type === "ul" && element.props["aria-label"] === "Backgrounds in checkout")
      assert.match(elementText(reviewed), /Equalizer/)
      assert.doesNotMatch(elementText(reviewed), /Nomad/)
      // A new reservation identity resets consent even if it contains the same SKU.
      checkoutConsent(review).props.onChange({ target: { checked: true } })
      assert.equal(checkoutSubmit(harness.render()).props.disabled, false)
      harness.changeReservation({ ...reservation, orderId: "replacement-order" })
      const replaced = harness.render()
      assert.equal(checkoutConsent(replaced).props.checked, false)
      assert.equal(checkoutSubmit(replaced).props.disabled, true)
      checkoutConsent(replaced).props.onChange({ target: { checked: true } })
      checkoutSubmit(harness.render()).props.onClick()
      assert.equal(harness.checkoutCalls.length, 1)
      assert.equal(harness.checkoutCalls[0].reviewedCartScope, reviewedBackgroundCartScope(reservation.reviewedCart, "replacement-order"))
      assert.deepEqual(JSON.parse(harness.storageWrites[0][1]).backgroundIds, [background.id])
    } finally {
      harness.resolveCheckout()
      harness.cleanup()
    }
  })

  it("keeps the warning and eligible preview for a stale collection without offering checkout", async () => {
    const background = { id: "massage-lab-aurora-bars", label: "Equalizer" }
    const collectionOffer = { revision: "reviewed", unitAmount: 1250, currency: "usd", backgrounds: [background] }
    const harness = await loadCheckoutReviewHarness({
      backgroundPurchasesAvailable: true,
      background,
      collectionOffer,
    })
    try {
      assert.match(elementText(harness.render()), /You can still buy for another device/)
      harness.changeCollectionOffer({ ...collectionOffer, revision: "refreshed" })
      const review = harness.render()
      assert.equal(checkoutSubmit(review).props.disabled, true)
      assert.match(elementText(review), /Equalizer’s fallback animation repeatedly stalled/)
      assert.match(elementText(review), /Try fullscreen preview/)
      assert.doesNotMatch(elementText(review), /You can still buy for another device/)
    } finally {
      harness.resolveCheckout()
      harness.cleanup()
    }
  })

  it("keeps lawful exceptions and account cart recovery visible", async () => {
    const source = await readFile(reviewPath, "utf8")
    for (const copy of [
      "duplicate charges",
      "unauthorized purchases",
      "non-delivery",
      "material defects",
    ]) {
      assert.match(source.replace(/\s+/g, " "), new RegExp(copy, "i"))
    }
    const cart = await readFile(cartPath, "utf8")
    assert.match(cart, /<BackgroundCheckoutReview/)
    assert.match(cart, /setReviewOpen\(true\)/)
  })
})

function checkoutConsent(tree) {
  const consent = findElement(tree, (element) => element.type === "input" && element.props.type === "checkbox")
  assert.ok(consent, "checkout review must render its consent checkbox")
  return consent
}

function checkoutSubmit(tree) {
  const submit = findElement(tree, (element) => (
    element.type === "button"
    && /(?:Continue to Checkout|Opening secure Checkout)/.test(elementText(element))
  ))
  assert.ok(submit, "checkout review must render its submit button")
  return submit
}

/** Renders the real checkout review with stateful hooks and deterministic commerce dependencies. */
async function loadCheckoutReviewHarness({
  backgroundPurchasesAvailable,
  background = { id: "background-one", label: "Background One" },
  collectionOffer,
  checkoutError,
  reservedOrder,
} = { backgroundPurchasesAvailable: true }) {
  const source = await readFile(reviewPath, "utf8")
  const checkoutCalls = []
  const storageWrites = []
  let acceptCheckoutOrder
  let refreshCalls = 0
  let resolveCheckout
  const pendingCheckout = new Promise((resolve) => { resolveCheckout = resolve })
  const hooks = createHookHarness()
  let activePreview = null
  let currentCollectionOffer = collectionOffer
  let currentReservation = reservedOrder
  const cartItems = [background]
  const Div = passThroughElement("div")
  const jsxRuntime = {
    Fragment: Symbol.for("background-checkout-test.fragment"),
    jsx: createElement,
    jsxs: createElement,
  }
  const compatibility = loadCompiledModule(
    await readFile(compatibilityPath, "utf8"), "ClockBackgroundCompatibility.behavior.test.tsx", {
      "react/jsx-runtime": jsxRuntime,
      "@/components/backgrounds/backgroundRegistry": { backgroundRegistry: [background] },
    },
  )
  const review = loadCompiledModule(source, "BackgroundCheckoutReview.behavior.test.tsx", {
    react: hooks.react,
    "react/jsx-runtime": jsxRuntime,
    "next/link": { __esModule: true, default: passThroughElement("a") },
    "next/navigation": {
      usePathname: () => "/clock",
      useSearchParams: () => new URLSearchParams(),
    },
    "@/components/backgrounds/BackgroundCommerceProvider": {
      useBackgroundCommerce: () => ({
        state: {
          snapshot: {
            collectionOffer: currentCollectionOffer,
            cart: {
              currency: "usd",
              reservedOrder: currentReservation,
              items: cartItems.map(({ id, label }) => ({
                currency: "usd",
                displayName: label,
                productKey: id,
                unitAmount: 100,
              })),
              subtotalAmount: cartItems.length * 100,
            },
          },
        },
        backgroundPurchasesAvailable,
        refresh: async () => { refreshCalls += 1 },
        startCheckout: (input, onOrderAccepted) => {
          checkoutCalls.push(input)
          acceptCheckoutOrder = onOrderAccepted
          return checkoutError ? Promise.reject(checkoutError) : pendingCheckout
        },
      }),
    },
    "@/components/backgrounds/backgroundRegistry": {
      getClockTrialBackground: (id) => id === "massage-lab-aurora-bars" ? background : undefined,
    },
    "@/components/backgrounds/use-clock-background-trial": {
      useClockBackgroundTrial: () => ({
        background: activePreview,
        start: (trialBackground) => { activePreview = trialBackground },
      }),
    },
    "@/components/backgrounds/ClockBackgroundTrialFace": { useClockBackgroundTrialFaceAvailable: () => true },
    "@/components/backgrounds/ClockBackgroundTrialScene": { ClockBackgroundTrialScene: () => "Fullscreen trial" },
    "@/components/backgrounds/ClockBackgroundCompatibility": compatibility,
    "@/lib/commerce/reviewed-cart-scope": { reviewedBackgroundCartScope },
    "@/components/ui/button": { Button: passThroughElement("button") },
    "@/components/ui/dialog": {
      Dialog: Div,
      DialogContent: Div,
      DialogDescription: Div,
      DialogFooter: Div,
      DialogHeader: Div,
      DialogTitle: Div,
    },
    "@/lib/background-commerce-client.js": {
      formatCommerceAmount: (amount) => `$${amount / 100}`,
    },
    "@/lib/legal-documents.js": {
      legalDocumentAcceptanceId: (document) => `${document.key}:${document.version}`,
      requiredLegalDocumentsForEvent: () => [{
        key: "digital-purchases-refunds",
        route: "/legal/digital-purchases-refunds",
        shortLabel: "Digital purchases",
        version: "2026-08-29",
      }],
    },
  })
  const previousStorage = Object.getOwnPropertyDescriptor(globalThis, "sessionStorage")
  Object.defineProperty(globalThis, "sessionStorage", {
    configurable: true,
    value: {
      getItem: () => null,
      removeItem: () => undefined,
      setItem: (...args) => storageWrites.push(args),
    },
  })

  return {
    checkoutCalls,
    get refreshCalls() { return refreshCalls },
    addCartItem: (item) => cartItems.push(item),
    replaceCartItem: (item) => cartItems.splice(0, cartItems.length, item),
    changeReservation: (value) => { currentReservation = value },
    changeCollectionOffer: (offer) => { currentCollectionOffer = offer },
    endPreview: () => { activePreview = null },
    acceptCheckoutOrder: (id) => acceptCheckoutOrder(id),
    storageWrites,
    resolveCheckout,
    render: () => hooks.render(review.BackgroundCheckoutReview, { open: true, collectionOffer, onOpenChange: () => {} }),
    cleanup() {
      try {
        hooks.unmount()
      } finally {
        if (previousStorage) Object.defineProperty(globalThis, "sessionStorage", previousStorage)
        else delete globalThis.sessionStorage
      }
    },
  }
}

/** Executes the real checkout-return component with inert browser timers and rejected refreshes. */
async function loadCheckoutReturnHarness({
  orderId,
  storedOrderId = orderId,
  storedReturnPath = "/clock?panel=background",
  pathname = "/clock",
  recentOrders = [],
  ownedBackgroundIds = [],
  orderReturn = () => null,
} = {}) {
  const source = await readFile(returnPath, "utf8")
  const hooks = createHookHarness()
  const Div = passThroughElement("div")
  const previousWindow = Object.getOwnPropertyDescriptor(globalThis, "window")
  const previousStorage = Object.getOwnPropertyDescriptor(globalThis, "sessionStorage")
  const previousFetch = globalThis.fetch
  const timers = new Map()
  const replacements = []
  const removedStorageKeys = []
  const router = { replace: (url) => replacements.push(url) }
  let nextTimerId = 1
  let ensureSnapshotCalls = 0
  let refreshCalls = 0
  const returnReads = []
  const refreshSettlements = []
  const ensureSnapshot = async () => { ensureSnapshotCalls += 1 }
  const refresh = () => {
    refreshCalls += 1
    const settlement = Promise.reject(new Error("synthetic refresh rejection"))
    void settlement.catch(() => undefined)
    refreshSettlements.push(settlement)
    return settlement
  }
  const sessionStorage = {
    getItem: () => JSON.stringify({
      backgroundIds: ["background-one"],
      returnPath: storedReturnPath,
      orderId: storedOrderId,
    }),
    removeItem: (key) => removedStorageKeys.push(key),
  }
  const returnStatus = loadCompiledModule(source, "BackgroundCheckoutReturnStatus.behavior.test.tsx", {
    react: hooks.react,
    "react/jsx-runtime": {
      Fragment: Symbol.for("background-checkout-return-test.fragment"),
      jsx: createElement,
      jsxs: createElement,
    },
    "next/link": { __esModule: true, default: passThroughElement("a") },
    "next/navigation": {
      usePathname: () => pathname,
      useRouter: () => router,
      useSearchParams: () => new URLSearchParams({
        backgroundPurchase: "success",
        ...(orderId ? { orderId } : {}),
      }),
    },
    "@/components/backgrounds/BackgroundCheckoutReview": {
      BACKGROUND_CHECKOUT_RETURN_STORAGE_KEY: "massagelab-background-checkout-return-v1",
    },
    "@/components/backgrounds/BackgroundCommerceProvider": {
      useBackgroundCommerce: () => ({
        ensureSnapshot,
        refresh,
        state: {
          snapshot: {
            ownedBackgroundIds,
            ownerships: [],
            recentOrders,
          },
        },
      }),
    },
    "@/components/ui/button": { Button: passThroughElement("button") },
    "@/components/ui/dialog": {
      Dialog: Div,
      DialogContent: Div,
      DialogDescription: Div,
      DialogFooter: Div,
      DialogHeader: Div,
      DialogTitle: Div,
    },
  })
  Object.defineProperty(globalThis, "window", {
    configurable: true,
    value: {
      clearTimeout(timerId) {
        timers.delete(timerId)
      },
      location: { origin: "https://massagelab.test" },
      setTimeout(callback, delay) {
        const timerId = nextTimerId
        nextTimerId += 1
        timers.set(timerId, { callback, delay })
        return timerId
      },
    },
  })
  Object.defineProperty(globalThis, "sessionStorage", {
    configurable: true,
    value: sessionStorage,
  })
  globalThis.fetch = async (path, options) => {
    returnReads.push(new URL(path, "https://massagelab.test").searchParams.get("returnOrderId"))
    assert.equal(options.cache, "no-store")
    const value = orderReturn()
    return Response.json(value, { status: value ? 200 : 404 })
  }

  return {
    get ensureSnapshotCalls() { return ensureSnapshotCalls },
    get refreshCalls() { return refreshCalls },
    replacements,
    removedStorageKeys,
    returnReads,
    async settleReturn() {
      await new Promise((resolve) => setImmediate(resolve))
      return hooks.render(returnStatus.BackgroundCheckoutReturnStatus)
    },
    async waitForRefreshSettlement(callNumber) {
      const settlement = refreshSettlements[callNumber - 1]
      assert.ok(settlement, `refresh call ${callNumber} must start before settlement wait`)
      await settlesWithin(
        Promise.allSettled([settlement]),
        1_000,
        `refresh call ${callNumber} did not settle`,
      )
    },
    render: () => hooks.render(returnStatus.BackgroundCheckoutReturnStatus),
    cleanup() {
      try {
        hooks.unmount()
      } finally {
        globalThis.fetch = previousFetch
        try {
          if (previousStorage) Object.defineProperty(globalThis, "sessionStorage", previousStorage)
          else delete globalThis.sessionStorage
        } finally {
          if (previousWindow) Object.defineProperty(globalThis, "window", previousWindow)
          else delete globalThis.window
        }
      }
    },
  }
}

describe("checkout review hook harness", () => {
  it("memoizes by dependency and cleans changed, removed, and unmounted effects by hook index", () => {
    const hooks = createHookHarness()
    const events = []
    let memoized

    function Fixture({ dependency, includeTail }) {
      memoized = hooks.react.useMemo(() => ({ dependency }), [dependency])
      hooks.react.useEffect(() => {
        events.push(`setup:${dependency}`)
        return () => events.push(`cleanup:${dependency}`)
      }, [dependency])
      if (includeTail) {
        hooks.react.useEffect(() => {
          events.push("setup:tail")
          return () => events.push("cleanup:tail")
        }, [])
      }
      return null
    }

    hooks.render(Fixture, { dependency: "first", includeTail: true })
    const firstMemo = memoized
    hooks.render(Fixture, { dependency: "first", includeTail: true })
    assert.equal(memoized, firstMemo)
    hooks.render(Fixture, { dependency: "second", includeTail: false })
    assert.notEqual(memoized, firstMemo)
    hooks.unmount()

    assert.deepEqual(events, [
      "setup:first",
      "setup:tail",
      "cleanup:first",
      "cleanup:tail",
      "setup:second",
      "cleanup:second",
    ])
  })
})

/**
 * Supplies enough React hook lifecycle to observe event-driven rerenders.
 * State setters mutate stored slots without scheduling; callers must invoke
 * `render` again to observe the updated state and resulting hook lifecycle.
 */
function createHookHarness() {
  const states = []
  const effects = []
  const memos = []
  let stateCursor = 0
  let effectCursor = 0
  let memoCursor = 0
  let pendingEffects = []
  const react = {
    useState(initialValue) {
      const index = stateCursor
      stateCursor += 1
      if (!Object.hasOwn(states, index)) {
        states[index] = typeof initialValue === "function" ? initialValue() : initialValue
      }
      return [states[index], (value) => {
        states[index] = typeof value === "function" ? value(states[index]) : value
      }]
    },
    useMemo(factory, dependencies) {
      const index = memoCursor
      memoCursor += 1
      const previous = memos[index]
      if (!previous || dependenciesChanged(previous.dependencies, dependencies)) {
        memos[index] = {
          dependencies: dependencies === undefined ? undefined : [...dependencies],
          value: factory(),
        }
      }
      return memos[index].value
    },
    useCallback(callback, dependencies) {
      return react.useMemo(() => callback, dependencies)
    },
    useRef(current) {
      return react.useMemo(() => ({ current }), [])
    },
    useLayoutEffect(effect, dependencies) {
      react.useEffect(effect, dependencies)
    },
    useEffect(effect, dependencies) {
      const index = effectCursor
      effectCursor += 1
      if (dependenciesChanged(effects[index]?.dependencies, dependencies)) {
        pendingEffects.push({ effect, dependencies, index })
      }
    },
  }

  return {
    react,
    render(Component, props) {
      stateCursor = 0
      effectCursor = 0
      memoCursor = 0
      pendingEffects = []
      const tree = renderFunctionComponents(Component(props))
      const changedIndexes = new Set(pendingEffects.map(({ index }) => index))
      const cleanups = []
      for (let index = 0; index < effects.length; index += 1) {
        if (index < effectCursor && !changedIndexes.has(index)) continue
        const cleanup = effects[index]?.cleanup
        if (cleanup) cleanups.push(cleanup)
      }
      for (const cleanup of cleanups) cleanup()
      effects.length = effectCursor
      for (const { dependencies, effect, index } of pendingEffects) {
        const cleanup = effect()
        effects[index] = {
          cleanup: typeof cleanup === "function" ? cleanup : undefined,
          dependencies: dependencies === undefined ? undefined : [...dependencies],
        }
      }
      memos.length = memoCursor
      return tree
    },
    unmount() {
      for (const effect of effects) effect?.cleanup?.()
      effects.length = 0
      pendingEffects = []
    },
  }
}

function dependenciesChanged(previous, next) {
  return next === undefined
    || previous === undefined
    || previous.length !== next.length
    || previous.some((value, index) => !Object.is(value, next[index]))
}

describe("checkout return recovery", () => {
  it("opens the paid order’s own destination when another checkout was stored in the tab", async () => {
    const harness = await loadCheckoutReturnHarness({
      pathname: "/account",
      orderId: "returned-order",
      storedOrderId: "different-order",
      storedReturnPath: "/chimer?panel=background&source=music",
      orderReturn: () => ({ status: "PAID", returnPath: "/clock", accessReady: true }),
    })
    try {
      harness.render()
      assert.match(elementText(await harness.settleReturn()), /Purchase confirmed/)
      assert.deepEqual(harness.returnReads, ["returned-order"])
      assert.ok(harness.replacements.length > 0)
      assert.ok(harness.replacements.every((url) => (
        url === "/clock?panel=background&backgroundPurchase=success&orderId=returned-order"
      )))
      assert.deepEqual(harness.removedStorageKeys, [])
    } finally {
      harness.cleanup()
    }
  })

  it("does not show confirmation for a paid order with a purchase on hold, even with a mismatched stored cart", async () => {
    const harness = await loadCheckoutReturnHarness({
      pathname: "/account",
      orderId: "returned-order",
      storedOrderId: "different-order",
      recentOrders: [{ id: "returned-order", status: "PAID", returnPath: "/clock" }],
      orderReturn: () => ({ status: "PAID", returnPath: "/clock", accessReady: false, accessIssue: "REFUND_PENDING" }),
    })
    try {
      harness.render()
      const contents = elementText(await harness.settleReturn())
      assert.match(contents, /refund pending/i)
      assert.doesNotMatch(contents, /Purchase confirmed/)
      assert.deepEqual(harness.replacements, [])
    } finally {
      harness.cleanup()
    }
  })

  it("waits for the returned order when permanent access already exists", async () => {
    let status = "AWAITING_PAYMENT"
    const harness = await loadCheckoutReturnHarness({
      orderId: "new-order",
      ownedBackgroundIds: ["background-one"],
      recentOrders: [{ id: "older-order", status: "PAID" }],
      orderReturn: () => ({ status, accessReady: false }),
    })
    try {
      harness.render()
      const pending = await harness.settleReturn()
      assert.match(elementText(pending), /Confirming purchase/)

      status = "REVIEW_REQUIRED"
      findElement(pending, (element) => element.type === "button" && elementText(element) === "Check again").props.onClick()
      harness.render()
      assert.match(elementText(await harness.settleReturn()), /Payment needs manual review/)
      assert.doesNotMatch(elementText(harness.render()), /Purchase confirmed/)
    } finally {
      harness.cleanup()
    }
  })

  it("hydrates on mount and advances retry state when refresh rejects", async () => {
    const harness = await loadCheckoutReturnHarness()
    try {
      let tree = harness.render()
      assert.equal(harness.ensureSnapshotCalls, 1)
      assert.equal(elementText(tree).includes("Confirming purchase"), true)

      tree = harness.render()
      assert.equal(harness.ensureSnapshotCalls, 1, "stable mount dependencies must not hydrate twice")

      for (let expectedChecks = 1; expectedChecks <= 6; expectedChecks += 1) {
        const checkAgain = findElement(tree, (element) => (
          element.type === "button" && elementText(element) === "Check again"
        ))
        assert.ok(checkAgain, `retry button missing before check ${expectedChecks}`)
        checkAgain.props.onClick()
        harness.render()
        await harness.waitForRefreshSettlement(expectedChecks)
        tree = harness.render()
        assert.equal(harness.refreshCalls, expectedChecks)
      }

      assert.match(elementText(tree), /taking longer than expected/i)
      assert.match(elementText(tree), /Contact support/i)
    } finally {
      harness.cleanup()
    }
  })

  it("never grants ownership from URL state", async () => {
    const source = await readFile(returnPath, "utf8")
    assert.match(source, /Confirming purchase/)
    assert.match(source, /returnOrderId/)
    assert.match(source, /Check again/)
    assert.doesNotMatch(source, /session_id|ownedBackgroundIds\.push|grantOwnership/)
  })

  it("restores safe Clock, Chimer, and Music Background origins", async () => {
    const source = await readFile(returnPath, "utf8")
    assert.match(source, /backgroundPurchase=cancelled/)
    assert.match(source, /panel.*background/)
    assert.match(source, /if \(orderId\) url\.searchParams\.set\("orderId", orderId\)/)
    assert.match(source, /returnUrl\(resolvedReturnPath, "success", orderId\)/)
    assert.match(source, /\[fulfilled, orderId, pathname/)
    assert.match(source, /clock\|chimer/)
    const review = await readFile(reviewPath, "utf8")
    assert.match(review, /music/)
    const page = await readFile(chimerPagePath, "utf8")
    const setup = await readFile(setTimerPath, "utf8")
    assert.match(page, /searchParams\.get\("panel"\) === "background"/)
    assert.match(page, /initialStep=\{requestedInitialPanel === "background" \? CHIMER_BACKGROUND_SETUP_STEP_INDEX : 0\}/)
    assert.match(setup, /initialStep/)
    assert.match(setup, /CHIMER_BACKGROUND_SETUP_STEP_INDEX = CHIMER_SETUP_STEPS\.indexOf\("Choose background"\)/)
    assert.match(setup, /if \(CHIMER_BACKGROUND_SETUP_STEP_INDEX === -1\)/)
    assert.match(setup, /Number\.isFinite\(initialStep\) \? Math\.trunc\(initialStep\) : 0/)
    assert.match(setup, /setActiveStep\(Math\.min\(CHIMER_SETUP_STEPS\.length - 1, Math\.max\(0, normalizedStep\)\)\)/)
    assert.match(setup, /\}, \[initialStep\]\)/)
    assert.match(setup, /const canAdvanceStep = isTimerSet/)
    assert.match(setup, /stepIndex === 0 \? isTimerSet : stepIndex < activeStep/)
  })

  it("restores the matching Music options after verifying the order’s Chimer destination", async () => {
    const harness = await loadCheckoutReturnHarness({
      pathname: "/account",
      orderId: "music-order",
      storedReturnPath: "/chimer?source=music&panel=background&returnTo=%2Fmusic",
      orderReturn: () => ({ status: "PAID", returnPath: "/chimer", accessReady: true }),
    })
    try {
      harness.render()
      await harness.settleReturn()
      assert.deepEqual(harness.replacements, [
        "/chimer?source=music&panel=background&returnTo=%2Fmusic&backgroundPurchase=success&orderId=music-order",
      ])
    } finally {
      harness.cleanup()
    }
  })

  it("distinguishes delayed review and access exception states without processor ids", async () => {
    const source = await readFile(returnPath, "utf8")
    for (const copy of [
      "still processing",
      "manual review",
      "refund pending",
      "dispute suspended",
      "retired",
      "support",
    ]) {
      assert.match(source, new RegExp(copy, "i"))
    }
    assert.doesNotMatch(source, /stripe|paymentIntent|checkoutSession|chargeId/)
  })
})
