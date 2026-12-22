import assert from 'node:assert/strict'
import { withToneFixture } from './tone-fixture.mjs'

await withToneFixture(new URL('./rank-292-regression-page.js', import.meta.url), async (_browser, newPage) => {
  for (const distribution of ['esm', 'cjs']) {
    const spring = await newPage()
    try {
      const traces = await spring.evaluate(distribution => window.springAgainTrace(distribution), distribution)
      console.log(JSON.stringify({ distribution, station: 'spring-again', traces }))
    } finally { await spring.close() }
    for (const seconds of [0.803, 20]) {
      const stream = await newPage()
      try {
        const trace = await stream.evaluate(options => window.streamStirTrace(options), { distribution, seconds })
        assert.equal(trace.starts.length, 2)
        console.log(JSON.stringify({ distribution, station: 'stream-of-consciousness', ...trace }))
      } finally { await stream.close() }
    }
  }
})
