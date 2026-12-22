import test from 'node:test'
import assert from 'node:assert/strict'
import { createCaptureWitnessState, createCaptureWitnessWindow, readCaptureWitnessFrames, completeCaptureWitnessWindow } from '../scripts/music-performance/capture-witness.mjs'

const small = { periods: [5, 7], scale: 8 }
const channels = (left, right) => [Float32Array.from(left, value => value / 8), Float32Array.from(right, value => value / 8)]

function record(state, pair) {
  const row = createCaptureWitnessWindow(state)
  readCaptureWitnessFrames(state, row, pair, pair[0].length)
  return completeCaptureWitnessWindow(state, row)
}

test('witness records silent pre-start frames and uninterrupted coprime wraps across windows', () => {
  const state = createCaptureWitnessState(small)
  const first = record(state, channels([0, 0, 1, 2], [0, 0, 1, 2]))
  assert.equal(first.ordinal, 0)
  assert.equal(first.frameOffset, 0)
  assert.equal(first.readyFrameOffset, 2)
  assert.equal(first.uncoveredFrames, 2)
  assert.equal(first.coveredFrames, 2)
  assert.equal(first.faultFrames, 0)
  const second = record(state, channels([3, 4, 5, 1, 2, 3], [3, 4, 5, 6, 7, 1]))
  assert.equal(second.ordinal, 1)
  assert.equal(second.frameOffset, 4)
  assert.equal(second.readyFrameOffset, 2)
  assert.equal(second.coveredFrames, 6)
  assert.equal(second.uncoveredFrames, 0)
  assert.equal(second.faultFrames, 0)
})

test('initial inactive input tracks marker phase without claiming unrecorded station frames', () => {
  const state = createCaptureWitnessState(small)
  readCaptureWitnessFrames(state, null, [], 2)
  readCaptureWitnessFrames(state, null, channels([1, 2], [1, 2]), 2)
  const first = record(state, channels([3, 4], [3, 4]))
  assert.equal(first.frameOffset, 0)
  assert.equal(first.readyFrameOffset, 0)
  assert.equal(first.warmupCoveredFrames, 2)
  assert.equal(first.warmupFaultFrames, 0)
  assert.equal(first.coveredFrames, 2)
  const broken = createCaptureWitnessState(small)
  readCaptureWitnessFrames(broken, null, channels([1, 2], [1, 2]), 2)
  readCaptureWitnessFrames(broken, null, [], 2)
  assert.equal(record(broken, channels([5, 1], [5, 6])).warmupFaultFrames, 2)
})

test('witness does not reset or hide skipped, repeated, disconnected or malformed marker frames', () => {
  for (const bad of [
    channels([4, 5], [4, 5]), // skipped expected 3
    channels([1, 2], [1, 2]), // repeated preceding frames
    channels([0, 0], [0, 0]), // marker disconnected after start
    channels([3, 4], [1, 2]), // only one marker restarted
    [Float32Array.of(3 / 8, 4 / 8)], // stereo input missing
  ]) {
    const state = createCaptureWitnessState(small)
    record(state, channels([1, 2], [1, 2]))
    const broken = record(state, bad)
    assert.equal(broken.coveredFrames, 0)
    assert.equal(broken.uncoveredFrames, 0)
    assert.equal(broken.faultFrames, 2)
    assert.equal(broken.readyFrameOffset, 0)
  }
  const state = createCaptureWitnessState(small)
  const misaligned = record(state, channels([2, 3], [1, 2]))
  assert.equal(misaligned.readyFrameOffset, null)
  assert.equal(misaligned.faultFrames, 2)
})

import { validateCaptureWitnessPacket } from '../scripts/music-performance/capture-witness-report.mjs'

function witnessRow(ordinal, frameOffset, overrides = {}) {
  return {
    contextId: 0, sampleRate: 4, frames: 4, fileFrameOffset: frameOffset,
    startFrame: frameOffset, endFrame: frameOffset + 4, firstAudibleFrame: null, firstAudibleOffset: null,
    witness: { ordinal, frameOffset, readyFrameOffset: 0, coveredFrames: 4, uncoveredFrames: 0, faultFrames: 0, signalFaultQuanta: 0, warmupCoveredFrames: 0, warmupFaultFrames: 0 },
    ...overrides,
  }
}

test('host rejects missing, duplicate or inconsistent worklet packet identity independently of arrival count', () => {
  const first = witnessRow(0, 0)
  const next = validateCaptureWitnessPacket(first)
  assert.equal(next.ordinal, 1)
  assert.equal(next.frameOffset, 4)
  const second = witnessRow(1, 4)
  assert.equal(validateCaptureWitnessPacket(second, next).frameOffset, 8)
  assert.throws(() => validateCaptureWitnessPacket(first, next), /witness packet/i)
  assert.throws(() => validateCaptureWitnessPacket(witnessRow(2, 8), next), /witness packet/i)
  assert.throws(() => validateCaptureWitnessPacket({ ...second, fileFrameOffset: 5 }, next), /witness packet/i)
  assert.throws(() => validateCaptureWitnessPacket({ ...second, witness: { ...second.witness, coveredFrames: 3 } }, next), /witness packet/i)
  assert.throws(() => validateCaptureWitnessPacket({ ...second, witness: { ...second.witness, readyFrameOffset: 4 } }, next), /witness packet/i)
})

import { evaluateWitnessedCapture } from '../scripts/music-performance/capture-witness-report.mjs'
import { evaluateCapture } from '../scripts/music-performance/report.mjs'

function witnessedHold() {
  const first = witnessRow(0, 0, { firstAudibleFrame: 1, firstAudibleOffset: 1, aboveThresholdFrames: 3, clockOffsetMs: 0, receivedAt: 1000,
    witness: { ...witnessRow(0, 0).witness, readyFrameOffset: 2, coveredFrames: 2, uncoveredFrames: 2 } })
  const rows = [first, ...[4, 8, 12].map((offset, index) => witnessRow(index + 1, offset, {
    receivedAt: (index + 2) * 1000,
    witness: { ...witnessRow(index + 1, offset).witness, readyFrameOffset: 2 },
  }))]
  rows[1].missingWithinWindowFrames = 1
  rows[1].overlappingWithinWindowFrames = 1
  const context = { id: 0, sampleRate: 4, createdAt: 0, capturedFrames: 16,
    stateChanges: [{ state: 'running', at: 0 }],
    witness: { version: 1, periods: [65521, 65519], scale: 65536, scheduledAtContextTime: 0.5, scheduledAtPerformanceTime: 0, packetCount: 4 } }
  const raw = { contextId: 0, expectedBytes: 128, availableBytes: 128, witnessFramesWritten: 16, witnessPacketsWritten: 4 }
  return { playAt: 10, readinessAt: 20, firstSignal: first, holdSeconds: 2,
    observationEndAt: 3100, windows: rows, contexts: [context], rawEvidence: [raw], probeErrors: [] }
}

test('witness proves the full independent raw interval after a late marker without upgrading strict coordinate coverage', () => {
  const input = witnessedHold()
  const proof = evaluateWitnessedCapture(input)
  assert.equal(evaluateCapture(input).outcome, 'capture-incomplete')
  assert.equal(proof.outcome, 'witnessed-contiguous')
  assert.equal(proof.startFrameOffset, 2)
  assert.equal(proof.endFrameOffset, 10)
  assert.equal(proof.excludedAfterSignalFrames, 1)
  assert.equal(proof.coveredSeconds, 2)
})

test('witness permits initial context activation observed by the first accepted packet', () => {
  const input = witnessedHold()
  input.contexts[0].stateChanges = [{ state: 'suspended', at: 0 }, { state: 'running', at: 500 }]
  assert.equal(evaluateWitnessedCapture(input).outcome, 'witnessed-contiguous')
  input.contexts[0].stateChanges.push({ state: 'suspended', at: 700 }, { state: 'running', at: 800 })
  assert.equal(evaluateWitnessedCapture(input).outcome, 'witness-incomplete')
})

test('witness fails closed for marker faults, lost packets, untreated raw receipts or uncovered hold time', () => {
  const cases = [
    ['no actual signal', input => { input.firstSignal = null }],
    ['unproven threshold packet', input => { input.firstSignal = { ...input.firstSignal, firstAudibleOffset: 0 } }],
    ['preexisting signal', input => { input.prePlaySignal = true }],
    ['raw bytes missing', input => { input.rawEvidence[0].availableBytes = 120 }],
    ['raw file size unverified', input => { delete input.rawEvidence[0].availableBytes }],
    ['raw packet not written', input => { input.rawEvidence[0].witnessPacketsWritten = 3 }],
    ['lost packet', input => { input.windows.splice(1, 1) }],
    ['marker fault', input => { input.windows[1].witness.coveredFrames -= 1; input.windows[1].witness.faultFrames += 1 }],
    ['marker warm-up fault', input => { for (const row of input.windows) row.witness.warmupFaultFrames = 1 }],
    ['signal input disconnected', input => { for (const row of input.windows.slice(1)) row.witness.signalFaultQuanta = 1 }],
    ['premature wall deadline', input => { input.observationEndAt = 2900 }],
    ['packet received after Stop', input => { input.windows[2].receivedAt = 3200 }],
    ['context suspension', input => { input.contexts[0].stateChanges.push({ state: 'suspended', at: 2000 }, { state: 'running', at: 2100 }) }],
    ['probe error', input => { input.probeErrors.push('write failed') }],
  ]
  for (const [description, change] of cases) {
    const input = witnessedHold()
    change(input)
    assert.notEqual(evaluateWitnessedCapture(input).outcome, 'witnessed-contiguous', description)
  }
})

import { captureWitnessConfig, connectCaptureWitness } from '../scripts/music-performance/capture-witness.mjs'
import { createSignalWindow, readSignalFrames } from '../scripts/music-performance/signal.mjs'

test('witness graph connects both exact-rate looping sources only to the second monitor input', () => {
  const connections = []
  const starts = []
  const sources = []
  const merger = { role: 'marker-merger' }
  const monitor = { role: 'monitor' }
  const context = {
    currentTime: 1, sampleRate: 44100,
    destination: { role: 'physical-destination' },
    createChannelMerger: count => { assert.equal(count, 2); return merger },
    createBuffer: (count, length, rate) => {
      assert.equal(count, 1)
      assert.equal(rate, 44100)
      const data = new Float32Array(length)
      return { data, getChannelData: channel => { assert.equal(channel, 0); return data } }
    },
    createBufferSource: () => {
      const source = { start: time => starts.push(time) }
      sources.push(source)
      return source
    },
  }
  function originalConnect(target, output, input) { connections.push({ source: this, target, output, input }) }
  const status = connectCaptureWitness(context, monitor, originalConnect, captureWitnessConfig)
  assert.deepEqual(connections, [
    { source: sources[0], target: merger, output: 0, input: 0 },
    { source: sources[1], target: merger, output: 0, input: 1 },
    { source: merger, target: monitor, output: 0, input: 1 },
  ])
  assert.equal(starts.length, 2)
  assert.equal(starts[0], starts[1])
  assert.equal(starts[0], status.scheduledAtContextTime)
  assert.ok(starts[0] > context.currentTime)
  for (let i = 0; i < sources.length; i += 1) {
    assert.equal(sources[i].loop, true)
    const data = sources[i].buffer.data
    assert.equal(data.length, captureWitnessConfig.periods[i])
    assert.equal(data[0], 1 / 65536)
    assert.equal(data.at(-1), data.length / 65536)
  }
})

test('first digital signal raw offset is independent of an erroneous currentFrame coordinate', () => {
  const legacy = createSignalWindow(0)
  const window = { ...createSignalWindow(0), firstAudibleOffset: null }
  for (const target of [legacy, window]) {
    readSignalFrames(target, [Float32Array.of(0, 0)], 0, .01)
    readSignalFrames(target, [Float32Array.of(0, .5)], 128, .01)
  }
  assert.equal(window.firstAudibleFrame, 129)
  assert.equal(window.firstAudibleOffset, 3)
  assert.equal(legacy.firstAudibleFrame, 129)
  assert.equal('firstAudibleOffset' in legacy, false)
})

import { runInNewContext } from 'node:vm'
import { buildCaptureWorkletSource, buildWebProbe } from '../scripts/music-performance/web-probe.mjs'

test('serialized worklet records station PCM only, emits independent packet offsets and silences witness output', () => {
  const messages = []
  let Processor
  const globals = {
    sampleRate: 20, currentFrame: 0,
    AudioWorkletProcessor: class { port = { postMessage: message => messages.push(message) } },
    registerProcessor: (_name, Constructor) => { Processor = Constructor },
  }
  runInNewContext(buildCaptureWorkletSource(true), globals)
  const processor = new Processor({ processorOptions: { threshold: .01, raw: true, witness: small } })
  const signal = [Float32Array.of(.125, .25), Float32Array.of(-.125, -.25)]
  const output = [Float32Array.of(1, 1), Float32Array.of(1, 1)]
  processor.process([signal, channels([1, 2], [1, 2])], [output])
  globals.currentFrame = 128 // timestamp discrepancy does not change the independent counters
  processor.process([signal, channels([3, 4], [3, 4])], [output])
  assert.deepEqual(Array.from(output[0]), [0, 0])
  assert.deepEqual(Array.from(output[1]), [0, 0])
  assert.deepEqual(Array.from(messages[0].pcm), [.125, -.125, .25, -.25])
  assert.deepEqual(Array.from(messages[1].pcm), [.125, -.125, .25, -.25])
  assert.equal(messages[0].witness.ordinal, 0)
  assert.equal(messages[1].witness.ordinal, 1)
  assert.equal(messages[1].witness.frameOffset, 2)
  assert.equal(messages[1].witness.faultFrames, 0)
  assert.equal(messages[1].startFrame, 128)
  assert.equal(messages[1].firstAudibleOffset, 0)
  processor.process([[], channels([5, 1], [5, 6])], [output])
  assert.equal(messages.length, 2)
  processor.process([signal, channels([2, 3], [7, 1])], [output])
  assert.equal(messages[2].witness.frameOffset, 4)
  assert.equal(messages[2].witness.signalFaultQuanta, 1)
  assert.equal(messages[2].witness.faultFrames, 2)

  messages.length = 0
  const initiallyInactive = new Processor({ processorOptions: { threshold: .01, raw: true, witness: small } })
  initiallyInactive.process([[], channels([1, 2], [1, 2])], [output])
  assert.equal(messages.length, 0)
  initiallyInactive.process([signal, channels([3, 4], [3, 4])], [output])
  assert.equal(messages[0].witness.warmupCoveredFrames, 2)
  assert.equal(messages[0].witness.readyFrameOffset, 0)
  assert.equal(messages[0].witness.signalFaultQuanta, 0)
  assert.equal(messages[0].witness.coveredFrames, 2)

  messages.length = 0
  runInNewContext(buildCaptureWorkletSource(), globals)
  const ordinary = new Processor({ processorOptions: { threshold: .01, raw: true } })
  ordinary.process([signal], [output])
  assert.deepEqual(Array.from(messages[0].pcm), [.125, -.125, .25, -.25])
  assert.equal('witness' in messages[0], false)
  assert.equal('firstAudibleOffset' in messages[0], false)
  assert.throws(() => buildWebProbe({ witness: true }), /raw PCM/)
  assert.doesNotThrow(() => new Function(buildWebProbe({ raw: true, witness: true })))
})

import { spawnSync } from 'node:child_process'
import { access, mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

test('opt-in witness rejects an unwitnessable reference campaign before allocating its output', async () => {
  const root = await mkdtemp(join(tmpdir(), 'music-witness-invalid-'))
  try {
    const output = join(root, 'campaign')
    for (const argumentsList of [[], ['--raw'], ['--raw', '--condition', 'all'], ['--raw', '--condition', 'cold', '--attempts', '2']]) {
      const result = spawnSync(process.execPath, ['scripts/music-performance/web.mjs', '--output', output, '--capture-witness', ...argumentsList], { encoding: 'utf8' })
      assert.notEqual(result.status, 0)
      assert.match(result.stderr, /single cold raw hold/i)
      await assert.rejects(access(output))
    }
  } finally { await rm(root, { recursive: true, force: true }) }
})
