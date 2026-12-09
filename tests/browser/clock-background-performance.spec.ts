import { expect, test, type Page } from "@playwright/test"
import { verifyBubblesInnerBlur } from "./bubbles-inner-blur-assertions"

const route = "/dev/clock/background-performance"

// This regression requires a real WebGL context on Chromium workers without a GPU.
const testWithWebGL = test.extend({
  launchOptions: { args: ["--use-angle=swiftshader", "--enable-unsafe-swiftshader"] },
})

test("Bubbles keeps the customized movement speed and blend in the comparison", async ({ page }) => {
  const effect = "massage-lab-bubble"
  await page.goto(`${route}?effect=${effect}&settings=custom`)
  const scene = page.getByRole("region", { name: "Bubbles baseline" })
  await expect(scene).toHaveAttribute("data-active-renderer", "css")
  const orbs = scene.locator('[class*="bubbleOrbOne"]')
  await expect(orbs).toHaveCSS("animation-duration", "16.6667s")
  await expect(scene.locator("feColorMatrix")).toHaveAttribute("values", / 10 0$/)
})

type BubblesFrameCounts = { output: number; scheduled: number; ran: number }

for (const variant of ["candidate", "gpu-bubbles"] as const) {
  testWithWebGL(`Bubbles WebGL renders only when visible and paints once when paused in ${variant}`,
    ({ page }) => checkBubblesScheduling(page, variant))
}

async function checkBubblesScheduling(page: Page, variant: "candidate" | "gpu-bubbles") {
  await page.setViewportSize({ width: 480, height: 320 })
  await page.addInitScript(sceneLabel => {
    const counts: BubblesFrameCounts = { output: 0, scheduled: 0, ran: 0 }
    let firstFrameHasVisiblePixels = false
    Object.defineProperty(document, "hidden", { configurable: true, value: true })

    const draw = WebGLRenderingContext.prototype.drawArrays
    WebGLRenderingContext.prototype.drawArrays = function (...args) {
      if (this.canvas instanceof HTMLCanvasElement
        && this.canvas.closest(`[aria-label="${sceneLabel}"]`)
        && this.getParameter(this.FRAMEBUFFER_BINDING) === null) {
        counts.output += 1
        draw.apply(this, args)
        if (counts.output === 1) {
          // Read the actual first output before the browser discards its default framebuffer.
          const width = this.drawingBufferWidth
          const height = this.drawingBufferHeight
          const pixels = new Uint8Array(width * height * 4)
          this.readPixels(0, 0, width, height, this.RGBA, this.UNSIGNED_BYTE, pixels)
          firstFrameHasVisiblePixels = pixels.some((value, index) => index % 4 === 3 && value > 16)
        }
        return
      }
      draw.apply(this, args)
    }
    const request = window.requestAnimationFrame.bind(window)
    window.requestAnimationFrame = callback => {
      if (callback.name !== "renderBubblesFrame") return request(callback)
      counts.scheduled += 1
      return request(time => {
        counts.ran += 1
        callback(time)
      })
    }
    Object.assign(window, {
      readBubblesFrames: () => ({ ...counts }),
      firstBubblesFrameHasVisiblePixels: () => firstFrameHasVisiblePixels,
    })
  }, `Bubbles ${variant}`)

  const settings = variant === "gpu-bubbles" ? "default" : "custom"
  const originalOpacity = settings === "default" ? "1" : "0.6"
  await page.goto(`${route}?effect=massage-lab-bubble&variant=${variant}&settings=${settings}`)
  const scene = page.getByRole("region", { name: `Bubbles ${variant}` })
  const cssLayer = scene.locator('[class*="bubbleGooLayer"]')
  const canvas = scene.locator("canvas")
  const counts = () => page.evaluate(() => (
    window as Window & { readBubblesFrames?: () => BubblesFrameCounts }
  ).readBubblesFrames?.())
  const width = () => canvas.evaluate((element: HTMLCanvasElement) => element.width)
  const waitFrames = () => page.evaluate(() => new Promise<void>(resolve => {
    let remaining = 3
    function step() {
      if (--remaining === 0) resolve()
      else requestAnimationFrame(step)
    }
    requestAnimationFrame(step)
  }))
  const expectIdle = async () => {
    await waitFrames()
    const before = await counts()
    await waitFrames()
    expect(await counts()).toEqual(before)
    return before!
  }
  const setHidden = (hidden: boolean) => page.evaluate(value => {
    Object.defineProperty(document, "hidden", { configurable: true, value })
    document.dispatchEvent(new Event("visibilitychange"))
  }, hidden)
  const setPaused = (paused: boolean) => scene.evaluate((element, value) => {
    const before = (window as Window & { readBubblesFrames?: () => BubblesFrameCounts }).readBubblesFrames?.()
    element.dataset.backgroundMotion = value ? "paused" : "playing"
    return before!
  }, paused)

  const active = scene.locator("[data-active-renderer]")
  await expect(scene).toHaveAttribute("data-requested-variant", variant)
  await expect(active).toHaveAttribute("data-active-renderer", "css")
  expect(await expectIdle()).toEqual({ output: 0, scheduled: 0, ran: 0 })
  await expect(canvas).toHaveCount(0)
  await expect(cssLayer).toHaveCSS("opacity", originalOpacity)
  await setPaused(true)
  await setHidden(false)
  await expect(canvas).toBeVisible()
  await expect(cssLayer).toHaveCSS("opacity", "0")
  await expect(active).toHaveAttribute("data-active-renderer", "webgl")
  expect((await expectIdle()).output).toBe(1)
  expect(await page.evaluate(() => (window as Window & {
    firstBubblesFrameHasVisiblePixels?: () => boolean
  }).firstBubblesFrameHasVisiblePixels?.())).toBe(true)

  await setPaused(false)
  await expect.poll(async () => (await counts())?.ran ?? 0).toBeGreaterThan(1)
  const beforePause = await setPaused(true)
  await expect(cssLayer.locator("span").first()).toHaveCSS("animation-play-state", "paused")
  await expect.poll(async () => (await counts())?.output).toBe(beforePause.output + 1)
  const paused = await expectIdle()
  expect(paused.output).toBe(beforePause.output + 1)
  expect(paused.ran).toBe(beforePause.ran + 1)

  const initialWidth = await width()
  const animations = await cssLayer.evaluateHandle(element => element.getAnimations({ subtree: true }))
  await scene.evaluate(element => { element.style.width = "440px" })
  await expect.poll(width).toBeLessThan(initialWidth)
  expect(await cssLayer.evaluate((element, original) => {
    const current = element.getAnimations({ subtree: true })
    return original.length === 5 && current.length === 5 && original.every(animation => current.includes(animation))
  }, animations)).toBe(true)
  await animations.dispose()
  const visibleResize = await expectIdle()
  expect(visibleResize.output).toBe(paused.output + 1)

  const resizedWidth = await width()
  // Keep the element identity so a paused visibility restore cannot pass by remounting.
  const pausedCanvas = await canvas.elementHandle()
  await setHidden(true)
  expect(await expectIdle()).toEqual(visibleResize)
  await setHidden(false)
  await expect.poll(async () => (await counts())?.output).toBe(visibleResize.output + 1)
  expect(await expectIdle()).toEqual({
    output: visibleResize.output + 1,
    scheduled: visibleResize.scheduled + 1,
    ran: visibleResize.ran + 1,
  })
  expect(await canvas.evaluate((current, previous) => current === previous, pausedCanvas)).toBe(true)

  await setHidden(true)
  const hidden = await expectIdle()
  await scene.evaluate(element => { element.style.width = "408px" })
  await expect(scene).toHaveCSS("width", "408px")
  expect(await expectIdle()).toEqual(hidden)
  expect(await width()).toBe(resizedWidth)
  await setHidden(false)
  await expect.poll(width).toBeLessThan(resizedWidth)
  expect((await expectIdle()).output).toBe(hidden.output + 1)
  await expect(cssLayer).toHaveCSS("opacity", "0")

  const beforeResume = await setPaused(false)
  await expect.poll(async () => (await counts())?.output ?? 0).toBeGreaterThan(beforeResume.output + 1)
  await setHidden(true)
  const hiddenWhileMoving = await expectIdle()
  await setHidden(false)
  await expect.poll(async () => (await counts())?.output ?? 0).toBeGreaterThan(hiddenWhileMoving.output + 1)

  await canvas.evaluate((element: HTMLCanvasElement) => {
    element.getContext("webgl")?.getExtension("WEBGL_lose_context")?.loseContext()
  })
  await expect(canvas).toHaveCount(0)
  await expect(active).toHaveAttribute("data-active-renderer", "css")
  await expect(cssLayer).toHaveCSS("opacity", originalOpacity)
  await expectIdle()
}

testWithWebGL("Bubbles inner Gaussian uses the input density across a wide resize", ({ page }) => verifyBubblesInnerBlur(page))

test("Roaming Sweep keeps all fifty staggered arcs in the grouped-glow candidate", async ({ page }) => {
  const effect = "massage-lab-background-beams"
  for (const variant of ["baseline", "candidate"]) {
    await page.goto(`${route}?effect=${effect}&variant=${variant}&settings=custom`)
    const scene = page.getByRole("region", { name: `Roaming Sweep ${variant}` })
    await expect(scene).toBeVisible()
    await expect(scene.locator("path")).toHaveCount(50)
    await expect(scene.locator("linearGradient animate").first()).toHaveAttribute("dur", "6.111111111111111s")
    await expect(scene.locator("path").first()).toHaveCSS("stroke-width", "2px")
    await expect(scene.locator("path").first()).toHaveCSS("filter", variant === "candidate" ? "none" : /drop-shadow/)
    if (variant === "candidate") {
      await expect(scene.locator("g").first()).toHaveCSS("filter", /drop-shadow.*20px/)
    }
  }
})

test("Descent moves each ring at the approved rate across refresh rates and missed frames", async ({ page }) => {
  await page.addInitScript(() => {
    const requestFrame = window.requestAnimationFrame.bind(window)
    const cancelFrame = window.cancelAnimationFrame.bind(window)
    const callbacks = new Map<number, FrameRequestCallback>()
    let controlledTime: number | undefined
    let ringRadii: number[] = []

    window.requestAnimationFrame = (callback) => {
      const id = requestFrame((time) => {
        if (controlledTime === undefined) {
          callbacks.delete(id)
          callback(time)
        }
      })
      callbacks.set(id, callback)
      return id
    }
    window.cancelAnimationFrame = (id) => {
      callbacks.delete(id)
      cancelFrame(id)
    }

    const clear = CanvasRenderingContext2D.prototype.clearRect
    CanvasRenderingContext2D.prototype.clearRect = function (...args) {
      if (this.canvas.isConnected) ringRadii = []
      return clear.apply(this, args)
    }
    const ellipse = CanvasRenderingContext2D.prototype.ellipse
    CanvasRenderingContext2D.prototype.ellipse = function (...args) {
      if (this.canvas.isConnected) ringRadii.push(args[2])
      return ellipse.apply(this, args)
    }

    Object.assign(window, {
      stepDescentFrame(delta: number) {
        controlledTime = (controlledTime ?? performance.now()) + delta
        const pending = Array.from(callbacks)
        callbacks.clear()
        for (const [id, callback] of pending) {
          cancelFrame(id)
          callback(controlledTime)
        }
        return ringRadii
      },
    })
  })

  await page.goto(`${route}?effect=massage-lab-hole&variant=candidate&settings=custom`)
  const scene = page.getByRole("region", { name: "Descent candidate" })
  await expect(scene.locator("canvas")).toBeVisible()
  const frame = (delta: number) => page.evaluate(
    (value) => (window as Window & { stepDescentFrame?: (delay: number) => number[] })
      .stepDescentFrame!(value),
    delta,
  )

  await expect.poll(async () => (await frame(1000 / 60)).length).toBeGreaterThan(2)
  const [outerRadius, startRadius] = await frame(1000 / 60)
  const [, steadyRadius] = await frame(1000 / 60)
  const [, fastRadius] = await frame(1000 / 120)
  const [, resumedRadius] = await frame(1000 / 6)

  // The sampled ring can wrap during any of the three controlled intervals.
  const normalizedAdvance = (prior: number, next: number) =>
    (((prior - next) / outerRadius) % 1 + 1) % 1
  expect(normalizedAdvance(startRadius, steadyRadius)).toBeCloseTo(0.001, 6)
  expect(normalizedAdvance(steadyRadius, fastRadius)).toBeCloseTo(0.0005, 6)
  expect(normalizedAdvance(fastRadius, resumedRadius)).toBeCloseTo(0.01, 6)
})

testWithWebGL("Descent keeps painting its wire when a same-size resize cannot replace the line canvas", async ({ page }) => {
  await page.setViewportSize({ width: 480, height: 320 })
  await page.emulateMedia({ reducedMotion: "no-preference" })
  await page.addInitScript(() => {
    const probe = { armed: false, rejectedLineCanvases: 0, compositeFrames: 0, wireHasPixels: false }
    Object.assign(window, { descentResizeProbe: probe })

    const getContext = HTMLCanvasElement.prototype.getContext
    Object.defineProperty(HTMLCanvasElement.prototype, "getContext", {
      configurable: true,
      value(this: HTMLCanvasElement, type: string, ...args: unknown[]) {
        // Descent's detached line canvas uses the CSS viewport dimensions,
        // unlike its attached wire and the smaller glow-atlas canvases.
        if (probe.armed && type === "2d" && !this.isConnected && this.width === 480 && this.height === 320) {
          probe.rejectedLineCanvases++
          return null
        }
        return Reflect.apply(getContext, this, [type, ...args])
      },
    })

    const drawArrays = WebGLRenderingContext.prototype.drawArrays
    WebGLRenderingContext.prototype.drawArrays = function (...args) {
      drawArrays.apply(this, args)
      if (!probe.rejectedLineCanvases || !(this.canvas instanceof HTMLCanvasElement)
        || this.canvas.dataset.descentCompositeSurface !== "instanced") return
      if (this.getParameter(this.FRAMEBUFFER_BINDING) === null) {
        probe.compositeFrames++
      } else if (!probe.wireHasPixels) {
        // Read the wire framebuffer before the glow is composited over it.
        const pixels = new Uint8Array(this.canvas.width * this.canvas.height * 4)
        this.readPixels(0, 0, this.canvas.width, this.canvas.height, this.RGBA, this.UNSIGNED_BYTE, pixels)
        probe.wireHasPixels = pixels.some((value, index) => index % 4 === 3 && value > 0)
      }
    }
  })

  await page.goto(`${route}?effect=massage-lab-hole&variant=gpu-instanced&settings=custom`)
  const scene = page.getByRole("region", { name: "Descent gpu-instanced" })
  const activeRenderer = scene.locator("[data-active-renderer]")
  const surface = scene.locator('[data-descent-composite-surface="instanced"]')
  await expect(activeRenderer).toHaveAttribute("data-active-renderer", "canvas-2d-webgl-instanced")
  await expect(scene.locator(":scope > [data-descent-canvas-ready]"))
    .toHaveAttribute("data-descent-canvas-ready", "true")
  await surface.evaluate((canvas) => { canvas.dataset.descentResizeProbe = "original" })

  type ResizeProbe = { armed: boolean; rejectedLineCanvases: number; compositeFrames: number; wireHasPixels: boolean }
  await page.evaluate(() => {
    const probe = (window as Window & { descentResizeProbe?: ResizeProbe }).descentResizeProbe!
    probe.armed = true
    window.dispatchEvent(new Event("resize"))
  })
  const readProbe = () => page.evaluate(() => (window as Window & { descentResizeProbe?: ResizeProbe }).descentResizeProbe!)
  await expect.poll(async () => (await readProbe()).rejectedLineCanvases).toBeGreaterThan(0)
  await expect.poll(async () => (await readProbe()).compositeFrames).toBeGreaterThan(2)
  await expect.poll(async () => (await readProbe()).wireHasPixels).toBe(true)
  await expect(activeRenderer).toHaveAttribute("data-active-renderer", "canvas-2d-webgl-instanced")
  await expect(surface).toHaveAttribute("data-descent-resize-probe", "original")
})

test("Descent re-arms a failed line raster for the new geometry while paused", async ({ page }) => {
  await page.setViewportSize({ width: 480, height: 320 })
  await page.emulateMedia({ reducedMotion: "reduce" })
  await page.addInitScript(() => {
    const getContext = HTMLCanvasElement.prototype.getContext
    Object.defineProperty(HTMLCanvasElement.prototype, "getContext", {
      configurable: true,
      value(this: HTMLCanvasElement, type: string, ...args: unknown[]) {
        if (type === "2d" && !this.isConnected && this.height === 320 &&
          (this.width === 460 || this.width === 440)) {
          const state = document.documentElement.dataset
          const attempts = Number(state.descentResizeLineAttempts || 0) + 1
          state.descentResizeLineAttempts = String(attempts)
          if (this.width === 440 || attempts === 1) return null
        }
        return Reflect.apply(getContext, this, [type, ...args])
      },
    })
  })
  await page.goto(route + "?effect=massage-lab-hole&variant=gpu-instanced&settings=custom")
  const scene = page.getByRole("region", { name: "Descent gpu-instanced" })
  const readiness = scene.locator(":scope > [data-descent-canvas-ready]")
  const layer = scene.locator("[data-active-renderer]")
  await expect(readiness).toHaveAttribute("data-descent-canvas-ready", "true")

  const pausedCanvas = layer.locator("canvas").first()
  const original = await pausedCanvas.evaluate((canvas: HTMLCanvasElement) => canvas.toDataURL())
  await page.evaluate(() => window.dispatchEvent(new Event("resize")))
  const afterDuplicate = await pausedCanvas.evaluate(async (canvas: HTMLCanvasElement) => {
    await new Promise<void>(resolve => requestAnimationFrame(() => resolve()))
    return canvas.toDataURL()
  })
  expect(afterDuplicate).toBe(original)

  await readiness.evaluate(element => {
    const observer = new MutationObserver(() => {
      if (element.getAttribute("data-descent-canvas-ready") === "false") {
        element.setAttribute("data-descent-observed-not-ready", "")
      }
    })
    observer.observe(element, { attributes: true, attributeFilter: ["data-descent-canvas-ready"] })
  })
  // Change element geometry once without a second window resize event.
  await layer.evaluate(element => { element.style.width = "460px" })
  await expect(readiness).toHaveAttribute("data-descent-observed-not-ready", "")
  await expect(readiness).toHaveAttribute("data-descent-canvas-ready", "true")
  await expect(page.locator("html")).toHaveAttribute("data-descent-resize-line-attempts", "2")

  await layer.evaluate(element => {
    delete document.documentElement.dataset.descentResizeLineAttempts
    element.style.width = "440px"
  })
  await expect(page.locator("html")).toHaveAttribute("data-descent-resize-line-attempts", "3")
  await page.evaluate(async () => {
    for (let frame = 0; frame < 12; frame++) {
      await new Promise<void>(resolve => requestAnimationFrame(() => resolve()))
    }
  })
  await expect(readiness).toHaveAttribute("data-descent-canvas-ready", "false")
  await expect(page.locator("html")).toHaveAttribute("data-descent-resize-line-attempts", "3")

  await layer.evaluate(element => { element.style.width = "420px" })
  await expect(readiness).toHaveAttribute("data-descent-canvas-ready", "true")
})

for (const settings of ["default", "custom"]) {
  test(`Starlight's cached backdrop preserves the ${settings} scene and moving rays`, async ({ page }) => {
    await page.emulateMedia({ reducedMotion: "reduce" })
    await page.addInitScript(() => {
      const rayStrokes = new WeakMap<HTMLCanvasElement, number>()
      const stroke = CanvasRenderingContext2D.prototype.stroke
      CanvasRenderingContext2D.prototype.stroke = function (this: CanvasRenderingContext2D, ...args: [] | [Path2D]) {
        Reflect.apply(stroke, this, args)
        // The backdrop only fills or copies pixels. The candidate draws its rays as additive gradients.
        if (this.globalCompositeOperation === "lighter" && this.strokeStyle instanceof CanvasGradient) {
          rayStrokes.set(this.canvas, (rayStrokes.get(this.canvas) ?? 0) + 1)
        }
      }
      Object.assign(window, { readStarlightRayStrokes: (canvas: HTMLCanvasElement) => rayStrokes.get(canvas) ?? 0 })
    })
    let baselineImage = ""

    for (const variant of ["baseline", "candidate"]) {
      await page.goto(`${route}?effect=massage-lab-light-speed&variant=${variant}&settings=${settings}`)
      const canvas = page.getByRole("region", { name: `Starlight ${variant}` }).locator("canvas")
      const readFrame = () => canvas.evaluate((element: HTMLCanvasElement) => ({
        image: element.toDataURL(),
        rays: (window as typeof window & {
          readStarlightRayStrokes: (canvas: HTMLCanvasElement) => number
        }).readStarlightRayStrokes(element),
      }))

      await expect.poll(() => canvas.evaluate((element: HTMLCanvasElement) => element.width)).toBeGreaterThan(300)
      const still = await readFrame()

      if (variant === "baseline") {
        baselineImage = still.image
      } else {
        expect(still.image === baselineImage).toBe(true)
        await page.emulateMedia({ reducedMotion: "no-preference" })
        let first = still
        await expect.poll(async () => {
          first = await readFrame()
          return first.rays > still.rays && first.image !== still.image
        }).toBe(true)
        await expect.poll(async () => {
          const next = await readFrame()
          return next.rays > first.rays && next.image !== first.image
        }).toBe(true)
      }
    }
  })
}

test("candidate routes report the visible fallback if their drawing context is unavailable", async ({ page }) => {
  await page.addInitScript(() => {
    const getContext = HTMLCanvasElement.prototype.getContext
    HTMLCanvasElement.prototype.getContext = function (this: HTMLCanvasElement, type: string, ...args: unknown[]) {
      const roaming = new URLSearchParams(location.search).get("variant") === "canvas"
      if (type === "webgl" || (roaming && type === "2d")) {
        document.documentElement.dataset.qaBlockedRendererContext = type
        return null
      }
      return Reflect.apply(getContext, this, [type, ...args])
    } as typeof getContext
  })

  for (const [effect, variant, fallback] of [
    ["massage-lab-bubble", "candidate", "css"],
    ["massage-lab-background-beams", "canvas", "svg"],
    ["massage-lab-light-speed", "gpu-shadows", "canvas-2d"],
    ["massage-lab-light-speed", "gpu-rays", "canvas-2d"],
  ]) {
    await page.goto(`${route}?effect=${effect}&variant=${variant}`)
    const scene = page.locator(`[data-requested-variant="${variant}"]`)
    await expect(page.locator("html")).toHaveAttribute("data-qa-blocked-renderer-context", variant === "canvas" ? "2d" : "webgl")
    await expect(scene.locator("[data-active-renderer]")).toHaveAttribute("data-active-renderer", fallback)
    await expect(scene.locator("canvas")).toHaveCount(fallback === "canvas-2d" ? 1 : 0)
  }
})

test("the development Canvas comparisons report unavailable until their first draw", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" })
  await page.addInitScript(() => {
    const getContext = HTMLCanvasElement.prototype.getContext
    HTMLCanvasElement.prototype.getContext = function (this: HTMLCanvasElement, type: string, ...args: unknown[]) {
      if (type === "2d" && new URLSearchParams(location.search).has("denyCanvas")) {
        document.documentElement.dataset.qaBlockedRendererContext = type
        return null
      }
      return Reflect.apply(getContext, this, [type, ...args])
    } as typeof getContext
    const canvas2d = CanvasRenderingContext2D.prototype
    for (const method of ["fill", "stroke", "drawImage", "fillRect"] as const) {
      const paint = canvas2d[method]
      Object.defineProperty(canvas2d, method, {
        configurable: true,
        writable: true,
        value(this: CanvasRenderingContext2D, ...args: unknown[]) {
          const active = this.canvas.closest<HTMLElement>("[data-requested-variant] [data-active-renderer]")
          if (active && !active.dataset.statusBeforeCanvasPaint) {
            active.dataset.statusBeforeCanvasPaint = active.dataset.activeRenderer
          }
          return Reflect.apply(paint, this, args)
        },
      })
    }
  })

  for (const [effect, variant] of [["massage-lab-hole", "candidate"], ["massage-lab-light-speed", "baseline"], ["massage-lab-light-speed", "gpu-shadows"]]) {
    const url = `${route}?effect=${effect}&variant=${variant}`
    const active = page.locator("[data-requested-variant] [data-active-renderer]")
    await page.goto(`${url}&denyCanvas`)
    await expect(page.locator("html")).toHaveAttribute("data-qa-blocked-renderer-context", "2d")
    await expect(active).toHaveAttribute("data-active-renderer", "unavailable")
    await page.goto(url)
    await expect(active).toHaveAttribute("data-status-before-canvas-paint", "unavailable")
    await expect(active).toHaveAttribute("data-active-renderer", /^canvas-2d(?:-webgl-shadows)?$/)
  }
})

test("Roaming Sweep preserves the authored glow when Canvas filtering is unavailable", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" })
  await page.addInitScript(() => {
    Object.defineProperty(CanvasRenderingContext2D.prototype, "filter", {
      configurable: true,
      get: () => "none",
      set: () => {},
    })
  })
  const url = `${route}?effect=massage-lab-background-beams&variant=canvas`
  const scene = page.getByRole("region", { name: "Roaming Sweep canvas" })
  const active = scene.locator("[data-active-renderer]")
  await page.goto(`${url}&settings=custom`)
  await expect(active).toHaveAttribute("data-active-renderer", "svg")
  await expect(scene.locator("svg")).toHaveCSS("opacity", "1")
  await expect(scene.locator("path").first()).toHaveCSS("filter", /drop-shadow.*20px/)

  await page.goto(`${url}&settings=zero`)
  await expect(active).toHaveAttribute("data-active-renderer", "canvas-2d")
  await expect(scene.locator("[data-roaming-sweep-canvas]")).toBeVisible()
  await expect(scene.locator("canvas")).toHaveCount(1)
})

test("Roaming Sweep Canvas reports loss and recovery separately from its requested variant", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" })
  await page.goto(`${route}?effect=massage-lab-background-beams&variant=canvas`)
  const scene = page.getByRole("region", { name: "Roaming Sweep canvas" })
  const active = scene.locator("[data-active-renderer]")
  const canvas = scene.locator("[data-roaming-sweep-canvas]")
  await expect(active).toHaveAttribute("data-active-renderer", "canvas-2d")
  await expect(scene.locator("svg")).toHaveCSS("opacity", "0")
  await canvas.dispatchEvent("contextlost")
  await expect(active).toHaveAttribute("data-active-renderer", "svg")
  await expect(canvas).toBeHidden()
  await expect(scene.locator("svg")).toHaveCSS("opacity", "0.82")
  await canvas.dispatchEvent("contextrestored")
  await expect(active).toHaveAttribute("data-active-renderer", "canvas-2d")
  await expect(canvas).toBeVisible()
})

test("Roaming Sweep restores elapsed phase after hidden frames and context loss", async ({ page }) => {
  await page.setViewportSize({ width: 846, height: 412 })
  await page.emulateMedia({ reducedMotion: "no-preference" })
  // Keep the initial Canvas handoff and seek at the same clock time.
  const start = Date.now()
  await page.clock.install({ time: start })
  await page.clock.pauseAt(start + 60_000)
  await page.goto(`${route}?effect=massage-lab-background-beams&variant=canvas`)
  const scene = page.getByRole("region", { name: "Roaming Sweep canvas" })
  const svg = scene.locator("svg")
  const canvas = scene.locator("[data-roaming-sweep-canvas]")
  const active = scene.locator("[data-active-renderer]")
  await expect(active).toHaveAttribute("data-active-renderer", "canvas-2d")
  const soughtAt = await svg.evaluate((element: SVGSVGElement) => {
    element.setCurrentTime(12)
    const soughtAt = performance.now()
    Object.defineProperty(document, "hidden", { configurable: true, value: true })
    document.dispatchEvent(new Event("visibilitychange"))
    return soughtAt
  })
  await page.clock.fastForward(300)
  const { elapsed, phase } = await canvas.evaluate((element, soughtAt) => {
    element.dispatchEvent(new Event("contextlost"))
    const timeline = element.closest("[data-active-renderer]")!.querySelector("svg")!
    return {
      elapsed: (performance.now() - soughtAt) / 1000,
      phase: timeline.getCurrentTime(),
    }
  }, soughtAt)
  expect(elapsed).toBeGreaterThan(0.25)
  expect(Math.abs(phase - (12 + elapsed))).toBeLessThanOrEqual(0.05)
  await expect(active).toHaveAttribute("data-active-renderer", "svg")
  await page.evaluate(() => {
    Object.defineProperty(document, "hidden", { configurable: true, value: false })
    document.dispatchEvent(new Event("visibilitychange"))
  })
  await expect(svg).toHaveCSS("opacity", "0.82")
  await expect.poll(() => svg.evaluate((element: SVGSVGElement) => element.animationsPaused())).toBe(false)
  const fallbackTime = await svg.evaluate((element: SVGSVGElement) => element.getCurrentTime())
  await expect.poll(() => svg.evaluate((element: SVGSVGElement) => element.getCurrentTime()))
    .toBeGreaterThan(fallbackTime + 0.03)
  await expect(active).toHaveAttribute("data-active-renderer", "svg")
  await canvas.dispatchEvent("contextrestored")
  await page.clock.resume()
  await expect(active).toHaveAttribute("data-active-renderer", "canvas-2d")
  const widthBefore = await canvas.evaluate((element: HTMLCanvasElement) => element.width)
  await page.setViewportSize({ width: 480, height: 320 })
  await expect.poll(() => canvas.evaluate((element: HTMLCanvasElement) => element.width)).toBeLessThan(widthBefore)
  await expect(canvas).toBeVisible()
})

for (const variant of ["gpu-shadows", "gpu-rays"] as const) {
  testWithWebGL(`paused Starlight reports ${variant} and falls back on context loss`, async ({ page }) => {
    await page.setViewportSize({ width: 480, height: 320 })
    await page.emulateMedia({ reducedMotion: "reduce" })
    await page.goto(`${route}?effect=massage-lab-light-speed&variant=${variant}`)
    const scene = page.getByRole("region", { name: `Starlight ${variant}` })
    const active = scene.locator("[data-active-renderer]")
    const shadows = scene.locator("[data-starlight-shadows]")
    const renderer = variant === "gpu-rays" ? "canvas-2d-webgl-rays" : "canvas-2d-webgl-shadows"
    await expect(active).toHaveAttribute("data-active-renderer", renderer)
    await expect(shadows).toBeVisible()
    if (variant === "gpu-rays") {
      await page.setViewportSize({ width: 380, height: 515 })
      const source = scene.locator("canvas").first()
      await expect.poll(() => source.evaluate((canvas: HTMLCanvasElement) => {
        const ratio = Math.min(window.devicePixelRatio, 1.5)
        const gpu = canvas.nextElementSibling
        return gpu instanceof HTMLCanvasElement
          && canvas.width === Math.floor(380 * ratio) && canvas.height === Math.floor(515 * ratio)
          && canvas.width === gpu.width && canvas.height === gpu.height
      })).toBe(true)
      await expect(active).toHaveAttribute("data-active-renderer", renderer)
    }
    await shadows.evaluate((canvas: HTMLCanvasElement) => {
      canvas.getContext("webgl")?.getExtension("WEBGL_lose_context")?.loseContext()
    })
    await expect(active).toHaveAttribute("data-active-renderer", "canvas-2d")
    await expect(shadows).toHaveCount(0)
    await expect(scene.locator("canvas")).toBeVisible()
  })
}

testWithWebGL("Starlight reports unavailable when both the GPU and Canvas fallback are lost", async ({ page }) => {
  await page.setViewportSize({ width: 480, height: 320 })
  await page.emulateMedia({ reducedMotion: "reduce" })
  await page.goto(`${route}?effect=massage-lab-light-speed&variant=gpu-rays`)
  const scene = page.getByRole("region", { name: "Starlight gpu-rays" })
  const active = scene.locator("[data-active-renderer]")
  const shadows = scene.locator("canvas[data-starlight-shadows]")
  await expect(active).toHaveAttribute("data-active-renderer", "canvas-2d-webgl-rays")
  await shadows.evaluate((canvas: HTMLCanvasElement) => {
    const fallback = canvas.previousElementSibling as HTMLCanvasElement
    Object.defineProperty(fallback.getContext("2d")!, "isContextLost", { value: () => true })
    canvas.getContext("webgl")?.getExtension("WEBGL_lose_context")?.loseContext()
  })
  await expect(shadows).toHaveCount(0)
  await expect(active).toHaveAttribute("data-active-renderer", "unavailable")
})

for (const motion of ["reduce", "no-preference"] as const) {
  testWithWebGL(`Starlight handles a GPU error when motion changes to ${motion}`, async ({ page }) => {
    await page.setViewportSize({ width: 480, height: 320 })
    await page.emulateMedia({ reducedMotion: motion === "reduce" ? "no-preference" : "reduce" })
    await page.addInitScript(targetMotion => {
      const getError = WebGLRenderingContext.prototype.getError
      WebGLRenderingContext.prototype.getError = function () {
        if (this.canvas instanceof HTMLCanvasElement && this.canvas.hasAttribute("data-starlight-shadows")
          && document.documentElement.hasAttribute("data-qa-fail-starlight-gl")
          && matchMedia("(prefers-reduced-motion: reduce)").matches === (targetMotion === "reduce")) {
          document.documentElement.setAttribute("data-qa-sampled-starlight-error", targetMotion)
          return this.INVALID_OPERATION
        }
        return getError.call(this)
      }
    }, motion)
    await page.goto(`${route}?effect=massage-lab-light-speed&variant=gpu-rays`)
    const scene = page.getByRole("region", { name: "Starlight gpu-rays" })
    const active = scene.locator("[data-active-renderer]")
    await expect(active).toHaveAttribute("data-active-renderer", "canvas-2d-webgl-rays")
    await page.evaluate(() => document.documentElement.setAttribute("data-qa-fail-starlight-gl", ""))
    await page.emulateMedia({ reducedMotion: motion })
    await expect(active).toHaveAttribute("data-active-renderer", "canvas-2d", { timeout: 15_000 })
    await expect(page.locator("html")).toHaveAttribute("data-qa-sampled-starlight-error", motion)
    await expect(scene.locator("[data-starlight-shadows]")).toHaveCount(0)
    await page.emulateMedia({ reducedMotion: "reduce" })
    await expect(scene.locator("canvas")).toBeVisible()
  })
}

testWithWebGL("Starlight attaches allocated halo storage on startup and resize", async ({ page }) => {
  await page.setViewportSize({ width: 480, height: 320 })
  await page.emulateMedia({ reducedMotion: "reduce" })
  await page.addInitScript(() => {
    const allocated = new WeakMap<WebGLTexture, string>()
    const texImage2D = WebGLRenderingContext.prototype.texImage2D
    WebGLRenderingContext.prototype.texImage2D = function (this: WebGLRenderingContext, ...args: unknown[]) {
      Reflect.apply(texImage2D, this, args)
      if (args.length === 9 && args[0] === this.TEXTURE_2D && args[8] === null) {
        const texture = this.getParameter(this.TEXTURE_BINDING_2D) as WebGLTexture | null
        if (texture) allocated.set(texture, `${args[3]}x${args[4]}`)
      }
    } as typeof texImage2D
    const attach = WebGLRenderingContext.prototype.framebufferTexture2D
    WebGLRenderingContext.prototype.framebufferTexture2D = function (target, attachment, textarget, texture, level) {
      // Model the WebView failure that left the framebuffer without a color attachment.
      if (texture && !allocated.has(texture)) return
      attach.call(this, target, attachment, textarget, texture, level)
      if (this.canvas instanceof HTMLCanvasElement && this.canvas.hasAttribute("data-starlight-shadows")) {
        this.canvas.dataset.haloAttachedAt = `${this.canvas.width}x${this.canvas.height}`
        this.canvas.dataset.haloAllocatedAt = texture ? allocated.get(texture) : undefined
      }
    }
  })
  await page.goto(`${route}?effect=massage-lab-light-speed&variant=gpu-rays`)
  const scene = page.getByRole("region", { name: "Starlight gpu-rays" })
  const active = scene.locator("[data-active-renderer]")
  const halo = scene.locator("[data-starlight-shadows]")

  const checkAttachment = async (width: number, height: number) => {
    const ratio = await page.evaluate(() => Math.min(window.devicePixelRatio, 1.5))
    await expect(active).toHaveAttribute("data-active-renderer", "canvas-2d-webgl-rays")
    await expect(halo).toHaveAttribute("data-halo-attached-at", `${Math.floor(width * ratio)}x${Math.floor(height * ratio)}`)
    await expect(halo).toHaveAttribute("data-halo-allocated-at", `${Math.round(width * 0.55)}x${Math.round(height * 0.55)}`)
  }

  await checkAttachment(480, 320)
  await page.setViewportSize({ width: 380, height: 515 })
  await checkAttachment(380, 515)
})

testWithWebGL("Bubbles and Starlight use the allocated default-framebuffer viewport", async ({ page }) => {
  await page.setViewportSize({ width: 480, height: 320 })
  await page.emulateMedia({ reducedMotion: "reduce" })
  await page.addInitScript(() => {
    const prototype = WebGLRenderingContext.prototype
    for (const [property, axis] of [["drawingBufferWidth", "width"], ["drawingBufferHeight", "height"]] as const) {
      const native = Object.getOwnPropertyDescriptor(prototype, property)!
      Object.defineProperty(prototype, property, {
        ...native,
        get(this: WebGLRenderingContext) {
          const canvas = this.canvas
          // Bubbles reads the allocated default buffer while its canvas is still detached.
          if (canvas instanceof HTMLCanvasElement && location.pathname === "/dev/clock/background-performance") {
            return Math.max(1, Math.floor(canvas[axis] / 2))
          }
          return native.get!.call(this)
        },
      })
    }
    const viewport = prototype.viewport
    prototype.viewport = function (x, y, width, height) {
      const canvas = this.canvas
      if (canvas instanceof HTMLCanvasElement && canvas.closest("[data-requested-variant]")
        && this.getParameter(this.FRAMEBUFFER_BINDING) === null) {
        canvas.dataset.defaultViewport = `${width},${height}`
      }
      viewport.call(this, x, y, width, height)
    }
  })

  for (const [effect, variant, activeRenderer, selector] of [
    ["massage-lab-bubble", "candidate", "webgl", "canvas"],
    ["massage-lab-light-speed", "gpu-shadows", "canvas-2d-webgl-shadows", "[data-starlight-shadows]"],
  ]) {
    await page.goto(`${route}?effect=${effect}&variant=${variant}`)
    const scene = page.locator(`[data-requested-variant="${variant}"]`)
    await expect(scene.locator("[data-active-renderer]")).toHaveAttribute("data-active-renderer", activeRenderer)
    const canvas = scene.locator(selector)
    const allocated = await canvas.evaluate((element: HTMLCanvasElement) =>
      [Math.floor(element.width / 2), Math.floor(element.height / 2)].join(","))
    await expect(canvas).toHaveAttribute("data-default-viewport", allocated)
  }
})

for (const [variant, renderer] of [["gpu-composite", "canvas-upload"], ["gpu-instanced", "instanced"]] as const) {
  testWithWebGL(`Descent ${renderer} keeps Canvas ready across pause, resize and context loss`, async ({ page }) => {
    await page.setViewportSize({ width: 480, height: 320 })
    await page.emulateMedia({ reducedMotion: "reduce" })
    await page.goto(`${route}?effect=massage-lab-hole&variant=${variant}&settings=custom`)
    const scene = page.getByRole("region", { name: `Descent ${variant}` })
    const readiness = scene.locator(":scope > [data-descent-canvas-ready]")
    const activeRenderer = scene.locator("[data-active-renderer]")
    const surface = scene.locator(`[data-descent-composite-surface="${renderer}"]`)
    const wire = scene.locator('canvas[class*="massageLabHoleCanvas"]')
    const width = () => wire.evaluate((canvas: HTMLCanvasElement) => canvas.width)
    await expect(readiness).toHaveAttribute("data-descent-canvas-ready", "true")
    await expect(activeRenderer).toHaveAttribute("data-active-renderer", "canvas-2d")
    const originalWidth = await width()
    expect(originalWidth).toBeGreaterThan(0)
    await expect(wire).toHaveCSS("visibility", "visible")
    await expect(surface).toHaveCount(0)

    await page.emulateMedia({ reducedMotion: "no-preference" })
    await expect(surface).toHaveCount(1)
    await expect(wire).toHaveCSS("visibility", "hidden")
    await expect(activeRenderer).toHaveAttribute("data-active-renderer",
      renderer === "instanced" ? "canvas-2d-webgl-instanced" : "canvas-2d-webgl-composite")
    await expect(readiness).toHaveAttribute("data-descent-canvas-ready", "true")
    expect(await width()).toBe(originalWidth)

    if (renderer === "instanced") {
      const controls = readiness
      const glow = scene.locator('[class*="holeGlow"]')
      const requestPause = (paused: boolean) => controls.evaluate((element, value) => {
        element.dataset.backgroundMotion = value ? "paused" : "playing"
      }, paused)
      await requestPause(true)
      await expect(surface).toHaveCount(0)
      await expect(wire).toHaveCSS("visibility", "visible")
      await expect(glow).toHaveCSS("animation-play-state", "paused")
      const paused = await wire.evaluate((canvas: HTMLCanvasElement) => canvas.toDataURL())
      await page.evaluate(() => new Promise<void>(resolve => {
        requestAnimationFrame(() => requestAnimationFrame(() => requestAnimationFrame(() => resolve())))
      }))
      expect(await wire.evaluate((canvas: HTMLCanvasElement) => canvas.toDataURL())).toBe(paused)
      await requestPause(false)
      await expect(glow).toHaveCSS("animation-play-state", "running")
      await expect(surface).toHaveCount(1)
      expect(await width()).toBe(originalWidth)
    }

    await page.setViewportSize({ width: 560, height: 320 })
    await expect.poll(width).toBeGreaterThan(originalWidth)
    await expect(surface).toHaveCount(1)
    await expect.poll(() => surface.evaluate((canvas: HTMLCanvasElement) => canvas.width))
      .toBe(await page.evaluate(() => Math.round(innerWidth * devicePixelRatio)))
    const resizedWidth = await width()

    const setHidden = (hidden: boolean) => page.evaluate(value => {
      Object.defineProperty(document, "hidden", { configurable: true, value })
      document.dispatchEvent(new Event("visibilitychange"))
    }, hidden)
    await setHidden(true)
    await expect(surface).toHaveCount(0)
    await expect(wire).toHaveCSS("visibility", "visible")
    expect(await width()).toBe(resizedWidth)
    await setHidden(false)
    await expect(surface).toHaveCount(1)

    expect(await surface.evaluate((canvas: HTMLCanvasElement) => {
      const loseContext = canvas.getContext("webgl")?.getExtension("WEBGL_lose_context")
      loseContext?.loseContext()
      return Boolean(loseContext)
    })).toBe(true)
    await expect(surface).toHaveCount(0)
    expect(await width()).toBe(resizedWidth)
    await expect(readiness).toHaveAttribute("data-descent-canvas-ready", "true")
    await expect(activeRenderer).toHaveAttribute("data-active-renderer", "canvas-2d")
    const fallbackGlow = scene.locator('[data-descent-fallback-glow] canvas[class*="holeFallbackComposite"]')
    const originalGlow = scene.locator('[class*="holeGlow"]')
    await expect(fallbackGlow).toBeVisible()
    await expect(wire).toHaveCSS("visibility", "hidden")
    await expect(originalGlow).toHaveCSS("visibility", "hidden")
    await setHidden(true)
    await expect(fallbackGlow).toHaveCount(0)
    await expect(originalGlow).toHaveCSS("visibility", "visible")
    await setHidden(false)
    await expect(surface).toHaveCount(0)
    await expect(fallbackGlow).toBeVisible()
    await expect(wire).toHaveCSS("visibility", "hidden")
  })
}

testWithWebGL("Descent keeps route-owned motion when the system cancels its glow animation", async ({ page }) => {
  await page.setViewportSize({ width: 640, height: 400 })
  await page.emulateMedia({ reducedMotion: "no-preference" })
  await page.goto(`${route}?effect=massage-lab-hole&variant=gpu-instanced`)
  const scene = page.getByRole("region", { name: "Descent gpu-instanced" })
  const glow = scene.locator('[class*="holeGlow"]')
  const wire = scene.locator('[class*="massageLabHoleCanvas"]')
  const active = scene.locator("[data-active-renderer]")
  const surface = scene.locator('[data-descent-composite-surface="instanced"]')
  await expect(surface).toBeVisible()

  await page.evaluate(() => document.body.classList.add("chimer-running"))
  await page.emulateMedia({ reducedMotion: "reduce" })
  await expect(glow).toHaveCSS("animation-name", "none")
  await expect(surface).toHaveCount(0)
  await expect(active).toHaveAttribute("data-active-renderer", "canvas-2d")
  await expect(wire).toHaveCSS("visibility", "visible")
  const firstFrame = await wire.evaluate((canvas: HTMLCanvasElement) => canvas.toDataURL())
  await expect.poll(() => wire.evaluate((canvas: HTMLCanvasElement) => canvas.toDataURL())).not.toBe(firstFrame)

  await page.emulateMedia({ reducedMotion: "no-preference" })
  await expect(surface).toBeVisible()
  await expect(active).toHaveAttribute("data-active-renderer", "canvas-2d-webgl-instanced")

  await scene.locator("[data-descent-canvas-ready]").evaluate(element =>
    element.setAttribute("data-background-motion", "paused"))
  await expect(glow).toHaveCSS("animation-play-state", "paused")
  await expect(surface).toHaveCount(0)
  await expect(wire).toBeVisible()
  const pausedFrame = await wire.evaluate((canvas: HTMLCanvasElement) => canvas.toDataURL())
  const afterFrames = await wire.evaluate(async (canvas: HTMLCanvasElement) => {
    for (let frame = 0; frame < 12; frame++) {
      await new Promise(resolve => requestAnimationFrame(resolve))
    }
    return canvas.toDataURL()
  })
  expect(afterFrames).toBe(pausedFrame)

})

testWithWebGL("Descent keeps its Canvas wire and prefiltered glow when WebGL instancing is unavailable", async ({ page }) => {
  await page.setViewportSize({ width: 480, height: 320 })
  await page.emulateMedia({ reducedMotion: "no-preference" })
  await page.addInitScript(() => {
    let atlasBuilds = 0
    const createBitmap = window.createImageBitmap
    Object.defineProperty(window, "createImageBitmap", {
      configurable: true,
      value(...args: unknown[]) {
        if (args[0] instanceof HTMLCanvasElement) atlasBuilds++
        return Reflect.apply(createBitmap, window, args)
      },
    })
    const getExtension = WebGLRenderingContext.prototype.getExtension
    Object.defineProperty(WebGLRenderingContext.prototype, "getExtension", {
      configurable: true,
      value(name: string) {
        if (name === "ANGLE_instanced_arrays" && this.canvas.dataset.descentCompositeSurface === "instanced") {
          document.documentElement.dataset.descentInstancingUnavailable = String(atlasBuilds)
          return null
        }
        return Reflect.apply(getExtension, this, [name])
      },
    })
  })
  await page.goto(`${route}?effect=massage-lab-hole&variant=gpu-instanced&settings=custom`)
  const scene = page.getByRole("region", { name: "Descent gpu-instanced" })
  await expect(page.locator("html")).toHaveAttribute("data-descent-instancing-unavailable", "0")
  await expect(scene.locator("[data-active-renderer]")).toHaveAttribute("data-active-renderer", "canvas-2d")
  await expect(scene.locator("[data-descent-composite-surface]")).toHaveCount(0)
  await expect(scene.locator('[data-descent-fallback-glow] canvas[class*="holeFallbackComposite"]')).toBeVisible()
  await expect(scene.locator('[class*="massageLabHoleCanvas"]')).toHaveCSS("visibility", "hidden")
  await expect(scene.locator('[class*="holeGlow"]')).toHaveCSS("visibility", "hidden")
})

testWithWebGL.describe("Descent output size limit", () => {
  testWithWebGL.use({ viewport: { width: 1400, height: 900 }, deviceScaleFactor: 2 })

  testWithWebGL("Descent instanced retries a smaller viewport without remounting Canvas", async ({ page }) => {
    await page.emulateMedia({ reducedMotion: "no-preference" })
    await page.goto(`${route}?effect=massage-lab-hole&variant=gpu-instanced`)
    const scene = page.getByRole("region", { name: "Descent gpu-instanced" })
    const wire = scene.locator('[class*="massageLabHoleCanvas"]')
    const surface = scene.locator('[data-descent-composite-surface="instanced"]')
    await expect(scene.locator("[data-descent-composite-limit]"))
      .toHaveAttribute("data-descent-composite-limit", "geometry")
    await expect(surface).toHaveCount(0)
    await expect(wire).toHaveCSS("visibility", "visible")
    await wire.evaluate(element => { element.dataset.descentResizeProbe = "original" })

    await page.setViewportSize({ width: 720, height: 480 })
    await expect(surface).toBeVisible()
    await expect(scene.locator("[data-descent-composite-limit]")).toHaveCount(0)
    await expect(wire).toHaveAttribute("data-descent-resize-probe", "original")
    expect(await surface.evaluate((canvas: HTMLCanvasElement) => [canvas.width, canvas.height])).toEqual([1440, 960])
  })
})
