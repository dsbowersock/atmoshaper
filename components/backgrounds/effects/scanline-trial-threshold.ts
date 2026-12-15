/** Glyphs scale with the brightest tint channel and brightness before framebuffer
 * clamping. The positive grayscale dither range is independent of that signal. */
export function scanlineTrialChannelThreshold(tintPeak: number, dither: number) {
  const maximumDitherChannel = Math.ceil(dither * 0.003922 * 255 / 2)
  return maximumDitherChannel + Math.min(8, Math.max(1, Math.floor(tintPeak / 4)))
}
