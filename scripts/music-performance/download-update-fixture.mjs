import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { execFile } from 'node:child_process'
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { promisify } from 'node:util'
import path from 'node:path'
import { parseArgs } from 'node:util'
import { pathToFileURL } from 'node:url'
import { setTimeout as delay } from 'node:timers/promises'
import { chromium } from 'playwright'
import { getPlayableAtmosphereStations } from '../../lib/atmosphere/stations.js'
import { downloadOfflinePack, mediaUrl, OFFLINE_MEDIA_DB } from '../../lib/offline-media.js'
import { bindNativeBuildProof, selectSyntheticEmulator } from './native.mjs'

const defaultStationId = 'generative-fm-little-bells'
const serial = 'emulator-5592', avd = 'AtmoShaper_Music_Performance_API36'
const pkg = 'com.atmoshaper.app.development'
const activity = `${pkg}/com.atmoshaper.app.HomeActivity`
const documentUrl = 'https://appassets.androidplatform.net/assets/core/native-audio-downloads.html'
const hierarchyFile = '/data/local/tmp/atmoshaper-music-update-fixture.xml'
const fixturePrefix = 'https://media.atmoshaper.com/atmosphere/generative-fm/little-bells/local-update-fixture-v1/'
const digest = bytes => createHash('sha256').update(bytes).digest('hex')
const exec = promisify(execFile)

function packSummary(pack) {
  return { version: pack.version, bytes: pack.bytes, revision: pack.revision, mediaRevision: pack.mediaRevision ?? null,
    optimizedRevision: pack.optimizedRevision ?? null, files: pack.files.map(({ url, bytes, sha256 }) => ({ url, bytes, sha256 })) }
}

/** Stage existing public Opus bytes only. The new local URLs deliberately carry
 * identical recordings to isolate download revision compatibility from audio
 * optimization. Never publish the synthetic metadata reference or assets. */
async function stage(directory) {
  const stationId = defaultStationId
  const station = getPlayableAtmosphereStations().find(item => item.id === stationId)
  const item = { id: stationId, title: station.title, kind: 'station', station }
  await mkdir(directory, { recursive: false })
  const records = {}, local = new Map()
  async function saveData(url, bytes) {
    const sha256 = digest(bytes), file = sha256 + '.bin'
    if (!local.has(sha256)) {
      await writeFile(path.join(directory, file), bytes, { flag: 'wx' })
      local.set(sha256, bytes)
    }
    records[url] = { file, bytes: bytes.length, sha256 }
  }
  const legacy = await downloadOfflinePack(item, { async put() {} }, { fetchImpl: async (url, init) => {
    const response = await fetch(url, { ...init, signal: AbortSignal.timeout(30_000) })
    assert.equal(response.ok, true, `Public media read failed for ${url}`)
    const bytes = Buffer.from(await response.arrayBuffer())
    await saveData(url, bytes)
    return new Response(bytes)
  } })
  const relocations = new Map()
  for (const [index, file] of legacy.files.entries()) {
    const relocated = fixturePrefix + `sample-${index}.ogg`
    relocations.set(file.url, relocated)
    records[relocated] = records[file.url]
  }
  const relocate = value => typeof value === 'string' ? relocations.get(mediaUrl(value)) : Array.isArray(value)
    ? value.map(relocate) : Object.fromEntries(Object.entries(value).map(([key, nested]) => [key, relocate(nested)]))
  const sampleIndex = Buffer.from(JSON.stringify(relocate(legacy.sampleIndex)))
  const manifest = Buffer.from(JSON.stringify({ assets: legacy.files.map(file => ({ publicUrl: relocations.get(file.url), sizeBytes: file.bytes, sha256: file.sha256 })) }))
  const reference = { revision: 1,
    sampleIndex: { url: fixturePrefix + 'sample-index.json', sha256: digest(sampleIndex) },
    manifest: { url: fixturePrefix + 'manifest.json', sha256: digest(manifest) },
  }
  await saveData(reference.sampleIndex.url, sampleIndex)
  await saveData(reference.manifest.url, manifest)
  const successor = { ...item, station: { ...station, runtime: { ...station.runtime, optimizedOfflineMedia: reference } } }
  const optimized = await downloadOfflinePack(successor, { async put() {} }, { optimized: true,
    fetchImpl: async url => new Response(local.get(records[url].sha256)) })
  assert.deepEqual(legacy.files.map(file => file.sha256), optimized.files.map(file => file.sha256))
  await writeFile(path.join(directory, 'fixture.json'), JSON.stringify({ stationId, reference, records,
    legacy: packSummary(legacy), optimized: packSummary(optimized) }, null, 2) + '\n', { flag: 'wx' })
}

async function waitFor(label, read, timeout = 60_000) {
  const end = performance.now() + timeout
  let error
  while (performance.now() < end) {
    try { const result = await read(); if (result) return result } catch (caught) { error = caught }
    await delay(150)
  }
  throw new Error(`Missing ${label}`, { cause: error })
}

/** Run restoration steps in order even if an earlier host operation fails. */
async function attemptSteps(steps) {
  const results = [], errors = []
  for (const [step, run] of steps) {
    try { await run(); results.push({ step, completed: true }) }
    catch (error) {
      errors.push(error)
      results.push({ step, completed: false, error: describeError(error) })
    }
  }
  return { results, errors }
}

function describeError(error) {
  return { message: error instanceof Error ? error.message : String(error),
    ...(error instanceof AggregateError && { errors: error.errors.map(describeError) }) }
}

/** Persist cleanup status even after a failed journey or restoration action.
 * Both failures propagate so callers cannot mistake a partial cleanup for success. */
export async function finishFixture(receipt, steps, persist, journeyError) {
  const { results, errors } = await attemptSteps(steps)
  receipt.cleanup = results
  if (journeyError) receipt.error = describeError(journeyError)
  if (journeyError || errors.length) receipt.completed = false
  try { await persist(receipt) } catch (error) { errors.push(error) }
  if (errors.length) throw new AggregateError(journeyError ? [journeyError, ...errors] : errors, 'Fixture restoration failed')
  if (journeyError) throw journeyError
}

function adbCommands(filename) {
  const local = async (...args) => (await exec(filename, ['-H', '127.0.0.1', '-P', '5037', ...args], {
    timeout: 45_000, maxBuffer: 8 * 1024 * 1024,
  })).stdout.trim()
  const run = (...args) => local('-s', serial, ...args)
  const shell = (...args) => run('shell', ...args)
  async function hierarchy() { await shell('uiautomator', 'dump', hierarchyFile); return shell('cat', hierarchyFile) }
  const visible = text => waitFor(text, async () => (await hierarchy()).includes(`text="${text}"`))
  const tap = async (value, attribute = 'text') => {
    const bounds = await waitFor(value, async () => [...(await hierarchy()).matchAll(/<node\b[^>]+>/g)]
      .find(([node]) => node.includes(`${attribute}="${value}"`) && !node.includes('enabled="false"'))?.[0]
      .match(/bounds="\[(\d+),(\d+)\]\[(\d+),(\d+)\]"/)?.slice(1).map(Number))
    await shell('input', 'tap', String((bounds[0] + bounds[2]) >> 1), String((bounds[1] + bounds[3]) >> 1))
  }
  const connectivity = async () => Object.fromEntries(await Promise.all(['airplane_mode_on', 'wifi_on', 'mobile_data']
    .map(async key => [key, await shell('settings', 'get', 'global', key)])))
  async function setConnectivity(airplane, wifi, data) {
    const expected = { airplane_mode_on: airplane, wifi_on: wifi, mobile_data: data }
    const { errors } = await attemptSteps([
      ['airplane mode', () => shell('cmd', 'connectivity', 'airplane-mode', airplane === '1' ? 'enable' : 'disable')],
      ['Wi-Fi', () => shell('svc', 'wifi', wifi === '1' ? 'enable' : 'disable')],
      ['mobile data', () => shell('svc', 'data', data === '1' ? 'enable' : 'disable')],
      ['verify radio settings', () => waitFor('fixture connectivity restoration', async () => {
        assert.deepEqual(await connectivity(), expected)
        return true
      })],
    ])
    if (errors.length) throw new AggregateError(errors, 'Could not restore every fixture radio setting')
  }
  return { local, run, shell, tap, visible, connectivity, setConnectivity }
}

async function verifyInstalled(adb, options) {
  assert.equal(selectSyntheticEmulator(await adb.local('devices'), serial), serial)
  assert.equal((await adb.run('emu', 'avd', 'name')).split(/\r?\n/)[0], avd)
  assert.equal(await adb.shell('cat', '/data/local/tmp/atmoshaper-music-performance-fixture'), 'disposable music performance fixture')
  const build = bindNativeBuildProof(await readFile(options.proof), digest(await readFile(options.apk)))
  assert.ok(build.apkSourceRevisionProven, 'A clean source-bound APK is required')
  const packagePath = await adb.shell('pm', 'path', pkg)
  assert.match(packagePath, /^package:\/data\/app\/[A-Za-z0-9_./~+=-]+\/base\.apk$/)
  assert.equal((await adb.shell('sha256sum', packagePath.slice('package:'.length))).split(/\s+/)[0], build.sha256)
  return build
}

/** Read only the exact station selected for this synthetic journey. Compare raw
 * file SHA-256 independently of the application's stored hash. */
async function fixtureRow(page, stationId, action = 'read', expected = null) {
  return page.evaluate(async ({ dbName, id, action, expected }) => {
    const snapshot = await new Promise((resolve, reject) => {
      const open = indexedDB.open(dbName, 2)
      open.onupgradeneeded = () => open.transaction.abort()
      open.onerror = () => reject(open.error)
      open.onsuccess = () => {
        const db = open.result
        const tx = db.transaction(['packs', 'metadata'], action === 'read' ? 'readonly' : 'readwrite')
        const packs = tx.objectStore('packs'), metadata = tx.objectStore('metadata')
        const read = packs.get(id), summary = metadata.get(id)
        summary.onsuccess = () => {
          if (action === 'remove') {
            if (!read.result || read.result.revision !== expected.revision || (read.result.optimizedRevision ?? null) !== expected.optimizedRevision) { tx.abort(); return }
            window.updateFixtureRemoved = { pack: read.result, metadata: summary.result }
            packs.delete(id); metadata.delete(id)
          } else if (action === 'restore') {
            const removed = window.updateFixtureRemoved
            if (read.result || summary.result || removed?.pack.id !== id || removed.pack.revision !== expected.revision) { tx.abort(); return }
            packs.put(removed.pack); metadata.put(removed.metadata)
            delete window.updateFixtureRemoved
          }
        }
        tx.oncomplete = () => { db.close(); resolve({ pack: read.result, metadata: summary.result }) }
        tx.onabort = tx.onerror = () => { db.close(); reject(tx.error ?? new Error('Fixture record mutation refused')) }
      }
    })
    const pack = snapshot.pack
    if (!pack) return { pack: null, metadata: snapshot.metadata ?? null }
    const files = []
    for (const file of pack.files) {
      const rawHash = [...new Uint8Array(await crypto.subtle.digest('SHA-256', file.data))].map(byte => byte.toString(16).padStart(2, '0')).join('')
      if (rawHash !== file.sha256) throw new Error('Stored sample digest mismatch')
      files.push({ url: file.url, bytes: file.data.byteLength, sha256: rawHash })
    }
    return { pack: { version: pack.version, bytes: pack.bytes, revision: pack.revision, mediaRevision: pack.mediaRevision ?? null,
      optimizedRevision: pack.optimizedRevision ?? null, files }, metadata: snapshot.metadata }
  }, { dbName: OFFLINE_MEDIA_DB, id: stationId, action, expected })
}

function assertRow(row, expected, stationId) {
  assert.deepEqual(row.pack, expected)
  assert.equal(row.metadata.id, stationId)
  assert.equal(row.metadata.bytes, expected.bytes)
  assert.equal(row.metadata.revision, expected.revision)
  assert.equal(row.metadata.mediaRevision ?? null, expected.mediaRevision)
  assert.equal(row.metadata.optimizedRevision ?? null, expected.optimizedRevision)
}

/** Intercept all download-document fetches and serve only staged local bytes.
 * Never allow a test URL to reach a provider or the device's media network. */
async function installResponses(page, payloads, reference, optimizedUrls, mode) {
  await page.evaluate(({ payloads, reference, optimizedUrls, mode }) => {
    let held, requests = []
    window.updateFixtureRequests = () => requests
    window.updateFixtureRelease = () => held?.()
    window.fetch = async (url, options) => {
      if (options?.credentials !== 'omit' || !Object.hasOwn(payloads, url)) throw new Error('Unexpected staged fixture request')
      requests.push(url)
      const bytes = Uint8Array.from(atob(payloads[url]), char => char.charCodeAt(0))
      const audio = optimizedUrls.includes(url)
      if (mode === 'metadata' && url === reference.manifest.url) bytes[0] ^= 1
      if (mode === 'sample' && audio) bytes[5] ^= 1
      if (mode === 'hold' && audio && !held) await new Promise((resolve, reject) => {
        held = resolve
        if (options.signal.aborted) reject(options.signal.reason)
        else options.signal.addEventListener('abort', () => reject(options.signal.reason), { once: true })
      })
      return new Response(bytes)
    }
  }, { payloads, reference, optimizedUrls, mode })
}

async function exercise(options) {
  const fixtureBytes = await readFile(path.join(options.fixture, 'fixture.json'))
  const fixture = JSON.parse(fixtureBytes)
  const stationId = options.station ?? defaultStationId
  assert.equal(fixture.stationId, stationId)
  const station = getPlayableAtmosphereStations().find(item => item.id === stationId)
  assert.ok(station, 'Unknown fixture station')
  const fixtureDigest = digest(fixtureBytes)
  if (options.mode !== 'seed') {
    const ownership = JSON.parse(await readFile(options['seed-receipt'], 'utf8'))
    assert.equal(ownership.mode, 'seed')
    assert.equal(ownership.fixtureDigest, fixtureDigest)
    assert.equal(ownership.stationId, stationId)
    assert.ok(ownership.observations.some(observation => observation.event === 'Test-owned station row was absent before seeding'))
    assert.ok(ownership.completed || options.mode === 'cleanup', 'The earlier pack must have been successfully seeded')
  }
  const payloads = {}
  const relevant = new Set([fixture.reference.sampleIndex.url, fixture.reference.manifest.url, ...fixture.legacy.files.map(file => file.url), ...fixture.optimized.files.map(file => file.url)])
  const legacyRuntime = station.runtime
  for (const url of [legacyRuntime.hostedSampleIndexFormatUrls?.opus, legacyRuntime.hostedManifestFormatUrls?.opus]) {
    if (url) relevant.add(mediaUrl(url))
  }
  for (const [url, record] of Object.entries(fixture.records)) {
    if (!relevant.has(url)) continue
    assert.match(record.file, /^[a-f0-9]{64}\.bin$/)
    const bytes = await readFile(path.join(options.fixture, record.file))
    assert.equal(digest(bytes), record.sha256); assert.equal(bytes.length, record.bytes)
    payloads[url] = bytes.toString('base64')
  }
  const adb = adbCommands(options.adb), build = await verifyInstalled(adb, options)
  const initial = await adb.connectivity()
  assert.ok(Object.values(initial).every(value => ['0', '1'].includes(value)))
  const receipt = { mode: options.mode, stationId, build, fixtureDigest, observations: [], completed: false }
  await writeFile(options.receipt, JSON.stringify(receipt, null, 2), { flag: 'wx' })
  let browser, port, page
  const note = async (event, details) => {
    receipt.observations.push({ event, details }); console.log(event)
    await writeFile(options.receipt, JSON.stringify(receipt, null, 2))
  }
  async function disconnect() {
    const { errors } = await attemptSteps([
      ['close browser', async () => { await browser?.close(); browser = undefined }],
      ['remove port forwarding', async () => { if (port) await adb.run('forward', '--remove', `tcp:${port}`); port = undefined }],
    ])
    page = undefined
    if (errors.length) throw new AggregateError(errors, 'Could not disconnect the fixture debugger')
  }
  async function open(offline = false) {
    await disconnect()
    await adb.shell('am', 'force-stop', pkg)
    await adb.setConnectivity(offline ? '1' : '0', offline ? '0' : '1', '0')
    await adb.shell('am', 'start', '-W', '-n', activity)
    await adb.tap('Music'); await adb.tap('Downloads')
    await adb.tap('native_download_query', 'resource-id')
    await adb.shell('input', 'text', station.title.replaceAll(' ', '%s'))
    await adb.tap(`native_download_${stationId}`, 'resource-id')
    const pid = await adb.shell('pidof', pkg)
    assert.match(pid, /^\d+$/)
    const socket = `webview_devtools_remote_${pid}`
    await waitFor('fixture Download WebView', async () => (await adb.shell('cat', '/proc/net/unix')).includes(`@${socket}`))
    port = await adb.run('forward', 'tcp:0', `localabstract:${socket}`)
    assert.match(port, /^\d+$/)
    browser = await chromium.connectOverCDP(`http://127.0.0.1:${port}`, { timeout: 20_000, noDefaults: true })
    page = await waitFor('native Download document', () => browser.contexts().flatMap(context => context.pages()).find(target => target.url() === documentUrl))
  }
  const verify = async expected => { assertRow(await fixtureRow(page, stationId), expected, stationId) }
  const respond = mode => installResponses(page, payloads, fixture.reference, fixture.optimized.files.map(file => file.url), mode)
  const visible = adb.visible
  const update = async (mode, button = 'Retry update') => { await respond(mode); await adb.tap(button) }
  let journeyError
  try {
    await open(options.mode !== 'seed')
    if (options.mode === 'seed') {
      await visible('Not downloaded')
      assert.deepEqual(await fixtureRow(page, stationId), { pack: null, metadata: null }, 'Refusing to replace a pre-existing synthetic station row')
      await note('Test-owned station row was absent before seeding')
      await respond('normal'); await adb.tap('Download'); await visible('Ready offline')
      await verify(fixture.legacy)
      await note('Earlier APK explicitly saved the staged public station bytes', fixture.legacy)
    } else if (options.mode === 'exercise') {
      await visible('Ready offline'); await visible('An optimized download is available.'); await verify(fixture.legacy)
      await note('In-place APK update and airplane restart retained old pack; optional update was offered', fixture.legacy)
      await open(); await visible('Ready offline')
      await update('hold', 'Update download')
      await waitFor('blocked replacement transfer', () => page.evaluate(() => window.updateFixtureRequests().some(url => url.endsWith('.ogg'))))
      await adb.shell('am', 'force-stop', pkg)
      await open(true); await visible('Ready offline'); await verify(fixture.legacy)
      await note('Force-stop during replacement preserved the prior verified pack through an offline restart')
      await open(); await visible('Ready offline')
      await update('hold', 'Update download')
      await waitFor('blocked replacement transfer', () => page.evaluate(() => window.updateFixtureRequests().some(url => url.endsWith('.ogg'))))
      await adb.tap('Cancel download'); await visible('Download cancelled.'); await verify(fixture.legacy)
      await note('Explicit cancellation retained the prior pack and retry action')
      for (const mode of ['metadata', 'sample']) {
        await update(mode)
        await visible('Could not download this audio. Check the connection and available space, then retry.')
        await visible('Your saved audio is still ready offline.'); await verify(fixture.legacy)
        await note(`Rejected altered staged ${mode} bytes without changing prior pack`)
      }
      await page.evaluate(() => {
        const put = IDBObjectStore.prototype.put
        IDBObjectStore.prototype.put = function (...args) {
          if (this.name === 'metadata') throw new DOMException('Synthetic commit failure', 'QuotaExceededError')
          return put.apply(this, args)
        }
        window.restoreFixturePut = () => { IDBObjectStore.prototype.put = put }
      })
      await update('normal')
      await visible('Could not read or save the download. Check device storage and try again.'); await verify(fixture.legacy)
      await page.evaluate(() => window.restoreFixturePut())
      await note('A failed metadata write rolled back the queued replacement bytes')
      await page.evaluate(() => {
        const put = IDBObjectStore.prototype.put
        IDBObjectStore.prototype.put = function (...args) {
          const request = put.apply(this, args)
          if (this.name === 'packs') window.atmoNativeAudioDownloads.cancel()
          return request
        }
        window.restoreFixturePut = () => { IDBObjectStore.prototype.put = put }
      })
      await update('normal'); await visible('Download cancelled.'); await verify(fixture.legacy)
      await page.evaluate(() => window.restoreFixturePut())
      await note('Cancellation inside the strict transaction rolled back both rows')
      await update('hold')
      await waitFor('blocked replacement transfer', () => page.evaluate(() => window.updateFixtureRequests().some(url => url.endsWith('.ogg'))))
      await fixtureRow(page, stationId, 'remove', fixture.legacy)
      try {
        await page.evaluate(() => window.updateFixtureRelease())
        await visible('Could not read or save the download. Check device storage and try again.')
        assert.deepEqual(await fixtureRow(page, stationId), { pack: null, metadata: null })
        await note('Concurrent explicit fixture removal won over the stale in-flight replacement')
      } finally { await fixtureRow(page, stationId, 'restore', fixture.legacy) }
      await open(); await visible('Ready offline'); await verify(fixture.legacy)
      await update('normal', 'Update download'); await visible('Ready offline'); await verify(fixture.optimized)
      await note('Retry committed the exact optimized release proof and every staged sample', fixture.optimized)
      await open(true); await visible('Ready offline'); await verify(fixture.optimized)
      assert.equal(await page.evaluate(() => typeof window.updateFixtureRequests), 'undefined')
      await note('Cold airplane restart re-verified committed replacement bytes without test fetch interception')
    } else if (options.mode === 'failure-only') {
      await visible('Ready offline'); await verify(fixture.legacy)
      await visible('An optimized download is available.')
      await open(); await visible('Ready offline')
      await update('sample', 'Update download')
      await visible('Could not download this audio. Check the connection and available space, then retry.')
      await visible('Your saved audio is still ready offline.'); await verify(fixture.legacy)
      await open(true); await visible('Ready offline'); await verify(fixture.legacy)
      await note('Failed update left the previous verified pack ready after an airplane restart; retain it for the actual PCM run', fixture.legacy)
    } else if (options.mode === 'commit-only') {
      await visible('Ready offline'); await verify(fixture.legacy)
      await open(); await visible('Ready offline')
      await update('normal', 'Update download'); await visible('Ready offline'); await verify(fixture.optimized)
      await open(true); await visible('Ready offline'); await verify(fixture.optimized)
      await note('After the intervening actual old-pack PCM run, retry committed the staged successor and verified it offline', fixture.optimized)
    } else if (options.mode === 'rollback') {
      await visible('Ready offline'); await verify(fixture.optimized)
      await note('Previous APK read the committed legacy-compatible container after rollback', fixture.optimized)
    } else if (options.mode === 'cleanup') {
      const row = await fixtureRow(page, stationId)
      if (row.pack) {
        const expected = [fixture.legacy, fixture.optimized].find(pack => pack.revision === row.pack.revision && pack.optimizedRevision === row.pack.optimizedRevision)
        assert.ok(expected, 'Refusing to remove an unrecognized fixture row')
        assertRow(row, expected, stationId)
        await fixtureRow(page, stationId, 'remove', expected)
      }
      assert.deepEqual(await fixtureRow(page, stationId), { pack: null, metadata: null })
      await note('Only the test-created, checksum-matched station row was removed')
    } else throw new Error('Unknown fixture mode')
    receipt.completed = true
  } catch (error) {
    journeyError = error
  } finally {
    await finishFixture(receipt, [
      ['disconnect', disconnect],
      ['force-stop', () => adb.shell('am', 'force-stop', pkg)],
      ['restore radio settings', () => adb.setConnectivity(initial.airplane_mode_on, initial.wifi_on, initial.mobile_data)],
    ], value => writeFile(options.receipt, JSON.stringify(value, null, 2)), journeyError)
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const { values: options } = parseArgs({ options: {
    mode: { type: 'string' }, station: { type: 'string' }, fixture: { type: 'string' }, adb: { type: 'string' }, apk: { type: 'string' }, proof: { type: 'string' }, receipt: { type: 'string' }, 'seed-receipt': { type: 'string' },
  } })
  if (!options.fixture) throw new Error('An explicit local fixture directory is required')
  if (options.mode === 'stage') await stage(options.fixture)
  else {
    if (!['seed', 'exercise', 'failure-only', 'commit-only', 'rollback', 'cleanup'].includes(options.mode) || !options.adb || !options.apk || !options.proof || !options.receipt ||
        (options.mode !== 'seed' && !options['seed-receipt'])) throw new Error('An explicit installed-fixture phase, ADB, APK, build proof, ownership receipt and new receipt are required')
    await exercise(options)
  }
}
