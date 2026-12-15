import { expect, test, type Locator, type Page, type Request } from "@playwright/test"
import { centerCarouselItem } from "./carousel-test-helpers"
import { installSignedInSessionCookie } from "./signed-in-session-cookie"
import { settlesWithin } from "../helpers/async-control.mjs"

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
async function seedPremiumClock(page: Page, baseURL: string, preset: Record<string, unknown> = {}, backgroundId = bubblesId) {
  await installSignedInSessionCookie(page.context(), baseURL, user)
  await page.addInitScript(() => {
    if ("serviceWorker" in navigator) {
      Object.defineProperty(navigator.serviceWorker, "register", { value: () => Promise.reject(new Error("Routed QA fixture")) })
    }
  })
  const initialSettings = { backgroundId, movingBackgroundEnabled: true, ...preset }
  let chimerSettings: Record<string, unknown> = initialSettings
  await page.addInitScript(({ key, backgroundId, settings }) => {
    if (!localStorage.getItem(key)) {
      localStorage.setItem(key, JSON.stringify(settings))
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
  }, { key: settingsKey, backgroundId, settings: initialSettings })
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

async function loseWebGL(canvas: Locator) {
  await settlesWithin(canvas.evaluate((element: HTMLCanvasElement) => {
    const extension = element.getContext("webgl")?.getExtension("WEBGL_lose_context")
    if (!extension) throw new Error("Bubbles WebGL context loss is unavailable")

    return new Promise<void>(resolve => {
      element.addEventListener("webglcontextlost", () => resolve(), { once: true })
      extension.loseContext()
    })
  }), 10_000, "Bubbles WebGL context loss did not arrive")
}

async function expectCss(host: Locator, blur: number) {
  await expect(host).toHaveAttribute("data-background-id", bubblesId)
  await expect(host.locator(bubbleLayer)).toHaveCSS("visibility", "visible")
  await expect(host.locator(bubbleLayer)).toHaveCSS("opacity", "1")
  await expect(host.locator(bubbleLayer)).toHaveCSS("filter", new RegExp(`blur\\(${blur / 2}px\\)$`))
  await expect(host.locator("canvas")).toHaveCount(0)
}

function savedSettings(page: Page) {
  return page.evaluate(key => JSON.parse(localStorage.getItem(key) ?? "null"), settingsKey)
}

testWebGL("website Clock runs authored-default Bubbles on GPU and commits customized Bubbles on CSS", async ({ page, baseURL }) => {
  await seedPremiumClock(page, baseURL!)
  await page.emulateMedia({ reducedMotion: "no-preference" })
  const accountLoaded = page.waitForResponse(response =>
    new URL(response.url()).pathname === "/api/account/preferences"
      && response.request().method() === "GET" && response.ok(),
  )
  await page.goto("/clock")
  expect(await (await accountLoaded).finished()).toBeNull()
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
  const isBlurSave = (request: Request) =>
    new URL(request.url()).pathname === "/api/account/preferences" && request.method() === "PUT"
      && request.postDataJSON()?.chimerSettings?.massageLabBubbleBlur === 62
  const { promise: holdAccountSave, resolve: releaseAccountSave } = Promise.withResolvers<void>()
  await page.route("**/api/account/preferences", async route => {
    if (isBlurSave(route.request())) await holdAccountSave
    await route.fallback()
  })
  const accountSaved = page.waitForResponse(response => response.ok() && isBlurSave(response.request()))
  try {
    await visual.getByRole("button", { name: "Apply", exact: true }).click()
    await expect(visual.getByText("Applied on this device. Syncing account…", { exact: true })).toBeVisible()
  } finally {
    releaseAccountSave()
  }
  expect(await (await accountSaved).json()).toMatchObject({
    chimerSettings: { backgroundId: bubblesId, massageLabBubbleBlur: 62 },
  })
  await expect(visual.getByText("Saved", { exact: true })).toBeVisible()
  await expect.poll(() => savedSettings(page)).toMatchObject({ backgroundId: bubblesId, massageLabBubbleBlur: 62 })
  await page.reload()
  await expectCss(host, 62)
  await expect(effect).toHaveAttribute("data-active-renderer", "css")
})

testWebGL("ordinary Chimer and Music visualizer keep authored Bubbles CSS", async ({ page, baseURL }) => {
  await seedPremiumClock(page, baseURL!)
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
  test.setTimeout(90_000)
  const trialClockStart = Date.now()
  await page.clock.install({ time: trialClockStart })
  await page.emulateMedia({ reducedMotion: "no-preference" })
  await page.route("**/api/auth/session", route => route.fulfill({ json: { user: null, expires: null } }))
  await page.addInitScript(() => {
    const original = HTMLCanvasElement.prototype.getContext
    let holdGpu = true
    Reflect.set(window, "releaseBubblesTrialGpu", () => { holdGpu = false })
    Object.defineProperty(HTMLCanvasElement.prototype, "getContext", {
      configurable: true,
      value(this: HTMLCanvasElement, contextId: string, options?: unknown) {
        const layer = document.querySelector('[data-testid="clock-trial-background"] [class*="bubbleGooLayer"]')
        if (layer && contextId === "webgl" && !this.isConnected) {
          document.documentElement.dataset.bubblesTrialFirstPaint ??= JSON.stringify({
            opacity: getComputedStyle(layer).opacity,
            status: layer.closest('[role="dialog"]')?.querySelector('[role="status"]')?.textContent,
          })
          if (holdGpu) {
            document.documentElement.dataset.bubblesGpuHeld = "true"
            return null
          }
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
  // Give the GPU handoffs their visible trial budget even on a slow runner.
  await page.clock.pauseAt(trialClockStart + 5 * 60_000)
  await acquisition.getByRole("button", { name: "Try fullscreen preview" }).click()

  const preview = page.getByRole("dialog", { name: "Preview Bubbles" })
  const host = preview.getByTestId("clock-trial-background")
  const effect = host.locator(bubbleEffect)
  const status = preview.getByRole("status")
  const pollFrame = <T,>(read: () => Promise<T>) => expect.poll(async () => {
    await page.clock.fastForward(50)
    return read()
  }, { intervals: [100], timeout: 20_000 })
  try {
    await pollFrame(() => status.textContent()).toBe("Preview playing")
    await pollFrame(() => page.locator("html").getAttribute("data-bubbles-gpu-held")).toBe("true")
    await expect(effect).toHaveAttribute("data-active-renderer", "css")
    await expect(host.locator("canvas")).toHaveCount(0)
    const layer = host.locator(bubbleLayer)
    await expect(layer).toBeVisible()
    const rendered = await host.screenshot({ animations: "disabled", scale: "css" })
    const previousVisibility = await layer.evaluate((element: HTMLElement) => {
      const previous = element.style.visibility
      element.style.visibility = "hidden"
      return previous
    })
    let hidden: Buffer
    try {
      // Compare the real painted scene to the same paused moment with only
      // the authored bubble layer hidden. Gradient and Clock stay in both.
      hidden = await host.screenshot({ animations: "disabled", scale: "css" })
    } finally {
      await layer.evaluate((element: HTMLElement, previous) => {
        element.style.visibility = previous
      }, previousVisibility)
    }
    const changed = await page.evaluate(async ({ rendered, hidden }) => {
      async function pixels(data: string) {
        const bytes = Uint8Array.from(atob(data), (byte) => byte.charCodeAt(0))
        const image = await createImageBitmap(new Blob([bytes], { type: "image/png" }))
        const context = new OffscreenCanvas(image.width, image.height).getContext("2d")!
        context.drawImage(image, 0, 0)
        const rgba = context.getImageData(0, 0, image.width, image.height).data
        image.close()
        return rgba
      }
      const visiblePixels = await pixels(rendered)
      const hiddenPixels = await pixels(hidden)
      if (visiblePixels.length !== hiddenPixels.length) return 0
      let count = 0
      for (let i = 0; i < visiblePixels.length; i += 4) {
        if (Math.abs(visiblePixels[i] - hiddenPixels[i]) > 8 ||
            Math.abs(visiblePixels[i + 1] - hiddenPixels[i + 1]) > 8 ||
            Math.abs(visiblePixels[i + 2] - hiddenPixels[i + 2]) > 8) count++
      }
      return count
    }, { rendered: rendered.toString("base64"), hidden: hidden.toString("base64") })
    expect(changed).toBeGreaterThan(100)
  } finally {
    await page.evaluate(() => Reflect.get(window, "releaseBubblesTrialGpu")())
  }
  // Let ResizeObserver retry GPU startup without resizing the native fullscreen window.
  const originalWidth = await effect.evaluate((element: HTMLElement) => {
    const width = element.style.width
    element.style.width = `${element.getBoundingClientRect().width - 1}px`
    return width
  })
  try {
    await pollFrame(() => effect.getAttribute("data-active-renderer")).toBe("webgl")
  } finally {
    await effect.evaluate((element: HTMLElement, width) => { element.style.width = width }, originalWidth)
  }
  await pollFrame(() => effect.getAttribute("data-active-renderer")).toBe("webgl")
  await expect(page.locator("html")).toHaveAttribute("data-bubbles-trial-first-paint",
    JSON.stringify({ opacity: "1", status: "Preview playing" }))
  await expect(preview.getByRole("timer", { name: "Current time" })).toBeVisible()

  await preview.getByRole("button", { name: "Gentle motion" }).click()
  await expect(host.locator(bubbleLayer)).toHaveCSS("opacity", "0.4")
  await expect(host.locator("canvas")).toHaveCount(0)
  await expect(host.locator('[class*="bubbleOrbOne"]')).toHaveCSS("animation-duration", "60s")
  await expect(status).toHaveText("Preview playing")
  expect(await savedSettings(page)).toEqual(original)
  await preview.getByRole("button", { name: "Reset to defaults" }).click()
  await pollFrame(() => effect.getAttribute("data-active-renderer")).toBe("webgl")
  await loseWebGL(host.locator("canvas"))
  await pollFrame(() => host.locator("canvas").count()).toBe(0)
  await expectCss(host, 40)
  await expect(status).toHaveText("Preview playing")
  await preview.getByRole("button", { name: "End preview" }).click()
  await expect(preview).toHaveCount(0)
  expect(await savedSettings(page)).toEqual(original)
})

testWebGL.describe("registered Note 8 fullscreen Bubbles", () => {
  testWebGL.use({ viewport: { width: 846, height: 412 }, deviceScaleFactor: 3.5 })
  const preset = {
    massageLabBubbleSize: 1.8,
    massageLabBubbleSpeed: 1.8,
    massageLabBubbleBlur: 80,
    massageLabBubbleIntensity: 0.6,
    massageLabBubbleBlendStrength: 10,
  }
  const measuredModel = "SM-N950U1"
  const measuredVersion = "119.0.6045.67"

  async function seedBrowserHints(page: Page, model: string, version: string) {
    await page.addInitScript(({ model, version }) => {
      Object.defineProperty(navigator, "userAgentData", {
        configurable: true,
        value: {
          mobile: true,
          platform: "Android",
          async getHighEntropyValues() {
            document.documentElement.dataset.bubblesBrowserChecked = "true"
            return { model, fullVersionList: [{ brand: "Google Chrome", version }] }
          },
        },
      })
    }, { model, version })
  }

  testWebGL("clips the demanding preset only while fullscreen and restores authored CSS on loss", async ({ page, baseURL }) => {
    await seedPremiumClock(page, baseURL!, preset)
    await page.emulateMedia({ reducedMotion: "no-preference" })
    await seedBrowserHints(page, measuredModel, measuredVersion)
    await page.addInitScript(() => {
      const locations = new WeakMap<WebGLUniformLocation, "tileX" | "tileY">()
      const extents = new WeakMap<WebGLRenderingContext, Partial<Record<"tileX" | "tileY", number>>>()
      const lookup = WebGLRenderingContext.prototype.getUniformLocation
      WebGLRenderingContext.prototype.getUniformLocation = function (...args) {
        const location = lookup.apply(this, args)
        const name = args[1]
        if (location && (name === "tileX" || name === "tileY")) locations.set(location, name)
        return location
      }
      const upload = WebGLRenderingContext.prototype.uniform4fv
      WebGLRenderingContext.prototype.uniform4fv = function (...args) {
        const name = args[0] ? locations.get(args[0]) : undefined
        if (name) extents.set(this, { ...extents.get(this), [name]: Array.from(args[1])[3] })
        upload.apply(this, args)
      }
      const draw = WebGLRenderingContext.prototype.drawArrays
      WebGLRenderingContext.prototype.drawArrays = function (...args) {
        const tile = extents.get(this)
        if (tile?.tileX !== undefined && tile.tileY !== undefined) {
          document.documentElement.dataset.tileExtents = JSON.stringify([tile.tileX, tile.tileY])
        }
        extents.delete(this)
        draw.apply(this, args)
      }
    })
    await page.goto("/clock")
    const host = page.getByTestId("chimer-premium-background")
      .and(page.locator('[data-background-fallback-only="false"]'))
    const effect = host.locator(bubbleEffect)
    const clock = page.getByTestId("running-current-time")
    const assertCss = async () => {
      await expect(effect).toHaveAttribute("data-active-renderer", "css")
      await expect(host.locator(bubbleLayer)).toHaveCSS("opacity", "0.6")
      await expect(host.locator(bubbleLayer)).toHaveCSS("visibility", "visible")
      await expect(host.locator(bubbleLayer)).toHaveCSS("filter", /blur\(40px\)$/)
      await expect(host.locator("canvas")).toHaveCount(0)
      await expect(clock).toBeVisible()
    }
    await assertCss()
    await expect(page.locator("html")).not.toHaveAttribute("data-tile-extents", /./)

    const fullscreen = page.getByRole("button", { name: "Toggle fullscreen" })
    await fullscreen.click()
    await expect(effect).toHaveAttribute("data-active-renderer", "webgl")
    await expect(host.locator("canvas")).toBeVisible()
    await expect(host.locator(bubbleLayer)).toHaveCSS("visibility", "hidden")
    const tileExtents = () => page.locator("html").getAttribute("data-tile-extents")
    await expect.poll(async () => JSON.parse(await tileExtents() ?? "[]")).toHaveLength(2)
    for (const extent of JSON.parse((await tileExtents())!) as number[]) {
      expect(extent).toBeGreaterThan(0)
      expect(extent).toBeLessThanOrEqual(4096)
    }
    await expect(clock).toBeVisible()

    // A CSS transform can move a paused GPU frame without a resize or another draw.
    await effect.evaluate(async element => {
      const animations = element.getAnimations({ subtree: true })
      for (const animation of animations) animation.pause()
      await Promise.all(animations.map(animation => animation.ready))
      await new Promise<void>(resolve => {
        requestAnimationFrame(() => requestAnimationFrame(() => resolve()))
      })
      element.style.transform = "translateX(12px)"
    })
    await assertCss()
    await expect.poll(() => effect.evaluate(element => element.getBoundingClientRect().left)).toBe(12)
    await effect.evaluate(element => element.style.removeProperty("transform"))
    await expect(effect).toHaveAttribute("data-active-renderer", "webgl")
    await expect(host.locator("canvas")).toBeVisible()
    await effect.evaluate(element => {
      for (const animation of element.getAnimations({ subtree: true })) animation.play()
    })

    // Fullscreen exit can retain the same CSS dimensions in headless Chrome.
    await page.evaluate(() => document.exitFullscreen())
    await assertCss()
    // Touch layouts return to the Clock display after a browser fullscreen exit.
    await clock.click()
    await fullscreen.click()
    await expect(effect).toHaveAttribute("data-active-renderer", "webgl")
    await loseWebGL(host.locator("canvas"))
    await assertCss()
    await page.evaluate(() => window.dispatchEvent(new Event("resize")))
    await assertCss()
    await expect.poll(() => savedSettings(page)).toMatchObject({ backgroundId: bubblesId, ...preset })
  })

  for (const [label, model, version] of [
    ["wrong model", "SM-N960U1", measuredVersion],
    ["wrong version", measuredModel, "119.0.6045.193"],
  ]) {
    test(`keeps the ${label} on CSS with the exact fullscreen geometry`, async ({ page, baseURL }) => {
      // The device gate should reject the candidate before requesting WebGL.
      // Count candidate requests from startup independently of hints and GPU support.
      await page.addInitScript(() => {
        let requests = 0
        Object.defineProperty(window, "bubblesWebglRequests", { get: () => requests })
        const getContext = HTMLCanvasElement.prototype.getContext
        Object.defineProperty(HTMLCanvasElement.prototype, "getContext", {
          configurable: true,
          value(this: HTMLCanvasElement, ...args: Parameters<HTMLCanvasElement["getContext"]>) {
            const [type, options] = args
            if (type === "webgl" && options?.alpha === true && options.antialias === false
              && options.premultipliedAlpha === true) {
              requests += 1
            }
            return Reflect.apply(getContext, this, args)
          },
        })
      })
      await seedPremiumClock(page, baseURL!, preset)
      await page.emulateMedia({ reducedMotion: "no-preference" })
      await seedBrowserHints(page, model, version)
      await page.goto("/clock")
      const host = page.getByTestId("chimer-premium-background")
        .and(page.locator('[data-background-fallback-only="false"]'))
      const effect = host.locator(bubbleEffect)
      await page.getByRole("button", { name: "Toggle fullscreen" }).click()
      await expect.poll(() => effect.evaluate(element => {
        const rect = element.getBoundingClientRect()
        return {
          fullscreen: document.fullscreenElement?.contains(element),
          viewport: [innerWidth, innerHeight, devicePixelRatio],
          origin: [Math.round(rect.left), Math.round(rect.top)],
          size: [Math.round(rect.width), Math.round(rect.height)],
        }
      })).toEqual({ fullscreen: true, viewport: [846, 412, 3.5], origin: [0, 0], size: [846, 412] })
      await expect(page.locator("html")).toHaveAttribute("data-bubbles-browser-checked", "true")
      await expect(effect).toHaveAttribute("data-active-renderer", "css")
      await expect(host.locator("canvas")).toHaveCount(0)
      await expect(host.locator(bubbleLayer)).toHaveCSS("opacity", "0.6")
      await expect(host.locator(bubbleLayer)).toHaveCSS("visibility", "visible")
      await expect(page.getByTestId("running-current-time")).toBeVisible()
      expect(await page.evaluate(() => Reflect.get(window, "bubblesWebglRequests"))).toBe(0)
    })
  }
})


test.describe("measured Note 8 Hex grid on the ordinary Clock", () => {
  test.use({ viewport: { width: 846, height: 412 }, deviceScaleFactor: 3.5 })

  test("uses the split cache only in the calibrated fullscreen and falls back on paint failure", async ({ page, baseURL }) => {
    const hexId = "massage-lab-hex-grid"
    const preset = { hexGridHexSize: 18, hexGridJointSize: 1, hexGridActivePercent: 60 }
    await seedPremiumClock(page, baseURL!, preset, hexId)
    await page.emulateMedia({ reducedMotion: "no-preference" })
    const paintSample = { x: 590, y: 240, width: 72, height: 72 }
    await page.addInitScript((sample) => {
      Object.defineProperty(navigator, "userAgentData", {
        configurable: true,
        value: {
          platform: "Android",
          mobile: true,
          async getHighEntropyValues() {
            return { model: "SM-N950U1", fullVersionList: [{ brand: "Google Chrome", version: "119.0.6045.67" }] }
          },
        },
      })
      const isContextLost = CanvasRenderingContext2D.prototype.isContextLost
      CanvasRenderingContext2D.prototype.isContextLost = function () {
        if (this.canvas.matches('canvas[class*="hexGridCanvas"]')
          && document.documentElement.dataset.testLoseHexContext === "true") {
          document.documentElement.dataset.testObservedHexLoss = "true"
          return true
        }
        return isContextLost.call(this)
      }
      const sourceIds = new WeakMap<HTMLCanvasElement, number>()
      let previousSource: number | undefined
      let nextSourceId = 1
      const draw = CanvasRenderingContext2D.prototype.drawImage
      CanvasRenderingContext2D.prototype.drawImage = function (...args: [CanvasImageSource, ...number[]]) {
        const visibleHex = this.canvas instanceof HTMLCanvasElement && this.canvas.matches('canvas[class*="hexGridCanvas"]')
        const flags = document.documentElement.dataset
        if (visibleHex && flags.testRejectHexCache === "true") {
          if (flags.testClearedHexCacheSample !== "true") {
            // A cached frame cannot witness an authored repaint after a rejected blit.
            this.save()
            this.resetTransform()
            this.clearRect(sample.x, sample.y, sample.width, sample.height)
            this.restore()
            flags.testClearedHexCacheSample = "true"
          }
          throw new DOMException("Test cache blit failure", "InvalidStateError")
        }
        Reflect.apply(draw, this, args)
        const [source, x, y] = args
        if (!visibleHex || !(source instanceof HTMLCanvasElement) || source.isConnected
          || args.length !== 3 || x !== 0 || y !== 0
          || source.width !== this.canvas.width || source.height !== this.canvas.height) return
        let id = sourceIds.get(source)
        if (id === undefined) {
          id = nextSourceId++
          sourceIds.set(source, id)
        }
        if (previousSource !== undefined && previousSource !== id) {
          document.documentElement.dataset.testHexCacheSources = `${previousSource},${id}`
          previousSource = undefined
        } else {
          previousSource = id
        }
      }
    }, paintSample)
    await page.goto("/clock")
    const clockRegion = page.getByRole("region", { name: "Chimer clock", exact: true })
    const host = clockRegion.getByTestId("chimer-premium-background")
      .and(page.locator('[data-background-fallback-only="false"]'))
    const canvas = host.locator('canvas[class*="hexGridCanvas"]')
    const clock = clockRegion.getByTestId("running-current-time")
    const readPattern = () => canvas.evaluate((element: HTMLCanvasElement, sample) => {
      const pixels = element.getContext("2d")!.getImageData(sample.x, sample.y, sample.width, sample.height).data
      let backdrop = 0
      let tiles = 0
      for (let index = 0; index < pixels.length; index += 4) {
        if (pixels[index + 3] !== 255) continue
        if (pixels[index] === 18 && pixels[index + 1] === 22 && pixels[index + 2] === 26) backdrop++
        else tiles++
      }
      return { joints: backdrop > 10, tiles: tiles > 100 }
    }, paintSample)
    await expect(host).toHaveAttribute("data-background-id", hexId)
    await expect(canvas).toBeVisible()
    await expect(canvas).not.toHaveAttribute("data-hex-grid-renderer", /./)
    await expect(clock).toBeVisible()

    const fullscreen = page.getByRole("button", { name: "Toggle fullscreen" })
    await fullscreen.click()
    await expect(canvas).toHaveAttribute("data-hex-grid-renderer", "split-canvas")
    await expect(canvas).toHaveJSProperty("width", 1269)
    await expect(canvas).toHaveJSProperty("height", 618)
    await expect(clock).toBeVisible()
    await expect.poll(() => savedSettings(page)).toMatchObject({ backgroundId: hexId, ...preset })

    await page.evaluate(() => document.exitFullscreen())
    await expect(canvas).not.toHaveAttribute("data-hex-grid-renderer", /./)
    await expect(canvas).toBeVisible()
    await clock.click()
    await fullscreen.click()
    await expect(canvas).toHaveAttribute("data-hex-grid-renderer", "split-canvas")

    // Only the visible drawing surface is lost. The cache should survive a
    // scheduled frame before the unchanged-size restore can use it again.
    const root = page.locator("html")
    await expect(root).toHaveAttribute("data-test-hex-cache-sources", /^\d+,\d+$/)
    const cacheSources = await canvas.evaluate((element: HTMLCanvasElement) => {
      const flags = document.documentElement.dataset
      flags.testLoseHexContext = "true"
      const sources = flags.testHexCacheSources ?? ""
      delete flags.testHexCacheSources
      element.getContext("2d")!.reset()
      return sources
    })
    expect(cacheSources).toMatch(/^\d+,\d+$/)
    await expect(page.locator("html")).toHaveAttribute("data-test-observed-hex-loss", "true")
    await canvas.evaluate((element: HTMLCanvasElement) => {
      delete document.documentElement.dataset.testLoseHexContext
      element.dispatchEvent(new Event("contextrestored"))
    })
    await expect(canvas).toHaveAttribute("data-hex-grid-renderer", "split-canvas")
    await expect(root).toHaveAttribute("data-test-hex-cache-sources", cacheSources)
    await expect.poll(readPattern).toEqual({ joints: true, tiles: true })

    await page.evaluate(() => { document.documentElement.dataset.testRejectHexCache = "true" })
    await expect(root).toHaveAttribute("data-test-cleared-hex-cache-sample", "true")
    await expect(canvas).not.toHaveAttribute("data-hex-grid-renderer", /./)
    await expect(canvas).toBeVisible()
    await expect(clock).toBeVisible()
    await expect.poll(readPattern).toEqual({ joints: true, tiles: true })

    // Emulate the drawing-state reset of a restored 2D context at unchanged size.
    await canvas.evaluate((element: HTMLCanvasElement) => {
      element.getContext("2d")!.reset()
      element.dispatchEvent(new Event("contextrestored"))
      window.dispatchEvent(new Event("resize"))
    })
    await expect.poll(() => canvas.evaluate((element: HTMLCanvasElement) => {
      const context = element.getContext("2d")!
      return {
        scale: context.getTransform().a,
        smoothing: context.imageSmoothingEnabled,
        farEdgeAlpha: context.getImageData(element.width - 1, element.height - 1, 1, 1).data[3],
      }
    })).toEqual({ scale: 1.5, smoothing: false, farEdgeAlpha: 255 })
    await expect(canvas).toHaveJSProperty("width", 1269)
    await expect(canvas).toHaveJSProperty("height", 618)
    await expect(clock).toBeVisible()
  })
})
