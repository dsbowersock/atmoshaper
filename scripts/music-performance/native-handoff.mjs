import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { readFile, writeFile } from 'node:fs/promises'
import path from 'node:path'
import { parseArgs } from 'node:util'
import { setTimeout as delay } from 'node:timers/promises'
import { stationInventory } from './catalog.mjs'
import { mediaUrl } from '../../lib/offline-media.js'
import { makeRunDirectory } from './provenance.mjs'
import { startEmulatorPcm } from './native-pcm.mjs'
import {
  chooseDownload, chooseStation, connectivity, disconnect, home, makeAdb, playerPage, savedMusicStopLabel, savedPackMetadata,
  selectEmulatorRegistration, setConnectivity, snapshotResources, startSilentServiceLayer,
  verifyFixture, verifySilentServiceLayer, waitFor,
} from './native.mjs'

const pkg = 'com.atmoshaper.app.development'
const entry = `${pkg}/com.atmoshaper.app.HomeActivity`
const now = () => performance.timeOrigin + performance.now()
const { values: options } = parseArgs({ options: {
  adb: { type: 'string' }, serial: { type: 'string' }, avd: { type: 'string' }, apk: { type: 'string' },
  proof: { type: 'string' }, 'apk-source-revision': { type: 'string' }, 'grpc-registration': { type: 'string' },
  'grpc-port': { type: 'string' }, output: { type: 'string' }, phase: { type: 'string' }, condition: { type: 'string' },
  'first-station': { type: 'string', default: 'generative-fm-aisatsana' },
  'held-station': { type: 'string', default: 'generative-fm-little-bells' },
  'latest-station': { type: 'string', default: 'observable-streams-probe' },
} })
if (!['baseline', 'candidate'].includes(options.phase) || !['connected', 'saved'].includes(options.condition) ||
    !options.output || !options.adb || !options.apk || !options.proof || !options['grpc-registration']) throw Error('Missing guarded native handoff options')
const port = Number(options['grpc-port'])
assert.ok(Number.isInteger(port) && port >= 1024 && port <= 65535)
const [first, held, latest] = ['first-station', 'held-station', 'latest-station'].map(key => {
  const station = stationInventory().find(item => item.nativeAndroid && item.id === options[key])
  if (!station) throw Error(`Unknown native station ${options[key]}`)
  return station
})
assert.equal(new Set([first.id, held.id, latest.id]).size, 3)
const adb = makeAdb(options.adb, options.serial)
const build = await verifyFixture(adb, options)
assert.ok(build.apkSourceRevisionProven, 'Require a clean source-bound APK')
const authToken = selectEmulatorRegistration(await readFile(options['grpc-registration'], 'utf8'), {
  avd: options.avd, serial: options.serial, port,
})
const initial = await connectivity(adb)
assert.ok(Object.values(initial).every(value => value === '0' || value === '1'))
await makeRunDirectory(options.output)
const report = {
  runnerSourceRevision: execFileSync('git', ['rev-parse', 'HEAD'], { encoding: 'utf8' }).trim(),
  build, phase: options.phase, condition: options.condition, stations: [first.id, held.id, latest.id],
  initialConnectivity: initial, events: [], probes: [], resources: [], failures: [],
  fixture: { serial: options.serial, avd: options.avd, sdk: await adb.shell('getprop', 'ro.build.version.sdk') },
}
let capture, page, probeTask, stopped = false
const session = {}
const check = (condition, label) => {
  if (!condition) report.failures.push(label)
}
const mark = (phase, data = {}) => {
  report.events.push({ phase, observedEpochMs: now(), capturedFramesAtHostObservation: capture?.state.frames ?? null, ...data })
}
async function tap(label) {
  const point = await adb.point(label)
  mark(`input:${label}`)
  await adb.shell('input', 'tap', ...point)
  mark(`returned:${label}`)
}
async function startCapture() {
  capture = startEmulatorPcm({ port, file: path.join(options.output, 'journey.wav'), threshold: 0.0001, authToken })
}
async function attach() {
  ;({ page } = await playerPage(adb, session))
  probeTask = (async () => {
    while (!stopped) {
      try {
        const data = await page.evaluate(() => ({
          ...window.atmoNativeAudio.outputProbe(), documentStart: performance.timeOrigin,
          preparation: window.atmoNativeAudio.preparationProbe?.(),
        }))
        report.probes.push({ observedEpochMs: now(), ...data })
      } catch (error) {
        report.probeError = error.message
        break
      }
      await delay(250)
    }
  })()
}
const lastProbe = () => report.probes.at(-1)
async function observeStation(station, phase) {
  const probe = await waitFor(phase, () => {
    const reading = lastProbe()
    const source = reading?.stationOutputs?.find(item => item.id === station.id)
    const signal = options.phase === 'candidate' ? source?.scheduled && source.peak > 0.00001 : reading?.peak > 0.00001
    return reading?.state === 'running' && reading.stationId === station.id && signal && reading
  }, 65_000, 200)
  mark(phase, { probe, isolatedSourceProbe: options.phase === 'candidate' })
  if (options.phase === 'candidate') {
    const sole = await waitFor('other station graphs retired', () => {
      const reading = lastProbe()
      return reading?.stationOutputs?.length === 1 && reading.stationOutputs[0].id === station.id && reading
    }, 10_000)
    mark(`${phase}: sole scheduled source`, { probe: sole })
  }
  report.resources.push(await snapshotResources(adb, phase))
}
async function holdIncumbent(station, phase, seconds = 3) {
  const before = report.probes.length
  await delay(seconds * 1000)
  const probes = report.probes.slice(before)
  const identities = [...new Set(probes.map(probe => probe.stationId))]
  const observedSignal = probes.some(probe => options.phase === 'candidate'
    ? probe.stationOutputs?.some(source => source.id === station.id && source.scheduled && source.peak > 0.00001)
    : probe.peak > 0.00001)
  mark(phase, { probeCount: probes.length, identities, observedSignal, isolatedSourceProbe: options.phase === 'candidate' })
  if (options.phase === 'candidate') {
    check(probes.length >= 2 && identities.length === 1 && identities[0] === station.id, `${phase}: incumbent identity not established`)
    check(observedSignal, `${phase}: no non-silent waveform observed`)
  }
}
/** Intercept only the selected station's public metadata reads in this debug
 * WebView. A held request follows the real AbortSignal, then may be released
 * to the ordinary native network path or rejected as a synthetic failure. */
async function gateStation(station) {
  const urls = [...Object.values(station.sampleIndexes), ...Object.values(station.downloadManifests)]
    .filter(value => typeof value === 'string').map(mediaUrl)
  await page.evaluate(urls => {
    if (!window.handoffGate) {
      const original = window.fetch.bind(window)
      const gate = { urls: [], seen: 0, pending: new Set() }
      window.handoffGate = gate
      window.fetch = (input, init) => {
        const url = new URL(typeof input === 'string' ? input : input instanceof URL ? input.href : input.url)
        url.searchParams.delete('atmoStationRequest')
        if (!gate.urls.includes(url.href)) return original(input, init)
        const signal = init?.signal ?? input?.signal
        gate.seen++
        return new Promise((resolve, reject) => {
          const cleanup = () => {
            gate.pending.delete(release)
            signal?.removeEventListener('abort', abort)
          }
          const release = fail => {
            cleanup()
            if (fail) reject(new TypeError('Synthetic handoff network failure'))
            else original(input, init).then(resolve, reject)
          }
          const abort = () => { cleanup(); reject(signal.reason) }
          if (signal?.aborted) { abort(); return }
          gate.pending.add(release)
          signal?.addEventListener('abort', abort, { once: true })
        })
      }
    }
    window.handoffGate.urls = urls
    window.handoffGate.seen = 0
  }, urls)
}
async function observedGate() {
  const count = await waitFor('held metadata request', () => page.evaluate(() => window.handoffGate?.seen || 0), 20_000)
  mark('metadata held', { count })
}
async function releaseGate(fail = false) {
  const outcome = await page.evaluate(fail => {
    const gate = window.handoffGate
    if (!gate) return null
    const count = gate.pending.size
    gate.urls = []
    for (const release of [...gate.pending]) release(fail)
    return { pendingReleased: count, seen: gate.seen }
  }, fail)
  mark(fail ? 'metadata rejected' : 'metadata released', outcome)
}
async function selectAndPlay(station) {
  await chooseStation(adb, station)
  await tap('Play')
}
async function recover(station) {
  if (lastProbe()?.stationId === station.id) return
  await selectAndPlay(station)
  await observeStation(station, 'restarted incumbent')
}
async function connected() {
  await setConnectivity(adb, { airplane: '0', wifi: '1', mobileData: '0' })
  // The generated layer keeps the exact service document available after Stop,
  // while three consecutive zero waveform probes exclude mixer contamination.
  await home(adb)
  try {
    await startSilentServiceLayer(adb)
    report.silentMixer = await verifySilentServiceLayer(adb)
  } catch (error) {
    // The original slider drag can finish just above zero. Preserve that
    // fixture attempt, then tap the exposed slider's exact minimum and admit
    // the journey only after the same three zero-waveform probes.
    report.mixerSetupRetry = { firstFailure: error.message }
    const bounds = await waitFor('visible white noise volume slider', async () =>
      (await adb.hierarchy()).find(node => node['content-desc'] === 'White noise volume')?.bounds, 15_000)
    const [, x1, y1, , y2] = bounds.match(/^\[(\d+),(\d+)\]\[(\d+),(\d+)\]$/) ?? []
    if (!x1) throw Error('White noise slider bounds unavailable for exact-minimum retry')
    await adb.shell('input', 'tap', String(Number(x1) + 2), String((Number(y1) + Number(y2)) >> 1))
    await delay(500)
    report.silentMixer = await verifySilentServiceLayer(adb)
    await adb.tap('Atmosphere sounds and noise')
  }
  await startCapture()
  await attach()
  await selectAndPlay(first)
  await observeStation(first, 'incumbent playing')

  await gateStation(held)
  await selectAndPlay(held)
  await observedGate()
  await holdIncumbent(first, 'candidate held before failure')
  await releaseGate(true)
  if (options.phase === 'candidate') {
    await adb.visible(`Could not prepare ${held.title}.`, 30_000)
    await holdIncumbent(first, 'candidate failed with incumbent retained')
    // Retry must exercise the same selection, then be independently cancelable.
    await gateStation(held)
    await tap('Retry')
    await observedGate()
    await holdIncumbent(first, 'retry held')
    await tap('Cancel preparation')
    await releaseGate()
    await holdIncumbent(first, 'retry canceled')

    // Resolve the cancel control before releasing the real metadata fetch.
    // This leaves a bounded window for actual Java interception to open.
    await gateStation(held)
    await selectAndPlay(held)
    await observedGate()
    const cancelPoint = await adb.point('Cancel preparation')
    await releaseGate()
    await delay(100)
    mark('input:Cancel after releasing actual transport')
    await adb.shell('input', 'tap', ...cancelPoint)
    await holdIncumbent(first, 'actual network cancellation')
  } else {
    await delay(1500)
    mark('baseline post-failure', { probe: lastProbe() })
    await recover(first)
  }

  await gateStation(held)
  await selectAndPlay(held)
  await observedGate()
  await holdIncumbent(first, 'superseded request held')
  const beforeLatest = report.probes.length
  await selectAndPlay(latest)
  await releaseGate()
  await observeStation(latest, 'latest selection playing')
  check(!report.probes.slice(beforeLatest).some(probe => probe.stationId === held.id), 'Superseded station observed playing')
  await holdIncumbent(latest, 'latest remains playing')

  await adb.shell('input', 'keyevent', 'KEYCODE_HOME')
  await holdIncumbent(latest, 'launcher foreground')
  await adb.shell('input', 'keyevent', 'KEYCODE_SLEEP')
  let asleep = false
  try {
    await waitFor('display asleep', async () => /mWakefulness=Asleep/.test(await adb.shell('dumpsys', 'power')), 10_000)
    asleep = true
  } catch (error) { report.lockObservationError = error.message }
  mark('display lock', { asleep })
  await holdIncumbent(latest, 'display asleep')
  await adb.shell('input', 'keyevent', 'KEYCODE_WAKEUP')
  await adb.shell('wm', 'dismiss-keyguard')
  await adb.shell('am', 'start', '-W', '-n', entry)
  if (!(await adb.hierarchy()).some(node => node.text === 'Stop')) await adb.tap('Music')
  await adb.visible('Pause')
  await tap('Pause')
  await waitFor('context suspended after Pause', () => lastProbe()?.state === 'suspended', 10_000)
  mark('pause suspended')
  await tap('Play')
  await observeStation(latest, 'resumed output')

  await gateStation(held)
  await selectAndPlay(held)
  await observedGate()
  await holdIncumbent(latest, 'request held before Stop')
  await tap('Stop')
  await releaseGate()
  // Exclude the intentionally audible bounded Stop ramp from the late-start window.
  await delay(300)
  const beforeStop = report.probes.length
  await delay(3500)
  const afterStop = report.probes.slice(beforeStop)
  mark('station Stop retained silent mixer', { count: afterStop.length, identities: [...new Set(afterStop.map(probe => probe.stationId))],
    maxPeak: Math.max(0, ...afterStop.map(probe => probe.peak)) })
  check(afterStop.length >= 3 && afterStop.every(probe => probe.stationId === null && probe.peak === 0), 'Late signal or insufficient probes after Stop')

  if (options.phase === 'candidate') {
    await selectAndPlay(first)
    await observeStation(first, 'incumbent before timed fade Stop')
    await gateStation(held)
    await selectAndPlay(held)
    await observedGate()
    await page.evaluate(() => {
      const player = window.atmoNativeAudio
      const original = player.commitStation
      window.handoffCommit = null
      player.commitStation = (...args) => {
        window.handoffCommit = { monotonic: performance.now(), revision: args[1], sequential: args[2] }
        return original.apply(player, args)
      }
    })
    await releaseGate()
    const commit = await waitFor('actual native commit', () => page.evaluate(() => window.handoffCommit && {
      ...window.handoffCommit, observedMonotonic: performance.now(),
    }), 65_000, 10)
    const input = now()
    await adb.shell('input', 'keyevent', 'KEYCODE_MEDIA_STOP')
    const returned = now()
    // The guest's commit-to-observation interval and host's dispatch/return
    // interval are separate clocks. The sum is only a lower timing estimate;
    // transport latency prevents certifying an in-fade key event from it alone.
    mark('media session Stop near fade', { commit, input, returned, dispatchReturnMillis: returned - input })
    await waitFor('stopped service document', () => page.isClosed(), 15_000)
    await delay(2000)
    mark('timed Stop document closed', { documentClosed: page.isClosed() })
  }
}
async function readyPack(station, allowDownload) {
  await chooseDownload(adb, station)
  const status = await waitFor('saved pack state', async () => (await adb.hierarchy()).find(node =>
    ['Ready offline', 'Not downloaded', 'Saved download is damaged. Download it again to repair it.'].includes(node.text))?.text)
  if (status === 'Not downloaded' && allowDownload) await tap('Download')
  if (status !== 'Ready offline' && !(status === 'Not downloaded' && allowDownload)) throw Error(`${station.id} pack status: ${status}`)
  await adb.visible('Ready offline', 600_000)
  const metadata = await savedPackMetadata(adb, station.id)
  assert.ok(metadata?.bytes && metadata.revision)
  return metadata
}
async function saved() {
  await setConnectivity(adb, { airplane: '0', wifi: '1', mobileData: '0' })
  await home(adb)
  const before = {}
  for (const station of [first, latest]) {
    before[station.id] = await readyPack(station, true)
    await tap('Close')
  }
  report.packsBefore = before
  await adb.shell('am', 'force-stop', pkg)
  await setConnectivity(adb, { airplane: '1', wifi: '0', mobileData: '0' })
  report.airplaneMode = await connectivity(adb)
  assert.deepEqual(report.airplaneMode, { airplane: '1', wifi: '0', mobileData: '0' })
  await home(adb)
  assert.deepEqual(await readyPack(first, false), before[first.id])
  await startCapture()
  await tap('Play saved audio')
  await attach()
  await observeStation(first, 'downloaded incumbent playing')
  await tap('Close')
  assert.deepEqual(await readyPack(latest, false), before[latest.id])
  await tap('Play saved audio')
  await observeStation(latest, 'downloaded replacement playing')
  await holdIncumbent(latest, 'downloaded replacement retained')
  await tap(await savedMusicStopLabel(adb))
  await delay(1000)
  mark('saved station stopped', { documentClosed: page.isClosed() })
  await tap('Close')
  report.packsAfter = {}
  for (const station of [first, latest]) {
    report.packsAfter[station.id] = await readyPack(station, false)
    await tap('Close')
  }
  check(JSON.stringify(report.packsAfter) === JSON.stringify(before), 'Saved pack identity changed')
}

try {
  await adb.shell('am', 'force-stop', pkg)
  if (options.condition === 'connected') await connected()
  else await saved()
} catch (error) {
  report.failures.push(error.message)
} finally {
  stopped = true
  await probeTask
  report.signal = capture?.stop() ?? null
  await disconnect(adb, session).catch(error => { report.failures.push(error.message) })
  await adb.shell('am', 'force-stop', pkg).catch(error => { report.failures.push(error.message) })
  await adb.shell('input', 'keyevent', 'KEYCODE_WAKEUP').catch(() => undefined)
  await adb.shell('wm', 'dismiss-keyguard').catch(() => undefined)
  await setConnectivity(adb, initial).catch(error => { report.failures.push(error.message) })
  report.restoredConnectivity = await connectivity(adb).catch(() => null)
  report.packetSequenceNoReportedGap = Boolean(report.signal?.frames && !report.signal.error && !report.signal.packetGaps.length && !report.signal.incompletePacketBytes)
  await writeFile(path.join(options.output, 'journey.json'), JSON.stringify(report, null, 2), { flag: 'wx' })
}
console.log(JSON.stringify({ output: options.output, failures: report.failures, packetSequenceNoReportedGap: report.packetSequenceNoReportedGap }))
if (report.failures.length) process.exitCode = 1
