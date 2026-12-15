import { expect, test, type BrowserContext, type Locator, type Page } from "@playwright/test"
import { isBrowserQaDatabaseTargetAuthorized } from "../../scripts/assert-browser-qa-database-target.mjs"
import { centerCarouselItem } from "./carousel-test-helpers"
import type { BackgroundCollectionOffer } from "../../lib/commerce/background-collection"
import { reviewedBackgroundCartScope } from "../../lib/commerce/reviewed-cart-scope"
import { installSignedInUserFixture, projectDatabaseFreeAccountBootstrap, removeSignedInUserFixture } from "./signed-in-user-fixture"

const USER_ID = "background-commerce-browser-user"
const AURORA_ID = "massage-lab-aurora"
// Commerce keeps the stable ID while accessible-name assertions follow the approved branding catalog.
const AURORA_NAME = "Interstellar"
const EQUALIZER_ID = "massage-lab-aurora-bars"
const EQUALIZER_NAME = "Equalizer"
const BUBBLES_ID = "massage-lab-bubble"
const BUBBLES_NAME = "Bubbles"
const DOTTED_GLOW_ID = "massage-lab-dotted-glow"
const DOTTED_GLOW_NAME = "Shimmer"
const RETURN_STORAGE_KEY = "massagelab-background-checkout-return-v1"
const FIXTURE_CHECKOUT_URL = "https://checkout.stripe.com/c/pay/local-browser-fixture"
const signedInFixtureProjects = new Set<string>()
// Connected QA receives SidebarUser from the server; provider-free QA can project only client-owned identity.
const expectedSignedInCartTriggerName = isBrowserQaDatabaseTargetAuthorized(process.env)
  ? "Open account cart with 1 item"
  : "Open AtmoShaper cart with 1 item"

/** Keep the picker and pre-purchase checks tied to the same measured Note 8 profile. */
async function expectStockNote8KaleidoscopeGuidance(observation: Locator) {
  await expect(observation).toContainText("about 31 distinct background updates per second at five checkpoints during a 20-minute fullscreen landscape test at stock background settings with Motion On")
  await expect(observation).toContainText("the stock Clock readout appearance, including its default glow, 12-hour digital digits and seconds hidden, at an 846 × 412 CSS-pixel viewport at DPR 3.5")
  await expect(observation).toContainText("12-hour digital digits with seconds shown, the updated renderer drew about 31 distinct background updates per second at six checkpoints through 20 minutes")
  await expect(observation).toContainText("The rays looked smooth and the digits stayed readable across two observed minute changes.")
  await expect(observation).toContainText("The same stock Clock appearance with 24-hour digital time and seconds hidden held at least 30 distinct background updates and 30 compositor presentations in every sampled rolling second at six checkpoints through 20 minutes and across two actual minute changes.")
}

type CartItem = {
  productType: "background"
  productKey: string
  displayName: string
  unitAmount: number
  currency: "usd"
  availableForPurchase: boolean
}

type Ownership = {
  backgroundId: string
  source: "credit" | "purchase"
  status: "active" | "refund_pending" | "dispute_suspended" | "refund_revoked" | "dispute_revoked" | "retired"
  acquiredAt: string
}

type CommerceSnapshot = {
  creditBalance: number
  ownedBackgroundIds: string[]
  collectionOffer?: BackgroundCollectionOffer
  ownerships: Ownership[]
  cart: {
    items: CartItem[]
    reservedOrder: {
      orderId: string; expiresAt: string
      reviewedCart?: { items: CartItem[]; subtotalAmount: number; currency: "usd" }
    } | null
    subtotalAmount: number
    currency: "usd"
    notices: Array<{ code: string; productKey: string }>
  }
  recentOrders: Array<{
    id: string
    status: string
    returnPath: string
    createdAt: string
    itemCount: number
    subtotalAmount: number
    taxAmount: number
    totalAmount: number
    currency: "usd"
  }>
}

const PRODUCTS: Record<string, CartItem> = {
  [AURORA_ID]: {
    productType: "background",
    productKey: AURORA_ID,
    displayName: AURORA_NAME,
    unitAmount: 100,
    currency: "usd",
    availableForPurchase: true,
  },
  [EQUALIZER_ID]: {
    productType: "background",
    productKey: EQUALIZER_ID,
    displayName: EQUALIZER_NAME,
    unitAmount: 100,
    currency: "usd",
    availableForPurchase: true,
  },
  [DOTTED_GLOW_ID]: {
    productType: "background",
    productKey: DOTTED_GLOW_ID,
    displayName: DOTTED_GLOW_NAME,
    unitAmount: 100,
    currency: "usd",
    availableForPurchase: true,
  },
}

function emptySnapshot(overrides: Partial<CommerceSnapshot> = {}): CommerceSnapshot {
  return {
    creditBalance: 2,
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
    ...overrides,
  }
}

function recalculateCart(snapshot: CommerceSnapshot) {
  snapshot.cart.subtotalAmount = snapshot.cart.items.reduce((sum, item) => sum + item.unitAmount, 0)
}

/**
 * Installs database-free session, entitlement, and commerce routes for browser QA.
 * The shared app-settings object is read for every preferences response so a
 * caller can deliberately change the shell state before a later navigation.
 */
async function installCommerceFixture({
  context,
  page,
  baseURL,
  projectName,
  initialSnapshot = emptySnapshot(),
  featureKeys = [],
  appSettings = {},
  failRedemptionRefresh = false,
  startPreferenceAccessUnavailable = false,
  installServerSessionCookie = true,
  sessionResponseDelayMs = 0,
  preferenceResponseDelayMs = 0,
  checkoutOrder,
}: {
  context: BrowserContext
  page: Page
  baseURL: string
  projectName: string
  initialSnapshot?: CommerceSnapshot
  featureKeys?: string[]
  appSettings?: Record<string, unknown>
  failRedemptionRefresh?: boolean
  startPreferenceAccessUnavailable?: boolean
  installServerSessionCookie?: boolean
  sessionResponseDelayMs?: number
  preferenceResponseDelayMs?: number
  checkoutOrder?: { id: string; status: string; returnPath: string; accessReady: boolean }
}) {
  let sessionIdentity = { id: USER_ID, email: "commerce-qa@example.invalid" }
  if (installServerSessionCookie) {
    const identity = await installSignedInUserFixture({
      context,
      baseURL,
      projectName,
      owner: "background-commerce",
    })
    sessionIdentity = { id: identity.user.id, email: identity.user.email }
    signedInFixtureProjects.add(projectName)
  }
  const snapshot = structuredClone(initialSnapshot)
  let snapshotReads = 0
  let redemptionRefreshPending = false
  let redemptionRefreshFailures = 0
  let preferenceAccessFailures = 0
  let preferenceAccessSuccesses = 0
  let sessionResponseCompletions = 0
  let preferenceRequestsBeforeSessionCompletion = 0
  let preferenceAccessUnavailable = startPreferenceAccessUnavailable
  let currentAppSettings = { ...appSettings }
  let currentFeatureKeys = featureKeys
  const checkoutBodies: Array<Record<string, unknown>> = []

  // Signed-in shell links may prefetch Account routes, whose server loaders are
  // intentionally outside this database-free client-surface fixture.
  await page.route((url) => url.pathname === "/account", async (route) => {
    const query = new URL(route.request().url()).searchParams
    if (checkoutOrder && query.get("orderId") === checkoutOrder.id && query.get("backgroundPurchase") === "success") {
      await route.fallback()
      return
    }
    await route.abort()
  })
  await page.route("**/api/auth/session", async (route) => {
    if (sessionResponseDelayMs > 0) {
      await new Promise((resolve) => setTimeout(resolve, sessionResponseDelayMs))
    }
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({
        user: { ...sessionIdentity, emailVerified: true },
      }),
    })
    sessionResponseCompletions += 1
  })
  await page.route("**/api/account/preferences", async (route) => {
    const request = route.request()
    if (request.method() === "GET") {
      if (sessionResponseCompletions === 0) {
        preferenceRequestsBeforeSessionCompletion += 1
      }
      if (preferenceResponseDelayMs > 0) {
        await new Promise((resolve) => setTimeout(resolve, preferenceResponseDelayMs))
      }
      if (preferenceAccessUnavailable) {
        await route.fulfill({ status: 503, contentType: "application/json", body: "{}" })
        preferenceAccessFailures += 1
        return
      }
    }
    const chimerSettings = request.method() === "PUT"
      ? ((await request.postDataJSON()) as { chimerSettings?: unknown }).chimerSettings ?? {}
      : {}

    // Preference writes return the submitted, server-sanitized snapshot plus
    // authoritative access. Keep this fixture production-shaped so initial
    // device seeding cannot look like a server-side reset.
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({
        accessAuthoritative: true,
        features: currentFeatureKeys,
        ownedBackgroundIds: snapshot.ownedBackgroundIds,
        chimerSettings,
        // Return the fixture's current shell settings for signed-in hydration.
        appSettings: currentAppSettings,
      }),
    })
    if (request.method() === "GET") preferenceAccessSuccesses += 1
  })
  await page.route("**/api/calendar/sidebar-context", async (route) => {
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({
        practice: null,
        therapists: [],
        canManageAvailability: false,
        pendingAppointmentRequestCount: 0,
        openWaitlistEntryCount: 0,
      }),
    })
  })
  await page.route((url) => url.pathname.startsWith("/api/background-commerce"), async (route) => {
    const request = route.request()
    const url = new URL(request.url())
    const path = url.pathname
    const method = request.method()

    if ((path === "/api/background-commerce" || path === "/api/background-commerce/state") && method === "GET") {
      if (url.searchParams.has("returnOrderId")) {
        const matches = checkoutOrder && url.searchParams.get("returnOrderId") === checkoutOrder.id
        await route.fulfill({
          status: matches ? 200 : 404,
          json: matches ? {
            status: checkoutOrder.status, returnPath: checkoutOrder.returnPath, accessReady: checkoutOrder.accessReady,
          } : { error: "ORDER_NOT_FOUND" },
        })
        return
      }
      snapshotReads += 1
      if (failRedemptionRefresh && redemptionRefreshPending) {
        redemptionRefreshPending = false
        redemptionRefreshFailures += 1
        await route.fulfill({ status: 503, contentType: "application/json", body: "{}" })
        return
      }
      await route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(snapshot) })
      return
    }

    const body = request.postDataJSON() as Record<string, unknown> | null
    if (path === "/api/background-commerce/cart" && method === "POST") {
      const backgroundId = String(body?.backgroundId ?? "")
      const item = PRODUCTS[backgroundId]
      if (item && !snapshot.cart.items.some((candidate) => candidate.productKey === backgroundId)) {
        snapshot.cart.items.push(item)
        recalculateCart(snapshot)
      }
      await route.fulfill({ status: 200, contentType: "application/json", body: "{}" })
      return
    }
    if (path === "/api/background-commerce/cart" && method === "DELETE") {
      const backgroundId = String(body?.backgroundId ?? "")
      snapshot.cart.items = snapshot.cart.items.filter((item) => item.productKey !== backgroundId)
      recalculateCart(snapshot)
      await route.fulfill({ status: 200, contentType: "application/json", body: "{}" })
      return
    }
    if (path === "/api/background-commerce/credits/redeem" && method === "POST") {
      const backgroundId = String(body?.backgroundId ?? "")
      snapshot.creditBalance = Math.max(0, snapshot.creditBalance - 1)
      snapshot.ownedBackgroundIds = [...new Set([...snapshot.ownedBackgroundIds, backgroundId])]
      snapshot.ownerships = snapshot.ownerships.filter((entry) => entry.backgroundId !== backgroundId)
      snapshot.ownerships.push({
        backgroundId,
        source: "credit",
        status: "active",
        acquiredAt: "2026-07-22T12:00:00.000Z",
      })
      snapshot.cart.items = snapshot.cart.items.filter((item) => item.productKey !== backgroundId)
      recalculateCart(snapshot)
      redemptionRefreshPending = true
      await route.fulfill({ status: 200, contentType: "application/json", body: "{}" })
      return
    }
    if (path === "/api/background-commerce/checkout" && method === "POST") {
      checkoutBodies.push(body ?? {})
      if (checkoutOrder) {
        snapshot.cart.reservedOrder = { orderId: checkoutOrder.id, expiresAt: "2099-01-01T00:00:00.000Z" }
        await route.fulfill({ status: 200, json: { orderId: checkoutOrder.id, url: FIXTURE_CHECKOUT_URL } })
        return
      }
      await new Promise((resolve) => setTimeout(resolve, 100))
      await route.fulfill({
        status: 503,
        contentType: "application/json",
        body: JSON.stringify({
          error: "TAX_NOT_READY",
        }),
      })
      return
    }
    if (path === "/api/background-commerce/checkout/cancel" && method === "POST") {
      snapshot.cart.reservedOrder = null
      await route.fulfill({ status: 200, contentType: "application/json", body: "{}" })
      return
    }

    await route.fulfill({ status: 404, contentType: "application/json", body: "{}" })
  })

  return {
    sessionIdentity,
    snapshot,
    checkoutBodies,
    getSnapshotReads: () => snapshotReads,
    getRedemptionRefreshFailures: () => redemptionRefreshFailures,
    getPreferenceAccessFailures: () => preferenceAccessFailures,
    getPreferenceAccessSuccesses: () => preferenceAccessSuccesses,
    getSessionResponseCompletions: () => sessionResponseCompletions,
    getPreferenceRequestsBeforeSessionCompletion: () => preferenceRequestsBeforeSessionCompletion,
    restorePreferenceAccess: () => { preferenceAccessUnavailable = false },
    endMembership: () => { currentFeatureKeys = [] },
    setAppSettings: async (patch: Record<string, unknown>) => {
      // Always update the intercepted response state; persist the patch only
      // when the explicit disposable Browser-QA database gate passes.
      currentAppSettings = { ...currentAppSettings, ...patch }
      if (!isBrowserQaDatabaseTargetAuthorized(process.env)) return

      const response = await context.request.put(
        new URL("/api/account/preferences", baseURL).href,
        { data: { appSettings: patch } },
      )
      if (!response.ok()) {
        throw new Error(`Browser QA app-settings fixture write failed with HTTP ${response.status()}.`)
      }
    },
  }
}

test.afterEach(async ({}, testInfo) => {
  if (!signedInFixtureProjects.delete(testInfo.project.name)) return
  await removeSignedInUserFixture(testInfo.project.name, "background-commerce")
})

async function installGuestFixture(page: Page) {
  await page.route("**/api/auth/session", async (route) => {
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({ user: null, expires: null }),
    })
  })
  await page.route("**/api/account/preferences", async (route) => {
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({ features: [], chimerSettings: {}, appSettings: {} }),
    })
  })
  await page.route((url) => url.pathname.startsWith("/api/background-commerce"), async (route) => {
    await route.fulfill({ status: 500, contentType: "application/json", body: "{}" })
    throw new Error("Guest cart must not call account commerce APIs before sign-in")
  })
}

async function openClockBackground(page: Page, href = "/clock") {
  await page.goto(href, { waitUntil: "domcontentloaded" })
  const backgroundPanel = page.getByRole("dialog", { name: "Background" })
  const panelRequested = new URL(href, "http://massagelab.local").searchParams.get("panel") === "background"
  // The router opens a URL-requested panel; clicking its toggle again would
  // close or otherwise change the state the caller is trying to exercise.
  if (!panelRequested) {
    const clockOwner = page
      .getByRole("region", { name: "Chimer clock", includeHidden: true })
      .filter({ visible: true })
    await expect(clockOwner).toHaveCount(1)
    await expect(clockOwner).toBeVisible()
    // The clock owns a body-portal shell, so scope controls to that sole visible
    // shell after proving the visible clock owner instead of using DOM ancestry.
    const immersiveShell = page.locator("[data-immersive-shell]").filter({ visible: true })
    await expect(immersiveShell).toHaveCount(1)
    const controls = immersiveShell.getByRole("group", { name: "Immersive display controls" })
    await expect(controls).toHaveCount(1)
    const backgroundButton = controls.getByRole("button", { name: "Background", exact: true })
    await expect(backgroundButton).toHaveCount(1)
    await backgroundButton.click()
  }
  await expect(backgroundPanel).toBeVisible()
}

async function centerPremium(page: Page, backgroundId: string) {
  const slide = await centerCarouselItem(page, backgroundId, "Next background")
  await expect(slide).toHaveAttribute("data-centered", "true")
  return slide
}

const compactStillTrialEffects = [
  { id: "massage-lab-dither", label: "Dithered Smoke", context: "webgl2", landscapeWidth: 640 },
  { id: "massage-lab-waves", label: "Currents", context: "2d", landscapeWidth: 720 },
  { id: "massage-lab-letter-glitch", label: "Code Confetti", context: "2d", landscapeWidth: 720 },
  { id: "massage-lab-galaxy", label: "Constellations", context: "webgl", landscapeWidth: 720 },
  { id: "massage-lab-orb", label: "Halo", context: "webgl", landscapeWidth: 720 },
  { id: "massage-lab-silk", label: "Silk", context: "webgl", landscapeWidth: 720 },
] as const

async function openCompactTrial(
  page: Page,
  effect: { id: string; label: string },
  reducedMotion: "reduce" | "no-preference" = "no-preference",
) {
  await page.setViewportSize({ width: 760, height: 640 })
  await page.emulateMedia({ reducedMotion })
  await installGuestFixture(page)
  await page.addInitScript(() => {
    // The supported fullscreen fallback lets the test resize the open scene.
    Object.defineProperty(HTMLElement.prototype, "requestFullscreen", {
      configurable: true,
      value: () => Promise.reject(new Error("Fullscreen denied by the fixture")),
    })
  })

  await openClockBackground(page, "/clock?panel=background")
  const panel = page.getByRole("dialog", { name: "Background", exact: true })
  await centerPremium(page, effect.id)
  await panel.getByRole("button", { name: `Unlock ${effect.label} background`, exact: true }).click()
  const acquisition = page.getByRole("dialog", { name: `Unlock ${effect.label}`, exact: true })
  await page.setViewportSize({ width: 340, height: 700 })
  // Let the picker settle on the real clock before controlling trial time.
  const pauseClock = await installControlledTrialClock(page)
  await pauseClock()
  await acquisition.getByRole("button", { name: "Try fullscreen preview" }).click()
  return page.getByRole("dialog", { name: `Preview ${effect.label}`, exact: true })
}

for (const effect of compactStillTrialEffects) {
  test(`${effect.label} Clock trial distinguishes compact stills from motion`, async ({ page }) => {
    if (effect.context === "webgl2") {
      await page.addInitScript(() => {
        const drawArrays = WebGL2RenderingContext.prototype.drawArrays
        let submissions = 0
        Object.assign(window, { clockDitherSubmissions: () => submissions })
        WebGL2RenderingContext.prototype.drawArrays = function (this: WebGL2RenderingContext, ...args) {
          if (this.canvas instanceof HTMLCanvasElement && this.canvas.closest('[data-testid="clock-trial-background"]')) {
            submissions += 1
          }
          return Reflect.apply(drawArrays, this, args)
        }
      })
    }
    const preview = await openCompactTrial(page, effect)
    const status = preview.getByRole("status")
    await pollTrialWithClock(page, () => status.textContent()).toBe("Still preview")
    const firstStillTime = await page.evaluate(() => Date.now())
    await expect(preview.getByTestId("clock-trial-background").locator("canvas")).toBeVisible()

    await page.clock.fastForward(8_000)
    await page.setViewportSize({ width: 760, height: 640 })
    await pollTrialWithClock(page, () => status.textContent()).toBe("Preview playing")
    if (effect.context === "webgl2") {
      const drawCount = () => page.evaluate(() => Reflect.get(window, "clockDitherSubmissions")())
      await page.clock.runFor(150)
      await page.setViewportSize({ width: 600, height: 640 })
      await pollTrialWithClock(page, () => status.textContent()).toBe("Still preview")
      // Drain queued resize and draw work before checking a full interval at
      // the same compact width. The status alone cannot prove Dither is still.
      await page.clock.runFor(200)
      const stillSubmissions = await drawCount()
      await page.clock.runFor(200)
      expect(await drawCount()).toBe(stillSubmissions)

      await page.setViewportSize({ width: 760, height: 640 })
      await pollTrialWithClock(page, () => status.textContent()).toBe("Preview playing")
      // Require more than one two-pass shader frame after widening.
      await pollTrialWithClock(page, drawCount).toBeGreaterThan(stillSubmissions + 2)
    }
    await page.setViewportSize({ width: effect.landscapeWidth, height: 340 })
    await pollTrialWithClock(page, () => status.textContent()).toBe("Still preview")

    // Expire at the first still's deadline even after returning to motion.
    const elapsed = await page.evaluate(() => Date.now()) - firstStillTime
    await page.clock.fastForward(29_000 - elapsed)
    await expect(preview).toBeVisible()
    await page.clock.fastForward(1_500)
    await expect(preview).toHaveCount(0)
  })

  test(`${effect.label} Clock trial requires a real compact draw`, async ({ page }) => {
    await page.addInitScript((denied) => {
      const originalGetContext = HTMLCanvasElement.prototype.getContext
      Object.defineProperty(HTMLCanvasElement.prototype, "getContext", {
        value(this: HTMLCanvasElement, context: string, ...args: unknown[]) {
          if (context === denied && this.closest('[data-testid="clock-trial-background"]')) return null
          return Reflect.apply(originalGetContext, this, [context, ...args])
        },
      })
    }, effect.context)

    const preview = await openCompactTrial(page, effect)
    const status = preview.getByRole("status")
    await expect(status).toHaveText("Loading preview…")
    // Run the presentation frames so a false readiness signal cannot be hidden by the startup timeout.
    await page.clock.runFor(100)
    await expect(status).toHaveText("Loading preview…")
    await page.clock.fastForward(16_000)
    await expect(status).toHaveText("Live preview unavailable")
    await page.clock.fastForward(31_000)
    await expect(status).toHaveText("Live preview unavailable")
    await preview.getByRole("button", { name: "End preview" }).click()
    await expect(preview).toHaveCount(0)
  })
}

test("Speckled Veil continues animating after its initial layout retry", async ({ page }) => {
  await page.addInitScript(() => {
    const selector = '[data-testid="clock-trial-background"] [style*="--ml-canvas-reveal-background"]'
    const measure = HTMLElement.prototype.getBoundingClientRect
    let allowLayout = false
    let attempted = false
    Object.defineProperty(HTMLElement.prototype, "getBoundingClientRect", {
      configurable: true,
      value(this: HTMLElement) {
        if (!allowLayout && this.matches(selector)) {
          attempted = true
          return new DOMRect()
        }
        return measure.call(this)
      },
    })
    Object.assign(window, {
      hasRevealDotsLayoutAttempt: () => attempted,
      allowRevealDotsLayout: () => { allowLayout = true },
    })
  })
  const preview = await openCompactTrial(page, { id: "massage-lab-reveal-dots", label: "Speckled Veil" })
  await pollTrialWithClock(page, () => page.evaluate(() => Reflect.get(window, "hasRevealDotsLayoutAttempt")())).toBe(true)
  const status = preview.getByRole("status")
  await expect(status).toHaveText("Loading preview…")
  await page.evaluate(() => Reflect.get(window, "allowRevealDotsLayout")())
  await pollTrialWithClock(page, () => status.textContent()).toBe("Preview playing")
  const canvas = preview.getByTestId("clock-trial-background").locator("canvas")
  const first = await canvas.evaluate((element: HTMLCanvasElement) => element.toDataURL())
  await page.clock.runFor(500)
  const next = await canvas.evaluate((element: HTMLCanvasElement) => element.toDataURL())
  expect(next).not.toBe(first)
  await page.clock.runFor(500)
  expect(await canvas.evaluate((element: HTMLCanvasElement) => element.toDataURL())).not.toBe(next)
})

test("Speckled Veil Clock trial paints a still when the OS requests reduced motion", async ({ page }) => {
  const preview = await openCompactTrial(page, { id: "massage-lab-reveal-dots", label: "Speckled Veil" }, "reduce")
  const status = preview.getByRole("status")
  await pollTrialWithClock(page, () => status.textContent()).toBe("Still preview")
  const canvas = preview.getByTestId("clock-trial-background").locator("canvas")
  // The opening dialog scales its measured bounds until its CSS animation ends.
  await preview.evaluate(async (dialog) => {
    const transitions = dialog.getAnimations({ subtree: true })
      .filter(animation => animation.playState === "running" && Number.isFinite(animation.effect?.getTiming().iterations))
    await Promise.allSettled(transitions.map(animation => animation.finished))
  })
  await page.clock.runFor(100)
  const surface = () => canvas.evaluate((element: HTMLCanvasElement) => {
    const bytes = element.getContext("2d")?.getImageData(0, 0, element.width, element.height).data ?? []
    let hash = 2166136261
    for (const value of bytes) hash = Math.imul(hash ^ value, 16777619)
    return { width: element.width, height: element.height, hash }
  })
  const still = await surface()
  const paintedDotField = await canvas.evaluate((element: HTMLCanvasElement) => {
    const context = element.getContext("2d")
    const pixels = context?.getImageData(0, 0, element.width, element.height).data
    return Boolean(pixels?.some((value, index) => index % 4 < 3 && value !== pixels[index % 4]))
  })
  expect(paintedDotField).toBe(true)
  await page.clock.runFor(500)
  expect(await surface()).toEqual(still)

  await page.emulateMedia({ reducedMotion: "no-preference" })
  await pollTrialWithClock(page, () => status.textContent()).toBe("Preview playing")
  const moving = await surface()
  await page.clock.runFor(500)
  expect(await surface()).not.toEqual(moving)
})

test("compact Constellations Clock trial resamples its final fullscreen size", async ({ page }) => {
  test.setTimeout(90_000)
  await page.emulateMedia({ reducedMotion: "no-preference" })
  await page.setViewportSize({ width: 760, height: 640 })
  const pauseClock = await installControlledTrialClock(page)
  await installGuestFixture(page)
  await installTrialBitmapProbe(page, true, true)

  await openClockBackground(page, "/clock?panel=background")
  const panel = page.getByRole("dialog", { name: "Background", exact: true })
  await centerPremium(page, "massage-lab-galaxy")
  await panel.getByRole("button", { name: "Unlock Constellations background", exact: true }).click()
  await page.setViewportSize({ width: 320, height: 700 })
  await pauseClock()
  await page.getByRole("dialog", { name: "Unlock Constellations", exact: true })
    .getByRole("button", { name: "Try fullscreen preview" }).click()
  const preview = page.getByRole("dialog", { name: "Preview Constellations", exact: true })
  const canvas = preview.getByTestId("clock-trial-background").locator("canvas")
  const status = preview.getByRole("status")
  const proof = () => trialBitmapProof(page)
  await pollTrialWithClock(page, async () => (await proof()).held).toBeGreaterThan(0)
  const opening = await proof()
  const finalWidth = 350
  const openingSample = opening.posted.find(sample => sample.id === opening.held)
  expect(openingSample?.width).toBeLessThan(finalWidth)

  await page.setViewportSize({ width: finalWidth, height: 720 })
  await pollTrialWithClock(page, () => canvas.evaluate(node => (node as HTMLCanvasElement).width)).toBe(finalWidth)
  await expect(status).toHaveText("Loading preview…")

  // Deliver the old sample through the real worker, keeping the next one held.
  await page.evaluate(() => Reflect.get(window, "trialBitmapProbe").release(true))
  await pollTrialWithClock(page, async () => (await proof()).replies.find(reply => reply.id === opening.held)?.visible)
    .toBe(true)
  await pollTrialWithClock(page, async () => (await proof()).posted.find(sample => sample.width === finalWidth)?.id)
    .toBeGreaterThan(opening.held)
  const resized = await proof()
  expect(resized.posted.find(sample => sample.id === resized.held)?.width).toBe(finalWidth)
  expect(resized.replies.map(reply => reply.id)).toEqual([opening.held])
  // Let the host publish any premature readiness while verification remains held.
  await page.clock.runFor(50)
  await expect(status).toHaveText("Loading preview…")

  await setTrialBitmapHold(page, false)
  await pollTrialWithClock(page, () => status.textContent()).toBe("Still preview")
  expect((await proof()).replies.find(reply => reply.id === resized.held)?.visible).toBe(true)
  await preview.getByRole("button", { name: "End preview" }).click()
  await expect(preview).toHaveCount(0)
})

for (const blankFrame of [false, true]) {
  test(`Electric Glow Clock trial verifies ${blankFrame ? "blank" : "visible"} pixels in the compiled worker`, async ({ page }) => {
    await page.setViewportSize({ width: 900, height: 640 })
    await page.emulateMedia({ reducedMotion: "no-preference" })
    const pauseClock = await installControlledTrialClock(page)
    await installGuestFixture(page)
    await page.addInitScript((blank) => {
      const original = WebGLRenderingContext.prototype.drawArrays
      const samples: Array<{ url: string; visible: boolean }> = []
      const NativeWorker = window.Worker
      let matched = 0
      Object.assign(window, {
        electricMistFrameProbe: () => ({ matched, samples }),
        Worker: class extends NativeWorker {
          constructor(source: string | URL, options?: WorkerOptions) {
            super(source, options)
            this.addEventListener("message", (event: MessageEvent<unknown>) => {
              if (typeof event.data === "boolean") {
                samples.push({ url: new URL(source, location.href).href, visible: event.data })
              }
            })
          }
        },
      })
      WebGLRenderingContext.prototype.drawArrays = function (this: WebGLRenderingContext, ...args) {
        if (this.canvas instanceof HTMLCanvasElement && this.canvas.closest('[data-testid="clock-trial-background"]')) {
          matched += 1
          if (blank) return
        }
        return Reflect.apply(original, this, args)
      }
    }, blankFrame)

    await openClockBackground(page, "/clock?panel=background")
    const panel = page.getByRole("dialog", { name: "Background", exact: true })
    await centerPremium(page, "massage-lab-electric-mist")
    await panel.getByRole("button", { name: "Unlock Electric Glow background", exact: true }).click()
    const acquisition = page.getByRole("dialog", { name: "Unlock Electric Glow", exact: true })
    await pauseClock()
    await acquisition.getByRole("button", { name: "Try fullscreen preview" }).click()

    const preview = page.getByRole("dialog", { name: "Preview Electric Glow", exact: true })
    const status = preview.getByRole("status")
    const probe = () => page.evaluate(() => {
      const read = Reflect.get(window, "electricMistFrameProbe") as
        () => { matched: number; samples: Array<{ url: string; visible: boolean }> }
      return read()
    })
    await pollTrialWithClock(page, async () => (await probe()).matched).toBeGreaterThan(0)
    await pollTrialWithClock(page, async () => {
      const { samples } = await probe()
      return samples.some(sample => sample.visible === !blankFrame)
    }).toBe(true)
    const { samples } = await probe()
    expect(samples.every(({ url }) => {
      const asset = new URL(url)
      return asset.origin === new URL(page.url()).origin && asset.pathname.startsWith("/_next/")
    })).toBe(true)

    if (blankFrame) {
      await page.clock.runFor(100)
      await expect(status).toHaveText("Loading preview…")
      await page.clock.fastForward(16_000)
      await expect(status).toHaveText("Live preview unavailable")
      await page.clock.fastForward(31_000)
      await expect(status).toHaveText("Live preview unavailable")
      await preview.getByRole("button", { name: "End preview" }).click()
    } else {
      await pollTrialWithClock(page, () => status.textContent()).toBe("Preview playing")
      await page.clock.fastForward(31_000)
    }
    await expect(preview).toHaveCount(0)
  })
}

function accessCard(slide: Awaited<ReturnType<typeof centerPremium>>) {
  return slide
    .locator("xpath=ancestor::section[@aria-label='Background carousel']")
    .getByTestId("background-carousel-controls")
}

async function openChimerAfterPreferenceSeed(page: Page) {
  const preferenceSeed = page.waitForResponse((response) =>
    new URL(response.url()).pathname === "/api/account/preferences"
      && response.request().method() === "PUT"
      && response.ok())
  await page.goto("/chimer", { waitUntil: "domcontentloaded" })
  // The signed-in fixture starts with no saved Chimer preference. Let the
  // initial device seed settle before editing so the test does not race the
  // authoritative response that hydration is specifically designed to adopt.
  await preferenceSeed
}

async function startActiveChimer(page: Page) {
  await openChimerAfterPreferenceSeed(page)
  await page.getByRole("button", { name: /^Increase minutes$/i }).click()
  for (let step = 0; step < 4; step += 1) {
    await page.getByRole("button", { name: /^Continue$/i }).click()
  }
  await page.getByRole("button", { name: /^Start Chimer$/i }).click()
  await expect(page.getByLabel("Running Chimer timer")).toBeVisible()
}

async function openMusicBackground(page: Page) {
  await page.addInitScript(() => {
    localStorage.setItem("massagelab-atmosphere-v2", JSON.stringify({
      version: 2,
      favorites: ["tone-proof-drone"],
      recentStations: ["tone-proof-drone"],
      volume: 0.4,
      miniPlayerCollapsed: false,
      visualizer: { backgroundId: null, showClock: false },
      migrations: { legacyMusicBackground: true },
    }))
  })
  await page.goto("/music", { waitUntil: "domcontentloaded" })
  await expect(
    page.getByRole("heading", { level: 1, name: "Atmosphere", exact: true, includeHidden: false }),
  ).toBeAttached()
  await expect(page.getByRole("region", { name: "Atmosphere audio stations" }))
    .toHaveAttribute("data-music-storage-status", "available")
  await centerCarouselItem(page, "mlab-proof-drone", "Next station")
  await page.getByRole("button", { name: /^Play Drone$/i }).click()
  const playerToolbar = page.getByTestId("music-player-toolbar")
  await expect(playerToolbar).toBeVisible({ timeout: 30_000 })
  await expect(playerToolbar.getByText("Drone", { exact: true })).toBeVisible()
  await playerToolbar.getByRole("link", { name: /^Background$/i }).click()
  await expect(page).toHaveURL(/\/clock\?[^#]*source=music/)
  await expect(page.getByLabel("Music visualizer")).toBeVisible()
  await expect(page.getByRole("dialog", { name: "Background" })).toBeVisible()
}

test("guest Clock trial starts on request and restores the previous selection after expiry", async ({ page }) => {
  test.setTimeout(90_000)
  await page.emulateMedia({ reducedMotion: "no-preference" })
  await page.clock.install()
  await installGuestFixture(page)
  await page.addInitScript(({ backgroundId }) => {
    localStorage.setItem("massagelab-chimer-settings", JSON.stringify({
      massageLabAuroraSpeed: 1.65,
      backgroundVisualPreferences: {
        version: 1,
        visualPresetsByBackground: {
          [backgroundId]: [{ id: "saved-glow", name: "Saved Night Glow", timestamp: 1_800_000,
            properties: { massageLabAuroraSpeed: 1.65 }, mapping: {} }],
        },
      },
    }))
  }, { backgroundId: AURORA_ID })
  await openClockBackground(page)

  const panel = page.getByRole("dialog", { name: "Background", exact: true })
  const solid = await centerPremium(page, "solid-color")
  await accessCard(solid).getByRole("button", { name: /^(Select|Selected) Solid Color background$/ }).click()
  const clockBackground = page.getByTestId("chimer-premium-background")
  await expect(clockBackground).toHaveAttribute("data-background-id", "solid-color")
  const savedPreferences = await page.evaluate(() => JSON.parse(localStorage.getItem("massagelab-chimer-settings") ?? "null"))
  expect(savedPreferences).toMatchObject({
    massageLabAuroraSpeed: 1.65,
    backgroundVisualPreferences: { visualPresetsByBackground: { [AURORA_ID]: [{ name: "Saved Night Glow" }] } },
  })
  await page.locator("[data-immersive-shell]:visible").getByRole("button", { name: "Background", exact: true }).click()
  const guide = page.getByText("Android compatibility", { exact: true })
  await guide.click()
  await expect(page.getByText("The AtmoShaper Android app requires Android 9 or later.")).toBeVisible()
  await expect(page.getByText("Android 9 and later", { exact: true })).toBeVisible()
  await expect(page.getByText("Below Android 9", { exact: true })).toBeVisible()
  await expect(page.getByText(/Open Clock in your browser and check that it loads/)).toBeVisible()
  await expect(page.getByText(/Chrome 111 and later/)).toBeVisible()
  await expect(page.getByText(/Basic Clock controls and fullscreen worked on a Moto X Pure Edition with Android 7 and Chrome 119/)).toBeVisible()
  await expect(page.getByText(/Other setups below Android 9 still need testing/)).toBeVisible()
  await expect(page.getByText(/The updated Arc Currant renderer averaged about 60 compositor presentations per second near the end of separate 20-minute fullscreen portrait and landscape tests/)).toBeVisible()
  await expect(page.getByText("Android 9 browser tests", { exact: true })).toBeVisible()
  await expect(page.getByText(/Galaxy Note 8 with Chrome 119, default Bubbles using WebGL averaged 59 compositor presentations per second/)).toContainText("near the end of a 20-minute fullscreen landscape test")
  await expect(page.getByText("Android 16 app tests", { exact: true })).toBeVisible()
  await expect(page.getByText(/Galaxy S22 Ultra, Roaming Sweep with alternate colors measured 60 compositor presentations per second/)).toContainText("Bubbles with alternate colors measured 58 in the ending sample of a separate 20-minute test.")
  await expect(page.getByText(/For other devices, Android versions, or settings, try a fullscreen preview in your browser/)).toContainText("The installed Clock can behave differently.")
  await expect(page.getByText(/Descent’s updated Canvas fallback averaged 60 compositor presentations per second/)).toContainText("near the end of a 20-minute fullscreen landscape test in Chrome on the Galaxy Note 8 with the original colors, 96 lines, 96 discs, and WebGL disabled for the test.")
  await expect(page.getByText(/Descent’s updated Canvas fallback averaged 41 compositor presentations per second/)).toContainText("near the end of a 20-minute fullscreen landscape test in Chrome on that Moto X with the original colors, 96 lines, 96 discs, and WebGL disabled for the test.")
  await guide.focus()
  await page.keyboard.press("Tab")
  const guideDetails = panel.getByRole("region", { name: "Android compatibility details" })
  await expect(guideDetails).toBeFocused()
  const guideLimitations = guideDetails.getByRole("list", { name: "Observed Android limitations" })
  await expect(guideLimitations.getByText(/Descent’s Canvas fallback showed gaps/)).toBeVisible()
  await expect(guideLimitations.getByText(/Descent’s Canvas fallback showed gaps/)).toContainText("the updated WebGL renderer averaged 51–52 compositor presentations per second")
  await expect(guideLimitations.getByText(/Descent’s Canvas fallback showed gaps/)).toContainText("The original installed Canvas renderer averaged 20–24 compositor presentations per second")
  await expect(guideLimitations.getByText(/Descent’s Canvas fallback showed gaps/)).toContainText("After WebGL context loss, the updated installed Canvas fallback averaged 35–36 compositor presentations per second near the end of separate 20-minute fullscreen landscape tests with those same two palettes")
  await expect(guideLimitations.getByText(/Arc Currant averaged about 10 compositor presentations per second/)).toContainText("about 60 compositor presentations per second near the end of separate 20-minute fullscreen portrait and landscape tests at default settings")
  await expect(guideLimitations.getByText(/An earlier sustained test of its default CSS settings/)).toBeVisible()
  await expect(guideLimitations.getByText(/Bubbles showed gaps/)).toContainText("the power and temperature safeguard stopped an earlier fullscreen landscape test before fifteen minutes")
  await expect(guideLimitations.getByText(/Bubbles showed gaps/)).toContainText("In a separate 20-minute fullscreen landscape test using default WebGL settings, a fan, and a powered USB hub, Bubbles averaged about 54 compositor presentations per second in the ending sample")
  await expect(guideLimitations.getByText(/Hypercube showed uneven motion at default settings/)).toContainText("Moto X Pure Edition (Android 7, Chrome 119)")
  await expect(guideLimitations.getByText(/Hypercube showed uneven motion at default settings/)).toContainText("23–25 displayed frames per second")
  await expect(guideLimitations.getByText(/Kaleidoscope Rays averaged about 3 compositor presentations per second/)).toContainText("Moto X Pure Edition (Android 7, Chrome 119)")
  await expectStockNote8KaleidoscopeGuidance(guideLimitations.getByText(/Kaleidoscope Rays averaged about 3 compositor presentations per second/))
  const guideFirefliesObservation = guideLimitations.getByText(/Fireflies averaged 29.5 background updates per second/)
  await expect(guideFirefliesObservation).toContainText("With the original stock renderer and Motion On")
  await expect(guideFirefliesObservation).toContainText("about 45 compositor presentations per second in the ending sample of a 20-minute fullscreen landscape test")
  await expect(guideFirefliesObservation).toContainText("stock Clock appearance with 12-hour digital digits and seconds hidden")
  await expect(guideLimitations.getByText(/Kaleidoscope Rays averaged about 3 compositor presentations per second/)).toContainText("a slight hitch when the digits changed")
  await expect(guideLimitations.getByText(/Kaleidoscope Rays averaged about 3 compositor presentations per second/)).toContainText("about 31 distinct background frames per second after 20 minutes in fullscreen landscape with 64 rays, distortion 50, intensity 5, Rotate 3D, speed 0.5 and the orange, blue, pink and navy palette")
  await expect(guideLimitations.getByText(/Kaleidoscope Rays averaged about 3 compositor presentations per second/)).toContainText("Lighten blending and a 796 × 384 CSS-pixel viewport at DPR 3.75")
  await expect(guideLimitations.getByText(/Kaleidoscope Rays averaged about 3 compositor presentations per second/)).toContainText("with the original renderer in Previous Tools Clock on the Galaxy Note 8 (Android 9, WebView 119) averaged about 6 compositor presentations per second")
  await expect(guideLimitations.getByText(/Kaleidoscope Rays averaged about 3 compositor presentations per second/)).toContainText("With the dispersed Screen renderer, 64 rays, distortion 50, intensity 5, Rotate 3D, speed 0.5 and the orange, blue, pink and navy palette, the Note 8 averaged about 57 compositor presentations and 60 distinct background updates per second")
  await expect(guideLimitations.getByText(/Kaleidoscope Rays averaged about 3 compositor presentations per second/)).toContainText("WebView 119.0.6045.67, Motion On, default 12-hour digital digits with seconds hidden, and an 846 × 412 CSS-pixel fullscreen landscape viewport at DPR 3.5.")
  await expect(guideLimitations.getByText(/Constellations averaged about 6 compositor presentations per second/)).toContainText("Moto X Pure Edition (Android 7, Chrome 119)")
  await expect(guideLimitations.getByText(/Constellations averaged about 6 compositor presentations per second/)).toContainText("a fan and a powered USB hub, Constellations drew about 33 distinct background updates per second near the end of a 20-minute fullscreen landscape test")
  await expect(guideLimitations.getByText(/Constellations averaged about 6 compositor presentations per second/)).toContainText("Galaxy Note 8 (Android 9, WebView 119), the original renderer averaged about 12 frames per second with default settings and Motion On")
  await expect(guideLimitations.getByText(/Constellations averaged about 6 compositor presentations per second/)).toContainText("With WebView 119.0.6045.67 and an 846 × 412 Clock viewport, the updated renderer drew 33 distinct background frames per second near the end of a 20-minute fullscreen landscape test with the same settings.")
  await expect(guideLimitations.getByText(/Constellations averaged about 6 compositor presentations per second/)).toContainText("Galaxy S22 Ultra (Android 16, installed Clock) with WebView 158.0.8127.92, the updated renderer averaged 52 compositor presentations per second")
  await expect(guideLimitations.getByText(/Constellations averaged about 6 compositor presentations per second/)).toContainText("can return to the original renderer if graphics rendering is interrupted again after recovery")
  await expect(guideLimitations.getByText(/Skybreak averaged about 25 compositor presentations per second/)).toContainText("Galaxy Note 8 (Android 9, WebView 119)")
  await expect(guideLimitations.getByText(/Skybreak averaged about 25 compositor presentations per second/)).toContainText("43 compositor presentations per second near the end of a separate 20-minute fullscreen landscape test with Motion On, the default ray controls, a purple backdrop (#27113E), and light blue rays (#79E5FA). That test ran with WebView 119.0.6045.67 at an 846 × 412 CSS-pixel viewport at DPR 3.5.")
  await expect(guideLimitations.getByText(/Pale Blue Dot showed a dark globe at default settings/)).toContainText("Moto X Pure Edition (Android 7, Chrome 119)")
  await expect(guideLimitations.getByText(/Pale Blue Dot showed a dark globe at default settings/)).toContainText("Chrome closed during a later fullscreen test while the animation was paused.")
  await expect(guideLimitations.getByText(/With Scanline at default settings, the screen appeared black/)).toContainText("in repeated fullscreen landscape web Clock tests on the Moto X Pure Edition (Android 7, Chrome 119)")
  await expect(guideLimitations.getByText(/With Scanline at default settings, the screen appeared black/)).toContainText("Chrome also closed during a later fullscreen test.")
  await expect(guideLimitations.getByText(/Nomad showed no visible motion at default settings/)).toContainText("The time remained readable in those tests.")
  await expect(guideLimitations.getByText(/Nomad showed no visible motion at default settings/)).toContainText("Chrome closed during later fullscreen tests before sustained motion could be verified.")
  const hexGridObservation = guideLimitations.getByText(/Hex grid’s updated renderer averaged about 58 compositor presentations per second/)
  await expect(hexGridObservation).toContainText("separate 20-minute fullscreen landscape tests on the Galaxy Note 8 (Android 9, Chrome 119)")
  await expect(hexGridObservation).toContainText("18 px hexes, 1 px joints, and 60% active hexes")
  await expect(guideLimitations.getByText(/DNA showed uneven motion with its original renderer/)).toContainText("Galaxy Note 8 (Android 9, Chrome 119)")
  await expect(guideLimitations.getByText(/DNA showed uneven motion with its original renderer/)).toContainText("about 57 presentations per second in a separate opening test and about 59 at the end of a 20-minute fullscreen landscape test")
  await expect(guideLimitations.getByText(/DNA showed uneven motion with its original renderer/)).toContainText("Moto X Pure Edition (Android 7, Chrome 119), the updated renderer at default settings averaged about 60 compositor presentations per second in the ending sample")
  await expect(guideLimitations.getByText(/Convergence showed long pauses with alternate colors/)).toContainText("Galaxy Note 8 (Android 9, WebView 119)")
  await expect(guideLimitations.getByText(/Convergence showed long pauses with alternate colors/)).toContainText("updated animation drew 33 distinct background frames per second")
  await expect(guideLimitations.getByText(/Convergence showed long pauses with alternate colors/)).toContainText("Previous Tools uses 12 lines, eight signals, bloom strength 1 and radius 0.35 with the Source palette")
  await expect(guideLimitations.getByText(/Convergence showed long pauses with alternate colors/)).toContainText("all four saved controls are at or above the listed values")
  await expect(guideLimitations.getByText(/Convergence showed long pauses with alternate colors/)).toContainText("about 31 compositor presentations per second at all five checkpoints in a 20-minute fullscreen test")
  await expect(guideLimitations.getByText(/Convergence showed long pauses with alternate colors/)).toContainText("Saved settings remain available on other setups.")
  await expect(guideLimitations.getByText(/Signal Comets moved unevenly with long gaps at default settings/)).toContainText("Moto X Pure Edition (Android 7, Chrome 119)")
  await expect(guideLimitations.getByText(/Signal Comets moved unevenly with long gaps at default settings/)).toContainText("Chrome closed when opening the default live fullscreen preview on that Moto X.")
  await expect(guideLimitations.getByText(/Signal Comets moved unevenly/)).toContainText("Galaxy S22 Ultra (Android 16, installed Clock)")
  await expect(guideLimitations.getByText(/Signal Comets moved unevenly/)).toContainText("57 compositor presentations per second in the same installed profile")
  await guide.click()
  await centerPremium(page, AURORA_ID)
  await panel.getByRole("button", { name: `Unlock ${AURORA_NAME} background` }).click()

  const acquisition = page.getByRole("dialog", { name: `Unlock ${AURORA_NAME}` })
  const preview = page.getByRole("dialog", { name: `Preview ${AURORA_NAME}` })
  await expect(preview).toHaveCount(0)
  // Control interactions must not spend time from the 30-second window.
  await page.clock.pauseAt(await page.evaluate(() => Date.now() + 10_000))
  await acquisition.getByRole("button", { name: "Try fullscreen preview" }).click()
  const renderer = preview.getByTestId("clock-trial-background")
  await expect(renderer).toHaveAttribute("data-background-effect-mounted", "true")
  await page.clock.runFor(100)
  await expect(preview.getByRole("status")).toHaveText("Preview playing")
  const firstPlayingAt = await page.evaluate(() => Date.now())
  await expect(renderer).toHaveAttribute("data-background-id", AURORA_ID)
  await expect(preview.getByRole("timer", { name: "Current time" })).toBeVisible()
  const auroraEffect = renderer.locator('[style*="--ml-aurora-opacity"]')
  const speed = preview.getByRole("slider", { name: "Motion speed" })
  const intensity = preview.getByRole("slider", { name: "Intensity" })
  await expect(speed).toHaveAttribute("aria-valuenow", "1")
  await expect(intensity).toHaveAttribute("aria-valuenow", "0.5")
  await preview.getByRole("button", { name: "Soft glow" }).click()
  await expect(speed).toHaveAttribute("aria-valuenow", "0.5")
  await expect(intensity).toHaveAttribute("aria-valuenow", "0.25")
  await expect(auroraEffect).toHaveCSS("--ml-aurora-opacity", "0.25")
  await speed.press("PageUp")
  await speed.press("PageUp")
  await expect(speed).toHaveAttribute("aria-valuenow", "1.5")
  await expect(auroraEffect).toHaveCSS("--ml-aurora-animation-duration", "40s")
  await expect.poll(() => preview.evaluate((element) => document.fullscreenElement === element)).toBe(true)
  const themeColor = preview.getByRole("button", { name: "Theme color picker" })
  const defaultThemeColor = await themeColor.innerText()
  await themeColor.click()
  const picker = preview.getByRole("dialog", { name: "Theme color picker" })
  const hex = picker.getByRole("textbox", { name: "Theme color hex value" })
  await hex.click()
  await expect(hex).toBeFocused()
  await hex.fill("#8844ff")
  await expect(themeColor).toHaveText("#8844ff")
  await picker.getByRole("button", { name: "Close color picker" }).click()
  await expect(picker).toHaveCount(0)
  await expect(themeColor).toBeFocused()
  await preview.getByRole("button", { name: "Reset to defaults" }).click()
  await expect(speed).toHaveAttribute("aria-valuenow", "1")
  await expect(intensity).toHaveAttribute("aria-valuenow", "0.5")
  await expect(themeColor).toHaveText(defaultThemeColor)
  // The initial clock step can place readiness up to 100 ms before observation.
  await page.clock.fastForward(await page.evaluate((ready) => ready + 29_800 - Date.now(), firstPlayingAt))
  await expect(preview).toBeVisible()
  await page.clock.fastForward(400)
  await expect(preview).toHaveCount(0)
  await expect(panel).toHaveCount(0)
  await expect(clockBackground).toHaveAttribute("data-background-id", "solid-color")
  const restoredPreferences = await page.evaluate(() => JSON.parse(localStorage.getItem("massagelab-chimer-settings") ?? "null"))
  expect(restoredPreferences).toEqual(savedPreferences)
})

const webglTrial = test.extend({ launchOptions: { args: ["--use-angle=swiftshader", "--enable-unsafe-swiftshader"] } })

webglTrial.describe("Arc Currant Clock trial atlas", () => {
  webglTrial.use({ viewport: { width: 392, height: 412 }, deviceScaleFactor: 3 })

  for (const denyAtlas of [false, true]) {
    webglTrial(denyAtlas ? "keeps rendering when atlas allocation fails" : "uses the stock atlas and renders edited theme colors", async ({ page }) => {
      webglTrial.setTimeout(120_000)
      await page.emulateMedia({ reducedMotion: "no-preference" })
      const pauseClock = await installControlledTrialClock(page)
      await installGuestFixture(page)
      await installTrialBitmapProbe(page, false, false, { measureArcStockColor: denyAtlas })
      await page.addInitScript((denied) => {
        if (!denied) return
        const prototype = WebGLRenderingContext.prototype
        const allocate = prototype.createFramebuffer
        Object.defineProperty(prototype, "createFramebuffer", {
          value(this: WebGLRenderingContext) {
            if (this.canvas instanceof HTMLCanvasElement && this.canvas.closest('[data-testid="clock-trial-background"]')) {
              document.documentElement.dataset.arcAtlasAllocationDenied = "true"
              return null
            }
            return allocate.call(this)
          },
        })
      }, denyAtlas)
      await openClockBackground(page)
      // Keep the eligibility DPR and moving viewport. Bound only the owned
      // backing surface so CI's software GL can draw the real trial frames.
      await page.addStyleTag({ content: `
        [data-testid="clock-trial-background"][data-background-id="massage-lab-floating-lines"] {
          width: 196px !important;
          height: 206px !important;
        }
      ` })
      const panel = page.getByRole("dialog", { name: "Background", exact: true })
      await centerPremium(page, "massage-lab-floating-lines")
      await panel.getByRole("button", { name: "Unlock Arc Currant background" }).click()
      const acquisition = page.getByRole("dialog", { name: "Unlock Arc Currant", exact: true })
      await pauseClock()
      await acquisition.getByRole("button", { name: "Try fullscreen preview" }).click()

      const preview = page.getByRole("dialog", { name: "Preview Arc Currant", exact: true })
      const status = preview.getByRole("status")
      // Advance one animation frame per poll and let the real bitmap worker
      // reply between polls. Runner wall time cannot consume the trial.
      const pollArcFrame = <T,>(read: () => Promise<T>, timeout = 7_500) => expect.poll(async () => {
        await page.clock.runFor(17)
        return read()
      }, { intervals: [100], timeout })
      await pollArcFrame(() => status.textContent(), 12_000).toBe("Preview playing")
      const renderer = preview.getByTestId("clock-trial-background")
      const canvas = renderer.locator("canvas")
      const atlas = renderer.locator("[data-arc-clock-atlas]")
      async function expectVisibleLines(themed = false) {
        await expect(canvas).toBeVisible()
        await renderer.evaluate((host, themed) => {
          const captureAttribute = "data-arc-test-colored-frame"
          host.removeAttribute(captureAttribute)
          const prototype = WebGLRenderingContext.prototype
          const draw = prototype.drawArrays
          // Inspect completed scene draws until the requested palette reaches
          // the actual framebuffer. A pending React edit can leave one old frame.
          prototype.drawArrays = function (mode, first, count) {
            draw.call(this, mode, first, count)
            if (!(this.canvas instanceof HTMLCanvasElement) || !host.contains(this.canvas)
              || this.getParameter(this.FRAMEBUFFER_BINDING)) return
            const width = this.drawingBufferWidth
            const height = this.drawingBufferHeight
            const pixels = new Uint8Array(width * height * 4)
            this.readPixels(0, 0, width, height, this.RGBA, this.UNSIGNED_BYTE, pixels)
            for (let index = 0; index < pixels.length; index += 4) {
              const red = pixels[index]
              const green = pixels[index + 1]
              const blue = pixels[index + 2]
              // The edited green theme produces pixels the stock colors cannot.
              const colored = themed ? green > Math.max(red, blue) + 20
                : Math.max(red, green, blue) - Math.min(red, green, blue) > 15
              if (!colored) continue
              host.setAttribute(captureAttribute, "true")
              prototype.drawArrays = draw
              break
            }
          }
        }, themed)
        await pollArcFrame(() => renderer.getAttribute("data-arc-test-colored-frame")).toBe("true")
      }
      if (denyAtlas) {
        await pollArcFrame(() => page.locator("html").getAttribute("data-arc-atlas-allocation-denied")).toBe("true")
        await expect(atlas).toHaveCount(0)
        await expect(canvas).toBeVisible()
        // The same bitmap must show the stock blue lines and pass the real
        // readiness worker, without requesting another software GL readback.
        const { replies } = await trialBitmapProof(page)
        expect(replies.some(sample => sample.visible && (sample.stockBluePixels ?? 0) >= 3)).toBe(true)
        await expect(preview.getByRole("button", { name: "Theme color picker" })).toBeEnabled()
      } else {
        await pollArcFrame(() => atlas.count()).toBe(1)
        await expectVisibleLines()
        const theme = preview.getByRole("button", { name: "Theme color picker" })
        await theme.click()
        const picker = preview.getByRole("dialog", { name: "Theme color picker" })
        await picker.getByRole("textbox", { name: "Theme color hex value" }).fill("#00ff00")
        await expect(theme).toHaveText("#00ff00")
        await picker.getByRole("button", { name: "Close color picker" }).click()
        await expect(atlas).toHaveCount(0)
        await expectVisibleLines(true)
      }
      await expect(preview.getByRole("timer", { name: "Current time" })).toBeVisible()
      const { firstPlayingAt } = await trialBitmapProof(page)
      if (firstPlayingAt === null) throw new Error("Arc Currant trial never entered its timed playing state")
      const elapsed = (await page.evaluate(() => Date.now())) - firstPlayingAt
      await page.clock.fastForward(29_900 - elapsed)
      await expect(preview).toBeVisible()
      await page.clock.fastForward(200)
      await expect(preview).toHaveCount(0)
    })
  }
})

webglTrial("Tidal Glass falls back after a draw error and restores its bounded pixel probe on resize", async ({ page }) => {
  await page.setViewportSize({ width: 846, height: 640 })
  await page.emulateMedia({ reducedMotion: "no-preference" })
  const pauseClock = await installControlledTrialClock(page)
  await installGuestFixture(page)
  await page.addInitScript(() => {
    Object.defineProperty(HTMLElement.prototype, "requestFullscreen", {
      configurable: true,
      value: () => Promise.reject(new Error("Use the trial dialog fallback")),
    })
    const readsByBacking: Record<string, number> = {}
    let backing = ""
    let blockedBacking: string | undefined
    let draws = 0
    let rejectedDraw = 0
    let firstReadDraw = 0
    const isTrialCanvas = (gl: WebGLRenderingContext) => gl.canvas instanceof HTMLCanvasElement
      && Boolean(gl.canvas.closest('[data-testid="clock-trial-background"][data-background-id="massage-lab-wave-current"]'))
    // This real wave phase has visible variation away from the flat center row.
    const timeUniforms = new WeakSet<WebGLUniformLocation>()
    const getUniformLocation = WebGLRenderingContext.prototype.getUniformLocation
    WebGLRenderingContext.prototype.getUniformLocation = function (program, name) {
      const location = getUniformLocation.call(this, program, name)
      if (name === "uTime" && location && isTrialCanvas(this)) timeUniforms.add(location)
      return location
    }
    const uniform1f = WebGLRenderingContext.prototype.uniform1f
    WebGLRenderingContext.prototype.uniform1f = function (location, value) {
      uniform1f.call(this, location, blockedBacking && location && timeUniforms.has(location) ? 1.2 : value)
    }
    const draw = WebGLRenderingContext.prototype.drawElements
    WebGLRenderingContext.prototype.drawElements = function (...args) {
      draw.apply(this, args)
      if (isTrialCanvas(this)) draws += 1
    }
    const getError = WebGLRenderingContext.prototype.getError
    WebGLRenderingContext.prototype.getError = function () {
      const error = getError.call(this)
      if (error === this.NO_ERROR && draws > 0 && rejectedDraw === 0 && isTrialCanvas(this)) {
        rejectedDraw = draws
        return this.INVALID_OPERATION
      }
      return error
    }
    Object.assign(window, {
      getWaveTrialReads: () => ({ backing, reads: readsByBacking[backing] ?? 0 }),
      getWaveTrialFallback: () => ({ rejectedDraw, firstReadDraw }),
      allowResizedWaveTrialReads: () => { blockedBacking = backing },
    })
    const readPixels = WebGLRenderingContext.prototype.readPixels
    WebGLRenderingContext.prototype.readPixels = function (...args) {
      if (!isTrialCanvas(this)) return readPixels.apply(this, args)
      if (firstReadDraw === 0) firstReadDraw = draws
      backing = `${this.drawingBufferWidth}x${this.drawingBufferHeight}`
      readsByBacking[backing] = (readsByBacking[backing] ?? 0) + 1
      const destination = args[6]
      if ((!blockedBacking || backing === blockedBacking) && destination instanceof Uint8Array) destination.fill(0)
      else readPixels.apply(this, args)
    }
  })
  await openClockBackground(page)
  expect(await page.evaluate(() => typeof createImageBitmap === "function"
    && typeof Worker === "function" && typeof OffscreenCanvas === "function")).toBe(true)
  await centerPremium(page, "massage-lab-wave-current")
  await page.getByRole("button", { name: "Unlock Tidal Glass background" }).click()
  await pauseClock()
  await page.getByRole("dialog", { name: "Unlock Tidal Glass" })
    .getByRole("button", { name: "Try fullscreen preview" }).click()

  const trial = page.getByRole("dialog", { name: "Preview Tidal Glass" })
  const status = trial.getByRole("status")
  const probe = () => page.evaluate(() => (
    window as Window & { getWaveTrialReads?: () => { backing: string; reads: number } }
  ).getWaveTrialReads?.() ?? { backing: "", reads: 0 })
  const fallbackProbe = () => page.evaluate(() =>
    Reflect.get(window, "getWaveTrialFallback")() as { rejectedDraw: number; firstReadDraw: number })
  await pollTrialWithClock(page, async () => (await fallbackProbe()).rejectedDraw).toBeGreaterThan(0)
  await pollTrialWithClock(page, async () => (await probe()).reads).toBe(12)
  const initial = await probe()
  const { rejectedDraw, firstReadDraw } = await fallbackProbe()
  expect(firstReadDraw).toBeGreaterThan(rejectedDraw)
  const canvas = await trial.getByTestId("clock-trial-background").locator("canvas").elementHandle()
  await page.evaluate(() => window.dispatchEvent(new Event("resize")))
  await page.clock.runFor(700)
  await expect(status).not.toHaveText("Preview playing")
  expect(await probe()).toEqual(initial)
  await page.evaluate(() => {
    const allow = (window as Window & { allowResizedWaveTrialReads?: () => void }).allowResizedWaveTrialReads
    if (!allow) throw new Error("The Tidal Glass pixel probe was not installed")
    allow()
  })
  await page.setViewportSize({ width: 900, height: 670 })
  await pollTrialWithClock(page, async () => (await probe()).backing).not.toBe(initial.backing)
  await pollTrialWithClock(page, () => status.textContent()).toBe("Preview playing")
  const resized = await probe()
  expect(resized.reads).toBeGreaterThan(0)
  expect(resized.reads).toBeLessThanOrEqual(12)
  if (!canvas) throw new Error("The original Tidal Glass canvas did not mount")
  expect(await canvas.evaluate(node => node.isConnected)).toBe(true)
})

webglTrial.describe("Starlight Clock trial context recovery", () => {

  async function openStarlightTrial(page: Page) {
    await page.setViewportSize({ width: 760, height: 480 })
    await page.emulateMedia({ reducedMotion: "no-preference" })
    const pauseClock = await installControlledTrialClock(page)
    await installGuestFixture(page)
    await page.addInitScript(() => {
      // Anchor expiry to the first rendered playing state, with browser time paused.
      const observer = new MutationObserver(() => {
        const host = document.querySelector('[data-testid="clock-trial-background"][data-background-id="massage-lab-light-speed"]')
        if (host?.closest('[role="dialog"]')?.querySelector('[role="status"]')?.textContent === "Preview playing") {
          document.documentElement.dataset.starlightFirstPlayingAt = String(Date.now())
          observer.disconnect()
        }
      })
      observer.observe(document, { subtree: true, childList: true, characterData: true })
    })
    await openClockBackground(page)
    const panel = page.getByRole("dialog", { name: "Background", exact: true })
    const solid = await centerPremium(page, "solid-color")
    await accessCard(solid).getByRole("button", { name: /^(Select|Selected) Solid Color background$/ }).click()
    const selected = page.getByTestId("chimer-premium-background")
    await expect(selected).toHaveAttribute("data-background-id", "solid-color")
    const saved = () => page.evaluate(() => JSON.parse(localStorage.getItem("massagelab-chimer-settings") ?? "null"))
    const savedBeforeTrial = await saved()
    const backgroundControl = page.locator("[data-immersive-shell]:visible").getByRole("button", { name: "Background", exact: true })
    await backgroundControl.click()
    await centerPremium(page, "massage-lab-light-speed")
    await panel.getByRole("button", { name: "Unlock Starlight background" }).click()
    const acquisition = page.getByRole("dialog", { name: "Unlock Starlight", exact: true })
    await pauseClock()
    await acquisition.getByRole("button", { name: "Try fullscreen preview" }).click()

    const preview = page.getByRole("dialog", { name: "Preview Starlight", exact: true })
    const status = preview.getByRole("status")
    const renderer = preview.getByTestId("clock-trial-background")
    const webgl = renderer.locator("[data-starlight-shadows]")
    const scene = renderer.locator("[data-active-renderer]")
    await pollTrialWithClock(page, () => status.textContent()).toBe("Preview playing")
    await expect(scene).toHaveAttribute("data-active-renderer", "canvas-2d-webgl-rays")
    await expect(webgl).toBeVisible()
    return { preview, status, renderer, webgl, scene, panel, selected, saved, savedBeforeTrial, backgroundControl }
  }

  webglTrial("waits for Starlight's first frame when the authored Canvas is already lost", async ({ page }) => {
    webglTrial.setTimeout(90_000)
    await page.setViewportSize({ width: 760, height: 480 })
    const pauseClock = await installControlledTrialClock(page)
    await installGuestFixture(page)
    await page.addInitScript(() => {
      const getContext = HTMLCanvasElement.prototype.getContext
      HTMLCanvasElement.prototype.getContext = function (this: HTMLCanvasElement, type: string, ...args: unknown[]) {
        if (type.startsWith("webgl") || type === "experimental-webgl") return null
        const context = Reflect.apply(getContext, this, [type, ...args])
        if (type === "2d" && context && this.closest('[data-testid="clock-trial-background"][data-background-id="massage-lab-light-speed"]')) {
          Object.defineProperty(context, "isContextLost", { value: () => true })
        }
        return context
      } as typeof getContext
    })
    await openClockBackground(page)
    await centerPremium(page, "massage-lab-light-speed")
    await page.getByRole("button", { name: "Unlock Starlight background" }).click()
    await pauseClock()
    await page.getByRole("dialog", { name: "Unlock Starlight", exact: true })
      .getByRole("button", { name: "Try fullscreen preview" }).click()

    const preview = page.getByRole("dialog", { name: "Preview Starlight", exact: true })
    const scene = preview.getByTestId("clock-trial-background").locator("[data-active-renderer]")
    const status = preview.getByRole("status")
    await expect(scene).toHaveAttribute("data-active-renderer", "unavailable")
    // Let both presentation frames run before the timeout can mask a false readiness signal.
    await page.clock.runFor(100)
    await expect(status).toHaveText("Loading preview…")
    await page.clock.fastForward(15_100)
    await expect(status).toHaveText("Live preview unavailable")
  })

  webglTrial("keeps Starlight's themed Canvas pixels, selection, controls, and original expiry after WebGL loss", async ({ page }) => {
    webglTrial.setTimeout(90_000)
    const { preview, status, renderer, webgl, scene, panel, selected, saved, savedBeforeTrial, backgroundControl } =
      await openStarlightTrial(page)
    const theme = preview.getByRole("button", { name: "Theme color picker" })
    await theme.click()
    await preview.getByRole("textbox", { name: "Theme color hex value" }).fill("#FF55BB")
    await preview.getByRole("button", { name: "Close color picker" }).click()
    await expect(theme).toHaveText("#ff55bb")
    await pollTrialWithClock(page, () => status.textContent()).toBe("Preview playing")
    await expect(scene).toHaveAttribute("data-active-renderer", "canvas-2d-webgl-rays")

    await page.clock.fastForward(20_000)
    await webgl.evaluate((canvas: HTMLCanvasElement) => {
      const extension = canvas.getContext("webgl")?.getExtension("WEBGL_lose_context")
      if (!extension) throw new Error("Missing Starlight WebGL context loss extension")
      extension.loseContext()
    })
    await expect(webgl).toHaveCount(0)
    await page.clock.runFor(100)
    await expect(status).toHaveText("Preview playing")
    await expect(renderer).toHaveAttribute("data-background-id", "massage-lab-light-speed")
    await expect(scene).toHaveAttribute("data-active-renderer", "canvas-2d")
    await expect(theme).toHaveText("#ff55bb")
    const hasThemedRayPixels = await scene.locator("canvas").evaluate((canvas: HTMLCanvasElement) => {
      const pixels = canvas.getContext("2d")?.getImageData(0, 0, canvas.width, canvas.height).data
      // Bright #ff55bb rays have red above blue above green. Source #b026ff has more blue than red.
      return pixels?.some((red, index) => index % 4 === 0 && red > 72
        && red - pixels[index + 2] >= 20 && pixels[index + 2] - pixels[index + 1] >= 20) ?? false
    })
    expect(hasThemedRayPixels).toBe(true)

    const untilBeforeExpiry = await page.evaluate(() =>
      Number(document.documentElement.dataset.starlightFirstPlayingAt) + 29_000 - Date.now())
    expect(untilBeforeExpiry).toBeGreaterThan(0)
    await page.clock.fastForward(untilBeforeExpiry)
    await expect(status).toHaveText("Preview playing")
    await page.clock.fastForward(1_250)
    await expect(preview).toHaveCount(0)
    await expect(selected).toHaveAttribute("data-background-id", "solid-color")
    expect(await saved()).toEqual(savedBeforeTrial)
    await page.clock.resume()
    await backgroundControl.click()
    await centerPremium(page, "massage-lab-light-speed")
    await expect(panel.getByRole("button", { name: "Unlock Starlight background" })).toBeEnabled()
  })

  for (const unrecoverable of ["unconfirmed WebGL loss", "explicit Canvas loss"]) {
    webglTrial(`keeps Starlight trial failure terminal after ${unrecoverable}`, async ({ page }) => {
      webglTrial.setTimeout(90_000)
      const { preview, status, renderer, webgl } = await openStarlightTrial(page)
      if (unrecoverable === "unconfirmed WebGL loss") {
        await webgl.evaluate(canvas => {
          // The host receives the declaration, but this loss never reaches the renderer.
          canvas.closest('[data-testid="clock-trial-background"]')?.addEventListener(
            "webglcontextlost", event => event.stopPropagation(), { capture: true, once: true },
          )
          canvas.dispatchEvent(new Event("webglcontextlost"))
        })
        await page.clock.runFor(100)
      } else {
        await renderer.locator("canvas:not([data-starlight-shadows])").dispatchEvent("contextlost")
      }
      await expect(status).toHaveText("Live preview unavailable")
      await expect(renderer).toHaveCount(0)
      await expect(preview.getByRole("button", { name: "Theme color picker" })).toHaveCount(0)
    })
  }
})

webglTrial.describe("Descent website trial recovery", () => {
  async function openDescentTrial(page: Page) {
    await page.setViewportSize({ width: 760, height: 480 })
    await page.emulateMedia({ reducedMotion: "no-preference" })
    const pauseClock = await installControlledTrialClock(page)
    await installGuestFixture(page)
    await page.addInitScript(() => {
      const observer = new MutationObserver(() => {
        const host = document.querySelector('[data-testid="clock-trial-background"][data-background-id="massage-lab-hole"]')
        if (host?.closest('[role="dialog"]')?.querySelector('[role="status"]')?.textContent === "Preview playing") {
          document.documentElement.dataset.descentFirstPlayingAt = String(Date.now())
          document.documentElement.dataset.descentFirstPlayingBackend =
            host.querySelector("[data-descent-composite-surface]") ? "webgl" : "canvas"
          observer.disconnect()
        }
      })
      observer.observe(document, { subtree: true, childList: true, characterData: true })
    })
    await openClockBackground(page)
    const panel = page.getByRole("dialog", { name: "Background", exact: true })
    const solid = await centerPremium(page, "solid-color")
    await accessCard(solid).getByRole("button", { name: /^(Select|Selected) Solid Color background$/ }).click()
    const selected = page.getByTestId("chimer-premium-background")
    await expect(selected).toHaveAttribute("data-background-id", "solid-color")
    const saved = () => page.evaluate(() => JSON.parse(localStorage.getItem("massagelab-chimer-settings") ?? "null"))
    const savedBeforeTrial = await saved()
    const backgroundControl = page.locator("[data-immersive-shell]:visible").getByRole("button", { name: "Background", exact: true })
    await backgroundControl.click()
    await centerPremium(page, "massage-lab-hole")
    await panel.getByRole("button", { name: "Unlock Descent background" }).click()
    const acquisition = page.getByRole("dialog", { name: "Unlock Descent", exact: true })
    await expect(acquisition.getByText(/Descent’s Canvas fallback showed gaps/)).toContainText("fell below the smooth-motion target in earlier sustained tests on the Moto X Pure Edition")
    await expect(acquisition.getByText(/Descent’s Canvas fallback showed gaps/)).toContainText("WebGL disabled, the original colors, 96 lines, and 96 discs")
    await expect(acquisition.getByText(/Descent’s Canvas fallback showed gaps/)).toContainText("The original installed Canvas renderer averaged 20–24 compositor presentations per second")
    await pauseClock()
    await acquisition.getByRole("button", { name: "Try fullscreen preview" }).click()

    const preview = page.getByRole("dialog", { name: "Preview Descent", exact: true })
    const status = preview.getByRole("status")
    const renderer = preview.getByTestId("clock-trial-background")
    const webgl = renderer.locator('[data-descent-composite-surface="instanced"]')
    const canvas = renderer.locator('canvas[class*="massageLabHoleCanvas"]')
    await pollTrialWithClock(page, () => status.textContent()).toBe("Preview playing")
    await expect(page.locator("html")).toHaveAttribute("data-descent-first-playing-backend", "canvas")
    await pollTrialWithClock(page, () => webgl.count()).toBe(1)
    await expect(webgl).toHaveAttribute("data-webgl-context-fallback", "canvas-2d")
    await expect(canvas).not.toHaveAttribute("data-webgl-context-fallback", /.+/)
    return { preview, status, renderer, webgl, canvas, panel, selected, saved, savedBeforeTrial, backgroundControl }
  }

  webglTrial("waits for the Descent wire layer after a trial resize", async ({ page }) => {
    webglTrial.setTimeout(90_000)
    await page.addInitScript(() => {
      Object.defineProperty(HTMLElement.prototype, "requestFullscreen", {
        configurable: true,
        value: () => Promise.reject(new Error("Use the trial's dialog fallback")),
      })
      const getContext = HTMLCanvasElement.prototype.getContext
      HTMLCanvasElement.prototype.getContext = function (this: HTMLCanvasElement, type: string, ...args: unknown[]) {
        const state = document.documentElement.dataset
        // The detached line raster uses the effect's CSS size, not its DPR.
        if (type === "2d" && !this.isConnected && this.width === 680 && this.height === 460
          && state.qaDescentResizeArmed && !state.qaDescentWireDenied) {
          state.qaDescentWireDenied = "true"
          return null
        }
        return Reflect.apply(getContext, this, [type, ...args])
      } as typeof getContext
    })
    const { preview, status, canvas } = await openDescentTrial(page)
    // Resize the effect once through its ResizeObserver. A viewport change
    // could also fire window.resize and repair the raster before the retry.
    await canvas.evaluate(element => {
      const trialStatus = element.closest('[role="dialog"]')?.querySelector('[role="status"]')
      const layer = element.parentElement
      if (!trialStatus || !layer) throw new Error("Missing Descent trial layer")
      const state = document.documentElement.dataset
      const observer = new MutationObserver(() => {
        if (trialStatus.textContent === "Recovering preview…") {
          state.qaDescentSawRecovery = "true"
          observer.disconnect()
        }
      })
      observer.observe(trialStatus, { childList: true, subtree: true, characterData: true })
      state.qaDescentResizeArmed = "true"
      layer.style.width = "680px"
      layer.style.height = "460px"
    })
    const html = page.locator("html")
    await pollTrialWithClock(page, () => html.getAttribute("data-qa-descent-wire-denied")).toBe("true")
    await pollTrialWithClock(page, () => html.getAttribute("data-qa-descent-saw-recovery")).toBe("true")
    await pollTrialWithClock(page, () => status.textContent()).toBe("Preview playing")
    expect(await canvas.evaluate((element: HTMLCanvasElement) =>
      element.width / Math.min(window.devicePixelRatio || 1, 1.5))).toBe(680)

    const untilBeforeExpiry = await page.evaluate(() =>
      Number(document.documentElement.dataset.descentFirstPlayingAt) + 29_000 - Date.now())
    expect(untilBeforeExpiry).toBeGreaterThan(0)
    await page.clock.fastForward(untilBeforeExpiry)
    await expect(preview).toBeVisible()
    await page.clock.fastForward(1_250)
    await expect(preview).toHaveCount(0)
  })

  webglTrial("starts Descent on Canvas and keeps the themed trial and its deadline after WebGL loss", async ({ page }) => {
    webglTrial.setTimeout(90_000)
    const { preview, status, renderer, webgl, canvas, panel, selected, saved, savedBeforeTrial, backgroundControl } =
      await openDescentTrial(page)
    const currentRenderer = () => renderer.evaluate(element =>
      element.querySelector("[data-active-renderer]")?.getAttribute("data-active-renderer") ?? null)
    const theme = preview.getByRole("button", { name: "Theme color picker" })
    await theme.click()
    await preview.getByRole("textbox", { name: "Theme color hex value" }).fill("#FF55BB")
    await preview.getByRole("button", { name: "Close color picker" }).click()
    await expect(theme).toHaveText("#ff55bb")
    await pollTrialWithClock(page, currentRenderer).toBe("canvas-2d-webgl-instanced")
    await canvas.dispatchEvent("contextlost")
    await page.clock.runFor(100)
    await expect(status).toHaveText("Preview playing")
    await expect(theme).toHaveText("#ff55bb")

    await page.clock.fastForward(20_000)
    await webgl.evaluate((element: HTMLCanvasElement) => {
      const extension = element.getContext("webgl")?.getExtension("WEBGL_lose_context")
      if (!extension) throw new Error("Missing Descent WebGL context loss extension")
      extension.loseContext()
    })
    await pollTrialWithClock(page, currentRenderer).toBe("canvas-2d")
    await expect(webgl).toHaveCount(0)
    await expect(status).toHaveText("Preview playing")
    await expect(theme).toHaveText("#ff55bb")
    const canvasColors = await canvas.evaluate((element: HTMLCanvasElement) => {
      const pixels = element.getContext("2d")?.getImageData(0, 0, element.width, element.height).data
      const colors = { hasVisiblePixels: false, hasThemedStrokes: false, hasThemedParticles: false }
      if (!pixels) return colors

      // Harmony resolves #ff55bb strokes and #ff557d particles. Lower alpha can amplify RGB rounding.
      for (let index = 0; index < pixels.length; index += 4) {
        const red = pixels[index]
        const green = pixels[index + 1]
        const blue = pixels[index + 2]
        const alpha = pixels[index + 3]
        if (alpha > 0) colors.hasVisiblePixels = true
        if (alpha < 64 || red < 245 || Math.abs(green - 85) > 10) continue
        if (Math.abs(blue - 187) <= 10) colors.hasThemedStrokes = true
        if (Math.abs(blue - 125) <= 10) colors.hasThemedParticles = true
        if (colors.hasThemedStrokes && colors.hasThemedParticles) break
      }
      return colors
    })
    expect(canvasColors).toEqual({ hasVisiblePixels: true, hasThemedStrokes: true, hasThemedParticles: true })

    const surface = renderer.locator("[data-descent-fallback-surface]")
    await pollTrialWithClock(page, () => surface.count()).toBe(1)
    await expect(canvas).toHaveCSS("visibility", "hidden")
    await surface.dispatchEvent("contextlost")
    await page.clock.runFor(100)
    await expect(surface).toHaveCount(0)
    await expect(canvas).toBeVisible()
    await expect(status).toHaveText("Preview playing")

    const remaining = await page.evaluate(() =>
      Number(document.documentElement.dataset.descentFirstPlayingAt) + 29_000 - Date.now())
    expect(remaining).toBeGreaterThan(0)
    await page.clock.fastForward(remaining)
    await expect(status).toHaveText("Preview playing")
    await page.clock.fastForward(1_250)
    await expect(preview).toHaveCount(0)
    await expect(selected).toHaveAttribute("data-background-id", "solid-color")
    expect(await saved()).toEqual(savedBeforeTrial)
    await page.clock.resume()
    await backgroundControl.click()
    await centerPremium(page, "massage-lab-hole")
    await expect(panel.getByRole("button", { name: "Unlock Descent background" })).toBeEnabled()
  })

  webglTrial("withdraws Descent readiness when reduced motion exposes a lost authored Canvas", async ({ page }) => {
    webglTrial.setTimeout(90_000)
    const { preview, status, webgl, canvas } = await openDescentTrial(page)
    await canvas.evaluate((element: HTMLCanvasElement) => {
      const context = element.getContext("2d")
      if (!context) throw new Error("Missing authored Descent Canvas")
      Object.defineProperty(context, "isContextLost", { value: () => true })
      element.dispatchEvent(new Event("contextlost"))
    })
    await page.clock.runFor(100)
    await expect(status).toHaveText("Preview playing")
    await expect(webgl).toHaveCount(1)

    await page.emulateMedia({ reducedMotion: "reduce" })
    await pollTrialWithClock(page, () => status.textContent()).toBe("Recovering preview…")
    await expect(webgl).toHaveCount(0)
    const remaining = await page.evaluate(() =>
      Number(document.documentElement.dataset.descentFirstPlayingAt) + 29_000 - Date.now())
    expect(remaining).toBeGreaterThan(0)
    await page.clock.fastForward(remaining)
    await expect(preview).toBeVisible()
    await page.clock.fastForward(1_250)
    await expect(preview).toHaveCount(0)
  })

  for (const loss of ["unconfirmed WebGL loss", "authored Canvas and WebGL loss"]) {
    webglTrial(`keeps Descent trial failure terminal after ${loss}`, async ({ page }) => {
      webglTrial.setTimeout(90_000)
      const { status, renderer, webgl, canvas } = await openDescentTrial(page)
      if (loss === "unconfirmed WebGL loss") {
        await webgl.evaluate(element => {
          element.closest('[data-testid="clock-trial-background"]')?.addEventListener(
            "webglcontextlost", event => event.stopPropagation(), { capture: true, once: true },
          )
          element.dispatchEvent(new Event("webglcontextlost"))
        })
        await page.clock.runFor(100)
      } else {
        await canvas.evaluate((element: HTMLCanvasElement) => {
          const context = element.getContext("2d")
          if (!context) throw new Error("Missing authored Descent Canvas")
          Object.defineProperty(context, "isContextLost", { value: () => true })
          element.dispatchEvent(new Event("contextlost"))
        })
        await page.clock.runFor(100)
        await expect(status).toHaveText("Preview playing")
        await expect(webgl).toHaveCount(1)
        await webgl.evaluate((element: HTMLCanvasElement) => {
          const extension = element.getContext("webgl")?.getExtension("WEBGL_lose_context")
          if (!extension) throw new Error("Missing Descent WebGL context loss extension")
          extension.loseContext()
        })
        await pollTrialWithClock(page, () => status.textContent()).toBe("Live preview unavailable")
      }
      await expect(status).toHaveText("Live preview unavailable")
      await expect(renderer).toHaveCount(0)
    })
  }
})

test("Ripple Grid Clock trial falls back after losing WebGL and keeps its original expiry", async ({ page }) => {
  test.setTimeout(90_000)
  const backgroundId = "massage-lab-ripple-grid"
  await page.emulateMedia({ reducedMotion: "no-preference" })
  const pauseClock = await installControlledTrialClock(page)
  await installGuestFixture(page)
  await page.addInitScript(() => {
    // The recovery poll advances virtual time, so retain the first playing timestamp.
    const observer = new MutationObserver(() => {
      const host = document.querySelector('[data-testid="clock-trial-background"][data-background-id="massage-lab-ripple-grid"]')
      if (host?.closest('[role="dialog"]')?.querySelector('[role="status"]')?.textContent === "Preview playing") {
        document.documentElement.dataset.rippleGridFirstPlayingAt = String(Date.now())
        observer.disconnect()
      }
    })
    observer.observe(document, { subtree: true, childList: true, characterData: true })
  })
  await openClockBackground(page)

  const panel = page.getByRole("dialog", { name: "Background", exact: true })
  const solid = await centerPremium(page, "solid-color")
  await accessCard(solid).getByRole("button", { name: /^(Select|Selected) Solid Color background$/ }).click()
  const clockBackground = page.getByTestId("chimer-premium-background")
  await expect(clockBackground).toHaveAttribute("data-background-id", "solid-color")
  const backgroundControl = page.locator("[data-immersive-shell]:visible").getByRole("button", { name: "Background", exact: true })
  await backgroundControl.click()
  await centerPremium(page, backgroundId)
  await panel.getByRole("button", { name: "Unlock Ripple Grid background" }).click()
  const acquisition = page.getByRole("dialog", { name: "Unlock Ripple Grid" })
  await pauseClock()
  await acquisition.getByRole("button", { name: "Try fullscreen preview" }).click()

  const preview = page.getByRole("dialog", { name: "Preview Ripple Grid" })
  const status = preview.getByRole("status")
  await pollTrialWithClock(page, () => status.textContent()).toBe("Preview playing")
  const renderer = preview.getByTestId("clock-trial-background")
  await page.clock.fastForward(20_000)
  await renderer.locator("canvas").evaluate((element: HTMLCanvasElement) => {
    const extension = element.getContext("webgl")?.getExtension("WEBGL_lose_context")
    if (!extension) throw new Error("Test Chromium does not expose the context loss extension")
    extension.loseContext()
  })
  await pollTrialWithClock(page, () => status.textContent()).toBe("Live preview unavailable")
  await expect(renderer).toHaveCount(0)
  await expect(preview.getByRole("timer", { name: "Current time" })).toBeVisible()

  const untilBeforeExpiry = await page.evaluate(() =>
    Number(document.documentElement.dataset.rippleGridFirstPlayingAt) + 29_000 - Date.now())
  expect(untilBeforeExpiry).toBeGreaterThan(0)
  await page.clock.fastForward(untilBeforeExpiry)
  await expect(preview).toBeVisible()
  await page.clock.fastForward(1_250)
  await expect(preview).toHaveCount(0)
  await expect(clockBackground).toHaveAttribute("data-background-id", "solid-color")
  await page.clock.resume()
  await backgroundControl.click()
  await centerPremium(page, backgroundId)
  await expect(panel.getByRole("button", { name: "Unlock Ripple Grid background" })).toBeEnabled()
})

test("reduced-motion Ripple Grid trial stays unavailable without starting its deadline", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "no-preference" })
  await page.clock.install()
  await installGuestFixture(page)
  await page.addInitScript(() => {
    localStorage.setItem("massage-lab-settings", JSON.stringify({ ambientMotionMode: "reduced" }))
  })
  await openClockBackground(page)

  const panel = page.getByRole("dialog", { name: "Background", exact: true })
  await centerPremium(page, "massage-lab-ripple-grid")
  await panel.getByRole("button", { name: "Unlock Ripple Grid background" }).click()
  const acquisition = page.getByRole("dialog", { name: "Unlock Ripple Grid" })
  await acquisition.getByRole("button", { name: "Try fullscreen preview" }).click()

  const preview = page.getByRole("dialog", { name: "Preview Ripple Grid" })
  await expect(preview.getByRole("status")).toHaveText("Live preview unavailable")
  await expect(preview.locator("canvas")).toHaveCount(0)
  await page.clock.fastForward(31_000)
  await expect(preview.getByRole("status")).toHaveText("Live preview unavailable")
  await preview.getByRole("button", { name: "End preview" }).click()
  await expect(preview).toHaveCount(0)
})

for (const { id, label } of [
  { id: "massage-lab-aerial-rays", label: "Skybreak" },
  { id: AURORA_ID, label: AURORA_NAME },
  { id: "massage-lab-background-lines", label: "Signal Comets" },
  { id: "massage-lab-collision-beams", label: "Firework Dust" },
  { id: "massage-lab-gradient", label: "Colorfield Drift" },
  { id: "massage-lab-gradient-animation", label: "Color Drift" },
  { id: "massage-lab-glowing-stars", label: "Star Lattice" },
  { id: "massage-lab-lamp-effect", label: "Lamp Glow" },
  { id: "massage-lab-spotlight", label: "Spotlight" },
  { id: "massage-lab-stars", label: "Drifting Starfield" },
  { id: "massage-lab-faulty-terminal", label: "Scanline" },
  { id: "massage-lab-pixel-liquid", label: "Simulation" },
  { id: "massage-lab-meteors", label: "Falling Sky" },
]) {
  test(`${label} Clock trial reports a still with system reduced motion during a running timer`, async ({ page }) => {
    await page.emulateMedia({ reducedMotion: "reduce" })
    const pauseClock = await installControlledTrialClock(page)
    await installGuestFixture(page)
    await page.addInitScript(() => {
      localStorage.setItem("massage-lab-settings", JSON.stringify({ ambientMotionMode: "system" }))
    })
    await openClockBackground(page)
    const panel = page.getByRole("dialog", { name: "Background", exact: true })
    await centerPremium(page, id)
    await panel.getByRole("button", { name: `Unlock ${label} background` }).click()
    const acquisition = page.getByRole("dialog", { name: `Unlock ${label}`, exact: true })
    await pauseClock()

    // Carry the running-timer body state into Clock, as the timer route does.
    await page.evaluate(() => document.body.classList.add("chimer-running"))
    await acquisition.getByRole("button", { name: "Try fullscreen preview" }).click()

    const preview = page.getByRole("dialog", { name: `Preview ${label}`, exact: true })
    await pollTrialWithClock(page, () => preview.getByRole("status").textContent()).toBe("Still preview")
    const renderer = preview.getByTestId("clock-trial-background")
    const fields: Partial<Record<string, Locator>> = {
      "massage-lab-aerial-rays": renderer.locator('[style*="--ml-light-rays-left"]').first(),
      [AURORA_ID]: renderer.locator('[class*="massageLabAuroraField"]'),
      "massage-lab-background-lines": renderer.locator("svg path").first(),
      "massage-lab-collision-beams": renderer.locator('span[class*="collisionBeam"]').first(),
      "massage-lab-gradient": renderer.locator('[class*="massageLabGradient"]').first(),
      "massage-lab-gradient-animation": renderer.locator('[class*="gradientAnimationBlob"]').first(),
      "massage-lab-glowing-stars": renderer.locator('[class*="glowingStarsStarActive"]').first(),
      "massage-lab-lamp-effect": renderer.locator('[class*="lampLine"]').first(),
      "massage-lab-meteors": renderer.locator('[style*="--ml-meteor-left"]').first(),
      "massage-lab-spotlight": renderer.locator('[class*="spotlightNewGroup"]').first(),
      "massage-lab-stars": renderer.locator('[class*="starsLayerSmall"]').first(),
    }
    const field = fields[id]
    if (field) {
      if (id === "massage-lab-collision-beams") {
        const impact = renderer.locator('[class*="collisionSurface"]')
        await expect(impact).toBeVisible()
        await expect(impact).toHaveCSS("opacity", "1")
        await expect(field).toHaveCSS("opacity", "0")
      } else {
        await expect(field).toBeVisible()
      }
      await expect(field).toHaveCSS("animation-name", "none")
      if (id === "massage-lab-background-lines") await expect(field).toHaveCSS("opacity", "0.78")
      if (id === "massage-lab-meteors") await expect(field).toHaveCSS("opacity", "1")
      await page.emulateMedia({ reducedMotion: "no-preference" })
      await pollTrialWithClock(page, () => preview.getByRole("status").textContent()).toBe("Preview playing")
      await expect(field).not.toHaveCSS("animation-name", "none")
    } else {
      await expect(renderer.locator("canvas")).toBeVisible()
    }
    await expect(page.locator("body")).toHaveClass(/\bchimer-running\b/)
  })
}

test("Scanline Clock trial keeps acquisition available without WebGL", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" })
  await installGuestFixture(page)
  await page.addInitScript(() => {
    localStorage.setItem("massagelab-background-preview-autoplay-v1", "false")
    // Exercise the supported preview dialog independently of native fullscreen.
    Object.defineProperty(HTMLElement.prototype, "requestFullscreen", {
      configurable: true,
      value: () => Promise.reject(new Error("Fullscreen denied by the fixture")),
    })
    const getContext = HTMLCanvasElement.prototype.getContext
    Object.defineProperty(HTMLCanvasElement.prototype, "getContext", {
      value(this: HTMLCanvasElement, kind: string, ...args: unknown[]) {
        if (kind === "webgl2" || kind === "webgl" || kind === "experimental-webgl") return null
        return Reflect.apply(getContext, this, [kind, ...args])
      },
    })
  })

  await openClockBackground(page, "/clock?panel=background")
  const panel = page.getByRole("dialog", { name: "Background", exact: true })
  await centerPremium(page, "massage-lab-faulty-terminal")
  await panel.getByRole("button", { name: "Unlock Scanline background" }).click()
  const acquisition = page.getByRole("dialog", { name: "Unlock Scanline" })
  await expect(acquisition).toBeVisible()
  await expect(acquisition.getByRole("button", { name: "Use free credit" })).toBeVisible()
  await expect(acquisition.getByRole("link", { name: "Unlock all" })).toBeVisible()
  // Keep picker navigation immediate and use ordinary motion for the trial.
  await page.emulateMedia({ reducedMotion: "no-preference" })
  const pauseClock = await installControlledTrialClock(page)
  await pauseClock()
  await acquisition.getByRole("button", { name: "Try fullscreen preview" }).click()
  const preview = page.getByRole("dialog", { name: "Preview Scanline" })
  await page.clock.runFor(100)
  await expect(preview.getByRole("status")).toHaveText("Loading preview…")
  await page.clock.fastForward(16_000)
  await expect(preview.getByRole("status")).toHaveText("Live preview unavailable")
  await page.clock.fastForward(31_000)
  await expect(preview.getByRole("status")).toHaveText("Live preview unavailable")
  await preview.getByRole("button", { name: "End preview" }).click()
  await expect(preview).toHaveCount(0)
  // End preview returns to Clock. Reopen acquisition in the same session to
  // verify the failed renderer did not disable either purchase entry point.
  await expect(panel).toHaveCount(0)
  await page.clock.resume()
  await page.emulateMedia({ reducedMotion: "reduce" })
  const revealControls = page.getByRole("button", { name: "Reveal clock controls", exact: true })
  if (await revealControls.isVisible()) await revealControls.click()
  await page.locator("[data-immersive-shell]:visible").getByRole("button", { name: "Background", exact: true }).click()
  await centerPremium(page, "massage-lab-faulty-terminal")
  await panel.getByRole("button", { name: "Unlock Scanline background" }).click()
  await expect(acquisition).toBeVisible()
  await expect(acquisition.getByRole("button", { name: "Use free credit" })).toBeVisible()
  await expect(acquisition.getByRole("link", { name: "Unlock all" })).toBeVisible()
})

async function installControlledTrialClock(page: Page) {
  const start = Date.now()
  await page.clock.install({ time: start })
  // Pause before launch, so wall time on the runner cannot move the trial deadline.
  return () => page.clock.pauseAt(start + 5 * 60_000)
}

function pollTrialWithClock<T>(page: Page, read: () => Promise<T>) {
  return expect.poll(async () => {
    await page.clock.runFor(50)
    return read()
  }, { intervals: [100], timeout: 20_000 })
}

type TrialBitmapProof = { width: number; stockBluePixels?: number; litPixels?: number; peakChannel?: number }

/** Observe the real trial bitmap and optionally hold it until release or worker disposal. */
async function installTrialBitmapProbe(
  page: Page,
  hold = false,
  fallbackDialog = false,
  { measureArcStockColor = false, measureScanlineColor = false } = {},
) {
  await page.addInitScript(({hold, fallbackDialog, measureArcStockColor, measureScanlineColor}) => {
    if (fallbackDialog) {
      Object.defineProperty(HTMLElement.prototype, "requestFullscreen", {
        configurable: true,
        value: () => Promise.reject(new Error("Use the trial dialog fallback")),
      })
    }
    const state = {
      hold, held: 0, nextId: 0, lastStartedCapture: 0, holdAfterCapture: 0, discarded: [] as number[],
      posted: [] as {id: number; captureId: number; width: number; minimumChannel: number}[],
      replies: [] as (TrialBitmapProof & {id: number; visible: boolean})[],
      firstPlayingAt: null as number | null,
      release: () => {},
    }
    window.addEventListener("DOMContentLoaded", () => {
      const observer = new MutationObserver(() => {
        const host = document.querySelector('[data-testid="clock-trial-background"]')
        if (host?.closest('[role="dialog"]')?.querySelector('[role="status"]')?.textContent === "Preview playing") {
          state.firstPlayingAt = Date.now()
          observer.disconnect()
        }
      })
      observer.observe(document, {subtree: true, childList: true, characterData: true})
    })
    Object.assign(window, {trialBitmapProbe: state})
    const capture = window.createImageBitmap
    const post = Worker.prototype.postMessage
    const terminate = Worker.prototype.terminate
    const captures = new WeakMap<ImageBitmap, TrialBitmapProof & { captureId: number }>()
    const pending = new Map<Worker, {id: number; bitmap: ImageBitmap; send: () => void}>()
    window.createImageBitmap = function (this: Window, source: ImageBitmapSource, ...args: unknown[]) {
      const result = Reflect.apply(capture, this, [source, ...args]) as Promise<ImageBitmap>
      if (!(source instanceof HTMLCanvasElement) || !source.closest('[data-testid="clock-trial-background"]')) return result
      const width = source.width
      const captureId = ++state.lastStartedCapture
      const measureArc = measureArcStockColor && source.closest('[data-background-id="massage-lab-floating-lines"]')
      const measureScanline = measureScanlineColor && source.closest('[data-background-id="massage-lab-faulty-terminal"]')
      return result.then(bitmap => {
        const proof: TrialBitmapProof & { captureId: number } = {width, captureId}
        if (measureArc || measureScanline) {
          // Read the existing small bitmap before transferring ownership. The
          // real worker still receives the original bitmap and decides readiness.
          const reader = new OffscreenCanvas(bitmap.width, bitmap.height).getContext("2d", { willReadFrequently: true })
          if (reader) {
            reader.drawImage(bitmap, 0, 0)
            const pixels = reader.getImageData(0, 0, bitmap.width, bitmap.height).data
            if (measureArc) {
              proof.stockBluePixels = 0
              for (let index = 0; index < pixels.length; index += 4) {
                if (pixels[index + 3] > 0 && pixels[index + 2] > Math.max(pixels[index], pixels[index + 1]) + 15) {
                  proof.stockBluePixels++
                }
              }
            } else {
              proof.litPixels = 0
              proof.peakChannel = 0
              for (let index = 0; index < pixels.length; index += 4) {
                if (pixels[index + 3] === 0) continue
                const peak = Math.max(pixels[index], pixels[index + 1], pixels[index + 2])
                if (peak > 0) proof.litPixels++
                proof.peakChannel = Math.max(proof.peakChannel, peak)
              }
            }
          }
        }
        captures.set(bitmap, proof)
        return bitmap
      })
    } as typeof capture
    Worker.prototype.postMessage = function (message, transfer) {
      const bitmap = message?.bitmap
      const proof = bitmap instanceof ImageBitmap ? captures.get(bitmap) : undefined
      if (!proof) return Reflect.apply(post, this, [message, transfer])
      const id = ++state.nextId
      state.posted.push({id, captureId: proof.captureId, width: proof.width, minimumChannel: message.minimumChannel})
      const send = () => {
        pending.delete(this)
        this.addEventListener("message", event => {
          state.replies.push({id, ...proof, visible: event.data === true})
        }, {once: true})
        Reflect.apply(post, this, [message, transfer])
      }
      if (state.hold && proof.captureId > state.holdAfterCapture) {
        state.held = id
        pending.set(this, {id, bitmap, send})
      } else {
        send()
      }
    }
    Worker.prototype.terminate = function () {
      const sample = pending.get(this)
      if (sample) {
        pending.delete(this)
        state.discarded.push(sample.id)
        sample.bitmap.close()
      }
      terminate.call(this)
    }
    state.release = (holdNext = false) => {
      state.hold = holdNext
      for (const sample of pending.values()) sample.send()
    }
  }, {hold, fallbackDialog, measureArcStockColor, measureScanlineColor})
}

function trialBitmapProof(page: Page) {
  return page.evaluate(() => {
    const {hold, held, nextId, discarded, posted, replies, firstPlayingAt} = Reflect.get(window, "trialBitmapProbe")
    return {hold, held, nextId, discarded, posted, replies, firstPlayingAt} as {
      hold: boolean; held: number; nextId: number; discarded: number[]; firstPlayingAt: number | null
      posted: {id: number; captureId: number; width: number; minimumChannel: number}[]
      replies: (TrialBitmapProof & {id: number; visible: boolean})[]
    }
  })
}

function setTrialBitmapHold(page: Page, hold: boolean) {
  return page.evaluate(hold => {
    const probe = Reflect.get(window, "trialBitmapProbe")
    if (hold) probe.hold = true
    else probe.release()
  }, hold)
}

async function openControlledClockTrial(
  page: Page,
  id: string,
  label: string,
  beforeLaunch?: () => Promise<void>,
  selectBackground: (page: Page, id: string) => Promise<unknown> = centerPremium,
) {
  await page.emulateMedia({ reducedMotion: "no-preference" })
  const pauseClock = await installControlledTrialClock(page)
  await installGuestFixture(page)
  await openClockBackground(page)
  const panel = page.getByRole("dialog", { name: "Background", exact: true })
  await selectBackground(page, id)
  await panel.getByRole("button", { name: "Unlock " + label + " background" }).click()
  const acquisition = page.getByRole("dialog", { name: "Unlock " + label, exact: true })
  await pauseClock()
  await beforeLaunch?.()
  await acquisition.getByRole("button", { name: "Try fullscreen preview" }).click()
  return page.getByRole("dialog", { name: "Preview " + label, exact: true })
}

test("Gradient Blinds Clock still trial verifies a replacement bitmap after resize", async ({ page }) => {
  test.setTimeout(90_000)
  await page.setViewportSize({ width: 900, height: 640 })
  await installTrialBitmapProbe(page, true, true)
  await page.addInitScript(() => {
    localStorage.setItem("massage-lab-settings", JSON.stringify({ ambientMotionMode: "system" }))
    const prototype = WebGLRenderingContext.prototype
    const getUniform = prototype.getUniformLocation
    const uniform2f = prototype.uniform2f
    const spotlightLocations = new WeakSet<WebGLUniformLocation>()
    const paints: { width: number; height: number; position: [number, number] }[] = []
    prototype.getUniformLocation = function (program, name) {
      const location = getUniform.call(this, program, name)
      if (location && name === "iMouse") spotlightLocations.add(location)
      return location
    }
    prototype.uniform2f = function (location, x, y) {
      if (location && spotlightLocations.has(location) && this.canvas instanceof HTMLCanvasElement
        && this.canvas.closest('[data-testid="clock-trial-background"]')) {
        paints.push({ width: this.canvas.width, height: this.canvas.height, position: [x, y] })
      }
      uniform2f.call(this, location, x, y)
    }
    Reflect.set(window, "gradientBlindsStillPaints", paints)
  })
  const preview = await openControlledClockTrial(page, "massage-lab-gradient-blinds", "Slats",
    () => page.emulateMedia({ reducedMotion: "reduce" }))
  const status = preview.getByRole("status")
  const canvas = preview.getByTestId("clock-trial-background").locator("canvas")
  const proof = () => trialBitmapProof(page)
  await pollTrialWithClock(page, async () => (await proof()).held).toBeGreaterThan(0)
  const first = (await proof()).held
  const firstWidth = await canvas.evaluate((element: HTMLCanvasElement) => element.width)
  const originalCanvas = await canvas.elementHandle()

  const resizedViewport = { width: 1060, height: 720 }
  await page.setViewportSize(resizedViewport)
  const readPaints = () => page.evaluate(() =>
    Reflect.get(window, "gradientBlindsStillPaints") as {
      width: number; height: number; position: [number, number]
    }[])
  // The fallback dialog can paint intermediate sizes. Keep the original
  // bitmap held until the final viewport has actually been drawn.
  await pollTrialWithClock(page, async () => (await readPaints()).at(-1)).toMatchObject(resizedViewport)
  await page.clock.runFor(250)
  const pausedPaints = await readPaints()
  const pausedFrame = pausedPaints.at(-1)
  expect(pausedFrame).toMatchObject(resizedViewport)
  expect((await proof()).held).toBe(first)
  await expect(status).toHaveText("Loading preview…")
  await setTrialBitmapHold(page, false)
  await pollTrialWithClock(page, () => status.textContent()).toBe("Still preview")
  const retryPaints = (await readPaints()).slice(pausedPaints.length)
  expect(retryPaints.length).toBeGreaterThan(0)
  for (const retry of retryPaints) expect(retry).toEqual(pausedFrame)

  const samples = await proof()
  const replacement = samples.replies.find(sample => sample.id > first && sample.visible)
  expect(replacement?.width).not.toBe(firstWidth)
  expect(replacement?.width).toBe(resizedViewport.width)
  expect(await canvas.evaluate((element: HTMLCanvasElement) =>
    ({ width: element.width, height: element.height }))).toEqual(resizedViewport)
  expect(await canvas.evaluate((element, original) => element === original, originalCanvas)).toBe(true)
  await preview.getByRole("button", { name: "End preview" }).click()
  await expect(preview).toHaveCount(0)
})

function openScanlineTrial(page: Page) {
  return openControlledClockTrial(page, "massage-lab-faulty-terminal", "Scanline")
}

test("Constellations Clock trial uses the measured Moto X fullscreen renderer", async ({ page }) => {
  test.setTimeout(90_000)
  await page.setViewportSize({ width: 900, height: 640 })
  await page.addInitScript(() => {
    Object.defineProperty(window, "devicePixelRatio", { configurable: true, value: 3.5 })
    Object.defineProperty(navigator, "userAgent", {
      configurable: true,
      value: "Mozilla/5.0 (Linux; Android 7.0; XT1575) AppleWebKit/537.36 Chrome/119.0.6045.193 Mobile Safari/537.36",
    })
    Object.defineProperty(navigator, "userAgentData", {
      configurable: true,
      value: {
        mobile: true,
        platform: "Android",
        getHighEntropyValues: async () => ({
          model: "XT1575", fullVersionList: [{ brand: "Google Chrome", version: "119.0.6045.193" }],
        }),
      },
    })
    const prototype = WebGL2RenderingContext.prototype
    const draw = prototype.drawArraysInstanced
    let count = 0
    prototype.drawArraysInstanced = function (...args) {
      if (this.canvas instanceof HTMLCanvasElement && this.canvas.closest('[data-testid="clock-trial-background"]')) {
        count++
      }
      return draw.apply(this, args)
    }
    Reflect.set(window, "readConstellationsTrialDraws", () => count)
  })
  const readSavedSettings = () => page.evaluate(() => localStorage.getItem("massage-lab-settings"))
  let originalSettings: string | null = null
  const preview = await openControlledClockTrial(page, "massage-lab-galaxy", "Constellations", async () => {
    originalSettings = await readSavedSettings()
    await page.setViewportSize({ width: 732, height: 412 })
  })
  const canvas = preview.getByTestId("clock-trial-background").locator("canvas")
  await pollTrialWithClock(page, () => preview.getByRole("status").textContent()).toBe("Preview playing")
  await expect.poll(() => canvas.evaluate(element => document.fullscreenElement?.contains(element))).toBe(true)
  await pollTrialWithClock(page, () => page.evaluate(() => Reflect.get(window, "readConstellationsTrialDraws")()))
    .toBeGreaterThan(0)
  await expect.poll(() => canvas.evaluate((element: HTMLCanvasElement) => [element.width, element.height]))
    .toEqual([1464, 824])
  await preview.getByRole("button", { name: "End preview" }).click()
  await expect(preview).toHaveCount(0)
  await expect.poll(() => page.evaluate(() => document.fullscreenElement)).toBe(null)
  await expect(page.getByRole("region", { name: "Chimer clock" })).toBeVisible()
  expect(await readSavedSettings()).toBe(originalSettings)
})

function setTrialDocumentHidden(page: Page, hidden: boolean) {
  return page.evaluate(hidden => {
    if (hidden) {
      Object.defineProperty(document, "hidden", { configurable: true, value: true })
      Object.defineProperty(document, "visibilityState", { configurable: true, value: "hidden" })
    } else {
      Reflect.deleteProperty(document, "hidden")
      Reflect.deleteProperty(document, "visibilityState")
    }
    document.dispatchEvent(new Event("visibilitychange"))
  }, hidden)
}

test("Scanline Clock trial replaces a sample interrupted by hiding the document", async ({ page }) => {
  test.setTimeout(90_000)
  await page.setViewportSize({ width: 350, height: 420 })
  await installTrialBitmapProbe(page, true)
  const preview = await openScanlineTrial(page)
  const status = preview.getByRole("status")
  const proof = () => trialBitmapProof(page)
  await pollTrialWithClock(page, async () => (await proof()).held).toBeGreaterThan(0)
  const first = (await proof()).held
  const canvas = preview.getByTestId("clock-trial-background").locator("canvas")
  const originalCanvas = await canvas.elementHandle()
  await setTrialDocumentHidden(page, true)
  // Keep the sample held so only retiring the worker can discard it.
  await expect.poll(async () => (await proof()).discarded).toContain(first)
  await expect(status).toHaveText("Loading preview…")
  await setTrialBitmapHold(page, false)
  await setTrialDocumentHidden(page, false)
  await pollTrialWithClock(page, () => status.textContent()).toBe("Preview playing")
  expect((await proof()).replies.some(sample => sample.id > first && sample.visible)).toBe(true)
  expect(await canvas.evaluate((element, original) =>
    element === original && Boolean((element as HTMLCanvasElement).getContext("webgl")), originalCanvas)).toBe(true)
  await preview.getByRole("button", { name: "End preview" }).click()
  await expect(preview).toHaveCount(0)
})

test("Scanline Clock trial verifies its original WebGL canvas after hidden startup", async ({ page }) => {
  test.setTimeout(90_000)
  await page.setViewportSize({ width: 350, height: 420 })
  await installTrialBitmapProbe(page)
  const preview = await openControlledClockTrial(page, "massage-lab-faulty-terminal", "Scanline",
    () => setTrialDocumentHidden(page, true))
  const status = preview.getByRole("status")
  const canvas = preview.getByTestId("clock-trial-background").locator("canvas")
  await expect(canvas).toBeVisible()
  const originalCanvas = await canvas.elementHandle()
  expect(await canvas.evaluate((element: HTMLCanvasElement) => Boolean(element.getContext("webgl")))).toBe(true)

  // Outlast the first-frame observer's deadline while hidden without reaching
  // the trial's startup timeout. Showing the page must admit a fresh sample.
  await page.clock.fastForward(11_250)
  await expect(status).toHaveText("Loading preview…")
  expect((await trialBitmapProof(page)).posted).toEqual([])
  await setTrialDocumentHidden(page, false)
  await pollTrialWithClock(page, () => status.textContent()).toBe("Preview playing")
  expect((await trialBitmapProof(page)).replies.some(sample => sample.visible)).toBe(true)
  expect(await canvas.evaluate((element, original) =>
    element === original && Boolean((element as HTMLCanvasElement).getContext("webgl")), originalCanvas)).toBe(true)
})

test("Scanline Clock trial accepts visible glyphs in a dark theme color", async ({ page }) => {
  test.setTimeout(90_000)
  // Use the normal compact backing scale for this software-WebGL probe.
  await page.setViewportSize({ width: 350, height: 420 })
  await installTrialBitmapProbe(page, false, false, { measureScanlineColor: true })
  const preview = await openScanlineTrial(page)
  const status = preview.getByRole("status")
  await expect(preview.getByTestId("clock-trial-background").locator("canvas")).toBeVisible()
  await page.clock.fastForward(2_000)
  await pollTrialWithClock(page, () => status.textContent()).toBe("Preview playing")
  const original = await trialBitmapProof(page)
  const stock = original.replies.find(sample => sample.visible)
  expect(stock?.litPixels).toBeGreaterThanOrEqual(3)
  expect(stock?.peakChannel).toBeGreaterThan(7)
  await setTrialBitmapHold(page, true)
  const themeColor = preview.getByRole("button", { name: "Theme color picker" })
  await themeColor.click()
  const picker = preview.getByRole("dialog", { name: "Theme color picker" })
  await picker.getByRole("textbox", { name: "Theme color hex value" }).fill("#050505")
  await expect(themeColor).toHaveText("#050505")
  await expect(status).toHaveText("Recovering preview…")
  await page.clock.fastForward(2_000)
  await pollTrialWithClock(page, async () => (await trialBitmapProof(page)).held).toBeGreaterThan(original.nextId)
  expect((await trialBitmapProof(page)).replies).toEqual(original.replies)
  await page.clock.runFor(50)
  await expect(status).toHaveText("Recovering preview…")
  await setTrialBitmapHold(page, false)
  await pollTrialWithClock(page, () => status.textContent()).toBe("Preview playing")
  const after = await trialBitmapProof(page)
  const dark = after.replies.find(sample => sample.id > original.nextId && sample.visible)
  expect(dark?.litPixels).toBeGreaterThanOrEqual(3)
  // The #050505 tint caps even the brightest default glyph at seven levels.
  expect(dark?.peakChannel).toBeLessThanOrEqual(7)
  expect(after.posted.find(sample => sample.id === dark?.id)?.minimumChannel).toBeLessThan(8)
})

for (const effect of [
  { id: "massage-lab-faulty-terminal", label: "Scanline" },
  { id: "massage-lab-dither", label: "Dithered Smoke" },
  { id: "massage-lab-electric-mist", label: "Electric Glow" },
]) {
  test(`${effect.label} Clock trial can reset a black edit until its original expiry`, async ({ page }) => {
    test.setTimeout(90_000)
    await page.setViewportSize({ width: 900, height: 640 })
    await page.emulateMedia({ reducedMotion: "no-preference" })
    const pauseClock = await installControlledTrialClock(page)
    await installGuestFixture(page)
    await openClockBackground(page, "/clock?panel=background")
    const panel = page.getByRole("dialog", { name: "Background", exact: true })
    await centerPremium(page, effect.id)
    await panel.getByRole("button", { name: `Unlock ${effect.label} background`, exact: true }).click()
    const acquisition = page.getByRole("dialog", { name: `Unlock ${effect.label}`, exact: true })
    await page.setViewportSize({ width: 350, height: 700 })
    await pauseClock()
    await acquisition.getByRole("button", { name: "Try fullscreen preview" }).click()
    const preview = page.getByRole("dialog", { name: `Preview ${effect.label}`, exact: true })
    const status = preview.getByRole("status")
    const playbackStatus = effect.id === "massage-lab-dither" ? "Still preview" : "Preview playing"
    const host = preview.getByTestId("clock-trial-background")
    await pollTrialWithClock(page, () => status.textContent()).toBe(playbackStatus)
    const firstPresentedAt = await page.evaluate(() => Date.now())
    const themeColor = preview.getByRole("button", { name: "Theme color picker" })
    await themeColor.click()
    await preview.getByRole("textbox", { name: "Theme color hex value" }).fill("#000000")
    await expect(themeColor).toHaveText("#000000")
    await preview.getByRole("button", { name: "Close color picker" }).click()
    await expect(status).toHaveText("Recovering preview…")
    await expect(host).toHaveAttribute("data-background-effect-ready", "false")

    await page.clock.fastForward(15_100)
    await expect(status).toHaveText("Recovering preview…")
    await expect(host).toHaveAttribute("data-background-effect-ready", "false")
    await preview.getByRole("button", { name: "Reset to defaults" }).click()
    await expect(themeColor).not.toHaveText("#000000")
    await pollTrialWithClock(page, () => status.textContent()).toBe(playbackStatus)

    // Reset restores the renderer while its original expiry remains in force.
    const untilBeforeExpiry = firstPresentedAt + 29_000 - await page.evaluate(() => Date.now())
    expect(untilBeforeExpiry).toBeGreaterThan(0)
    await page.clock.fastForward(untilBeforeExpiry)
    await expect(status).toHaveText(playbackStatus)
    await page.clock.fastForward(1_250)
    await expect(preview).toHaveCount(0)
  })
}

test("Scanline Clock trial treats context loss during a color edit as terminal", async ({ page }) => {
  test.setTimeout(90_000)
  await page.setViewportSize({ width: 560, height: 480 })
  const preview = await openScanlineTrial(page)
  const status = preview.getByRole("status")
  await expect(preview.getByTestId("clock-trial-background").locator("canvas")).toBeVisible()
  await page.clock.fastForward(2_000)
  await pollTrialWithClock(page, () => status.textContent()).toBe("Preview playing")
  await preview.getByRole("button", { name: "Theme color picker" }).click()
  await preview.getByRole("textbox", { name: "Theme color hex value" }).fill("#000000")
  await expect(status).toHaveText("Recovering preview…")
  await preview.getByTestId("clock-trial-background").locator("canvas").evaluate(canvas => {
    if (!(canvas instanceof HTMLCanvasElement)) throw new Error("Missing Scanline canvas")
    const extension = canvas.getContext("webgl")?.getExtension("WEBGL_lose_context")
    if (!extension) throw new Error("Missing WebGL context loss extension")
    extension.loseContext()
  })
  await expect(status).toHaveText("Live preview unavailable")
  await expect(preview.getByRole("button", { name: "Reset to defaults" })).toHaveCount(0)
  await expect(preview.getByTestId("clock-trial-background")).toHaveCount(0)
})

test("Scanline Clock trial discards old bitmaps after resizing and keeps its deadline", async ({ page }) => {
  test.setTimeout(90_000)
  await page.setViewportSize({ width: 320, height: 430 })
  await installTrialBitmapProbe(page, true, true)
  const preview = await openScanlineTrial(page)
  const status = preview.getByRole("status")
  const proof = () => trialBitmapProof(page)
  await expect(status).toHaveText("Loading preview…")
  await pollTrialWithClock(page, async () => (await proof()).held).toBeGreaterThan(0)
  const old = await proof()
  await page.setViewportSize({width:290,height:430})
  await pollTrialWithClock(page, async () => (await proof()).discarded).toContain(old.held)
  await pollTrialWithClock(page, async () => (await proof()).held).toBeGreaterThan(old.held)
  await page.clock.runFor(50)
  await expect(status).toHaveText("Loading preview…")
  expect((await proof()).replies).toEqual([])
  await setTrialBitmapHold(page, false)
  await page.clock.fastForward(2_000)
  await pollTrialWithClock(page, () => status.textContent()).toBe("Preview playing")
  const first = await proof()
  if (first.firstPlayingAt === null) throw new Error("Missing first playback time")
  const firstWidth = first.replies.find(sample => sample.visible)?.width
  expect(firstWidth).toBeDefined()

  await page.clock.fastForward(8_000)
  await setTrialBitmapHold(page, true)
  await page.setViewportSize({width:350,height:430})
  await pollTrialWithClock(page, () => status.textContent()).toBe("Recovering preview…")
  await pollTrialWithClock(page, async () => (await proof()).held).toBeGreaterThan(first.nextId)
  await page.clock.runFor(50)
  await expect(status).toHaveText("Recovering preview…")
  expect((await proof()).replies).toEqual(first.replies)
  await setTrialBitmapHold(page, false)
  await pollTrialWithClock(page, () => status.textContent()).toBe("Preview playing")
  expect((await proof()).replies.find(sample => sample.id > first.nextId && sample.visible)?.width).toBeGreaterThan(firstWidth!)
  const untilBeforeExpiry = first.firstPlayingAt + 29_000 - await page.evaluate(() => Date.now())
  expect(untilBeforeExpiry).toBeGreaterThan(0)
  await page.clock.fastForward(untilBeforeExpiry)
  await expect(status).toHaveText("Preview playing")
  await page.clock.fastForward(1_250)
  await expect(preview).toHaveCount(0)
})

test("Electric Storm Clock trial stays unavailable when compact motion renders no bolt", async ({ page }) => {
  await page.addInitScript(() => {
    const original = HTMLCanvasElement.prototype.getContext
    let opened = false
    Object.assign(window, { compactElectricContextOpened: () => opened })
    Object.defineProperty(HTMLCanvasElement.prototype, "getContext", {
      value(this: HTMLCanvasElement, context: string, ...args: unknown[]) {
        const renderingContext = Reflect.apply(original, this, [context, ...args])
        if (context === "webgl" && this.closest('[data-testid="clock-trial-background"]')) {
          opened ||= Boolean(renderingContext)
        }
        return renderingContext
      },
    })
  })
  const preview = await openCompactTrial(page, { id: "massage-lab-lightning", label: "Electric Storm" })
  await expect.poll(() => page.evaluate(() => Reflect.get(window, "compactElectricContextOpened")())).toBe(true)
  const status = preview.getByRole("status")
  await page.clock.runFor(100)
  await expect(status).toHaveText("Loading preview…")
  await page.clock.fastForward(16_000)
  await expect(status).toHaveText("Live preview unavailable")
  await page.clock.fastForward(31_000)
  await expect(status).toHaveText("Live preview unavailable")
  await preview.getByRole("button", { name: "End preview" }).click()
  await expect(preview).toHaveCount(0)
})

test("Electric Storm Clock trial invalidates playback after compact and visible resizes", async ({ page }) => {
  test.setTimeout(90_000)
  await page.setViewportSize({ width: 560, height: 650 })
  await page.emulateMedia({ reducedMotion: "no-preference" })
  const pauseClock = await installControlledTrialClock(page)
  await installGuestFixture(page)
  await installTrialBitmapProbe(page, false, true)

  await openClockBackground(page)
  const panel = page.getByRole("dialog", { name: "Background", exact: true })
  await centerPremium(page, "massage-lab-lightning")
  await panel.getByRole("button", { name: "Unlock Electric Storm background" }).click()
  const acquisition = page.getByRole("dialog", { name: "Unlock Electric Storm" })
  await pauseClock()
  await acquisition.getByRole("button", { name: "Try fullscreen preview" }).click()

  const preview = page.getByRole("dialog", { name: "Preview Electric Storm" })
  const status = preview.getByRole("status")
  await pollTrialWithClock(page, () => status.textContent()).toBe("Preview playing")
  const playingAt = await page.evaluate(() => Date.now())
  await page.clock.fastForward(8_000)
  await page.setViewportSize({ width: 320, height: 650 })
  await pollTrialWithClock(page, () => status.textContent()).toBe("Recovering preview…")

  await page.setViewportSize({ width: 500, height: 650 })
  await pollTrialWithClock(page, () => status.textContent()).toBe("Preview playing")

  const before = await trialBitmapProof(page)
  await setTrialBitmapHold(page, true)
  await page.setViewportSize({ width: 500, height: 710 })
  await pollTrialWithClock(page, () => status.textContent()).toBe("Recovering preview…")
  await pollTrialWithClock(page, async () => (await trialBitmapProof(page)).held).toBeGreaterThan(before.nextId)
  const held = await trialBitmapProof(page)
  await expect(status).toHaveText("Recovering preview…")
  expect(held.replies).toEqual(before.replies)
  let releasedId: number | undefined
  await pollTrialWithClock(page, async () => {
    const proof = await trialBitmapProof(page)
    if (proof.replies.some(sample => sample.id === releasedId && sample.visible)) return true
    if (proof.held <= (releasedId ?? before.nextId)) return false

    // A resized draw can be blank. Hold each retry and wait for the real
    // worker to accept one of those samples before checking playback.
    await page.clock.runFor(50)
    await expect(status).toHaveText("Recovering preview…")
    releasedId = proof.held
    await page.evaluate(() => Reflect.get(window, "trialBitmapProbe").release(true))
    return false
  }).toBe(true)
  await setTrialBitmapHold(page, false)
  await pollTrialWithClock(page, () => status.textContent()).toBe("Preview playing")

  // The status poll can observe playback after its readiness timestamp.
  const untilBeforeExpiry = playingAt + 28_000 - await page.evaluate(() => Date.now())
  expect(untilBeforeExpiry).toBeGreaterThan(0)
  await page.clock.fastForward(untilBeforeExpiry)
  await expect(status).toHaveText("Preview playing")
  await page.clock.fastForward(playingAt + 31_000 - await page.evaluate(() => Date.now()))
  await expect(preview).toHaveCount(0)
})

function pollFluidHalfFloatStartup(page: Page, status: Locator) {
  return expect.poll(async () => {
    // Coalesce animation callbacks during the idle/ramp period so software
    // half-float can reach the authored reveal before the wall-time poll ends.
    await page.clock.fastForward(100)
    return status.textContent()
  }, { intervals: [100], timeout: 20_000 })
}

for (const profile of [
  { mode: "default", title: "requires visible worker pixels and restores Clock at expiry" },
  { mode: "half-only", title: "plays when full-float targets cannot blend" },
  { mode: "denied", title: "uses fallback when ordinary floating targets are unavailable" },
] as const) {
  test(`Fluid Infusion Clock trial ${profile.title}`, async ({ page }) => {
    test.setTimeout(90_000)
    await page.setViewportSize({ width: 430, height: 520 })
    await page.emulateMedia({ reducedMotion: "no-preference" })
    const pauseClock = await installControlledTrialClock(page)
    await installGuestFixture(page)
    await installTrialBitmapProbe(page)
    await page.addInitScript(mode => {
      const prototype = WebGLRenderingContext.prototype
      const getExtension = prototype.getExtension
      const texImage2D = prototype.texImage2D
      const result = {
        halfTargets: 0,
        floatTargets: 0,
        fullFloatTextures: false,
        fullFloatRenderable: false,
        blendQueries: 0,
        deniedQueries: 0,
      }
      Object.assign(window, { fluidTargetProof: result })
      function isTrial(context: WebGLRenderingContext) {
        return context.canvas instanceof HTMLCanvasElement && context.canvas.closest('[data-testid="clock-trial-background"]')
      }
      prototype.getExtension = function(this: WebGLRenderingContext, name: string) {
        if (!isTrial(this)) return Reflect.apply(getExtension, this, [name])
        if (mode === "half-only" && name === "EXT_float_blend") {
          result.blendQueries++
          return null
        }
        if (mode === "denied" && (name === "WEBGL_color_buffer_float" || name === "EXT_color_buffer_half_float")) {
          result.deniedQueries++
          return null
        }
        const extension = Reflect.apply(getExtension, this, [name])
        if (name === "OES_texture_float") result.fullFloatTextures = Boolean(extension)
        if (name === "WEBGL_color_buffer_float") result.fullFloatRenderable = Boolean(extension)
        return extension
      } as typeof getExtension
      prototype.texImage2D = function(this: WebGLRenderingContext, ...args: unknown[]) {
        if (isTrial(this) && args.length === 9) {
          if (args[7] === 0x8D61) result.halfTargets++
          if (args[7] === this.FLOAT) result.floatTargets++
        }
        return Reflect.apply(texImage2D, this, args)
      } as typeof texImage2D
    }, profile.mode)
    await openClockBackground(page, "/clock?panel=background")
    const panel = page.getByRole("dialog", { name: "Background", exact: true })
    const solid = await centerPremium(page, "solid-color")
    await accessCard(solid).getByRole("button", { name: /^(Select|Selected) Solid Color background$/ }).click()
    const clock = page.getByTestId("chimer-premium-background")
    await expect(clock).toHaveAttribute("data-background-id", "solid-color")
    const saved = () => page.evaluate(() => localStorage.getItem("massagelab-chimer-settings"))
    const before = await saved()
    const backgroundControl = page.locator("[data-immersive-shell]:visible").getByRole("button", { name: "Background", exact: true })
    await backgroundControl.click()
    await centerPremium(page, "massage-lab-liquid-ether")
    await panel.getByRole("button", { name: "Unlock Fluid Infusion background" }).click()
    const acquisition = page.getByRole("dialog", { name: "Unlock Fluid Infusion", exact: true })
    await pauseClock()
    await acquisition.getByRole("button", { name: "Try fullscreen preview" }).click()
    const preview=page.getByRole("dialog", {name:"Preview Fluid Infusion",exact:true})
    const status=preview.getByRole("status")
    const host=preview.getByTestId("clock-trial-background")
    if (profile.mode === "denied") {
      // Let the renderer attempt the denied targets and process its first
      // presentation callbacks before advancing past the startup deadline.
      await pollTrialWithClock(page, () => page.evaluate(() =>
        Reflect.get(window, "fluidTargetProof").deniedQueries,
      )).toBeGreaterThan(0)
      await page.clock.runFor(250)
      await expect(status).toHaveText("Loading preview…")
      expect((await trialBitmapProof(page)).firstPlayingAt).toBeNull()
      await page.clock.fastForward(16_000)
      await expect(status).toHaveText("Live preview unavailable")
      await expect(host).toHaveCount(0)
      expect((await trialBitmapProof(page)).replies).toEqual([])
      await page.clock.fastForward(31_000)
      await expect(preview).toBeVisible()
      await preview.getByRole("button", { name: "End preview" }).click()
    } else {
      const readiness = profile.mode === "half-only"
        ? pollFluidHalfFloatStartup(page, status)
        : pollTrialWithClock(page, () => status.textContent())
      await readiness.toBe("Preview playing")
      const proof = await trialBitmapProof(page)
      if (proof.firstPlayingAt === null) throw new Error("Missing first playback time")
      expect(proof.replies.some(sample => sample.visible)).toBe(true)
      expect(proof.posted.length).toBeLessThanOrEqual(4)
      const antialias = await host.locator("canvas").evaluate((canvas: HTMLCanvasElement) =>
        canvas.getContext("webgl")?.getContextAttributes()?.antialias)
      expect(antialias).toBe(false)
      if (profile.mode === "half-only") {
        const targets = await page.evaluate(() => Reflect.get(window, "fluidTargetProof"))
        expect(targets.fullFloatTextures).toBe(true)
        expect(targets.fullFloatRenderable).toBe(true)
        expect(targets.blendQueries).toBeGreaterThan(0)
        expect(targets.halfTargets).toBeGreaterThan(0)
        expect(targets.floatTargets).toBe(0)
      }
      await host.locator("canvas").evaluate((canvas: HTMLCanvasElement) => {
        const loseContext = canvas.getContext("webgl")?.getExtension("WEBGL_lose_context")
        if (!loseContext) throw new Error("Expected the existing trial context to expose test context loss")
        loseContext.loseContext()
      })
      await pollTrialWithClock(page, () => status.textContent()).toBe("Live preview unavailable")
      await expect(host).toHaveCount(0)
      const untilBeforeExpiry = proof.firstPlayingAt + 29_000 - await page.evaluate(() => Date.now())
      expect(untilBeforeExpiry).toBeGreaterThan(0)
      await page.clock.fastForward(untilBeforeExpiry)
      await expect(preview).toBeVisible()
      await page.clock.fastForward(1_500)
    }
    await expect(preview).toHaveCount(0)
    await expect(clock).toHaveAttribute("data-background-id", "solid-color")
    expect(await saved()).toBe(before)
  })
}

test("Fluid Infusion Clock trial discards pending samples when fullscreen resizes", async ({ page }) => {
  test.setTimeout(90_000)
  await page.setViewportSize({width:760,height:500})
  await page.emulateMedia({reducedMotion:"no-preference"})
  const pauseClock = await installControlledTrialClock(page)
  await installGuestFixture(page)
  await installTrialBitmapProbe(page, true, true)
  await openClockBackground(page)
  const panel=page.getByRole("dialog",{name:"Background",exact:true})
  await centerPremium(page,"massage-lab-liquid-ether")
  await panel.getByRole("button",{name:"Unlock Fluid Infusion background"}).click()
  await pauseClock()
  await page.getByRole("dialog",{name:"Unlock Fluid Infusion",exact:true})
    .getByRole("button",{name:"Try fullscreen preview"}).click()
  const preview=page.getByRole("dialog",{name:"Preview Fluid Infusion",exact:true})
  const status=preview.getByRole("status")
  const proof=() => trialBitmapProof(page)
  await pollTrialWithClock(page, async () => (await proof()).held).toBeGreaterThan(0)
  const { held, posted } = await proof()
  const canvas = preview.getByTestId("clock-trial-background").locator("canvas")
  const backingWidth = () => canvas.evaluate((element: HTMLCanvasElement) => element.width)
  const initialWidth = await backingWidth()
  expect(posted.find(sample => sample.id === held)?.width).toBe(initialWidth)
  await page.setViewportSize({ width: 696, height: 500 })
  await pollTrialWithClock(page, async () => (await proof()).discarded).toContain(held)
  await pollTrialWithClock(page, async () => (await proof()).held).toBeGreaterThan(held)
  await pollTrialWithClock(page, backingWidth).not.toBe(initialWidth)
  const resizedWidth = await backingWidth()
  await page.clock.runFor(50)
  await expect(status).toHaveText("Loading preview…")
  expect((await proof()).replies).toEqual([])
  await setTrialBitmapHold(page, false)
  await pollTrialWithClock(page, () => status.textContent()).toBe("Preview playing")
  expect((await proof()).replies.some(sample =>
    sample.id > held && sample.width === resizedWidth && sample.visible,
  )).toBe(true)
  await preview.getByRole("button",{name:"End preview"}).click()
  await expect(preview).toHaveCount(0)
})

const EARTH_TEXTURE = "**/earth-blue-marble.jpg"
const EARTH_BUMP_TEXTURE = "**/earth-topology.png"
const SYNTHETIC_GLOBE_TEXTURE = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAIAAAACCAIAAAD91JpzAAAAFklEQVR4nGMQT9vWt8qcQTrpQMVEQwAjWAUa0xE5MQAAAABJRU5ErkJggg==",
  "base64",
)

for (const reducedMotion of ["no-preference", "reduce"] as const) {
  test(`idle Clock Pale Blue Dot trial honors system motion: ${reducedMotion}`, async ({ page }) => {
    await page.emulateMedia({ reducedMotion })
    await installGuestFixture(page)
    await page.route(/\/(?:earth-blue-marble\.jpg|earth-topology\.png)$/, (route) => route.fulfill({
      contentType: "image/png",
      headers: { "access-control-allow-origin": "*" },
      body: SYNTHETIC_GLOBE_TEXTURE,
    }))
    await openClockBackground(page)
    const panel = page.getByRole("dialog", { name: "Background", exact: true })
    await centerPremium(page, "massage-lab-3d-globe")
    await panel.getByRole("button", { name: "Unlock Pale Blue Dot background" }).click()

    // Keep the real acquisition flow while exercising the idle motion policy.
    await page.locator("body").evaluate((body) => {
      body.classList.remove("chimer-running", "chimer-alerting", "chimer-preview-capture")
    })
    const acquisition = page.getByRole("dialog", { name: "Unlock Pale Blue Dot" })
    await acquisition.getByRole("button", { name: "Try fullscreen preview" }).click()
    await expect(page.locator("body")).not.toHaveClass(/\bchimer-(?:running|alerting|preview-capture)\b/)
    const preview = page.getByRole("dialog", { name: "Preview Pale Blue Dot" })
    const renderer = preview.getByTestId("clock-trial-background")
    if (reducedMotion === "reduce") {
      await expect(preview.getByRole("status")).toHaveText("Live preview unavailable")
      await expect(renderer).toHaveCount(0)
    } else {
      await expect(preview.getByRole("status")).toHaveText("Preview playing")
      await expect(renderer.locator("canvas").first()).toBeVisible()
    }
    await preview.getByRole("button", { name: "End preview" }).click()
    await expect(preview).toHaveCount(0)
  })
}

for (const bumpFails of [false, true]) {
  test(`Pale Blue Dot trial ${bumpFails ? "falls back after a failed texture" : "starts its 30 seconds after the textures arrive"}`, async ({ page }) => {
    test.setTimeout(90_000)
    await page.emulateMedia({ reducedMotion: "no-preference" })
    const pauseClock = await installControlledTrialClock(page)
    await installGuestFixture(page)
    await page.addInitScript(() => {
      const observer = new MutationObserver(() => {
        const host = document.querySelector('[data-testid="clock-trial-background"][data-background-id="massage-lab-3d-globe"]')
        if (host?.closest('[role="dialog"]')?.querySelector('[role="status"]')?.textContent === "Preview playing") {
          document.documentElement.dataset.globeFirstPlayingAt = String(Date.now())
          observer.disconnect()
        }
      })
      observer.observe(document, { subtree: true, childList: true, characterData: true })
    })
    await page.route(EARTH_TEXTURE, (route) => route.fulfill({
      contentType: "image/png",
      headers: { "access-control-allow-origin": "*" },
      body: SYNTHETIC_GLOBE_TEXTURE,
    }))
    let releaseBumpTexture!: () => void
    const bumpTextureGate = new Promise<void>((resolve) => { releaseBumpTexture = resolve })
    await page.route(EARTH_BUMP_TEXTURE, async (route) => {
      await bumpTextureGate
      if (bumpFails) await route.abort()
      else await route.fulfill({
        contentType: "image/png",
        headers: { "access-control-allow-origin": "*" },
        body: SYNTHETIC_GLOBE_TEXTURE,
      })
    })

    await openClockBackground(page)
    const panel = page.getByRole("dialog", { name: "Background", exact: true })
    await centerPremium(page, "massage-lab-3d-globe")
    await panel.getByRole("button", { name: "Unlock Pale Blue Dot background" }).click()
    const acquisition = page.getByRole("dialog", { name: "Unlock Pale Blue Dot" })
    const preview = page.getByRole("dialog", { name: "Preview Pale Blue Dot" })
    const status = preview.getByRole("status")
    const earthResponse = page.waitForResponse(EARTH_TEXTURE)
    const bumpRequest = page.waitForRequest(EARTH_BUMP_TEXTURE)
    await pauseClock()
    try {
      await acquisition.getByRole("button", { name: "Try fullscreen preview" }).click()
      // Start the texture loaders with only a small, controlled advance.
      await page.clock.runFor(100)
      await Promise.all([earthResponse, bumpRequest])
      await page.clock.fastForward(9_900)
      await expect(status).toHaveText("Loading preview…")
      if (bumpFails) {
        // A pending texture would hit the same startup timeout. Prove it failed first.
        const request = await bumpRequest
        const failure = page.waitForEvent("requestfailed", failed => failed === request)
        releaseBumpTexture()
        await failure
      }
    } finally {
      releaseBumpTexture()
    }

    if (bumpFails) {
      await page.clock.fastForward(5_200)
      await pollTrialWithClock(page, () => status.textContent()).toBe("Live preview unavailable")
      await expect(preview.getByTestId("clock-trial-background")).toHaveCount(0)
      await preview.getByRole("button", { name: "End preview" }).click()
    } else {
      await pollTrialWithClock(page, () => status.textContent()).toBe("Preview playing")
      const untilBeforeExpiry = await page.evaluate(() =>
        Number(document.documentElement.dataset.globeFirstPlayingAt) + 29_750 - Date.now())
      expect(untilBeforeExpiry).toBeGreaterThan(0)
      await page.clock.fastForward(untilBeforeExpiry)
      await expect(status).toHaveText("Preview playing")
      await page.clock.fastForward(500)
    }
    await expect(preview).toHaveCount(0)
    await expect(page.getByTestId("chimer-premium-background")).toHaveAttribute("data-background-id", "massage-lab-moving-gradient")
  })
}

test("Pale Blue Dot trial waits for the replacement Globe textures after a theme edit", async ({ page }) => {
  test.setTimeout(90_000)
  await page.emulateMedia({ reducedMotion: "no-preference" })
  const pauseClock = await installControlledTrialClock(page)
  await installGuestFixture(page)
  const textureResponse = {
    contentType: "image/png",
    headers: { "access-control-allow-origin": "*", "cache-control": "no-store" },
    body: SYNTHETIC_GLOBE_TEXTURE,
  }
  let holdReplacement = false
  let heldReplacementRequests = 0
  let releaseReplacement!: () => void
  const replacementGate = new Promise<void>((resolve) => { releaseReplacement = resolve })
  await page.route(EARTH_TEXTURE, (route) => route.fulfill(textureResponse))
  await page.route(EARTH_BUMP_TEXTURE, async (route) => {
    if (holdReplacement) {
      heldReplacementRequests += 1
      await replacementGate
    }
    await route.fulfill(textureResponse)
  })

  await openClockBackground(page)
  const panel = page.getByRole("dialog", { name: "Background", exact: true })
  await centerPremium(page, "massage-lab-3d-globe")
  await panel.getByRole("button", { name: "Unlock Pale Blue Dot background" }).click()
  const acquisition = page.getByRole("dialog", { name: "Unlock Pale Blue Dot" })
  await pauseClock()
  await acquisition.getByRole("button", { name: "Try fullscreen preview" }).click()

  const preview = page.getByRole("dialog", { name: "Preview Pale Blue Dot" })
  const status = preview.getByRole("status")
  await pollTrialWithClock(page, () => status.textContent()).toBe("Preview playing")
  await preview.getByRole("button", { name: "Theme color picker" }).click()
  const hex = preview.getByRole("textbox", { name: "Theme color hex value" })
  holdReplacement = true
  try {
    await hex.fill("#8844ff")
    await pollTrialWithClock(page, async () => heldReplacementRequests).toBeGreaterThan(0)
    await expect(status).toHaveText("Recovering preview…")
    await expect(hex).toBeVisible()
  } finally {
    releaseReplacement()
  }
  await pollTrialWithClock(page, () => status.textContent()).toBe("Preview playing")
  await preview.getByRole("button", { name: "End preview" }).click()
  await expect(preview).toHaveCount(0)
})

test("signed-in Clock trial exits native fullscreen without changing access or credits", async ({ context, page }, testInfo) => {
  test.setTimeout(90_000)
  const baseURL = String(testInfo.project.use.baseURL)
  const fixture = await installCommerceFixture({
    context,
    page,
    baseURL,
    projectName: testInfo.project.name,
    installServerSessionCookie: false,
    initialSnapshot: emptySnapshot({
      ownedBackgroundIds: [DOTTED_GLOW_ID],
      ownerships: [{
        backgroundId: DOTTED_GLOW_ID,
        source: "purchase",
        status: "active",
        acquiredAt: "2026-07-22T12:00:00.000Z",
      }],
    }),
  })
  // Project the account owner into the initial shell so this client-surface
  // journey can exercise owned backgrounds without a connected database.
  await page.route((url) => url.origin === new URL(baseURL).origin && url.pathname === "/clock", async (route) => {
    if (route.request().resourceType() !== "document") return route.fallback()
    const response = await route.fetch()
    await route.fulfill({
      response,
      body: projectDatabaseFreeAccountBootstrap(await response.text(), { user: fixture.sessionIdentity }),
    })
  })
  await openClockBackground(page, "/clock?panel=background")

  const panel = page.getByRole("dialog", { name: "Background", exact: true })
  const owned = accessCard(await centerPremium(page, DOTTED_GLOW_ID))
  await expect(owned).toHaveAttribute("data-background-access-state", "owned-purchase")
  await owned.getByRole("button", { name: `Select ${DOTTED_GLOW_NAME} background` }).click()
  const clockBackground = page.getByTestId("chimer-premium-background")
  await expect(clockBackground).toHaveAttribute("data-background-id", DOTTED_GLOW_ID)
  const backgroundControl = page.locator("[data-immersive-shell]:visible")
    .getByRole("button", { name: "Background", exact: true })
  await backgroundControl.click()
  await centerPremium(page, AURORA_ID)
  await panel.getByRole("button", { name: `Unlock ${AURORA_NAME} background` }).click()

  const acquisition = page.getByRole("dialog", { name: `Unlock ${AURORA_NAME}` })
  await expect(acquisition).toContainText("2 credits available.")
  await expect(acquisition.getByText(/Sustained motion varies by background, settings, and device/)).toContainText("try a fullscreen preview in your browser")
  await expect(acquisition.getByText(/repeatedly stalled/)).toHaveCount(0)
  await acquisition.getByRole("button", { name: "Use free credit" }).click()
  const credit = page.getByRole("dialog", { name: `Keep ${AURORA_NAME} permanently` })
  await credit.getByRole("button", { name: "Try fullscreen preview" }).click()
  const preview = page.getByRole("dialog", { name: `Preview ${AURORA_NAME}` })
  await expect(preview.getByRole("status")).toHaveText("Preview playing")
  await expect.poll(() => preview.evaluate((element) => document.fullscreenElement === element)).toBe(true)
  await page.evaluate(() => document.exitFullscreen())
  await expect(preview).toHaveCount(0)
  await expect(credit.getByRole("button", { name: "Try fullscreen preview" })).toBeFocused()
  await expect(credit.getByRole("button", { name: "Use credit", exact: true })).toBeDisabled()
  await credit.getByRole("button", { name: "Go back" }).click()
  await acquisition.getByRole("button", { name: "Close", exact: true }).click()
  await page.keyboard.press("Escape")
  await expect(clockBackground).toHaveAttribute("data-background-id", DOTTED_GLOW_ID)

  await backgroundControl.click()
  const locked = accessCard(await centerPremium(page, AURORA_ID))
  await expect(locked).toHaveAttribute("data-background-access-state", "locked-credit-available")
  expect(fixture.snapshot.creditBalance).toBe(2)
  expect(fixture.snapshot.ownedBackgroundIds).toEqual([DOTTED_GLOW_ID])
  expect(fixture.snapshot.cart.items).toEqual([])
  expect(fixture.checkoutBodies).toEqual([])
})

test("guest cart persists locally while paid checkout is unavailable", async ({ page }) => {
  await installGuestFixture(page)
  // Seed once per test session so later navigation cannot conceal lost cart data.
  await page.addInitScript(({ id }) => {
    const initializedKey = "browser-qa-guest-cart-initialized"
    if (sessionStorage.getItem(initializedKey) !== "true") {
      localStorage.setItem("massagelab-guest-background-cart-v1", JSON.stringify([id]))
      sessionStorage.setItem(initializedKey, "true")
    }
  }, { id: AURORA_ID })
  await openClockBackground(page, "/clock?source=music&returnTo=%2Fmusic&panel=background")
  const backgroundPanel = page.getByRole("dialog", { name: "Background" })
  const guestAurora = await centerPremium(page, AURORA_ID)

  const guestUnlock = backgroundPanel.getByRole("button", { name: `Unlock ${AURORA_NAME} background` })
  await expect(guestUnlock).toBeEnabled()
  await expect(guestUnlock).toHaveAttribute(
    "title",
    "Review access options, or sign in to use account credits.",
  )
  await expect(accessCard(guestAurora)).toContainText(
    "Review access options, or sign in to use account credits.",
  )
  await guestUnlock.click()
  const acquisition = page.getByRole("dialog", { name: `Unlock ${AURORA_NAME}` })
  await expect(acquisition.getByRole("button", { name: "Use free credit" })).toBeDisabled()
  await expect(acquisition).toContainText("Sign in to use account credits.")
  await expect(acquisition).toContainText("Background purchases are temporarily unavailable.")
  await expect(acquisition.getByRole("button", { name: "Buy for $1" })).toBeDisabled()
  await page.keyboard.press("Escape")

  const compactCart = backgroundPanel.getByRole("region", { name: "AtmoShaper cart" })
  await expect(compactCart).toContainText(AURORA_NAME)
  await expect(compactCart.getByRole("button", { name: "Review checkout" })).toHaveCount(0)
  await expect(compactCart.getByRole("button", { name: "Sign in to checkout" })).toBeDisabled()
  await expect(compactCart.getByRole("button", { name: "Create account" })).toBeDisabled()
  await expect(compactCart.getByRole("link", { name: "Sign in to checkout" })).toHaveCount(0)
  await expect(compactCart.getByRole("link", { name: "Create account" })).toHaveCount(0)

  await page.reload({ waitUntil: "domcontentloaded" })
  expect(await page.evaluate(() => JSON.parse(localStorage.getItem("massagelab-guest-background-cart-v1") ?? "[]")))
    .toEqual([AURORA_ID])
  const trigger = page.locator("[data-commerce-cart-trigger]:visible")
  await page.goto("/music", { waitUntil: "domcontentloaded" })
  expect(await page.evaluate(() => JSON.parse(localStorage.getItem("massagelab-guest-background-cart-v1") ?? "[]")))
    .toEqual([AURORA_ID])
  await expect(trigger).toHaveAccessibleName("Open AtmoShaper cart with 1 item")
  // Calendar suppression must be checked with a populated cart, before removal.
  await page.evaluate(() => window.history.pushState({}, "", "/calendar"))
  await expect(trigger).toHaveCount(0)
  await page.evaluate(() => window.history.pushState({}, "", "/music"))
  await expect(trigger).toHaveAccessibleName("Open AtmoShaper cart with 1 item")
  await trigger.click()
  const cartDialog = page.getByRole("dialog", { name: "AtmoShaper cart" })
  await expect(cartDialog).toContainText("This cart is saved in this browser until you sign in.")
  await expect(cartDialog).toContainText(AURORA_NAME)
  await expect(cartDialog.getByRole("button", { name: "Sign in to checkout" })).toBeDisabled()
  await cartDialog.getByRole("button", { name: `Remove ${AURORA_NAME} from AtmoShaper cart` }).click()
  await expect(cartDialog).toContainText("cart is empty")

  await page.keyboard.press("Escape")
  await page.reload({ waitUntil: "domcontentloaded" })
  expect(await page.evaluate(() => localStorage.getItem("massagelab-guest-background-cart-v1")))
    .toBeNull()
  await expect(trigger).toHaveCount(0)
})

test("ordinary signed-in shell defers commerce until a real background consumer mounts", async ({ context, page }, testInfo) => {
  const baseURL = String(testInfo.project.use.baseURL)
  await page.addInitScript(() => {
    const originalFetch = window.fetch
    window.fetch = ((input, init) => {
      const request = input instanceof Request ? input : null
      const url = new URL(request?.url ?? String(input), window.location.href)
      const method = (init?.method ?? request?.method ?? "GET").toUpperCase()
      if (
        method === "GET"
        && (url.pathname === "/api/background-commerce" || url.pathname === "/api/background-commerce/state")
      ) {
        const current = Number(document.documentElement.dataset.backgroundCommerceStateFetches ?? "0")
        document.documentElement.dataset.backgroundCommerceStateFetches = String(current + 1)
      }
      return originalFetch.call(window, input, init)
    }) as typeof window.fetch

    const focusListeners = new Set<EventListenerOrEventListenerObject>()
    const onlineListeners = new Set<EventListenerOrEventListenerObject>()
    const updateRefreshPairReadiness = () => {
      // The provider registers one handler reference for both refresh events.
      const hasActivePair = [...focusListeners].some((listener) => onlineListeners.has(listener))
      document.documentElement.dataset.backgroundCommerceRefreshPairReady = String(hasActivePair)
    }
    window.addEventListener = ((
      type: string,
      listener: EventListenerOrEventListenerObject,
      options?: boolean | AddEventListenerOptions,
    ) => {
      EventTarget.prototype.addEventListener.call(window, type, listener, options)
      if (type === "focus" || type === "online") {
        document.documentElement.dataset.backgroundCommerceStateFetches ??= "0"
        const listeners = type === "focus" ? focusListeners : onlineListeners
        listeners.add(listener)
        updateRefreshPairReadiness()
      }
    }) as typeof window.addEventListener
    window.removeEventListener = ((
      type: string,
      listener: EventListenerOrEventListenerObject,
      options?: boolean | EventListenerOptions,
    ) => {
      EventTarget.prototype.removeEventListener.call(window, type, listener, options)
      if (type === "focus" || type === "online") {
        const listeners = type === "focus" ? focusListeners : onlineListeners
        listeners.delete(listener)
        updateRefreshPairReadiness()
      }
    }) as typeof window.removeEventListener
  })
  const fixture = await installCommerceFixture({ context, page, baseURL, projectName: testInfo.project.name })

  await page.goto("/music", { waitUntil: "domcontentloaded" })
  await expect(page.getByRole("heading", {
    level: 1,
    name: "Atmosphere",
    exact: true,
    includeHidden: false,
  }))
    .toBeAttached()
  await page.waitForFunction(() => (
    document.documentElement.dataset.backgroundCommerceRefreshPairReady === "true"
  ), undefined, { timeout: 45_000 }).catch((error) => {
    throw new Error(
      "Background commerce focus/online same-listener pair did not become ready within 45 seconds",
      { cause: error },
    )
  })
  await page.evaluate(() => {
    if (document.documentElement.dataset.backgroundCommerceRefreshPairReady !== "true") {
      throw new Error("Background commerce refresh listener pair was removed before dispatch")
    }
    window.dispatchEvent(new Event("focus"))
    window.dispatchEvent(new Event("online"))
  })
  const cartTrigger = page.locator("[data-commerce-cart-trigger]:visible")
  for (const settleDelayMs of [0, 100, 250]) {
    if (settleDelayMs > 0) await page.waitForTimeout(settleDelayMs)
    expect(await cartTrigger.count()).toBe(0)
    const browserStateReads = await page.evaluate(() => (
      Number(document.documentElement.dataset.backgroundCommerceStateFetches)
    ))
    expect(
      fixture.getSnapshotReads(),
      `fixture transport reads after ${settleDelayMs}ms; browser fetch counter observed ${browserStateReads}`,
    ).toBe(0)
  }

  await openClockBackground(page, "/clock?panel=background")
  await expect.poll(fixture.getSnapshotReads).toBeGreaterThan(0)
})

test("signed-in cart return marker opens once and is consumed", async ({ context, page }, testInfo) => {
  const baseURL = String(testInfo.project.use.baseURL)
  await installCommerceFixture({
    context,
    page,
    baseURL,
    projectName: testInfo.project.name,
    initialSnapshot: emptySnapshot({
      cart: {
        items: [PRODUCTS[AURORA_ID]],
        reservedOrder: null,
        subtotalAmount: 100,
        currency: "usd",
        notices: [],
      },
    }),
  })

  await page.goto("/clock?commerceCart=open", { waitUntil: "domcontentloaded" })
  const accountCart = page.getByRole("dialog", { name: "Account cart" })
  await expect(accountCart).toBeVisible()
  await expect(page).toHaveURL(/\/clock$/)
  await page.keyboard.press("Escape")
  await expect(accountCart).toHaveCount(0)

  await page.goto("/music", { waitUntil: "domcontentloaded" })
  await page.goBack({ waitUntil: "domcontentloaded" })
  await expect(page).toHaveURL(/\/clock$/)
  await expect(accountCart).toHaveCount(0)

  await page.goto("/calendar?commerceCart=open", { waitUntil: "domcontentloaded" })
  await expect(page).toHaveURL(/\/calendar$/)
  await expect(accountCart).toHaveCount(0)
  await page.goto("/music", { waitUntil: "domcontentloaded" })
  await expect(accountCart).toHaveCount(0)
})

test("Clock trial from the global cart auth return covers and restores the owner Clock", async ({ context, page }, testInfo) => {
  test.setTimeout(90_000)
  const baseURL = String(testInfo.project.use.baseURL)
  const fixture = await installCommerceFixture({
    context,
    page,
    baseURL,
    projectName: testInfo.project.name,
    initialSnapshot: emptySnapshot({
      cart: {
        items: [PRODUCTS[AURORA_ID]],
        reservedOrder: null,
        subtotalAmount: 100,
        currency: "usd",
        notices: [],
      },
    }),
  })
  // Project the purchase flag and synthetic account into the intercepted document.
  await page.route((url) => url.origin === new URL(baseURL).origin
    && ["/clock", "/music"].includes(url.pathname), async (route) => {
    if (route.request().resourceType() !== "document") return route.fallback()
    const response = await route.fetch()
    const responseDocument = await response.text()
    const document = isBrowserQaDatabaseTargetAuthorized(process.env)
      ? responseDocument : projectDatabaseFreeAccountBootstrap(responseDocument, { user: fixture.sessionIdentity })
    const readiness = String.raw`\"backgroundPurchasesAvailable\":false`
    expect(document.split(readiness)).toHaveLength(2)
    await route.fulfill({
      response, body: document.replace(readiness, String.raw`\"backgroundPurchasesAvailable\":true`),
    })
  })
  await page.goto("/clock?commerceCart=open", { waitUntil: "domcontentloaded" })
  const owner = page.getByTestId("chimer-premium-background")
  await expect(owner).toHaveAttribute("data-background-id", "massage-lab-moving-gradient")
  const cart = page.getByRole("dialog", { name: "Account cart" })
  const review = page.getByRole("dialog", { name: "Review checkout" })
  const tryBackground = review.getByRole("button", { name: `Try ${AURORA_NAME} fullscreen preview` })
  // Wait for the account's initial device preference seed before recording restoration.
  await expect.poll(() => page.evaluate(() => localStorage.getItem("massagelab-chimer-settings") !== null)).toBe(true)
  const savedSettings = await page.evaluate(() => localStorage.getItem("massagelab-chimer-settings"))
  await cart.getByRole("button", { name: "Review checkout" }).click()
  await tryBackground.click()
  const preview = page.getByRole("dialog", { name: `Preview ${AURORA_NAME}` })
  const digits = preview.getByRole("timer", { name: "Current time" })
  await expect(digits).toBeVisible()
  await expect(digits).toContainText(/\d{1,2}:\d{2}/)
  await expect(owner).toHaveCount(0)
  await preview.getByRole("button", { name: "End preview" }).click()
  await expect(tryBackground).toBeFocused()
  await expect(owner).toHaveAttribute("data-background-id", "massage-lab-moving-gradient")
  expect(await page.evaluate((beforeTrial) => (
    localStorage.getItem("massagelab-chimer-settings") === beforeTrial
  ), savedSettings)).toBe(true)
  expect(fixture.snapshot.cart.items).toEqual([PRODUCTS[AURORA_ID]])
  expect(fixture.snapshot.creditBalance).toBe(2)
  expect(fixture.snapshot.ownedBackgroundIds).toEqual([])
  expect(fixture.checkoutBodies).toEqual([])

  await tryBackground.click()
  await expect(preview).toBeVisible()
  const cartTrigger = page.locator("[data-commerce-cart-trigger]")
  await expect(cartTrigger.filter({ hasText: "1 in cart" }).first()).toBeAttached()
  fixture.snapshot.cart.items = [PRODUCTS[EQUALIZER_ID], PRODUCTS[DOTTED_GLOW_ID]]
  fixture.snapshot.cart.subtotalAmount = 200
  await page.evaluate(() => window.dispatchEvent(new Event("focus")))
  // The preview replaces the checkout rows. The shell cart trigger reflects
  // the committed provider snapshot while the preview is still open.
  await expect(cartTrigger.filter({ hasText: "2 in cart" }).first()).toBeAttached()
  await expect(preview).toBeVisible()
  await preview.getByRole("button", { name: "End preview" }).click()
  const refreshedItems = review.getByRole("list", { name: "Backgrounds in checkout" }).getByRole("listitem")
  await expect(refreshedItems).toHaveCount(2)
  await expect(refreshedItems.filter({ hasText: EQUALIZER_NAME })).toHaveCount(1)
  await expect(refreshedItems.filter({ hasText: DOTTED_GLOW_NAME })).toHaveCount(1)
  await expect(tryBackground).toHaveCount(0)
  await expect(review.getByRole("heading", { name: "Review checkout" })).toBeFocused()
  fixture.snapshot.cart.items = [PRODUCTS[AURORA_ID]]
  fixture.snapshot.cart.subtotalAmount = 100

  await test.step("restores heading focus when a later cart commit removes the focused trial button", async () => {
    await page.evaluate(() => window.dispatchEvent(new Event("focus")))
    await expect(tryBackground).toBeVisible()
    await tryBackground.click()
    await expect(preview).toBeVisible()

    // Deliver the response normally and hold just the updated snapshot body in
    // the provider's reader. The fixture controls when React can commit it.
    await page.evaluate((backgroundId) => {
      const json = Response.prototype.json
      const { promise, resolve } = Promise.withResolvers<void>()
      let waiting = false
      Response.prototype.json = async function () {
        const body = await json.call(this)
        if (new URL(this.url, location.href).pathname === "/api/background-commerce/state"
          && body?.cart?.items?.some((item: { productKey: string }) => item.productKey === backgroundId)) {
          waiting = true
          await promise
        }
        return body
      }
      Object.defineProperty(window, "clockTrialCartCommitProbe", {
        configurable: true,
        value: {
          waiting: () => waiting,
          release: () => {
            Response.prototype.json = json
            resolve()
          },
        },
      })
    }, EQUALIZER_ID)
    fixture.snapshot.cart.items = [PRODUCTS[EQUALIZER_ID]]
    try {
      await page.evaluate(() => window.dispatchEvent(new Event("focus")))
      await expect.poll(() => page.evaluate(() =>
        Reflect.get(window, "clockTrialCartCommitProbe").waiting())).toBe(true)
      await preview.getByRole("button", { name: "End preview" }).click()
      await expect(tryBackground).toBeFocused()
    } finally {
      await page.evaluate(() => Reflect.get(window, "clockTrialCartCommitProbe").release())
    }

    await expect(refreshedItems).toHaveCount(1)
    await expect(refreshedItems.filter({ hasText: EQUALIZER_NAME })).toHaveCount(1)
    await expect(tryBackground).toHaveCount(0)
    await expect(review.getByRole("heading", { name: "Review checkout" })).toBeFocused()
  })
  fixture.snapshot.cart.items = [PRODUCTS[AURORA_ID]]

  await page.goto("/music?commerceCart=open", { waitUntil: "domcontentloaded" })
  await cart.getByRole("button", { name: "Review checkout" }).click()
  await expect(review).toBeVisible()
  await expect(review.getByRole("list", { name: "Backgrounds in checkout" })).toContainText(AURORA_NAME)
  await expect(tryBackground).toHaveCount(0)
})

test("Clock redeems one explicit permanent credit and keeps the nested dialog focus order", async ({ context, page }, testInfo) => {
  const baseURL = String(testInfo.project.use.baseURL)
  const fixture = await installCommerceFixture({ context, page, baseURL, projectName: testInfo.project.name })
  if (!isBrowserQaDatabaseTargetAuthorized(process.env)) {
    await page.route((url) => url.origin === new URL(baseURL).origin && url.pathname === "/clock", async (route) => {
      if (route.request().resourceType() !== "document") return route.fallback()
      const response = await route.fetch()
      await route.fulfill({
        response,
        body: projectDatabaseFreeAccountBootstrap(await response.text(), { user: fixture.sessionIdentity }),
      })
    })
  }
  await openClockBackground(page, "/clock?panel=background")
  const backgroundPanel = page.getByRole("dialog", { name: "Background" })
  const equalizer = await centerPremium(page, EQUALIZER_ID)
  await expect(accessCard(equalizer)).toHaveAttribute("data-background-access-state", "locked-credit-available")

  await backgroundPanel.getByRole("button", { name: `Unlock ${EQUALIZER_NAME} background` }).click()
  const acquisition = page.getByRole("dialog", { name: `Unlock ${EQUALIZER_NAME}` })
  await expect(acquisition.getByText(/Equalizer’s fallback animation repeatedly stalled/)).toBeVisible()
  await expect(acquisition.getByRole("button", { name: "Use free credit" })).toBeVisible()
  await expect(acquisition.getByRole("button", { name: "Buy for $1" })).toBeVisible()
  await expect(acquisition.getByRole("link", { name: "Unlock all" })).toBeVisible()

  await acquisition.getByRole("button", { name: "Use free credit" }).click()
  const confirmation = page.getByRole("dialog", { name: `Keep ${EQUALIZER_NAME} permanently` })
  await expect(confirmation.getByText(/Equalizer’s fallback animation repeatedly stalled/)).toBeVisible()
  await expect(confirmation.getByText("You can still use a credit for another device.")).toBeVisible()
  await page.keyboard.press("Escape")
  await expect(confirmation).toHaveCount(0)
  await expect(backgroundPanel).toBeVisible()

  await expect(acquisition).toBeVisible()
  await acquisition.getByRole("button", { name: "Use free credit" }).click()
  await page.getByRole("checkbox", { name: /permanent, non-swappable/i }).check()
  await page.getByRole("button", { name: "Use credit", exact: true }).click()

  await expect(backgroundPanel).toHaveCount(0)
  await page.getByRole("button", { name: "Background", exact: true }).click()
  await expect(backgroundPanel).toBeVisible()
  await expect(backgroundPanel.getByRole("status").filter({ hasText: "1 credit" })).toBeVisible()
  const ownedEqualizer = await centerPremium(page, EQUALIZER_ID)
  await expect(accessCard(ownedEqualizer)).toHaveAttribute("data-background-access-state", "owned-credit")
  await expect(accessCard(ownedEqualizer).getByText("Owned")).toBeVisible()
  await expect(accessCard(ownedEqualizer).getByRole("img", {
    name: `${EQUALIZER_NAME} is permanently owned`,
  })).toBeVisible()
  await expect(accessCard(ownedEqualizer).getByRole("button", {
    name: `Selected ${EQUALIZER_NAME} background`,
  })).toBeVisible()
})

test("Clock keeps the compatibility warning and live preview after a credit is exhausted", async ({ context, page }, testInfo) => {
  const baseURL = String(testInfo.project.use.baseURL)
  const fixture = await installCommerceFixture({ context, page, baseURL, projectName: testInfo.project.name })
  if (!isBrowserQaDatabaseTargetAuthorized(process.env)) {
    await page.route(url => url.origin === new URL(baseURL).origin && url.pathname === "/clock", async route => {
      if (route.request().resourceType() !== "document") return route.fallback()
      const response = await route.fetch()
      await route.fulfill({
        response,
        body: projectDatabaseFreeAccountBootstrap(await response.text(), { user: fixture.sessionIdentity }),
      })
    })
  }
  await page.route("**/api/background-commerce/credits/redeem", async route => {
    if (route.request().method() !== "POST") return route.fallback()
    // Another client redeemed the last credit after the confirmation opened.
    fixture.snapshot.creditBalance = 0
    await route.fulfill({ status: 409, json: { error: "NO_CREDITS_REMAINING" } })
  })

  await openClockBackground(page, "/clock?panel=background")
  await centerPremium(page, EQUALIZER_ID)
  const backgroundPanel = page.getByRole("dialog", { name: "Background", exact: true })
  await backgroundPanel.getByRole("button", { name: `Unlock ${EQUALIZER_NAME} background` }).click()
  const acquisition = page.getByRole("dialog", { name: `Unlock ${EQUALIZER_NAME}` })
  await acquisition.getByRole("button", { name: "Use free credit" }).click()

  const confirmation = page.getByRole("dialog", { name: `Keep ${EQUALIZER_NAME} permanently` })
  const acknowledgement = confirmation.getByRole("checkbox", { name: /permanent, non-swappable/i })
  const redeem = confirmation.getByRole("button", { name: "Use credit", exact: true })
  await acknowledgement.check()
  await expect(redeem).toBeEnabled()
  await redeem.click()
  await expect(confirmation.getByRole("alert")).toHaveText("No purchase credits remain.")
  await expect(redeem).toBeDisabled()
  await expect(acknowledgement).toBeDisabled()
  await expect(confirmation.getByText("You can still use a credit for another device.")).toHaveCount(0)
  await expect(confirmation.getByText(/Equalizer’s fallback animation repeatedly stalled/)).toBeVisible()
  const previewButton = confirmation.getByRole("button", { name: "Try fullscreen preview" })
  await expect(previewButton).toBeEnabled()

  // A later authoritative refresh can restore the balance in this same confirmation.
  fixture.snapshot.creditBalance = 1
  await page.evaluate(() => window.dispatchEvent(new Event("focus")))
  await expect(acknowledgement).toBeEnabled()
  await expect(redeem).toBeEnabled()
  await expect(confirmation.getByRole("alert")).toHaveCount(0)
  await expect(confirmation.getByText("You can still use a credit for another device.")).toBeVisible()

  await redeem.click()
  await expect(redeem).toBeDisabled()
  await expect(confirmation.getByRole("alert")).toHaveText("No purchase credits remain.")
  await previewButton.click()
  await expect(page.getByRole("dialog", { name: `Preview ${EQUALIZER_NAME}` })).toBeVisible()
})

test("Chimer selects a newly redeemed background before account ownership reloads", async ({ context, page }, testInfo) => {
  const baseURL = String(testInfo.project.use.baseURL)
  await installCommerceFixture({ context, page, baseURL, projectName: testInfo.project.name })
  await startActiveChimer(page)
  await page.getByRole("button", { name: "Background", exact: true }).click()
  const panel = page.getByRole("dialog", { name: "Background" })
  await centerPremium(page, AURORA_ID)
  await panel.getByRole("button", { name: `Unlock ${AURORA_NAME} background` }).click()
  await page.getByRole("dialog", { name: `Unlock ${AURORA_NAME}` })
    .getByRole("button", { name: "Use free credit" })
    .click()
  await page.getByRole("checkbox", { name: /permanent, non-swappable/i }).check()
  await page.getByRole("button", { name: "Use credit", exact: true }).click()

  await expect(panel).toHaveCount(0)
  await expect(page.getByTestId("chimer-premium-background")).toHaveAttribute(
    "data-background-id",
    AURORA_ID,
  )
  await page.getByRole("button", { name: "Background", exact: true }).click()
  const ownedAurora = await centerPremium(page, AURORA_ID)
  await expect(accessCard(ownedAurora).getByRole("button", {
    name: `Selected ${AURORA_NAME} background`,
  })).toBeVisible()
})

test("pre-timer Chimer setup selects a newly redeemed background when ownership refresh fails", async ({ context, page }, testInfo) => {
  const baseURL = String(testInfo.project.use.baseURL)
  const fixture = await installCommerceFixture({
    context,
    page,
    baseURL,
    projectName: testInfo.project.name,
    failRedemptionRefresh: true,
  })
  await openChimerAfterPreferenceSeed(page)
  await page.getByRole("button", { name: /^Increase minutes$/i }).click()
  for (let step = 0; step < 3; step += 1) {
    await page.getByRole("button", { name: /^Continue$/i }).click()
  }

  const aurora = await centerPremium(page, AURORA_ID)
  await accessCard(aurora).getByRole("button", { name: `Unlock ${AURORA_NAME} background` }).click()
  await page.getByRole("dialog", { name: `Unlock ${AURORA_NAME}` })
    .getByRole("button", { name: "Use free credit" })
    .click()
  await page.getByRole("checkbox", { name: /permanent, non-swappable/i }).check()
  await page.getByRole("button", { name: "Use credit", exact: true }).click()

  const selectedAurora = await centerPremium(page, AURORA_ID)
  await expect(accessCard(selectedAurora).getByRole("button", {
    name: `Selected ${AURORA_NAME} background`,
  })).toBeVisible()
  await page.getByRole("button", { name: /^Continue$/i }).click()
  await page.getByRole("button", { name: /^Start Chimer$/i }).click()
  await expect(page.getByTestId("chimer-premium-background")).toHaveAttribute(
    "data-background-id",
    AURORA_ID,
  )
  expect(fixture.getRedemptionRefreshFailures()).toBe(1)
})

test("Music selects a newly redeemed background before account ownership reloads", async ({ context, page }, testInfo) => {
  const baseURL = String(testInfo.project.use.baseURL)
  await installCommerceFixture({ context, page, baseURL, projectName: testInfo.project.name })
  await openMusicBackground(page)
  const panel = page.getByRole("dialog", { name: "Background" })
  await centerPremium(page, AURORA_ID)
  await panel.getByRole("button", { name: `Unlock ${AURORA_NAME} background` }).click()
  await page.getByRole("dialog", { name: `Unlock ${AURORA_NAME}` })
    .getByRole("button", { name: "Use free credit" })
    .click()
  await page.getByRole("checkbox", { name: /permanent, non-swappable/i }).check()
  await page.getByRole("button", { name: "Use credit", exact: true }).click()

  await expect(panel).toHaveCount(0)
  await expect(page.getByTestId("chimer-premium-background")).toHaveAttribute(
    "data-background-id",
    AURORA_ID,
  )
  await page.getByRole("button", { name: "Background", exact: true }).click()
  const ownedAurora = await centerPremium(page, AURORA_ID)
  await expect(accessCard(ownedAurora).getByRole("button", {
    name: `Selected ${AURORA_NAME} background`,
  })).toBeVisible()
})

test("zero-credit cart persists across refresh while paid actions stay unavailable", async ({ context, page }, testInfo) => {
  const baseURL = String(testInfo.project.use.baseURL)
  const fixture = await installCommerceFixture({
    context,
    page,
    baseURL,
    projectName: testInfo.project.name,
    initialSnapshot: emptySnapshot({ creditBalance: 0, cart: {
      items: [PRODUCTS[DOTTED_GLOW_ID]], reservedOrder: null,
      subtotalAmount: 100, currency: "usd", notices: [],
    } }),
  })
  await page.addInitScript(() => {
    // Insert a hidden same-name clock region at DOMContentLoaded so
    // openClockBackground proves it selects the visible clock fixture.
    document.addEventListener("DOMContentLoaded", () => {
      const duplicateStage = document.createElement("section")
      duplicateStage.setAttribute("aria-label", "Chimer clock")
      duplicateStage.setAttribute("data-browser-qa-hidden-clock-stage", "true")
      duplicateStage.hidden = true
      document.body.append(duplicateStage)
    }, { once: true })
  })
  await openClockBackground(page)
  await expect(page.getByRole("region", { name: "Chimer clock", includeHidden: true })).toHaveCount(2)
  const panel = page.getByRole("dialog", { name: "Background" })
  await centerPremium(page, DOTTED_GLOW_ID)
  await panel.getByRole("button", { name: `Unlock ${DOTTED_GLOW_NAME} background` }).click()
  const acquisition = page.getByRole("dialog", { name: `Unlock ${DOTTED_GLOW_NAME}` })
  await expect(acquisition.getByRole("button", { name: "Use free credit" })).toBeDisabled()
  await expect(acquisition.getByText(/You have 0 credits\./)).toBeVisible()
  await expect(acquisition.getByRole("button", { name: "Buy for $1" })).toBeDisabled()
  await expect(acquisition).toContainText("Background purchases are temporarily unavailable.")
  await page.keyboard.press("Escape")

  const cart = panel.getByRole("region", { name: "Account cart" })
  await expect(cart).toContainText("1 background")
  await expect(cart).toContainText(DOTTED_GLOW_NAME)
  await expect(cart.getByRole("button", { name: "Review checkout" })).toBeDisabled()
  await expect(cart).toContainText("Background purchases are temporarily unavailable.")
  expect(fixture.checkoutBodies).toHaveLength(0)
  await expect(cart).toContainText(DOTTED_GLOW_NAME)
  await page.reload({ waitUntil: "domcontentloaded" })
  await page.getByRole("button", { name: "Background", exact: true }).click()
  await expect(page.getByRole("region", { name: "Account cart" })).toContainText(DOTTED_GLOW_NAME)
})

test("cancel return reopens the originating Background panel with the account cart intact", async ({ context, page }, testInfo) => {
  const baseURL = String(testInfo.project.use.baseURL)
  await installCommerceFixture({
    context,
    page,
    baseURL,
    projectName: testInfo.project.name,
    initialSnapshot: emptySnapshot({
      creditBalance: 0,
      cart: {
        items: [PRODUCTS[AURORA_ID]],
        reservedOrder: null,
        subtotalAmount: 100,
        currency: "usd",
        notices: [],
      },
    }),
  })
  await page.addInitScript(({ key, value }) => {
    sessionStorage.setItem(key, JSON.stringify(value))
  }, {
    key: RETURN_STORAGE_KEY,
    value: { returnPath: "/clock?panel=background", backgroundIds: [AURORA_ID], orderId: "order-safe" },
  })

  await page.goto("/clock?panel=background&backgroundPurchase=cancelled", {
    waitUntil: "domcontentloaded",
  })
  const panel = page.getByRole("dialog", { name: "Background" })
  await expect(panel).toBeVisible()
  await expect(panel.getByRole("region", { name: "Account cart" })).toContainText(AURORA_NAME)
  await expect(page.getByRole("dialog", { name: "Returning to your cart..." })).toHaveCount(0)
})

test("subscriber and purchased ownership stay distinct in active Chimer", async ({ context, page }, testInfo) => {
  const baseURL = String(testInfo.project.use.baseURL)
  await installCommerceFixture({
    context,
    page,
    baseURL,
    projectName: testInfo.project.name,
    featureKeys: ["premium_backgrounds"],
    initialSnapshot: emptySnapshot({
      creditBalance: 1,
      ownedBackgroundIds: [DOTTED_GLOW_ID],
      ownerships: [{
        backgroundId: DOTTED_GLOW_ID,
        source: "purchase",
        status: "active",
        acquiredAt: "2026-07-22T12:00:00.000Z",
      }],
    }),
  })
  await startActiveChimer(page)
  await page.getByRole("button", { name: "Background", exact: true }).click()
  const panel = page.getByRole("dialog", { name: "Background" })

  const aurora = await centerPremium(page, AURORA_ID)
  await expect(accessCard(aurora)).toHaveAttribute("data-background-access-state", "included-subscription")
  await expect(accessCard(aurora)).toContainText("Included with membership")
  await page.setViewportSize({ width: 360, height: 780 })
  const responsiveAurora = await centerPremium(page, AURORA_ID)
  const responsiveCard = accessCard(responsiveAurora)
  const favorite = responsiveCard.locator("[data-carousel-favorite-action]")
  const permanentPurchase = responsiveCard.getByRole("button", {
    name: `Open permanent ownership options for ${AURORA_NAME}`,
  })
  await expect(favorite).toBeVisible()
  await expect(permanentPurchase).toBeVisible()
  const [cardBox, favoriteBox, keepBox] = await Promise.all([
    responsiveCard.boundingBox(),
    favorite.boundingBox(),
    permanentPurchase.boundingBox(),
  ])
  expect(cardBox).not.toBeNull()
  expect(favoriteBox).not.toBeNull()
  expect(keepBox).not.toBeNull()
  // At 360px, the compact ownership action and favorite must not overlap.
  expect(
    keepBox!.x + keepBox!.width <= favoriteBox!.x
    || favoriteBox!.x + favoriteBox!.width <= keepBox!.x
    || keepBox!.y + keepBox!.height <= favoriteBox!.y
    || favoriteBox!.y + favoriteBox!.height <= keepBox!.y,
  ).toBe(true)
  for (const controlBox of [favoriteBox!, keepBox!]) {
    expect(controlBox.x).toBeGreaterThanOrEqual(cardBox!.x)
    expect(controlBox.x + controlBox.width).toBeLessThanOrEqual(cardBox!.x + cardBox!.width + 1)
    expect(controlBox.y).toBeGreaterThanOrEqual(cardBox!.y)
    expect(controlBox.y + controlBox.height).toBeLessThanOrEqual(cardBox!.y + cardBox!.height + 1)
  }
  await permanentPurchase.click()
  const keep = page.getByRole("dialog", { name: `Keep ${AURORA_NAME} permanently` })
  await expect(keep).toContainText("even if you later cancel")
  await expect(keep.getByRole("button", { name: "Buy permanently for $1" })).toBeDisabled()
  await expect(keep.getByRole("link", { name: "Unlock all" })).toHaveCount(0)
  await page.keyboard.press("Escape")
  await expect(panel).toBeVisible()

  const purchased = await centerPremium(page, DOTTED_GLOW_ID)
  await expect(accessCard(purchased)).toHaveAttribute("data-background-access-state", "owned-purchase")
  await expect(accessCard(purchased)).toContainText("Purchased")
  await expect(accessCard(purchased).getByRole("img", {
    name: `${DOTTED_GLOW_NAME} is permanently owned`,
  })).toBeVisible()
  await expect(accessCard(purchased).getByRole("button", {
    name: `Open permanent ownership options for ${DOTTED_GLOW_NAME}`,
  })).toHaveCount(0)
  await accessCard(purchased).getByRole("button", { name: `Select ${DOTTED_GLOW_NAME} background` }).click()
  await expect(panel).toHaveCount(0)
  await expect(page.getByLabel("Running Chimer timer")).toBeVisible()
})

test("refunded ownership preserves independent membership selection without another acquisition", async ({ context, page }, testInfo) => {
  const fixture = await installCommerceFixture({
    context,
    page,
    baseURL: String(testInfo.project.use.baseURL),
    projectName: testInfo.project.name,
    featureKeys: ["premium_backgrounds"],
    initialSnapshot: emptySnapshot({
      ownerships: [{ backgroundId: AURORA_ID, source: "purchase", status: "refund_revoked", acquiredAt: "2026-07-22T12:00:00.000Z" }],
    }),
  })
  await startActiveChimer(page)
  await page.getByRole("button", { name: "Background", exact: true }).click()
  const panel = page.getByRole("dialog", { name: "Background" })
  const card = accessCard(await centerPremium(page, AURORA_ID))
  await expect(card).toHaveAttribute("data-background-access-state", "included-subscription")
  await expect(card).toContainText("Refund revoked")
  await expect(card.getByRole("img", { name: `${AURORA_NAME} is permanently owned` })).toHaveCount(0)
  await expect(card.getByRole("button", { name: `Open permanent ownership options for ${AURORA_NAME}` })).toHaveCount(0)
  const select = card.getByRole("button", { name: `Select ${AURORA_NAME} background` })
  await expect(select).toBeEnabled()
  await select.click()
  await expect(panel).toHaveCount(0)
  await expect(page.getByTestId("chimer-premium-background")).toHaveAttribute("data-background-id", AURORA_ID)
  await page.getByRole("button", { name: "Background", exact: true }).click()
  await expect(accessCard(await centerPremium(page, AURORA_ID)).getByRole("button", { name: `Selected ${AURORA_NAME} background` })).toBeEnabled()
  expect(fixture.snapshot.ownerships[0].status).toBe("refund_revoked")
  expect(fixture.snapshot.ownedBackgroundIds).toEqual([])
  expect(fixture.snapshot.creditBalance).toBe(2)
  expect(fixture.snapshot.cart.items).toEqual([])
  expect(fixture.checkoutBodies).toEqual([])
  // Keep review evidence even when the local list reporter drops buffer attachments.
  const screenshotPath = testInfo.outputPath("post-refund-independent-access.png")
  await page.screenshot({ path: screenshotPath, animations: "disabled" })
  await testInfo.attach("post-refund-independent-access", { path: screenshotPath, contentType: "image/png" })
})

test("returning signed-in Clock retries subscription access after a wake-time preference failure", async ({ context, page }, testInfo) => {
  const baseURL = String(testInfo.project.use.baseURL)
  const fixture = await installCommerceFixture({
    context,
    page,
    baseURL,
    projectName: testInfo.project.name,
    featureKeys: ["premium_backgrounds"],
    startPreferenceAccessUnavailable: true,
  })

  await openClockBackground(page)
  const aurora = await centerPremium(page, AURORA_ID)
  await expect(accessCard(aurora)).toHaveAttribute(
    "data-background-access-state",
    "locked-credit-available",
  )

  await expect.poll(fixture.getPreferenceAccessFailures).toBeGreaterThan(0)
  const failuresBeforeFocus = fixture.getPreferenceAccessFailures()
  await page.evaluate(() => window.dispatchEvent(new Event("focus")))
  await expect.poll(fixture.getPreferenceAccessFailures).toBeGreaterThan(failuresBeforeFocus)

  const successesBeforeWake = fixture.getPreferenceAccessSuccesses()
  fixture.restorePreferenceAccess()
  await page.evaluate(() => window.dispatchEvent(new Event("focus")))

  await expect.poll(fixture.getPreferenceAccessSuccesses).toBeGreaterThan(successesBeforeWake)
  const refreshedAurora = await centerPremium(page, AURORA_ID)
  await expect(accessCard(refreshedAurora)).toHaveAttribute(
    "data-background-access-state",
    "included-subscription",
  )
})

test("newly signed-in Clock waits for a cold subscription response without Account navigation", async ({ context, page }, testInfo) => {
  const baseURL = String(testInfo.project.use.baseURL)
  const fixture = await installCommerceFixture({
    context,
    page,
    baseURL,
    projectName: testInfo.project.name,
    featureKeys: ["premium_backgrounds"],
    // Keep the server-rendered shell database-free while the client receives
    // the same signed-in session and authoritative access contract as Production.
    installServerSessionCookie: false,
    preferenceResponseDelayMs: 2_000,
  })

  await openClockBackground(page)
  await expect.poll(fixture.getPreferenceAccessSuccesses).toBeGreaterThan(0)

  const aurora = await centerPremium(page, AURORA_ID)
  await expect(accessCard(aurora)).toHaveAttribute(
    "data-background-access-state",
    "included-subscription",
  )
})

test("newly signed-in Clock waits for a cold session response before loading subscription access", async ({ context, page }, testInfo) => {
  const baseURL = String(testInfo.project.use.baseURL)
  const fixture = await installCommerceFixture({
    context,
    page,
    baseURL,
    projectName: testInfo.project.name,
    featureKeys: ["premium_backgrounds"],
    installServerSessionCookie: false,
    sessionResponseDelayMs: 2_000,
  })

  await openClockBackground(page)
  await expect.poll(fixture.getPreferenceAccessSuccesses).toBeGreaterThan(0)
  expect(fixture.getSessionResponseCompletions()).toBeGreaterThan(0)
  expect(fixture.getPreferenceRequestsBeforeSessionCompletion()).toBe(0)

  const aurora = await centerPremium(page, AURORA_ID)
  await expect(accessCard(aurora)).toHaveAttribute(
    "data-background-access-state",
    "included-subscription",
  )
})

test("Music visualizer keeps the shared account cart through minimize and restore", async ({ context, page }, testInfo) => {
  const baseURL = String(testInfo.project.use.baseURL)
  await installCommerceFixture({
    context,
    page,
    baseURL,
    projectName: testInfo.project.name,
    initialSnapshot: emptySnapshot({ creditBalance: 0, cart: {
      items: [PRODUCTS[AURORA_ID]], reservedOrder: null,
      subtotalAmount: 100, currency: "usd", notices: [],
    } }),
  })
  await page.addInitScript(() => {
    localStorage.setItem("massagelab-atmosphere-v2", JSON.stringify({
      version: 2,
      favorites: ["tone-proof-drone"],
      recentStations: [],
      volume: 0.4,
      miniPlayerCollapsed: false,
      visualizer: { backgroundId: null, showClock: false },
      migrations: { legacyMusicBackground: true },
    }))
  })

  await page.goto("/music", { waitUntil: "domcontentloaded" })
  await expect(page.getByRole("region", { name: "Atmosphere audio stations" }))
    .toHaveAttribute("data-music-storage-status", "available")
  await centerCarouselItem(page, "mlab-proof-drone", "Next station")
  await page.getByRole("button", { name: /^Play Drone$/i }).click()
  const playerToolbar = page.getByTestId("music-player-toolbar")
  await expect(playerToolbar).toBeVisible({ timeout: 30_000 })
  await playerToolbar.getByRole("link", { name: /^Background$/i }).click()
  await expect(page).toHaveURL(/\/clock\?[^#]*source=music/)
  await expect(page.getByLabel("Music visualizer")).toBeVisible()

  const panel = page.getByRole("dialog", { name: "Background" })
  await expect(panel).toBeVisible()
  await centerPremium(page, AURORA_ID)
  await panel.getByRole("button", { name: `Unlock ${AURORA_NAME} background` }).click()
  const acquisition = page.getByRole("dialog", { name: `Unlock ${AURORA_NAME}` })
  await expect(acquisition.getByRole("button", { name: "Buy for $1" })).toBeDisabled()
  await expect(acquisition).toContainText("Background purchases are temporarily unavailable.")
  await page.keyboard.press("Escape")
  await expect(panel.getByRole("region", { name: "Account cart" })).toContainText(AURORA_NAME)

  await panel.getByRole("button", { name: "Close Background panel" }).click()
  await page.getByRole("button", { name: /^Minimize visualizer$/i }).last().click()
  await expect(page).toHaveURL(/\/music$/)
  await expect(page.locator("[data-commerce-cart-trigger]:visible"))
    .toHaveAccessibleName(expectedSignedInCartTriggerName)

  await page.getByTestId("music-player-toolbar").getByRole("link", { name: /^Background$/i }).click()
  await expect(page).toHaveURL(/\/clock\?[^#]*source=music/)
  const restoredPanel = page.getByRole("dialog", { name: "Background" })
  await expect(restoredPanel.getByRole("region", { name: "Account cart" })).toContainText(AURORA_NAME)
})

test("global account cart appears after explicit cart intent and stays hidden on Calendar", async ({ context, page }, testInfo) => {
  const baseURL = String(testInfo.project.use.baseURL)
  const initialAppSettings = {
    appBarPosition: "bottom",
    sidebarPosition: "left",
    sidebarTriggerPosition: "bottom",
    themeMode: "dark",
  }
  const fixture = await installCommerceFixture({
    context,
    page,
    baseURL,
    projectName: testInfo.project.name,
    initialSnapshot: emptySnapshot({
      cart: {
        items: [PRODUCTS[AURORA_ID]],
        reservedOrder: null,
        subtotalAmount: 100,
        currency: "usd",
        notices: [],
      },
    }),
  })
  await fixture.setAppSettings(initialAppSettings)
  await page.goto("/music", { waitUntil: "domcontentloaded" })
  await expect(page.locator(".ml-app-shell"))
    .toHaveAttribute("data-app-bar-position", "bottom")
  await expect(page.getByRole("region", { name: "Atmosphere audio stations" }))
    .toHaveAttribute("data-music-storage-status", "available")
  const trigger = page.locator("[data-commerce-cart-trigger]:visible")
  await expect(trigger).toHaveCount(0)
  for (const settleDelayMs of [0, 100, 250]) {
    if (settleDelayMs > 0) await page.waitForTimeout(settleDelayMs)
    expect(fixture.getSnapshotReads()).toBe(0)
  }

  await page.goto("/music?commerceCart=open", { waitUntil: "domcontentloaded" })
  const cartDialog = page.getByRole("dialog", { name: "Account cart" })
  await expect(cartDialog).toContainText(AURORA_NAME)
  await expect(page).toHaveURL(/\/music$/)
  await page.keyboard.press("Escape")
  await expect(cartDialog).toHaveCount(0)
  await expect(trigger).toHaveAccessibleName(expectedSignedInCartTriggerName)
  const badge = trigger.locator('span[aria-hidden="true"]')
  // Require both the cart count and nonzero painted geometry after each hydration.
  const expectBadgeToPaint = async () => {
    await expect(badge).toHaveText("1")
    await expect.poll(async () => badge.evaluate((element) => {
      const bounds = element.getBoundingClientRect()
      const styles = getComputedStyle(element)
      return bounds.width >= 20
        && bounds.height >= 20
        && Number.parseFloat(styles.opacity) > 0
        && styles.visibility === "visible"
    }), { message: "the account-cart count badge paints at full size" }).toBe(true)
  }
  await expectBadgeToPaint()

  await fixture.setAppSettings({ appBarPosition: "top" })
  await page.goto("/music?commerceCart=open", { waitUntil: "domcontentloaded" })
  await expect(cartDialog).toContainText(AURORA_NAME)
  await page.keyboard.press("Escape")
  await expect(page.locator(".ml-app-shell"))
    .toHaveAttribute("data-app-bar-position", "top")
  await expectBadgeToPaint()

  await page.evaluate(() => {
    window.history.pushState({}, "", "/calendar")
  })
  await expect(trigger).toHaveCount(0)
})

/** Enables the isolated Clock purchase UI while leaving all real providers inert. */
async function enableFixtureClockPurchases(page: Page, baseURL: string, user: { id: string; email: string }) {
  const entry = new URL("/clock?panel=background", baseURL).href
  await page.route(entry, async (route) => {
    if (route.request().resourceType() !== "document") return route.fallback()
    const response = await route.fetch()
    const document = await response.text()
    const signedInDocument = isBrowserQaDatabaseTargetAuthorized(process.env)
      ? document : projectDatabaseFreeAccountBootstrap(document, { user })
    const readiness = String.raw`\"backgroundPurchasesAvailable\":false`
    expect(signedInDocument.split(readiness)).toHaveLength(2)
    await route.fulfill({
      response, body: signedInDocument.replace(readiness, String.raw`\"backgroundPurchasesAvailable\":true`),
    })
  }, { times: 1 })
}

test("Clock keeps fullscreen trial unavailable while adding the background to the cart", async ({ context, page }, testInfo) => {
  const baseURL = String(testInfo.project.use.baseURL)
  const fixture = await installCommerceFixture({ context, page, baseURL, projectName: testInfo.project.name })
  await enableFixtureClockPurchases(page, baseURL, fixture.sessionIdentity)

  let releaseCart!: () => void
  const held = new Promise<void>((resolve) => { releaseCart = resolve })
  await page.route("**/api/background-commerce/cart", async (route) => {
    if (route.request().method() === "POST") await held
    return route.fallback()
  })
  await openClockBackground(page, "/clock?panel=background")
  const panel = page.getByRole("dialog", { name: "Background", exact: true })
  await centerPremium(page, AURORA_ID)
  await panel.getByRole("button", { name: `Unlock ${AURORA_NAME} background` }).click()
  const acquisition = page.getByRole("dialog", { name: `Unlock ${AURORA_NAME}` })
  const buy = acquisition.getByRole("button", { name: "Buy for $1", exact: true })
  const tryBackground = acquisition.getByRole("button", { name: "Try fullscreen preview" })
  await expect(tryBackground).toBeEnabled()
  const pendingPurchase = page.waitForRequest((request) =>
    new URL(request.url()).pathname === "/api/background-commerce/cart" && request.method() === "POST")

  try {
    await buy.click()
    await pendingPurchase
    await expect(buy).toBeDisabled()
    await expect(tryBackground).toBeDisabled()
  } finally {
    releaseCart()
  }

  await expect(acquisition).toHaveCount(0)
  await expect(panel.getByRole("region", { name: "Account cart" })).toContainText(AURORA_NAME)
  expect(fixture.snapshot.cart.items.map((item) => item.productKey)).toEqual([AURORA_ID])
  expect(fixture.snapshot.ownedBackgroundIds).toEqual([])
})

test("Clock credit preview retains the selected background when ownership refreshes", async ({ context, page }, testInfo) => {
  test.setTimeout(90_000)
  const pauseClock = await installControlledTrialClock(page)
  const baseURL = String(testInfo.project.use.baseURL)
  const fixture = await installCommerceFixture({
    context,
    page,
    baseURL,
    projectName: testInfo.project.name,
    initialSnapshot: emptySnapshot({
      ownedBackgroundIds: [DOTTED_GLOW_ID],
      ownerships: [{
        backgroundId: DOTTED_GLOW_ID,
        source: "purchase",
        status: "active",
        acquiredAt: "2026-07-22T12:00:00.000Z",
      }],
    }),
  })
  await enableFixtureClockPurchases(page, baseURL, fixture.sessionIdentity)
  await openClockBackground(page, "/clock?panel=background")
  const panel = page.getByRole("dialog", { name: "Background", exact: true })
  const shimmer = accessCard(await centerPremium(page, DOTTED_GLOW_ID))
  await shimmer.getByRole("button", { name: `Select ${DOTTED_GLOW_NAME} background` }).click()
  const clockBackground = page.getByTestId("chimer-premium-background")
  await expect(clockBackground).toHaveAttribute("data-background-id", DOTTED_GLOW_ID)
  await page.locator("[data-immersive-shell]:visible").getByRole("button", { name: "Background", exact: true }).click()
  const equalizer = accessCard(await centerPremium(page, EQUALIZER_ID))
  await equalizer.getByRole("button", { name: `Unlock ${EQUALIZER_NAME} background` }).click()
  const acquisition = page.getByRole("dialog", { name: `Unlock ${EQUALIZER_NAME}` })
  await acquisition.getByRole("button", { name: "Use free credit" }).click()
  const credit = page.getByRole("dialog", { name: `Keep ${EQUALIZER_NAME} permanently` })
  await pauseClock()
  await credit.getByRole("button", { name: "Try fullscreen preview" }).click()

  const preview = page.getByRole("dialog", { name: `Preview ${EQUALIZER_NAME}` })
  const end = preview.getByRole("button", { name: "End preview" })
  await expect(end).toBeFocused()
  await expect(preview.getByRole("timer", { name: "Current time" })).toBeVisible()
  await pollTrialWithClock(page, () => preview.getByRole("status").textContent()).toBe("Preview playing")
  const firstPlayingAt = await page.evaluate(() => Date.now())
  await page.clock.fastForward(10_000)

  fixture.snapshot.ownedBackgroundIds.push(EQUALIZER_ID)
  fixture.snapshot.ownerships.push({
    backgroundId: EQUALIZER_ID,
    source: "purchase",
    status: "active",
    acquiredAt: "2026-07-22T12:01:00.000Z",
  })
  const refreshed = page.waitForResponse((response) =>
    new URL(response.url()).pathname === "/api/background-commerce/state" && response.ok())
  await page.evaluate(() => window.dispatchEvent(new Event("focus")))
  await refreshed
  // The hidden picker still receives account state while the temporary scene is open.
  const coveredTray = page.locator('section[aria-label="Background carousel"]').getByTestId("background-carousel-controls")
  await expect(coveredTray).toHaveAttribute("data-background-access-state", "owned-purchase")
  await expect(coveredTray.locator('button[data-background-tray-action="primary"]'))
    .toHaveAttribute("aria-label", `Select ${EQUALIZER_NAME} background`)
  await expect(preview).toBeVisible()
  await expect(end).toBeFocused()
  // The polling clock advances in 50 ms steps. Bracket the first ready deadline
  // with more than one step of margin on each side.
  await page.clock.fastForward(await page.evaluate((ready) => ready + 29_800 - Date.now(), firstPlayingAt))
  await expect(preview).toBeVisible()
  await page.clock.fastForward(400)
  await expect(preview).toHaveCount(0)
  await expect(credit).toHaveCount(0)
  await expect(panel).toHaveCount(0)
  await expect(clockBackground).toHaveAttribute("data-background-id", DOTTED_GLOW_ID)
  expect(fixture.snapshot.creditBalance).toBe(2)
  expect(fixture.checkoutBodies).toEqual([])
})

test("Clock asks for new consent after a reserved checkout expires", async ({ context, page }, testInfo) => {
  const baseURL = String(testInfo.project.use.baseURL)
  const frozen = { items: [PRODUCTS[EQUALIZER_ID]], currency: "usd" as const, subtotalAmount: 100 }
  const live = { items: [...frozen.items, PRODUCTS[DOTTED_GLOW_ID]], currency: "usd" as const, subtotalAmount: 200 }
  const orderId = "expired-clock-reservation"
  const fixture = await installCommerceFixture({
    context, page, baseURL, projectName: testInfo.project.name,
    initialSnapshot: emptySnapshot({
      creditBalance: 0,
      cart: {
        ...live, notices: [],
        reservedOrder: { orderId, expiresAt: "2099-01-01T00:00:00.000Z", reviewedCart: frozen },
      },
    }),
  })
  await enableFixtureClockPurchases(page, baseURL, fixture.sessionIdentity)
  const submittedScopes: string[] = []
  await page.route("**/api/background-commerce/checkout", async (route) => {
    submittedScopes.push(route.request().postDataJSON().reviewedCartScope)
    if (submittedScopes.length === 1) {
      fixture.snapshot.cart.reservedOrder = null
      await route.fulfill({ status: 409, json: { error: "STALE_CONCURRENCY" } })
      return
    }
    await route.fulfill({ status: 503, json: { error: "TAX_NOT_READY" } })
  })

  await openClockBackground(page, "/clock?panel=background")
  const cart = page.getByRole("dialog", { name: "Background" }).getByRole("region", { name: "Account cart" })
  await cart.getByRole("button", { name: "Return to checkout" }).click()
  const review = page.getByRole("dialog", { name: "Review checkout" })
  const consent = review.getByRole("checkbox", { name: /accept the current Digital Purchases/i })
  const continueToCheckout = review.getByRole("button", { name: "Continue to Checkout" })
  await expect(review.getByText(EQUALIZER_NAME, { exact: true })).toBeVisible()
  await expect(review.getByText(DOTTED_GLOW_NAME, { exact: true })).toHaveCount(0)
  const subtotal = review.getByText("Subtotal", { exact: true }).locator("..")
  await expect(subtotal.getByText("$1.00", { exact: true })).toBeVisible()
  await consent.check()
  await continueToCheckout.click()
  await expect(review.getByText("Your cart changed. Please try again.")).toBeVisible()
  await expect(review.getByText(EQUALIZER_NAME, { exact: true })).toBeVisible()
  await expect(review.getByText(DOTTED_GLOW_NAME, { exact: true })).toBeVisible()
  await expect(subtotal.getByText("$2.00", { exact: true })).toBeVisible()
  await expect(consent).not.toBeChecked()
  await expect(continueToCheckout).toBeDisabled()
  expect(submittedScopes).toEqual([reviewedBackgroundCartScope(frozen, orderId)])
  // Check the serialized reservation field independently of the scope encoder.
  expect(JSON.parse(submittedScopes[0])[4]).toBe(orderId)
  await consent.check()
  await continueToCheckout.click()
  await expect.poll(() => submittedScopes).toEqual([
    reviewedBackgroundCartScope(frozen, orderId),
    reviewedBackgroundCartScope(live),
  ])
  expect(JSON.parse(submittedScopes[1])).toHaveLength(4)
})

test("Clock waits for verified checkout and keeps the purchase usable after membership ends", async ({ context, page }, testInfo) => {
  test.setTimeout(90_000)
  const baseURL = String(testInfo.project.use.baseURL)
  const checkoutOrder = { id: "order-safe", status: "AWAITING_PAYMENT", returnPath: "/clock", accessReady: false }
  const fixture = await installCommerceFixture({
    context,
    page,
    baseURL,
    projectName: testInfo.project.name,
    featureKeys: ["premium_backgrounds"],
    initialSnapshot: emptySnapshot({ creditBalance: 0 }),
    checkoutOrder,
  })
  await enableFixtureClockPurchases(page, baseURL, fixture.sessionIdentity)
  let reachedCheckout = false
  await page.route((url) => url.hostname === "checkout.stripe.com", async (route) => {
    expect(route.request().url()).toBe(FIXTURE_CHECKOUT_URL)
    reachedCheckout = true
    await route.fulfill({
      status: 303,
      headers: { Location: new URL(`/account?backgroundPurchase=success&orderId=${checkoutOrder.id}`, baseURL).href },
    })
  })
  await openClockBackground(page, "/clock?panel=background")
  const included = accessCard(await centerPremium(page, EQUALIZER_ID))
  await expect(included.getByText("Included with membership")).toBeVisible()
  await included.getByRole("button", {
    name: `Open permanent ownership options for ${EQUALIZER_NAME}`,
  }).click()
  const acquisition = page.getByRole("dialog", { name: `Keep ${EQUALIZER_NAME} permanently` })
  await expect(acquisition.getByText(/Equalizer’s fallback animation repeatedly stalled/)).toBeVisible()
  await acquisition.getByRole("button", { name: "Buy permanently for $1" }).click()
  const cart = page.getByRole("dialog", { name: "Background" }).getByRole("region", { name: "Account cart" })
  await expect(cart).toContainText(EQUALIZER_NAME)
  await expect(cart.getByRole("button", { name: "Review collection" })).toHaveCount(0)
  await cart.getByRole("button", { name: "Review checkout" }).click()
  const review = page.getByRole("dialog", { name: "Review checkout" })
  await expect(review.getByText(/Equalizer’s fallback animation repeatedly stalled/)).toBeVisible()
  await expect(review.getByText("You can still buy for another device.")).toBeVisible()
  const continueToCheckout = review.getByRole("button", { name: "Continue to Checkout" })
  await expect(continueToCheckout).toBeDisabled()
  const tryBackground = review.getByRole("button", { name: `Try ${EQUALIZER_NAME} fullscreen preview` })
  await tryBackground.click()
  const preview = page.getByRole("dialog", { name: `Preview ${EQUALIZER_NAME}` })
  await expect(preview.getByRole("status")).toHaveText("Preview playing")
  await preview.getByRole("button", { name: "End preview" }).click()
  await expect(tryBackground).toBeFocused()
  expect(fixture.snapshot.cart.items.map((item) => item.productKey)).toEqual([EQUALIZER_ID])
  expect(fixture.snapshot.creditBalance).toBe(0)
  expect(fixture.snapshot.ownedBackgroundIds).toEqual([])
  expect(fixture.checkoutBodies).toEqual([])
  await review.getByRole("checkbox", { name: /accept the current Digital Purchases/i }).check()
  await continueToCheckout.click()
  await expect(page).toHaveURL(/\/account\?backgroundPurchase=success&orderId=order-safe$/)
  expect(reachedCheckout).toBe(true)
  expect(fixture.checkoutBodies).toEqual([{
    acceptedLegalDocuments: [
      "terms:2026-09-legal-v3",
      "privacy:2026-09-legal-v3",
      "digital-purchases-refunds:2026-09-digital-purchases-v3",
    ],
    combinedConsentAccepted: true,
    purchaseCountry: "US",
    returnPath: "/clock?panel=background",
    reviewedCartScope: reviewedBackgroundCartScope({
      items: [PRODUCTS[EQUALIZER_ID]], currency: "usd", subtotalAmount: 100,
    }),
  }])
  expect(await page.evaluate((key) => JSON.parse(sessionStorage.getItem(key) ?? "null"), RETURN_STORAGE_KEY)).toMatchObject({
    orderId: checkoutOrder.id,
    returnPath: "/clock?panel=background",
  })
  const returnDialog = page.getByRole("dialog", { name: "Confirming purchase..." })
  await expect(returnDialog).toBeVisible()
  await expect(returnDialog).toContainText("Access appears only after server confirmation.")
  // Advance the synthetic server response only after observing the pending state.
  fixture.snapshot.ownedBackgroundIds.push(EQUALIZER_ID)
  fixture.snapshot.ownerships.push({
    backgroundId: EQUALIZER_ID,
    source: "purchase",
    status: "active",
    acquiredAt: "2026-07-22T12:00:00.000Z",
  })
  fixture.snapshot.cart.items = []
  fixture.snapshot.cart.reservedOrder = null
  recalculateCart(fixture.snapshot)
  checkoutOrder.status = "PAID"
  checkoutOrder.accessReady = true
  await expect(page).toHaveURL(/\/clock\?panel=background&backgroundPurchase=success&orderId=order-safe$/, { timeout: 15_000 })
  expect(page.url()).not.toMatch(/session_id|payment_intent|charge|dispute/i)
  await openClockBackground(page, "/clock?panel=background")
  const ownedWhileSubscribed = accessCard(await centerPremium(page, EQUALIZER_ID))
  await expect(ownedWhileSubscribed).toHaveAttribute("data-background-access-state", "owned-purchase")
  await expect(ownedWhileSubscribed).toContainText("Purchased")

  fixture.endMembership()
  await openClockBackground(page, "/clock?panel=background")
  const nowLocked = accessCard(await centerPremium(page, DOTTED_GLOW_ID))
  await expect(nowLocked.getByText("Locked · no credit", { exact: true })).toBeVisible()
  const owned = accessCard(await centerPremium(page, EQUALIZER_ID))
  await expect(owned.getByRole("img", { name: `${EQUALIZER_NAME} is permanently owned` })).toBeVisible()
  await owned.getByRole("button", { name: new RegExp(`^Select(?:ed)? ${EQUALIZER_NAME} background$`) }).click()
  await expect(page.getByTestId("chimer-premium-background")).toHaveAttribute("data-background-id", EQUALIZER_ID)

  await openMusicBackground(page)
  const ownedInMusic = accessCard(await centerPremium(page, EQUALIZER_ID))
  await expect(ownedInMusic).toHaveAttribute("data-background-access-state", "owned-purchase")
  await ownedInMusic.getByRole("button", { name: new RegExp(`^Select(?:ed)? ${EQUALIZER_NAME} background$`) }).click()
  await expect(page.getByTestId("chimer-premium-background")).toHaveAttribute("data-background-id", EQUALIZER_ID)
})

test("Clock reviews the exact permanent background collection before requesting payment", async ({ context, page }, testInfo) => {
  test.setTimeout(90_000)
  const baseURL = String(testInfo.project.use.baseURL)
  const revision = "a".repeat(64)
  const offeredBackgrounds = [
    { id: EQUALIZER_ID, label: EQUALIZER_NAME },
    { id: BUBBLES_ID, label: BUBBLES_NAME },
    { id: DOTTED_GLOW_ID, label: DOTTED_GLOW_NAME },
    { id: "massage-lab-floating-lines", label: "Arc Currant" },
    { id: "massage-lab-hole", label: "Descent" },
    { id: "massage-lab-3d-globe", label: "Pale Blue Dot" },
    { id: "massage-lab-faulty-terminal", label: "Scanline" },
    { id: "massage-lab-pixel-blast", label: "Nomad" },
    { id: "massage-lab-sparkles", label: "Fireflies" },
    { id: "massage-lab-twisted-cubes", label: "Hypercube" },
    { id: "massage-lab-prismatic-burst", label: "Kaleidoscope Rays" },
    { id: "massage-lab-galaxy", label: "Constellations" },
    { id: "massage-lab-aerial-rays", label: "Skybreak" },
    { id: "massage-lab-hex-grid", label: "Hex grid" },
    { id: "massage-lab-dna", label: "DNA" },
    { id: "massage-lab-photon-beam", label: "Convergence" },
    { id: "massage-lab-background-lines", label: "Signal Comets" },
  ]
  const fixture = await installCommerceFixture({
    context,
    page,
    baseURL,
    projectName: testInfo.project.name,
    initialSnapshot: emptySnapshot({
      collectionOffer: {
        revision,
        unitAmount: 1250,
        currency: "usd",
        backgrounds: offeredBackgrounds,
      },
    }),
  })
  await page.route((url) => url.origin === new URL(baseURL).origin && url.pathname === "/clock", async (route) => {
    if (route.request().resourceType() !== "document") return route.fallback()
    const response = await route.fetch()
    const document = await response.text()
    const signedInDocument = isBrowserQaDatabaseTargetAuthorized(process.env)
      ? document : projectDatabaseFreeAccountBootstrap(document, { user: fixture.sessionIdentity })
    await route.fulfill({
      response,
      body: signedInDocument.replace(String.raw`\"backgroundPurchasesAvailable\":false`, String.raw`\"backgroundPurchasesAvailable\":true`),
    })
  })

  await openClockBackground(page, "/clock?panel=background")
  const cart = page.getByRole("dialog", { name: "Background" }).getByRole("region", { name: "Account cart" })
  await cart.getByRole("button", { name: "Review collection" }).click()
  const review = page.getByRole("dialog", { name: "Review permanent background collection" })
  const included = review.getByRole("list", { name: "Backgrounds in checkout" }).getByRole("listitem")
  await expect(included).toHaveCount(offeredBackgrounds.length)
  await expect(included.locator(":scope > span")).toHaveText(offeredBackgrounds.map(({ label }) => label))
  const limitations = review.getByRole("region", { name: "Observed Android limitations" })
  await expect(limitations).toContainText("Equalizer’s fallback animation repeatedly stalled in short fullscreen web Clock tests")
  await expect(limitations).toContainText("Bubbles showed gaps when using CSS for customized settings or as the WebGL fallback")
  await expect(limitations.getByText(/Bubbles showed gaps/)).toContainText("An earlier sustained test of its default CSS settings also fell below the smooth-motion target on the Moto X Pure Edition")
  await expect(limitations.getByText(/Bubbles showed gaps/)).toContainText("In a separate 20-minute fullscreen landscape test using default WebGL settings, a fan, and a powered USB hub, Bubbles averaged about 54 compositor presentations per second in the ending sample")
  await expect(limitations).toContainText("Arc Currant averaged about 10 compositor presentations per second at its default settings")
  await expect(limitations.getByText(/Arc Currant averaged about 10 compositor presentations per second/)).toContainText("about 60 compositor presentations per second near the end of separate 20-minute fullscreen portrait and landscape tests at default settings")
  await expect(limitations.getByText(/Descent’s Canvas fallback showed gaps/)).toContainText("the updated installed Canvas fallback averaged 35–36 compositor presentations per second")
  await expect(limitations.getByText(/Hypercube showed uneven motion at default settings/)).toContainText("23–25 displayed frames per second")
  await expect(limitations.getByText(/Kaleidoscope Rays averaged about 3 compositor presentations per second/)).toContainText("Moto X Pure Edition (Android 7, Chrome 119)")
  await expectStockNote8KaleidoscopeGuidance(limitations.getByText(/Kaleidoscope Rays averaged about 3 compositor presentations per second/))
  await expect(limitations.getByText(/Kaleidoscope Rays averaged about 3 compositor presentations per second/)).toContainText("a slight hitch when the digits changed")
  await expect(limitations.getByText(/Kaleidoscope Rays averaged about 3 compositor presentations per second/)).toContainText("about 31 distinct background frames per second after 20 minutes in fullscreen landscape with 64 rays, distortion 50, intensity 5, Rotate 3D, speed 0.5 and the orange, blue, pink and navy palette")
  await expect(limitations.getByText(/Kaleidoscope Rays averaged about 3 compositor presentations per second/)).toContainText("Lighten blending and a 796 × 384 CSS-pixel viewport at DPR 3.75")
  await expect(limitations.getByText(/Kaleidoscope Rays averaged about 3 compositor presentations per second/)).toContainText("with the original renderer in Previous Tools Clock on the Galaxy Note 8 (Android 9, WebView 119) averaged about 6 compositor presentations per second")
  await expect(limitations.getByText(/Kaleidoscope Rays averaged about 3 compositor presentations per second/)).toContainText("With the dispersed Screen renderer, 64 rays, distortion 50, intensity 5, Rotate 3D, speed 0.5 and the orange, blue, pink and navy palette, the Note 8 averaged about 57 compositor presentations and 60 distinct background updates per second")
  await expect(limitations.getByText(/Kaleidoscope Rays averaged about 3 compositor presentations per second/)).toContainText("WebView 119.0.6045.67, Motion On, default 12-hour digital digits with seconds hidden, and an 846 × 412 CSS-pixel fullscreen landscape viewport at DPR 3.5.")
  await expect(limitations.getByText(/Constellations averaged about 6 compositor presentations per second/)).toContainText("Moto X Pure Edition (Android 7, Chrome 119)")
  await expect(limitations.getByText(/Constellations averaged about 6 compositor presentations per second/)).toContainText("a fan and a powered USB hub, Constellations drew about 33 distinct background updates per second near the end of a 20-minute fullscreen landscape test")
  await expect(limitations.getByText(/Constellations averaged about 6 compositor presentations per second/)).toContainText("Galaxy Note 8 (Android 9, WebView 119), the original renderer averaged about 12 frames per second with default settings and Motion On")
  await expect(limitations.getByText(/Constellations averaged about 6 compositor presentations per second/)).toContainText("With WebView 119.0.6045.67 and an 846 × 412 Clock viewport, the updated renderer drew 33 distinct background frames per second near the end of a 20-minute fullscreen landscape test with the same settings.")
  await expect(limitations.getByText(/Constellations averaged about 6 compositor presentations per second/)).toContainText("Galaxy S22 Ultra (Android 16, installed Clock) with WebView 158.0.8127.92, the updated renderer averaged 52 compositor presentations per second")
  await expect(limitations.getByText(/Constellations averaged about 6 compositor presentations per second/)).toContainText("can return to the original renderer if graphics rendering is interrupted again after recovery")
  await expect(limitations.getByText(/Skybreak averaged about 25 compositor presentations per second/)).toContainText("Galaxy Note 8 (Android 9, WebView 119)")
  await expect(limitations.getByText(/Skybreak averaged about 25 compositor presentations per second/)).toContainText("43 compositor presentations per second near the end of a separate 20-minute fullscreen landscape test with Motion On, the default ray controls, a purple backdrop (#27113E), and light blue rays (#79E5FA). That test ran with WebView 119.0.6045.67 at an 846 × 412 CSS-pixel viewport at DPR 3.5.")
  const paleBlueDotObservation = limitations.getByText(/Pale Blue Dot showed a dark globe at default settings/)
  await expect(paleBlueDotObservation).toContainText("The time remained readable in those tests.")
  await expect(paleBlueDotObservation).toContainText("Chrome closed during a later fullscreen test while the animation was paused.")
  const scanlineObservation = limitations.getByText(/With Scanline at default settings, the screen appeared black/)
  await expect(scanlineObservation).toContainText("Chrome also closed during a later fullscreen test.")
  await expect(scanlineObservation).toContainText("The cause is still unknown.")
  const nomadObservation = limitations.getByText(/Nomad showed no visible motion at default settings/)
  await expect(nomadObservation).toContainText("Moto X Pure Edition (Android 7, Chrome 119)")
  await expect(nomadObservation).toContainText("Chrome closed during later fullscreen tests before sustained motion could be verified.")
  const firefliesObservation = limitations.getByText(/Fireflies averaged 29.5 background updates per second/)
  await expect(firefliesObservation).toContainText("the installed Clock on the Galaxy Note 8 (Android 9, WebView 119)")
  await expect(firefliesObservation).toContainText("about 45 compositor presentations per second in the ending sample of a 20-minute fullscreen landscape test")
  await expect(firefliesObservation).toContainText("stock Clock appearance with 12-hour digital digits and seconds hidden, at an 846 × 412 CSS-pixel viewport at DPR 3.5")
  await expect(firefliesObservation).toContainText("Galaxy S22 Ultra (Android 16, installed Clock) with WebView 158.0.8127.92")
  await expect(firefliesObservation).toContainText("about 59 compositor presentations per second at all five checkpoints in a 20-minute fullscreen landscape test at 60 Hz, at an 823 × 384 CSS-pixel viewport at DPR 3.75")
  const hexGridObservation = limitations.getByText(/Hex grid’s updated renderer averaged about 58 compositor presentations per second/)
  await expect(hexGridObservation).toContainText("Both used the original colors and Motion On")
  await expect(hexGridObservation).toContainText("the original renderer averaged about 19 and 4 frames per second at those settings")
  await expect(limitations.getByText(/DNA showed uneven motion with its original renderer/)).toContainText("Galaxy Note 8 (Android 9, Chrome 119)")
  await expect(limitations.getByText(/DNA showed uneven motion with its original renderer/)).toContainText("about 57 presentations per second in a separate opening test and about 59 at the end of a 20-minute fullscreen landscape test")
  await expect(limitations.getByText(/DNA showed uneven motion with its original renderer/)).toContainText("Moto X Pure Edition (Android 7, Chrome 119), the updated renderer at default settings averaged about 60 compositor presentations per second in the ending sample")
  await expect(limitations.getByText(/Convergence showed long pauses with alternate colors/)).toContainText("Galaxy Note 8 (Android 9, WebView 119)")
  await expect(limitations.getByText(/Convergence showed long pauses with alternate colors/)).toContainText("updated animation drew 33 distinct background frames per second")
  await expect(limitations.getByText(/Convergence showed long pauses with alternate colors/)).toContainText("Previous Tools uses 12 lines, eight signals, bloom strength 1 and radius 0.35 with the Source palette")
  await expect(limitations.getByText(/Convergence showed long pauses with alternate colors/)).toContainText("If any is lower, the renderer uses the saved values for all four controls.")
  await expect(limitations.getByText(/Convergence showed long pauses with alternate colors/)).toContainText("Saved settings remain available on other setups.")
  await expect(limitations).toContainText("Signal Comets moved unevenly with long gaps at default settings")
  const signalCometsObservation = limitations.getByText(/Signal Comets moved unevenly with long gaps/)
  await expect(signalCometsObservation).toContainText("23 compositor presentations per second near the end of a 20-minute fullscreen portrait test with alternate colors")
  await expect(signalCometsObservation).toContainText("50 compositor presentations per second near the end of a 20-minute ordinary Clock test in fullscreen landscape at default settings.")
  await expect(signalCometsObservation).toContainText("Chrome closed when opening the default live fullscreen preview on that Moto X.")
  await expect(signalCometsObservation).toContainText("57 compositor presentations per second in the same installed profile")
  await expect(signalCometsObservation).toContainText("56 compositor presentations per second")
  await expect(limitations).not.toContainText(DOTTED_GLOW_NAME)
  await expect(review.getByText("You can still buy for another device.")).toBeVisible()
  await review.getByRole("button", { name: `Try ${DOTTED_GLOW_NAME} fullscreen preview` }).click()
  const preview = page.getByRole("dialog", { name: `Preview ${DOTTED_GLOW_NAME}` })
  const spacing = preview.getByRole("slider", { name: "Dot spacing" })
  await expect(spacing).toHaveAttribute("aria-valuenow", "14")
  await preview.getByRole("button", { name: "Sparse dots" }).click()
  await expect(spacing).toHaveAttribute("aria-valuenow", "24")
  await preview.getByRole("button", { name: "End preview" }).click()
  await expect(review.getByRole("button", { name: `Try ${DOTTED_GLOW_NAME} fullscreen preview` })).toBeFocused()
  expect(fixture.snapshot.creditBalance).toBe(2)
  expect(fixture.snapshot.ownedBackgroundIds).toEqual([])
  expect(fixture.snapshot.cart.items).toEqual([])
  await expect(review.getByText("$12.50", { exact: true })).toBeVisible()
  await expect(review.getByRole("button", { name: "Continue to Checkout" })).toBeDisabled()
  expect(fixture.checkoutBodies).toHaveLength(0)
  await review.getByRole("checkbox", { name: /accept the current Digital Purchases/i }).check()
  await review.getByRole("button", { name: "Continue to Checkout" }).click()
  await expect.poll(() => fixture.checkoutBodies.length).toBe(1)
  expect(fixture.checkoutBodies[0]).toMatchObject({ collectionOfferRevision: revision, combinedConsentAccepted: true })
  expect(fixture.checkoutBodies[0]).not.toHaveProperty("unitAmount")
})

for (const {id,label} of [
  {id:"massage-lab-faulty-terminal",label:"Scanline"},
  {id:"massage-lab-lightning",label:"Electric Storm"},
  {id:"massage-lab-liquid-ether",label:"Fluid Infusion"},
]) {
  test(`Clock trial starts ${label} with WebGL 2 unavailable`, async ({page}) => {
    test.setTimeout(60_000)
    await page.setViewportSize({width:412,height:742})
    await page.addInitScript(() => {
      const original = HTMLCanvasElement.prototype.getContext
      HTMLCanvasElement.prototype.getContext = function(this: HTMLCanvasElement, kind: string, ...args: unknown[]) {
        if (kind === "webgl2") return null
        return Reflect.apply(original,this,[kind,...args])
      } as typeof original
    })
    const preview = await openControlledClockTrial(page, id, label)
    const status = preview.getByRole("status")
    // Let software WebGL paint once per clock step. Replaying every queued
    // animation callback can exhaust runner time before the authored reveal.
    await expect.poll(async () => {
      await page.clock.fastForward(50)
      return status.textContent()
    }, { intervals: [100], timeout: 25_000 }).toBe("Preview playing")
    await expect(preview.getByTestId("clock-trial-background").locator("canvas")).toBeVisible()
    await preview.getByRole("button",{name:"End preview",exact:true}).click()
    await expect(preview).toHaveCount(0)
  })
}

for (const { id, label, readyStatus } of [
  { id: "massage-lab-faulty-terminal", label: "Scanline", readyStatus: "Preview playing" },
  { id: "massage-lab-prismatic-burst", label: "Kaleidoscope Rays", readyStatus: "Still preview" },
]) {
  test(`${label} Clock trial keeps GPU frame verification when worker bitmap support is unavailable`, async ({ page }) => {
    test.setTimeout(60_000)
    // On this compact viewport, Kaleidoscope intentionally presents a still.
    await page.setViewportSize({ width: 350, height: 420 })
    await page.addInitScript(() => {
      Object.defineProperty(window, "OffscreenCanvas", {configurable: true, value: undefined})
      const realWait = WebGL2RenderingContext.prototype.clientWaitSync
      let held = true
      const probe = {
        pendingPolls: 0,
        release() { held = false },
      }
      Object.assign(window, { trialFenceProbe: probe })
      WebGL2RenderingContext.prototype.clientWaitSync = function (this: WebGL2RenderingContext, ...args) {
        if (held && this.canvas instanceof HTMLCanvasElement
          && this.canvas.closest('[data-testid="clock-trial-background"]')) {
          probe.pendingPolls += 1
          return this.TIMEOUT_EXPIRED
        }
        return Reflect.apply(realWait, this, args)
      }
    })
    const preview = await openControlledClockTrial(page, id, label)
    const status = preview.getByRole("status")
    await pollTrialWithClock(page, () => page.evaluate(() =>
      Reflect.get(window, "trialFenceProbe").pendingPolls,
    )).toBeGreaterThan(0)
    // Keep verification pending through the host's two presentation frames.
    await page.clock.runFor(50)
    await expect(status).toHaveText("Loading preview…")
    await page.evaluate(() => Reflect.get(window, "trialFenceProbe").release())
    await pollTrialWithClock(page, () => status.textContent()).toBe(readyStatus)
    await preview.getByRole("button", {name:"End preview"}).click()
    await expect(preview).toHaveCount(0)
  })
}

test("Kaleidoscope Rays Clock trial verifies a fresh draw after an isolated WebGL error", async ({ page }) => {
  await page.setViewportSize({ width: 350, height: 420 })
  await page.addInitScript(() => {
    const draw = WebGL2RenderingContext.prototype.drawArrays
    const read = WebGL2RenderingContext.prototype.readPixels
    const failedPrograms = new WeakMap<WebGLProgram, number>()
    const proof = { draws: 0, failedDraws: 0, samples: [] as Array<{ draw: number; failedDraw?: number }> }
    Object.assign(window, { prismDrawProof: proof })
    const inTrial = (gl: WebGL2RenderingContext) => gl.canvas instanceof HTMLCanvasElement
      && gl.canvas.closest('[data-testid="clock-trial-background"]') !== null
    WebGL2RenderingContext.prototype.drawArrays = function (...args) {
      Reflect.apply(draw, this, args)
      if (!inTrial(this)) return
      proof.draws += 1
      const program = this.getParameter(this.CURRENT_PROGRAM) as WebGLProgram
      if (failedPrograms.has(program)) return
      // Queue a genuine error once per renderer setup, including a dev remount.
      this.enable(this.TRIANGLES)
      failedPrograms.set(program, proof.draws)
      proof.failedDraws += 1
    }
    WebGL2RenderingContext.prototype.readPixels = function (this: WebGL2RenderingContext, ...args: unknown[]) {
      if (inTrial(this)) {
        const program = this.getParameter(this.CURRENT_PROGRAM) as WebGLProgram
        proof.samples.push({ draw: proof.draws, failedDraw: failedPrograms.get(program) })
      }
      return Reflect.apply(read, this, args)
    }
  })
  const preview = await openControlledClockTrial(page, "massage-lab-prismatic-burst", "Kaleidoscope Rays")
  await pollTrialWithClock(page, () => preview.getByRole("status").textContent()).toBe("Still preview")
  const proof = await page.evaluate(() => Reflect.get(window, "prismDrawProof")) as {
    failedDraws: number; samples: Array<{ draw: number; failedDraw?: number }>
  }
  expect(proof.failedDraws).toBeGreaterThan(0)
  expect(proof.samples.length).toBeGreaterThan(0)
  for (const { draw, failedDraw } of proof.samples) {
    expect(failedDraw).toBeDefined()
    expect(draw).toBeGreaterThan(failedDraw!)
  }
  await expect(preview.getByRole("timer", { name: "Current time" })).toBeVisible()
  await preview.getByRole("button", { name: "End preview" }).click()
  await expect(preview).toHaveCount(0)
})

for (const { id, label } of [
  { id: "massage-lab-deep-space-nebula", label: "Clouded Cosmos" },
  { id: "massage-lab-light-pillar", label: "Monolight" },
]) {
  test(`${label} verifies a real WebGL 1 trial frame without bitmap support`, async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 560 })
    await page.addInitScript(() => {
      const draw = WebGLRenderingContext.prototype.drawArrays
      const read = WebGLRenderingContext.prototype.readPixels
      const inTrial = (gl: WebGLRenderingContext) => gl.canvas instanceof HTMLCanvasElement
        && gl.canvas.closest('[data-testid="clock-trial-background"]') !== null
      const state = { blank: true, samples: 0 }
      Object.assign(window, { trialWebGL1Sample: state })
      WebGLRenderingContext.prototype.drawArrays = function (...args) {
        if (inTrial(this) && state.blank) {
          this.clearColor(0, 0, 0, 0)
          this.clear(this.COLOR_BUFFER_BIT)
          return
        }
        Reflect.apply(draw, this, args)
      }
      WebGLRenderingContext.prototype.readPixels = function (...args) {
        if (inTrial(this)) state.samples += 1
        Reflect.apply(read, this, args)
      }
    })

    const preview = await openControlledClockTrial(page, id, label, () => page.evaluate(() => {
      Object.defineProperty(window, "OffscreenCanvas", { configurable: true, value: undefined })
    }), async (owner, backgroundId) => {
      // The trial test needs the selected card. The carousel's separate tests
      // already check geometry across multiple near-frame samples.
      const slide = owner.getByRole("region", { name: "Background carousel", exact: true })
        .locator(`[data-carousel-item-id="${backgroundId}"]:not([data-carousel-loop-clone="true"])`)
      await slide.dispatchEvent("click")
      await expect(slide).toHaveAttribute("data-centered", "true")
    })
    const status = preview.getByRole("status")
    await pollTrialWithClock(page, () => page.evaluate(() => Reflect.get(window, "trialWebGL1Sample").samples)).toBeGreaterThan(0)
    // Give the host's presentation frames time to publish a premature readiness report.
    await page.clock.runFor(50)
    await expect(status).toHaveText("Loading preview…")
    await page.evaluate(() => { Reflect.get(window, "trialWebGL1Sample").blank = false })
    await pollTrialWithClock(page, () => status.textContent()).toBe("Preview playing")
    await expect(preview.getByRole("timer", { name: "Current time" })).toBeVisible()
    await preview.getByRole("button", { name: "End preview", exact: true }).click()
    await expect(preview).toHaveCount(0)
  })
}

for (const { id, label } of [
  { id: "massage-lab-deep-space-nebula", label: "Clouded Cosmos" },
  { id: "massage-lab-light-pillar", label: "Monolight" },
]) {
  for (const verifier of ["bitmap", "WebGL 1 readback"] as const) {
    test(`${label} trial re-verifies its resized still with ${verifier}`, async ({ page }) => {
      test.setTimeout(90_000)
      await page.setViewportSize({ width: 350, height: 420 })
      if (verifier === "bitmap") await installTrialBitmapProbe(page, false, true)
      await page.addInitScript(({ effectID, usesBitmap }) => {
        if (!usesBitmap) {
          // Exercise the real trial dialog fallback so its canvas follows
          // the controlled browser viewport instead of the monitor size.
          Object.defineProperty(HTMLElement.prototype, "requestFullscreen", {
            configurable: true,
            value: () => Promise.reject(new Error("Use the trial dialog fallback")),
          })
        }
        localStorage.setItem("massage-lab-settings", JSON.stringify({ ambientMotionMode: "system" }))
        localStorage.setItem("massagelab-chimer-settings", JSON.stringify({ backgroundId: "solid-color" }))
        const state = {
          openingCanvas: null as HTMLCanvasElement | null,
          openingBacking: "",
          firstStillAt: null as number | null,
          drawCount: 0,
          blankReplacement: false,
          holdVisibleReadback: false,
          draws: [] as { backing: [number, number]; sameCanvas: boolean; blank: boolean }[],
          reads: [] as { backing: [number, number]; sameCanvas: boolean; hasColor: boolean; withheld: boolean }[],
        }
        Reflect.set(window, "stillResizeProof", state)
        const getHost = () => document.querySelector(
          `[data-testid="clock-trial-background"][data-background-id="${effectID}"]`,
        )
        const observer = new MutationObserver(() => {
          const host = getHost()
          if (host?.closest('[role="dialog"]')?.querySelector('[role="status"]')?.textContent === "Still preview") {
            state.firstStillAt = Date.now()
            observer.disconnect()
          }
        })
        observer.observe(document, { subtree: true, childList: true, characterData: true })

        const prototype = WebGLRenderingContext.prototype
        const drawArrays = prototype.drawArrays
        const readPixels = prototype.readPixels
        prototype.drawArrays = function (...args) {
          const canvas = this.canvas
          if (!(canvas instanceof HTMLCanvasElement) || !getHost()?.contains(canvas)) {
            return Reflect.apply(drawArrays, this, args)
          }
          state.drawCount += 1
          const sameCanvas = canvas === state.openingCanvas
          const backing: [number, number] = [canvas.width, canvas.height]
          const blank = state.blankReplacement && backing.join() !== state.openingBacking
          if (blank) {
            const clear = this.getParameter(this.COLOR_CLEAR_VALUE) as Float32Array
            this.clearColor(0, 0, 0, 0)
            this.clear(this.COLOR_BUFFER_BIT)
            this.clearColor(clear[0], clear[1], clear[2], clear[3])
          } else {
            Reflect.apply(drawArrays, this, args)
          }
          if (state.openingCanvas) state.draws.push({ backing, sameCanvas, blank })
        }
        prototype.readPixels = function (...args: Parameters<WebGLRenderingContext["readPixels"]>) {
          Reflect.apply(readPixels, this, args)
          const pixels = args[6]
          const canvas = this.canvas
          if (state.openingCanvas && canvas instanceof HTMLCanvasElement && getHost()?.contains(canvas)
            && pixels instanceof Uint8Array) {
            let hasColor = false
            for (let index = 0; index < pixels.length; index += 4) {
              if (pixels[index + 3] > 0 && Math.max(pixels[index], pixels[index + 1], pixels[index + 2]) > 0) {
                hasColor = true
                break
              }
            }
            const withheld = hasColor && state.holdVisibleReadback
            if (withheld) pixels.fill(0)
            state.reads.push({
              backing: [canvas.width, canvas.height],
              sameCanvas: canvas === state.openingCanvas,
              hasColor: hasColor && !withheld,
              withheld,
            })
          }
        }
      }, { effectID: id, usesBitmap: verifier === "bitmap" })

      const readSavedSettings = () => page.evaluate(() => localStorage.getItem("massagelab-chimer-settings"))
      let previousSettings: string | null = null
      const preview = await openControlledClockTrial(page, id, label, async () => {
        await page.emulateMedia({ reducedMotion: "reduce" })
        await page.evaluate(() => document.body.classList.add("chimer-running"))
        previousSettings = await readSavedSettings()
        expect(JSON.parse(previousSettings ?? "{}").backgroundId).toBe("solid-color")
        if (verifier === "WebGL 1 readback") {
          await page.evaluate(() =>
            Object.defineProperty(window, "OffscreenCanvas", { configurable: true, value: undefined }))
        }
      }, async (owner, backgroundId) => {
        const slide = owner.getByRole("region", { name: "Background carousel", exact: true })
          .locator(`[data-carousel-item-id="${backgroundId}"]:not([data-carousel-loop-clone="true"])`)
        await slide.dispatchEvent("click")
        await expect(slide).toHaveAttribute("data-centered", "true")
      })
      const status = preview.getByRole("status")
      const timer = preview.getByRole("timer", { name: "Current time" })
      const canvas = preview.getByTestId("clock-trial-background").locator("canvas")
      await pollTrialWithClock(page, () => status.textContent()).toBe("Still preview")
      await expect(timer).toBeVisible()
      const firstStillAt = await page.evaluate(() => Reflect.get(window, "stillResizeProof").firstStillAt as number)
      expect(Number.isFinite(firstStillAt)).toBe(true)
      const baselineBitmapID = verifier === "bitmap" ? (await trialBitmapProof(page)).nextId : 0
      if (verifier === "bitmap") {
        expect((await trialBitmapProof(page)).replies.some(reply => reply.visible)).toBe(true)
      }
      // Verify the renderer is paused even while the route owns ambient motion.
      await expect(page.locator("body")).toHaveClass(/\bchimer-running\b/)
      const drawCount = () => page.evaluate(() => Reflect.get(window, "stillResizeProof").drawCount as number)
      const initialDrawCount = await drawCount()
      await page.clock.runFor(500)
      expect(await drawCount() - initialDrawCount).toBeLessThanOrEqual(1)
      await page.clock.fastForward(19_500)

      const openingWidth = await canvas.evaluate((element: HTMLCanvasElement) => {
        const state = Reflect.get(window, "stillResizeProof")
        state.openingCanvas = element
        state.openingBacking = [element.width, element.height].join()
        state.blankReplacement = true
        return element.width
      })
      const replacementViewport = { width: 320, height: 420 }
      await page.setViewportSize(replacementViewport)
      const readBacking = () => canvas.evaluate((element: HTMLCanvasElement) => [element.width, element.height] as const)
      // The dialog can scale through intermediate sizes. Reject and then recheck
      // the settled backing after the renderer writes its final CSS dimensions.
      await pollTrialWithClock(page, () => canvas.evaluate((element: HTMLCanvasElement) =>
        [element.style.width, element.style.height],
      )).toEqual([`${replacementViewport.width}px`, `${replacementViewport.height}px`])
      const replacementBacking = await readBacking()
      const [replacementWidth] = replacementBacking
      expect(replacementWidth).toBeLessThan(openingWidth)
      const proof = () => page.evaluate(() => {
        const { draws, reads } = Reflect.get(window, "stillResizeProof")
        return { draws, reads } as {
          draws: { backing: [number, number]; sameCanvas: boolean; blank: boolean }[]
          reads: { backing: [number, number]; sameCanvas: boolean; hasColor: boolean; withheld: boolean }[]
        }
      })
      const blankDraw = { backing: replacementBacking, sameCanvas: true, blank: true }
      await pollTrialWithClock(page, async () => (await proof()).draws).toContainEqual(blankDraw)
      await expect(status).toHaveText("Recovering preview…")
      await expect(timer).toBeVisible()
      if (verifier === "bitmap") {
        await pollTrialWithClock(page, async () => (await trialBitmapProof(page)).replies.some(reply =>
          reply.id > baselineBitmapID && reply.width === replacementWidth && !reply.visible,
        )).toBe(true)
      } else {
        await pollTrialWithClock(page, async () => (await proof()).reads)
          .toContainEqual({ backing: replacementBacking, sameCanvas: true, hasColor: false, withheld: false })
      }
      await expect(status).toHaveText("Recovering preview…")

      // Let the same backing draw again while withholding its visible proof.
      // A draw alone must not end recovery on either verification path.
      const lastBlankCapture = await page.evaluate(verifier => {
        const state = Reflect.get(window, "stillResizeProof")
        state.holdVisibleReadback = verifier === "WebGL 1 readback"
        state.blankReplacement = false
        if (verifier !== "bitmap") return 0
        const probe = Reflect.get(window, "trialBitmapProbe")
        // A blank retry may still be in flight. Let it reach the real verifier.
        probe.holdAfterCapture = probe.lastStartedCapture
        probe.hold = true
        return probe.holdAfterCapture as number
      }, verifier)
      await pollTrialWithClock(page, async () => (await proof()).draws)
        .toContainEqual({ backing: replacementBacking, sameCanvas: true, blank: false })
      if (verifier === "bitmap") {
        await pollTrialWithClock(page, async () => {
          const { held, posted } = await trialBitmapProof(page)
          return posted.some(sample => sample.id === held && sample.id > baselineBitmapID &&
            sample.captureId > lastBlankCapture && sample.width === replacementWidth)
        }).toBe(true)
      } else {
        await pollTrialWithClock(page, async () => (await proof()).reads)
          .toContainEqual({ backing: replacementBacking, sameCanvas: true, hasColor: false, withheld: true })
      }
      await page.clock.runFor(50)
      await expect(status).toHaveText("Recovering preview…")

      if (verifier === "bitmap") {
        await setTrialBitmapHold(page, false)
        await pollTrialWithClock(page, async () => (await trialBitmapProof(page)).replies.some(reply =>
          reply.id > baselineBitmapID && reply.width === replacementWidth && reply.visible,
        )).toBe(true)
      } else {
        await page.evaluate(() => { Reflect.get(window, "stillResizeProof").holdVisibleReadback = false })
        await pollTrialWithClock(page, async () => (await proof()).reads)
          .toContainEqual({ backing: replacementBacking, sameCanvas: true, hasColor: true, withheld: false })
      }
      await pollTrialWithClock(page, () => status.textContent()).toBe("Still preview")
      await expect(timer).toBeVisible()
      expect(await readBacking()).toEqual(replacementBacking)

      const untilBeforeExpiry = await page.evaluate(start => start + 29_750 - Date.now(), firstStillAt)
      expect(untilBeforeExpiry).toBeGreaterThan(0)
      await page.clock.fastForward(untilBeforeExpiry)
      await expect(status).toHaveText("Still preview")
      await page.clock.fastForward(500)
      await expect(preview).toHaveCount(0)
      expect(await readSavedSettings()).toBe(previousSettings)
      await expect(page.getByTestId("chimer-premium-background")).toHaveAttribute("data-background-id", "solid-color")
    })
  }
}

for (const { verifier, moving, readyStatus } of [
  { verifier: "bitmap", moving: false, readyStatus: "Still preview" },
  { verifier: "WebGL 2", moving: false, readyStatus: "Still preview" },
  { verifier: "bitmap", moving: true, readyStatus: "Preview playing" },
]) {
  test(`Kaleidoscope Rays trial verifies its resized ${moving ? "animation" : "compact still"} with ${verifier}`, async ({ page }) => {
    test.setTimeout(90_000)
    // Keep the moving arm above the compact cutoff after the resize without
    // asking the software renderer to paint a desktop-sized canvas.
    await page.setViewportSize(moving ? { width: 412, height: 520 } : { width: 350, height: 420 })
    if (verifier === "bitmap") await installTrialBitmapProbe(page)
    await page.addInitScript(({ disableBitmap, readyStatus }) => {
      const observer = new MutationObserver(() => {
        const host = document.querySelector('[data-testid="clock-trial-background"]')
        const status = host?.closest('[role="dialog"]')?.querySelector('[role="status"]')
        if (status?.textContent === readyStatus) {
          document.documentElement.dataset.prismaticFirstReadyAt = String(Date.now())
          observer.disconnect()
        }
      })
      observer.observe(document, { subtree: true, childList: true, characterData: true })

      if (disableBitmap) Object.defineProperty(window, "OffscreenCanvas", { configurable: true, value: undefined })
      const { prototype } = WebGL2RenderingContext
      const draw = prototype.drawArrays
      prototype.drawArrays = function (...args) {
        if (this.canvas instanceof HTMLCanvasElement && this.canvas.closest('[data-testid="clock-trial-background"]')) {
          const state = document.documentElement.dataset
          state.prismaticResizeDraws = String(Number(state.prismaticResizeDraws ?? 0) + 1)
          if (state.blankPrismaticResize === "true") {
            this.clear(this.COLOR_BUFFER_BIT)
            state.prismaticResizeCleared = "true"
            return
          }
        }
        Reflect.apply(draw, this, args)
        if (this.canvas instanceof HTMLCanvasElement && this.canvas.closest('[data-testid="clock-trial-background"]')
          && String(this.canvas.width) === document.documentElement.dataset.prismaticResizeWidth) {
          document.documentElement.dataset.prismaticResizePainted = "true"
        }
      }
      if (disableBitmap) {
        const createFence = prototype.fenceSync
        const wait = prototype.clientWaitSync
        const replacementFences = new WeakSet<WebGLSync>()
        prototype.fenceSync = function (...args) {
          const fence = Reflect.apply(createFence, this, args)
          const state = document.documentElement.dataset
          if (fence && state.prismaticResizePainted === "true" && this.canvas instanceof HTMLCanvasElement
            && this.canvas.closest('[data-testid="clock-trial-background"]')
            && String(this.canvas.width) === state.prismaticResizeWidth) {
            replacementFences.add(fence)
          }
          return fence
        }
        prototype.clientWaitSync = function (...args) {
          const state = document.documentElement.dataset
          if (state.holdPrismaticResizeFence === "true" && replacementFences.has(args[0])) {
            state.prismaticResizeFencePolled = "true"
            return this.TIMEOUT_EXPIRED
          }
          return Reflect.apply(wait, this, args)
        }
      }
    }, { disableBitmap: verifier === "WebGL 2", readyStatus })

    const preview = await openControlledClockTrial(page, "massage-lab-prismatic-burst", "Kaleidoscope Rays")
    const status = preview.getByRole("status")
    const canvas = preview.locator("canvas")
    const draws = () => page.locator("html").getAttribute("data-prismatic-resize-draws")
    await pollTrialWithClock(page, () => status.textContent()).toBe(readyStatus)
    const firstReadyAt = Number(await page.locator("html").getAttribute("data-prismatic-first-ready-at"))
    expect(firstReadyAt).toBeGreaterThan(0)
    expect(Number(await draws())).toBeGreaterThan(0)
    if (!moving) {
      // Readiness can arrive before the initial ResizeObserver redraw.
      await page.clock.runFor(500)
      const settledDraws = await draws()
      await page.clock.runFor(200)
      expect(await draws()).toBe(settledDraws)
    }
    await page.clock.fastForward(20_000)

    const openingWidth = await canvas.evaluate((element: HTMLCanvasElement) => element.width)
    await page.evaluate(() => { document.documentElement.dataset.blankPrismaticResize = "true" })
    await canvas.evaluate((element: HTMLCanvasElement) => {
      element.style.width = `${element.getBoundingClientRect().width - 10}px`
    })
    await pollTrialWithClock(page, () => canvas.evaluate((element: HTMLCanvasElement) => element.width)).toBeLessThan(openingWidth)
    const replacementWidth = await canvas.evaluate((element: HTMLCanvasElement) => element.width)
    await pollTrialWithClock(page, () => page.locator("html").getAttribute("data-prismatic-resize-cleared")).toBe("true")
    await expect(status).toHaveText("Recovering preview…")
    await expect(preview.getByRole("timer", { name: "Current time" })).toBeVisible()

    // Admit a real draw and keep the exact replacement's verification pending.
    const lastBlankCapture = await page.evaluate(({ verifier, replacementWidth }) => {
      const state = document.documentElement.dataset
      state.prismaticResizeWidth = String(replacementWidth)
      state.holdPrismaticResizeFence = "true"
      delete state.blankPrismaticResize
      if (verifier !== "bitmap") return 0
      const probe = Reflect.get(window, "trialBitmapProbe")
      probe.holdAfterCapture = probe.lastStartedCapture
      probe.hold = true
      return probe.holdAfterCapture as number
    }, { verifier, replacementWidth })
    await pollTrialWithClock(page, () => page.locator("html").getAttribute("data-prismatic-resize-painted")).toBe("true")
    let heldBitmap = 0
    if (verifier === "bitmap") {
      await pollTrialWithClock(page, async () => {
        const { held, posted } = await trialBitmapProof(page)
        return posted.find(sample => sample.id === held && sample.captureId > lastBlankCapture
          && sample.width === replacementWidth)?.id ?? 0
      }).toBeGreaterThan(0)
      heldBitmap = (await trialBitmapProof(page)).held
    } else {
      await pollTrialWithClock(page, () => page.locator("html").getAttribute("data-prismatic-resize-fence-polled")).toBe("true")
    }
    await page.clock.runFor(50)
    await expect(status).toHaveText("Recovering preview…")
    if (verifier === "bitmap") {
      await setTrialBitmapHold(page, false)
      await pollTrialWithClock(page, async () => (await trialBitmapProof(page)).replies.some(
        reply => reply.id === heldBitmap && reply.width === replacementWidth && reply.visible,
      )).toBe(true)
    } else {
      await page.evaluate(() => { delete document.documentElement.dataset.holdPrismaticResizeFence })
    }
    await pollTrialWithClock(page, () => status.textContent()).toBe(readyStatus)
    expect(await canvas.evaluate((element: HTMLCanvasElement) => element.width)).toBe(replacementWidth)
    const untilBeforeExpiry = await page.evaluate(start => start + 29_750 - Date.now(), firstReadyAt)
    expect(untilBeforeExpiry).toBeGreaterThan(0)
    await page.clock.fastForward(untilBeforeExpiry)
    await expect(status).toHaveText(readyStatus)
    await page.clock.fastForward(500)
    await expect(preview).toHaveCount(0)
  })
}

test("Scanline Clock trial retries a failed bitmap worker on a fresh WebGL 2 canvas", async ({ page }) => {
  await page.setViewportSize({ width: 350, height: 420 })
  const failedWorkerPath = "/clock-trial-worker-load-error.js"
  await page.route("**" + failedWorkerPath, route => route.fulfill({ status: 404, body: "Worker unavailable" }))
  await page.addInitScript(path => {
    const proof = {
      webgl1: null as HTMLCanvasElement | null,
      webgl2: null as HTMLCanvasElement | null,
      workerErrors: 0,
    }
    Object.assign(window, { trialWorkerFailureProof: proof })
    const getContext = HTMLCanvasElement.prototype.getContext
    HTMLCanvasElement.prototype.getContext = function (this: HTMLCanvasElement, kind: string, ...args: unknown[]) {
      const context = Reflect.apply(getContext, this, [kind, ...args])
      if (context && this.closest('[data-testid="clock-trial-background"]')) {
        if (kind === "webgl") proof.webgl1 = this
        if (kind === "webgl2") proof.webgl2 = this
      }
      return context
    } as typeof getContext

    // Keep the Worker API available and let a real worker script request fail.
    const NativeWorker = window.Worker
    window.Worker = class extends NativeWorker {
      constructor(url: string | URL, options?: WorkerOptions) {
        const fail = Boolean(proof.webgl1?.isConnected)
        super(fail ? new URL(path, location.origin) : url, options)
        if (fail) this.addEventListener("error", () => { proof.workerErrors++ }, { once: true })
      }
    }
  }, failedWorkerPath)
  const preview = await openScanlineTrial(page)
  const status = preview.getByRole("status")
  await pollTrialWithClock(page, () => status.textContent()).toBe("Preview playing")
  const canvas = preview.getByTestId("clock-trial-background").locator("canvas")
  expect(await canvas.evaluate(element => {
    const { webgl1, webgl2, workerErrors } = Reflect.get(window, "trialWorkerFailureProof")
    return {
      workerErrors,
      freshCanvas: webgl1 instanceof HTMLCanvasElement && !webgl1.isConnected
        && webgl2 === element && webgl2 !== webgl1,
    }
  })).toEqual({ workerErrors: 1, freshCanvas: true })
  await preview.getByRole("button", { name: "End preview" }).click()
  await expect(preview).toHaveCount(0)
})

test("Fluid Infusion Clock trial plays on the WebGL 2 fallback with only half-float targets", async ({ page }) => {
  test.setTimeout(90_000)
  await page.setViewportSize({ width: 430, height: 520 })
  await page.addInitScript(() => {
    Object.defineProperty(window, "OffscreenCanvas", { configurable: true, value: undefined })
    const proof = { fullFloatQueries: 0, halfFloatRenderable: false, halfTargets: 0, floatTargets: 0 }
    Object.assign(window, { fluidWebGL2TargetProof: proof })
    const prototype = WebGL2RenderingContext.prototype
    const getExtension = prototype.getExtension
    const texImage2D = prototype.texImage2D
    function isTrial(context: WebGL2RenderingContext) {
      return context.canvas instanceof HTMLCanvasElement && context.canvas.closest('[data-testid="clock-trial-background"]')
    }
    prototype.getExtension = function (this: WebGL2RenderingContext, name: string) {
      if (!isTrial(this)) return Reflect.apply(getExtension, this, [name])
      if (name === "EXT_color_buffer_float") {
        proof.fullFloatQueries++
        return null
      }
      const extension = Reflect.apply(getExtension, this, [name])
      if (name === "EXT_color_buffer_half_float") proof.halfFloatRenderable = Boolean(extension)
      return extension
    } as typeof getExtension
    prototype.texImage2D = function (this: WebGL2RenderingContext, ...args: unknown[]) {
      if (isTrial(this) && args.length === 9) {
        if (args[2] === this.RGBA16F && args[7] === this.HALF_FLOAT) proof.halfTargets++
        if (args[2] === this.RGBA32F || args[7] === this.FLOAT) proof.floatTargets++
      }
      return Reflect.apply(texImage2D, this, args)
    } as typeof texImage2D
  })

  const preview = await openControlledClockTrial(page, "massage-lab-liquid-ether", "Fluid Infusion")
  await pollFluidHalfFloatStartup(page, preview.getByRole("status")).toBe("Preview playing")
  const proof = await page.evaluate(() => Reflect.get(window, "fluidWebGL2TargetProof"))
  expect(proof.fullFloatQueries).toBeGreaterThan(0)
  expect(proof.halfFloatRenderable).toBe(true)
  expect(proof.halfTargets).toBeGreaterThan(0)
  expect(proof.floatTargets).toBe(0)
  await preview.getByRole("button", { name: "End preview" }).click()
  await expect(preview).toHaveCount(0)
})
