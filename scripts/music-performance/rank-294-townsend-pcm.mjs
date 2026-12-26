import assert from 'node:assert/strict'

const sampleRate = 44100
const frameBytes = 8
const headerBytes = 44

/** Bind a decoded master to its staged PCM and every repeated decode to
 * the exact prior decode of the same encoded bytes. */
export function verifyDecoded(decoded, expected, fingerprints) {
  assert.equal(decoded.length, expected.length)
  for (const [index, detail] of decoded.entries()) {
    const { pcmSha256, peak, atOrAboveFullScale, ...identity } = detail
    const { pcmSha256: masterHash, ...wanted } = expected[index]
    assert.deepEqual(identity, wanted, 'Changed decoded role, duration or channel count')
    assert.match(pcmSha256, /^[a-f0-9]{64}$/)
    assert.ok(Number.isFinite(peak) && peak > 0)
    assert.ok(Number.isSafeInteger(atOrAboveFullScale) && atOrAboveFullScale >= 0)
    if (masterHash) assert.equal(pcmSha256, masterHash, 'Decoded master differs from staged Float32 bytes')
    if (fingerprints.has(detail.url)) {
      assert.deepEqual(detail, fingerprints.get(detail.url), 'Repeated decode differed from the previous input')
    } else {
      fingerprints.set(detail.url, detail)
    }
  }
}

/** Require the authored graph and the same complete scheduled sequence.
 * Tone can schedule a final attack outside the capture, which proves nothing
 * about audible coverage. Compare it in the trace but exclude it from counts. */
export function verifyTrace(trace, ordinal, seconds, reference) {
  const { path, sourceStarts, schedules } = trace
  assert.deepEqual(path, [
    { name: 'Limiter', threshold: -12 }, { name: 'Gain', gain: 0 }, { name: 'Gain', gain: 2.5 },
    { name: 'Compressor', threshold: -24, ratio: 12 }, { name: 'Destination' },
  ])
  const within = sourceStarts.filter(item => item.start >= 0 && item.start < seconds)
  const guitar = within.filter(item => item.role.startsWith('townsend__acoustic-guitar-chords-cmaj/'))
  assert.ok(guitar.length >= 3, 'Insufficient guitar attacks inside capture')
  assert.equal(guitar[0].role, 'townsend__acoustic-guitar-chords-cmaj/' + ordinal)
  for (const note of ['C3', 'C4', 'G3', 'G4']) {
    assert.ok(within.some(item => item.role === 'townsend__vsco2-flute-susvib/' + note))
  }
  if (reference) {
    assert.deepEqual(sourceStarts, reference.sourceStarts, 'Changed source identity, timing or gain')
    assert.deepEqual(schedules, reference.schedules, 'Changed transport schedule')
  }
  return guitar[0].start
}

/** Require the exact stereo Float32 format produced by the offline score. */
function frames(wave) {
  const bytes = wave.length - headerBytes
  assert.ok(bytes > 0 && bytes % frameBytes === 0)
  assert.equal(wave.toString('ascii', 0, 4), 'RIFF')
  assert.equal(wave.readUInt32LE(4), wave.length - 8)
  assert.equal(wave.toString('ascii', 8, 16), 'WAVEfmt ')
  assert.equal(wave.readUInt32LE(16), 16)
  assert.equal(wave.readUInt16LE(20), 3)
  assert.equal(wave.readUInt16LE(22), 2)
  assert.equal(wave.readUInt32LE(24), sampleRate)
  assert.equal(wave.readUInt32LE(28), sampleRate * frameBytes)
  assert.equal(wave.readUInt16LE(32), frameBytes)
  assert.equal(wave.readUInt16LE(34), 32)
  assert.equal(wave.toString('ascii', 36, 40), 'data')
  assert.equal(wave.readUInt32LE(40), bytes)
  return bytes / frameBytes
}

/** Compare the exact post-compressor PCM without realignment or scaling.
 * The 100 ms window indexes the loudest sustained difference for listening. */
export function compareScore(reference, candidate) {
  const count = frames(reference)
  assert.equal(frames(candidate), count)
  let referencePower = 0, power = 0, cross = 0, errorPower = 0
  let peak = 0, peakFrame = 0, atOrAboveFullScale = 0, maxError = 0, maxErrorFrame = 0, maxErrorChannel = 0
  let hottestWindowError = 0, hottestWindowFrame = 0
  const windowFrames = sampleRate / 10
  for (let start = 0; start < count; start += windowFrames) {
    const end = Math.min(count, start + windowFrames)
    let windowPower = 0
    for (let i = 2 * start; i < 2 * end; i++) {
      const x = reference.readFloatLE(headerBytes + i * 4)
      const y = candidate.readFloatLE(headerBytes + i * 4)
      assert.ok(Number.isFinite(x) && Number.isFinite(y), 'Nonfinite score PCM')
      referencePower += x * x
      power += y * y
      cross += x * y
      const error = Math.abs(x - y)
      windowPower += error * error
      if (error > maxError) {
        maxError = error
        maxErrorFrame = Math.floor(i / 2)
        maxErrorChannel = i % 2
      }
      if (Math.abs(y) > peak) {
        peak = Math.abs(y)
        peakFrame = Math.floor(i / 2)
      }
      if (Math.abs(y) >= 1) atOrAboveFullScale++
    }
    errorPower += windowPower
    const rms = Math.sqrt(windowPower / (2 * (end - start)))
    if (rms > hottestWindowError) {
      hottestWindowError = rms
      hottestWindowFrame = start
    }
  }
  assert.ok(referencePower > 0 && power > 0, 'Silent score PCM')
  return {
    frames: count, sampleRate, channels: 2, peak, peakFrame, atOrAboveFullScale,
    referenceRms: Math.sqrt(referencePower / (2 * count)), rms: Math.sqrt(power / (2 * count)),
    correlation: cross / Math.sqrt(referencePower * power), rmsError: Math.sqrt(errorPower / (2 * count)),
    relativeRmsError: Math.sqrt(errorPower / referencePower), maxError, maxErrorFrame, maxErrorChannel,
    hottestWindowError, hottestWindowFrame,
  }
}

/** Copy the original score frames verbatim, changing only the WAV lengths. */
export function scoreExcerpt(wave, start, count) {
  assert.ok(Number.isSafeInteger(start) && start >= 0)
  assert.ok(Number.isSafeInteger(count) && count > 0 && start + count <= frames(wave))
  const bytes = count * frameBytes
  const offset = headerBytes + start * frameBytes
  const result = Buffer.concat([wave.subarray(0, headerBytes), wave.subarray(offset, offset + bytes)])
  result.writeUInt32LE(result.length - 8, 4)
  result.writeUInt32LE(bytes, 40)
  return result
}
