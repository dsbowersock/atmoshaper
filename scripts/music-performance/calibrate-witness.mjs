import { chromium } from 'playwright'
import { appendFile, readFile, writeFile } from 'node:fs/promises'
import { randomUUID, createHash } from 'node:crypto'
import { join, resolve } from 'node:path'
import { parseArgs } from 'node:util'
import assert from 'node:assert/strict'
import { buildWebProbe } from './web-probe.mjs'
import { validateCaptureWitnessPacket, evaluateWitnessedCapture } from './capture-witness-report.mjs'
import { evaluateCapture, summarizeSignal, summarizeResources } from './report.mjs'
import { makeRunDirectory, checkedPcmDestination, verifyPcmSource, validatePcmPayload, createMeasurementDocumentGuard } from './provenance.mjs'

/** This local fixture compares actual captured Float32 samples with the known
 * input, including silence outside that input. It never plays station media. */
const { values } = parseArgs({ options: {
  output: { type: 'string', default: 'test-results/music-performance-witness-calibration' },
  seconds: { type: 'string', default: '8' },
} })
const seconds = Number(values.seconds)
if (!Number.isInteger(seconds) || seconds < 4 || seconds > 120) throw Error('Use a known control between 4 and 120 seconds.')
const output = resolve(values.output)
await makeRunDirectory(output)
const origin = 'http://127.0.0.1:3044'
const threshold = 1 / 8_388_608

/** Recover source boundaries from nonzero PCM, independently of currentFrame
 * and witness data, then compare every expected stereo frame exactly. */
function compareKnownPcm(bytes, expectedFrames) {
  const frames = bytes.length / 8
  let startFrame = -1, unexpectedOutsideFrames = 0, comparisonFrames = 0, mismatchFrames = 0, maxError = 0
  let seed = 0x12345678
  for (let frame = 0; frame < frames; frame += 1) {
    const left = bytes.readFloatLE(frame * 8)
    const right = bytes.readFloatLE(frame * 8 + 4)
    if (startFrame < 0 && (left !== 0 || right !== 0)) startFrame = frame
    if (startFrame < 0) continue
    if (frame >= startFrame + expectedFrames) {
      if (left !== 0 || right !== 0) unexpectedOutsideFrames += 1
      continue
    }
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0
    const expected = ((seed >>> 16) + 1) / 4194304
    comparisonFrames += 1
    if (left !== expected || right !== expected) mismatchFrames += 1
    maxError = Math.max(maxError, Math.abs(left - expected), Math.abs(right - expected))
  }
  const sourceEndFrame = startFrame + expectedFrames
  const exact = Number.isInteger(frames) && startFrame > 0 && frames > sourceEndFrame && comparisonFrames === expectedFrames && !mismatchFrames && !unexpectedOutsideFrames
  return { exact, frames, startFrame, sourceEndFrame, expectedFrames, comparisonFrames, mismatchFrames, maxError, unexpectedOutsideFrames,
    sourceSha256: exact ? createHash('sha256').update(bytes.subarray(startFrame * 8, sourceEndFrame * 8)).digest('hex') : null }
}

// Only the synthetic negative-control page exposes a marker connection to
// intentionally break. Ordinary witness probes expose no graph controls.
function installMarkerDisconnectionControl() {
  const create = AudioContext.prototype.createChannelMerger
  AudioContext.prototype.createChannelMerger = function (...args) {
    const merger = Reflect.apply(create, this, args)
    window.disconnectControlMarker = () => merger.disconnect()
    return merger
  }
}

async function measure(name, duration, witness, disconnect = false) {
  const browser = await chromium.launch({ args: ['--no-sandbox'] })
  try {
    const page = await browser.newPage()
    const rawToken = randomUUID()
    const path = checkedPcmDestination(output, name, 0)
    const documentGuard = createMeasurementDocumentGuard()
    let progress, nextFrameOffset = 0, committedFrames = 0, committedPackets = 0, pending = Promise.resolve()
    await page.exposeBinding('__atmoWritePCM', (source, row) => {
      if (!verifyPcmSource(source, page, origin) || row.contextId !== 0) throw Error('Unauthorized calibration PCM source.')
      documentGuard.assert(row.documentId)
      const bytes = validatePcmPayload(row, rawToken)
      if (row.fileFrameOffset !== nextFrameOffset) throw Error('Calibration PCM order mismatch.')
      const packet = witness ? validateCaptureWitnessPacket(row, progress) : null
      progress = packet
      nextFrameOffset += row.frames
      pending = pending.then(() => appendFile(path, bytes)).then(() => {
        committedFrames += row.frames
        if (packet) committedPackets = packet.ordinal
      })
      return pending
    })
    await page.route(origin + '/', route => route.fulfill({ contentType: 'text/html', body: '<!doctype html><button>Play control</button>' }))
    await page.addInitScript({ content: `${disconnect ? `(${installMarkerDisconnectionControl.toString()})();\n` : ''}${buildWebProbe({ threshold, raw: true, rawToken, witness })}` })
    const cdp = await page.context().newCDPSession(page)
    const browserCdp = await browser.newBrowserCDPSession()
    await cdp.send('Page.enable')
    cdp.on('Page.frameNavigated', ({ frame }) => { if (!frame.parentId) documentGuard.noteNavigation() })
    await cdp.send('Performance.enable')
    const beforeNavigation = documentGuard.navigationCount
    await page.goto(origin + '/')
    documentGuard.verify(await page.evaluate(() => window.__atmoPerformance.documentId), beforeNavigation)
    await page.evaluate(({ duration, disconnect }) => {
      document.querySelector('button').addEventListener('click', async () => {
        const context = new AudioContext()
        window.controlContext = context
        const source = context.createBufferSource()
        const knownFrames = duration * context.sampleRate
        const paddingFrames = Math.floor(context.sampleRate / 2)
        const buffer = context.createBuffer(1, knownFrames + paddingFrames * 2, context.sampleRate)
        const samples = buffer.getChannelData(0)
        let seed = 0x12345678
        for (let i = paddingFrames; i < paddingFrames + knownFrames; i += 1) {
          seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0
          samples[i] = ((seed >>> 16) + 1) / 4194304
        }
        source.buffer = buffer
        source.connect(context.destination)
        await context.resume()
        const start = Math.ceil((context.currentTime + .5) * context.sampleRate) / context.sampleRate
        window.control = { start, sampleRate: context.sampleRate, frames: knownFrames, paddingFrames, readinessAt: performance.now(), endedAt: null, disconnectedAt: null }
        source.onended = () => { window.control.endedAt = performance.now() }
        source.start(start)
        if (disconnect) setTimeout(() => {
          window.disconnectControlMarker()
          window.control.disconnectedAt = performance.now()
        }, 2000)
      })
    }, { duration, disconnect })
    const resources = []
    async function sampleResources() {
      const { metrics } = await cdp.send('Performance.getMetrics')
      const { processInfo } = await browserCdp.send('SystemInfo.getProcessInfo')
      const browserProcesses = await Promise.all(processInfo.map(async ({ id, type, cpuTime }) => {
        const status = process.platform === 'linux' ? await readFile(`/proc/${id}/status`, 'utf8').catch(() => '') : ''
        const rss = status.match(/^VmRSS:\s+(\d+) kB/m)?.[1]
        return { id, type, cpuTime, rssBytes: rss ? Number(rss) * 1024 : null }
      }))
      resources.push({ observedAt: new Date().toISOString(), browserProcesses, ...Object.fromEntries(metrics.filter(row => ['JSHeapUsedSize', 'TaskDuration'].includes(row.name)).map(row => [row.name, row.value])) })
    }
    await sampleResources()
    await page.getByRole('button').click()
    await page.waitForFunction(() => window.control?.readinessAt)
    const deadline = Date.now() + (duration + 12) * 1000
    do {
      await page.waitForTimeout(1000)
      await sampleResources()
      if (await page.evaluate(() => window.control?.endedAt !== null)) break
    } while (Date.now() < deadline)
    await page.waitForFunction(() => window.control?.endedAt !== null, null, { timeout: 5000 })
    await page.waitForTimeout(1500)
    const observationEndAt = await page.evaluate(async () => {
      const at = performance.now()
      await window.controlContext.close()
      return at
    })
    // Closing the control context drains any remaining complete packets without
    // allowing post-observation packets to satisfy the witnessed wall interval.
    await page.waitForTimeout(250)
    const { control, probe } = await page.evaluate(async () => ({ control: window.control, probe: await window.__atmoPerformance.snapshot() }))
    documentGuard.assert(probe.documentId)
    await pending
    const bytes = await readFile(path)
    const knownPcm = compareKnownPcm(bytes, control.frames)
    const context = probe.contexts[0]
    const rawEvidence = [{ contextId: 0, expectedBytes: context.capturedFrames * 8, availableBytes: bytes.length, file: path,
      ...(witness ? { witnessFramesWritten: committedFrames, witnessPacketsWritten: committedPackets } : {}) }]
    const firstSignal = probe.windows.find(row => row.firstAudibleFrame !== null)
    const playAt = probe.controls.find(row => /^Play\b/i.test(row.label))?.observedAt
    const input = { playAt, readinessAt: control.readinessAt, firstSignal, holdSeconds: duration, observationEndAt, windows: probe.windows,
      contexts: probe.contexts, rawEvidence, probeErrors: probe.errors }
    const capture = evaluateCapture(input)
    const witnessedCapture = witness ? evaluateWitnessedCapture(input) : null
    const receipt = { name, duration, browserVersion: browser.version(), control, observationEndAt, knownPcm, capture, witnessedCapture,
      rawEvidence, contexts: probe.contexts, probeErrors: probe.errors, signal: summarizeSignal(probe.windows), resources, resourceSummary: summarizeResources(resources),
      rawSha256: createHash('sha256').update(bytes).digest('hex') }
    await writeFile(join(output, `${name}.json`), JSON.stringify(receipt, null, 2))
    await writeFile(join(output, `${name}-signal.json`), JSON.stringify(probe.windows))
    return receipt
  } finally { await browser.close() }
}

const ordinary = await measure('marker-off', seconds, false)
const marked = await measure('marker-on', seconds, true)
const broken = await measure('marker-disconnected', Math.min(seconds, 8), true, true)
for (const receipt of [ordinary, marked, broken]) {
  assert.equal(receipt.knownPcm.exact, true, `${receipt.name}: known main PCM differs`)
  assert.equal(receipt.rawEvidence[0].availableBytes, receipt.rawEvidence[0].expectedBytes, `${receipt.name}: raw file length differs`)
  assert.equal(receipt.probeErrors.length, 0, `${receipt.name}: probe errors`)
}
assert.equal(ordinary.control.sampleRate, marked.control.sampleRate)
assert.equal(ordinary.knownPcm.sourceSha256, marked.knownPcm.sourceSha256)
assert.equal(marked.witnessedCapture?.outcome, 'witnessed-contiguous')
assert.ok(Number.isFinite(broken.control.disconnectedAt), 'Marker disconnection must actually execute')
assert.equal(broken.witnessedCapture?.outcome, 'witness-incomplete')
assert.equal(broken.witnessedCapture.reason, 'marker-or-signal-input-discontinuity')
console.log(JSON.stringify([ordinary, marked, broken].map(({ name, knownPcm, capture, witnessedCapture, resourceSummary }) => ({ name, knownPcm, capture, witnessedCapture, resourceSummary }))))
