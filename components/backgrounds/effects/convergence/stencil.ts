export const trailTileWidth = 29
export const trailTileHeight = 20
export const trailShadowInset = 41
export const compactTrailTileSize = 72

const weights = [
  1, 3, 6, 10, 15, 21, 28, 36, 45, 55, 66, 78, 91, 105, 120, 136, 153, 171, 190, 210, 231, 253,
  276, 300, 325, 351, 378, 406, 433, 458, 481, 502, 521, 538, 553, 566, 577, 586, 593, 598, 601, 602,
  601, 598, 593, 586, 577, 566, 553, 538, 521, 502, 481, 458, 433, 406, 378, 351, 325, 300, 276, 253,
  231, 210, 190, 171, 153, 136, 120, 105, 91, 78, 66, 55, 45, 36, 28, 21, 15, 10, 6, 3, 1,
]
const lastTap = weights.length - 1
const sum = 28 * 28 * 29
const normalization = sum * sum
const inverseNormalization = 1 / normalization
const eventOffsets = [0, 28, 29, 56, 57, 85]
const eventFactors = [1, -2, -1, 1, 2, -1]
const outputWidth = trailTileWidth + 2 * trailShadowInset
const outputHeight = trailTileHeight + 2 * trailShadowInset
const padding = 2

type SourceTile = {
  rgba: Uint8ClampedArray
  stride: number
  left: number
  top: number
}

type AtlasTarget = {
  rgba: Uint32Array
  stride: number
  left: number
  top: number
  color: number
}

/**
 * Packs one 41-pixel Canvas shadow into an already-cleared atlas.
 * A zero-size tile contributes no rounded alpha. Null requests the authored
 * renderer because the measured atlas can no longer contain the result.
 */
export function createConvergenceTrailStencil() {
  const horizontalEvents = new Int32Array(trailTileWidth + 85)
  const horizontal = new Int32Array(outputWidth)
  const verticalEvents = new Int32Array(outputWidth * outputHeight)
  const packedTile = new Uint32Array(outputWidth * outputHeight)
  const first = new Int32Array(outputWidth)
  const second = new Float64Array(outputWidth)
  const third = new Float64Array(outputWidth)
  const rowLimits = new Int8Array(trailTileHeight * 2)

  return function pack(source: SourceTile, target: AtlasTarget) {
    let mass = 0
    let minX = trailTileWidth, maxX = -1, minY = trailTileHeight, maxY = -1
    for (let y = 0; y < trailTileHeight; y++) {
      const row = ((source.top + y) * source.stride + source.left) * 4 + 3
      let left = trailTileWidth, right = -1
      for (let x = 0; x < trailTileWidth; x++) {
        const alpha = source.rgba[row + 4 * x]
        if (alpha) {
          mass += alpha
          left = Math.min(left, x)
          right = x
        }
      }
      rowLimits[2 * y] = left
      rowLimits[2 * y + 1] = right
      if (right < 0) continue
      minX = Math.min(minX, left)
      maxX = Math.max(maxX, right)
      minY = Math.min(minY, y)
      maxY = y
    }

    // Nonnegative weights limit every numerator by the tile's alpha mass
    // times the maximum weight on the other axis. The 47% cutoff is below
    // the 48% threshold at which the authored calibration rounds up.
    let skip = 0
    for (; skip <= trailShadowInset && mass * 602 * weights[skip] < .47 * normalization; skip++) {}
    if (skip > trailShadowInset) return { x: 0, y: 0, width: 0, height: 0 }

    const keepLeft = minX + skip, keepRight = maxX + lastTap - skip
    const keepTop = minY + skip, keepBottom = maxY + lastTap - skip
    const keptWidth = keepRight - keepLeft + 1
    verticalEvents.fill(0, 0, (keepBottom - keepTop + 1) * keptWidth)
    first.fill(0)
    second.fill(0)
    third.fill(0)

    for (let y = 0; y < trailTileHeight; y++) {
      const left = rowLimits[2 * y], right = rowLimits[2 * y + 1]
      if (right < 0) continue
      const row = ((source.top + y) * source.stride + source.left) * 4 + 3
      horizontalEvents.fill(0)
      // Three box taps expand to six numerator events. Three cumulative
      // sums reconstruct the exact horizontal convolution from these events.
      for (let x = left; x <= right; x++) {
        const alpha = source.rgba[row + 4 * x]
        horizontalEvents[x] += alpha
        horizontalEvents[x + 28] -= alpha + alpha
        horizontalEvents[x + 29] -= alpha
        horizontalEvents[x + 56] += alpha
        horizontalEvents[x + 57] += alpha + alpha
        horizontalEvents[x + 85] -= alpha
      }
      let current = 0, area = 0, volume = 0
      for (let x = left; x <= right + lastTap; x++) {
        current += horizontalEvents[x]
        area += current
        volume += area
        horizontal[x] = volume
      }

      for (let event = 0; event < eventOffsets.length; event++) {
        const destination = y + eventOffsets[event]
        if (destination > keepBottom) continue
        const begin = Math.max(left, keepLeft)
        const end = Math.min(right + lastTap, keepRight)
        const factor = eventFactors[event]
        if (destination < keepTop) {
          // Seed the three vertical accumulators for pre-viewport events.
          const age = keepTop - destination
          const triangular = age * (age + 1) / 2
          for (let x = begin; x <= end; x++) {
            const contribution = horizontal[x] * factor
            first[x] += contribution
            second[x] += contribution * age
            third[x] += contribution * triangular
          }
        } else {
          const base = (destination - keepTop) * keptWidth - keepLeft
          for (let x = begin; x <= end; x++) verticalEvents[base + x] += horizontal[x] * factor
        }
      }
    }

    let visibleLeft = outputWidth, visibleRight = -1, visibleTop = outputHeight, visibleBottom = -1
    for (let y = keepTop; y <= keepBottom; y++) {
      const offset = (y - keepTop) * keptWidth - keepLeft
      const row = y * outputWidth
      for (let x = keepLeft; x <= keepRight; x++) {
        first[x] += verticalEvents[offset + x]
        second[x] += first[x]
        third[x] += second[x]
        const alpha = (third[x] * inverseNormalization + .52) | 0
        packedTile[row + x] = alpha ? target.color | (alpha << 24) : 0
        if (alpha) {
          visibleLeft = Math.min(visibleLeft, x)
          visibleRight = Math.max(visibleRight, x)
          visibleTop = Math.min(visibleTop, y)
          visibleBottom = y
        }
      }
    }
    if (visibleRight < 0) return { x: 0, y: 0, width: 0, height: 0 }
    const width = visibleRight - visibleLeft + 1 + 2 * padding
    const height = visibleBottom - visibleTop + 1 + 2 * padding
    if (width > compactTrailTileSize || height > compactTrailTileSize) return null

    // Leave a transparent border around every shadow before the 1:1 blit.
    for (let y = visibleTop; y <= visibleBottom; y++) {
      const row = y * outputWidth
      const offset = (target.top + padding + y - visibleTop) * target.stride + target.left + padding
      target.rgba.set(packedTile.subarray(row + visibleLeft, row + visibleRight + 1), offset)
    }
    return { x: visibleLeft - padding, y: visibleTop - padding, width, height }
  }
}
