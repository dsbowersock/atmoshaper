import { expect, test } from "@playwright/test"

const route = "/dev/clock/background-performance"

for (const reducedMotion of ["no-preference", "reduce"] as const) {
  test(`Equalizer repaints in the resize notification with reduced motion ${reducedMotion}`, async ({ page }) => {
    await page.setViewportSize({ width: 640, height: 350 })
    await page.emulateMedia({ reducedMotion })
    await page.addInitScript(() => {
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
