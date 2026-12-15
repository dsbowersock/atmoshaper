import assert from "node:assert/strict"
import test from "node:test"
import {
  createS22ConvergencePacer,
  matchesS22ConvergenceFullscreen,
  resolveS22ConvergenceLimits,
} from "../components/backgrounds/effects/convergence/s22-fullscreen.ts"

const stock = {
  colorBg: "#080808", colorLine: "#005F6F", colorSignal: "#00D9FF",
  useColor2: false, colorSignal2: "#00FFFF", useColor3: false, colorSignal3: "#00B8D4",
  lineCount: 12, signalCount: 12, bloomStrength: 3, bloomRadius: 0.5, spreadHeight: 50, spreadDepth: 0,
  curveLength: 50, straightLength: 100, curvePower: 0.8265, waveSpeed: 2.48, waveHeight: 0.145,
  lineOpacity: 0.557, speedGlobal: 0.345, trailLength: 3,
}
const caps = { lineCount: 12, signalCount: 8, bloomStrength: 1, bloomRadius: 0.35 }

test("the scoped backoff projects stock and demanding settings onto the same measured painter", () => {
  const saved = Object.freeze({ ...stock, lineCount: 64, signalCount: 64, bloomStrength: 6, bloomRadius: 1.5 })
  assert.deepEqual(resolveS22ConvergenceLimits(saved), { ...stock, ...caps })
  assert.deepEqual(resolveS22ConvergenceLimits(stock), { ...stock, ...caps })
  assert.deepEqual(resolveS22ConvergenceLimits({ ...stock, ...caps }), { ...stock, ...caps })
  for (const edit of [
    { useColor2: true }, { colorSignal: "#0000FF" }, { trailLength: 4 },
    { speedGlobal: 1 }, { spreadHeight: 40 }, { lineOpacity: 0.8 },
    { signalCount: 7 }, { bloomStrength: 0.5 }, { bloomRadius: 0.2 },
  ]) {
    assert.equal(resolveS22ConvergenceLimits({ ...stock, ...edit }), undefined)
  }
})

test("the measured backing must be inside native fullscreen on a live 60 Hz display", (t) => {
  const canvas = {}
  const root = { dataset: { atmoshaperConvergenceDisplay: "60" } }
  const doc = { documentElement: root, fullscreenElement: { contains: (node) => node === canvas } }
  const view = { innerWidth: 796, innerHeight: 384, devicePixelRatio: 3.75 }
  const previous = [Object.getOwnPropertyDescriptor(globalThis, "document"), Object.getOwnPropertyDescriptor(globalThis, "window")]
  Object.defineProperties(globalThis, {
    document: { configurable: true, value: doc },
    window: { configurable: true, value: view },
  })
  t.after(() => {
    for (const [index, key] of ["document", "window"].entries()) {
      if (previous[index]) Object.defineProperty(globalThis, key, previous[index])
      else Reflect.deleteProperty(globalThis, key)
    }
  })
  const bounds = { width: 796, height: 384 }
  assert.equal(matchesS22ConvergenceFullscreen(canvas, bounds, 1592, 768), true)
  assert.equal(matchesS22ConvergenceFullscreen(canvas, bounds, 1594, 768), false)
  root.dataset.atmoshaperConvergenceDisplay = ""
  assert.equal(matchesS22ConvergenceFullscreen(canvas, bounds, 1592, 768), false)
  root.dataset.atmoshaperConvergenceDisplay = "60"
  doc.fullscreenElement = null
  assert.equal(matchesS22ConvergenceFullscreen(canvas, bounds, 1592, 768), false)
})

test("the anchored scheduler waits for each slot, skips overruns, and resets on resume", () => {
  const pacer = createS22ConvergencePacer()
  assert.equal(pacer.shouldDraw(116.67, 100), false)
  assert.equal(pacer.shouldDraw(133.34, 100), true)
  assert.equal(pacer.shouldDraw(150, 133.34), false)
  assert.equal(pacer.shouldDraw(215, 133.34), true)
  assert.equal(pacer.shouldDraw(228, 215), true)
  assert.equal(pacer.shouldDraw(230, 228), false)
  pacer.reset()
  assert.equal(pacer.shouldDraw(1000, 0), true)
  assert.equal(pacer.shouldDraw(1032, 1000), true)
})
