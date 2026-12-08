import { expect, test, type Locator, type Page } from "@playwright/test"
import { centerCarouselItem } from "./carousel-test-helpers"
import { installSignedInSessionCookie } from "./signed-in-session-cookie"

const bubblesId = "massage-lab-bubble"
const settingsKey = "massagelab-chimer-settings"
const user = {
  id: "clock-bubbles-browser-qa", name: "Clock Bubbles QA", email: "clock-bubbles@example.invalid",
  emailVerified: true, authSessionVersion: 0,
}
const bubbleLayer = '[class*="bubbleGooLayer"]'
const bubbleEffect = '[style*="--ml-bubble-render-scale"]'
const testWebGL = test.extend({
  launchOptions: { args: ["--use-angle=swiftshader", "--enable-unsafe-swiftshader"] },
})

/** Shares provider-free account preferences across navigations in a single browser test. */
async function seedPremiumBubbles(page: Page, baseURL: string) {
  await installSignedInSessionCookie(page.context(), baseURL, user)
  await page.addInitScript(() => {
    if ("serviceWorker" in navigator) {
      Object.defineProperty(navigator.serviceWorker, "register", { value: () => Promise.reject(new Error("Routed QA fixture")) })
    }
  })
  let chimerSettings: Record<string, unknown> = { backgroundId: bubblesId, movingBackgroundEnabled: true }
  await page.addInitScript(({ key, backgroundId }) => {
    if (!localStorage.getItem(key)) {
      localStorage.setItem(key, JSON.stringify({ backgroundId, movingBackgroundEnabled: true }))
    }
    const audioKey = "massagelab-atmosphere-v2"
    if (!localStorage.getItem(audioKey)) {
      localStorage.setItem(audioKey, JSON.stringify({
        version: 2,
        favorites: [],
        recentStations: [],
        volume: 0.4,
        miniPlayerCollapsed: false,
        visualizer: { backgroundId, showClock: true },
        migrations: { legacyMusicBackground: true },
      }))
    }
  }, { key: settingsKey, backgroundId: bubblesId })
  await page.route("**/api/auth/session", route => route.fulfill({ json: { user, expires: new Date(Date.now() + 3600_000).toISOString() } }))
  await page.route("**/api/account/preferences", route => {
    if (route.request().method() === "PUT") {
      const next = route.request().postDataJSON()?.chimerSettings
      if (next) chimerSettings = next
    }
    return route.fulfill({
      json: { accessAuthoritative: true, features: ["premium_backgrounds"], ownedBackgroundIds: [], premiumBackgroundAccessSource: "subscription", chimerSettings, appSettings: {} },
    })
  })
  await page.route("**/api/background-commerce/state", route => route.fulfill({
    json: {
      creditBalance: 0, ownedBackgroundIds: [], ownerships: [],
      cart: { items: [], reservedOrder: null, subtotalAmount: 0, currency: "usd", notices: [] },
      recentOrders: [],
    },
  }))
}

async function expectCss(host: Locator, blur: number) {
  await expect(host).toHaveAttribute("data-background-id", bubblesId)
  await expect(host.locator(bubbleLayer)).toHaveCSS("opacity", "1")
  await expect(host.locator(bubbleLayer)).toHaveCSS("filter", new RegExp(`blur\\(${blur / 2}px\\)$`))
  await expect(host.locator("canvas")).toHaveCount(0)
}

function savedSettings(page: Page) {
  return page.evaluate(key => JSON.parse(localStorage.getItem(key) ?? "null"), settingsKey)
}

testWebGL("website Clock runs authored-default Bubbles on GPU and commits customized Bubbles on CSS", async ({ page, baseURL }) => {
  await seedPremiumBubbles(page, baseURL!)
  await page.emulateMedia({ reducedMotion: "no-preference" })
  await page.goto("/clock")
  // The transition underlay can briefly share the selected Clock's test ID.
  const host = page.getByTestId("chimer-premium-background")
    .and(page.locator('[data-background-fallback-only="false"]'))
  await expect(host).toHaveAttribute("data-background-id", bubblesId)
  const effect = host.locator(bubbleEffect)
  await expect(effect).toHaveAttribute("data-active-renderer", "webgl")
  await expect(host.locator("canvas")).toBeVisible()
  await expect(page.getByTestId("running-current-time")).toBeVisible()
  await expect.poll(() => savedSettings(page)).toMatchObject({ backgroundId: bubblesId, massageLabBubbleBlur: 40 })

  await page.getByRole("button", { name: "Visual", exact: true }).click()
  const visual = page.getByRole("dialog", { name: "Visual controls" })
  const blur = visual.getByRole("slider", { name: "Bubble Field blur" })
  await expect(blur).toHaveValue("40")
  await blur.fill("62")
  await expect(effect).toHaveAttribute("data-active-renderer", "css")
  await expectCss(host, 62)
  expect(await savedSettings(page)).toMatchObject({ backgroundId: bubblesId, massageLabBubbleBlur: 40 })
  await visual.getByRole("button", { name: "Apply", exact: true }).click()
  await expect.poll(() => savedSettings(page)).toMatchObject({ backgroundId: bubblesId, massageLabBubbleBlur: 62 })
  await page.reload()
  await expectCss(host, 62)
  await expect(effect).toHaveAttribute("data-active-renderer", "css")
})

testWebGL("ordinary Chimer and Music visualizer keep authored Bubbles CSS", async ({ page, baseURL }) => {
  await seedPremiumBubbles(page, baseURL!)
  await page.emulateMedia({ reducedMotion: "no-preference" })
  const access = page.waitForResponse(response => new URL(response.url()).pathname === "/api/account/preferences" && response.ok())
  await page.goto("/chimer")
  await access
  await page.getByRole("button", { name: "Increase minutes", exact: true }).click()
  for (let step = 0; step < 4; step++) {
    await page.getByRole("button", { name: "Continue", exact: true }).click()
  }
  await page.getByRole("button", { name: "Start Chimer", exact: true }).click()
  const host = page.getByTestId("chimer-premium-background")
  await expectCss(host, 40)
  await expect(host.locator(bubbleEffect)).not.toHaveAttribute("data-active-renderer", /./)

  await page.goto("/clock?source=music&returnTo=%2Fmusic")
  await expect(page.getByRole("region", { name: "Music visualizer" })).toBeVisible()
  await expectCss(host, 40)
  await expect(host.locator(bubbleEffect)).not.toHaveAttribute("data-active-renderer", /./)
})

testWebGL("website Bubbles trial starts on CSS, hands off to GPU, and retains CSS when WebGL is lost", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "no-preference" })
  await page.route("**/api/auth/session", route => route.fulfill({ json: { user: null, expires: null } }))
  await page.addInitScript(() => {
    const original = HTMLCanvasElement.prototype.getContext
    Object.defineProperty(HTMLCanvasElement.prototype, "getContext", {
      configurable: true,
      value(this: HTMLCanvasElement, contextId: string, options?: unknown) {
        const layer = document.querySelector('[data-testid="clock-trial-background"] [class*="bubbleGooLayer"]')
        if (layer && contextId === "webgl" && !this.isConnected) {
          document.documentElement.dataset.bubblesTrialFirstPaint ??= JSON.stringify({
            opacity: getComputedStyle(layer).opacity,
            status: layer.closest('[role="dialog"]')?.querySelector('[role="status"]')?.textContent,
          })
        }
        return Reflect.apply(original, this, [contextId, options])
      },
    })
  })
  await page.goto("/clock?panel=background")
  const panel = page.getByRole("dialog", { name: "Background", exact: true })
  await centerCarouselItem(page, bubblesId, "Next background")
  const original = await savedSettings(page)
  await panel.getByRole("button", { name: "Unlock Bubbles background" }).click()
  const acquisition = page.getByRole("dialog", { name: "Unlock Bubbles" })
  await acquisition.getByRole("button", { name: "Try fullscreen preview" }).click()

  const preview = page.getByRole("dialog", { name: "Preview Bubbles" })
  const host = preview.getByTestId("clock-trial-background")
  const effect = host.locator(bubbleEffect)
  const status = preview.getByRole("status")
  await expect(status).toHaveText("Preview playing")
  await expect(effect).toHaveAttribute("data-active-renderer", "webgl")
  await expect(page.locator("html")).toHaveAttribute("data-bubbles-trial-first-paint",
    JSON.stringify({ opacity: "1", status: "Preview playing" }))
  await expect(preview.getByRole("timer", { name: "Current time" })).toBeVisible()

  await preview.getByRole("button", { name: "Gentle motion" }).click()
  await expect(host.locator(bubbleLayer)).toHaveCSS("opacity", "0.4")
  await expect(host.locator("canvas")).toHaveCount(0)
  await expect(host.locator('[class*="bubbleOrbOne"]')).toHaveCSS("animation-duration", "60s")
  await expect(status).toHaveText("Preview playing")
  await preview.getByRole("button", { name: "Reset to defaults" }).click()
  await expect(effect).toHaveAttribute("data-active-renderer", "webgl")
  await host.locator("canvas").evaluate((canvas: HTMLCanvasElement) => {
    canvas.getContext("webgl")?.getExtension("WEBGL_lose_context")?.loseContext()
  })
  await expectCss(host, 40)
  await expect(status).toHaveText("Preview playing")
  await preview.getByRole("button", { name: "End preview" }).click()
  await expect(preview).toHaveCount(0)
  expect(await savedSettings(page)).toEqual(original)
})
