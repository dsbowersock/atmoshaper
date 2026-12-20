/** Record candidates with render-frame locations; quiet windows and large
 * adjacent differences require listening context before classifying defects. */
export function summarizeSignal(windows) {
  const previousByContext = new Map()
  let capturedSeconds = 0
  let missingFrames = 0
  let overlappingFrames = 0
  const clippingCandidates = []
  const abruptChangeCandidates = []
  const silentWindows = []
  for (const row of windows) {
    const previous = previousByContext.get(row.contextId)
    if (previous) {
      const previousEnd = previous.endFrame ?? previous.startFrame + previous.frames
      missingFrames += Math.max(0, row.startFrame - previousEnd)
      overlappingFrames += Math.max(0, previousEnd - row.startFrame)
    }
    missingFrames += row.missingWithinWindowFrames ?? 0
    overlappingFrames += row.overlappingWithinWindowFrames ?? 0
    previousByContext.set(row.contextId, row)
    capturedSeconds += row.frames / row.sampleRate
    const location = { contextId: row.contextId, startFrame: row.startFrame, contextTimeSeconds: row.startFrame / row.sampleRate }
    if (row.clippedSamples) clippingCandidates.push({ ...location, clippedSamples: row.clippedSamples })
    if (row.maxDelta >= 0.25) abruptChangeCandidates.push({ ...location, maxDelta: row.maxDelta })
    if (!row.aboveThresholdFrames) silentWindows.push(location)
  }
  return { capturedSeconds, missingFrames, overlappingFrames, clippingCandidates, abruptChangeCandidates, silentWindows }
}

/** Nearest-rank values describe successful signal observations. Failures and
 * unavailable observations remain in the attempt denominator. */
export function summarizeStartup(runs) {
  const times = runs.map(run => run.firstSignalMs).filter(Number.isFinite).sort((a,b) => a-b)
  const readiness = runs.map(run => run.readinessMs).filter(Number.isFinite).sort((a,b) => a-b)
  const percentile = (values, p) => values.length ? values[Math.ceil(values.length * p) - 1] : null
  return {
    attempts: runs.length, signalCount: times.length, completed: runs.filter(run => run.outcome === 'completed').length,
    p50Ms: percentile(times, .5), p95Ms: percentile(times, .95),
    leftCensored: runs.filter(run => run.leftCensored).length, readyCount: readiness.length,
    p50ReadinessMs: percentile(readiness, .5), p95ReadinessMs: percentile(readiness, .95), within3s: times.filter(time => time <= 3000).length,
    within1s: times.filter(time => time <= 1000).length,
  }
}

/** The sampled process total is a lower bound on CPU used during observable
 * PID lifetimes; exited processes contribute their recorded interval. RSS is
 * the sum of available process samples and can double-count shared pages. */
export function summarizeResources(samples) {
  const heapValues = samples.map(row => row.JSHeapUsedSize).filter(Number.isFinite)
  const cpuRanges = new Map()
  const rssValues = samples.map(row => {
    const available = row.browserProcesses.map(proc => proc.rssBytes).filter(Number.isFinite)
    for (const { id, cpuTime } of row.browserProcesses) {
      const previous = cpuRanges.get(id)
      cpuRanges.set(id, { first: previous?.first ?? cpuTime, last: cpuTime })
    }
    return available.length ? available.reduce((sum, value) => sum + value, 0) : null
  })
  const rss = rssValues.filter(Number.isFinite)
  const taskSeconds = samples.at(-1)?.TaskDuration - samples[0]?.TaskDuration
  return {
    peakSampledJsHeapBytes: heapValues.length ? Math.max(...heapValues) : null,
    retainedSampledJsHeapBytes: samples.at(-1)?.JSHeapUsedSize ?? null,
    rendererTaskSeconds: Number.isFinite(taskSeconds) ? taskSeconds : null,
    peakSampledBrowserRssBytes: rss.length ? Math.max(...rss) : null,
    retainedSampledBrowserRssBytes: rssValues.at(-1) ?? null,
    observedBrowserCpuSeconds: [...cpuRanges.values()].reduce((sum, range) => sum + Math.max(0, range.last - range.first), 0),
  }
}

/** A successful hold has a real Play input, separate readiness, a digital
 * threshold crossing and contiguous render frames over the requested interval.
 * The worklet clock measures the hold independently of UI/Node timers. */
export function evaluateCapture({ playAt, readinessAt, firstSignal, holdSeconds, observationEndAt, windows, probeErrors, prePlaySignal = false }) {
  if (!Number.isFinite(playAt)) return { outcome: 'input-unobserved' }
  if (!Number.isFinite(readinessAt)) return { outcome: 'readiness-unobserved' }
  if (prePlaySignal || probeErrors.length || !windows.length) return { outcome: 'capture-incomplete' }
  if (!firstSignal) return { outcome: 'no-signal' }
  const firstFrame = firstSignal.firstAudibleFrame
  const requiredFrame = firstFrame + Math.ceil(holdSeconds * firstSignal.sampleRate)
  const firstAt = firstFrame * 1000 / firstSignal.sampleRate + firstSignal.clockOffsetMs
  const observedHoldSeconds = Math.max(0, (observationEndAt - firstAt) / 1000)
  let contiguousUntil = firstFrame
  let started = false
  for (const row of windows) {
    if (row.contextId !== firstSignal.contextId) continue
    const endFrame = row.endFrame ?? row.startFrame + row.frames
    if (!started && endFrame <= firstFrame) continue
    if (row.missingWithinWindowFrames || row.overlappingWithinWindowFrames) break
    if (started ? row.startFrame !== contiguousUntil : row.startFrame > firstFrame) break
    started = true
    contiguousUntil = endFrame
    if (contiguousUntil >= requiredFrame) break
  }
  const capturedHoldSeconds = (contiguousUntil - firstFrame) / firstSignal.sampleRate
  const outcome = contiguousUntil >= requiredFrame && observedHoldSeconds >= holdSeconds ? 'completed' : 'capture-incomplete'
  return { outcome, capturedHoldSeconds, observedHoldSeconds }
}

/** Calibrate a deliberately scheduled, known control interval separately from
 * the monitor's preceding connection/warm-up. Require complete frame coverage
 * and preserve all candidate windows touching that control. */
export function summarizeControlInterval(windows, contextId, startFrame, endFrame) {
  const contextWindows = windows.filter(row => row.contextId === contextId)
  const overlaps = row => row.startFrame < endFrame && (row.endFrame ?? row.startFrame + row.frames) > startFrame
  const first = contextWindows.findIndex(overlaps)
  const lastIndex = contextWindows.findLastIndex(overlaps)
  // Retain any timestamp excursions between the boundary rows in arrival
  // order; filtering each row by time could hide both sides of a discontinuity.
  const selected = first < 0 ? [] : contextWindows.slice(first, lastIndex + 1)
  const summary = summarizeSignal(selected)
  const last = selected.at(-1)
  const complete = selected.length > 0 && selected[0].startFrame <= startFrame && (last.endFrame ?? last.startFrame + last.frames) >= endFrame && !summary.missingFrames && !summary.overlappingFrames
  return { ...summary, complete, windows: selected }
}
