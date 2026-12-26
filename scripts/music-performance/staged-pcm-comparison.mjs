import assert from 'node:assert/strict'

/** Compare an exact Float32 WAV with its time-shifted counterpart. A
 * correlation score alone is insensitive to gain, so the absolute PCM error
 * and pre-source silence are also required. */
export function compareShiftedFloatWave(original, shifted, sampleOffset) {
  assert.ok(Number.isSafeInteger(sampleOffset) && sampleOffset > 0)
  assert.ok(original.length > 44 && (original.length - 44) % 4 === 0)
  assert.equal(shifted.length, original.length + sampleOffset * 4)
  let preSourcePeak = 0, maxError = 0, sumError = 0, power = 0, candidatePower = 0, cross = 0
  for (let i = 0; i < sampleOffset; i++) preSourcePeak = Math.max(preSourcePeak, Math.abs(shifted.readFloatLE(44 + i * 4)))
  const count = (original.length - 44) / 4
  for (let i = 0; i < count; i++) {
    const x = original.readFloatLE(44 + i * 4), y = shifted.readFloatLE(44 + (i + sampleOffset) * 4)
    const error = Math.abs(x - y)
    maxError = Math.max(maxError, error)
    sumError += error * error
    power += x * x
    candidatePower += y * y
    cross += x * y
  }
  const comparison = { preSourcePeak, maxError, rmsError: Math.sqrt(sumError / count), correlation: cross / Math.sqrt(power * candidatePower) }
  assert.ok(preSourcePeak < 1e-6 && maxError < 1e-6 && comparison.correlation > .999, 'Source alignment changed the exact Reverb response unexpectedly')
  return comparison
}
