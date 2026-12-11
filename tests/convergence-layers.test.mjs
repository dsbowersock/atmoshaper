import assert from "node:assert/strict"
import test from "node:test"
import { createConvergenceLayers } from "../components/backgrounds/effects/convergence/layers.ts"

function layerPair() {
  const draws = []
  const makeCanvas = () => {
    const canvas = {
      style: { zIndex: "", willChange: "" }, width: 1692, height: 824,
      setAttribute() {},
      remove() { this.isConnected = false },
    }
    const context = {
      canvas, lost: false,
      isContextLost() { return this.lost },
      drawImage(...args) { draws.push(args) },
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

test("Convergence reports an empty release when neither backing can supply the paused image", () => {
  const { layers, primary, alternate, draws } = layerPair()
  assert.equal(layers.prepare(context => context === alternate.context), true)
  assert.equal(layers.present(), true)
  primary.context.lost = true
  assert.equal(layers.dispose(true), "retained")

  alternate.context.lost = true
  primary.context.lost = false
  assert.equal(layers.dispose(true), "released")
  assert.equal(alternate.canvas.isConnected, false)
  assert.deepEqual(draws, [])
})
