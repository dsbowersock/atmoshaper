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

testWithWebGL("Bubbles WebGL renders on pause, resize and resume without drawing idle frames", async ({ page }) => {
  await page.setViewportSize({ width: 480, height: 320 })
  await page.addInitScript(() => {
    let draws = 0
    const draw = WebGLRenderingContext.prototype.drawArrays
    WebGLRenderingContext.prototype.drawArrays = function (...args) {
      if (this.canvas instanceof HTMLCanvasElement && this.canvas.closest('[aria-label="Bubbles candidate"]')) {
        draws += 1
      }
      return draw.apply(this, args)
    }
    Object.assign(window, { countBubblesDraws: () => draws })
  })

  await page.goto(`${route}?effect=massage-lab-bubble&variant=candidate&settings=custom`)
  const scene = page.getByRole("region", { name: "Bubbles candidate" })
  const cssLayer = scene.locator('[class*="bubbleGooLayer"]')
  const canvas = scene.locator("canvas")
  const readDraws = () => page.evaluate(() => (
    window as Window & { countBubblesDraws?: () => number }
  ).countBubblesDraws?.() ?? 0)
  // Step over real browser frames so the assertion catches an active idle loop.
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
    const count = await readDraws()
    await waitFrames()
    expect(await readDraws()).toBe(count)
    return count
  }
  const setHidden = (hidden: boolean) => page.evaluate(value => {
    Object.defineProperty(document, "hidden", { configurable: true, value })
    document.dispatchEvent(new Event("visibilitychange"))
  }, hidden)
  const setPaused = (paused: boolean) => scene.evaluate((element, value) => {
    element.dataset.backgroundMotion = value ? "paused" : "playing"
  }, paused)

  await expect(canvas).toBeVisible()
  await expect(cssLayer).toHaveCSS("opacity", "0")
  await expect.poll(readDraws).toBeGreaterThan(7)

  await setPaused(true)
  await expect(cssLayer.locator("span").first()).toHaveCSS("animation-play-state", "paused")
  const paused = await expectIdle()

  const initialWidth = await canvas.evaluate((element: HTMLCanvasElement) => element.width)
  await scene.evaluate(element => { element.style.width = "408px" })
  await expect.poll(() => canvas.evaluate((element: HTMLCanvasElement) => element.width)).toBeLessThan(initialWidth)
  await expect.poll(readDraws).toBeGreaterThan(paused)
  const resized = await expectIdle()
  await expect(cssLayer).toHaveCSS("opacity", "0")

  await setPaused(false)
  await expect.poll(readDraws).toBeGreaterThan(resized + 7)
  await setHidden(true)
  const hidden = await expectIdle()
  await setHidden(false)
  await expect.poll(readDraws).toBeGreaterThan(hidden + 7)

  await setHidden(true)
  await setPaused(true)
  const hiddenAndPaused = await expectIdle()
  await setHidden(false)
  await expect.poll(readDraws).toBe(hiddenAndPaused + 7)
  await expectIdle()

  await canvas.evaluate((element: HTMLCanvasElement) => {
    element.getContext("webgl")?.getExtension("WEBGL_lose_context")?.loseContext()
  })
  await expect(canvas).toHaveCount(0)
  await expect(cssLayer).toHaveCSS("opacity", "0.6")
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
