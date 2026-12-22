import { chromium } from 'playwright'
import { appendFile, readFile, writeFile } from 'node:fs/promises'
import { randomUUID, createHash } from 'node:crypto'
import { join, resolve } from 'node:path'
import { parseArgs } from 'node:util'
import assert from 'node:assert/strict'
import { buildWebProbe } from './web-probe.mjs'
import { validateCaptureWitnessPacket, evaluateWitnessedCapture } from './capture-witness-report.mjs'
import { evaluateStationOutputWitness } from './station-output-witness.mjs'
import { makeRunDirectory, checkedPcmDestination, verifyPcmSource, validatePcmPayload, createMeasurementDocumentGuard, validateStationOutputGraph, assertStationOutputPacket } from './provenance.mjs'

/** Synthetic dual-recorder calibration only. This does not use musical media,
 * the Music page, actual Clock/visualizer or any production audio settings. */
const { values } = parseArgs({ options: {
  output: { type: 'string', default: 'test-results/music-performance-station-output-calibration' },
  seconds: { type: 'string', default: '5' },
} })
const seconds = Number(values.seconds)
if (!Number.isInteger(seconds) || seconds < 4 || seconds > 30) throw Error('Use a known control between 4 and 30 seconds.')
const output = resolve(values.output)
await makeRunDirectory(output)
const origin = 'http://127.0.0.1:3044'
const stationId = 'synthetic-calibration-station'
const threshold = 1 / 8_388_608

// Both signals are dyadic fractions with different recurrence periods and
// exact Float32 sums. A silent control retains an active masking source.
function knownSample(frame, kind) {
  return kind === 'station' ? ((frame % 97) + 1) / 4096 : ((frame % 127) + 1) / 8192
}

/** Compare the complete known audio and its zero padding. Also bind its first
 * nonzero sample to the independent marker phase in the shared native clock. */
function compareKnownPcm(bytes, context, windows, control, kind, silentStation) {
  assert.equal(bytes.length % 8, 0)
  const frames = bytes.length / 8
  const marker = windows.find(row => row.witness.readyFrameOffset !== null)?.witness
  const zeroBranch = kind === 'station' && silentStation
  const markerStart = Math.round(context.witness.scheduledAtContextTime * control.sampleRate)
  assert.ok(marker, 'control requires an observed marker')
  const fileContextOrigin = markerStart + marker.warmupCoveredFrames - marker.readyFrameOffset
  const expectedStart = control.startFrame - fileContextOrigin
  let startFrame = -1, mismatchFrames = 0, comparisonFrames = 0, unexpectedOutsideFrames = 0
  for (let frame = 0; frame < frames; frame += 1) {
    const left = bytes.readFloatLE(frame * 8)
    const right = bytes.readFloatLE(frame * 8 + 4)
    if (startFrame < 0 && (left !== 0 || right !== 0)) startFrame = frame
    if (frame < expectedStart || frame >= expectedStart + control.frames || zeroBranch) {
      if (left !== 0 || right !== 0) unexpectedOutsideFrames += 1
      continue
    }
    const index = frame - expectedStart
    const expected = (silentStation ? 0 : knownSample(index, 'station')) + (kind === 'aggregate' ? knownSample(index, 'mask') : 0)
    comparisonFrames += 1
    if (left !== expected || right !== expected) mismatchFrames += 1
  }
  const exact = !unexpectedOutsideFrames && !mismatchFrames && (zeroBranch ? startFrame === -1
    : startFrame === expectedStart && expectedStart > 0 && comparisonFrames === control.frames && frames > expectedStart + control.frames)
  return { exact, frames, startFrame, expectedStart, fileContextOrigin, comparisonFrames, mismatchFrames, unexpectedOutsideFrames,
    sourceSha256: exact && !zeroBranch ? createHash('sha256').update(bytes.subarray(expectedStart * 8, (expectedStart + control.frames) * 8)).digest('hex') : null }
}

/** The retired station need not have a sample-exact teardown edge. Verify
 * exact music before that edge and exact masking audio well after it, using
 * each independent marker's native context mapping. */
function compareKnownContextRange(bytes, context, windows, control, start, end, kind) {
  const marker = windows.find(row => row.witness.readyFrameOffset !== null)?.witness
  assert.ok(marker)
  const origin = Math.round(context.witness.scheduledAtContextTime * control.sampleRate) + marker.warmupCoveredFrames - marker.readyFrameOffset
  let comparisonFrames = 0, mismatchFrames = 0
  for (let contextFrame = start; contextFrame < end; contextFrame += 1) {
    const fileFrame = contextFrame - origin
    if (fileFrame < 0 || fileFrame * 8 + 8 > bytes.length) break
    const expected = knownSample(contextFrame - control.startFrame, kind)
    comparisonFrames += 1
    if (bytes.readFloatLE(fileFrame * 8) !== expected || bytes.readFloatLE(fileFrame * 8 + 4) !== expected) mismatchFrames += 1
  }
  return { exact: end > start && comparisonFrames === end - start && !mismatchFrames, start, end, comparisonFrames, mismatchFrames }
}

/** Expose marker merger nodes only inside the deliberate negative-control
 * synthetic page, never in a real product measurement. */
function installMarkerControl() {
  const create = AudioContext.prototype.createChannelMerger
  const mergers = []
  AudioContext.prototype.createChannelMerger = function (...args) {
    const node = Reflect.apply(create, this, args)
    mergers.push(node)
    return node
  }
  window.disconnectControlStationMarker = () => {
    if (mergers.length !== 2) throw Error('Expected two independent witness markers in the synthetic control.')
    mergers[1].disconnect()
  }
}

async function measure(name) {
  const browser = await chromium.launch({ args: ['--no-sandbox'] })
  try {
    const page = await browser.newPage()
    const token = randomUUID()
    const documentGuard = createMeasurementDocumentGuard()
    const writers = new Map()
    let stationGraph = null
    await page.exposeBinding('__atmoRegisterStationOutput', (source, row) => {
      if (!verifyPcmSource(source, page, origin) || row.token !== token) throw Error('Unauthorized synthetic graph registration.')
      documentGuard.assert(row.documentId)
      if (stationGraph) throw Error('Duplicate synthetic station graph.')
      stationGraph = validateStationOutputGraph(row, stationId)
    })
    await page.exposeBinding('__atmoWritePCM', (source, row) => {
      if (!verifyPcmSource(source, page, origin)) throw Error('Unauthorized synthetic PCM source.')
      documentGuard.assert(row.documentId)
      const bytes = validatePcmPayload(row, token)
      const branch = row.stationGraph !== undefined
      if (branch) assertStationOutputPacket(row, stationGraph)
      else if (row.contextId !== 0) throw Error('Unexpected synthetic aggregate context.')
      const path = checkedPcmDestination(output, branch ? `${name}-station-output` : name, row.contextId)
      const writer = writers.get(path) ?? { progress: undefined, framesWritten: 0, packetsWritten: 0, pending: Promise.resolve() }
      const progress = validateCaptureWitnessPacket(row, writer.progress)
      writer.progress = progress
      writer.pending = writer.pending.then(() => appendFile(path, bytes)).then(() => {
        writer.framesWritten = progress.frameOffset
        writer.packetsWritten = progress.ordinal
      })
      writers.set(path, writer)
      return writer.pending
    })
    await page.route(origin + '/', route => route.fulfill({ contentType: 'text/html', body: '<!doctype html><button>Play control</button>' }))
    const extra = name === 'broken-branch-marker' ? `(${installMarkerControl.toString()})();\n` : ''
    await page.addInitScript({ content: extra + buildWebProbe({ threshold, raw: true, rawToken: token, witness: true, stationOutputWitness: stationId }) })
    const cdp = await page.context().newCDPSession(page)
    await cdp.send('Page.enable')
    cdp.on('Page.frameNavigated', ({ frame }) => { if (!frame.parentId) documentGuard.noteNavigation() })
    const beforeNavigation = documentGuard.navigationCount
    await page.goto(origin + '/')
    documentGuard.verify(await page.evaluate(() => window.__atmoPerformance.documentId), beforeNavigation)
    await page.evaluate(({ seconds, name, stationId }) => {
      const button = document.querySelector('button')
      button.addEventListener('click', async () => {
        try {
          const context = new AudioContext()
          window.stationWitnessControlContext = context
          const master = context.createGain()
          master.connect(context.destination)
          await context.resume()
          const probe = window.__atmoPerformance
          const waitForMarker = async windows => {
            const deadline = performance.now() + 5000
            while (!windows.some(row => row.witness?.readyFrameOffset !== null && row.witness?.readyFrameOffset !== undefined)) {
              if (performance.now() >= deadline) throw Error('Synthetic marker was not observed.')
              await new Promise(resolve => setTimeout(resolve, 25))
            }
          }
          // Deliberately stagger independent marker starts in one context.
          await waitForMarker(probe.windows)
          const station = context.createGain()
          station.connect(master)
          // Exercise the exact native-node and pinned wrapper attachment forms.
          // This wrapper shape is a synthetic control; real Tone is verified in the app smoke.
          const output = name === 'wrapped-station' ? { _nativeAudioNode: station } : station
          const detail = { graphId: 1, stationId, route: 'mixer-station', source: output, output }
          window.dispatchEvent(new CustomEvent('massagelab:atmosphere-station-output', { detail }))
          await waitForMarker(probe.stationOutput.windows)
          const rate = context.sampleRate
          const frames = (seconds + 1) * rate
          const paddingFrames = Math.floor(rate / 2)
          const makeSource = (destination, kind) => {
            const source = context.createBufferSource()
            const buffer = context.createBuffer(1, frames + paddingFrames * 2, rate)
            const samples = buffer.getChannelData(0)
            const silent = kind === 'station' && name === 'silent-station'
            if (!silent) for (let frame = 0; frame < frames; frame += 1) {
              samples[paddingFrames + frame] = kind === 'station' ? ((frame % 97) + 1) / 4096 : ((frame % 127) + 1) / 8192
            }
            source.buffer = buffer
            source.connect(destination)
            return source
          }
          const music = makeSource(station, 'station')
          const mask = makeSource(master, 'mask')
          const start = Math.ceil((context.currentTime + .5) * rate) / rate
          window.stationWitnessControl = { sampleRate: rate, frames, startFrame: Math.round(start * rate) + paddingFrames,
            readinessAt: performance.now(), endedAt: null, brokenAt: null, retiredAt: null }
          music.start(start)
          mask.start(start)
          mask.onended = () => { window.stationWitnessControl.endedAt = performance.now() }
          if (name === 'broken-branch-marker' || name === 'retired-branch') setTimeout(() => {
            if (name === 'broken-branch-marker') {
              window.disconnectControlStationMarker()
              window.stationWitnessControl.brokenAt = performance.now()
            } else {
              window.dispatchEvent(new CustomEvent('massagelab:atmosphere-handoff', { detail: { graphId: detail.graphId, stationId, phase: 'disposed' } }))
              station.disconnect(master)
              window.stationWitnessControl.retiredContextFrame = Math.floor(context.currentTime * rate)
              window.stationWitnessControl.retiredAt = performance.now()
            }
          }, 2500)
        } catch (error) { window.stationWitnessControlError = String(error) }
      }, { once: true })
    }, { seconds, name, stationId })
    await page.getByRole('button').click()
    await page.waitForFunction(() => window.stationWitnessControl?.readinessAt || window.stationWitnessControlError, null, { timeout: 15_000 })
    assert.equal(await page.evaluate(() => window.stationWitnessControlError), undefined)
    await page.waitForFunction(() => window.stationWitnessControl?.endedAt !== null, null, { timeout: (seconds + 10) * 1000 })
    await page.waitForTimeout(1500)
    const observationEndAt = await page.evaluate(async () => {
      const at = performance.now()
      await window.stationWitnessControlContext.close()
      return at
    })
    await page.waitForTimeout(250)
    const { control, probe } = await page.evaluate(async () => ({ control: window.stationWitnessControl, probe: await window.__atmoPerformance.snapshot() }))
    documentGuard.assert(probe.documentId)
    await Promise.all([...writers.values()].map(writer => writer.pending))
    const aggregateContext = probe.contexts[0]
    const branch = probe.stationOutput
    const branchContext = branch.contexts[0]
    assert.equal(probe.contexts.length, 1)
    assert.equal(branch.contexts.length, 1)
    assert.equal(branchContext.aggregateContextId, aggregateContext.id)
    assert.ok(branchContext.witness.scheduledAtContextTime > aggregateContext.witness.scheduledAtContextTime, 'markers did not start at independent staggered times')
    async function evidence(context, isBranch) {
      const file = checkedPcmDestination(output, isBranch ? `${name}-station-output` : name, context.id)
      const bytes = await readFile(file)
      const writer = writers.get(file)
      assert.ok(writer)
      const raw = { contextId: context.id, expectedBytes: context.capturedFrames * 8, availableBytes: bytes.length,
        file, witnessFramesWritten: writer.framesWritten, witnessPacketsWritten: writer.packetsWritten,
        sha256: createHash('sha256').update(bytes).digest('hex') }
      assert.equal(raw.expectedBytes, raw.availableBytes)
      return { raw, bytes }
    }
    const aggregate = await evidence(aggregateContext, false)
    const station = await evidence(branchContext, true)
    const aggregateInput = { contexts: probe.contexts, windows: probe.windows, probeErrors: probe.errors, rawEvidence: [aggregate.raw],
      firstSignal: probe.windows.find(row => row.firstAudibleFrame !== null) ?? null }
    const stationInput = { ...branch, rawEvidence: [station.raw], firstSignal: branch.windows.find(row => row.firstAudibleFrame !== null) ?? null }
    const readinessAt = control.readinessAt
    const aggregateProof = evaluateWitnessedCapture({ ...aggregateInput, playAt: readinessAt, readinessAt, observationEndAt, holdSeconds: seconds })
    const stationProof = evaluateStationOutputWitness({ stationId, seconds, workload: { visualizer: { at: readinessAt } }, observedEndAt: observationEndAt,
      concurrentUi: { samples: 1, firstFailureAt: null, syntheticControlOnly: true }, aggregate: aggregateInput, stationOutput: stationInput })
    const knownAggregate = name === 'retired-branch' ? null : compareKnownPcm(aggregate.bytes, aggregateContext, probe.windows, control, 'aggregate', name === 'silent-station')
    const knownStation = name === 'retired-branch' ? null : compareKnownPcm(station.bytes, branchContext, branch.windows, control, 'station', name === 'silent-station')
    const retiredComparison = name === 'retired-branch' ? {
      stationBeforeRetirement: compareKnownContextRange(station.bytes, branchContext, branch.windows, control,
        control.startFrame, Math.min(control.startFrame + control.sampleRate / 2, control.retiredContextFrame - 256), 'station'),
      maskAfterRetirement: compareKnownContextRange(aggregate.bytes, aggregateContext, probe.windows, control,
        control.retiredContextFrame + 256, control.startFrame + control.frames, 'mask'),
    } : null
    const receipt = { name, syntheticCalibrationOnly: true, browserVersion: browser.version(), seconds, control, observationEndAt,
      stationGraph, knownAggregate, knownStation, retiredComparison, aggregateProof, stationProof, contexts: probe.contexts,
      stationContexts: branch.contexts, rawEvidence: [aggregate.raw, station.raw], probeErrors: probe.errors, stationErrors: branch.errors }
    await writeFile(join(output, `${name}.json`), JSON.stringify(receipt, null, 2))
    await writeFile(join(output, `${name}-signal.json`), JSON.stringify(probe.windows))
    await writeFile(join(output, `${name}-station-output-signal.json`), JSON.stringify(branch.windows))
    return receipt
  } finally { await browser.close() }
}

const receipts = []
for (const name of ['simultaneous-clean', 'wrapped-station', 'silent-station', 'broken-branch-marker', 'retired-branch']) receipts.push(await measure(name))
for (const receipt of receipts) {
  assert.equal(receipt.aggregateProof.outcome, 'witnessed-contiguous', receipt.name)
  assert.equal(receipt.probeErrors.length, 0, receipt.name)
  assert.equal(receipt.stationErrors.length, 0, receipt.name)
  if (receipt.name !== 'retired-branch') {
    assert.equal(receipt.knownAggregate.exact, true, `${receipt.name}: aggregate PCM differs`)
    // Marker continuity itself is deliberately false in the broken-marker
    // control; its intact PCM should still have the known mapping before the fault.
    assert.equal(receipt.knownStation.exact, true, `${receipt.name}: isolated station PCM differs`)
  }
}
for (const receipt of receipts.slice(0, 2)) {
  assert.equal(receipt.stationProof.outcome, 'station-output-witnessed-contiguous')
  assert.equal(receipt.stationProof.mixProof.outcome, 'synthetic-control-only')
  assert.equal(receipt.stationProof.qualityDisposition, 'listening-and-artifact-classification-pending')
  assert.equal(receipt.stationProof.stationActivity.windowFrames.zero, 0)
  assert.equal(receipt.stationProof.stationActivity.windowFrames.belowThreshold, 0)
}
assert.equal(receipts[2].stationProof.reason, 'independent-station-or-aggregate-signal-unobserved')
assert.ok(Number.isFinite(receipts[3].control.brokenAt))
assert.equal(receipts[3].stationProof.stationProof?.reason, 'marker-or-signal-input-discontinuity')
assert.ok(Number.isFinite(receipts[4].control.retiredAt))
assert.equal(receipts[4].stationProof.reason, 'station-graph-unproven-or-retired')
assert.equal(receipts[4].retiredComparison.stationBeforeRetirement.exact, true, 'retired station did not produce exact known signal before retirement')
assert.equal(receipts[4].retiredComparison.maskAfterRetirement.exact, true, 'mask source did not continue after station retirement')
console.log(JSON.stringify(receipts.map(({ name, knownAggregate, knownStation, retiredComparison, aggregateProof, stationProof }) => ({ name, knownAggregate, knownStation, retiredComparison, aggregateProof, stationProof }))))
