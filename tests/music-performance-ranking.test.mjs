import test from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { stationInventory } from '../scripts/music-performance/catalog.mjs'

test('frozen optimization assignments cover each shipped station exactly once', async () => {
  const path = new URL('../docs/qa/music-performance-285-ranking.json', import.meta.url)
  const manifest = JSON.parse(await readFile(path, 'utf8'))
  const catalog = stationInventory()
  const assignments = manifest.stations
  assert.deepEqual(assignments.map(({ rank }) => rank), Array.from({ length: 58 }, (_, index) => index + 1))
  assert.deepEqual(
    assignments.map(({ id, nativeAndroid }) => ({ id, nativeAndroid })).sort((a, b) => a.id.localeCompare(b.id)),
    catalog.map(({ id, nativeAndroid }) => ({ id, nativeAndroid })).sort((a, b) => a.id.localeCompare(b.id)),
  )
  const expectedGroups = [[291, 1, 3], [292, 4, 11], [294, 12, 19], [295, 20, 27],
    [293, 28, 35], [296, 36, 43], [298, 44, 51], [297, 52, 58]]
  for (const [issue, start, end] of expectedGroups) {
    assert.deepEqual(assignments.filter(station => station.optimizationIssue === issue).map(station => station.rank),
      Array.from({ length: end - start + 1 }, (_, index) => start + index))
  }
  assert.deepEqual(assignments.slice(0, 3).map(station => station.id), [
    'generative-fm-animalia-chordata', 'generative-fm-pinwheels', 'generative-fm-above-the-rain',
  ])
  assert.equal(assignments.filter(station => station.hold.firstSignalMs !== null).length, 57)
  assert.ok(assignments.every(station => station.hold.observedWallSeconds >= 1800))
  assert.ok(assignments.every(station => station.cold.attempts === 20 && station.warm.attempts === 20))
  assert.equal(assignments.reduce((total, station) => total + station.cold.observed + station.warm.observed, 0), 2257)
  assert.equal(assignments.reduce((total, station) => total + station.cold.strict + station.warm.strict, 0), 1904)
  assert.equal(assignments.reduce((total, station) => total + station.nativeDefault.requested, 0), 228)
  assert.equal(assignments.reduce((total, station) => total + station.nativeDefault.strictCaptures, 0), 0)
  assert.ok(assignments.every(station => /^[a-f0-9]{64}$/.test(station.hold.receiptSha256)))
})
