import assert from 'node:assert/strict'
import { test } from 'node:test'
import { compareShiftedFloatWave } from '../scripts/music-performance/staged-pcm-comparison.mjs'

function pcm(values) {
  const bytes = Buffer.alloc(44 + values.length * 4)
  values.forEach((value, i) => bytes.writeFloatLE(value, 44 + i * 4))
  return bytes
}

test('a gain-scaled response fails despite perfect correlation', () => {
  const original = pcm([.1, -.4, .3, -.6])
  const aligned = pcm([0, 0, .1, -.4, .3, -.6])
  assert.deepEqual(compareShiftedFloatWave(original, aligned, 2), { preSourcePeak: 0, maxError: 0, rmsError: 0, correlation: 1 })
  assert.throws(() => compareShiftedFloatWave(original, pcm([0, 0, .05, -.2, .15, -.3]), 2), /changed the exact Reverb response/)
  assert.throws(() => compareShiftedFloatWave(original, pcm([0, .0001, .1, -.4, .3, -.6]), 2), /changed the exact Reverb response/)
})
