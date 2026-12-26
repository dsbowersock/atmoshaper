import assert from 'node:assert/strict'
import { test } from 'node:test'
import { compareScore, scoreExcerpt, verifyTrace, verifyDecoded } from '../scripts/music-performance/rank-294-townsend-pcm.mjs'
import { sourceRole } from '../scripts/music-performance/rank-294-townsend-sources.mjs'

// A deliberately short stereo Float32 control with a single over-range sample.
function wave(samples) {
  const bytes = Buffer.alloc(44 + samples.length * 4)
  bytes.write('RIFF')
  bytes.writeUInt32LE(bytes.length - 8, 4)
  bytes.write('WAVEfmt ', 8)
  bytes.writeUInt32LE(16, 16)
  bytes.writeUInt16LE(3, 20)
  bytes.writeUInt16LE(2, 22)
  bytes.writeUInt32LE(44100, 24)
  bytes.writeUInt32LE(352800, 28)
  bytes.writeUInt16LE(8, 32)
  bytes.writeUInt16LE(32, 34)
  bytes.write('data', 36)
  bytes.writeUInt32LE(bytes.length - 44, 40)
  samples.forEach((sample, index) => bytes.writeFloatLE(sample, 44 + index * 4))
  return bytes
}

test('a changed gain and one over-range sample are visible even at perfect correlation', () => {
  const original = wave([0, 0, 0.25, 0, 0, -0.5, 0, 0])
  const louder = wave([0, 0, 0.5, 0, 0, -1, 0, 0])
  const result = compareScore(original, louder)
  assert.equal(result.correlation, 1)
  assert.equal(result.relativeRmsError, 1)
  assert.equal(result.maxError, 0.5)
  assert.equal(result.maxErrorFrame, 2)
  assert.equal(result.maxErrorChannel, 1)
  assert.equal(result.atOrAboveFullScale, 1)
  assert.equal(result.peak, 1)
  assert.equal(compareScore(original, original).rmsError, 0)
  assert.throws(() => compareScore(original, wave([0, 0, 0, 0, 0, NaN, 0, 0])))
  assert.throws(() => compareScore(original, louder.subarray(0, 60)))
})

test('listening excerpts retain the exact stereo samples at the requested score frames', () => {
  const original = wave([0, 0, 0.25, -0.125, 0.5, -0.5, 0, 0])
  assert.deepEqual(scoreExcerpt(original, 1, 2), wave([0.25, -0.125, 0.5, -0.5]))
  assert.throws(() => scoreExcerpt(original, 3, 2))
  assert.throws(() => scoreExcerpt(original, -1, 2))
  assert.throws(() => scoreExcerpt(original, 1.5, 2))
})

test('a copied guitar buffer must match every channel exactly and identify a unique role', () => {
  const buffer = (left, right) => ({
    length: 2, sampleRate: 44100, numberOfChannels: 2,
    getChannelData: channel => Float32Array.from(channel ? right : left),
  })
  const first = buffer([0, 0.25], [0, 0.5])
  const second = buffer([0, 0.25], [0, -0.5])
  const roles = new Map([[first, 'guitar/5'], [second, 'guitar/12']])
  const clone = buffer([0, 0.25], [0, -0.5])
  assert.equal(sourceRole(roles, clone), 'guitar/12')
  assert.throws(() => sourceRole(roles, buffer([0, 0.25], [0, 0.75])))
  roles.set(buffer([0, 0.25], [0, -0.5]), 'guitar/13')
  assert.throws(() => sourceRole(roles, clone))
})

test('a different flute onset or a bypassed limiter invalidates an otherwise matched guitar comparison', () => {
  const path = [
    { name: 'Limiter', threshold: -12 }, { name: 'Gain', gain: 0 }, { name: 'Gain', gain: 2.5 },
    { name: 'Compressor', threshold: -24, ratio: 12 }, { name: 'Destination' },
  ]
  const sourceStarts = ['C3', 'C4', 'G3', 'G4'].map(note => ({ role: 'townsend__vsco2-flute-susvib/' + note, start: 1, gain: 1 }))
  for (const [i, ordinal] of [5, 6, 5].entries()) {
    sourceStarts.push({ role: 'townsend__acoustic-guitar-chords-cmaj/' + ordinal, start: 7 + i * 7, gain: 1 })
  }
  const trace = { path, sourceStarts, schedules: [] }
  verifyTrace(trace, 5, 45, structuredClone(trace))
  const offset = structuredClone(trace)
  offset.sourceStarts[0].start += 0.1
  assert.throws(() => verifyTrace(offset, 5, 45, trace))
  assert.throws(() => verifyTrace({ ...trace, path: path.slice(1) }, 5, 45))
  assert.throws(() => verifyTrace(trace, 12, 45))
})

test('the decoded master matches the staged PCM and repeated codec inputs have identical fingerprints', () => {
  const fingerprints = new Map()
  const master = { role: 'guitar/5', url: '/asset/master', frames: 2, sampleRate: 44100, channels: 2, pcmSha256: 'a'.repeat(64) }
  const expected = { ...master, peak: 1.25, atOrAboveFullScale: 1 }
  verifyDecoded([expected], [master], fingerprints)
  assert.throws(() => verifyDecoded([{ ...expected, pcmSha256: 'b'.repeat(64) }], [master], fingerprints))
  assert.throws(() => verifyDecoded([{ ...expected, peak: 1 }], [master], fingerprints))
  const lossy = { ...expected, url: '/asset/opus' }
  const codec = { ...master, url: lossy.url, pcmSha256: undefined }
  verifyDecoded([lossy], [codec], fingerprints)
  assert.throws(() => verifyDecoded([{ ...lossy, pcmSha256: 'b'.repeat(64) }], [codec], fingerprints))
})
