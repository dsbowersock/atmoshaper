import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { basename, dirname, join, resolve } from 'node:path'
import { parseArgs } from 'node:util'
import { downloadOfflinePack } from '../../lib/offline-media.js'
import { getPlayableAtmosphereStations } from '../../lib/atmosphere/stations.js'

const { values } = parseArgs({ options: { fixture: { type: 'string' }, output: { type: 'string' }, 'legacy-fixture': { type: 'string' } } })
assert.ok(values.fixture && values.output, 'Supply a completed rendered fixture and a new local directory')
const input = resolve(values.fixture), directory = resolve(values.output)
const bytes = await readFile(input), staged = JSON.parse(bytes)
const digest = bytes => createHash('sha256').update(bytes).digest('hex')
const station = getPlayableAtmosphereStations().find(station => station.id === staged.stationId)
assert.ok(station && staged.reference.revision === 1)
const item = { id: station.id, title: station.title, kind: 'station', station }
const legacyFixturePath = values['legacy-fixture'] ? resolve(values['legacy-fixture']) : null
const legacyFixture = legacyFixturePath ? JSON.parse(await readFile(legacyFixturePath)) : null
if (legacyFixture) assert.equal(legacyFixture.stationId, staged.stationId)

await mkdir(directory, { recursive: false })
const records = {}, references = {}, placed = new Set()
async function store(url, bytes) {
  const sha256 = digest(bytes), file = sha256 + '.bin'
  if (!placed.has(file)) {
    await writeFile(join(directory, file), bytes, { flag: 'wx' })
    placed.add(file)
  }
  records[url] = { file, bytes: bytes.length, sha256 }
  return sha256
}
async function load(url) {
  const record = staged.records[url]
  assert.ok(record && record.file === basename(record.file))
  const bytes = await readFile(join(dirname(input), record.file))
  assert.equal(bytes.length, record.bytes)
  assert.equal(digest(bytes), record.sha256)
  return bytes
}
function summary(pack) {
  return { version: pack.version, bytes: pack.bytes, revision: pack.revision, mediaRevision: pack.mediaRevision ?? null,
    optimizedRevision: pack.optimizedRevision ?? null, files: pack.files.map(({ url, bytes, sha256 }) => ({ url, bytes, sha256 })) }
}

// Seal every delivery path with the full content hash. Re-rendering with a
// different browser or encoder can never silently replace immutable metadata.
for (const [format, reference] of Object.entries(staged.references)) {
  const priorIndex = JSON.parse(await load(reference.sampleIndex.url))
  const prefix = new URL('.', reference.sampleIndex.url).href
  async function relocate(url) {
    const bytes = await load(url)
    const name = basename(new URL(url).pathname).replace(/-[a-f0-9]{16}(?=\.)/, '')
    const next = prefix + digest(bytes) + '/' + name
    await store(next, bytes)
    return next
  }
  const index = {}
  for (const [group, collection] of Object.entries(priorIndex)) {
    if (Array.isArray(collection)) {
      index[group] = []
      for (const url of collection) index[group].push(await relocate(url))
    } else {
      index[group] = {}
      for (const [note, url] of Object.entries(collection)) index[group][note] = await relocate(url)
    }
  }
  const assets = [...new Set(Object.values(index).flatMap(collection => Object.values(collection)))].map(publicUrl => ({ publicUrl, sizeBytes: records[publicUrl].bytes, sha256: records[publicUrl].sha256 }))
  const indexBytes = Buffer.from(JSON.stringify(index)), manifestBytes = Buffer.from(JSON.stringify({ assets }))
  const sampleIndex = { url: prefix + digest(indexBytes) + '/sample-index.json', sha256: digest(indexBytes) }
  const manifest = { url: prefix + digest(manifestBytes) + '/manifest.json', sha256: digest(manifestBytes) }
  await store(sampleIndex.url, indexBytes)
  await store(manifest.url, manifestBytes)
  references[format] = { revision: reference.revision, sampleIndex, manifest }
}

// Seed the exact old public pack contract from verified local bytes. Reads are
// confined by the existing catalog allowlist and pack size limits.
const legacy = await downloadOfflinePack(item, { async put() {} }, { fetchImpl: async (url, init) => {
  let bytes
  if (legacyFixture) {
    const record = legacyFixture.records[url]
    assert.ok(record && record.file === basename(record.file))
    bytes = await readFile(join(dirname(legacyFixturePath), record.file))
    assert.equal(digest(bytes), record.sha256)
  } else {
    const response = await fetch(url, { ...init, signal: AbortSignal.timeout(30_000), redirect: 'error' })
    assert.ok(response.ok, `Public source read failed for ${url}`)
    bytes = Buffer.from(await response.arrayBuffer())
  }
  await store(url, bytes)
  return new Response(bytes)
} })
if (legacyFixture) assert.deepEqual(summary(legacy), legacyFixture.legacy)
const optimizedStation = { ...item, station: { ...station, runtime: { ...station.runtime, optimizedOfflineMedia: references.opus } } }
const optimized = await downloadOfflinePack(optimizedStation, { async put() {} }, { optimized: true,
  fetchImpl: async url => {
    const record = records[url]
    assert.ok(record, 'Unrecognized candidate fixture URL')
    const data = await readFile(join(directory, record.file))
    assert.equal(digest(data), record.sha256)
    return new Response(data)
  },
})
await writeFile(join(directory, 'fixture.json'), JSON.stringify({ stationId: staged.stationId, stageInputSha256: digest(bytes), reference: references.opus,
  references, records, legacy: summary(legacy), optimized: summary(optimized), preparationProvenance: staged.provenance }, null, 2) + '\n', { flag: 'wx' })
console.log(JSON.stringify({ stationId: staged.stationId, legacyBytes: legacy.bytes, optimizedBytes: optimized.bytes, reference: references.opus }))
