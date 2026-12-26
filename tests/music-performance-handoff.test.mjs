import assert from "node:assert/strict"
import { test } from "node:test"
import { summarizeHandoffBranches, summarizeHandoffPcm, auditHandoffPcm, withHandoffResourceSampling } from "../scripts/music-performance/web-handoffs.mjs"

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


test("a contiguous render timeline cannot hide an active wall-clock stall", () => {
  const make = (frame, clockOffsetMs) => ({ contextId: 0, sampleRate: 1000, startFrame: frame, endFrame: frame + 100, frames: 100,
    clockOffsetMs, fileFrameOffset: frame, aboveThresholdFrames: 100, maxDelta: 0.01 })
  const windows = [make(0, 0), make(100, 1000), make(200, 1000)]
  const result = summarizeHandoffPcm(windows, 0, 20, 1220)
  assert.equal(result.missingFrames, 0)
  assert.equal(result.overlappingFrames, 0)
  assert.equal(result.renderSeconds, 0.2)
  assert.equal(result.observedSeconds, 1.2)
  assert.equal(result.outcome, "capture-incomplete")
  assert.ok(result.coverageIssues.includes("wall-duration-exceeds-render-clock"))
})

test("an unmapped mandatory phase defeats otherwise contiguous whole-window endpoints", () => {
  const make = (frame, clockOffsetMs) => ({ contextId: 0, sampleRate: 1000, startFrame: frame, endFrame: frame + 100, frames: 100,
    clockOffsetMs, fileFrameOffset: frame, aboveThresholdFrames: 100, maxDelta: 0.01 })
  const windows = [make(0, 0), make(100, 400), make(200, 0), make(300, 0)]
  const result = auditHandoffPcm({ windows, context: { id: 0 }, startAt: 20, endAt: 380, stoppedAt: 360,
    observations: [{ label: "required-index-release", at: 150 }] })
  assert.equal(result.activeWindow.outcome, "completed")
  assert.equal(result.outcome, "capture-incomplete")
  assert.equal(result.incompleteActivePhases, 2)
  assert.ok(result.phases.some(phase => phase.required && phase.coverageIssues.includes("unmapped-or-invalid-boundary")))
})

test("observed context closure after explicit Stop is reported independently of valid active coverage", () => {
  const windows = [{ contextId: 0, sampleRate: 1000, startFrame: 0, endFrame: 100, frames: 100, clockOffsetMs: 0, fileFrameOffset: 0, aboveThresholdFrames: 100, maxDelta: 0.01 }]
  const context = { id: 0, stateChanges: [{ at: 110, state: "closed" }] }
  const result = auditHandoffPcm({ windows, context, startAt: 10, endAt: 300, stoppedAt: 90 })
  assert.equal(result.outcome, "completed")
  assert.equal(result.wholeWindow.outcome, "capture-incomplete")
  assert.equal(result.phases.at(-1).classification, "explicit-stop-hold")
  assert.equal(result.phases.at(-1).intentionalInactivityObserved, true)
})

test("handoff resource sampling spans preparation and waits for an in-progress sample to finish", async () => {
  const secondSample = Promise.withResolvers()
  const releaseSample = Promise.withResolvers()
  const operationDone = Promise.withResolvers()
  let samples = 0
  let operationFinished = false
  let receiptCompleted = false
  const receipt = withHandoffResourceSampling(async () => {
    samples += 1
    if (samples === 2) {
      secondSample.resolve()
      await releaseSample.promise
    }
  }, async () => {
    await operationDone.promise
    operationFinished = true
    return "handoff"
  }, 1).then(value => {
    receiptCompleted = true
    return value
  })
  await secondSample.promise
  operationDone.resolve()
  await Promise.resolve()
  assert.equal(operationFinished, true)
  assert.equal(receiptCompleted, false)
  releaseSample.resolve()
  assert.equal(await receipt, "handoff")
  assert.equal(samples, 2)
})

test("a failed handoff stops sampling and a failed sampler defeats a successful result", async () => {
  const sampleStarted = Promise.withResolvers()
  let samples = 0
  const failure = new Error("handoff failed")
  await assert.rejects(withHandoffResourceSampling(async () => {
    samples += 1
    sampleStarted.resolve()
  }, async () => {
    await sampleStarted.promise
    throw failure
  }, 1), error => error === failure)
  assert.equal(samples, 1)
  const sampleFailure = new Error("sampling failed")
  await assert.rejects(withHandoffResourceSampling(async () => {
    throw sampleFailure
  }, async () => "handoff"), error => error === sampleFailure)
})
