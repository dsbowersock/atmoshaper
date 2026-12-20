import { execFile } from 'node:child_process'
import { promisify } from 'node:util'
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { createHash } from 'node:crypto'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { parseArgs } from 'node:util'
import { setTimeout as delay } from 'node:timers/promises'
import { chromium } from 'playwright'
import { stationInventory } from './catalog.mjs'
import { OFFLINE_MEDIA_DB } from '../../lib/offline-media.js'
import { startEmulatorPcm } from './native-pcm.mjs'


/** Require the caller to select an online emulator explicitly. Its AVD and
 * fixture ownership are checked independently before any modifying command. */
export function selectSyntheticEmulator(devices, serial) {
  if (!/^emulator-\d+$/.test(serial)) throw new Error('An explicit emulator serial is required.')
  if (!devices.split(/\r?\n/).some(line => line.split(/\s+/)[0] === serial && line.split(/\s+/)[1] === 'device')) {
    throw new Error('The selected emulator is not online.')
  }
  return serial
}

/** The SDK registration carries a per-process token. Bind it to the same
 * fixture identity verified by ADB before connecting to the PCM endpoint. */
export function selectEmulatorRegistration(contents, { avd, serial, port }) {
  const registration = Object.fromEntries(contents.trim().split(/\r?\n/).map(line => {
    const separator = line.indexOf('=')
    return [line.slice(0, separator), line.slice(separator + 1)]
  }))
  if (registration['avd.name'] !== avd || `emulator-${registration['port.serial']}` !== serial ||
      Number(registration['grpc.port']) !== port || !registration['grpc.token']) {
    throw new Error('Authenticated gRPC registration does not match the guarded emulator')
  }
  return registration['grpc.token']
}

const exec = promisify(execFile)
const root = fileURLToPath(new URL('../../', import.meta.url))
const pkg = 'com.atmoshaper.app.development'
const entry = `${pkg}/com.atmoshaper.app.HomeActivity`
const audioService = `${pkg}/com.atmoshaper.app.NativeAudioService`
const playerUrl = 'https://appassets.androidplatform.net/assets/core/native-audio-player.html'
const downloadUrl = 'https://appassets.androidplatform.net/assets/core/native-audio-downloads.html'
const fixtureMarker = '/data/local/tmp/atmoshaper-music-performance-fixture'
const hierarchyFile = '/data/local/tmp/atmoshaper-music-performance-ui.xml'
const hash = bytes => createHash('sha256').update(bytes).digest('hex')
const now = () => performance.timeOrigin + performance.now()
const conditions = new Set(['fresh-cold', 'cached-media', 'warm-replay', 'downloaded-cold', 'downloaded-warm'])

async function command(file, args, timeout = 30_000) {
  const { stdout } = await exec(file, args, { maxBuffer: 16 * 1024 * 1024, timeout, windowsHide: true })
  return stdout.trim()
}

async function waitFor(label, fn, timeout = 60_000, interval = 150) {
  const deadline = performance.now() + timeout
  let lastError
  while (performance.now() < deadline) {
    try {
      const result = await fn()
      if (result) return result
    } catch (error) { lastError = error }
    await delay(interval)
  }
  throw new Error(`Timed out waiting for ${label}`, { cause: lastError })
}

function xmlNodes(xml) {
  return [...xml.matchAll(/<node\b[^>]+>/g)].map(match => Object.fromEntries(
    [...match[0].matchAll(/([\w-]+)="([^"<>]*)"/g)].map(attribute => [attribute[1], attribute[2]])
  ))
}

/** Android Compose exposes localized labels through UiAutomator. Resolve the
 * input point before the timed tap and retain host dispatch uncertainty. */
function inputPoint(node) {
  const bounds = node?.bounds?.match(/^\[(\d+),(\d+)\]\[(\d+),(\d+)\]$/)?.slice(1).map(Number)
  if (!bounds) return null
  const [left, top, right, bottom] = bounds
  return [String((left + right) >> 1), String((top + bottom) >> 1)]
}

function makeAdb(adbPath, serial) {
  const local = (...args) => command(adbPath, ['-H', '127.0.0.1', '-P', '5037', ...args])
  const run = (...args) => local('-s', serial, ...args)
  const shell = (...args) => run('shell', ...args)
  async function hierarchy() {
    await shell('uiautomator', 'dump', hierarchyFile)
    return xmlNodes(await shell('cat', hierarchyFile))
  }
  async function point(value, attribute = 'text', className) {
    const escaped = value.replaceAll('&', '&amp;').replaceAll('"', '&quot;').replaceAll('<', '&lt;').replaceAll('>', '&gt;')
    return waitFor(value, async () => inputPoint((await hierarchy()).find(node => node[attribute] === escaped &&
      (!className || node.class === className) && node.enabled !== 'false')), 18_000)
  }
  const tap = async (...search) => shell('input', 'tap', ...await point(...search))
  const visible = (label, timeout = 90_000) => waitFor(label, async () => (await hierarchy()).some(node => node.text === label), timeout)
  return { local, run, shell, hierarchy, point, tap, visible }
}

/** Verify a prepared disposable emulator and the exact installed APK before
 * clearing test data, changing network conditions or driving native UI. */
async function verifyFixture(adb, options) {
  selectSyntheticEmulator(await adb.local('devices'), options.serial)
  if ((await adb.run('emu', 'avd', 'name')).split(/\r?\n/)[0] !== options.avd) throw new Error('AVD name mismatch')
  if (await adb.shell('cat', fixtureMarker) !== 'disposable music performance fixture') throw new Error('Missing dedicated fixture ownership marker')
  const proof = JSON.parse(await readFile(options.proof, 'utf8'))
  const sha256 = hash(await readFile(options.apk))
  if (!proof.assembled || !proof.lintPassed || sha256 !== proof.sha256) throw new Error('APK build proof mismatch')
  const paths = (await adb.shell('pm', 'path', pkg)).split(/\r?\n/)
  if (paths.length !== 1 || !/^package:\/data\/app\/[A-Za-z0-9_./~+=-]+\/base\.apk$/.test(paths[0])) {
    throw new Error('Expected the ordinary installed debug preview, without APK splits')
  }
  const installed = (await adb.shell('sha256sum', paths[0].slice('package:'.length))).split(/\s+/)[0]
  if (installed !== sha256) throw new Error('Installed APK does not match the verified build artifact')
  return { sha256, proofCheckedAt: proof.checkedAt, apkSourceRevisionReported: options['apk-source-revision'] ?? null,
    appVersion: (await adb.shell('dumpsys', 'package', pkg)).match(/versionName=([^\s]+)/)?.[1] ?? null }
}

async function connectivity(adb) {
  const setting = key => adb.shell('settings', 'get', 'global', key)
  return { airplane: await setting('airplane_mode_on'), wifi: await setting('wifi_on'), mobileData: await setting('mobile_data') }
}
async function setConnectivity(adb, state) {
  await adb.shell('cmd', 'connectivity', 'airplane-mode', state.airplane === '1' ? 'enable' : 'disable')
  await adb.shell('svc', 'wifi', state.wifi === '1' ? 'enable' : 'disable')
  await adb.shell('svc', 'data', state.mobileData === '1' ? 'enable' : 'disable')
}
async function home(adb) {
  await adb.shell('input', 'keyevent', 'KEYCODE_WAKEUP')
  await adb.shell('wm', 'dismiss-keyguard')
  await adb.shell('am', 'start', '-W', '-n', entry)
  await adb.tap('Music')
}
async function chooseStation(adb, station) {
  await adb.tap('Search stations')
  await adb.tap('native_station_query', 'resource-id')
  // Only the curated catalog's display titles are sent to the Android shell.
  // Shell quoting protects title punctuation and Android input uses %s for spaces.
  const title = station.title.replaceAll(' ', '%s').replaceAll("'", "'\\''")
  await adb.shell('input', 'text', `'${title}'`)
  await adb.tap(station.title, 'text', 'android.widget.TextView')
}
async function chooseDownload(adb, station) {
  await adb.tap('Downloads')
  await adb.tap('native_download_query', 'resource-id')
  const title = station.title.replaceAll(' ', '%s').replaceAll("'", "'\\''")
  await adb.shell('input', 'text', `'${title}'`)
  await adb.tap(`native_download_${station.id}`, 'resource-id')
}
async function openSelection(adb, station, downloaded) {
  await home(adb)
  if (downloaded) {
    await chooseDownload(adb, station)
    await adb.visible('Ready offline')
  } else await chooseStation(adb, station)
}

async function playerPage(adb, session, url = playerUrl) {
  const pid = await waitFor('app PID', async () => /^\d+$/.test(await adb.shell('pidof', pkg)) && await adb.shell('pidof', pkg), 30_000)
  const socket = `webview_devtools_remote_${pid}`
  await waitFor('debug player WebView socket', async () => (await adb.shell('cat', '/proc/net/unix')).includes(`@${socket}`), 30_000)
  session.port = await adb.run('forward', 'tcp:0', `localabstract:${socket}`)
  if (!/^\d+$/.test(session.port)) throw new Error('Invalid ADB forwarding port')
  session.browser = await chromium.connectOverCDP(`http://127.0.0.1:${session.port}`, { timeout: 20_000, noDefaults: true })
  const page = await waitFor('service-owned player document', () => session.browser.contexts().flatMap(context => context.pages()).find(candidate => candidate.url() === url), 30_000)
  return { page, pid }
}
/** The Ready offline UI performs integrity verification. Read only the selected
 * pack's public byte count and revision from its existing download document. */
async function savedPackMetadata(adb, stationId) {
  const session = {}
  try {
    const { page } = await playerPage(adb, session, downloadUrl)
    return await page.evaluate(({ dbName, id }) => new Promise((resolve, reject) => {
      const request = indexedDB.open(dbName)
      request.onupgradeneeded = () => request.transaction.abort()
      request.onerror = () => reject(request.error)
      request.onsuccess = () => {
        const db = request.result
        const transaction = db.transaction('metadata', 'readonly')
        const read = transaction.objectStore('metadata').get(id)
        read.onsuccess = () => resolve(read.result ? { bytes: read.result.bytes, revision: read.result.revision } : null)
        read.onerror = () => reject(read.error)
        transaction.oncomplete = () => db.close()
        transaction.onabort = () => { db.close(); reject(transaction.error) }
      }
    }), { dbName: OFFLINE_MEDIA_DB, id: stationId })
  } finally { await disconnect(adb, session) }
}
async function disconnect(adb, session) {
  await session.browser?.close().catch(() => undefined)
  if (session.port && /^\d+$/.test(session.port)) await adb.run('forward', '--remove', `tcp:${session.port}`)
}
async function snapshotResources(adb, pid, observedAt) {
  const [memory, cpu, audio, service] = await Promise.all([
    adb.shell('dumpsys', 'meminfo', pkg), adb.shell('dumpsys', 'cpuinfo'), adb.shell('dumpsys', 'audio'),
    adb.shell('dumpsys', 'activity', 'services', audioService),
  ])
  const actor = new RegExp(`(?:pid:|/)${pid}\\b`)
  return { observedAt, memory: memory.split(/\r?\n/).filter(line => /TOTAL|Graphics|Native Heap|Dalvik Heap|Private Other/i.test(line)),
    cpu: cpu.split(/\r?\n/).filter(line => line.includes(pkg) || /TOTAL/.test(line)),
    foregroundAudioService: service.includes('isForeground=true'), audioPlayers: audio.split(/\r?\n/).filter(line => actor.test(line)), androidPlayerStarted: audio.split(/\r?\n/).some(line => actor.test(line) && /state:started/i.test(line)) }
}
async function measure(adb, station, options, name, { duration, downloaded, priming = false } = {}) {
  const session = {}
  const report = { stationId: station.id, condition: options.condition, priming,
    entryPoint: downloaded ? 'Home > Music > Downloads > Play saved audio' : 'Home > Music > Search stations > Play',
    durationRequestedSeconds: duration, sourceFormat: 'Opus', signal: null, probes: [], resources: [], limitations: [], disposition: 'open' }
  let capture, page, pid, failure
  try {
    const point = await adb.point(downloaded ? 'Play saved audio' : 'Play')
    if (options['grpc-port']) capture = startEmulatorPcm({ port: options['grpc-port'], file: path.join(options.output, `${name}.wav`), threshold: options.threshold, authToken: options.grpcAuthToken })
    else report.limitations.push('No emulator PCM feed configured; sparse waveform probe cannot certify continuous output or exact first sound.')
    report.input = { dispatchedEpochMs: now() }
    await adb.shell('input', 'tap', ...point)
    report.input.returnedEpochMs = now()
    ;({ page, pid } = await playerPage(adb, session))
        const deadline = performance.now() + 90_000
    let playbackStartedAt, nextProbe = 0, nextResources = 0
    while (performance.now() < (playbackStartedAt ? playbackStartedAt + duration * 1000 : deadline)) {
      const probe = await page.evaluate(() => ({ ...window.atmoNativeAudio?.outputProbe(), documentStart: performance.timeOrigin }))
      const observedAt = now()
      if (probe.stationId === station.id) {
        report.readiness ??= { observedEpochMs: observedAt, upperBoundMillis: observedAt - report.input.dispatchedEpochMs,
          documentStart: probe.documentStart }
        if (probe.peak >= options.threshold) {
          report.firstProbeSignal ??= { observedEpochMs: observedAt, upperBoundMillis: observedAt - report.input.dispatchedEpochMs, peak: probe.peak }
          playbackStartedAt ??= performance.now()
        }
        if (capture?.state.firstSignal && !report.pcmSignalObservedEpochMs) {
          report.pcmSignalObservedEpochMs = observedAt
          // The physical emulator output can lag the Web Audio probe. Extend the
          // run from the later evidence so duration covers rendered playback.
          playbackStartedAt = performance.now()
        }
      }
      if (performance.now() >= nextProbe) {
        report.probes.push({ observedAt, ...probe })
        nextProbe = performance.now() + 1000
      }
      if (performance.now() >= nextResources) {
        report.resources.push(await snapshotResources(adb, pid, now()))
        nextResources = performance.now() + 15_000
      }
      await delay(100)
    }
    if (!report.readiness || !report.firstProbeSignal) throw new Error('Player did not report ready and non-silent output')
    report.resources.push(await snapshotResources(adb, pid, now()))
    if (!report.resources.some(resource => resource.androidPlayerStarted && resource.foregroundAudioService)) throw new Error('Android did not report a started player for the app')
    report.network = await page.evaluate(() => performance.getEntriesByType('resource').flatMap(entry => {
      const url = new URL(entry.name)
      if (url.origin !== 'https://media.atmoshaper.com') return []
      return [{ path: url.pathname, duration: entry.duration, transferSize: entry.transferSize, encodedBodySize: entry.encodedBodySize }]
    }))
    report.limitations.push('Service WebView attaches after Play; resource timings may omit early requests and Java-intercepted transfer sizes can be zero. Decode, render, local read and transferred-byte counters are unavailable at this seam.')
    report.playbackSecondsObserved = (performance.now() - playbackStartedAt) / 1000
    report.observationCompleted = true
  } catch (error) {
    failure = String(error?.message ?? error)
  } finally {
    if (capture) {
      report.signal = capture.stop()
      report.signal.file = `${name}.wav`
      if (report.signal.firstSignal && report.input) {
        const packet = report.signal.firstSignal
        const packetMillis = packet.packetTimestampMicros / 1000
        const uncertainty = packet.packetDurationMicros / 1000
        // The SDK timestamps whole packets; don't assume the timestamp is the first sample.
        report.firstOutputSignal = { earliestMillis: packetMillis - uncertainty - report.input.returnedEpochMs,
          latestMillis: packetMillis + uncertainty - report.input.dispatchedEpochMs,
          contaminatedBeforePlay: packetMillis + uncertainty < report.input.dispatchedEpochMs }
        report.signalSecondsAfterFirstOutput = (report.signal.frames - packet.frame) / report.signal.sampleRate
      }
      report.signalCaptureCompleted = Boolean(!report.signal.error && report.firstOutputSignal &&
        !report.firstOutputSignal.contaminatedBeforePlay && report.signalSecondsAfterFirstOutput >= duration)
      if (!report.signalCaptureCompleted) report.limitations.push('Emulator PCM stream did not provide complete evidence.')
    }
    try {
      await adb.tap('Stop')
      await adb.visible(downloaded ? 'Play saved audio' : 'Ready to play')
    } catch (error) {
      report.limitations.push(`UI Stop failed: ${error.message}`)
      await adb.shell('am', 'force-stop', pkg)
    }
    await disconnect(adb, session)
    report.failure = failure ?? null
    report.observationCompleted ??= false
    await writeFile(path.join(options.output, `${name}.json`), JSON.stringify(report, null, 2), { flag: 'wx' })
  }
  return report
}

/** The synthetic fixture owns every app-data/network mutation. The runner
 * never installs an APK or selects a physical ADB target. */
async function run(options) {
  if (!options.serial || !options.avd || !options.station || !options.output || !options.profile || !conditions.has(options.condition)) {
    throw new Error('Provide --serial, --avd, --station, --output, --profile and a supported --condition')
  }
  if (!Number.isFinite(options.duration) || options.duration <= 0 || options.duration > 5400 ||
      !Number.isInteger(options.attempts) || options.attempts < 1 || options.attempts > 100 ||
      !Number.isFinite(options.threshold) || options.threshold <= 0 || options.threshold > 1 ||
      (options['grpc-port'] !== undefined && (!Number.isInteger(options['grpc-port']) || options['grpc-port'] < 1024 || options['grpc-port'] > 65535))) {
    throw new Error('Invalid measurement duration, attempts, signal threshold or gRPC port')
  }
  if (options['bandwidth-mbps'] !== undefined && (![1, 5, 25].includes(options['bandwidth-mbps']) || !Number.isFinite(options['latency-ms']) || options['latency-ms'] < 0)) {
    throw new Error('Network shaping requires 1, 5 or 25 Mbps and a non-negative latency in milliseconds')
  }
  const station = stationInventory().find(item => item.id === options.station && item.nativeAndroid)
  if (!station) throw new Error('Station is not playable in the installed native catalog')
  const adb = makeAdb(options.adb, options.serial)
  const build = await verifyFixture(adb, options)
  if (options['grpc-port']) {
    if (!options['grpc-registration']) throw new Error('Audio capture requires --grpc-registration for the authenticated synthetic emulator endpoint')
    options.grpcAuthToken = selectEmulatorRegistration(await readFile(options['grpc-registration'], 'utf8'),
      { avd: options.avd, serial: options.serial, port: options['grpc-port'] })
  }
  await mkdir(options.output, { recursive: false })
  const sourceRevision = await command('git', ['-C', root, 'rev-parse', 'HEAD'])
  const device = { avd: options.avd, model: await adb.shell('getprop', 'ro.product.model'), sdk: await adb.shell('getprop', 'ro.build.version.sdk'),
    android: await adb.shell('getprop', 'ro.build.version.release'), webview: (await adb.shell('dumpsys', 'webviewupdate')).split(/\r?\n/).find(line => /Current WebView package/i.test(line))?.trim() ?? null }
  const initial = await connectivity(adb)
  if (Object.values(initial).some(value => value !== '0' && value !== '1')) throw new Error('Cannot determine synthetic Android connectivity settings for restoration')
  const downloaded = options.condition.startsWith('downloaded-')
  const warm = options.condition.endsWith('warm') || options.condition === 'warm-replay'
  const summary = { sourceRevision, build, device, profile: options.profile, station, condition: options.condition,
    initialConnectivity: initial, runConnectivity: null, attempts: [], limitations: [], disposition: 'open' }
  try {
    if (options.condition === 'cached-media') {
      summary.limitations.push('Native intercepted media responses use Cache-Control: no-store. A retained media-cache condition is unavailable in this runtime.')
      return summary
    }
    await adb.shell('am', 'force-stop', pkg)
    if (downloaded) {
      await setConnectivity(adb, { airplane: '0', wifi: '1', mobileData: '0' })
      await home(adb)
      await chooseDownload(adb, station)
      const downloadState = await waitFor('verified or missing pack', async () => (await adb.hierarchy()).find(node =>
        ['Ready offline', 'Not downloaded', 'Saved download is damaged. Download it again to repair it.'].includes(node.text))?.text, 90_000)
      if (downloadState !== 'Ready offline') {
        if (downloadState !== 'Not downloaded' || !options['download-if-missing']) throw new Error(`Station pack is ${downloadState}`)
        await adb.tap('Download')
      }
      await adb.visible('Ready offline', 600_000)
      summary.verifiedPack = await savedPackMetadata(adb, station.id)
      if (!summary.verifiedPack?.bytes) throw new Error('Verified station pack metadata unavailable')
      await adb.shell('am', 'force-stop', pkg)
      await setConnectivity(adb, { airplane: '1', wifi: '0', mobileData: '0' })
    } else {
      await setConnectivity(adb, { airplane: '0', wifi: '1', mobileData: '0' })
      if (options['bandwidth-mbps']) {
        const kbps = options['bandwidth-mbps'] * 1000
        await adb.run('emu', 'network', 'speed', `${kbps}:${kbps}`)
        await adb.run('emu', 'network', 'delay', `${options['latency-ms']}:${options['latency-ms']}`)
      } else summary.limitations.push('No emulator network shaping selected. This is an uncontrolled engineering profile.')
      summary.networkEmulatorStatus = await adb.run('emu', 'network', 'status')
    }
    summary.runConnectivity = await connectivity(adb)
    if (downloaded && (summary.runConnectivity.airplane !== '1' || summary.runConnectivity.wifi !== '0')) throw new Error('Airplane mode and disabled Wi-Fi did not take effect')
    for (let index = 0; index < options.attempts; index += 1) {
      if (options.condition === 'fresh-cold') {
        await adb.shell('am', 'force-stop', pkg)
        if (await adb.shell('pm', 'clear', pkg) !== 'Success') throw new Error('Unable to clear the disposable fixture data')
      } else await adb.shell('am', 'force-stop', pkg)
      await openSelection(adb, station, downloaded)
      let prime
      if (warm) {
        prime = await measure(adb, station, options, `attempt-${index + 1}-prime`, { duration: 1, downloaded, priming: true })
        if (!prime.observationCompleted) throw new Error(`Warm replay priming failed: ${prime.failure}`)
      }
      const recording = await measure(adb, station, options, `attempt-${index + 1}`, { duration: options.duration, downloaded })
      summary.attempts.push({ file: `attempt-${index + 1}.json`, observed: recording.observationCompleted,
        pcmComplete: recording.signalCaptureCompleted ?? false, failure: recording.failure,
        serviceSessionReused: warm ? Boolean(recording.readiness && prime?.readiness && recording.readiness.documentStart === prime.readiness.documentStart) : null })
    }
    if (warm && summary.attempts.some(attempt => !attempt.serviceSessionReused)) summary.limitations.push('Stop recreated the service WebView for one or more warm replays; those attempts do not establish same-audio-context cache reuse.')
  } catch (error) {
    summary.failure = error.message
  } finally {
    await adb.shell('am', 'force-stop', pkg).catch(error => { summary.cleanupError = error.message })
    if (options.condition !== 'cached-media') await setConnectivity(adb, initial).catch(error => { summary.cleanupError = error.message })
    if (!downloaded && options['bandwidth-mbps']) {
      await adb.run('emu', 'network', 'speed', 'full').catch(error => { summary.cleanupError = error.message })
      await adb.run('emu', 'network', 'delay', 'none').catch(error => { summary.cleanupError = error.message })
    }
    await writeFile(path.join(options.output, 'run.json'), JSON.stringify(summary, null, 2), { flag: 'wx' })
  }
  return summary
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const { values } = parseArgs({ options: {
    adb: { type: 'string', default: path.join(process.env.ANDROID_HOME ?? '', 'platform-tools', 'adb') },
    serial: { type: 'string' }, avd: { type: 'string' }, station: { type: 'string' }, condition: { type: 'string' },
    profile: { type: 'string' }, output: { type: 'string' }, duration: { type: 'string', default: '30' }, attempts: { type: 'string', default: '1' },
    threshold: { type: 'string', default: '0.0001' }, 'grpc-port': { type: 'string' }, 'bandwidth-mbps': { type: 'string' }, 'latency-ms': { type: 'string' }, 'grpc-registration': { type: 'string' }, 'apk-source-revision': { type: 'string' },
    apk: { type: 'string', default: path.join(root, 'output/android/AtmoShaper-preview.apk') },
    proof: { type: 'string', default: path.join(root, 'output/android/build-proof.json') }, 'download-if-missing': { type: 'boolean' },
  } })
  for (const setting of ['duration', 'attempts', 'threshold', 'grpc-port', 'bandwidth-mbps', 'latency-ms']) {
    if (values[setting] !== undefined) values[setting] = Number(values[setting])
  }
  try {
    const receipt = await run(values)
    console.log(JSON.stringify({ receipt: path.join(values.output, 'run.json'), attempts: receipt.attempts, limitations: receipt.limitations, failure: receipt.failure }))
    if (receipt.failure || receipt.cleanupError || receipt.attempts.some(item => !item.observed || (values['grpc-port'] && !item.pcmComplete)) || !receipt.attempts.length) process.exitCode = 1
  } catch (error) {
    console.error(error.message)
    process.exitCode = 1
  }
}
