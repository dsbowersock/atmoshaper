import test from 'node:test'
import assert from 'node:assert/strict'
import { createSignalWindow, readSignalFrames } from '../scripts/music-performance/signal.mjs'
import { runInNewContext } from 'node:vm'
import { playbackTerminal } from '../scripts/music-performance/web-probe.mjs'

test('startup observes terminal transitions after the measured Play', () => {
  const controls = []
  const observe = (label, observedAt) => controls.push({ label, observedAt })
  const poll = (state, controlCount = 0) => runInNewContext(
    `(${playbackTerminal})(controlCount)`,
    { controlCount, window: { __atmoPerformance: { controls } }, document: {
      querySelector: () => ({ getAttribute: () => state }),
    } },
  )
  observe('state:failed', 1)
  observe('Play Didgeridoobeats', 5409.6)
  assert.equal(poll('failed'), false)
  observe('state:loading', 5428.3)
  assert.equal(poll('loading'), false)
  observe('state:failed', 5500.8)
  assert.deepEqual({ ...poll('failed') }, { label: 'state:failed', observedAt: 5500.8 })
  observe('Stop', 5600)
  observe('state:stopped', 5601)
  assert.equal(poll('stopped', 4), false)
  assert.equal(poll('stopped').label, 'state:failed')

  observe('Play', 6000)
  assert.equal(poll('playing', 4), false)
  observe('state:playing', 6010)
  assert.equal(poll('playing', 4).observedAt, 6010)
  assert.equal(poll('playing', 8), false)

  observe('state:interrupted', 6020)
  observe('state:loading', 6030)
  assert.equal(poll('loading', 4), false)
  observe('state:failed', 6040)
  assert.equal(poll('failed', 4).observedAt, 6040)
  observe('state:playing', 6050)
  assert.deepEqual({ ...poll('playing', 4) }, { label: 'state:failed', observedAt: 6040 })

  const nextAttempt = controls.length
  observe('Play', 7000)
  observe('state:loading', 7010)
  observe('state:playing', 7020)
  observe('state:interrupted', 7030)
  observe('state:loading', 7040)
  assert.equal(poll('playing', nextAttempt), false)
  observe('state:playing', 7050)
  assert.deepEqual({ ...poll('playing', nextAttempt) }, { label: 'state:playing', observedAt: 7050 })
})

test('signal capture distinguishes silence, quiet music and damaged controls across frame boundaries', () => {
  const window = createSignalWindow(0)
  readSignalFrames(window, [new Float32Array(480)], 0, 0.0001)
  assert.equal(window.firstAudibleFrame, null)
  const clean = Float32Array.from({ length: 480 }, (_, i) => 0.01 * Math.sin(i / 48 * 2 * Math.PI))
  readSignalFrames(window, [clean], 480, 0.0001)
  assert.equal(window.firstAudibleFrame, 481)
  assert.ok(window.peak < 0.011)
  assert.ok(window.maxDelta < 0.002)
  assert.equal(window.clippedSamples, 0)
  readSignalFrames(window, [Float32Array.of(1, -1)], 960, 0.0001)
  assert.equal(window.peak, 1)
  assert.equal(window.maxDelta, 2)
  assert.equal(window.clippedSamples, 2)
  assert.equal(window.frames, 962)
})

import { stationInventory } from '../scripts/music-performance/catalog.mjs'

test('performance inventory covers the actual web and native player catalogs', () => {
  const stations = stationInventory()
  assert.equal(stations.length, 58)
  assert.equal(stations.filter(station => station.nativeAndroid).length, 57)
  assert.equal(new Set(stations.map(station => station.id)).size, 58)
  assert.ok(stations.every(station => station.category && station.generatorVersion))
  assert.ok(stations.filter(station => station.nativeAndroid).every(station => station.downloadManifests.opus))
  assert.deepEqual(stations.filter(station => !station.nativeAndroid).map(station => station.id), ['mlab-proof-drone'])
})

import { summarizeSignal, summarizeStartup } from '../scripts/music-performance/report.mjs'

test('summary counts missing capture frames, sustained silence and independent threshold candidates', () => {
  const row = (startFrame, overrides = {}) => ({ startFrame, frames: 100, sampleRate: 1000, contextId: 0, peak: .01, maxDelta: .001, clippedSamples: 0, aboveThresholdFrames: 80, ...overrides })
  const summary = summarizeSignal([row(0), row(100, { aboveThresholdFrames: 0, peak: 0 }), row(250, { aboveThresholdFrames: 0, peak: 0 }), row(350, { maxDelta: .8, clippedSamples: 2 })])
  assert.equal(summary.capturedSeconds, .4)
  assert.equal(summary.missingFrames, 50)
  assert.equal(summary.clippingCandidates.length, 1)
  assert.equal(summary.abruptChangeCandidates.length, 1)
  assert.equal(summary.silentWindows.length, 2)
})

test('startup percentiles retain missing and failed attempts in the success denominator', () => {
  const attempts = [{ firstSignalMs: 1000, readinessMs: 900, outcome: 'completed' }, { firstSignalMs: 3001, readinessMs: 2000, leftCensored: true, outcome: 'completed' }, { firstSignalMs: null, outcome: 'failed' }]
  assert.deepEqual(summarizeStartup(attempts), { attempts: 3, signalCount: 2, completed: 2, p50Ms: 1000, p95Ms: 3001, within3s: 1, within1s: 1, leftCensored: 1, readyCount: 2, p50ReadinessMs: 900, p95ReadinessMs: 2000 })
})

import { summarizeResources } from '../scripts/music-performance/report.mjs'

test('resource summary preserves actual sampled heap, process RSS and CPU intervals', () => {
  const row = (heap, task, processes) => ({ JSHeapUsedSize: heap, TaskDuration: task, browserProcesses: processes })
  const process = (id, cpuTime, rssBytes) => ({ id, cpuTime, rssBytes })
  const summary = summarizeResources([
    row(10, 1, [process(1, 2, 50), process(2, 5, 60)]),
    row(30, 3, [process(1, 3, 75), process(2, 6, 65)]),
    row(15, 5, [process(1, 4, 55), process(3, 2, 40)]),
  ])
  assert.deepEqual(summary, {
    peakSampledJsHeapBytes: 30, retainedSampledJsHeapBytes: 15,
    rendererTaskSeconds: 4, peakSampledBrowserRssBytes: 140, retainedSampledBrowserRssBytes: 95,
    observedBrowserCpuSeconds: 3,
  })
})

import { evaluateCapture } from '../scripts/music-performance/report.mjs'
import { makeRunDirectory, readServedBuildId, bindBuildProof } from '../scripts/music-performance/provenance.mjs'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'

test('a playback run requires observed readiness, a first signal and complete render-frame coverage', () => {
  const first = { contextId: 0, sampleRate: 1000, startFrame: 0, frames: 100, firstAudibleFrame: 20, clockOffsetMs: 0 }
  const following = { ...first, startFrame: 100, firstAudibleFrame: 100 }
  const run = { playAt: 0, readinessAt: 10, firstSignal: first, holdSeconds: .15, observationEndAt: 180, windows: [first, following], probeErrors: [] }
  assert.equal(evaluateCapture(run).outcome, 'completed')
  assert.equal(evaluateCapture({ ...run, firstSignal: null }).outcome, 'no-signal')
  assert.equal(evaluateCapture({ ...run, readinessAt: null }).outcome, 'readiness-unobserved')
  assert.equal(evaluateCapture({ ...run, windows: [first, { ...following, startFrame: 110 }] }).outcome, 'capture-incomplete')
  assert.equal(evaluateCapture({ ...run, windows: [first] }).outcome, 'capture-incomplete')
  assert.equal(evaluateCapture({ ...run, observationEndAt: 100 }).outcome, 'capture-incomplete')
  assert.equal(evaluateCapture({ ...run, probeErrors: ['worklet failure'] }).outcome, 'capture-incomplete')
  assert.equal(evaluateCapture({ ...run, prePlaySignal: true }).outcome, 'capture-incomplete')
})

test('simultaneous campaign allocation allows exactly one writer', async () => {
  const root = await mkdtemp(join(tmpdir(), 'music-performance-test-'))
  try {
    const path = join(root, 'nested', 'campaign')
    const results = await Promise.allSettled([makeRunDirectory(path), makeRunDirectory(path)])
    assert.equal(results.filter(result => result.status === 'fulfilled').length, 1)
    assert.equal(results.filter(result => result.status === 'rejected').length, 1)
  } finally { await rm(root, { recursive: true, force: true }) }
})

test('served Next build identity is verified independently of a claimed source revision', () => {
  const html = String.raw`<script>self.__next_f.push([1,"0:{\"b\":\"fixture-build\"}"])</script>`
  assert.equal(readServedBuildId(html), 'fixture-build')
  assert.throws(() => readServedBuildId('<html>fixture-build</html>'), /build/i)
  assert.throws(() => bindBuildProof('different-build', 'fixture-build', null), /build/i)
  assert.deepEqual(bindBuildProof('fixture-build', 'fixture-build', null), { servedBuildId: 'fixture-build', provenSourceRevision: null })
  assert.deepEqual(bindBuildProof('fixture-build', 'fixture-build', { buildId: 'fixture-build', sourceRevision: 'a'.repeat(40), cleanSource: true }), { servedBuildId: 'fixture-build', provenSourceRevision: 'a'.repeat(40) })
  assert.equal(bindBuildProof('fixture-build', 'fixture-build', { buildId: 'fixture-build', sourceRevision: 'a'.repeat(40), cleanSource: false }).provenSourceRevision, null)
})

test('capture accounting rejects the observed paired 128-frame overlap and gap', () => {
  const row = startFrame => ({ startFrame, frames: 4480, sampleRate: 44100, contextId: 0, peak: .01, maxDelta: .001, clippedSamples: 0, aboveThresholdFrames: 80, firstAudibleFrame: startFrame + 10, clockOffsetMs: 0 })
  const windows = [row(24695552), row(24699904), row(24704512)]
  const summary = summarizeSignal(windows)
  assert.equal(summary.missingFrames, 128)
  assert.equal(summary.overlappingFrames, 128)
  assert.equal(evaluateCapture({ playAt: 1, readinessAt: 2, firstSignal: windows[0], holdSeconds: .25, observationEndAt: 600000, windows, probeErrors: [] }).outcome, 'capture-incomplete')
})

test('render-frame discontinuities inside one signal window remain visible', () => {
  const row = createSignalWindow(0)
  const channel = new Float32Array(128)
  readSignalFrames(row, [channel], 0, .0001)
  readSignalFrames(row, [channel], 128, .0001)
  readSignalFrames(row, [channel], 255, .0001)
  readSignalFrames(row, [channel], 384, .0001)
  assert.equal(row.endFrame, 512)
  assert.equal(row.missingWithinWindowFrames, 1)
  assert.equal(row.overlappingWithinWindowFrames, 1)
  const summary = summarizeSignal([{ ...row, sampleRate: 44100, contextId: 0 }])
  assert.equal(summary.missingFrames, 1)
  assert.equal(summary.overlappingFrames, 1)
})

import { nativeMeasurementBuildProof } from '../scripts/music-performance/provenance.mjs'

test('native measurement source proof requires a verified ordinary APK digest and stable clean source', () => {
  const ordinary = Buffer.from(JSON.stringify({ sha256: 'b'.repeat(64), assembled: true, lintPassed: true, checkedAt: '2026-12-20T00:00:00Z' }))
  const source = { revision: 'a'.repeat(40), clean: true }
  const result = nativeMeasurementBuildProof(ordinary, 'b'.repeat(64), source, source)
  assert.equal(result.sha256, 'b'.repeat(64))
  assert.equal(result.cleanSource, true)
  assert.equal(result.sourceRevision, source.revision)
  assert.match(result.ordinaryProofSha256, /^[a-f0-9]{64}$/)
  assert.equal(nativeMeasurementBuildProof(ordinary, 'b'.repeat(64), source, { ...source, clean: false }).cleanSource, false)
  assert.throws(() => nativeMeasurementBuildProof(ordinary, 'c'.repeat(64), source, source), /APK build proof mismatch/)
  assert.throws(() => nativeMeasurementBuildProof(Buffer.from(JSON.stringify({ sha256: 'b'.repeat(64), assembled: true, lintPassed: false })), 'b'.repeat(64), source, source), /APK build proof mismatch/)
  assert.throws(() => nativeMeasurementBuildProof(Buffer.from(JSON.stringify({ sha256: 'b'.repeat(64), assembled: 'true', lintPassed: true })), 'b'.repeat(64), source, source), /APK build proof mismatch/)
})

import { summarizeControlInterval } from '../scripts/music-performance/report.mjs'

test('calibration requires uninterrupted known control frames independently of preactivation monitor warm-up', () => {
  const row = (start, end, missing = 0) => ({ contextId: 0, startFrame: start, endFrame: end, frames: end - start - missing, sampleRate: 1000, missingWithinWindowFrames: missing, clippingCandidates: [], aboveThresholdFrames: 10 })
  const windows = [row(0, 100, 20), row(100, 200), row(200, 300), row(300, 400)]
  assert.equal(summarizeSignal(windows).missingFrames, 20)
  assert.equal(summarizeControlInterval(windows, 0, 150, 350).complete, true)
  assert.equal(summarizeControlInterval([windows[0], windows[1], row(205, 300), windows[3]], 0, 150, 350).complete, false)
  assert.equal(summarizeControlInterval(windows, 0, 150, 450).complete, false)
  const excursion = summarizeControlInterval([windows[0], windows[1], row(1000, 1100), windows[2], windows[3]], 0, 150, 350)
  assert.equal(excursion.complete, false)
  assert.equal(excursion.windows.length, 4)
})

import { spawnSync } from 'node:child_process'
import { access, mkdir, readFile, writeFile } from 'node:fs/promises'
import { chromium } from 'playwright'

test('runner closes the browser on startup failure and preserves the first error and receipts', async t => {
  const root = await mkdtemp(join(tmpdir(), 'music-performance-startup-'))
  const argv = process.argv
  t.after(async () => {
    process.argv = argv
    await rm(root, { recursive: true, force: true })
  })
  await writeFile(join(root, 'BUILD_ID'), 'test-build')
  for (const stage of ['launch', 'profile', 'cdp']) {
    const output = join(root, stage)
    const failure = Error(stage)
    const close = t.mock.fn(async () => { throw Error('close failed') })
    const launch = t.mock.method(chromium, 'launch', async () => {
      if (stage === 'launch') throw failure
      // Force the profile write to fail after the runner claims its directory.
      if (stage === 'profile') await mkdir(join(output, 'profile.json'))
      return {
        version: () => 'test-browser',
        newBrowserCDPSession: async () => { throw failure },
        close,
      }
    })
    process.argv = [process.execPath, 'web.mjs', '--output', output, '--build-proof-directory', root]
    const run = import(`../scripts/music-performance/web.mjs?${stage}`)
    await assert.rejects(run, stage === 'profile' ? /profile\.json/ : error => error === failure)
    assert.equal(launch.mock.callCount(), 1)
    launch.mock.restore()
    assert.equal(close.mock.callCount(), stage === 'launch' ? 0 : 1)
    assert.equal(JSON.parse(await readFile(join(output, 'catalog.json'))).webCount, 58)
    if (stage === 'cdp') {
      const profile = JSON.parse(await readFile(join(output, 'profile.json')))
      assert.equal(profile.browserVersion, 'test-browser')
      assert.equal(profile.expectedLocalBuildId, 'test-build')
    }
  }
})

test('alternate shell rejects incompatible profiles before allocating receipts', async () => {
  const root = await mkdtemp(join(tmpdir(), 'music-performance-alternate-'))
  try {
    const path = join(root, 'campaign')
    for (const flags of [['--inventory'], ['--headed'], ['--full-chromium'], ['--renderer-diagnostic', 'alternate'], []]) {
      const result = spawnSync(process.execPath, [
        'scripts/music-performance/web.mjs', '--alternate-chromium-shell', '--output', path, ...flags,
      ], { encoding: 'utf8' })
      assert.notEqual(result.status, 0)
      assert.match(result.stderr, /alternate shell/i)
      await assert.rejects(access(path))
    }
  } finally { await rm(root, { recursive: true, force: true }) }
})

test('alternate station diagnostics require one prepared staged #295 cold raw witness', async () => {
  const root = await mkdtemp(join(tmpdir(), 'music-performance-alternate-station-'))
  try {
    const output = join(root, 'campaign')
    const fixture = join(root, 'missing-fixture.json')
    const run = flags => spawnSync(process.execPath, [
      'scripts/music-performance/web.mjs', '--output', output, '--alternate-chromium-shell',
      '--alternate-station-diagnostic', '--attempts', '1', '--condition', 'cold', '--raw',
      '--capture-witness', '--seconds', '30', '--bandwidth', '25', ...flags,
    ], { encoding: 'utf8' })
    const staged = ['--staged-samples', fixture]
    const station = ['--station', 'generative-fm-didgeridoobeats']
    for (const flags of [
      station, staged, [...staged, '--station', 'generative-fm-little-bells'],
      ...[['--concurrent'], ['--unprepared'], ['--headed'], ['--full-chromium'], ['--inventory'],
        ['--renderer-diagnostic', 'alternate'], ['--seconds', '5'], ['--bandwidth', '1'],
        ['--station', 'generative-fm-buttafingers']].map(extra => [...staged, ...station, ...extra]),
    ]) {
      const result = run(flags)
      assert.notEqual(result.status, 0)
      assert.match(result.stderr, /alternate station diagnostic|capture witness requires/i)
      await assert.rejects(access(output))
    }
    // A missing fixture stops the allowed profile before any browser launch.
    for (const piece of ['didgeridoobeats', 'buttafingers']) {
      const result = run([...staged, '--station', 'generative-fm-' + piece])
      assert.notEqual(result.status, 0)
      assert.match(result.stderr, /ENOENT.*missing-fixture.json/)
      await assert.rejects(access(output))
    }
    const stationId = station[1]
    const candidate = stationInventory().find(row => row.id === stationId)
    const sampleIndex = { url: 'index.json', sha256: '0'.repeat(64) }
    const references = Object.fromEntries(Object.keys(candidate.sampleIndexes).map(format => [format, { sampleIndex }]))
    await writeFile(fixture, JSON.stringify({ stationId, references, records: { 'index.json': sampleIndex } }))
    const wrongSeal = run([...staged, ...station])
    assert.notEqual(wrongSeal.status, 0)
    assert.match(wrongSeal.stderr, /exact #295 fixture seal/)
    await assert.rejects(access(output))
  } finally { await rm(root, { recursive: true, force: true }) }
})

test('duplicate station requests are refused before allocating measurement receipts', async () => {
  const root = await mkdtemp(join(tmpdir(), 'music-performance-duplicate-'))
  try {
    const path = join(root, 'campaign')
    const result = spawnSync(process.execPath, ['scripts/music-performance/web.mjs', '--station', 'mlab-proof-drone', '--station', 'mlab-proof-drone', '--output', path], { encoding: 'utf8' })
    assert.notEqual(result.status, 0)
    assert.match(result.stderr, /duplicate station/i)
    await assert.rejects(access(path))
  } finally { await rm(root, { recursive: true, force: true }) }
})

import { requiredMixLayerStates } from '../scripts/music-performance/web-workloads.mjs'

test('concurrent workload requires each named layer to be playing, including the station', () => {
  const noise = { title: 'White noise', state: 'playing' }
  const station = { title: 'Little Bells', state: 'failed' }
  const expected = ['Little Bells', 'White noise']
  assert.deepEqual(requiredMixLayerStates([noise, station], expected), ['failed', 'playing'])
  assert.deepEqual(requiredMixLayerStates([noise], expected), [null, 'playing'])
  assert.deepEqual(requiredMixLayerStates([noise, { ...station, state: 'playing' }], expected), ['playing', 'playing'])
})

import { checkedPcmDestination, verifyPcmSource, validatePcmPayload } from '../scripts/music-performance/provenance.mjs'

test('raw recorder accepts only the measured top-level page and its authorized PCM probe', () => {
  const origin = 'http://127.0.0.1:3014'
  const frame = { url: () => `${origin}/music` }
  const page = { mainFrame: () => frame }
  assert.equal(verifyPcmSource({ page, frame }, page, origin), true)
  assert.equal(verifyPcmSource({ page, frame: { url: () => `${origin}/music` } }, page, origin), false)
  frame.url = () => 'https://example.com/'
  assert.equal(verifyPcmSource({ page, frame }, page, origin), false)
  const bytes = Buffer.alloc(16, 7)
  const payload = { contextId: 0, fileFrameOffset: 0, frames: 2, pcm: bytes.toString('base64'), token: 'fixture-probe' }
  assert.deepEqual(validatePcmPayload(payload, 'fixture-probe'), bytes)
  assert.throws(() => validatePcmPayload({ ...payload, token: 'other' }, 'fixture-probe'), /probe/i)
  assert.throws(() => validatePcmPayload({ ...payload, contextId: '../outside' }, 'fixture-probe'), /frame|context/i)
  assert.throws(() => validatePcmPayload({ ...payload, frames: -1 }, 'fixture-probe'), /frame/i)
  assert.throws(() => validatePcmPayload({ ...payload, pcm: 'AAAA' }, 'fixture-probe'), /byte/i)
  const campaign = resolve(tmpdir(), 'campaign')
  assert.equal(checkedPcmDestination(campaign, 'drone-01', 3), join(campaign, 'drone-01-context-3.f32le'))
  assert.throws(() => checkedPcmDestination(campaign, 'drone-01', '../outside'), /context/i)
  assert.throws(() => checkedPcmDestination(campaign, '../outside', 3), /campaign/i)
})

import { createMeasurementDocumentGuard } from '../scripts/music-performance/provenance.mjs'

test('raw and timing evidence cannot continue after the verified document is replaced', () => {
  const guard = createMeasurementDocumentGuard()
  const before = guard.navigationCount
  assert.throws(() => guard.assert('first-document'), /verified document/i)
  guard.noteNavigation()
  guard.verify('first-document', before)
  assert.doesNotThrow(() => guard.assert('first-document'))
  assert.doesNotThrow(() => guard.assert())
  assert.throws(() => guard.assert(undefined), /verified document/i)
  assert.throws(() => guard.assert('other-document'), /verified document/i)
  guard.noteNavigation() // CDP cross-document navigation, even on the same origin.
  assert.throws(() => guard.assert('first-document'), /verified document/i)
  assert.throws(() => guard.verify('second-document', before), /verified document/i)
})
