import assert from "node:assert/strict"
import test from "node:test"
import { convergenceFrameSlot, createConvergenceTimeline } from "../components/backgrounds/effects/convergence/timeline.ts"

test("Convergence resumes the same logical slot at a floating-point boundary", () => {
  const frameDurationMs = 1000 / 30
  const advanced = []
  const draw = createConvergenceTimeline({
    frameDurationMs,
    progressScale: 0.005,
    pathPoint: () => ({ x: 0, y: 0, z: 0 }),
    advanceSignals: (_, phase) => advanced.push(phase),
  })
  const scene = { phase: 0, slot: 26, signals: [], seed: 1 }
  draw(scene, 900)
  assert.equal(scene.slot, 27)
  assert.equal(advanced.length, 1)

  const resumed = { ...scene, slot: convergenceFrameSlot(scene.phase * 1000, frameDurationMs) }
  assert.equal(resumed.slot, scene.slot)
  draw(resumed, 930)
  assert.equal(resumed.slot, 27)
  assert.equal(advanced.length, 1)
})
