import test from 'node:test'
import assert from 'node:assert/strict'
import { captureWitnessConfig } from '../scripts/music-performance/capture-witness.mjs'
import { locateCaptureWitnessInterval } from '../scripts/music-performance/capture-witness-report.mjs'
import { evaluateStationOutputWitness, locateConcurrentWitnessInterval } from '../scripts/music-performance/station-output-witness.mjs'
import { assertStationOutputPacket, checkedPcmDestination, validateStationOutputGraph } from '../scripts/music-performance/provenance.mjs'
import { buildWebProbe } from '../scripts/music-performance/web-probe.mjs'

const rate = 128
const stationGraph = { graphId: 7, aggregateContextId: 0, stationId: 'chosen', route: 'mixer-station' }

/** Independent marker starts in the same audio context. Use raw frame offsets
 * rather than the worklet's legacy currentFrame numbering for overlap. */
function stream(id, markerFrame, receivedAt, audible = true, warmup = 0) {
  const frames = 128
  const windows = Array.from({ length: 5 }, (_, ordinal) => {
    const fileFrameOffset = ordinal * frames
    const startFrame = markerFrame + warmup + fileFrameOffset
    const firstAudibleFrame = audible ? startFrame : null
    return { contextId: id, sampleRate: rate, frames, fileFrameOffset, startFrame,
      firstAudibleFrame, firstAudibleOffset: audible ? 0 : null, aboveThresholdFrames: audible ? frames : 0,
      peak: audible ? 0.03 : 0, clockOffsetMs: 0, receivedAt: receivedAt + ordinal * 1000,
      witness: { ordinal, frameOffset: fileFrameOffset, readyFrameOffset: 0, coveredFrames: frames,
        uncoveredFrames: 0, faultFrames: 0, signalFaultQuanta: 0, warmupCoveredFrames: warmup, warmupFaultFrames: 0 } }
  })
  const context = { id, sampleRate: rate, createdAt: 0, attachedAt: 400, capturedFrames: frames * windows.length,
    stateChanges: [{ state: 'running', at: 0 }], witness: { ...captureWitnessConfig,
      scheduledAtContextTime: markerFrame / rate, scheduledAtPerformanceTime: 300, packetCount: windows.length } }
  const rawEvidence = [{ contextId: id, expectedBytes: context.capturedFrames * 8, availableBytes: context.capturedFrames * 8,
    witnessFramesWritten: context.capturedFrames, witnessPacketsWritten: windows.length }]
  return { windows, contexts: [context], rawEvidence, firstSignal: audible ? windows[0] : null, probeErrors: [] }
}

function input(audible = true) {
  const aggregate = stream(0, 128, 2000)
  const stationOutput = stream(7, 256, 3000, audible)
  Object.assign(stationOutput.contexts[0], stationGraph, { retiredAt: null })
  stationOutput.errors = []
  return { stationId: 'chosen', workload: { visualizer: { at: 500 } }, seconds: 2,
    observedEndAt: 6000, concurrentUi: { samples: 4, firstFailureAt: null }, aggregate, stationOutput }
}

test('a genuine station and aggregate must overlap for the full requested interval', () => {
  const data = input()
  const proof = evaluateStationOutputWitness(data)
  assert.equal(proof.outcome, 'station-output-witnessed-contiguous')
  assert.deepEqual(proof.common, { startFrame: 256, endFrame: 512, sampleRate: rate,
    aggregateHoldSeconds: 3, stationHoldSeconds: 2, commonStartReceivedAt: 3000 })
  assert.equal(proof.aggregateProof.coveredSeconds, 3)
  assert.equal(proof.stationProof.coveredSeconds, 2)

  // Two individually two-second captures need not overlap for two seconds.
  const short = input()
  short.observedEndAt = 4500
  assert.equal(evaluateStationOutputWitness(short).outcome, 'station-output-witness-incomplete')
})

test('a marker phase acquired before recording begins is included in the common frame map', () => {
  const data = input()
  data.aggregate = stream(0, 128, 2500, true, 64)
  const result = locateConcurrentWitnessInterval({ context: data.aggregate.contexts[0], signal: data.aggregate.firstSignal,
    interval: locateCaptureWitnessInterval(data.aggregate.windows, data.aggregate.firstSignal, 2) },
  { context: data.stationOutput.contexts[0], signal: data.stationOutput.firstSignal,
    interval: locateCaptureWitnessInterval(data.stationOutput.windows, data.stationOutput.firstSignal, 2) }, 2)
  assert.equal(result.aggregateHoldSeconds, 2.5)
  assert.equal(result.stationHoldSeconds, 2)
})

test('aggregate noise cannot supply the missing station threshold', () => {
  const silent = input(false)
  assert.equal(silent.aggregate.windows[0].peak, 0.03)
  assert.equal(evaluateStationOutputWitness(silent).reason, 'independent-station-or-aggregate-signal-unobserved')
})

test('lost graph identity, retirement, marker, raw frames and concurrent workload fail independently', () => {
  const cases = [
    data => { data.stationOutput.contexts[0].stationId = 'other' },
    data => { data.stationOutput.contexts[0].route = 'direct-station' },
    data => { data.stationOutput.contexts[0].aggregateContextId = 2 },
    data => { data.stationOutput.contexts[0].attachedAt = 501 },
    data => { data.stationOutput.contexts[0].retiredAt = 5500 },
    data => { data.stationOutput.contexts.push({ ...data.stationOutput.contexts[0], id: 8, graphId: 8 }) },
    data => { data.stationOutput.contexts[0].stateChanges.push({ state: 'suspended', at: 3500 }) },
    data => { data.stationOutput.windows[1].witness.faultFrames = 1; data.stationOutput.windows[1].witness.coveredFrames -= 1 },
    data => { data.stationOutput.rawEvidence[0].availableBytes -= 8 },
    data => { data.stationOutput.errors.push('graph write rejected') },
    data => { data.concurrentUi.firstFailureAt = 3100 },
  ]
  for (const corrupt of cases) {
    const data = input()
    corrupt(data)
    assert.equal(evaluateStationOutputWitness(data).outcome, 'station-output-witness-incomplete', corrupt.toString())
  }
  const stopped = input()
  stopped.stationOutput.contexts[0].retiredAt = 6500
  assert.equal(evaluateStationOutputWitness(stopped).outcome, 'station-output-witnessed-contiguous')
})

test('host binding fixes the graph, context and station identity without a shared file namespace', () => {
  const registered = validateStationOutputGraph({ ...stationGraph, contextId: 7, sampleRate: 44100 }, 'chosen')
  const payload = { stationGraph, contextId: 7, sampleRate: 44100 }
  assert.doesNotThrow(() => assertStationOutputPacket(payload, registered))
  assert.throws(() => assertStationOutputPacket({ ...payload, contextId: 8 }, registered), /graph/i)
  assert.throws(() => assertStationOutputPacket({ ...payload, stationGraph: { ...stationGraph, aggregateContextId: 1 } }, registered), /graph/i)
  assert.throws(() => assertStationOutputPacket({ ...payload, stationGraph: { ...stationGraph, stationId: 'other' } }, registered), /graph/i)
  assert.throws(() => assertStationOutputPacket(payload, undefined), /graph/i)
  assert.notEqual(checkedPcmDestination('/tmp/run', 'attempt', 7), checkedPcmDestination('/tmp/run', 'attempt-station-output', 7))
})

test('station witness is opt-in to witnessed raw capture and the generated probe is valid JavaScript', () => {
  assert.throws(() => buildWebProbe({ stationOutputWitness: 'chosen' }), /station output witness/i)
  assert.doesNotThrow(() => new Function(buildWebProbe({ raw: true, witness: true, stationOutputWitness: 'chosen' })))
})
