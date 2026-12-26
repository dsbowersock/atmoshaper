import assert from 'node:assert/strict'
import { parseArgs } from 'node:util'
import { withToneFixture } from './tone-fixture.mjs'

const { values } = parseArgs({ options: { station: { type: 'string', default: 'gamma' } } })
assert.ok(['gamma', 'awash'].includes(values.station))
await withToneFixture(new URL('./rank-293-regression-page.js', import.meta.url), async (_browser, newPage) => {
  for (const distribution of ['esm', 'cjs']) {
    if (values.station === 'awash') {
      for (let repeat = 0; repeat < 2; repeat++) {
        const page = await newPage()
        try {
          const result = await page.evaluate(distribution => window.awashConstructorProbe(distribution), distribution)
          console.log(JSON.stringify({ distribution, station: 'awash', repeat, ...result }))
          assert.equal(result.generationCount, 11)
          assert.equal(result.saved.length, 11)
          assert.ok(result.saved.every(role => role.nonFinite === 0 && role.peak > 0.0001 && role.energy > 0))
        } finally { await page.close() }
      }
      continue
    }
    const results = []
    for (const projected of [false, true]) {
      const page = await newPage()
      try {
        const result = await page.evaluate(options => window.gammaOrdinalRegression(options), { distribution, projected })
        results.push(result)
        console.log(JSON.stringify({ distribution, station: '420hz-gamma-waves-for-big-brain', projected, ...result }))
      } finally { await page.close() }
    }
    const [baseline, candidate] = results
    assert.deepEqual(baseline.requests.filter(url => url.startsWith('wave-')), Array.from({ length: 7 }, (_, i) => `wave-${i}`))
    assert.deepEqual(candidate.requests.filter(url => url.startsWith('wave-')), ['wave-0'])
    assert.deepEqual(candidate.requests.filter(url => !url.startsWith('wave-')), baseline.requests.filter(url => !url.startsWith('wave-')))
    assert.deepEqual(candidate.attacks, baseline.attacks)
    assert.deepEqual(candidate.attacks, Array.from({ length: 2 }, () => ({ time: '+1', offset: 0, duration: 11, rate: .5, fadeIn: 5, fadeOut: 5, sampleSeconds: 8 })))
    assert.deepEqual(candidate.recurrences, ['+11', '+11'])
    assert.deepEqual(candidate.recurrences, baseline.recurrences)
    assert.deepEqual(candidate.pcmDigests, baseline.pcmDigests)
    assert.equal(new Set(candidate.pcmDigests).size, 1)
    assert.equal(candidate.packWaveCount, 7)
    assert.equal(baseline.packWaveCount, 7)
  }
})
