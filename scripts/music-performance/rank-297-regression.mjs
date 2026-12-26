import assert from 'node:assert/strict'
import { parseArgs } from 'node:util'
import { withToneFixture } from './tone-fixture.mjs'

// Explicit historical control so both real distributions are observed rather
// than stopping at the first expected pre-patch assertion.
const { values } = parseArgs({ options: { 'expect-unpatched': { type: 'boolean' } } })
const expectDisposed = !values['expect-unpatched']

await withToneFixture(new URL('./rank-297-regression-page.js', import.meta.url), async (_browser, newPage) => {
  for (const distribution of ['esm', 'cjs']) {
    const page = await newPage()
    try {
      const result = await page.evaluate(distribution => window.dronesOwnershipRegression(distribution), distribution)
      console.log(JSON.stringify({ station: 'drones-2', distribution, expectDisposed, ...result }))
      assert.deepEqual(result.initialNaturallyEnded, [true, false, false, false, false])
      assert.equal(result.before.length, 7)
      assert.ok(result.before.slice(1).every(row => !row.ended && !row.disposed))
      assert.ok(result.after.slice(1).every(row => row.disposed === expectDisposed))
      assert.equal(result.replayStartCount, 12)
      assert.deepEqual(result.replayDisposed, Array(5).fill(expectDisposed))
      assert.ok(result.starts.every(row => row.time === '+1'))
      // D5's nearest provided sample is E5 (the higher note wins a tie).
      const expectedRates = Array(6).fill(0.125).concat([2 ** (-26 / 12)], Array(5).fill(0.125))
      result.starts.forEach((row, index) => assert.ok(Math.abs(row.playbackRate - expectedRates[index]) < 1e-6))
    } finally { await page.close() }
  }
})
