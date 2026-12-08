import { expect, test } from "@playwright/test"

const route = "/dev/clock/background-performance"

// This regression requires a real WebGL context on Chromium workers without a GPU.
const testWithWebGL = test.extend({
  launchOptions: { args: ["--use-angle=swiftshader", "--enable-unsafe-swiftshader"] },
})

test("Bubbles keeps the customized movement speed and blend in the comparison", async ({ page }) => {
  const effect = "massage-lab-bubble"
  await page.goto(`${route}?effect=${effect}&settings=custom`)
  const scene = page.getByRole("region", { name: "Bubbles baseline" })
  await expect(scene).toBeVisible()
  const orbs = scene.locator('[class*="bubbleOrbOne"]')
  await expect(orbs).toHaveCSS("animation-duration", "16.6667s")
  await expect(scene.locator("feColorMatrix")).toHaveAttribute("values", / 10 0$/)
})

type BubblesFrameCounts = { output: number; scheduled: number; ran: number }

testWithWebGL("Bubbles WebGL renders only when visible and paints once when paused", async ({ page }) => {
  await page.setViewportSize({ width: 480, height: 320 })
  await page.addInitScript(() => {
    const counts: BubblesFrameCounts = { output: 0, scheduled: 0, ran: 0 }
    Object.defineProperty(document, "hidden", { configurable: true, value: true })

    const draw = WebGLRenderingContext.prototype.drawArrays
    WebGLRenderingContext.prototype.drawArrays = function (...args) {
      if (this.canvas instanceof HTMLCanvasElement
        && this.canvas.closest('[aria-label="Bubbles candidate"]')
        && this.getParameter(this.FRAMEBUFFER_BINDING) === null) {
        counts.output += 1
      }
      return draw.apply(this, args)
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
    Object.assign(window, { readBubblesFrames: () => ({ ...counts }) })
  })

  await page.goto(`${route}?effect=massage-lab-bubble&variant=candidate&settings=custom`)
  const scene = page.getByRole("region", { name: "Bubbles candidate" })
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

  await expect(scene).toBeVisible()
  expect(await expectIdle()).toEqual({ output: 0, scheduled: 0, ran: 0 })
  await expect(canvas).toHaveCount(0)
  await expect(cssLayer).toHaveCSS("opacity", "0.6")
  await setPaused(true)
  await setHidden(false)
  await expect(canvas).toBeVisible()
  await expect(cssLayer).toHaveCSS("opacity", "0")
  expect((await expectIdle()).output).toBe(1)

  await setPaused(false)
  await expect.poll(async () => (await counts())?.ran ?? 0).toBeGreaterThan(1)
  const beforePause = await setPaused(true)
  await expect(cssLayer.locator("span").first()).toHaveCSS("animation-play-state", "paused")
  await expect.poll(async () => (await counts())?.output).toBe(beforePause.output + 1)
  const paused = await expectIdle()
  expect(paused.output).toBe(beforePause.output + 1)
  expect(paused.ran).toBe(beforePause.ran + 1)

  const initialWidth = await width()
  await scene.evaluate(element => { element.style.width = "440px" })
  await expect.poll(width).toBeLessThan(initialWidth)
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
  await expect(cssLayer).toHaveCSS("opacity", "0.6")
  await expectIdle()
})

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

  expect((startRadius - steadyRadius) / outerRadius).toBeCloseTo(0.001, 6)
  expect((steadyRadius - fastRadius) / outerRadius).toBeCloseTo(0.0005, 6)
  expect((fastRadius - resumedRadius) / outerRadius).toBeCloseTo(0.01, 6)
})

for (const settings of ["default", "custom"]) {
  test(`Starlight's cached backdrop preserves the ${settings} scene and moving rays`, async ({ page }) => {
    await page.emulateMedia({ reducedMotion: "reduce" })
    let baselineImage = ""

    for (const variant of ["baseline", "candidate"]) {
      await page.goto(`${route}?effect=massage-lab-light-speed&variant=${variant}&settings=${settings}`)
      const canvas = page.getByRole("region", { name: `Starlight ${variant}` }).locator("canvas")
      const readImage = () => canvas.evaluate((element: HTMLCanvasElement) => element.toDataURL())

      await expect.poll(() => canvas.evaluate((element: HTMLCanvasElement) => element.width)).toBeGreaterThan(300)
      const staticImage = await readImage()

      if (variant === "baseline") {
        baselineImage = staticImage
      } else {
        expect(staticImage === baselineImage).toBe(true)
        await page.emulateMedia({ reducedMotion: "no-preference" })
        await expect.poll(async () => (await readImage()) !== baselineImage).toBe(true)
      }
    }
  })
}
