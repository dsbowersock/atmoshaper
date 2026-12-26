import { chromium } from 'playwright'
import playwright from 'playwright/package.json' with { type: 'json' }
import { diagnosticFailure, diagnosticPath, traceRenderer } from './renderer-diagnostic.mjs'
import { centerCarouselItem } from '../../tests/browser/carousel-test-helpers.ts'
import { execFileSync } from 'node:child_process'
import { randomUUID } from 'node:crypto'
import { writeFile, appendFile, readFile, stat } from 'node:fs/promises'
import { platform, release, arch, cpus, totalmem } from 'node:os'
import { resolve, join } from 'node:path'
import { parseArgs } from 'node:util'
import { setTimeout as delay } from 'node:timers/promises'
import { stationInventory } from './catalog.mjs'
import { buildWebProbe, playbackTerminal } from './web-probe.mjs'
import { summarizeSignal, summarizeStartup, summarizeResources, evaluateCapture } from './report.mjs'
import { captureWitnessConfig } from './capture-witness.mjs'
import { validateCaptureWitnessPacket, evaluateWitnessedCapture } from './capture-witness-report.mjs'
import { observeConcurrentWitnessHold, evaluateStationOutputWitness, evaluateStationOutputRun, verifyStationOutputFiles } from './station-output-witness.mjs'
import { startConcurrentWorkload, repeatSwitches } from './web-workloads.mjs'
import { buildStationBranchProbe, createHandoffIndexGate, exerciseHandoff, withHandoffResourceSampling, summarizeHandoffBranches, auditHandoffPcm } from './web-handoffs.mjs'
import { readStagedSampleFixture } from './staged-sample-route.mjs'
import { makeRunDirectory, readServedBuildId, bindBuildProof, checkedPcmDestination, verifyPcmSource,
  validatePcmPayload, validateStationOutputGraph, assertStationOutputPacket, createMeasurementDocumentGuard,
  launchAlternateShell } from './provenance.mjs'

const profile = {
  '25': { mbps: 25, latencyMs: 30 },
  '5': { mbps: 5, latencyMs: 75 },
  '1': { mbps: 1, latencyMs: 150 },
}
const { values } = parseArgs({ options: {
  origin: { type: 'string', default: 'http://127.0.0.1:3000' },
  station: { type: 'string', multiple: true },
  attempts: { type: 'string', default: '20' },
  seconds: { type: 'string', default: '5' },
  'first-signal-wait': { type: 'string', default: '45' },
  'setup-timeout': { type: 'string', default: '180' },
  'startup-timeout': { type: 'string', default: '120' },
  bandwidth: { type: 'string', default: '25' },
  'host-workload': { type: 'string', default: 'Host processes uncontrolled; record overlapping workloads separately.' },
  output: { type: 'string', default: 'test-results/music-performance' },
  raw: { type: 'boolean' },
  'capture-witness': { type: 'boolean' },
  'station-output-witness': { type: 'boolean' },
  inventory: { type: 'boolean' },
  unprepared: { type: 'boolean' },
  headed: { type: 'boolean' },
  'full-chromium': { type: 'boolean' },
  'alternate-chromium-shell': { type: 'boolean' },
  'alternate-station-diagnostic': { type: 'boolean' },
  'renderer-diagnostic': { type: 'string' },
  concurrent: { type: 'boolean' },
  switches: { type: 'string', default: '0' },
  condition: { type: 'string', default: 'all' },
  'handoff-case': { type: 'string' },
  'handoff-target': { type: 'string' },
  'handoff-third': { type: 'string' },
  'handoff-before': { type: 'boolean' },
  'handoff-reported-memory': { type: 'string' },
  'build-proof-directory': { type: 'string' },
  'staged-samples': { type: 'string' },
  'animalia-control-rng': { type: 'string' },
} })
const stations = stationInventory()
if (values.station && new Set(values.station).size !== values.station.length) {
  throw Error("Duplicate station IDs would overwrite the campaign receipts.")
}
const captureWitness = Boolean(values['capture-witness'])
if (captureWitness && (!values.raw || values.condition !== 'cold' || Number(values.attempts) !== 1 || values.inventory || values['handoff-case'] || Number(values.switches))) {
  throw Error('Capture witness requires a single cold raw hold (with optional concurrent workload).')
}
const stationOutputWitness = Boolean(values['station-output-witness'])
if (stationOutputWitness && (!captureWitness || !values.concurrent || values.station?.length !== 1)) {
  throw Error('Station output witness requires one selected station and a concurrent raw witnessed cold hold.')
}
const alternateShell = values['alternate-chromium-shell']
const diagnostic = values['renderer-diagnostic']
const browserChannel = values['full-chromium'] ? 'chromium' : null
// Reject incompatible profiles before inventory can return without a browser.
const stationDiagnostic = values['alternate-station-diagnostic']
let stagedFixture = null
if (stationDiagnostic) {
  // Only the two sealed #295 crash comparisons can use the single witness.
  // Keep the ordinary alternate shell restricted to concurrent dual capture.
  const seals = new Map([
    ['generative-fm-didgeridoobeats', '309676707ceca838b8ce261bf62ebee85b9a82168f815acca82dfc210e226f2e'],
    ['generative-fm-buttafingers', '78e54dc4632a413b40b42764ac85e52bc677d7a94dddff121f6d6f30ae55627d'],
  ])
  const id = values.station?.[0]
  if (!alternateShell || values.inventory || values.headed || browserChannel || diagnostic !== undefined ||
    !captureWitness || values.concurrent || values.unprepared || values.station?.length !== 1 ||
    !seals.has(id) || !values['staged-samples'] || values.seconds !== '30' || values.bandwidth !== '25' ||
    values['animalia-control-rng'] !== undefined || values['handoff-before'] ||
    values['handoff-target'] !== undefined || values['handoff-third'] !== undefined ||
    values['handoff-reported-memory'] !== undefined) {
    throw Error('An alternate station diagnostic requires one prepared staged #295 cold raw witness at 25 Mbps for 30 seconds.')
  }
  stagedFixture = await readStagedSampleFixture(values['staged-samples'], stations.find(station => station.id === id))
  if (stagedFixture.sha256 !== seals.get(id)) throw Error('The alternate station diagnostic requires the exact #295 fixture seal.')
} else if (alternateShell && (values.inventory || values.headed || browserChannel || diagnostic !== undefined || !stationOutputWitness)) {
  throw Error('The alternate shell requires an exclusive headless dual-witness profile.')
}
const output = resolve(values.output)
await makeRunDirectory(output)
await writeFile(join(output, 'catalog.json'), JSON.stringify({
  webCount: stations.length, nativeCount: stations.filter(station => station.nativeAndroid).length, stations,
}, null, 2))
if (values.inventory) process.exit(0)
const origin = new URL(values.origin)
if (!['127.0.0.1', 'localhost', '[::1]'].includes(origin.hostname) || origin.protocol !== 'http:') throw Error('Use an isolated loopback Music preview.')
const selected = values.station ? values.station.map(id => stations.find(station => station.id === id) ?? (() => { throw Error(`Unknown station ${id}`) })()) : stations
if (!stagedFixture && values['staged-samples'] && selected.length === 1) {
  stagedFixture = await readStagedSampleFixture(values['staged-samples'], selected[0])
}
if (values['staged-samples'] && (!stagedFixture || values.unprepared || values['handoff-case'])) throw Error('A staged sample campaign requires one selected station and no competing index routes.')
const controlRng = values['animalia-control-rng'] === undefined ? undefined : Number(values['animalia-control-rng'])
if (controlRng !== undefined && (selected.length !== 1 || selected[0].pieceId !== 'animalia-chordata' || values['handoff-case'] || !Number.isFinite(controlRng) || controlRng < 0 || controlRng >= 1)) throw Error('A controlled Animalia comparison requires one Animalia station and RNG in [0, 1).')
const handoffCase = values['handoff-case']
const handoffBefore = Boolean(values['handoff-before'])
const handoffTarget = stations.find(station => station.id === values['handoff-target'])
const handoffThird = stations.find(station => station.id === values['handoff-third'])
const reportedMemoryGiB = values['handoff-reported-memory'] === undefined ? undefined : Number(values['handoff-reported-memory'])
if (handoffCase) {
  if (!['success', 'failure', 'late-failure', 'cancel', 'cancel-exclusive', 'rapid', 'stop-pending', 'stop-fade', 'controls'].includes(handoffCase) ||
    selected.length !== 1 || values.condition !== 'cold' || values.attempts !== '1' || values.concurrent || Number(values.switches) || values.unprepared || !values.raw ||
    (handoffCase !== 'controls' && (!handoffTarget || selected[0].id === handoffTarget.id)) ||
    (handoffCase === 'rapid' && (!handoffThird || handoffThird.id === handoffTarget.id || handoffThird.id === selected[0].id)) ||
    (handoffBefore && !['success', 'controls'].includes(handoffCase)) ||
    (['late-failure', 'cancel-exclusive'].includes(handoffCase) && !(reportedMemoryGiB <= 4)) ||
    (reportedMemoryGiB !== undefined && (!Number.isFinite(reportedMemoryGiB) || reportedMemoryGiB <= 0))) {
    throw Error('Handoff scenarios require one cold raw attempt, a distinct target (except controls), and an optional third station for rapid replacement.')
  }
}
const attempts = Number(values.attempts)
const seconds = Number(values.seconds)
const firstSignalWait = Number(values['first-signal-wait'])
const setupTimeoutMs = Number(values['setup-timeout']) * 1000
const startupTimeoutMs = Number(values['startup-timeout']) * 1000
if (![setupTimeoutMs, startupTimeoutMs].every(value => Number.isFinite(value) && value > 0)) throw Error('Setup and startup timeout must be positive seconds.')
const network = profile[values.bandwidth]
const switches = Number(values.switches)
if (!Number.isInteger(switches) || switches < 0) throw Error('Switch count must be a nonnegative integer.')
if ((values.concurrent || switches) && (values.condition !== 'cold' || attempts !== 1)) throw Error('Workload and switch recordings use --attempts 1 --condition cold.')
if (values.unprepared && values.condition !== 'cold') throw Error('Use --condition cold for an intentionally held station index; routing disables HTTP cache.')
if (!Number.isInteger(attempts) || attempts < 1 || !Number.isFinite(seconds) || seconds < 1 || !Number.isFinite(firstSignalWait) || firstSignalWait < 1 || !network || !['all','cold','cold-warm'].includes(values.condition)) throw Error('Invalid benchmark profile.')
const threshold = 0.0001
const revision = execFileSync('git', ['rev-parse', 'HEAD'], { encoding: 'utf8' }).trim()
const proofDirectory = values['build-proof-directory'] ? resolve(values['build-proof-directory']) : resolve('.next')
const localBuildId = await readFile(join(proofDirectory, 'BUILD_ID'), 'utf8').then(value => value.trim(), () => null)
const buildProof = await readFile(join(proofDirectory, 'music-performance-build-proof.json'), 'utf8').then(JSON.parse, () => null)
if (!localBuildId) throw Error('Build the isolated browser-QA artifact before measuring it.')
const runnerWorktreeClean = !execFileSync('git', ['status', '--porcelain', '--untracked-files=normal'], { encoding: 'utf8' }).trim()
// The early station receipt and its fallback share a bounded failure category.
// Keep ordinary benchmark details outside the renderer diagnostic profile.
const captureFailure = stationOutputWitness || stationDiagnostic ? diagnosticFailure : String
const restrictBrowserDetails = diagnostic || alternateShell
const browserFailure = restrictBrowserDetails ? diagnosticFailure : String
if (alternateShell && (!runnerWorktreeClean || localBuildId !== 'wnUcA-RTpMdNbVQKO8yoK' ||
  bindBuildProof(localBuildId, localBuildId, buildProof).provenSourceRevision !== 'b2969ca4f693bec785831b0ffbaf1b36a46987dc')) {
  throw Error('The alternate shell requires the exact ordinary build and a clean runner.')
}
if (diagnostic && (!['pinned', 'alternate'].includes(diagnostic) || !stationOutputWitness ||
  selected[0].id !== 'generative-fm-little-bells' || browserChannel || values.headed || seconds !== 5 ||
  !runnerWorktreeClean || localBuildId !== 'wnUcA-RTpMdNbVQKO8yoK' ||
  buildProof?.sourceRevision !== 'b2969ca4f693bec785831b0ffbaf1b36a46987dc')) {
  throw Error('Renderer diagnostics require the exact ordinary build and one five-second Little Bells dual-witness hold.')
}
const executablePath = diagnostic === 'alternate'
  ? '/home/derrick/.cache/ms-playwright/chromium_headless_shell-1255/chrome-headless-shell-linux64/chrome-headless-shell'
  : undefined
const args = ['--no-sandbox']
if (diagnostic) args.push('--enable-logging=stderr', '--v=1')
const browserErrors = []
let browser
let browserCdp
let rendererTrace

/** CDP identifies browser-owned processes, including audio/utility processes.
 * Linux procfs RSS is a sampled sum and may count shared pages more than once. */
async function sampleBrowserProcesses() {
  const { processInfo } = await browserCdp.send('SystemInfo.getProcessInfo')
  return Promise.all(processInfo.map(async ({ id, type, cpuTime }) => {
    let rssBytes = null
    if (platform() === 'linux') {
      try {
        const data = await readFile(`/proc/${id}/status`, 'utf8')
        const rssKb = data.match(/^VmRSS:\s+(\d+) kB/m)?.[1]
        if (rssKb) rssBytes = Number(rssKb) * 1024
      } catch { /* A retiring process may disappear between samples. */ }
    }
    return { id, type, cpuTime, rssBytes }
  }))
}

async function openPage(context, name, station) {
  const page = await context.newPage()
  if (diagnostic) rendererTrace = await traceRenderer(page, context, browserCdp, output)
  const stagedDeliveries = await stagedFixture?.install(page)
  page.on('pageerror', error => browserErrors.push(browserFailure(error)))
  const documentGuard = createMeasurementDocumentGuard()
  const rawToken = values.raw ? randomUUID() : null
  let authorizePcm
  const authorization = new Promise(resolve => { authorizePcm = resolve })
  await page.addInitScript({ content: buildWebProbe({ threshold, raw: values.raw, rawToken, witness: captureWitness, stationOutputWitness: stationOutputWitness ? station.id : null }) })
  if (controlRng !== undefined) await page.addInitScript(value => { window.generativeMusic = { rng: () => value } }, controlRng)
  if (handoffCase) await page.addInitScript({ content: buildStationBranchProbe({ reportedMemoryGiB, injectLateFailureStationId: handoffCase === "late-failure" ? station.id : undefined }) })
  const handoffGate = handoffCase && handoffTarget ? await createHandoffIndexGate(page, handoffTarget) : null
  let releaseIndex
  const unprepared = { enabled: Boolean(values.unprepared), heldRequests: 0, releasedByPlay: false }
  if (values.unprepared && Object.keys(station.sampleIndexes).length) {
    // Hold only the chosen station's real index response until the accepted
    // Play click. This removes completed station preparation while retaining
    // actual requests and the normal UI. Runtime module prewarm can still run.
    const paths = Object.values(station.sampleIndexes).filter(Boolean).map(url => new URL(url).pathname)
    const held = new Promise(resolve => { releaseIndex = resolve })
    await page.route(url => paths.includes(url.pathname), async route => {
      unprepared.heldRequests += 1
      await held
      await route.continue()
    })
    await page.exposeBinding('__atmoReleaseIndex', () => { unprepared.releasedByPlay = true; releaseIndex() })
    await page.addInitScript(() => {
      document.addEventListener('click', event => {
        const button = event.target instanceof Element && event.target.closest('button')
        if (event.isTrusted && /^Play(?:\s|$)/i.test(button?.getAttribute('aria-label') || button?.textContent || '')) window.__atmoReleaseIndex()
      }, true)
    })
  }
  const pcmWrites = new Map()
  const pcmOffsets = new Map()
  const witnessWrites = new Map()
  const stationGraphs = new Map()
  let pcmSealed = false
  if (stationOutputWitness) await page.exposeBinding('__atmoRegisterStationOutput', async (source, payload) => {
    if (!verifyPcmSource(source, page, origin.origin) || payload?.token !== rawToken || !await authorization ||
      !verifyPcmSource(source, page, origin.origin)) throw Error('Unverified station-output graph source.')
    documentGuard.assert(payload.documentId)
    const graph = validateStationOutputGraph(payload, station.id)
    if (stationGraphs.has(graph.graphId)) throw Error('Duplicate station-output graph identity.')
    stationGraphs.set(graph.graphId, graph)
  })
  if (values.raw) await page.exposeBinding('__atmoWritePCM', async (source, payload) => {
    if (!verifyPcmSource(source, page, origin.origin)) throw Error('Unauthorized PCM recording source.')
    const bytes = validatePcmPayload(payload, rawToken)
    // Navigation-time probe output may arrive before build verification. No host
    // file write is authorized until the served build is independently verified.
    if (!await authorization || !verifyPcmSource(source, page, origin.origin)) throw Error('Unverified PCM recording source.')
    documentGuard.assert(payload.documentId)
    const { contextId, fileFrameOffset, frames } = payload
    if (pcmSealed) throw Error('PCM recording already sealed.')
    const branch = payload.stationGraph !== undefined
    if (branch) {
      if (!stationOutputWitness) throw Error('Station-output PCM is not enabled.')
      assertStationOutputPacket(payload, stationGraphs.get(contextId))
    }
    const path = checkedPcmDestination(output, branch ? `${name}-station-output` : name, contextId)
    if (fileFrameOffset !== (pcmOffsets.get(path) ?? 0)) throw Error('PCM frame order mismatch.')
    let witnessRecord, witnessProgress
    if (captureWitness) {
      witnessRecord = witnessWrites.get(path) ?? { progress: undefined, framesWritten: 0, packetsWritten: 0 }
      witnessProgress = validateCaptureWitnessPacket(payload, witnessRecord.progress)
      rendererTrace?.packet(branch, contextId, witnessProgress)
      witnessRecord.progress = witnessProgress
      witnessWrites.set(path, witnessRecord)
    }
    pcmOffsets.set(path, fileFrameOffset + frames)
    let pending = (pcmWrites.get(path) ?? Promise.resolve()).then(() => appendFile(path, bytes))
    if (witnessRecord) pending = pending.then(() => {
      witnessRecord.framesWritten = witnessProgress.frameOffset
      witnessRecord.packetsWritten = witnessProgress.ordinal
    })
    pcmWrites.set(path, pending)
    return pending
  })
  const cdp = rendererTrace?.cdp ?? await context.newCDPSession(page)
  await cdp.send('Page.enable')
  cdp.on('Page.frameNavigated', ({ frame }) => { if (!frame.parentId) documentGuard.noteNavigation() })
  await cdp.send('Network.enable')
  await cdp.send('Network.emulateNetworkConditions', {
    offline: false, latency: network.latencyMs,
    downloadThroughput: network.mbps * 1e6 / 8, uploadThroughput: network.mbps * 1e6 / 8,
  })
  await cdp.send('Performance.enable')
  const requests = []
  const inFlight = new Map()
  cdp.on('Network.requestWillBeSent', event => {
    const url = new URL(event.request.url)
    const media = /\/(?:audio\/)?atmosphere\//i.test(url.pathname)
    const request = { path: restrictBrowserDetails ? diagnosticPath(url, media) : url.origin + url.pathname, observedAt: event.timestamp, media }
    inFlight.set(event.requestId, request)
    requests.push(request)
  })
  cdp.on('Network.requestServedFromCache', event => { const row = inFlight.get(event.requestId); if (row) row.cache = true })
  cdp.on('Network.responseReceived', event => {
    const row = inFlight.get(event.requestId)
    if (row) Object.assign(row, { status: event.response.status, cache: Boolean(row.cache || event.response.fromDiskCache), serviceWorker: event.response.fromServiceWorker, mimeType: restrictBrowserDetails ? undefined : event.response.mimeType, responseTiming: event.response.timing ?? null, headersReceivedAt: event.timestamp })
  })
  cdp.on('Network.loadingFinished', event => { const row = inFlight.get(event.requestId); if (row) Object.assign(row, { transferredBytes: event.encodedDataLength, finishedAt: event.timestamp }); inFlight.delete(event.requestId) })
  cdp.on('Network.loadingFailed', event => { const row = inFlight.get(event.requestId); if (row) row.failed = browserFailure(event.errorText); inFlight.delete(event.requestId) })
  const samples = []
  async function sampleResources() {
    const { metrics } = await cdp.send('Performance.getMetrics')
    samples.push({ observedAt: new Date().toISOString(), browserProcesses: await sampleBrowserProcesses(), ...Object.fromEntries(metrics.filter(row => ['Timestamp','TaskDuration','ScriptDuration','JSHeapUsedSize','JSHeapTotalSize','Nodes','Documents'].includes(row.name)).map(row => [row.name, row.value])) })
  }
  await sampleResources()
  let provenance
  try {
    const beforeNavigation = documentGuard.navigationCount
    const response = await page.goto(new URL('/music', origin).href, { waitUntil: 'domcontentloaded', timeout: setupTimeoutMs })
    if (!response?.ok()) throw Error('Music preview navigation did not return a successful response.')
    provenance = bindBuildProof(readServedBuildId(await response.text()), localBuildId, buildProof)
    if (handoffCase && !provenance.provenSourceRevision) throw Error("Handoff recording requires a verified clean-source build proof.")
    if (captureWitness && !provenance.provenSourceRevision) throw Error('Capture witness requires a verified clean-source build proof.')
    const documentId = await page.evaluate(() => window.__atmoPerformance?.documentId)
    documentGuard.verify(documentId, beforeNavigation)
    provenance.measuredDocumentId = documentId
    authorizePcm(true)
  } catch (error) {
    authorizePcm(false)
    throw error
  }
  await sampleResources()
  return { page, requests, samples, unprepared, provenance, handoffGate, stagedDeliveries,
    assertDocument: documentGuard.assert,
    async sampleResources() {
      documentGuard.assert()
      await sampleResources()
      documentGuard.assert()
    }, sealPcm() { pcmSealed = true },
    verifyStationOutputFiles: report => verifyStationOutputFiles(output, pcmWrites, report),
    async rawEvidence(contexts, branch = false) {
    if (!values.raw) return []
    await Promise.allSettled([...pcmWrites.values()])
    return Promise.all(contexts.map(async context => {
      if (branch) {
        try { assertStationOutputPacket({ stationGraph: context, contextId: context.id, sampleRate: context.sampleRate }, stationGraphs.get(context.id)) }
        catch (error) { return { contextId: context.id, expectedBytes: context.capturedFrames * 8, availableBytes: 0, graphError: browserFailure(error) } }
      }
      const path = checkedPcmDestination(output, branch ? `${name}-station-output` : name, context.id)
      const witnessProof = captureWitness ? {
        witnessFramesWritten: witnessWrites.get(path)?.framesWritten ?? 0,
        witnessPacketsWritten: witnessWrites.get(path)?.packetsWritten ?? 0,
      } : {}
      const bytes = await stat(path).then(value => value.size, () => 0)
      return { contextId: context.id, expectedBytes: context.capturedFrames * 8, availableBytes: bytes, file: path, ...witnessProof }
    }))
  }, async close() {
    releaseIndex?.()
    handoffGate?.release()
    await page.close()
    await Promise.allSettled([...pcmWrites.values()])
  } }
}

async function selectStation(page, station) {
  const region = page.getByRole('region', { name: 'Atmosphere audio stations' })
  await region.waitFor({ timeout: setupTimeoutMs })
  await page.waitForFunction(() => document.querySelector('[data-music-storage-status]')?.getAttribute('data-music-storage-status') === 'available', null, { timeout: setupTimeoutMs })
  await page.getByRole('group', { name: 'Station category' }).getByRole('button', { name: station.category, exact: true }).click()
  await centerCarouselItem(page, station.id, 'Next station')
  return page.getByRole('button', { name: `Play ${station.title}`, exact: true })
}

/** Observe a digital onset independently of readiness, then hold a full
 * post-onset interval. A suspended or broken capture has a bounded deadline. */
async function observeHold(session, afterAt, holdSeconds) {
  if (!Number.isFinite(afterAt)) return null
  const { page } = session
  const deadline = Date.now() + firstSignalWait * 1000
  let result
  do {
    await session.sampleResources()
    result = await page.evaluate(({ start, requiredSeconds, requireWitness }) => {
      const windows = window.__atmoPerformance.windows
      const signal = windows.find(row => row.firstAudibleFrame !== null && row.firstAudibleFrame * 1000 / row.sampleRate + row.clockOffsetMs >= start)
      const now = performance.now()
      if (!signal) return { observedEndAt: now, signal: null, complete: false, timedOut: false }
      const firstAt = signal.firstAudibleFrame * 1000 / signal.sampleRate + signal.clockOffsetMs
      const endFrame = signal.firstAudibleFrame + Math.ceil(requiredSeconds * signal.sampleRate)
      const last = windows.findLast(row => row.contextId === signal.contextId)
      const complete = now >= firstAt + requiredSeconds * 1000 && (last.endFrame ?? last.startFrame + last.frames) >= endFrame
      const witnessedInterval = requireWitness ? window.__atmoPerformance.witnessedInterval?.(signal, requiredSeconds) : null
      const witnessComplete = Boolean(witnessedInterval && last.witness && last.witness.frameOffset + last.frames >= witnessedInterval.endFrameOffset &&
        now >= witnessedInterval.startReceivedAt + requiredSeconds * 1000)
      const timedOut = now > Math.max(firstAt, witnessedInterval?.startReceivedAt ?? firstAt) + requiredSeconds * 1000 + 5000
      return { observedEndAt: now, signal, complete, timedOut, ...(requireWitness ? { witnessComplete } : {}) }
    }, { start: afterAt, requiredSeconds: holdSeconds, requireWitness: captureWitness })
    if ((result.complete && (!captureWitness || result.witnessComplete)) || result.timedOut || (!result.signal && Date.now() >= deadline)) return result
    await delay(1000)
  } while (true)
}

/** Sample the real UI and both PCM streams together, using the same page
 * clock for each observation and the final witness checks. */
async function observeWorkloadHold(session, workload, seconds) {
  const afterAt = workload.visualizer.at
  return observeConcurrentWitnessHold(workload, firstSignalWait, async () => {
    await session.sampleResources()
    return session.page.evaluate(({ afterAt, seconds }) => {
      const probe = window.__atmoPerformance
      const branch = probe.stationOutput
      const now = performance.now()
      const observed = { observedEndAt: now, signal: null, stationSignal: null, witnessComplete: false, mixStates: branch.mixStates }
      const findSignal = windows => windows.find(row => row.firstAudibleFrame !== null &&
        row.firstAudibleFrame * 1000 / row.sampleRate + row.clockOffsetMs >= afterAt)
      observed.signal = findSignal(probe.windows) ?? null
      const visualizer = document.querySelector('[aria-label="Music visualizer"]')
      const clock = document.querySelector('[data-testid="running-current-time"]')
      const background = document.querySelector('[data-testid="chimer-premium-background"]')
      const renderer = background?.querySelector('[data-testid="background-host-moving-gradient"]')
      const visible = node => Boolean(node?.getClientRects().length && getComputedStyle(node).visibility !== 'hidden')
      const canvas = renderer?.querySelector('canvas')
      observed.workloadUi = { visualizerVisible: visible(visualizer), clockVisible: visible(clock), clockText: clock?.textContent ?? null,
        backgroundId: background?.getAttribute('data-background-id') ?? null, backgroundMotion: background?.getAttribute('data-background-motion') ?? null,
        movingBackgroundActive: visible(canvas) && canvas.width > 0 && canvas.height > 0 && !document.hidden &&
          renderer.getAttribute('data-ml-background-motion') === 'playing' && renderer.getAttribute('data-ml-ambient-motion') === 'system' &&
          !window.matchMedia('(prefers-reduced-motion: reduce)').matches,
        playbackState: document.querySelector('[data-testid="music-player-toolbar"]')?.getAttribute('data-playback-state') ?? null }
      const graph = branch.contexts[0]
      if (branch.errors.length || branch.contexts.length !== 1 || !graph || graph.attachedAt === null ||
        graph.attachedAt > afterAt || graph.retiredAt !== null) return { ...observed, unavailable: true }
      observed.stationSignal = findSignal(branch.windows) ?? null
      if (!observed.signal || !observed.stationSignal) return observed
      const aggregateInterval = probe.witnessedInterval(observed.signal, seconds)
      const stationInterval = probe.witnessedInterval(observed.stationSignal, seconds, branch.windows)
      const common = probe.concurrentWitnessInterval({ interval: aggregateInterval,
        context: probe.contexts.find(row => row.id === observed.signal.contextId), signal: observed.signal },
      { interval: stationInterval, context: graph, signal: observed.stationSignal }, seconds)
      if (!common) return observed
      const complete = (windows, interval, requiredSeconds) => {
        const last = windows.findLast(row => row.contextId === interval.contextId)
        return last?.witness && last.witness.frameOffset + last.frames >= interval.startFrameOffset + Math.ceil(requiredSeconds * interval.sampleRate) &&
          now >= interval.startReceivedAt + requiredSeconds * 1000
      }
      observed.witnessComplete = now >= common.commonStartReceivedAt + seconds * 1000 &&
        complete(probe.windows, aggregateInterval, common.aggregateHoldSeconds) &&
        complete(branch.windows, stationInterval, common.stationHoldSeconds)
      observed.timedOut = now > Math.max(common.commonStartReceivedAt + seconds * 1000,
        aggregateInterval.startReceivedAt + common.aggregateHoldSeconds * 1000,
        stationInterval.startReceivedAt + common.stationHoldSeconds * 1000) + 5000
      observed.common = common
      return observed
    }, { afterAt, seconds })
  })
}

async function captureRun(session, station, condition, name, play) {
  const { page, requests, samples } = session
  session.assertDocument()
  const before = await page.evaluate(() => ({
    documentId: window.__atmoPerformance.documentId,
    at: performance.now(), windowCount: window.__atmoPerformance.windows.length,
    controlCount: window.__atmoPerformance.controls.length,
    reportedConnection: navigator.connection ? {
      effectiveType: navigator.connection.effectiveType ?? null,
      downlinkMbps: navigator.connection.downlink ?? null,
      saveData: navigator.connection.saveData ?? null,
    } : null,
    reportedDeviceMemoryGiB: navigator.deviceMemory ?? null,
  }))
  session.assertDocument(before.documentId)
  const requestStart = condition === 'warm' ? requests.length : 0
  const stagedStart = condition === 'warm' ? session.stagedDeliveries?.length : 0
  await session.sampleResources()
  const startSample = condition === 'warm' ? samples.length - 1 : 0
  let error = null, readinessObservedAt = null, stationHold = null, workload = null, workloadHold = null, switchObservations = []
  let failureObservedAt = null
  let capturePhase = 'play-and-readiness'
  rendererTrace?.phase(capturePhase)
  let handoff = null
  let handoffStartAt = null
  let handoffEndAt = null
  const stationHoldSeconds = values.concurrent ? 3 : seconds
  const player = page.getByTestId('music-player-toolbar')
  try {
    if (values.unprepared && condition === 'cold') await play.press('Enter')
    else await play.click({ timeout: setupTimeoutMs })
    let terminal = null, readyError = null
    const ready = page.waitForFunction(playbackTerminal, before.controlCount, { timeout: startupTimeoutMs })
      .then(handle => handle.jsonValue())
      .then(event => { terminal = event })
      .catch(caught => { readyError = caught })
    while (!terminal && !readyError) {
      await session.sampleResources()
      await Promise.race([ready, delay(500)])
    }
    if (readyError) throw readyError
    if (terminal.label === 'state:failed') {
      failureObservedAt = terminal.observedAt
      throw Error('Playback failed before readiness.')
    }
    readinessObservedAt = terminal.observedAt
    const playAt = await page.evaluate(controlCount => window.__atmoPerformance.controls.slice(controlCount).find(control => /^Play(?:\s|$)/i.test(control.label))?.observedAt ?? null, before.controlCount)
    capturePhase = 'station-hold'
    rendererTrace?.phase(capturePhase)
    stationHold = await observeHold(session, playAt, stationHoldSeconds)
    if (stationHold?.signal && handoffCase) {
      handoffStartAt = await page.evaluate(() => performance.now())
      handoff = await withHandoffResourceSampling(session.sampleResources, () =>
        exerciseHandoff({ page, incumbent: station, target: handoffTarget,
          third: handoffThird, gate: session.handoffGate, scenario: handoffCase, before: handoffBefore, selectStation }))
    }
    if (stationHold?.complete && switches) switchObservations = await repeatSwitches(page, switches, session.sampleResources)
    if ((stationHold?.complete || (captureWitness && stationHold?.witnessComplete)) && values.concurrent) {
      capturePhase = 'concurrent-workload-setup'
      rendererTrace?.phase(capturePhase)
      workload = await startConcurrentWorkload(page, station, { movingBackground: stationOutputWitness })
      capturePhase = 'concurrent-workload-hold'
      rendererTrace?.phase(capturePhase)
      workloadHold = stationOutputWitness
        ? await observeWorkloadHold(session, workload, seconds)
        : await observeHold(session, workload.visualizer.at, seconds)
    }
  } catch (caught) {
    error = captureFailure(caught)
    rendererTrace?.failure(caught)
    // A crashed target can also throw during Stop or the final snapshot. Keep
    // the failure category and last completed observations before any further
    // browser calls. This receipt does not certify partial waveform data.
    if (stationOutputWitness) {
      await writeFile(join(output, `${name}-capture-error.json`), JSON.stringify({
        outcome: 'capture-error', error, capturePhase, stationId: station.id, condition,
        claimedRunnerRevision: revision, ...session.provenance, measuredDocumentId: before.documentId,
        readinessObservedAt, failureObservedAt, stationHoldSeconds, stationHold, workload, workloadHold,
        qualityDisposition: 'incomplete-unverified',
      }, null, 2), { flag: 'wx' })
    }
  }
  session.assertDocument()
  const stationObservationEndedAt = stationHold?.observedEndAt ?? await page.evaluate(() => performance.now())
  let stoppedAt = null
  if (await player.getByRole('button', { name: 'Stop', exact: true }).isVisible()
    && await player.getByRole('button', { name: 'Stop', exact: true }).isEnabled()) {
    await player.getByRole('button', { name: 'Stop', exact: true }).click()
    stoppedAt = await page.evaluate(() => performance.now())
    await delay(1500)
  }
  if (handoffCase) {
    handoffEndAt = await page.evaluate(() => performance.now())
    // Let the worklet publish the complete window covering the final boundary.
    await delay(250)
  }
  await session.sampleResources()
  const probe = await page.evaluate(final => window.__atmoPerformance.snapshot(final), captureWitness)
  if (captureWitness) session.sealPcm()
  session.assertDocument(probe.documentId)
  if (handoffCase) {
    const branchProbe = await page.evaluate(() => window.__atmoHandoffProbe?.snapshot() ?? null)
    if (!branchProbe) throw Error('Station handoff probe is unavailable.')
    const branchSummary = summarizeHandoffBranches(branchProbe, handoff, threshold)
    if (!handoffBefore && reportedMemoryGiB !== undefined && reportedMemoryGiB <= 4) {
      branchSummary.checks.push({ name: 'constrained reported-memory path never overlaps live schedules', passed: branchSummary.maximumLiveSchedules <= 1 })
    }
    if (!handoff || branchSummary.checks.some(check => !check.passed)) error ??= 'Handoff scenario or independent branch evidence incomplete.'
    handoff = { ...handoff, branchSummary }
    await writeFile(join(output, `${name}-handoff-branches.json`), JSON.stringify(branchProbe))
  }
  const input = probe.controls.slice(before.controlCount).find(control => /^Play(?:\s|$)/i.test(control.label))
  const playAt = input?.observedAt ?? null
  const windows = probe.windows.slice(before.windowCount)
  const signal = playAt === null ? null : windows.find(reading => {
    if (reading.firstAudibleFrame === null) return false
    const observed = reading.firstAudibleFrame * 1000 / reading.sampleRate + reading.clockOffsetMs
    return observed >= playAt && observed <= stationObservationEndedAt
  })
  const firstSignalAt = signal ? signal.firstAudibleFrame * 1000 / signal.sampleRate + signal.clockOffsetMs : null
  const prePlay = playAt !== null && probe.windows.findLast(row => {
    const endedAt = (row.startFrame + row.frames) * 1000 / row.sampleRate + row.clockOffsetMs
    return endedAt <= playAt && endedAt >= playAt - 200
  })
  const prePlaySignal = Boolean(prePlay && prePlay.aboveThresholdFrames > 0)
  const signalContext = signal && probe.contexts.find(row => row.id === signal.contextId)
  const leftCensored = Boolean(signal && (signalContext?.attachedAt > playAt || signal.firstAudibleFrame === windows.find(row => row.contextId === signal.contextId)?.startFrame))
  const rawEvidence = await session.rawEvidence(probe.contexts)
  const probeErrors = probe.errors.map(browserFailure)
  if (rawEvidence.some(row => row.availableBytes < row.expectedBytes)) probeErrors.push('Raw PCM file is shorter than the emitted capture frames.')
  const actualHandoffInputs = probe.controls.filter(control => handoffStartAt !== null && control.observedAt >= handoffStartAt)
  const actualStopAt = actualHandoffInputs.find(control => /^Stop$/i.test(control.label))?.observedAt ?? stoppedAt
  const actualPauseAt = actualHandoffInputs.find(control => /^Pause$/i.test(control.label))?.observedAt
  const actualResumeAt = actualHandoffInputs.find(control => /^Play$/i.test(control.label))?.observedAt
  const handoffPcm = handoffCase ? auditHandoffPcm({ windows, context: signalContext, startAt: handoffStartAt, endAt: handoffEndAt,
    stoppedAt: actualStopAt, pausedAt: actualPauseAt, resumedAt: actualResumeAt, observations: handoff?.observations, probeErrors }) : null
  if (handoff && handoffPcm) handoff.pcm = handoffPcm
  const capture = evaluateCapture({ playAt, readinessAt: readinessObservedAt, firstSignal: signal, holdSeconds: stationHoldSeconds, observationEndAt: stationObservationEndedAt, windows, probeErrors, prePlaySignal })
  const workloadCapture = workload ? evaluateCapture({ playAt: workload.visualizer.at, readinessAt: workload.visualizer.at, firstSignal: workloadHold?.signal ?? null, holdSeconds: seconds, observationEndAt: workloadHold?.observedEndAt, windows, probeErrors }) : null
  const witnessInput = { windows: probe.windows, contexts: probe.contexts, rawEvidence, probeErrors }
  const witnessedCapture = captureWitness ? evaluateWitnessedCapture({ ...witnessInput, playAt, readinessAt: readinessObservedAt, firstSignal: signal, holdSeconds: stationHoldSeconds, observationEndAt: stationObservationEndedAt, prePlaySignal }) : null
  const witnessedWorkloadCapture = captureWitness && workload ? evaluateWitnessedCapture({ ...witnessInput, playAt: workload.visualizer.at, readinessAt: workload.visualizer.at, firstSignal: workloadHold?.signal ?? null, holdSeconds: seconds, observationEndAt: workloadHold?.observedEndAt }) : null
  const stationOutput = stationOutputWitness ? { ...probe.stationOutput,
    rawEvidence: await session.rawEvidence(probe.stationOutput.contexts, true), firstSignal: workloadHold?.stationSignal ?? null } : null
  if (stationOutput) {
    stationOutput.errors = stationOutput.errors.map(browserFailure)
    stationOutput.errors.push(...stationOutput.rawEvidence.filter(row => row.graphError).map(row => row.graphError))
  }
  const stationOutputDisposition = stationOutputWitness ? evaluateStationOutputWitness({ stationId: station.id, workload, seconds,
    observedEndAt: workloadHold?.observedEndAt, concurrentUi: workloadHold?.concurrentUi,
    aggregate: { ...witnessInput, firstSignal: workloadHold?.signal }, stationOutput }) : null
  const outcome = error ? 'failed' : capture.outcome !== 'completed' ? capture.outcome : handoffPcm && handoffPcm.outcome !== 'completed' ? 'handoff-capture-incomplete' : workloadCapture && workloadCapture.outcome !== 'completed' ? 'workload-capture-incomplete' : stationOutputDisposition && stationOutputDisposition.outcome !== 'station-output-witnessed-contiguous' ? 'station-output-capture-incomplete' : 'completed'
  const rows = requests.slice(requestStart)
  const media = rows.filter(row => row.media)
  const preparationEvents = probe.timing.filter(timing => timing.observedAt >= before.at)
  const preparation = preparationEvents.find(timing => timing.stationId === station.id && timing.observedAt >= playAt) ?? null
  const report = {
    stationId: station.id, condition, outcome, error, playAt, stoppedAt, workload, switchObservations, handoff,
    claimedRunnerRevision: revision, ...session.provenance, userAgent: await page.evaluate(() => navigator.userAgent),
    reportedConnection: before.reportedConnection, reportedDeviceMemoryGiB: before.reportedDeviceMemoryGiB,
    signalObservationTimeoutSeconds: firstSignalWait, stationObservationEndedAt, stationHoldSeconds, capture, workloadCapture, rawEvidence,
    ...(captureWitness ? { witnessedCapture, witnessedWorkloadCapture } : {}),
    ...(stationOutputWitness ? { workloadSeconds: seconds, stationOutputWitness: { contexts: stationOutput.contexts, rawEvidence: stationOutput.rawEvidence,
      errors: stationOutput.errors, firstSignal: stationOutput.firstSignal, signal: summarizeSignal(stationOutput.windows), mixStates: stationOutput.mixStates,
      concurrentUi: workloadHold?.concurrentUi, disposition: stationOutputDisposition } } : {}),
    rawFirstThresholdMs: playAt !== null && firstSignalAt !== null ? firstSignalAt - playAt : null,
    firstSignalMs: playAt !== null && firstSignalAt !== null && !prePlaySignal ? firstSignalAt - playAt : null,
    prePlaySignal,
    readinessMs: playAt !== null && readinessObservedAt !== null ? readinessObservedAt - playAt : null,
    failureObservedAt, failureMs: playAt !== null && failureObservedAt !== null ? failureObservedAt - playAt : null,
    controls: probe.controls.slice(before.controlCount),
    scheduledReadinessMs: playAt !== null && preparation ? preparation.observedAt - playAt : null,
    readinessObservedAt, preparation, preparationEvents, threshold,
    sampleDelivery: probe.sampleDelivery.filter(event => event.observedAt >= before.at),
    sampleCache: probe.sampleCache.filter(event => event.observedAt >= before.at),
    firstSignalClockSource: signal?.clockSource ?? null,
    leftCensored,
    captureContexts: probe.contexts, captureWindowCount: windows.length,
    signal: summarizeSignal(windows),
    capturedFrames: windows.reduce((sum, reading) => sum + reading.frames, 0),
    peak: Math.max(0, ...windows.map(reading => reading.peak)),
    clippedSamples: windows.reduce((sum, reading) => sum + reading.clippedSamples, 0),
    maxDelta: Math.max(0, ...windows.map(reading => reading.maxDelta)),
    stagedDeliveries: session.stagedDeliveries?.slice(stagedStart) ?? null,
    network: { requests: rows.length, mediaRequests: media.length, mediaCacheHits: media.filter(row => row.cache).length, transferredBytes: rows.reduce((sum,row) => sum + (row.transferredBytes ?? 0), 0), mediaTransferredBytes: media.reduce((sum,row) => sum + (row.transferredBytes ?? 0), 0), unfinishedRequests: rows.filter(row => row.transferredBytes === undefined && !row.failed).length },
    decode: probe.decoding.filter(row => row.startedAt >= (condition === 'warm' ? before.at : 0)),
    render: probe.rendering.filter(row => row.startedAt >= (condition === 'warm' ? before.at : 0)),
    resources: samples.slice(startSample), resourceSummary: summarizeResources(samples.slice(startSample)), probeErrors, browserErrors: browserErrors.splice(0),
    unprepared: session.unprepared,
    signalStatus: prePlaySignal ? 'preexisting-digital-signal' : signal ? 'observed-digital-threshold' : 'not-observed-within-capture',
    listenerDisposition: 'open',
  }
  if (captureWitness) {
    // The legacy signal sidecar begins at the attempt boundary. The aggregate
    // witness validates packet order from zero, including pre-Play packets.
    const aggregate = `${name}-aggregate-witness-signal.json`
    await writeFile(join(output, aggregate), JSON.stringify(probe.windows))
    report.aggregateWitnessLedger = aggregate
  }
  if (stationOutput) {
    const fileError = await session.verifyStationOutputFiles(report)
    report.stationOutputWitness.runDisposition = evaluateStationOutputRun(report, fileError)
    const branch = `${name}-station-output-signal.json`
    await writeFile(join(output, branch), JSON.stringify(stationOutput.windows))
    report.stationOutputWitness.ledgers = { aggregate: report.aggregateWitnessLedger, branch }
  }
  await writeFile(join(output, `${name}-signal.json`), JSON.stringify(windows))
  await writeFile(join(output, `${name}-network.json`), JSON.stringify(rows))
  await writeFile(join(output, `${name}.json`), JSON.stringify(report, null, 2))
  console.log(JSON.stringify({ stationId: station.id, condition, outcome, firstSignalMs: report.firstSignalMs, readinessMs: report.readinessMs, peak: report.peak, windows: report.captureWindowCount, error, probeErrors: report.probeErrors }))
  return report
}

/** Persist every attempted condition even when setup or capture fails. A cold
 * failure cannot establish that a later run has a fully prepared warm context. */
async function failedReceipt(station, name, condition, error) {
  const report = { stationId: station.id, condition, outcome: 'failed', claimedRunnerRevision: revision, expectedLocalBuildId: localBuildId, servedBuildId: null, provenSourceRevision: null, firstSignalMs: null, readinessMs: null, error: captureFailure(error), listenerDisposition: 'open' }
  await writeFile(join(output, `${name}.json`), JSON.stringify(report, null, 2))
  console.log(JSON.stringify(report))
  return report
}

async function measureCondition(station, name, condition, operation) {
  try { return await operation() }
  catch (error) { return failedReceipt(station, name, condition, error) }
}

let runFailed = false
try {
  const alternate = alternateShell ? await launchAlternateShell(chromium, playwright.version) : null
  browser = alternateShell ? alternate.browser : await chromium.launch({
    headless: !values.headed, ...(browserChannel ? { channel: browserChannel } : {}), executablePath, args,
  })
  const browserProfile = alternate?.profile ?? { browserVersion: browser.version(), browserChannel: browserChannel ?? 'playwright-default' }
  const metadata = {
    claimedRunnerRevision: revision, runnerWorktreeClean, expectedLocalBuildId: localBuildId, buildProof, ...browserProfile,
    viewport: { width: 1440, height: 900 }, host: { platform: platform(), release: release(), arch: arch(), cpu: cpus()[0].model, logicalCpu: cpus().length, memoryBytes: totalmem() },
    handoffCase: handoffCase ?? null, handoffBefore, handoffTarget: handoffTarget?.id ?? null, handoffThird: handoffThird?.id ?? null, handoffReportedMemoryGiB: reportedMemoryGiB ?? null,
    entry: `${origin.origin}/music`, hostWorkload: values['host-workload'], network: { ...network, configuredVia: 'CDP emulateNetworkConditions', uploadMbps: network.mbps },
    stagedSampleFixtureSha256: stagedFixture?.sha256 ?? null,
    animaliaControlRng: controlRng ?? null,
    audibleThreshold: threshold, attempts, seconds, firstSignalWaitSeconds: firstSignalWait, setupTimeoutMs, startupTimeoutMs, headed: Boolean(values.headed), startedAt: new Date().toISOString(),
    ...(captureWitness ? { captureWitness: captureWitnessConfig } : {}),
    ...(stationOutputWitness ? { stationOutputWitness: { route: 'mixer-station', isolatedPostPrivateGain: true } } : {}),
    limitations: ['Digital WebAudio destination evidence, before physical output transducer; listener classification remains open.', 'Renderer JS heap and TaskDuration plus sampled CDP browser-process cumulative CPU seconds and Linux RSS. RSS may double-count shared pages. Decoded byte totals measure allocation work, not retention.', 'Raw PCM is interleaved stereo Float32 little-endian when enabled.', ...(stagedFixture ? ['The selected station uses local immutable intercepted sample bytes; routing disables HTTP cache and does not measure live CDN throughput. Fixture-delivered bytes are recorded independently.'] : [])],
  }
  if (captureWitness) metadata.limitations.push('Opt-in silent marker adds render work. Witnessed capture proves concurrent PCM delivery to the probe and leaves physical output and audio artifact disposition open.')
  if (diagnostic) {
    metadata.rendererDiagnostic = { diagnostic, executablePath: executablePath ?? null, args, acceptance: false }
    metadata.limitations.push('Short renderer diagnostic only. Exclude from acceptance and performance comparisons.')
  }
  if (stationDiagnostic) {
    metadata.rendererDiagnostic = { diagnostic: 'alternate-station', acceptance: false }
    metadata.limitations.push('Short #295 renderer diagnostic only. Exclude from acceptance and performance comparisons.')
  }
  if (stationOutputWitness) metadata.limitations.push('The additional independent station witness observes the post-private-gain mixer foundation before the master; aggregate capture and actual listening remain required.')
  await writeFile(join(output, 'profile.json'), JSON.stringify(metadata, null, 2))
  browserCdp = await browser.newBrowserCDPSession()

  for (const station of selected) {
    const cold = [], warm = [], cached = []
    for (let attempt = 1; attempt <= attempts; attempt += 1) {
      const prefix = `${station.id}-${String(attempt).padStart(2, '0')}`
      const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, serviceWorkers: stagedFixture ? 'block' : 'allow' })
      let session = null
      try {
        const coldResult = await measureCondition(station, `${prefix}-cold`, 'cold', async () => {
          session = await openPage(context, prefix, station)
          const play = await selectStation(session.page, station)
          if (!values.unprepared) await delay(3000)
          return captureRun(session, station, 'cold', `${prefix}-cold`, play)
        })
        cold.push(coldResult)
        if (values.condition !== 'cold') {
          warm.push(await measureCondition(station, `${prefix}-warm`, 'warm', async () => {
            if (!Number.isFinite(coldResult.readinessMs) || !Number.isFinite(coldResult.stoppedAt)) throw Error('Cold playback did not reach observed readiness and Stop; no established warm session.')
            return captureRun(session, station, 'warm', `${prefix}-warm`, session.page.getByTestId('music-player-toolbar').getByRole('button', { name: 'Play', exact: true }))
          }))
        }
        if (session) await session.close()
        if (values.condition === 'all') {
          cached.push(await measureCondition(station, `${prefix}-cached`, 'media-cached', async () => {
            if (!Number.isFinite(coldResult.readinessMs)) throw Error('Cold playback did not reach observed readiness; no established cached-media session.')
            const cachedSession = await openPage(context, `${prefix}-cached`, station)
            try { return await captureRun(cachedSession, station, 'media-cached', `${prefix}-cached`, await selectStation(cachedSession.page, station)) }
            finally { await cachedSession.close() }
          }))
        }
      } finally { await context.close() }
      await writeFile(join(output, `${station.id}-distribution.json`), JSON.stringify({ cold: summarizeStartup(cold), warm: summarizeStartup(warm), mediaCached: summarizeStartup(cached) }, null, 2))
    }
  }
} catch (error) {
  runFailed = true
  throw error
} finally {
  // Finalize diagnostics even if close fails, preserving the original run error.
  try {
    try { await browser?.close() }
    finally { await rendererTrace?.finish() }
  } catch (error) {
    if (!runFailed) throw error
  }
}
