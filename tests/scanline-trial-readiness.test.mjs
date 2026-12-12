import assert from "node:assert/strict"
import { it } from "node:test"
import { hasVisibleWebGLTrialPixels } from "../components/backgrounds/effects/observe-webgl-trial-frame.ts"
import { scanlineTrialChannelThreshold } from "../components/backgrounds/effects/scanline-trial-threshold.ts"

function grayscalePixels(...levels) {
  return Uint8Array.from(levels.flatMap(level => [level, level, level, 255]))
}

it("accepts dark Scanline glyphs and rejects blank or dither-only samples", () => {
  const dark = { minimumChannel: scanlineTrialChannelThreshold(5, 0) }
  assert.equal(hasVisibleWebGLTrialPixels(grayscalePixels(0, 0, 0), dark), false)
  assert.equal(hasVisibleWebGLTrialPixels(grayscalePixels(0, 1, 2, 4), dark), true)
  assert.equal(scanlineTrialChannelThreshold(255, 0), 8)

  const dithered = { minimumChannel: scanlineTrialChannelThreshold(5, 12) }
  assert.equal(hasVisibleWebGLTrialPixels(grayscalePixels(0, 3, 7, 6, 7), dithered), false)
  assert.equal(hasVisibleWebGLTrialPixels(grayscalePixels(0, 7, 8, 9, 8), dithered), true)
})
