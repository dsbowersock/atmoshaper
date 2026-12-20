import { chromium } from 'playwright'
import { centerCarouselItem } from '../../tests/browser/carousel-test-helpers.ts'
import { execFileSync } from 'node:child_process'
import { mkdir, writeFile, appendFile, readFile, access } from 'node:fs/promises'
import { platform, release, arch, cpus, totalmem } from 'node:os'
import { resolve, join } from 'node:path'
import { parseArgs } from 'node:util'
import { setTimeout as delay } from 'node:timers/promises'
import { stationInventory } from './catalog.mjs'
import { buildWebProbe } from './web-probe.mjs'
import { summarizeSignal, summarizeStartup, summarizeResources } from './report.mjs'
import { startConcurrentWorkload, repeatSwitches } from './web-workloads.mjs'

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
  bandwidth: { type: 'string', default: '25' },
  'host-workload': { type: 'string', default: 'Host processes uncontrolled; record overlapping workloads separately.' },
  output: { type: 'string', default: 'test-results/music-performance' },
  raw: { type: 'boolean' },
  inventory: { type: 'boolean' },
  unprepared: { type: 'boolean' },
  headed: { type: 'boolean' },
  concurrent: { type: 'boolean' },
  switches: { type: 'string', default: '0' },
  condition: { type: 'string', default: 'all' },
} })
const stations = stationInventory()
const output = resolve(values.output)
if (!values.inventory && await access(join(output, 'profile.json')).then(() => true, () => false)) throw Error('Use a fresh output directory for every campaign.')
await mkdir(output, { recursive: true })
await writeFile(join(output, 'catalog.json'), JSON.stringify({
  webCount: stations.length, nativeCount: stations.filter(station => station.nativeAndroid).length, stations,
}, null, 2))
if (values.inventory) process.exit(0)
const origin = new URL(values.origin)
if (!['127.0.0.1', 'localhost', '[::1]'].includes(origin.hostname) || origin.protocol !== 'http:') throw Error('Use an isolated loopback Music preview.')
const selected = values.station ? values.station.map(id => stations.find(station => station.id === id) ?? (() => { throw Error(`Unknown station ${id}`) })()) : stations
const attempts = Number(values.attempts)
const seconds = Number(values.seconds)
const firstSignalWait = Number(values['first-signal-wait'])
const network = profile[values.bandwidth]
const switches = Number(values.switches)
if (!Number.isInteger(switches) || switches < 0) throw Error('Switch count must be a nonnegative integer.')
if ((values.concurrent || switches) && (values.condition !== 'cold' || attempts !== 1)) throw Error('Workload and switch recordings use --attempts 1 --condition cold.')
if (values.unprepared && values.condition !== 'cold') throw Error('Use --condition cold for an intentionally held station index; routing disables HTTP cache.')
if (!Number.isInteger(attempts) || attempts < 1 || !Number.isFinite(seconds) || seconds < 1 || !Number.isFinite(firstSignalWait) || firstSignalWait < 1 || !network || !['all','cold','cold-warm'].includes(values.condition)) throw Error('Invalid benchmark profile.')
const threshold = 0.0001
const revision = execFileSync('git', ['rev-parse', 'HEAD'], { encoding: 'utf8' }).trim()
const localBuildId = await readFile(new URL('../../.next/BUILD_ID', import.meta.url), 'utf8').then(value => value.trim(), () => null)
const browser = await chromium.launch({ headless: !values.headed, args: ['--no-sandbox'] })
const metadata = {
  revision, localBuildId, browserVersion: browser.version(), viewport: { width: 1440, height: 900 }, host: { platform: platform(), release: release(), arch: arch(), cpu: cpus()[0].model, logicalCpu: cpus().length, memoryBytes: totalmem() },
  entry: `${origin.origin}/music`, hostWorkload: values['host-workload'], network: { ...network, configuredVia: 'CDP emulateNetworkConditions', uploadMbps: network.mbps },
  audibleThreshold: threshold, attempts, seconds, firstSignalWaitSeconds: firstSignalWait, headed: Boolean(values.headed), startedAt: new Date().toISOString(),
  limitations: ['Digital WebAudio destination evidence, before physical output transducer; listener classification remains open.', 'Renderer JS heap and TaskDuration plus sampled CDP browser-process cumulative CPU seconds and Linux RSS. RSS may double-count shared pages. Decoded byte totals measure allocation work, not retention.', 'Raw PCM is interleaved stereo Float32 little-endian when enabled.'],
}
await writeFile(join(output, 'profile.json'), JSON.stringify(metadata, null, 2))
const browserErrors = []
const browserCdp = await browser.newBrowserCDPSession()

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
  page.on('pageerror', error => browserErrors.push(String(error)))
  await page.addInitScript({ content: buildWebProbe({ threshold, raw: values.raw }) })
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
  if (values.raw) await page.exposeBinding('__atmoWritePCM', (_, { contextId, pcm }) => {
    const path = join(output, `${name}-context-${contextId}.f32le`)
    const pending = (pcmWrites.get(path) ?? Promise.resolve()).then(() => appendFile(path, Buffer.from(pcm, 'base64')))
    pcmWrites.set(path, pending)
    return pending
  })
  const cdp = await context.newCDPSession(page)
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
    const request = { path: url.origin + url.pathname, observedAt: event.timestamp, media: /\/(?:audio\/)?atmosphere\//i.test(url.pathname) }
    inFlight.set(event.requestId, request)
    requests.push(request)
  })
  cdp.on('Network.requestServedFromCache', event => { const row = inFlight.get(event.requestId); if (row) row.cache = true })
  cdp.on('Network.responseReceived', event => {
    const row = inFlight.get(event.requestId)
    if (row) Object.assign(row, { status: event.response.status, cache: Boolean(row.cache || event.response.fromDiskCache), serviceWorker: event.response.fromServiceWorker, mimeType: event.response.mimeType, responseTiming: event.response.timing ?? null, headersReceivedAt: event.timestamp })
  })
  cdp.on('Network.loadingFinished', event => { const row = inFlight.get(event.requestId); if (row) Object.assign(row, { transferredBytes: event.encodedDataLength, finishedAt: event.timestamp }); inFlight.delete(event.requestId) })
  cdp.on('Network.loadingFailed', event => { const row = inFlight.get(event.requestId); if (row) row.failed = event.errorText; inFlight.delete(event.requestId) })
  const samples = []
  async function sampleResources() {
    const { metrics } = await cdp.send('Performance.getMetrics')
    samples.push({ observedAt: new Date().toISOString(), browserProcesses: await sampleBrowserProcesses(), ...Object.fromEntries(metrics.filter(row => ['Timestamp','TaskDuration','ScriptDuration','JSHeapUsedSize','JSHeapTotalSize','Nodes','Documents'].includes(row.name)).map(row => [row.name, row.value])) })
  }
  await sampleResources()
  await page.goto(new URL('/music', origin).href, { waitUntil: 'domcontentloaded' })
  await sampleResources()
  return { page, requests, samples, sampleResources, unprepared, async close() {
    releaseIndex?.()
    await page.close()
    await Promise.all(pcmWrites.values())
  } }
}

async function selectStation(page, station) {
  const region = page.getByRole('region', { name: 'Atmosphere audio stations' })
  await region.waitFor()
  await page.waitForFunction(() => document.querySelector('[data-music-storage-status]')?.getAttribute('data-music-storage-status') === 'available', null, { timeout: 30_000 })
  await page.getByRole('group', { name: 'Station category' }).getByRole('button', { name: station.category, exact: true }).click()
  await centerCarouselItem(page, station.id, 'Next station')
  return page.getByRole('button', { name: `Play ${station.title}`, exact: true })
}

async function captureRun(session, station, condition, name, play) {
  const { page, requests, samples } = session
  const before = await page.evaluate(() => ({ at: performance.now(), windowCount: window.__atmoPerformance.windows.length, controlCount: window.__atmoPerformance.controls.length }))
  const requestStart = condition === 'warm' ? requests.length : 0
  await session.sampleResources()
  const startSample = condition === 'warm' ? samples.length - 1 : 0
  let outcome = 'completed', error = null, readinessObservedAt = null, stationObservationEndedAt = null, workload = null, switchObservations = []
  const player = page.getByTestId('music-player-toolbar')
  try {
    if (values.unprepared && condition === 'cold') await play.press('Enter')
    else await play.click({ timeout: 30_000 })
    let readyDone = false, readyError = null
    const ready = page.waitForFunction(() => document.querySelector('[data-testid="music-player-toolbar"]')?.getAttribute('data-playback-state') === 'playing', null, { timeout: 120_000 })
      .catch(caught => { readyError = caught }).finally(() => { readyDone = true })
    while (!readyDone) {
      await session.sampleResources()
      await delay(500)
    }
    await ready
    if (readyError) throw readyError
    readinessObservedAt = await page.evaluate(() => performance.now())
    const minimumEnd = Date.now() + seconds * 1000
    const signalDeadline = Date.now() + firstSignalWait * 1000
    const hasSignal = () => page.evaluate(({ windowCount, controlCount }) => {
      const probe = window.__atmoPerformance
      const play = probe.controls.slice(controlCount).find(control => /^Play(?:\s|$)/i.test(control.label))
      return Boolean(play && probe.windows.slice(windowCount).some(row => row.firstAudibleFrame !== null && row.firstAudibleFrame * 1000 / row.sampleRate + row.clockOffsetMs >= play.observedAt))
    }, before)
    // Wait independently for a digital threshold crossing, including authored
    // opening rests, instead of truncating cold starts at the minimum hold.
    do {
      await session.sampleResources()
      await delay(1000)
    } while (Date.now() < minimumEnd || (Date.now() < signalDeadline && !await hasSignal()))
    // Workload starts after a distinct station-only interval.
    stationObservationEndedAt = await page.evaluate(() => performance.now())
    if (switches) switchObservations = await repeatSwitches(page, switches)
    if (values.concurrent) {
      workload = await startConcurrentWorkload(page, station)
      const workloadEnd = Date.now() + seconds * 1000
      do { await session.sampleResources(); await delay(1000) } while (Date.now() < workloadEnd)
    }
  } catch (caught) {
    outcome = 'failed'; error = String(caught)
  }
  stationObservationEndedAt ??= await page.evaluate(() => performance.now())
  let stoppedAt = null
  if (await player.getByRole('button', { name: 'Stop', exact: true }).isVisible()) {
    await player.getByRole('button', { name: 'Stop', exact: true }).click()
    stoppedAt = await page.evaluate(() => performance.now())
    await delay(1500)
  }
  await session.sampleResources()
  const probe = await page.evaluate(() => window.__atmoPerformance)
  const input = probe.controls.slice(before.controlCount).find(control => /^Play(?:\s|$)/i.test(control.label))
  const playAt = input?.observedAt ?? null
  const windows = probe.windows.slice(before.windowCount)
  const signal = playAt === null ? null : windows.find(reading => {
    if (reading.firstAudibleFrame === null) return false
    const observed = reading.firstAudibleFrame * 1000 / reading.sampleRate + reading.clockOffsetMs
    return observed >= playAt && observed <= stationObservationEndedAt
  })
  const firstSignalAt = signal ? signal.firstAudibleFrame * 1000 / signal.sampleRate + signal.clockOffsetMs : null
  const readyEvent = probe.controls.slice(before.controlCount).find(control => control.label === 'state:playing')
  readinessObservedAt = readyEvent?.observedAt ?? readinessObservedAt
  const rows = requests.slice(requestStart)
  const media = rows.filter(row => row.media)
  const preparation = probe.timing.findLast(timing => timing.stationId === station.id && timing.observedAt >= playAt) ?? null
  const report = {
    stationId: station.id, condition, outcome, error, playAt, stoppedAt, workload, switchObservations,
    sourceRevision: revision, localBuildId, userAgent: await page.evaluate(() => navigator.userAgent),
    signalObservationTimeoutSeconds: firstSignalWait, stationObservationEndedAt,
    firstSignalMs: playAt !== null && firstSignalAt !== null ? firstSignalAt - playAt : null,
    readinessMs: playAt !== null && readinessObservedAt !== null ? readinessObservedAt - playAt : null,
    controls: probe.controls.slice(before.controlCount),
    scheduledReadinessMs: playAt !== null && preparation ? preparation.observedAt - playAt : null,
    readinessObservedAt, preparation, threshold,
    firstSignalClockSource: signal?.clockSource ?? null,
    leftCensored: Boolean(signal && signal.firstAudibleFrame === windows.find(row => row.contextId === signal.contextId)?.startFrame),
    captureContexts: probe.contexts, captureWindowCount: windows.length,
    signal: summarizeSignal(windows),
    capturedFrames: windows.reduce((sum, reading) => sum + reading.frames, 0),
    peak: Math.max(0, ...windows.map(reading => reading.peak)),
    clippedSamples: windows.reduce((sum, reading) => sum + reading.clippedSamples, 0),
    maxDelta: Math.max(0, ...windows.map(reading => reading.maxDelta)),
    network: { requests: rows.length, mediaRequests: media.length, mediaCacheHits: media.filter(row => row.cache).length, transferredBytes: rows.reduce((sum,row) => sum + (row.transferredBytes ?? 0), 0), mediaTransferredBytes: media.reduce((sum,row) => sum + (row.transferredBytes ?? 0), 0), unfinishedRequests: rows.filter(row => row.transferredBytes === undefined && !row.failed).length },
    decode: probe.decoding.filter(row => row.startedAt >= (condition === 'warm' ? before.at : 0)),
    render: probe.rendering.filter(row => row.startedAt >= (condition === 'warm' ? before.at : 0)),
    resources: samples.slice(startSample), resourceSummary: summarizeResources(samples.slice(startSample)), probeErrors: probe.errors, browserErrors: browserErrors.splice(0),
    unprepared: session.unprepared,
    signalStatus: signal ? 'observed-digital-threshold' : 'not-observed-within-capture',
    listenerDisposition: 'open',
  }
  await writeFile(join(output, `${name}.json`), JSON.stringify(report, null, 2))
  await writeFile(join(output, `${name}-signal.json`), JSON.stringify(windows))
  await writeFile(join(output, `${name}-network.json`), JSON.stringify(rows))
  console.log(JSON.stringify({ stationId: station.id, condition, outcome, firstSignalMs: report.firstSignalMs, readinessMs: report.readinessMs, peak: report.peak, windows: report.captureWindowCount, error, probeErrors: report.probeErrors }))
  return report
}

/** Persist every attempted condition even when setup or capture fails. A cold
 * failure cannot establish that a later run has a fully prepared warm context. */
async function failedReceipt(station, name, condition, error) {
  const report = { stationId: station.id, condition, outcome: 'failed', firstSignalMs: null, readinessMs: null, error: String(error), listenerDisposition: 'open' }
  await writeFile(join(output, `${name}.json`), JSON.stringify(report, null, 2))
  console.log(JSON.stringify(report))
  return report
}

async function measureCondition(station, name, condition, operation) {
  try { return await operation() }
  catch (error) { return failedReceipt(station, name, condition, error) }
}

try {
  for (const station of selected) {
    const cold = [], warm = [], cached = []
    for (let attempt = 1; attempt <= attempts; attempt += 1) {
      const prefix = `${station.id}-${String(attempt).padStart(2, '0')}`
      const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, serviceWorkers: 'allow' })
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
            if (coldResult.outcome !== 'completed') throw Error('Cold playback did not complete; no established warm session.')
            return captureRun(session, station, 'warm', `${prefix}-warm`, session.page.getByTestId('music-player-toolbar').getByRole('button', { name: 'Play', exact: true }))
          }))
        }
        if (session) await session.close()
        if (values.condition === 'all') {
          cached.push(await measureCondition(station, `${prefix}-cached`, 'media-cached', async () => {
            if (coldResult.outcome !== 'completed') throw Error('Cold playback did not complete; no established cached-media session.')
            const cachedSession = await openPage(context, `${prefix}-cached`, station)
            try { return await captureRun(cachedSession, station, 'media-cached', `${prefix}-cached`, await selectStation(cachedSession.page, station)) }
            finally { await cachedSession.close() }
          }))
        }
      } finally { await context.close() }
      await writeFile(join(output, `${station.id}-distribution.json`), JSON.stringify({ cold: summarizeStartup(cold), warm: summarizeStartup(warm), mediaCached: summarizeStartup(cached) }, null, 2))
    }
  }
} finally { await browser.close() }
