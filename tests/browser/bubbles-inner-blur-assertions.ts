import { expect, type Page } from "@playwright/test"

type BlurPass = {
  direction: [number, number]
  offsets: number[]
  weights: number[]
  width: number
  height: number
}

/** Verifies CSS-pixel tap spacing from actual WebGL uniform uploads and framebuffer dimensions. */
export async function verifyBubblesInnerBlur(page: Page) {
  await page.addInitScript(() => {
    type PassInput = Omit<BlurPass, "width" | "height">
    type DrawState = { pending: Partial<PassInput>; recorded: BlurPass[] }
    const programs = new WeakMap<WebGLUniformLocation, string>()
    const contexts = new WeakMap<WebGLRenderingContext, DrawState>()
    const surfaces = new WeakMap<HTMLCanvasElement, BlurPass[]>()
    const gl = WebGLRenderingContext.prototype
    const uniformLocation = gl.getUniformLocation
    const uniform2f = gl.uniform2f
    const uniform1fv = gl.uniform1fv
    const drawArrays = gl.drawArrays
    const state = (context: WebGLRenderingContext) => {
      let entry = contexts.get(context)
      if (!entry) {
        entry = { pending: {}, recorded: [] }
        contexts.set(context, entry)
        if (context.canvas instanceof HTMLCanvasElement) surfaces.set(context.canvas, entry.recorded)
      }
      return entry
    }

    gl.getUniformLocation = function (program, name) {
      const location = uniformLocation.call(this, program, name)
      if (location) programs.set(location, name)
      return location
    }
    gl.uniform2f = function (location, x, y) {
      if (location && programs.get(location) === "direction") state(this).pending.direction = [x, y]
      return uniform2f.call(this, location, x, y)
    }
    gl.uniform1fv = function (location, values) {
      const name = location && programs.get(location)
      if (name === "weights[0]") state(this).pending.weights = Array.from(values)
      if (name === "offsets[0]") state(this).pending.offsets = Array.from(values)
      return uniform1fv.call(this, location, values)
    }
    gl.drawArrays = function (...args) {
      const entry = contexts.get(this)
      if (entry && entry.recorded.length < 2) {
        const {direction, offsets, weights} = entry.pending
        if (direction && offsets && weights) {
          const [, , width, height] = this.getParameter(this.VIEWPORT)
          entry.recorded.push({direction, offsets, weights, width, height})
        }
        entry.pending = {}
      }
      return drawArrays.apply(this, args)
    }
    Object.assign(window, { readBubblesInnerPasses: (canvas: HTMLCanvasElement) => surfaces.get(canvas) })
  })

  const canvas = page.locator('[data-active-renderer="webgl"] canvas')
  const readPasses = () => canvas.evaluate((element: HTMLCanvasElement) => {
    const read = (window as Window & { readBubblesInnerPasses?: (canvas: HTMLCanvasElement) => BlurPass[] })
      .readBubblesInnerPasses
    const passes = read?.(element)
    if (passes?.length !== 2) return null
    const {width, height} = element.getBoundingClientRect()
    return passes.map(({direction, offsets, weights, width: passWidth, height: passHeight}) => {
      const spacing = direction[0] * width + direction[1] * height
      const variance = offsets.reduce((sum, offset, index) => sum + 2 * weights[index] * (offset * spacing) ** 2, 0)
      return { sigma: Math.sqrt(variance), weights: weights.length, passWidth, passHeight }
    })
  })
  const expectKernel = async (wide: boolean) => {
    await expect(canvas).toBeVisible()
    const passes = await readPasses()
    expect(passes).not.toBeNull()
    const [horizontal, vertical] = passes!
    expect(horizontal.weights).toBe(9)
    expect(vertical.weights).toBe(wide ? 5 : 9)
    for (const pass of [horizontal, vertical]) {
      expect(pass.sigma).toBeGreaterThan(15)
      expect(pass.sigma).toBeLessThan(16.1)
    }
    expect(Math.abs(horizontal.sigma - vertical.sigma)).toBeLessThan(.45)
    return horizontal.passWidth
  }

  const route = "/dev/clock/background-performance?effect=massage-lab-bubble"
  await page.setViewportSize({ width: 798, height: 332 })
  await page.goto(`${route}&variant=gpu-bubbles&settings=default`)
  await expectKernel(false)
  await page.goto(`${route}&variant=wide-gaussian&settings=custom`)
  const initialWidth = await expectKernel(true)
  await page.setViewportSize({ width: 411, height: 783 })
  await expect.poll(async () => (await readPasses())?.[0]?.passWidth).toBeLessThan(initialWidth)
  await expectKernel(true)
}
