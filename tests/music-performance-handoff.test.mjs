import assert from "node:assert/strict"
import { test } from "node:test"
import { summarizeHandoffBranches, summarizeHandoffPcm } from "../scripts/music-performance/web-handoffs.mjs"

const scenario = {
  scenario: "success", before: false, incumbentId: "a", targetId: "b",
  observations: [{ label: "held-window-start", at: 100 }, { label: "held-preparation", at: 250 }],
  gate: { requests: 1, released: true },
}
const reading = (stationId, at, peak) => ({ stationId, at, source: { peak: 0.1 }, output: { peak } })
const event = (stationId, graphId, phase, at, extras = {}) => ({ stationId, graphId, phase, at, ...extras })

test("aggregate or candidate source signal alone cannot certify replacement output", () => {
  const branches = {
    errors: [], states: [],
    readings: [reading("a", 150, 0.1), reading("a", 310, 0.1), reading("b", 310, 0)],
    events: [event("a", 1, "scheduled", 50), event("b", 2, "scheduled", 300),
      event("b", 2, "source-signal", 301), event("b", 2, "fade", 305, { gain: 1 }),
      event("a", 1, "disposed", 500), event("b", 2, "disposed", 600)],
  }
  const result = summarizeHandoffBranches(branches, scenario)
  assert.equal(result.maximumLiveSchedules, 2)
  assert.equal(result.replacement.sourceThresholdSamples, 1)
  assert.equal(result.replacement.outputThresholdSamples, 0)
  assert.deepEqual(result.checks.filter(check => !check.passed).map(check => check.name), ["replacement actual output exceeded digital threshold"])
})

test("exclusive handoff needs terminal incumbent disposal before the replacement schedule", () => {
  const branches = {
    errors: [], states: [{ pending: "Switching to: B" }],
    readings: [reading("a", 150, 0.1), reading("b", 310, 0.1)],
    events: [event("a", 1, "scheduled", 50), event("a", 1, "disposed", 290),
      event("b", 2, "scheduled", 300), event("b", 2, "fade", 305, { gain: 1 }), event("b", 2, "disposed", 600)],
  }
  const result = summarizeHandoffBranches(branches, scenario)
  assert.equal(result.maximumLiveSchedules, 1)
  assert.equal(result.checks.every(check => check.passed), true)
  branches.events.find(row => row.stationId === "a" && row.phase === "disposed").at = 301
  assert.equal(summarizeHandoffBranches(branches, scenario).checks.find(check => check.name.includes("terminal graph")).passed, false)
})


test("handoff-local PCM coverage retains a paired anomaly after a complete incumbent window", () => {
  const row = (startFrame, fileFrameOffset) => ({ contextId: 0, sampleRate: 1000, startFrame, frames: 100, endFrame: startFrame + 100,
    fileFrameOffset, clockOffsetMs: 0, clockSource: "output-timestamp", aboveThresholdFrames: 100, clippedSamples: 0, maxDelta: 0.001 })
  const windows = [row(0, 0), row(100, 100), row(200, 200), row(290, 300), row(400, 400)]
  assert.equal(summarizeHandoffPcm(windows, 0, 0, 190).outcome, "completed")
  const handoff = summarizeHandoffPcm(windows, 0, 210, 480)
  assert.equal(handoff.outcome, "capture-incomplete")
  assert.equal(handoff.start.frame, 210)
  assert.equal(handoff.end.frame, 480)
  assert.equal(handoff.missingFrames, 10)
  assert.equal(handoff.overlappingFrames, 10)
  assert.equal(handoff.start.fileFrameOffset, 210)
  assert.equal(summarizeHandoffPcm(windows, 0, 210, 600).outcome, "capture-incomplete")
})
