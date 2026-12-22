import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { readFile } from 'node:fs/promises'
import { parseArgs } from 'node:util'
import { withToneFixture } from './tone-fixture.mjs'

const { values } = parseArgs({ options: { station: { type: 'string' }, 'eyes-current': { type: 'string' }, 'eyes-original': { type: 'string' } } })
const stations = ['didgeridoobeats', 'eyes-closed', 'lullaby', 'web-freeverb']
assert.ok(!values.station || stations.includes(values.station), 'Unknown regression station')
const selected = values.station ? [values.station] : stations
const eyesSources = values['eyes-current'] || values['eyes-original'] ? new Map() : null
if (eyesSources) {
  assert.equal(values.station, 'eyes-closed', 'The local media comparison is scoped to Eyes Closed')
  assert.ok(values['eyes-current'] && values['eyes-original'], 'Supply both verified local WAV sources')
  for (const role of ['current', 'original']) {
    const bytes = await readFile(values[`eyes-${role}`])
    const sha256 = createHash('sha256').update(bytes).digest('hex')
    if (role === 'current') {
      assert.equal(bytes.length, 6308586, 'Exact frozen current glissando byte count')
      assert.equal(sha256, '4a01daf355e36fd9d7c070aaccad1622c1734d782a05a61839124e585607680f', 'Exact frozen current glissando checksum')
    } else assert.equal(sha256, '32ff178a12b0d4d127f90ff17ad732ff6cb7682572221dab79ac8cb984a29b0b', 'Verified upstream Git WAV bytes')
    eyesSources.set(`/eyes-${role}.wav`, bytes)
    console.log(JSON.stringify({ station:'eyes-closed', source:role, bytes:bytes.length, sha256 }))
  }
}

await withToneFixture(new URL('./rank-20-27-regression-page.js', import.meta.url), async (_browser, newPage) => {
  const openFixture = () => newPage(eyesSources ? async route => {
    const body = eyesSources.get(new URL(route.request().url()).pathname)
    return body ? route.fulfill({ contentType:'audio/wav', body }) : route.abort()
  } : undefined)
  for (const distribution of ['esm', 'cjs']) {
    for (const station of selected) {
      let page = await openFixture()
      try {
        if (station === 'didgeridoobeats') {
          for (const firstOrdinal of [1, 2]) {
            const result = await page.evaluate(({ distribution, firstOrdinal }) => window.didgeridoobeatsOwnership(distribution, firstOrdinal), { distribution, firstOrdinal })
            console.log(JSON.stringify({ station, distribution, firstOrdinal, ...result }))
            assert.equal(result.attackCount, 2)
            assert.deepEqual(result.stopped, [1], 'Stopping must retire the surviving score-owned voice')
          }
        } else if (station === 'eyes-closed') {
          const cases = eyesSources ? [
            { glissPath:'/eyes-current.wav', singleGlissIndex:false },
            { glissPath:'/eyes-original.wav', singleGlissIndex:false },
            { glissPath:'/eyes-original.wav', singleGlissIndex:true },
          ] : [{ glissPath:undefined, singleGlissIndex:false }]
          for (const { glissPath, singleGlissIndex } of cases) for (const rng of eyesSources ? [0.1, 0.9, 0.999] : [0.1, 0.9]) {
            const result = await page.evaluate(({ distribution, rng, glissPath, singleGlissIndex }) => window.eyesClosedSource(distribution, rng, glissPath, singleGlissIndex), { distribution, rng, glissPath, singleGlissIndex })
            console.log(JSON.stringify({ station, distribution, rng, glissPath, singleGlissIndex, ...result }))
            assert.deepEqual(result.requests.sort(), ['gliss-first', 'piano-c2', 'piano-g2'])
            assert.equal(result.scoreStarts.length, 1)
            assert.equal(result.scoreStarts[0].time, '+1')
            assert.equal(result.scoreStarts[0].offset, rng ** 3 * 120)
            assert.equal(result.scoreStarts[0].duration, rng * 60 + 60)
            const selectedDuration = result.scoreStarts[0].bufferDuration
            const expectedStarts = glissPath ? Number(result.scoreStarts[0].offset < selectedDuration) : Number(rng === 0.1)
            assert.equal(result.nativeStarts.length, expectedStarts)
            // Preserve both piano entry rests and the existing glissando
            // recurrence even when the requested source offset is past EOF.
            assert.deepEqual(result.recurrence, [`+${1 + rng * 60 + 60 - 5}`, `+${rng * 60 + 30}`, `+${rng * 60 + 30}`])
            if (glissPath === '/eyes-original.wav') {
              assert.ok(selectedDuration >= 240.5)
              assert.equal(result.nativeStarts.length, 1, 'Authentic source must span the authored offset range')
              assert.ok(result.sourceWindow.frames > 0 && Number.isFinite(result.sourceWindow.peak), 'Actual original PCM in selected source window')
            }
            if (eyesSources) {
              await page.close()
              page = await openFixture()
            }
          }
        } else if (station === 'lullaby') {
          const result = await page.evaluate(distribution => window.lullabyExplosionDirection(distribution), distribution)
          console.log(JSON.stringify({ station, distribution, ...result }))
          const first = result.renderInputs.find(input => Math.max(input.beginning, input.ending) > 0.09)
          const second = result.renderInputs.find(input => Math.max(input.beginning, input.ending) > 0.035 && Math.max(input.beginning, input.ending) < 0.045)
          assert.equal(result.rawProperty, true)
          assert.ok(first && second, 'Observe both original explosion buffers entering the actual offline render')
          assert.ok(first.beginning > first.ending && second.beginning > second.ending, 'Historical raw-provider render uses the forward sample data despite the raw reverse flag')
          assert.ok(result.firstBeginning > result.firstEnding)
          for (const prepared of [false,true]) {
            const projection = await page.evaluate(({ distribution, prepared }) => window.lullabyOrdinalProjection(distribution, prepared), { distribution, prepared })
            console.log(JSON.stringify({ station, distribution, prepared, ...projection }))
            assert.deepEqual(projection.requests.sort(), ['bird-first','explosion-first','piano-c3'])
            assert.deepEqual(projection.saved.sort(), prepared ? [] : ['lullaby__birds/0','lullaby__explosion/0'])
            assert.deepEqual(projection.starts.map(row => row.bufferDuration), [7,0.5,7,0.5])
            assert.ok(projection.starts.filter(row=>row.bufferDuration===7).every(row=>
              Math.abs(row.rate-.15)<1e-6 && row.args[0]==='+1' && row.args[1]===.5 && Math.abs(row.args[2]-40)<1e-6 && row.args[3]===.33))
            assert.ok(projection.starts.filter(row=>row.bufferDuration===.5).every(row=>Math.abs(row.rate-.1)<1e-6 && row.args.length===0))
            assert.deepEqual(projection.repeats, ['+8.5','+110'])
            const prefix = prepared ? 'lullaby__' : ''
            assert.deepEqual(projection.originalIndex[prefix+'birds'], ['bird-first','bird-unused'])
            assert.deepEqual(projection.originalIndex[prefix+'explosion'], ['explosion-first','explosion-unused'])
          }
        } else if (station === 'web-freeverb' && distribution === 'esm') {
          const result = await page.evaluate(() => window.webFreeverbRegistration())
          console.log(JSON.stringify({ station, ...result }))
          assert.ok(result.urls.length && result.urls.every(url => url.startsWith('blob:')))
          assert.ok(result.peak > 0.0001)
        }
      } finally {
        await page.close()
      }
    }
  }
})
