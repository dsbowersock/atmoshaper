import { execFile } from 'node:child_process'
import { promisify } from 'node:util'
import { readFile, writeFile } from 'node:fs/promises'
import { createHash } from 'node:crypto'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { parseArgs } from 'node:util'
import { setTimeout as delay } from 'node:timers/promises'
import { chromium } from 'playwright'
import { stationInventory } from './catalog.mjs'
import { OFFLINE_MEDIA_DB } from '../../lib/offline-media.js'
import { assessPcmCoverage, startEmulatorPcm } from './native-pcm.mjs'
import { summarizeStartup } from './report.mjs'
import { makeRunDirectory } from './provenance.mjs'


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

export async function waitFor(label, fn, timeout = 60_000, interval = 150) {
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

export function makeAdb(adbPath, serial) {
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

/** Saved music exposes a station-wide Stop label. Older installed
 * comparators use the historical label in the same Downloads dialog. */
export function savedMusicStopLabel(adb) {
  return waitFor('saved music Stop', async () => {
    const nodes = (await adb.hierarchy()).filter(node => node.enabled !== 'false' && node['visible-to-user'] !== 'false')
    return nodes.find(node => node.text === 'Stop music')?.text ?? nodes.find(node => node.text === 'Stop')?.text
  }, 18_000)
}

/** Bind the raw build proof to the tested APK. Older build proofs do not
 * attest a clean source revision, so the caller's claim remains separate. */
export function bindNativeBuildProof(proofBytes, sha256, reported = null) {
  const proof = JSON.parse(proofBytes)
  if (!proof.assembled || !proof.lintPassed || sha256 !== proof.sha256) throw new Error('APK build proof mismatch')
  const proven = proof.cleanSource === true && /^[a-f0-9]{40}$/.test(proof.sourceRevision) ? proof.sourceRevision : null
  if (proven && reported && proven !== reported) throw new Error('APK source revision differs from build proof')
  return { sha256, proofSha256: hash(proofBytes), proofCheckedAt: proof.checkedAt ?? null,
    apkSourceRevisionProven: proven, apkSourceRevisionReported: reported }
}

/** Verify a prepared disposable emulator and the exact installed APK before
 * clearing test data, changing network conditions or driving native UI. */
export async function verifyFixture(adb, options) {
  selectSyntheticEmulator(await adb.local('devices'), options.serial)
  if ((await adb.run('emu', 'avd', 'name')).split(/\r?\n/)[0] !== options.avd) throw new Error('AVD name mismatch')
  if (await adb.shell('cat', fixtureMarker) !== 'disposable music performance fixture') throw new Error('Missing dedicated fixture ownership marker')
  const sha256 = hash(await readFile(options.apk))
  const binding = bindNativeBuildProof(await readFile(options.proof), sha256, options['apk-source-revision'])
  const paths = (await adb.shell('pm', 'path', pkg)).split(/\r?\n/)
  if (paths.length !== 1 || !/^package:\/data\/app\/[A-Za-z0-9_./~+=-]+\/base\.apk$/.test(paths[0])) {
    throw new Error('Expected the ordinary installed debug preview, without APK splits')
  }
  const installed = (await adb.shell('sha256sum', paths[0].slice('package:'.length))).split(/\s+/)[0]
  if (installed !== sha256) throw new Error('Installed APK does not match the verified build artifact')
  return { ...binding,
    appVersion: (await adb.shell('dumpsys', 'package', pkg)).match(/versionName=([^\s]+)/)?.[1] ?? null }
}

export async function connectivity(adb) {
  const setting = key => adb.shell('settings', 'get', 'global', key)
  return { airplane: await setting('airplane_mode_on'), wifi: await setting('wifi_on'), mobileData: await setting('mobile_data') }
}
/** Identify the system default network's transport without retaining addresses,
 * subscription identifiers, or unrelated network state from dumpsys. */
export function parseDefaultNetworkTransport(services) {
  const networkId = services.match(/^\s*(?:Active|Current) default network:\s*(\d+)\b/im)?.[1]
  if (!networkId) return null
  const block = services.split(/(?=NetworkAgentInfo\{)/).find(entry =>
    entry.startsWith('NetworkAgentInfo{') && entry.match(/\bnetwork\{(\d+)\}/)?.[1] === networkId)
  const transports = block?.match(/\bTransports:\s*([A-Z_]+(?:[|,]\s*[A-Z_]+)*)\b/)?.[1]?.split(/[|,]\s*/)
  return transports?.length ? { networkId: Number(networkId), transports } : null
}

async function requireCellularDefault(adb) {
  const radios = await connectivity(adb)
  if (radios.airplane !== '0' || radios.wifi !== '0' || radios.mobileData !== '1') {
    throw new Error(`Cellular radio settings did not take effect: ${JSON.stringify(radios)}`)
  }
  let lastSelected, transportLabels
  try {
    return await waitFor('verified cellular default network', async () => {
      const services = await adb.shell('dumpsys', 'connectivity')
      lastSelected = parseDefaultNetworkTransport(services)
      transportLabels = [...services.matchAll(/\bTransports:\s*([A-Z_]+(?:[|,]\s*[A-Z_]+)*)/g)].map(match => match[1])
      return lastSelected?.transports?.length === 1 && lastSelected.transports[0] === 'CELLULAR' ? lastSelected : null
    }, 30_000)
  } catch (error) {
    throw new Error(`${error.message}; default=${JSON.stringify(lastSelected ?? null)}; reported transports=${JSON.stringify(transportLabels ?? [])}`, { cause: error })
  }
}

export async function setConnectivity(adb, state) {
  await adb.shell('cmd', 'connectivity', 'airplane-mode', state.airplane === '1' ? 'enable' : 'disable')
  await adb.shell('svc', 'wifi', state.wifi === '1' ? 'enable' : 'disable')
  await adb.shell('svc', 'data', state.mobileData === '1' ? 'enable' : 'disable')
}
export async function home(adb) {
  await adb.shell('input', 'keyevent', 'KEYCODE_WAKEUP')
  await adb.shell('wm', 'dismiss-keyguard')
  await adb.shell('am', 'start', '-W', '-n', entry)
  await adb.tap('Music')
}
export async function chooseStation(adb, station) {
  await adb.tap('Search stations')
  await adb.tap('native_station_query', 'resource-id')
  // Only the curated catalog's display titles are sent to the Android shell.
  // Shell quoting protects title punctuation and Android input uses %s for spaces.
  const title = station.title.replaceAll(' ', '%s').replaceAll("'", "'\\''")
  await adb.shell('input', 'text', `'${title}'`)
  await adb.tap(station.title, 'text', 'android.widget.TextView')
}
export async function chooseDownload(adb, station) {
  await adb.tap('Downloads')
  await adb.tap('native_download_query', 'resource-id')
  const title = station.title.replaceAll(' ', '%s').replaceAll("'", "'\\''")
  await adb.shell('input', 'text', `'${title}'`)
  await adb.tap(`native_download_${station.id}`, 'resource-id')
}
export async function startSilentServiceLayer(adb, evidence) {
  await adb.tap('Atmosphere sounds and noise')
  await adb.tap('Play White noise')
  const bounds = await waitFor('white noise volume slider', async () =>
    (await adb.hierarchy()).find(node => node['content-desc'] === 'White noise volume')?.bounds, 20_000)
  const [, x1, y1, x2, y2] = bounds.match(/^\[(\d+),(\d+)\]\[(\d+),(\d+)\]$/) ?? []
  if (!x1) throw new Error('White noise volume slider bounds are unavailable')
  const y = String((Number(y1) + Number(y2)) >> 1)
  await adb.shell('input', 'swipe', String((Number(x1) + Number(x2)) >> 1), y, String(Number(x1) + 2), y, '300')
  await delay(500)
  try {
    await verifySilentServiceLayer(adb)
  } catch (error) {
    if (!evidence) throw error
    // The exposed slider drag can settle just above zero. Keep the failed
    // pre-Play observation and retry the exact minimum tap, using the same
    // three zero waveform probes before any station PCM is attributed.
    evidence.mixerSetupRetry = { firstFailure: error.message, tapX: Number(x1) + 2, tapY: Number(y) }
    await adb.shell('input', 'tap', String(Number(x1) + 2), y)
    await delay(500)
    evidence.mixerSetupRetry.silentProbe = await verifySilentServiceLayer(adb)
  }
  await adb.tap('Atmosphere sounds and noise')
}

/** Keep the service alive using an ordinary generated mixer layer. A running,
 * silent mix before each timed Play is required to attribute PCM to Music. */
export async function verifySilentServiceLayer(adb) {
  const session = {}
  let lastProbe, consecutive = 0
  try {
    const { page } = await playerPage(adb, session)
    return await waitFor('running, silent service before station Play', async () => {
      lastProbe = await page.evaluate(() => {
        const prior = window.atmoNativeAudio?.preparationProbe?.()
        const documentStart = performance.timeOrigin
        return { ...window.atmoNativeAudio?.outputProbe(), documentStart,
          preparationBeforePlay: { documentStart, monotonicBeforePlay: performance.now(),
            revision: prior?.revision ?? null, startedAt: prior?.startedAt ?? null } }
      })
      if (lastProbe.state === 'running' && lastProbe.stationId === null && lastProbe.peak === 0) consecutive++
      else consecutive = 0
      // An analyser may initially return an empty buffer. Verify sustained
      // digital silence before recording any candidate Music onset.
      return consecutive >= 3 ? lastProbe : null
    }, 12_000, 250)
  } catch (error) {
    throw new Error(`${error.message}; last output probe ${JSON.stringify(lastProbe ?? null)}`, { cause: error })
  } finally { await disconnect(adb, session) }
}

async function inspectSavedSelection(adb, station) {
  await chooseDownload(adb, station)
  const status = await waitFor('settled saved selection after restart', async () => (await adb.hierarchy()).find(node =>
    ['Ready offline', 'Not downloaded', 'Saved download is damaged. Download it again to repair it.', 'Could not read or save the download. Check device storage and try again.'].includes(node.text))?.text)
  let metadata, metadataError
  try { metadata = await savedPackMetadata(adb, station.id) }
  catch (error) { metadataError = error.message }
  return { status, metadata, metadataError }
}

async function openSelection(adb, station, downloaded, sameContext, evidence) {
  await home(adb)
  if (downloaded && sameContext) {
    // Prove the ordinary post-restart saved path before starting the service
    // layer, then distinguish unavailable storage after that layer is alive.
    evidence.beforeMixer = await inspectSavedSelection(adb, station)
    if (evidence.beforeMixer.status !== 'Ready offline' || !evidence.beforeMixer.metadata?.bytes) throw new Error('Saved pack unavailable after restart before starting the mixer')
    await adb.tap('Close')
    await startSilentServiceLayer(adb, evidence)
    evidence.afterMixer = await inspectSavedSelection(adb, station)
    if (evidence.afterMixer.status !== 'Ready offline' || !evidence.afterMixer.metadata?.bytes) throw new Error('Saved pack unavailable while the mixer is running')
  } else {
    if (sameContext) await startSilentServiceLayer(adb, evidence)
    if (downloaded) {
      await chooseDownload(adb, station)
      await adb.visible('Ready offline')
    } else await chooseStation(adb, station)
  }
}

export async function playerPage(adb, session, url = playerUrl) {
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
export async function savedPackMetadata(adb, stationId) {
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
export async function disconnect(adb, session) {
  await session.browser?.close().catch(() => undefined)
  if (session.port && /^\d+$/.test(session.port)) await adb.run('forward', '--remove', `tcp:${session.port}`)
}
/** Attribute renderer processes by the service binding to this app, rather
 * than counting unrelated WebViews running on the same Android system. */
function boundRendererPids(services, pid) {
  if (!pid) return []
  const client = new RegExp(`ProcessRecord\\{[^}]*\\b${pid}:${pkg.replaceAll('.', '\\.')}(?:/|:)`)
  return [...new Set(services.split(/(?:^|\n)\s*\* ServiceRecord\{/).flatMap(service => {
    if (!/SandboxedProcessService|PrivilegedProcessService/.test(service) || !client.test(service)) return []
    return service.match(/app=ProcessRecord\{\S+ (\d+):/)?.[1] ?? []
  }))]
}

export function parseNativeResourceSample({ pid, services, cpu, memory }) {
  const pids = boundRendererPids(services, pid)
  const refreshes = cpu.split(/^\s*PID\[%CPU\s*$/m)
  const freshCpu = refreshes.length >= 3 ? refreshes.at(-1) : ''
  const processMetrics = id => {
    const cpuMatch = id && freshCpu.match(new RegExp(`^\\s*${id}\\s+([\\d.]+)\\s*$`, 'm'))
    const pssMatch = id && memory[id]?.match(/TOTAL PSS:\s*(\d+)/)
    return { pid: id || null, cpuPercent: cpuMatch ? Number(cpuMatch[1]) : null, pssKiB: pssMatch ? Number(pssMatch[1]) : null }
  }
  const renderers = pids.map(processMetrics)
  const sum = key => renderers.length && renderers.every(item => Number.isFinite(item[key])) ? renderers.reduce((total, item) => total + item[key], 0) : null
  return { app: processMetrics(pid), webView: { pids, cpuPercent: sum('cpuPercent'), pssKiB: sum('pssKiB') } }
}

/** Peak is the maximum of available samples; retained means an actual post-Stop
 * sample. CPU is Android's recent per-process utilization, not cumulative time. */
export function summarizeNativeResources(samples) {
  const retained = samples.findLast(sample => sample.phase === 'post-stop')
  const baseline = samples.find(sample => sample.phase === 'pre-play')
  const peak = (group, metric) => {
    const values = samples.filter(sample => sample.phase !== 'post-stop').map(sample => sample[group]?.[metric]).filter(Number.isFinite)
    return values.length ? Math.max(...values) : null
  }
  return Object.fromEntries(['app', 'webView'].map(group => [group, {
    prePlayPssKiB: baseline?.[group]?.pssKiB ?? null, peakSampledPssKiB: peak(group, 'pssKiB'), retainedSampledPssKiB: retained?.[group]?.pssKiB ?? null,
    prePlayCpuPercent: baseline?.[group]?.cpuPercent ?? null, peakSampledCpuPercent: peak(group, 'cpuPercent'), postStopCpuPercent: retained?.[group]?.cpuPercent ?? null,
  }]))
}

export async function snapshotResources(adb, phase) {
  const observedAt = now()
  const errors = []
  const query = (...args) => adb.shell(...args).catch(error => { errors.push(`${args[0]}: ${error.message}`); return '' })
  const [rawPid, audio, services, audioServiceDump] = await Promise.all([
    query('pidof', pkg), query('dumpsys', 'audio'), query('dumpsys', 'activity', 'services'), query('dumpsys', 'activity', 'services', audioService),
  ])
  const pid = /^\d+$/.test(rawPid) ? rawPid : null
  const ids = [pid, ...boundRendererPids(services, pid)].filter(Boolean)
  const cpuSampleStartedAt = now()
  let cpuSampleCompletedAt = null
  const [cpu, memoryRows] = await Promise.all([ids.length ? query('top', '-b', '-n', '2', '-d', '0.25', '-p', ids.join(','), '-o', 'PID,%CPU').then(result => { cpuSampleCompletedAt = now(); return result }) : '',
    Promise.all(ids.map(async id => [id, await query('dumpsys', 'meminfo', id)]))])
  const actor = new RegExp(`(?:pid:|/)${pid}\\b`)
  const players = pid ? audio.split(/\r?\n/).filter(line => actor.test(line)) : []
  return { phase, observedAt, sampleCompletedAt: now(), ...parseNativeResourceSample({ pid, services, cpu, memory: Object.fromEntries(memoryRows) }), errors,
    cpuRefreshMillis: ids.length ? 250 : null, cpuSampleStartedAt: ids.length ? cpuSampleStartedAt : null, cpuSampleCompletedAt,
    foregroundAudioService: audioServiceDump.includes('isForeground=true'), audioPlayers: players,
    androidPlayerStarted: players.some(line => /state:started/i.test(line)) }
}
/** Bind late phase counters and resource entries to this document and Play.
 * Guest monotonic timestamps are compared inside one document; host dispatch
 * and collection timestamps are compared only on the host clock. */
export function matchNativeAttemptPreparation(snapshot, { stationId, previous, input, collectedAt, readinessDocument }) {
  const { preparation, documentStart, network } = snapshot
  if (!input || !Number.isFinite(input.dispatchedEpochMs) || !Number.isFinite(collectedAt) || collectedAt < input.dispatchedEpochMs ||
    !Number.isFinite(documentStart) || (readinessDocument != null && readinessDocument !== documentStart) ||
    preparation?.stationId !== stationId || !Number.isSafeInteger(preparation.revision) || preparation.revision <= 0 ||
    !Number.isFinite(preparation.startedAt) || preparation.startedAt < 0) return null
  if (previous?.documentStart === documentStart) {
    if (previous.revision != null && preparation.revision <= previous.revision) return null
    if (previous.startedAt != null && preparation.startedAt < previous.startedAt) return null
    if (previous.monotonicBeforePlay != null && preparation.startedAt < previous.monotonicBeforePlay) return null
  }
  return {
    preparation,
    identity: { documentStart, revision: preparation.revision, startedAt: preparation.startedAt },
    network: network.filter(entry => entry.startTime >= preparation.startedAt),
  }
}

async function measure(adb, station, options, name, { duration, downloaded, priming = false, previousPreparation } = {}) {
  const session = {}
  const report = { stationId: station.id, condition: options.condition, priming,
    entryPoint: downloaded ? 'Home > Music > Downloads > Play saved audio' : 'Home > Music > Search stations > Play',
    durationRequestedSeconds: duration, sourceFormat: 'Opus', signal: null, probes: [], resources: [], limitations: [], disposition: 'open',
    counters: { transferredBytes: null, localReadBytes: null, moduleLoadMs: null, decodeMs: null, renderMs: null, requestCount: null } }
  let capture, page, failure, sampling
  const samplingAbort = new AbortController()
  try {
    if (options['same-context']) report.silentServiceBeforePlay = await verifySilentServiceLayer(adb)
    const point = await adb.point(downloaded ? 'Play saved audio' : 'Play')
    if (options['network-route'] === 'cellular') report.activeNetworkBeforePlay = await requireCellularDefault(adb)
    if (options['grpc-port']) capture = startEmulatorPcm({ port: options['grpc-port'], file: path.join(options.output, `${name}.wav`), threshold: options.threshold, authToken: options.grpcAuthToken })
    else report.limitations.push('No emulator PCM feed configured; sparse waveform probe cannot certify continuous output or exact first sound.')
    report.resources.push(await snapshotResources(adb, 'pre-play'))
    report.input = { dispatchedEpochMs: now() }
    await adb.shell('input', 'tap', ...point)
    report.input.returnedEpochMs = now()
    sampling = (async () => {
      while (!samplingAbort.signal.aborted) {
        report.resources.push(await snapshotResources(adb, 'preparation-or-hold'))
        await delay(report.firstProbeSignal ? 5000 : 1000, undefined, { signal: samplingAbort.signal }).catch(() => undefined)
      }
    })()
    ;({ page } = await playerPage(adb, session))
    const deadline = performance.now() + 90_000
    let playbackStartedAt, nextProbe = 0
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
      await delay(100)
    }
    if (!report.readiness || !report.firstProbeSignal) throw new Error('Player did not report ready and non-silent output')
    samplingAbort.abort()
    await sampling
    report.resources.push(await snapshotResources(adb, 'end-of-hold'))
    if (!report.resources.some(resource => resource.androidPlayerStarted && resource.foregroundAudioService)) throw new Error('Android did not report a started player for the app')
    report.playbackSecondsObserved = (performance.now() - playbackStartedAt) / 1000
    if (options['network-route'] === 'cellular') {
      report.activeNetworkAfterPlayback = await requireCellularDefault(adb)
      if (report.activeNetworkAfterPlayback.networkId !== report.activeNetworkBeforePlay.networkId) {
        report.limitations.push('The default cellular network changed during observation; throughput attribution remains open.')
      }
    }
    report.observationCompleted = true
  } catch (error) {
    failure = String(error?.message ?? error)
  } finally {
    if (page) {
      try {
        const snapshot = await page.evaluate(() => ({
          documentStart: performance.timeOrigin,
          preparation: window.atmoNativeAudio?.preparationProbe?.() ?? null,
          network: performance.getEntriesByType('resource').flatMap(entry => {
            const url = new URL(entry.name)
            if (url.origin !== 'https://media.atmoshaper.com') return []
            return [{ path: url.pathname, startTime: entry.startTime, duration: entry.duration,
              browserTransferSize: entry.transferSize || null, browserEncodedBodySize: entry.encodedBodySize || null }]
          }),
        }))
        const previous = report.silentServiceBeforePlay?.preparationBeforePlay ?? previousPreparation
        const matched = matchNativeAttemptPreparation(snapshot, {
          stationId: station.id, previous, input: report.input, collectedAt: now(), readinessDocument: report.readiness?.documentStart,
        })
        if (matched) {
          const { preparation, identity, network } = matched
          report.preparation = preparation
          report.preparationIdentity = identity
          report.network = network
          report.networkScope = 'attempt-after-preparation-start'
          const phases = preparation.phases
          report.counters.localReadBytes = phases['pack-store']?.bytes ?? null
          report.counters.moduleLoadMs = phases.module?.elapsedMs ?? null
          report.counters.decodeMs = phases.decode?.elapsedMs ?? null
          report.counters.requestCount = (phases.index?.count ?? 0) + (phases.manifest?.count ?? 0) + (phases['sample-fetch']?.count ?? 0)
          report.counters.deliveredBytes = (phases.index?.bytes ?? 0) + (phases.manifest?.bytes ?? 0) + (phases['sample-fetch']?.bytes ?? 0)
          // Decoder output, PCM copied for reuse and pristine retained cache
          // bytes are separately measured; none is total graph allocation.
          report.counters.decodedAllocationBytes = phases.decode?.bytes ?? null
          const cache = preparation.resources?.cache
          report.counters.sourceReuseCopyBytes = cache ? (phases['source-cache-hit']?.bytes ?? 0) : null
          report.counters.retainedSourcePcmBytes = cache?.retainedBytes ?? null
          report.counters.peakRetainedSourcePcmBytes = cache?.peakBytes ?? null
          report.counterScopes = {
            decodedAllocationBytes: 'request-cumulative-decoder-output',
            sourceReuseCopyBytes: 'request-cumulative-cache-playback-copies',
            retainedSourcePcmBytes: 'runtime-occupancy-at-collection',
            peakRetainedSourcePcmBytes: 'runtime-lifetime-high-water',
            sampleQueueSnapshot: 'runtime-occupancy-at-collection-with-runtime-lifetime-peaks',
          }
        } else if (!snapshot.preparation && !previous && !options['same-context']) {
          report.network = snapshot.network
          report.networkScope = 'service-document-lifetime'
          report.limitations.push('The installed source has no preparation observer. Resource timing cannot be scoped to a Play.')
        } else {
          report.networkScope = 'unattributed'
          report.limitations.push('No preparation snapshot matched this Play; prior station counters and resource entries were excluded.')
        }
        report.limitations.push('Service WebView attaches after Play; resource timings may omit early requests and Java-intercepted transfer sizes can be zero. Java wire bytes and isolated generator render time are unavailable.')
      } catch (error) { report.limitations.push(`Preparation probe unavailable: ${error.message}`) }
    }
    samplingAbort.abort()
    await sampling?.catch(error => { report.limitations.push(`Resource sampling failed: ${error.message}`) })
    if (capture) {
      try { report.signal = capture.stop() } catch (error) { capture.state.error ??= `PCM capture stop failed: ${error.message}`; failure ??= capture.state.error }
      report.signal ??= capture.state
      report.signal.file = `${name}.wav`
      const coverage = assessPcmCoverage(report.signal, report.input, duration)
      report.firstOutputSignal = coverage.firstOutputSignal
      report.signalSecondsAfterFirstOutput = coverage.signalSecondsAfterFirstOutput
      report.signalInitialAttachmentCovered = coverage.initialAttachmentCovered
      report.signalCaptureCompleted = coverage.complete
      report.signalCaptureReasons = coverage.reasons
      if (!report.signalCaptureCompleted) report.limitations.push('Emulator PCM stream did not provide complete evidence.')
    }
    try {
      if (!report.input) throw new Error('Play input was not dispatched')
      await adb.tap(downloaded ? await savedMusicStopLabel(adb) : 'Stop')
      await adb.visible(downloaded ? 'Play saved audio' : 'Ready to play')
      report.stopMethod = 'ui'
    } catch (error) {
      failure ??= `UI Stop failed: ${error.message}`
      await adb.shell('am', 'force-stop', pkg).then(() => { report.stopMethod = 'force-stop' }).catch(stopError => { report.limitations.push(`Force-stop failed: ${stopError.message}`) })
    }
    report.resources.push(await snapshotResources(adb, 'post-stop'))
    report.resourceSummary = summarizeNativeResources(report.resources)
    await disconnect(adb, session).catch(error => { failure ??= error.message })
    report.failure = failure ?? null
    report.observationCompleted = Boolean(report.observationCompleted && !failure)
    await writeFile(path.join(options.output, `${name}.json`), JSON.stringify(report, null, 2), { flag: 'wx' })
  }
  return report
}

/** Startup quantiles use conservative upper bounds from complete PCM captures.
 * Failed, unavailable and late-attached attempts still count in the denominator. */
export function summarizeNativeAttempts(attempts) {
  return summarizeStartup(attempts.map(attempt => {
    const eligible = attempt.serviceSessionReused !== false
    const completed = eligible && attempt.observed && attempt.pcmComplete
    return { readinessMs: eligible ? attempt.readinessMs : null,
      firstSignalMs: completed ? attempt.firstOutputSignal?.latestMillis : null,
      leftCensored: Boolean(attempt.firstOutputSignal && attempt.initialAttachmentCovered === false),
      outcome: completed ? 'completed' : 'incomplete' }
  }))
}

async function recordFailure(options, station, name, failure, stage) {
  const report = { stationId: station.id, condition: options.condition, durationRequestedSeconds: options.duration,
    observationCompleted: false, signalCaptureCompleted: false, disposition: 'open', failure, stage }
  await writeFile(path.join(options.output, `${name}.json`), JSON.stringify(report, null, 2), { flag: 'wx' })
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
  await makeRunDirectory(options.output)
  const runnerSourceRevision = await command('git', ['-C', root, 'rev-parse', 'HEAD'])
  const device = { avd: options.avd, model: await adb.shell('getprop', 'ro.product.model'), sdk: await adb.shell('getprop', 'ro.build.version.sdk'),
    android: await adb.shell('getprop', 'ro.build.version.release'), webview: (await adb.shell('dumpsys', 'webviewupdate')).split(/\r?\n/).find(line => /Current WebView package/i.test(line))?.trim() ?? null }
  const initial = await connectivity(adb)
  if (Object.values(initial).some(value => value !== '0' && value !== '1')) throw new Error('Cannot determine synthetic Android connectivity settings for restoration')
  const downloaded = options.condition.startsWith('downloaded-')
  const networkRoute = options['network-route'] ?? 'wifi'
  if (!['wifi', 'cellular'].includes(networkRoute) || (downloaded && networkRoute === 'cellular')) {
    throw new Error('Select Wi-Fi or cellular for connected measurement; downloaded playback requires airplane mode.')
  }
  const warm = options.condition.endsWith('warm') || options.condition === 'warm-replay'
  if (options['same-context'] && !warm) throw new Error('Same-context comparison requires a warm condition')
  const summary = { runnerSourceRevision, build, device, profile: options.profile, station, condition: options.condition,
    sameContextRequested: Boolean(options['same-context']), networkRoute: downloaded ? 'offline' : networkRoute,
    initialConnectivity: initial, runConnectivity: null, attemptsRequested: options.attempts, attempts: [], limitations: [], disposition: 'open' }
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
      const cellular = networkRoute === 'cellular'
      await setConnectivity(adb, { airplane: '0', wifi: cellular ? '0' : '1', mobileData: cellular ? '1' : '0' })
      if (options['bandwidth-mbps']) {
        const kbps = options['bandwidth-mbps'] * 1000
        await adb.run('emu', 'network', 'speed', `${kbps}:${kbps}`)
        await adb.run('emu', 'network', 'delay', `${options['latency-ms']}:${options['latency-ms']}`)
      } else summary.limitations.push('No emulator network shaping selected. This is an uncontrolled engineering profile.')
      summary.networkEmulatorStatus = await adb.run('emu', 'network', 'status')
      if (cellular) {
        summary.activeNetwork = await requireCellularDefault(adb)
      }
    }
    summary.runConnectivity = await connectivity(adb)
    if (networkRoute === 'cellular' && (summary.runConnectivity.airplane !== '0' || summary.runConnectivity.wifi !== '0' || summary.runConnectivity.mobileData !== '1')) {
      throw new Error('Cellular radio settings did not take effect')
    }
    if (downloaded && (summary.runConnectivity.airplane !== '1' || summary.runConnectivity.wifi !== '0')) throw new Error('Airplane mode and disabled Wi-Fi did not take effect')
    for (let index = 0; index < options.attempts; index += 1) {
      const name = `attempt-${index + 1}`
      let prime, recording, stage = 'setup'
      const selectionEvidence = {}
      try {
        await adb.shell('am', 'force-stop', pkg)
        if (options.condition === 'fresh-cold' && await adb.shell('pm', 'clear', pkg) !== 'Success') throw new Error('Unable to clear the disposable fixture data')
        await openSelection(adb, station, downloaded, options['same-context'], selectionEvidence)
        if (warm) {
          stage = 'prime'
          prime = await measure(adb, station, options, `${name}-prime`, { duration: 1, downloaded, priming: true })
          if (!prime.observationCompleted) throw new Error(`Warm replay priming failed: ${prime.failure}`)
        }
        stage = 'measurement'
        recording = await measure(adb, station, options, name, { duration: options.duration, downloaded,
          previousPreparation: prime?.preparationIdentity })
      } catch (error) {
        recording = await recordFailure(options, station, name, error.message, stage)
      }
      summary.attempts.push({ file: `${name}.json`, observed: recording.observationCompleted,
        pcmComplete: recording.signalCaptureCompleted ?? false, failure: recording.failure,
        readinessMs: recording.readiness?.upperBoundMillis ?? null, firstOutputSignal: recording.firstOutputSignal ?? null,
        initialAttachmentCovered: recording.signalInitialAttachmentCovered ?? null, resourceSummary: recording.resourceSummary ?? null,
        ...(options['same-context'] ? { selectionEvidence } : {}),
        ...(networkRoute === 'cellular' ? { activeNetworkBeforePlay: recording.activeNetworkBeforePlay,
          activeNetworkAfterPlayback: recording.activeNetworkAfterPlayback } : {}),
        serviceSessionReused: warm && recording.observationCompleted ? Boolean(recording.readiness && prime?.readiness && recording.readiness.documentStart === prime.readiness.documentStart) : null })
    }
    if (options['same-context'] && summary.attempts.some(attempt => attempt.serviceSessionReused !== true)) {
      summary.limitations.push('The requested silent mixer same-context comparison did not establish service reuse for every attempt.')
    }
    if (warm && summary.attempts.some(attempt => attempt.serviceSessionReused === false)) summary.limitations.push('Stop recreated the service WebView for one or more warm replays; those attempts do not establish same-audio-context cache reuse.')
  } catch (error) {
    summary.failure = error.message
  } finally {
    await adb.shell('am', 'force-stop', pkg).catch(error => { summary.cleanupError = error.message })
    if (options.condition !== 'cached-media') await setConnectivity(adb, initial).catch(error => { summary.cleanupError = error.message })
    if (!downloaded && options['bandwidth-mbps']) {
      await adb.run('emu', 'network', 'speed', 'full').catch(error => { summary.cleanupError = error.message })
      await adb.run('emu', 'network', 'delay', 'none').catch(error => { summary.cleanupError = error.message })
    }
    // Campaign-wide setup failures leave a receipt for each blocked attempt.
    for (let index = summary.attempts.length; index < options.attempts; index++) {
      const name = `attempt-${index + 1}`
      const failure = summary.failure ?? summary.limitations[0] ?? 'Campaign setup unavailable'
      await recordFailure(options, station, name, failure, 'campaign-setup')
      summary.attempts.push({ file: `${name}.json`, observed: false, pcmComplete: false, failure })
    }
    summary.startup = summarizeNativeAttempts(summary.attempts)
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
    proof: { type: 'string', default: path.join(root, 'output/android/build-proof.json') },  'download-if-missing': { type: 'boolean' }, 'same-context': { type: 'boolean' }, 'network-route': { type: 'string', default: 'wifi' },
  } })
  for (const setting of ['duration', 'attempts', 'threshold', 'grpc-port', 'bandwidth-mbps', 'latency-ms']) {
    if (values[setting] !== undefined) values[setting] = Number(values[setting])
  }
  try {
    const receipt = await run(values)
    console.log(JSON.stringify({ receipt: path.join(values.output, 'run.json'), attempts: receipt.attempts, limitations: receipt.limitations, failure: receipt.failure }))
    if (receipt.failure || receipt.cleanupError || receipt.attempts.some(item => !item.observed || item.serviceSessionReused === false || (values['grpc-port'] && !item.pcmComplete)) || !receipt.attempts.length) process.exitCode = 1
  } catch (error) {
    console.error(error.message)
    process.exitCode = 1
  }
}
