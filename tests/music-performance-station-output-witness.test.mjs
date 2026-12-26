import test from 'node:test'
import { EventEmitter } from 'node:events'
import { appendFile, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { diagnosticFailure, diagnosticPath, traceRenderer } from '../scripts/music-performance/renderer-diagnostic.mjs'
import assert from 'node:assert/strict'
import { captureWitnessConfig } from '../scripts/music-performance/capture-witness.mjs'
import { locateCaptureWitnessInterval } from '../scripts/music-performance/capture-witness-report.mjs'
import { observeConcurrentWitnessHold, evaluateConcurrentMixStates, evaluateStationOutputWitness, locateConcurrentWitnessInterval } from '../scripts/music-performance/station-output-witness.mjs'
import { evaluateStationOutputRun, verifyStationOutputFiles } from '../scripts/music-performance/station-output-witness.mjs'
import { assertStationOutputPacket, checkedPcmDestination, validateStationOutputGraph, launchAlternateShell } from '../scripts/music-performance/provenance.mjs'
import { buildWebProbe, resolveStationOutputNode } from '../scripts/music-performance/web-probe.mjs'

const rate = 128
const stationGraph = { graphId: 7, aggregateContextId: 0, stationId: 'chosen', route: 'mixer-station' }

test('alternate dual witness launches only the verified headless shell and rejects driver or browser drift', async () => {
  const launches = []
  let version = '159.0.8154.6'
  let closed = false
  const driver = { launch: async options => {
    launches.push(options)
    return { version: () => version, close: async () => { closed = true } }
  } }
  await assert.rejects(launchAlternateShell(driver, '1.61.0'), /Playwright/)
  assert.equal(launches.length, 0)
  const { profile } = await launchAlternateShell(driver, '1.60.0')
  assert.deepEqual(launches, [{
    executablePath: '/home/derrick/.cache/ms-playwright/chromium_headless_shell-1255/chrome-headless-shell-linux64/chrome-headless-shell',
    headless: true, args: ['--no-sandbox'],
  }])
  assert.equal(profile.browserDriver, 'playwright@1.60.0')
  assert.equal(profile.browserVersion, '159.0.8154.6')
  assert.equal(profile.browserChannel, 'chromium-headless-shell-1255')
  assert.equal(profile.executablePath, launches[0].executablePath)
  version = '148.0.7778.96'
  await assert.rejects(launchAlternateShell(driver, '1.60.0'), /Chromium/)
  assert.equal(closed, true)
})

/** Independent marker starts in the same audio context. Use raw frame offsets
 * rather than the worklet's legacy currentFrame numbering for overlap. */
function stream(id, markerFrame, receivedAt, audible = true, warmup = 0, packetCount = 5) {
  const frames = 128
  const windows = Array.from({ length: packetCount }, (_, ordinal) => {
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

function input(audible = true, seconds = 2) {
  const aggregate = stream(0, 128, 2000, true, 0, seconds + 3)
  const stationOutput = stream(7, 256, 3000, audible, 0, seconds + 3)
  Object.assign(stationOutput.contexts[0], stationGraph, { retiredAt: null })
  stationOutput.errors = []
  stationOutput.mixStates = [{ at: 450, status: 'playing', layers: [
    { id: 'music', kind: 'station', sourceId: 'chosen', volume: .7, muted: false, status: 'playing' },
    { id: 'mask', kind: 'noise', sourceId: 'noise:white', volume: .55, muted: false, status: 'playing' },
  ] }]
  return { stationId: 'chosen', workload: { stationId: 'chosen', visualizer: { at: 500 }, backgroundId: 'massage-lab-moving-gradient', backgroundMotion: 'playing', backgroundRendererObserved: true }, seconds,
    observedEndAt: 6000, concurrentUi: { samples: 4, firstFailureAt: null, clockChanges: 1, firstSampleAt: 500, firstClockChangeAt: 1500,
      latest: { clockText: '12:02', clockVisible: true, visualizerVisible: true, backgroundId: 'massage-lab-moving-gradient', backgroundMotion: 'playing', movingBackgroundActive: true } }, aggregate, stationOutput }
}

/** Drive the runner with one sample per simulated second, including the
 * pre-existing PCM deadline even when the original interval is complete. */
async function observeSamples(update, holdMs = 5000) {
  const data = input(true, holdMs / 1000 - 3)
  let elapsed = 0
  const sample = () => {
    assert.ok(elapsed <= Math.max(holdMs, 65_000), 'observation must finish within the applicable deadline')
    const result = {
      observedEndAt: data.workload.visualizer.at + elapsed,
      workloadUi: { ...data.concurrentUi.latest, playbackState: 'playing', clockText: '12:01' },
      mixStates: data.stationOutput.mixStates, common: {}, witnessComplete: elapsed >= holdMs, timedOut: elapsed > holdMs + 5000,
    }
    update(result, elapsed)
    return result
  }
  const result = await observeConcurrentWitnessHold(data.workload, 45, sample, ms => { elapsed += ms })
  return { elapsed, result, proof: evaluateStationOutputWitness({ ...data, ...result,
    stationOutput: { ...data.stationOutput, mixStates: result.mixStates } }) }
}

test('a short concurrent hold waits for the next minute after both PCM streams complete', async () => {
  const { elapsed, result, proof } = await observeSamples((sample, ms) => {
    if (ms >= 60_000) sample.workloadUi.clockText = '12:02'
  })
  assert.equal(elapsed, 60_000)
  assert.equal(result.concurrentUi.clockChanges, 1)
  assert.equal(result.concurrentUi.witnessCompleteAt, 5500)
  assert.equal(result.concurrentUi.firstClockChangeAt, result.observedEndAt)
  assert.equal(proof.outcome, 'station-output-witnessed-contiguous')
  assert.equal(proof.common.endFrame, 512)
})

test('an earlier minute change adds no extra wait to the requested PCM interval', async () => {
  const { elapsed, proof } = await observeSamples((sample, ms) => {
    if (ms >= 1000) sample.workloadUi.clockText = '12:02'
  })
  assert.equal(elapsed, 5000)
  assert.equal(proof.outcome, 'station-output-witnessed-contiguous')
})

test('a frozen Clock expires without passing the concurrent witness', async () => {
  const { elapsed, proof } = await observeSamples(() => {})
  assert.equal(elapsed, 65_000)
  assert.equal(proof.reason, 'clock-or-moving-background-unobserved')
})

test('a delayed poll cannot certify a Clock change observed beyond the deadline', async () => {
  const late = await observeSamples((sample, ms) => {
    if (ms === 65_000) {
      sample.observedEndAt += 1000
      sample.workloadUi.clockText = '12:02'
    }
  })
  assert.equal(late.proof.reason, 'clock-or-moving-background-unobserved')
  const onTime = await observeSamples((sample, ms) => {
    if (ms === 65_000) sample.workloadUi.clockText = '12:02'
  })
  assert.equal(onTime.proof.outcome, 'station-output-witnessed-contiguous')
})

test('an expired Clock cannot shorten a long PCM hold or be rescued by a later change', async () => {
  const { elapsed, result, proof } = await observeSamples((sample, ms) => {
    if (ms >= 66_000) sample.workloadUi.clockText = '12:02'
  }, 80_000)
  assert.equal(elapsed, 80_000)
  assert.equal(result.witnessComplete, true)
  assert.equal(result.concurrentUi.firstClockChangeAt, 66_500)
  assert.equal(proof.reason, 'clock-or-moving-background-unobserved')
  const long = input(true, 77)
  const onTime = evaluateStationOutputWitness({ ...long, observedEndAt: result.observedEndAt,
    concurrentUi: { ...result.concurrentUi, firstClockChangeAt: 60_500 } })
  assert.equal(onTime.stationProof.coveredSeconds, 77)
  assert.equal(onTime.aggregateProof.coveredSeconds, 78)
})

test('the Clock allowance never extends incomplete PCM acquisition', async t => {
  t.mock.timers.enable({ apis: ['Date'] })
  const missing = await observeSamples((sample, ms) => {
    t.mock.timers.setTime(ms)
    sample.common = null
    sample.witnessComplete = false
    sample.timedOut = false
  })
  assert.equal(missing.elapsed, 45_000)
  const stalled = await observeSamples(sample => { sample.witnessComplete = false })
  assert.equal(stalled.elapsed, 11_000)
})

test('a lost UI or mixer layer ends observation during the extra Clock wait', async () => {
  const ui = await observeSamples((sample, ms) => {
    if (ms >= 7000) sample.workloadUi.visualizerVisible = false
  })
  assert.equal(ui.elapsed, 7000)
  assert.equal(ui.proof.reason, 'concurrent-workload-ui-lost-or-unobserved')
  const mix = await observeSamples((sample, ms) => {
    if (ms >= 7000) sample.mixStates.push({ at: sample.observedEndAt, status: 'paused', layers: [] })
  })
  assert.equal(mix.elapsed, 7000)
  assert.equal(mix.proof.outcome, 'station-output-witness-incomplete')
})

test('a genuine station and aggregate must overlap for the full requested interval', () => {
  const data = input()
  const proof = evaluateStationOutputWitness(data)
  assert.equal(proof.outcome, 'station-output-witnessed-contiguous')
  assert.deepEqual(proof.common, { startFrame: 256, endFrame: 512, sampleRate: rate,
    aggregateHoldSeconds: 3, stationHoldSeconds: 2, stationStartFrameOffset: 0, stationEndFrameOffset: 256,
    commonStartReceivedAt: 3000 })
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

test('one audible packet cannot classify later exact-zero station PCM as musical continuity', () => {
  const data = input()
  const later = data.stationOutput.windows[1]
  later.peak = 0
  later.firstAudibleFrame = null
  later.firstAudibleOffset = null
  later.aboveThresholdFrames = 0
  const proof = evaluateStationOutputWitness(data)
  assert.equal(proof.outcome, 'station-output-witnessed-contiguous')
  assert.equal(proof.qualityDisposition, 'listening-and-artifact-classification-pending')
  assert.deepEqual(proof.stationActivity.windowSeconds, { active: 1, belowThreshold: 0, zero: 1 })
  assert.equal(proof.stationActivity.aboveThresholdFrames, 128)
  assert.deepEqual(proof.stationActivity.groups, [
    { classification: 'active', startFrameOffset: 0, endFrameOffset: 128, frames: 128, windows: 1, seconds: 1 },
    { classification: 'zero', startFrameOffset: 128, endFrameOffset: 256, frames: 128, windows: 1, seconds: 1 },
  ])
})

test('station activity retains exact below-threshold windows and unclassified partial common boundaries', () => {
  const data = input()
  data.aggregate = stream(0, 256, 3000, true, 64)
  const below = data.stationOutput.windows[1]
  below.peak = .000001
  below.firstAudibleFrame = null
  below.firstAudibleOffset = null
  below.aboveThresholdFrames = 0
  const proof = evaluateStationOutputWitness(data)
  assert.equal(proof.outcome, 'station-output-witnessed-contiguous')
  assert.deepEqual(proof.stationActivity.windowFrames, { active: 0, belowThreshold: 128, zero: 0 })
  assert.deepEqual(proof.stationActivity.partialBoundaries, [
    { startFrameOffset: 64, endFrameOffset: 128, frames: 64 },
    { startFrameOffset: 256, endFrameOffset: 320, frames: 64 },
  ])
  assert.equal(proof.stationActivity.partialBoundaryFrames, 128)
  assert.equal(proof.stationActivity.endFrameOffset - proof.stationActivity.startFrameOffset,
    Object.values(proof.stationActivity.windowFrames).reduce((total, value) => total + value, 0) + proof.stationActivity.partialBoundaryFrames)
})

test('the mixer requires the exact white noise source from the first playing snapshot', () => {
  const data = input()
  const initial = data.stationOutput.mixStates[0]
  assert.equal(evaluateConcurrentMixStates([initial], 'chosen', 500, 6000).noiseLayerId, 'mask')
  for (const sourceId of ['white-noise', 'noise:pink', 'noise:unknown']) {
    initial.layers[1].sourceId = sourceId
    const proof = evaluateStationOutputWitness(data)
    assert.equal(proof.reason, 'concurrent-mix-layer-lost-or-unobserved')
    assert.equal(proof.mixProof.firstLossAt, initial.at)
  }
})

test('a stopped or replaced layer fails even if music and masking PCM are present', () => {
  const data = input()
  const initial = data.stationOutput.mixStates[0]
  assert.equal(evaluateConcurrentMixStates([initial], 'chosen', 500, 6000).outcome, 'mix-states-playing-observed')
  for (const change of [layer => { layer.status = 'failed' }, layer => { layer.muted = true },
    layer => { layer.volume = 0 }, layer => { layer.id = 'replacement' }, layer => { layer.sourceId = 'noise:pink' }]) {
    const changed = structuredClone(initial)
    changed.at = 3000
    change(changed.layers[1])
    data.stationOutput.mixStates = [initial, changed, { ...initial, at: 3100 }]
    const proof = evaluateStationOutputWitness(data)
    assert.equal(proof.reason, 'concurrent-mix-layer-lost-or-unobserved')
    assert.equal(proof.mixProof.firstLossAt, 3000)
  }
  data.stationOutput.mixStates = []
  assert.equal(evaluateStationOutputWitness(data).mixProof.outcome, 'mix-state-unobserved')
})

test('real workload needs moving background and Clock change; named synthetic control does not claim real UI', () => {
  const data = input()
  data.concurrentUi.clockChanges = 0
  assert.equal(evaluateStationOutputWitness(data).reason, 'clock-or-moving-background-unobserved')
  data.concurrentUi.clockChanges = 1
  data.workload.backgroundMotion = 'paused'
  assert.equal(evaluateStationOutputWitness(data).reason, 'clock-or-moving-background-unobserved')
  data.workload.backgroundMotion = 'playing'
  data.workload.backgroundId = 'static-gradient'
  data.concurrentUi.latest.backgroundId = 'static-gradient'
  assert.equal(evaluateStationOutputWitness(data).reason, 'clock-or-moving-background-unobserved')
  data.workload.backgroundId = 'massage-lab-moving-gradient'
  data.concurrentUi.latest.backgroundId = 'massage-lab-moving-gradient'
  data.concurrentUi.latest.movingBackgroundActive = false
  assert.equal(evaluateStationOutputWitness(data).reason, 'clock-or-moving-background-unobserved')
  const { observedEndAt: observationEndAt, aggregate, stationOutput, stationId, seconds } = data
  stationOutput.mixStates = []
  const control = evaluateStationOutputWitness({ stationId, seconds, workload: { stationId: 'chosen', visualizer: { at: 500 } },
    observedEndAt: observationEndAt, concurrentUi: { samples: 1, firstFailureAt: null, syntheticControlOnly: true }, aggregate, stationOutput })
  assert.equal(control.outcome, 'station-output-witnessed-contiguous')
  assert.equal(control.mixProof.outcome, 'synthetic-control-only')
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

test('station tap accepts native nodes and the pinned wrapper native-node identity only', () => {
  class NativeNode {}
  const node = new NativeNode()
  assert.equal(resolveStationOutputNode(node, NativeNode), node)
  assert.equal(resolveStationOutputNode({ _nativeAudioNode: node }, NativeNode), node)
  assert.equal(resolveStationOutputNode({ connect() {} }, NativeNode), null)
  assert.equal(resolveStationOutputNode({ _nativeAudioNode: { connect() {} } }, NativeNode), null)
})

test('station witness is opt-in to witnessed raw capture and the generated probe is valid JavaScript', () => {
  assert.throws(() => buildWebProbe({ stationOutputWitness: 'chosen' }), /station output witness/i)
  assert.doesNotThrow(() => new Function(buildWebProbe({ raw: true, witness: true, stationOutputWitness: 'chosen' })))
})

test('final aggregate snapshot includes pre-Play packets and seals the writer before waiting', () => checkFinalSnapshot(false))
test('final dual snapshot waits for both streams and excludes all later worklet packets', () => checkFinalSnapshot(true))

async function checkFinalSnapshot(dual) {
  const monitors = []
  class AudioNode { connect() {} disconnect() {} start() {} }
  class AudioDestinationNode extends AudioNode {}
  class AudioContext extends EventTarget {
    destination = new AudioDestinationNode()
    state = 'running'
    sampleRate = 44100
    currentTime = 0
    audioWorklet = { addModule: async () => {} }
    createGain() { return new AudioNode() }
    createChannelMerger() { return new AudioNode() }
    createBufferSource() { return new AudioNode() }
    createBuffer(_, length) { return { getChannelData: () => new Float32Array(length) } }
  }
  class AudioWorkletNode extends AudioNode {
    port = {}
    constructor() { super(); monitors.push(this) }
  }
  const writes = []
  const window = Object.assign(new EventTarget(), {
    __atmoRegisterStationOutput: async () => {},
    __atmoWritePCM: payload => {
      const pending = Promise.withResolvers()
      writes.push({ ...pending, contextId: payload.contextId })
      return pending.promise
    },
  })
  const globals = { window, document: new EventTarget(), MutationObserver: class { observe() {} },
    AudioNode, AudioDestinationNode, AudioContext, AudioWorkletNode, BaseAudioContext: class {}, OfflineAudioContext: class {} }
  const source = buildWebProbe({ raw: true, witness: true, stationOutputWitness: dual ? 'chosen' : null })
  new Function(...Object.keys(globals), source)(...Object.values(globals))
  const context = new AudioContext()
  const output = Object.assign(new AudioNode(), { context })
  output.connect(context.destination)
  if (dual) window.dispatchEvent(new CustomEvent('massagelab:atmosphere-station-output', { detail: { ...stationGraph, output } }))
  await new Promise(resolve => setImmediate(resolve))
  assert.equal(monitors.length, dual ? 2 : 1)
  const packet = { data: { frames: 128, startFrame: 0, pcm: new Float32Array(256) } }
  if (!dual) {
    monitors[0].port.onmessage(packet)
    writes[0].resolve()
  }
  await window.__atmoPerformance.snapshot()
  for (const monitor of monitors) monitor.port.onmessage(packet)
  let finished = false
  const snapshot = window.__atmoPerformance.snapshot(true).then(value => { finished = true; return value })
  for (const monitor of monitors) monitor.port.onmessage(packet)
  assert.deepEqual(writes.map(row => row.contextId), dual ? [0, 7] : [0, 0])
  writes[0].resolve()
  await new Promise(resolve => setImmediate(resolve))
  assert.equal(finished, false)
  writes[1].reject(Error('write failed'))
  const result = await snapshot
  assert.equal(result.contexts[0].capturedFrames, dual ? 128 : 256)
  if (!dual) {
    assert.deepEqual(result.windows.map(row => row.fileFrameOffset), [0, 128])
    assert.deepEqual(result.errors, ['Error: write failed'])
    return
  }
  assert.equal(result.stationOutput.contexts[0].capturedFrames, 128)
  assert.deepEqual(result.stationOutput.errors, ['Error: write failed'])
}

test('sealed files require both committed streams, exact lengths and no unknown PCM', async t => {
  const output = await mkdtemp(join(tmpdir(), 'music-witness-files-'))
  t.after(() => rm(output, { recursive: true, force: true }))
  const { aggregate, stationOutput } = input()
  const report = { captureContexts: aggregate.contexts, rawEvidence: aggregate.rawEvidence, stationOutputWitness: stationOutput }
  const writes = new Map()
  for (const stream of [aggregate, stationOutput]) {
    const raw = stream.rawEvidence[0]
    raw.file = join(output, raw.contextId + '.f32le')
    writes.set(raw.file, writeFile(raw.file, Buffer.alloc(raw.expectedBytes)))
  }
  const verify = () => verifyStationOutputFiles(output, writes, report)
  assert.equal(await verify(), null)
  const [raw] = aggregate.rawEvidence
  const [branch] = stationOutput.rawEvidence
  await rm(branch.file)
  assert.equal(await verify(), 'unexpected-raw-files')
  await writeFile(branch.file, Buffer.alloc(branch.expectedBytes))
  raw.witnessPacketsWritten++
  assert.equal(await verify(), 'raw-stream-unproven')
  raw.witnessPacketsWritten--
  await appendFile(raw.file, Buffer.alloc(8))
  assert.equal(await verify(), 'raw-file-size-mismatch')
  await writeFile(raw.file, Buffer.alloc(raw.expectedBytes - 8))
  assert.equal(await verify(), 'raw-file-size-mismatch')
  await writeFile(raw.file, Buffer.alloc(raw.expectedBytes))
  await writeFile(join(output, 'unknown.f32le'), Buffer.alloc(8))
  assert.equal(await verify(), 'unexpected-raw-files')
  writes.set(raw.file, Promise.reject(Error('write failed')))
  assert.equal(await verify(), 'raw-write-failed')
})

test('separate run disposition preserves a measured legacy gap and rejects incomplete guards', () => {
  const data = input()
  const witness = { outcome: 'witnessed-contiguous' }
  const report = {
    outcome: 'workload-capture-incomplete', error: null, browserErrors: [], probeErrors: [],
    capture: { outcome: 'completed' }, witnessedCapture: witness, witnessedWorkloadCapture: witness,
    workloadSeconds: data.seconds, workloadCapture: { outcome: 'capture-incomplete', capturedHoldSeconds: 1, observedHoldSeconds: 3 },
    stationOutputWitness: { ...data.stationOutput, disposition: evaluateStationOutputWitness(data),
      concurrentUi: { ...data.concurrentUi, latest: { ...data.concurrentUi.latest, playbackState: 'playing' },
        witnessCompleteAt: 6000, observedEndAt: 6000 } },
    stoppedAt: 6100, controls: [{ label: 'Stop', observedAt: 6100 }, { label: 'state:stopped', observedAt: 6200 }],
  }
  report.stationOutputWitness.contexts[0].retiredAt = 6300
  const original = structuredClone(report)
  assert.deepEqual(evaluateStationOutputRun(report, null), { outcome: 'station-output-run-witnessed-contiguous',
    legacyWorkloadOutcome: 'capture-incomplete', qualityDisposition: 'listening-and-artifact-classification-pending' })
  assert.deepEqual(report, original)
  for (const corrupt of [
    row => { row.error = 'failed' },
    row => { row.probeErrors.push('error') },
    row => { row.browserErrors.push('error') },
    row => { row.capture.outcome = 'capture-incomplete' },
    row => { row.witnessedCapture = null },
    row => { row.witnessedWorkloadCapture = null },
    row => { row.workloadCapture.observedHoldSeconds = 1 },
    row => { row.stationOutputWitness.disposition = null },
    row => { row.stationOutputWitness.concurrentUi.witnessCompleteAt = null },
    row => { row.stationOutputWitness.concurrentUi.latest.playbackState = 'paused' },
    row => { row.stationOutputWitness.contexts[0].retiredAt = null },
    row => { row.stationOutputWitness.contexts[0].retiredAt = 5900 },
    row => { row.controls.pop() },
  ]) {
    const copy = structuredClone(report)
    corrupt(copy)
    assert.equal(evaluateStationOutputRun(copy, null).outcome, 'station-output-run-incomplete', corrupt.toString())
  }
  assert.equal(evaluateStationOutputRun(report, 'raw-file-size-mismatch').outcome, 'station-output-run-incomplete')
})

test('renderer receipts retain crash and packet evidence without free-form browser messages', async t => {
  const output = await mkdtemp(join(tmpdir(), 'music-renderer-'))
  t.after(() => rm(output, { recursive: true, force: true }))
  const page = new EventEmitter()
  const cdp = new EventEmitter()
  const browser = new EventEmitter()
  cdp.send = async () => ({ targetInfo: { targetId: 'selected' } })
  browser.send = async () => {}
  const trace = await traceRenderer(page, { newCDPSession: async () => cdp }, browser, output)
  const marker = 'private-test-value'
  trace.failure(`Target crashed at https://example.invalid/${marker}`)
  page.emit('pageerror', new Error(marker))
  page.emit('console', { type: () => 'error', text: () => `WebGL ${marker}` })
  cdp.emit('Page.lifecycleEvent', { name: marker })
  trace.packet(true, 7, { ordinal: 10, frameOffset: 1280 })
  browser.emit('Target.targetCrashed', { targetId: 'selected', status: marker, errorCode: 5 })
  await trace.finish()
  for (const file of ['renderer-first-crash.json', 'renderer-final.json']) {
    const receipt = await readFile(join(output, file), 'utf8')
    assert.ok(!receipt.includes(marker))
    const { events, packets } = JSON.parse(receipt)
    assert.equal(events.find(event => event.kind === 'failure').category, 'Target crashed')
    assert.equal(events.find(event => event.kind === 'console').category, 'WebGL')
    assert.equal(events.find(event => event.kind === 'Target.targetCrashed').errorCode, 5)
    assert.equal(packets[0].frameOffset, 1280)
  }
})

test('diagnostic error and request categories exclude arbitrary paths, queries and message text', () => {
  const url = new URL('https://example.invalid/private-test-value?key=private-test-value')
  assert.equal(diagnosticFailure(new Error(`Timeout at ${url}`)), 'Timeout')
  assert.equal(diagnosticFailure(new Error('Playback failed before readiness.')), 'playback failed')
  assert.equal(diagnosticFailure(new Error(`Target crashed at ${url}`)), 'Target crashed')
  assert.equal(diagnosticFailure(`AudioWorklet: ${url}`), 'audio')
  assert.equal(diagnosticFailure(url), 'other')
  assert.equal(diagnosticPath(url, false), 'other')
  assert.equal(diagnosticPath(url, true), 'media')
  assert.equal(diagnosticPath(new URL('/music?key=private-test-value', url), false), '/music')
})
