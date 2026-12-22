import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { execFileSync } from 'node:child_process'
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { basename, dirname, join, resolve } from 'node:path'
import { parseArgs } from 'node:util'
import { withToneFixture } from './tone-fixture.mjs'
import { compareShiftedFloatWave } from './staged-pcm-comparison.mjs'
import { buildPriorityStageDescriptors, comparePinnedRecipeMaster, selectDirectStageAssets } from './priority-stage-recipe.mjs'
import { WEB_AUDIO_SIDECAR_FORMATS } from '../../lib/atmosphere/web-audio-format-pilot.js'
import { assertGenerativeFmSampleIndex } from '../../lib/atmosphere/generative-fm-sample-index.js'
import { getPlayableAtmosphereStations } from '../../lib/atmosphere/stations.js'
import { downloadOfflinePack, mediaUrl } from '../../lib/offline-media.js'

const { values } = parseArgs({ options: {
  station: { type: 'string' }, metadata: { type: 'string' }, output: { type: 'string' }, ffmpeg: { type: 'string' }, recipe: { type: 'string' }, 'source-fixture': { type: 'string' }, 'animalia-source-aligned': { type: 'boolean' },
} })
const piece = values.station
const legacyPriority = ['animalia-chordata', 'above-the-rain'].includes(piece)
assert.ok(legacyPriority ? !values.recipe : values.recipe, 'Supply a reviewed station recipe for additional priority pieces')
assert.ok(!values['animalia-source-aligned'] || piece === 'animalia-chordata', 'Source alignment is only scoped to the short Animalia adaptation')
assert.ok(!values['source-fixture'] || legacyPriority, 'Prior-fixture trimming checks are scoped to the original priority pieces')
assert.ok(values.metadata && values.output, 'Supply frozen public-format metadata and a new local output directory')
const station = getPlayableAtmosphereStations().find(station => station.id === 'generative-fm-' + piece)
assert.ok(station, 'Unknown station ID')
const recipeBytes = values.recipe ? await readFile(resolve(values.recipe)) : null
const recipe = recipeBytes ? JSON.parse(recipeBytes)[piece] : null
if (recipeBytes) assert.ok(recipe, 'The reviewed recipe does not contain this station')
const ffmpeg = values.ffmpeg ?? "ffmpeg"
const ffmpegVersion = execFileSync(ffmpeg, ["-version"], { encoding: "utf8" }).split("\n")[0]
const directory = resolve(values.output)
await mkdir(directory, { recursive: false })
const metadata = resolve(values.metadata)
const digest = bytes => createHash('sha256').update(bytes).digest('hex')
const seed = 29103017
const formats = [{ id: 'wav', extension: 'wav', contentType: 'audio/wav' }, ...WEB_AUDIO_SIDECAR_FORMATS]
const recordedIndex = await readFile(join(metadata, piece + '-wav-sampleIndexes.json'))
const recordedManifest = await readFile(join(metadata, piece + '-wav-downloadManifests.json'))
const index = JSON.parse(recordedIndex), manifest = JSON.parse(recordedManifest)
const priorFixtureFile = values['source-fixture'] ? resolve(values['source-fixture']) : null
const priorFixtureBytes = priorFixtureFile ? await readFile(priorFixtureFile) : null
const prior = priorFixtureBytes ? JSON.parse(priorFixtureBytes) : null
if (prior) {
  assert.equal(prior.stationId, 'generative-fm-' + piece)
  assert.equal(prior.provenance.sourceIndexSha256, digest(recordedIndex))
  assert.equal(prior.provenance.sourceManifestSha256, digest(recordedManifest))
}
const sources = {}, records = {}, localFiles = {}
const item = { id: station.id, title: station.title, kind: 'station', station }

/** Save exact local bytes under their content digest. Candidate metadata never
 * replaces the public URL or provider object, and every fixture URL must be
 * resolved by this dictionary. */
async function store(bytes, extension, url) {
  const sha256 = digest(bytes)
  const file = sha256 + '.' + extension
  if (!localFiles[file]) {
    await writeFile(join(directory, file), bytes, { flag: 'wx' })
    localFiles[file] = true
  }
  const record = { file, bytes: bytes.length, sha256 }
  if (url) records[url] = record
  return record
}

// Source reads are bounded by the exact frozen manifest's sample list. Keep
// the licensed replacement provenance and verify the recorded byte length.
for (const asset of manifest.selectedAssets) {
  const url = mediaUrl(asset.publicUrl)
  assert.equal(new URL(url).pathname.startsWith(`/atmosphere/generative-fm/${piece}/samples/`), true)
  let bytes
  if (prior) {
    const record = prior.provenance.sources[asset.publicUrl]
    assert.ok(record && record.file === basename(record.file))
    bytes = await readFile(join(dirname(priorFixtureFile), record.file))
    assert.equal(digest(bytes), record.sha256)
  } else {
    const response = await fetch(url, { signal: AbortSignal.timeout(30_000), redirect: 'error' })
    assert.ok(response.ok, `Public source read failed for ${url}`)
    bytes = Buffer.from(await response.arrayBuffer())
  }
  assert.equal(bytes.length, asset.sizeBytes)
  const record = await store(bytes, 'source.wav', url)
  sources[asset.publicUrl] = { ...record, url, local: '/source/' + record.file, sourceRelativePath: asset.sourceRelativePath }
}
await writeFile(join(directory, 'sources.json'), JSON.stringify({ indexSha256: digest(recordedIndex), manifestSha256: digest(recordedManifest), sources }, null, 2), { flag: 'wx' })
const sourcePath = url => {
  assert.ok(sources[url], 'Index URL is absent from the verified source manifest')
  return sources[url].local
}

const descriptors = []
let direct = []
if (recipe) {
  const plan = buildPriorityStageDescriptors(recipe, index, station.runtime.sampleNameGroups, sourcePath, seed)
  descriptors.push(...plan.descriptors)
  direct = plan.direct
  // Each exact recipe group is checked once against a real pinned utility
  // invocation with the same seed and role before sealing candidate metadata.
  for (const group of new Set(plan.descriptors.map(descriptor => descriptor.group))) {
    descriptors.push({ ...plan.descriptors.find(descriptor => descriptor.group === group), referenceOnly: 'pinned-single-role' })
  }
} else if (piece === 'animalia-chordata') {
  const ordered = index.whales
  assert.ok(Array.isArray(ordered) && ordered.length > 1)
  // Preserve the original source order and appended reversed first recording
  // for the complete staged arrays, even though the current score selects 0.
  for (const [key, wet] of [['dryer', .5], ['wetter', .9]]) {
    const group = piece + '__whales-' + key
    for (const [ordinal, url] of [...ordered, ordered[0]].entries()) descriptors.push({
      group, ordinal, source: sourcePath(url), reverse: ordinal === ordered.length,
      decay: 30, wet, shortSourceTail: true, minimumRenderDuration: values['animalia-source-aligned'] ? 12.3 : 9.3,
      prependSeconds: values['animalia-source-aligned'] ? 3 : 0, seed: seed + ordinal + (wet === .9 ? 100 : 0),
    })
    descriptors.push({ group, ordinal: 0, source: sourcePath(ordered[0]), referenceOnly: 'original-no-tail',
      decay: 30, wet, shortSourceTail: false, seed: seed + (wet === .9 ? 100 : 0) })
  }
} else {
  const chorus = 'sso-chorus-female', trumpet = 'vsco2-trumpet-sus-mf'
  for (const [name, notes] of [[chorus, ['C5', 'D5', 'E5', 'F5', 'G5', 'A5', 'C6']], [trumpet, ['C3', 'E3', 'G3']]]) {
    const notesToSource = Object.fromEntries(Object.entries(index[name]).map(([note, url]) => [note, sourcePath(url)]))
    for (const [ordinal, note] of notes.entries()) descriptors.push({ group: piece + '__' + name,
      note, sources: notesToSource, decay: 15, seed: seed + ordinal + (name === trumpet ? 100 : 0) })
  }
  // Compare a previously present exact-note render with the unchanged old
  // utility's rate-default semantics, under an identical seed.
  for (const exact of descriptors.filter(descriptor => descriptor.group.endsWith(chorus) && Object.hasOwn(descriptor.sources, descriptor.note))) {
    descriptors.push({ ...exact, referenceOnly: 'original-exact-note', originalExactNote: true })
  }
}
const results = []
const stageIndexes = Object.fromEntries(formats.map(format => [format.id, {}]))
const directMetadata = {}
if (direct.length) {
  // Source-only instruments remain exact original bytes in every format;
  // rendered preparation must not introduce an extra lossy generation.
  const canonicalCollection = collection => Array.isArray(collection) ? collection.map(mediaUrl)
    : Object.fromEntries(Object.entries(collection).map(([note, url]) => [note, mediaUrl(url)]))
  for (const name of direct) stageIndexes.wav[name] = canonicalCollection(index[name])
  for (const format of WEB_AUDIO_SIDECAR_FORMATS) {
    const indexBytes = await readFile(join(metadata, `${piece}-${format.id}-sampleIndexes.json`))
    const manifestBytes = await readFile(join(metadata, `${piece}-${format.id}-downloadManifests.json`))
    const plan = selectDirectStageAssets(direct, index, manifest, JSON.parse(indexBytes), JSON.parse(manifestBytes))
    directMetadata[format.id] = { indexSha256: digest(indexBytes), manifestSha256: digest(manifestBytes), files: {} }
    for (const asset of plan.assets) {
      const url = mediaUrl(asset.url)
      assert.ok(new URL(url).pathname.startsWith(`/atmosphere/generative-fm/${piece}/web/${format.id}/`))
      const response = await fetch(url, { signal: AbortSignal.timeout(30_000), redirect: 'error' })
      assert.ok(response.ok, `Direct variant source read failed for ${url}`)
      const bytes = Buffer.from(await response.arrayBuffer())
      assert.equal(bytes.length, asset.bytes)
      directMetadata[format.id].files[url] = await store(bytes, format.extension, url)
    }
    for (const name of direct) stageIndexes[format.id][name] = canonicalCollection(plan.index[name])
  }
}
const prefixIdentity = recipe ? { sources, descriptors, directMetadata } : { sources, descriptors }
const prefix = `https://media.atmoshaper.com/atmosphere/generative-fm/${piece}/local-render-${digest(Buffer.from(JSON.stringify(prefixIdentity))).slice(0, 16)}/`
let browserVersion
await withToneFixture(new URL('./render-sample-page.js', import.meta.url), async (browser, newPage) => {
  browserVersion = browser.version()
  for (const descriptor of descriptors) {
    let master
    const page = await newPage(async (route, origin) => {
      const url = new URL(route.request().url())
      if (url.pathname === '/float-master' && route.request().method() === 'POST') {
        assert.equal(master, undefined, 'Unexpected second Float32 output')
        master = await store(route.request().postDataBuffer(), 'float.wav')
        return route.fulfill({ status: 200 })
      }
      const file = basename(url.pathname)
      if (url.origin === origin && localFiles[file] && route.request().method() === 'GET') {
        return route.fulfill({ contentType: 'application/octet-stream', path: join(directory, file) })
      }
      return route.abort()
    })
    try {
      const detail = await page.evaluate(descriptor => window.renderStationAsset(descriptor), descriptor)
      assert.ok(master && detail.result.nonFinite === 0)
      assert.equal(detail.result.sampleRate, 44100)
      assert.equal(master.bytes, 44 + 4 * detail.result.frames * detail.result.channels)
      const receipt = { ...descriptor, ...detail, master }
      if (prior && !descriptor.referenceOnly) {
        const original = prior.results.find(row => !row.referenceOnly && row.group === descriptor.group && row.ordinal === descriptor.ordinal && row.note === descriptor.note)
        assert.ok(original)
        const full = await readFile(join(dirname(priorFixtureFile), original.master.file))
        assert.equal(digest(full), original.master.sha256)
        const shortened = await readFile(join(directory, master.file))
        if (descriptor.prependSeconds && detail.sourceStats.duration <= 3) {
          const sampleOffset = Math.round(descriptor.prependSeconds * detail.result.sampleRate) * detail.result.channels
          receipt.priorShiftComparison = { previousMaster: original.master.sha256, sourceOffsetSeconds: descriptor.prependSeconds,
            ...compareShiftedFloatWave(full, shortened, sampleOffset) }
        } else {
          assert.ok(shortened.length <= full.length)
          assert.deepEqual(full.subarray(44, shortened.length), shortened.subarray(44), 'Direct render changed the retained Float32 prefix')
          const removedPeak = shortened.length === full.length ? 0 : Math.max(0, ...original.result.peakEnvelope100ms.slice(Math.floor(detail.result.duration * 10)))
          assert.ok(removedPeak < 1e-7, 'Removed PCM includes audible decay')
          receipt.priorPrefixComparison = { previousMaster: original.master.sha256, exact: true, removedFrames: original.result.frames - detail.result.frames, removedPeak }
        }
      }
      if (!descriptor.referenceOnly) {
        const variants = {}
        const outputs = {}
        for (const format of formats) {
          let candidate = master
          if (format.id !== 'wav') {
            // Encoder gets the identical Float32 master, without normalization.
            const encoded = `${master.sha256}.${format.extension}`
            execFileSync(ffmpeg, ['-nostdin', '-hide_banner', '-loglevel', 'error', '-y', '-i', join(directory, master.file), ...format.ffmpegOutputArgs, join(directory, encoded)])
            candidate = await store(await readFile(join(directory, encoded)), format.extension)
          }
          const role = descriptor.note ?? String(descriptor.ordinal)
          const url = prefix + format.id + '/' + descriptor.group + '/' + role + '-' + candidate.sha256.slice(0, 16) + '.' + format.extension
          records[url] = candidate
          outputs[format.id] = { ...candidate, url }
          variants[format.id] = '/candidate/' + candidate.file
          const group = stageIndexes[format.id][descriptor.group] ??= descriptor.note ? {} : []
          group[role] = url
        }
        receipt.encoded = outputs
        receipt.decodedComparison = await page.evaluate(({ master, variants }) => window.compareStationAsset(master, variants), { master: '/candidate/' + master.file, variants })
        for (const comparison of Object.values(receipt.decodedComparison)) assert.equal(comparison.nonFinite, 0)
        assert.equal(receipt.decodedComparison.wav.peakError, 0)
      }
      if (descriptor.referenceOnly === 'original-exact-note') {
        const rendered = results.find(row => !row.referenceOnly && row.group === descriptor.group && row.note === descriptor.note)
        assert.equal(master.sha256, rendered.master.sha256, 'Original exact-note rendering changed')
      }
      if (descriptor.referenceOnly === 'pinned-single-role') {
        const rendered = results.find(row => !row.referenceOnly && row.group === descriptor.group && row.note === descriptor.note && row.ordinal === descriptor.ordinal)
        const prepared = await readFile(join(directory, rendered.master.file))
        const repeated = await readFile(join(directory, master.file))
        assert.equal(digest(prepared), rendered.master.sha256)
        assert.equal(digest(repeated), master.sha256)
        receipt.pinnedReferenceComparison = { preparedSha256: rendered.master.sha256, repeatedSha256: master.sha256,
          ...comparePinnedRecipeMaster(prepared, repeated, descriptor.effect.type) }
      }
      results.push(receipt)
      await writeFile(join(directory, 'render-progress.json'), JSON.stringify({ completed: results.length, total: descriptors.length, results }, null, 2))
      console.log(JSON.stringify({ group: descriptor.group, role: descriptor.note ?? descriptor.ordinal, reference: descriptor.referenceOnly ?? false,
        sourceSeconds: detail.sourceStats.duration, renderedSeconds: detail.result.duration, peak: detail.result.peak, master: master.sha256 }))
    } finally { await page.close() }
  }
})
const references = {}
for (const format of formats) {
  const stageIndex = assertGenerativeFmSampleIndex(stageIndexes[format.id], station.runtime.sampleNameGroups)
  const urls = Object.values(stageIndex).flatMap(collection => Object.values(collection))
  const assets = [...new Set(urls)].map(publicUrl => ({ publicUrl, sizeBytes: records[publicUrl].bytes, sha256: records[publicUrl].sha256 }))
  const reference = { revision: 1,
    sampleIndex: { url: prefix + format.id + '/sample-index.json' },
    manifest: { url: prefix + format.id + '/manifest.json' },
  }
  reference.sampleIndex.sha256 = (await store(Buffer.from(JSON.stringify(stageIndex)), 'json', reference.sampleIndex.url)).sha256
  reference.manifest.sha256 = (await store(Buffer.from(JSON.stringify({ assets })), 'json', reference.manifest.url)).sha256
  references[format.id] = reference
}

// Test the ordinary optional-pack contract against exact staged bytes only.
const successor = { ...item, station: { ...station, runtime: { ...station.runtime, optimizedOfflineMedia: references.opus } } }
const optimized = await downloadOfflinePack(successor, { async put() {} }, { optimized: true,
  fetchImpl: async url => {
    const record = records[url]
    assert.ok(record, `Unexpected fixture URL ${url}`)
    const bytes = await readFile(join(directory, record.file))
    assert.equal(digest(bytes), record.sha256)
    return new Response(bytes)
  },
})
const fixture = { stationId: item.id, reference: references.opus, references, records,
  optimized: { bytes: optimized.bytes, revision: optimized.revision, files: optimized.files.map(({ url, bytes, sha256 }) => ({ url, bytes, sha256 })) },
  provenance: { sourceRevision: execFileSync('git', ['rev-parse', 'HEAD'], { encoding: 'utf8' }).trim(), browserVersion,
    sampleRate: 44100, rng: 'mulberry32 per render', seed, packageLockSha256: digest(await readFile('package-lock.json')),
    sourceIndexSha256: digest(recordedIndex), sourceManifestSha256: digest(recordedManifest), sources,
    sourceFixtureSha256: priorFixtureBytes ? digest(priorFixtureBytes) : null,
    ...(recipe ? { recipeSha256: digest(recipeBytes), directMetadata } : {}),
    toolSha256: Object.fromEntries(await Promise.all(['stage-priority-samples.mjs', 'render-sample-page.js', 'tone-fixture.mjs', 'staged-pcm-comparison.mjs', ...(recipe ? ['priority-stage-recipe.mjs'] : [])].map(async name => [name, digest(await readFile(new URL(name, import.meta.url)))]))),
    ffmpeg: ffmpegVersion }, results }
await writeFile(join(directory, 'fixture.json'), JSON.stringify(fixture, null, 2) + '\n', { flag: 'wx' })
console.log(JSON.stringify({ station: item.id, renderedSamples: results.filter(result => !result.referenceOnly).length, optimizedBytes: optimized.bytes, fixture: join(directory, 'fixture.json') }))
