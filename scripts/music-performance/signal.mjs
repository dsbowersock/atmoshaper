/** A window uses audio-render frames, keeping channel differences separate and
 * retaining a previous sample across render quanta. Threshold crossings are
 * candidates for listening review, not psychoacoustic audibility claims. */
export function createSignalWindow(startFrame, previous = []) {
  return {
    startFrame, endFrame: startFrame, missingWithinWindowFrames: 0, overlappingWithinWindowFrames: 0, frames: 0, samples: 0, peak: 0, sumSquares: 0,
    maxDelta: 0, clippedSamples: 0, firstAudibleFrame: null,
    aboveThresholdFrames: 0, previous: [...previous],
  }
}

export function readSignalFrames(window, channels, startFrame, threshold) {
  const frames = channels[0]?.length ?? 0
  if (!frames) return
  // AudioWorklet timestamps are independently observed for each render quantum.
  // Preserve discontinuities in both directions, even within a reporting window.
  window.missingWithinWindowFrames += Math.max(0, startFrame - window.endFrame)
  window.overlappingWithinWindowFrames += Math.max(0, window.endFrame - startFrame)
  window.endFrame = startFrame + frames
  for (let i = 0; i < frames; i += 1) {
    let audible = false
    for (let c = 0; c < channels.length; c += 1) {
      const value = channels[c][i]
      const absolute = Math.abs(value)
      window.peak = Math.max(window.peak, absolute)
      window.sumSquares += value * value
      window.maxDelta = Math.max(window.maxDelta, Math.abs(value - (window.previous[c] ?? value)))
      if (absolute >= 1) window.clippedSamples += 1
      if (absolute >= threshold) audible = true
      window.previous[c] = value
    }
    if (audible) {
      if (window.firstAudibleOffset === null && window.firstAudibleFrame === null) window.firstAudibleOffset = window.frames + i
      window.firstAudibleFrame ??= startFrame + i
      window.aboveThresholdFrames += 1
    }
  }
  window.frames += frames
  window.samples += frames * channels.length
}
