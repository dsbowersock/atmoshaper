import assert from "node:assert/strict"
import test from "node:test"
import { createConvergenceLayers } from "../components/backgrounds/effects/convergence/layers.ts"

function layerPair() {
  const draws = []
  const makeCanvas = () => {
    const canvas = Object.assign(new EventTarget(), {
      style: { zIndex: "", willChange: "" }, width: 1692, height: 824, frame: null,
      setAttribute() {},
      remove() { this.isConnected = false },
    })
    const context = {
      canvas, lost: false,
      isContextLost() { return this.lost },
      drawImage(...args) {
        draws.push(args)
        canvas.frame = args[0].frame
      },
    }
    canvas.getContext = () => context
    return { canvas, context }
  }
  const primary = makeCanvas()
  const alternate = makeCanvas()
  primary.canvas.parentElement = {
    insertBefore(node) { node.isConnected = true },
  }
  primary.canvas.ownerDocument = { createElement: () => alternate.canvas }
  return { primary, alternate, draws, layers: createConvergenceLayers(primary) }
}

test("Convergence keeps the primary image if a prepared context is lost before presentation", () => {
  const { layers, primary, alternate } = layerPair()
  assert.equal(layers.prepare(context => context === alternate.context), true)
  alternate.context.lost = true
  assert.equal(layers.present(), false)
  assert.equal(primary.canvas.style.zIndex, "1")
  assert.equal(alternate.canvas.style.zIndex, "0")
})

test("Convergence swaps healthy layers without a blit and retains the image on pause", () => {
  const { layers, primary, alternate, draws } = layerPair()
  assert.equal(layers.prepare(context => context === alternate.context), true)
  assert.equal(layers.present(), true)
  assert.equal(alternate.canvas.style.zIndex, "1")
  assert.deepEqual(draws, [])
  layers.dispose(true)
  assert.deepEqual(draws, [[alternate.canvas, 0, 0]])
  assert.equal(primary.canvas.style.zIndex, "")
  assert.equal(alternate.canvas.isConnected, false)
})

test("Convergence keeps the alternate visible until the primary context recovers", () => {
  const { layers, primary, alternate, draws } = layerPair()
  assert.equal(layers.prepare(context => context === alternate.context), true)
  assert.equal(layers.present(), true)
  primary.context.lost = true

  assert.equal(layers.dispose(true), "retained")
  assert.equal(alternate.canvas.isConnected, true)
  assert.equal(alternate.canvas.style.zIndex, "1")
  assert.deepEqual(draws, [])

  primary.context.lost = false
  assert.equal(layers.dispose(true), "copied")
  assert.deepEqual(draws, [[alternate.canvas, 0, 0]])
  assert.equal(primary.canvas.style.zIndex, "")
  assert.equal(alternate.canvas.isConnected, false)
})

test("Convergence can discard the paused alternate before the primary context recovers", () => {
  const { layers, primary, alternate, draws } = layerPair()
  assert.equal(layers.prepare(context => context === alternate.context), true)
  assert.equal(layers.present(), true)
  primary.context.lost = true

  assert.equal(layers.dispose(true), "retained")
  assert.equal(layers.dispose(false), "released")
  assert.equal(alternate.canvas.isConnected, false)
  assert.equal(alternate.canvas.width, 1)
  assert.deepEqual(draws, [])
})

test("Convergence requests a repaint when neither backing can supply the paused image", () => {
  const { layers, primary, alternate, draws } = layerPair()
  assert.equal(layers.prepare(context => context === alternate.context), true)
  assert.equal(layers.present(), true)
  primary.context.lost = true
  assert.equal(layers.dispose(true), "retained")

  alternate.context.lost = true
  primary.context.lost = false
  assert.equal(layers.dispose(true), "repaint")
  assert.equal(alternate.canvas.isConnected, false)
  assert.deepEqual(draws, [])
})

test("Convergence releases a blank alternate that restored before the primary", () => {
  const { layers, primary, alternate, draws } = layerPair()
  const pausedPhase = 42.5
  assert.equal(layers.prepare(context => {
    context.canvas.frame = pausedPhase
    return true
  }), true)
  assert.equal(layers.present(), true)
  primary.context.lost = true
  assert.equal(layers.dispose(true), "retained")

  alternate.context.lost = true
  alternate.canvas.frame = null
  alternate.canvas.dispatchEvent(new Event("contextlost"))
  alternate.context.lost = false
  alternate.canvas.dispatchEvent(new Event("contextrestored"))
  primary.context.lost = false

  assert.equal(layers.dispose(true), "repaint")
  assert.equal(alternate.canvas.isConnected, false)
  assert.deepEqual(draws, [])
})

test("Convergence requests the current phase when the visible alternate is lost before pause", () => {
  const { layers, primary, alternate, draws } = layerPair()
  primary.canvas.frame = 40
  assert.equal(layers.prepare(context => {
    context.canvas.frame = 41
    return true
  }), true)
  assert.equal(layers.present(), true)

  alternate.context.lost = true
  assert.equal(layers.dispose(true), "repaint")
  assert.equal(primary.canvas.frame, 40)
  assert.equal(alternate.canvas.isConnected, false)
  assert.deepEqual(draws, [])
})

test("Convergence can prepare a new alternate image after restoration", () => {
  const { layers, primary, alternate, draws } = layerPair()
  assert.equal(layers.prepare(context => context === alternate.context), true)
  alternate.canvas.dispatchEvent(new Event("contextrestored"))
  assert.equal(layers.present(), false)
  assert.equal(primary.canvas.style.zIndex, "1")

  const nextPhase = 43.5
  assert.equal(layers.prepare(context => {
    context.canvas.frame = nextPhase
    return true
  }), true)
  assert.equal(layers.present(), true)
  assert.equal(layers.dispose(true), "copied")
  assert.equal(primary.canvas.frame, nextPhase)
  assert.deepEqual(draws, [[alternate.canvas, 0, 0]])
})
