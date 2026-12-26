import assert from 'node:assert/strict'
import { withToneFixture } from './tone-fixture.mjs'

const failures = []
await withToneFixture(new URL('./rank-292-regression-page.js', import.meta.url), async (_browser, newPage) => {
  for (const distribution of ['esm', 'cjs']) {
    const spring = await newPage()
    try {
      const result = await spring.evaluate(distribution => window.springResetResidueRegression(distribution), distribution)
      console.log(JSON.stringify({ distribution, station: 'spring-again', ...result }))
      try {
        assert.equal(result.initial.length, 3)
        assert.ok(result.initial.every(event => event.tick === 0 && event.floatTick === 0))
        assert.equal(result.ticks[0], 0)
        assert.deepEqual(result.invoked.map(event => event.id), result.initial.map(event => event.id))
        assert.ok(result.attacks.length > 0)
        assert.ok(result.peak > 0)
      } catch (error) { failures.push(`${distribution}/spring-reset-residue: ${error.message}`) }
    } finally { await spring.close() }
    const advancing = []
    for (const mode of ['missed', 'future-control', 'candidate']) {
      const nativeSpring = await newPage()
      try {
        const result = await nativeSpring.evaluate(options => window.springNativeAdvancingRegression(options), { distribution, mode })
        advancing.push(result)
        console.log(JSON.stringify({ distribution, station: 'spring-again', nativeAdvancingMode: mode, ...result }))
      } finally { await nativeSpring.close() }
    }
    try {
      const [missed, control, candidate] = advancing
      assert.equal(missed.initial.length, 3)
      assert.ok(missed.initial.every(event => event.tick === missed.previousTick))
      assert.equal(missed.ticks[0], missed.previousTick + 1)
      assert.deepEqual(missed.invoked, [])
      assert.deepEqual(missed.attacks, [])
      assert.equal(missed.peak, 0)
      for (const result of [control, candidate]) {
        assert.equal(result.initial.length, 3)
        assert.ok(result.initial.every(event => event.tick > result.previousTick))
        assert.deepEqual(result.invoked.map(event => event.id), result.initial.map(event => event.id))
        assert.ok(result.attacks.length > 0)
        assert.ok(result.peak > 0)
      }
      assert.deepEqual(candidate.initial.map(event => event.tick - candidate.previousTick),
        control.initial.map(event => event.tick - control.previousTick))
      assert.deepEqual(candidate.attacks, control.attacks)
    } catch (error) { failures.push(`${distribution}/spring-native-advancing: ${error.message}`) }
    const stratospheric = []
    for (const mode of ['missed-control', 'positive-control', 'candidate']) {
      const page = await newPage()
      try {
        const result = await page.evaluate(options => window.stratosphericStoppedResidueRegression(options), { distribution, mode })
        stratospheric.push(result)
        console.log(JSON.stringify({ distribution, station: 'stratospheric', stoppedResidueMode: mode, ...result }))
      } finally { await page.close() }
    }
    try {
      const [missed, positive, candidate] = stratospheric
      const first = result => result.initial.filter(event => Math.abs(event.floatTick) < 1e-9)
      assert.ok([missed, positive, candidate].every(result => result.initial.length === 22 && first(result).length === 2))
      assert.ok(first(missed).every(event => event.tick === -1))
      assert.equal(missed.ticks[0], 0)
      assert.deepEqual(missed.invoked, [])
      assert.deepEqual(missed.starts, [])
      assert.equal(missed.peak, 0)
      for (const result of [positive, candidate]) {
        assert.ok(first(result).every(event => event.tick === 0))
        assert.equal(result.ticks[0], 0)
        assert.deepEqual(result.invoked.map(event => event.id), first(result).map(event => event.id))
        assert.ok(result.starts.length > 0)
        assert.ok(result.peak > 0)
      }
      assert.deepEqual(candidate.initial.map(event => event.tick), positive.initial.map(event => event.tick))
      assert.deepEqual(candidate.draws, positive.draws)
      assert.deepEqual(candidate.starts, positive.starts)
    } catch (error) { failures.push(`${distribution}/stratospheric-stopped-residue: ${error.message}`) }
    for (const mode of ['normal', 'empty', 'singleton']) {
      const page = await newPage()
      try {
        const result = await page.evaluate(options => window.pulseCodeRegression(options), { distribution, mode })
        console.log(JSON.stringify({ distribution, station: 'pulse-code-modulation', ...result }))
        try {
          assert.equal(result.error, undefined)
          assert.ok(result.melodyAttacks.every(note => /^[A-G][#b]?[2-6]$/.test(note)))
          assert.ok(result.successorDelays.length >= 3)
          if (mode === 'empty') assert.deepEqual(result.firstMelodyAttacks, [])
          if (mode === 'singleton') assert.deepEqual(result.firstMelodyAttacks, ['D4', 'D2'])
          if (mode === 'normal') {
            // Exact trace from the unmodified ESM and CJS valid-score reference.
            assert.deepEqual(result.melodyAttacks, ['F#4', 'F#2', 'E4', 'E2', 'F#4', 'F#2', 'E4', 'E2'])
            assert.deepEqual(result.successorDelays, [9, 18, 9])
            assert.equal(result.randomCalls, 140)
          }
        } catch (error) { failures.push(`${distribution}/pulse-code/${mode}: ${error.message}`) }
      } finally { await page.close() }
    }
    const page = await newPage()
    try {
      const result = await page.evaluate(distribution => window.westernMedicineRegression(distribution), distribution)
      console.log(JSON.stringify({ distribution, station: 'western-medicine', ...result }))
      try {
        assert.deepEqual(result.harmonicDirections, [true, false])
        assert.equal(result.unchanged, true)
        assert.equal(result.stable, true)
      } catch (error) { failures.push(`${distribution}/western-medicine: ${error.message}`) }
    } finally { await page.close() }
    const stream = await newPage()
    try {
      const streamResult = await stream.evaluate(distribution => window.streamReverseCleanupRegression(distribution), distribution)
      console.log(JSON.stringify({ distribution, station: 'stream-of-consciousness', ...streamResult }))
      try {
        assert.equal(streamResult.cleanupError, undefined)
        assert.equal(streamResult.staleError, undefined)
        assert.equal(streamResult.starts, 1)
        assert.ok(streamResult.disposals > 0)
      } catch (error) { failures.push(`${distribution}/stream-reverse-cleanup: ${error.message}`) }
    } finally { await stream.close() }
    for (const branch of ['prepared', 'source']) {
      const results = []
      for (const projected of [false, true]) {
        const page = await newPage()
        try {
          const result = await page.evaluate(options => window.streamProjectionRegression(options), { distribution, branch, projected })
          results.push(result)
          console.log(JSON.stringify({ distribution, station: 'stream-of-consciousness', branch, projected, ...result }))
        } finally { await page.close() }
      }
      try {
        const [baseline, candidate] = results
        assert.deepEqual(baseline.requests.filter(url => url.startsWith('stir-')), ['stir-first', 'stir-second', 'stir-third'])
        assert.deepEqual(candidate.requests.filter(url => url.startsWith('stir-')), ['stir-first'])
        assert.deepEqual(candidate.requests.filter(url => !url.startsWith('stir-')), baseline.requests.filter(url => !url.startsWith('stir-')))
        assert.deepEqual(candidate.attack, baseline.attack)
        assert.equal(candidate.recurrence, baseline.recurrence)
        if (branch === 'prepared') assert.equal(candidate.pcmSha256, baseline.pcmSha256)
      } catch (error) { failures.push(`${distribution}/stream-projection/${branch}: ${error.message}`) }
    }
  }
})
assert.deepEqual(failures, [])
