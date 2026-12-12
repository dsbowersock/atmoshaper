import { expect, test } from "@playwright/test"

const route = "/dev/clock/background-performance"

for (const reducedMotion of ["no-preference", "reduce"] as const) {
  test(`Equalizer repaints in the resize notification with reduced motion ${reducedMotion}`, async ({ page }) => {
    await page.setViewportSize({ width: 640, height: 350 })
    await page.emulateMedia({ reducedMotion })
    await page.addInitScript(() => {
      const prototype = CanvasRenderingContext2D.prototype
      const clearRect = prototype.clearRect
      prototype.clearRect = function (...args) {
        if (this.canvas.closest('[aria-label="Equalizer candidate"]')) {
          const paints = Number(this.canvas.dataset.framePaints ?? "0")
          this.canvas.dataset.framePaints = String(paints + 1)
        }
        return clearRect.apply(this, args)
      }
      const NativeResizeObserver = window.ResizeObserver
      window.ResizeObserver = class extends NativeResizeObserver {
        constructor(callback: ResizeObserverCallback) {
          super((entries, observer) => {
            callback(entries, observer)
            for (const { target, contentRect } of entries) {
              const canvas = target.querySelector<HTMLCanvasElement>(":scope > canvas")
              if (!canvas || !target.closest('[aria-label="Equalizer candidate"]')) continue
              const { width, height } = contentRect
              if (width !== canvas.width || height !== canvas.height || width < 64 || height < 64) continue
              const pixels = canvas.getContext("2d")?.getImageData(width / 2 - 32, height - 48, 64, 32).data
              const painted = pixels?.some((value, index) => index % 4 === 3 && value > 0)
              // Read after resize clears the buffer and before a later frame can mask the gap.
              canvas.dataset.resizePaint = `${width}x${height}:${Boolean(painted)}`
            }
          })
        }
      }
    })

    await page.goto(`${route}?effect=massage-lab-aurora-bars&variant=candidate`)
    const canvas = page.getByRole("region", { name: "Equalizer candidate" }).locator("canvas")
    await expect(canvas).toBeVisible()
    await expect(canvas).toHaveJSProperty("width", 640)
    await expect(canvas).toHaveAttribute("data-frame-paints", /^[1-9]\d*$/)
    const framePaints = await canvas.evaluate(async element => {
      const read = () => Number(element.getAttribute("data-frame-paints"))
      const before = read()
      for (let frame = 0; frame < 5; frame += 1) {
        await new Promise(resolve => requestAnimationFrame(resolve))
      }
      return { before, after: read() }
    })
    if (reducedMotion === "reduce") {
      expect(framePaints.after).toBe(framePaints.before)
    } else {
      expect(framePaints.after).toBeGreaterThan(framePaints.before)
    }

    await page.setViewportSize({ width: 700, height: 400 })
    await expect(canvas).toHaveAttribute("data-resize-paint", "700x400:true")
    await expect(canvas).toBeVisible()
  })
}

test("Equalizer uses eight authored bars at 4K and recovers Canvas on the same mount", async ({ page }) => {
  await page.setViewportSize({ width: 640, height: 350 })
  await page.emulateMedia({ reducedMotion: "reduce" })
  await page.goto(`${route}?effect=massage-lab-aurora-bars&variant=candidate&settings=custom`)
  const scene = page.getByRole("region", { name: "Equalizer candidate" })
  const canvas = scene.locator("canvas")
  const bars = scene.locator('[class*="auroraBarsTrack"] > span')
  await expect(canvas).toBeVisible()
  await expect(canvas).toHaveJSProperty("width", 640)
  const originalCanvas = await canvas.elementHandle()

  await page.setViewportSize({ width: 3840, height: 2160 })
  await expect(canvas).toHaveJSProperty("width", 3840)
  await expect(canvas).toBeHidden()
  await expect(bars).toHaveCount(8)
  await expect(bars.first()).toBeVisible()
  await expect(bars.first().locator("span")).toHaveCSS("filter", "blur(18px)")

  await page.setViewportSize({ width: 640, height: 350 })
  await expect(canvas).toHaveJSProperty("width", 640)
  await expect(canvas).toBeVisible()
  await expect(bars.first()).toBeHidden()
  expect(await canvas.evaluate((element, original) => element === original, originalCanvas)).toBe(true)
  expect(await canvas.evaluate((element: HTMLCanvasElement) => {
    const pixels = element.getContext("2d")?.getImageData(288, 302, 64, 32).data
    return pixels?.some((value, index) => index % 4 === 3 && value > 0)
  })).toBe(true)
})


test("Equalizer repaints a tile lost and restored between paused frames", async ({ page }) => {
  await page.setViewportSize({ width: 640, height: 350 })
  await page.emulateMedia({ reducedMotion: "reduce" })
  await page.goto(`${route}?effect=massage-lab-aurora-bars&variant=candidate`)
  const scene = page.getByRole("region", { name: "Equalizer candidate" })
  const canvas = scene.locator("canvas")
  await expect(canvas).toBeVisible()

  const recovery = await canvas.evaluate((display: HTMLCanvasElement) => {
    const context = display.getContext("2d")
    if (!context) throw new Error("Equalizer display context missing")
    const drawImage = context.drawImage
    const drawn: HTMLCanvasElement[] = []
    context.drawImage = new Proxy(drawImage, {
      apply(original, receiver, args) {
        if (args[0] instanceof HTMLCanvasElement) drawn.push(args[0])
        return Reflect.apply(original, receiver, args)
      },
    })
    try {
      document.dispatchEvent(new Event("visibilitychange"))
      const original = drawn[0]
      const tileContext = original?.getContext("2d")
      if (!tileContext) throw new Error("Equalizer did not use a cached tile")
      tileContext.clearRect(0, 0, original.width, original.height)
      original.dispatchEvent(new Event("contextlost"))
      original.dispatchEvent(new Event("contextrestored"))
      drawn.length = 0

      // No resize occurs here. The same height bucket still needs its bitmap.
      document.dispatchEvent(new Event("visibilitychange"))
      const restored = drawn[0]
      const pixels = restored?.getContext("2d")?.getImageData(0, 0, restored.width, restored.height).data
      return {
        newTile: Boolean(restored && restored !== original),
        hasPaintedPixels: pixels?.some((value, index) => index % 4 === 3 && value > 0) ?? false,
      }
    } finally {
      context.drawImage = drawImage
    }
  })
  expect(recovery).toEqual({ newTile: true, hasPaintedPixels: true })
  await expect(canvas).toBeVisible()
})
