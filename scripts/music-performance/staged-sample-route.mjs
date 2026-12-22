import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { readFile } from 'node:fs/promises'
import { basename, dirname, join, resolve } from 'node:path'
import { mediaUrl } from '../../lib/offline-media.js'

const hash = bytes => createHash('sha256').update(bytes).digest('hex')
const contentTypes = { 'wav': 'audio/wav', 'ogg': 'audio/ogg', 'm4a': 'audio/mp4', 'mp3': 'audio/mpeg', 'json': 'application/json' }

/** Prepare a route for a single selected station's exact immutable local
 * assets. No request can fetch a staged URL upstream. Validate every file's
 * digest and size before sending its bytes to the actual Music runtime. */
export async function readStagedSampleFixture(filename, station) {
  const location = resolve(filename)
  const directory = dirname(location)
  const raw = await readFile(location)
  const fixture = JSON.parse(raw)
  assert.equal(fixture.stationId, station.id, 'Staged fixture station mismatch')
  const metadataAliases = new Map()
  const prefix = `/atmosphere/generative-fm/${station.pieceId}/`
  for (const [format, url] of Object.entries(station.sampleIndexes)) {
    const reference = fixture.references[format]?.sampleIndex
    assert.ok(reference && fixture.records[reference.url], `Missing staged ${format} index`)
    assert.equal(fixture.records[reference.url].sha256, reference.sha256)
    metadataAliases.set(mediaUrl(url), reference.url)
  }
  function matches(url) {
    return ['media.atmoshaper.com', 'media.massagelab.app'].includes(url.hostname) && url.pathname.startsWith(prefix)
  }
  return {
    sha256: hash(raw),
    async install(page) {
      const delivered = []
      await page.route(matches, async route => {
        let requestUrl
        try {
          requestUrl = mediaUrl(route.request().url())
          const url = metadataAliases.get(requestUrl) ?? requestUrl
          const record = fixture.records[url]
          assert.ok(record && url.includes('/local-render-'), 'Unexpected selected-station fixture request')
          assert.equal(record.file, basename(record.file))
          const bytes = await readFile(join(directory, record.file))
          assert.equal(bytes.length, record.bytes)
          assert.equal(hash(bytes), record.sha256)
          const contentType = contentTypes[url.split('.').at(-1)]
          assert.ok(contentType, 'Unknown fixture format')
          delivered.push({ request: requestUrl, fixtureUrl: url, sha256: record.sha256, bytes: bytes.length })
          await route.fulfill({ status: 200, contentType, body: bytes, headers: { 'Access-Control-Allow-Origin': '*', 'Cache-Control': 'public, max-age=31536000, immutable' } })
        } catch (error) {
          delivered.push({ request: requestUrl, error: String(error) })
          await route.abort()
        }
      })
      return delivered
    },
  }
}
