import assert from 'node:assert/strict'
import { withToneFixture } from './tone-fixture.mjs'

await withToneFixture(new URL('./priority-regression-page.js', import.meta.url), async (_browser, newPage) => {
  for (const distribution of ['esm', 'cjs']) {
    const page = await newPage()
    try {
      const result = await page.evaluate(distribution => window.pinwheelsRegression(distribution), distribution)
      assert.ok(result.noteCount >= 800)
      assert.ok(result.elapsed > 1800, 'successor branches must span at least a 30-minute session')
      assert.ok(result.octaves.length >= 2)
      console.log(JSON.stringify({ distribution, station: 'pinwheels', ...result }))
      const aboveRain = await page.evaluate(distribution => window.aboveRainRegression(distribution), distribution)
      assert.deepEqual(aboveRain.keys, ['A5', 'C5', 'C6', 'D5', 'E5', 'F5', 'G5'])
      assert.ok(aboveRain.durations.F5 < 2 && aboveRain.durations.A5 < 2)
      console.log(JSON.stringify({ distribution, station: 'above-the-rain', ...aboveRain }))
      for (const mode of ['source', 'pair', 'partial', 'invalidRecover', 'invalidMissing', 'emptyRecover', 'emptyMissing', 'atOffset', 'offsetValid', 'longSource']) {
        const animalia = await page.evaluate(({ distribution, mode }) => window.animaliaRegression(distribution, mode), { distribution, mode })
        console.log(JSON.stringify({ distribution, station: 'animalia-chordata', mode, ...animalia }))
        if (mode === 'invalidMissing' || mode === 'emptyMissing') {
          assert.match(animalia.error, /valid rendered pair or its whale source/)
          continue
        }
        assert.equal(animalia.starts.filter(row => row.offset === 3).length, 6)
        assert.ok(animalia.delays.every(delay => delay > 0))
        const starts = animalia.starts.filter(row => row.offset === 3)
        if (['source', 'invalidRecover', 'emptyRecover', 'atOffset'].includes(mode)) {
          assert.ok(animalia.delays.every(delay => delay >= 10.99))
          assert.ok(starts.every(row => Math.abs(row.bufferDuration - 12.3) < 1 / 44100 && row.preOffsetPeak < 1e-6 && row.afterOffsetPeak > 1e-4))
        }
        if (mode === 'offsetValid' || mode === 'longSource') {
          const expectedDuration = mode === 'offsetValid' ? 9.3 : 9
          assert.ok(starts.every(row => Math.abs(row.bufferDuration - expectedDuration) < 1 / 44100 && row.preOffsetPeak > 1e-4))
        }
        assert.ok(animalia.requests.every(url => url.endsWith('-first')))
        assert.equal(animalia.requests.includes('source-first'), mode !== 'pair')
      }
    } finally { await page.close() }
  }
})
