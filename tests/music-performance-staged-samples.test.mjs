import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { mkdtemp, rm, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { readStagedSampleFixture } from '../scripts/music-performance/staged-sample-route.mjs'

const digest = bytes => createHash('sha256').update(bytes).digest('hex')

test('staged station requests serve only verified local metadata and samples', async () => {
  const directory = await mkdtemp(join(tmpdir(), 'atmo-stage-route-'))
  try {
    const pieceId = 'animalia-chordata'
    const prefix = `https://media.atmoshaper.com/atmosphere/generative-fm/${pieceId}/`
    const sampleIndex = prefix + 'local-render-test/opus/sample-index.json'
    const sample = prefix + 'local-render-test/opus/first.ogg'
    const originalIndex = prefix.replace('media.atmoshaper.com', 'media.massagelab.app') + 'sample-index.opus.json'
    const metadata = Buffer.from(JSON.stringify({ whales: [sample] }))
    const audio = Buffer.from([0x01, 0x02, 0x03])
    const records = {}
    for (const [url, bytes] of [[sampleIndex, metadata], [sample, audio]]) {
      const sha256 = digest(bytes), file = sha256 + '.bin'
      await writeFile(join(directory, file), bytes)
      records[url] = { file, bytes: bytes.length, sha256 }
    }
    const filename = join(directory, 'fixture.json')
    const fixture = { stationId: 'generative-fm-' + pieceId, records,
      references: { opus: { sampleIndex: { url: sampleIndex, sha256: records[sampleIndex].sha256 } } } }
    await writeFile(filename, JSON.stringify(fixture))
    const state = await readStagedSampleFixture(filename, { id: fixture.stationId, pieceId, sampleIndexes: { opus: originalIndex } })
    let select, handle
    const deliveries = await state.install({ async route(match, handler) { select = match; handle = handler } })
    assert.equal(select(new URL(originalIndex)), true)
    assert.equal(select(new URL('https://media.atmoshaper.com/atmosphere/generative-fm/pinwheels/sample-index.json')), false)
    assert.equal(select(new URL('https://unrelated.org' + new URL(originalIndex).pathname)), false)
    async function request(url) {
      let result
      await handle({ request: () => ({ url: () => url }), async fulfill(response) { result = response }, async abort() { result = 'aborted' } })
      return result
    }
    const indexResponse = await request(originalIndex)
    assert.deepEqual(indexResponse.body, metadata)
    assert.deepEqual((await request(sample)).body, audio)
    assert.equal(await request(prefix + 'unexpected-sample.ogg'), 'aborted')
    await writeFile(join(directory, records[sample].file), Buffer.from([1, 2, 4]))
    assert.equal(await request(sample), 'aborted')
    assert.equal(deliveries.filter(row => row.error).length, 2)
    assert.equal(deliveries.filter(row => row.bytes).reduce((total, row) => total + row.bytes, 0), metadata.length + audio.length)
  } finally { await rm(directory, { recursive: true, force: true }) }
})
