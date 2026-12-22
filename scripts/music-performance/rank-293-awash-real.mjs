import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { basename, join, resolve } from 'node:path'
import { parseArgs } from 'node:util'
import { withToneFixture } from './tone-fixture.mjs'
import { mediaUrl } from '../../lib/offline-media.js'

const { values } = parseArgs({ options: { metadata: { type: 'string' }, 'source-output': { type: 'string' },
  'source-input': { type: 'string' }, 'expect-ready': { type: 'boolean' }, attempts: { type: 'string', default: '1' } } })
assert.ok(values.metadata && Boolean(values['source-output']) !== Boolean(values['source-input']))
const attempts = Number(values.attempts)
assert.ok(Number.isInteger(attempts) && attempts > 0 && attempts <= 2)
const digest = bytes => createHash('sha256').update(bytes).digest('hex')
const indexBytes = await readFile(join(values.metadata, 'awash-wav-sampleIndexes.json'))
const manifestBytes = await readFile(join(values.metadata, 'awash-wav-downloadManifests.json'))
const sourceIndex = JSON.parse(indexBytes), manifest = JSON.parse(manifestBytes)
const output = resolve(values['source-output'] ?? values['source-input'])
const prior = values['source-input'] ? JSON.parse(await readFile(join(output, 'sources.json'))) : null
if (prior) {
  assert.equal(prior.sourceIndexSha256, digest(indexBytes)); assert.equal(prior.sourceManifestSha256, digest(manifestBytes))
} else await mkdir(output, { recursive: false })
assert.equal(manifest.selectedAssets.length, 11)
const sources = {}, routeBodies = new Map()
for (const asset of manifest.selectedAssets) {
  const url = mediaUrl(asset.publicUrl)
  assert.equal(new URL(url).pathname.startsWith('/atmosphere/generative-fm/awash/samples/'), true)
  let bytes
  if (prior) {
    const old = prior.sources[asset.publicUrl]
    assert.ok(old && old.file === basename(old.file))
    bytes = await readFile(join(output, old.file))
    assert.equal(digest(bytes), old.sha256)
  } else {
    const response = await fetch(url, { signal: AbortSignal.timeout(30000), redirect: 'error' })
    assert.ok(response.ok, `Verified public source read failed: ${url}`)
    bytes = Buffer.from(await response.arrayBuffer())
  }
  assert.equal(bytes.length, asset.sizeBytes)
  const sha256 = digest(bytes), file = sha256 + '.wav', local = '/source/' + file
  if (!prior && !routeBodies.has(local)) await writeFile(join(output, file), bytes, { flag: 'wx' })
  sources[asset.publicUrl] = { file, bytes: bytes.length, sha256, local, sourceRelativePath: asset.sourceRelativePath }
  routeBodies.set(local, bytes)
}
if (!prior) await writeFile(join(output, 'sources.json'), JSON.stringify({ sourceIndexSha256: digest(indexBytes), sourceManifestSha256: digest(manifestBytes), sources }, null, 2) + '\n', { flag: 'wx' })
const localIndex = Object.fromEntries(Object.entries(sourceIndex).map(([name, collection]) => [name,
  Array.isArray(collection) ? collection.map(url => sources[url].local) : Object.fromEntries(Object.entries(collection).map(([key,url]) => [key,sources[url].local]))]))
assert.equal(Object.values(localIndex).flatMap(value => Object.values(value)).length, 11)
const rows = []
await withToneFixture(new URL('./rank-293-awash-real-page.js', import.meta.url), async (browser, newPage) => {
  for (const distribution of ['esm','cjs']) for (let repeat=0; repeat<attempts; repeat++) {
    const page = await newPage((route, origin) => {
      const path = new URL(route.request().url()).pathname
      const body = routeBodies.get(path)
      return body ? route.fulfill({ contentType: 'audio/wav', body }) : route.abort()
    })
    try {
      const detail = await page.evaluate(opts => window.awashRealSourceProof(opts), { distribution, sourceIndex: localIndex, seed: 29103017 })
      const row = { distribution, repeat, source: 'exact frozen original 11 WAVs', browser: browser.version(), ...detail }
      console.log(JSON.stringify(row))
      rows.push(row)
      assert.equal(detail.sourceStats.length, 11)
      assert.ok(detail.sourceStats.every(role => role.nonFinite === 0 && role.peak > .0001 && role.rms > 0))
      assert.equal(detail.generation.length, 11)
      assert.equal(detail.renderStarts.length, 11)
      assert.equal(detail.saved.length, 11)
      assert.ok(detail.generation.every(item => item.decay === 7 && item.preDelay === .01 && item.wet === 1))
      assert.ok(detail.renderStarts.every(item => item.decay === 7 && item.preDelay === .01 && item.wet === 1))
      assert.ok(detail.saved.every(role => role.nonFinite === 0))
      if (values['expect-ready']) {
        assert.ok(detail.renderStarts.every(item => item.impulsePresent && item.impulseDuration >= 7))
        assert.ok(detail.saved.every(role => role.peak > .0001 && role.rms > 0))
      }
    } finally { await page.close() }
  }
})
if (values['expect-ready']) {
  for (const row of rows.slice(1)) {
    assert.deepEqual(row.sourceStats, rows[0].sourceStats)
    assert.deepEqual(row.random, rows[0].random)
    assert.deepEqual(row.saved, rows[0].saved)
  }
}
