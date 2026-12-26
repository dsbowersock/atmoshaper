import { setTimeout as delay } from 'node:timers/promises'
import { readdir, stat } from 'node:fs/promises'
import { join } from 'node:path'
import { evaluateWitnessedCapture, locateCaptureWitnessInterval } from './capture-witness-report.mjs'

/** Compare two independent marker/raw offsets in their shared native audio
 * context. A marker can start before the first signal input is recorded;
 * warm-up marker frames therefore count towards its first recorded phase.
 * This mapping is independent of legacy currentFrame packet coordinates. */
export function locateConcurrentWitnessInterval(aggregate, branch, holdSeconds) {
  if (!aggregate?.interval || !branch?.interval || !Number.isFinite(holdSeconds) || holdSeconds <= 0 ||
    aggregate.context?.id !== branch.context?.aggregateContextId ||
    aggregate.interval.sampleRate !== branch.interval.sampleRate) return null
  const rate = aggregate.interval.sampleRate
  function contextStart({ interval, context, signal }) {
    const markerFrame = Math.round(context?.witness?.scheduledAtContextTime * rate)
    const warmup = signal?.witness?.warmupCoveredFrames
    if (!Number.isSafeInteger(markerFrame) || markerFrame < 0 || markerFrame % 128 !== 0 ||
      Math.abs(context.witness.scheduledAtContextTime * rate - markerFrame) > 0.0001 ||
      !Number.isSafeInteger(warmup) || warmup < 0) return null
    const start = markerFrame + warmup + interval.startFrameOffset - interval.readyFrameOffset
    return Number.isSafeInteger(start) && start >= markerFrame ? start : null
  }
  const aggregateStart = contextStart(aggregate)
  const branchStart = contextStart(branch)
  if (aggregateStart === null || branchStart === null) return null
  const startFrame = Math.max(aggregateStart, branchStart)
  const endFrame = startFrame + Math.ceil(holdSeconds * rate)
  if (!Number.isSafeInteger(endFrame)) return null
  return {
    startFrame, endFrame, sampleRate: rate,
    aggregateHoldSeconds: (endFrame - aggregateStart) / rate,
    stationHoldSeconds: (endFrame - branchStart) / rate,
    stationStartFrameOffset: branch.interval.startFrameOffset + startFrame - branchStart,
    stationEndFrameOffset: branch.interval.startFrameOffset + endFrame - branchStart,
    commonStartReceivedAt: Math.max(aggregate.interval.startReceivedAt, branch.interval.startReceivedAt),
  }
}

/** Bind the playing layers at the start and keep their exact identity and
 * committed transport state for every snapshot through the observed hold. */
export function evaluateConcurrentMixStates(states, stationId, startAt, endAt) {
  if (!Array.isArray(states) || !states.length || !Number.isFinite(startAt) || !Number.isFinite(endAt) || endAt < startAt ||
    states.some((state, index) => !Number.isFinite(state.at) || (index > 0 && states[index - 1].at > state.at))) {
    return { outcome: 'mix-state-unobserved' }
  }
  const startIndex = states.findLastIndex(row => row.at <= startAt)
  if (startIndex < 0) return { outcome: 'mix-state-unobserved' }
  const selected = states.slice(startIndex).filter(row => row.at <= endAt)
  const playing = (row, kind, sourceId) => {
    if (row.status !== 'playing' || !Array.isArray(row.layers)) return null
    const matches = row.layers.filter(layer => layer.kind === kind && layer.sourceId === sourceId)
    if (matches.length !== 1) return null
    const layer = matches[0]
    return typeof layer.id === 'string' && layer.id && layer.status === 'playing' && layer.muted === false &&
      Number.isFinite(layer.volume) && layer.volume > 0 ? layer.id : null
  }
  const stationLayerId = playing(selected[0], 'station', stationId)
  // The sound library emits noise:<color> in committed mixer snapshots.
  const whiteNoiseSourceId = 'noise:white'
  const noiseLayerId = playing(selected[0], 'noise', whiteNoiseSourceId)
  const loss = selected.find(state => !stationLayerId || !noiseLayerId ||
    playing(state, 'station', stationId) !== stationLayerId || playing(state, 'noise', whiteNoiseSourceId) !== noiseLayerId)
  const detail = { stationLayerId, noiseLayerId, initialSnapshotAt: selected[0].at, snapshots: selected.length,
    firstLossAt: loss?.at ?? null }
  return { outcome: loss ? 'mix-state-lost-or-unproven' : 'mix-states-playing-observed', ...detail }
}

// The default Clock hides seconds. Allow one minute plus polling slack
// from the first sample, independently of the PCM acquisition deadlines.
const clockObservationMs = 65_000

/** Hold both concurrent streams in one observation. Neither the noise-filled
 * aggregate nor two nonoverlapping recordings can satisfy the station hold. */
export async function observeConcurrentWitnessHold(workload, firstSignalWait, sample, wait = delay) {
  const afterAt = workload.visualizer.at
  const deadline = Date.now() + firstSignalWait * 1000
  const ui = { samples: 0, clockChanges: 0, firstFailureAt: null, latest: null }
  do {
    const result = await sample()
    ui.firstSampleAt ??= result.observedEndAt
    ui.observedEndAt = result.observedEndAt
    if (result.witnessComplete) ui.witnessCompleteAt ??= result.observedEndAt
    ui.samples += 1
    if (ui.latest && ui.latest.clockText !== result.workloadUi.clockText) {
      ui.clockChanges += 1
      ui.firstClockChangeAt ??= result.observedEndAt
    }
    ui.latest = result.workloadUi
    if (!ui.latest.visualizerVisible || !ui.latest.clockVisible || !ui.latest.clockText || ui.latest.backgroundId !== workload.backgroundId ||
      ui.latest.backgroundMotion !== 'playing' || !ui.latest.movingBackgroundActive || ui.latest.playbackState !== 'playing') ui.firstFailureAt ??= result.observedEndAt
    const mix = evaluateConcurrentMixStates(result.mixStates, workload.stationId, afterAt, result.observedEndAt)
    // Keep late changes as evidence, but finish the requested PCM interval
    // even when the Clock deadline has already elapsed.
    const clockExpired = ui.observedEndAt - ui.firstSampleAt >= clockObservationMs
    const finished = result.witnessComplete && (ui.clockChanges > 0 || clockExpired)
    if (finished || result.unavailable || (!result.witnessComplete && result.timedOut) || ui.firstFailureAt !== null ||
      mix.outcome !== 'mix-states-playing-observed' || (!result.common && Date.now() >= deadline)) return { ...result, concurrentUi: ui }
    await wait(1000)
  } while (true)
}

/** Describe complete probe windows within the exact shared raw-frame interval.
 * Activity is a digital candidate, not a musical quality claim. Partial end
 * windows remain unclassified because their per-frame activity is only in PCM. */
export function summarizeStationOutputActivity(windows, contextId, common) {
  const { stationStartFrameOffset: start, stationEndFrameOffset: end, sampleRate } = common
  if (!Number.isSafeInteger(start) || !Number.isSafeInteger(end) || start < 0 || end <= start || !Number.isSafeInteger(sampleRate) || sampleRate <= 0) return null
  const groups = []
  const windowFrames = { active: 0, belowThreshold: 0, zero: 0 }
  const partialBoundaries = []
  let aboveThresholdFrames = 0
  for (const row of windows) {
    if (row.contextId !== contextId || !row.witness) continue
    const rowStart = row.witness.frameOffset
    const rowEnd = rowStart + row.frames
    if (rowEnd <= start || rowStart >= end) continue
    const clippedStart = Math.max(rowStart, start)
    const clippedEnd = Math.min(rowEnd, end)
    if (clippedStart !== rowStart || clippedEnd !== rowEnd) {
      partialBoundaries.push({ startFrameOffset: clippedStart, endFrameOffset: clippedEnd, frames: clippedEnd - clippedStart })
      continue
    }
    if (!Number.isSafeInteger(row.aboveThresholdFrames) || row.aboveThresholdFrames < 0 || row.aboveThresholdFrames > row.frames ||
      !Number.isFinite(row.peak) || row.peak < 0 || (row.aboveThresholdFrames && row.peak === 0)) return null
    const classification = row.aboveThresholdFrames ? 'active' : row.peak === 0 ? 'zero' : 'belowThreshold'
    windowFrames[classification] += row.frames
    aboveThresholdFrames += row.aboveThresholdFrames
    const previous = groups.at(-1)
    if (previous?.classification === classification && previous.endFrameOffset === rowStart) {
      previous.endFrameOffset = rowEnd
      previous.frames += row.frames
      previous.windows += 1
    } else groups.push({ classification, startFrameOffset: rowStart, endFrameOffset: rowEnd, frames: row.frames, windows: 1 })
  }
  const classifiedFrames = Object.values(windowFrames).reduce((total, frames) => total + frames, 0)
  const partialBoundaryFrames = partialBoundaries.reduce((total, row) => total + row.frames, 0)
  if (classifiedFrames + partialBoundaryFrames !== end - start) return null
  const belowThresholdFrames = classifiedFrames - aboveThresholdFrames
  return {
    startFrameOffset: start, endFrameOffset: end, sampleRate, aboveThresholdFrames, belowThresholdFrames,
    aboveThresholdSeconds: aboveThresholdFrames / sampleRate, belowThresholdSeconds: belowThresholdFrames / sampleRate,
    windowFrames, windowSeconds: Object.fromEntries(Object.entries(windowFrames).map(([key, frames]) => [key, frames / sampleRate])),
    partialBoundaries, partialBoundaryFrames,
    groups: groups.map(group => ({ ...group, seconds: group.frames / sampleRate })),
  }
}

/** The aggregate may remain audible while the selected station is silent.
 * Accept only a unique exact mixer graph with independent validated PCM, and
 * require a common measured interval in both streams. */
export function evaluateStationOutputWitness({ stationId, workload, seconds, observedEndAt, concurrentUi, aggregate, stationOutput }) {
  const fail = (reason, detail = {}) => ({ outcome: 'station-output-witness-incomplete', reason, ...detail })
  if (!workload || !Number.isFinite(workload.visualizer?.at) || !Number.isFinite(observedEndAt)) return fail('workload-unobserved')
  const startAt = workload.visualizer.at
  if (!concurrentUi?.samples || concurrentUi.firstFailureAt !== null) return fail('concurrent-workload-ui-lost-or-unobserved')
  // A separately identified synthetic two-source calibration has no app UI or
  // mix controller. All real concurrent holds require this evidence.
  const syntheticControlOnly = concurrentUi.syntheticControlOnly === true
  if (!syntheticControlOnly && (workload.backgroundId !== 'massage-lab-moving-gradient' || workload.backgroundRendererObserved !== true ||
    workload.backgroundMotion !== 'playing' || concurrentUi.latest?.backgroundId !== workload.backgroundId || concurrentUi.latest?.backgroundMotion !== 'playing' ||
    concurrentUi.latest?.movingBackgroundActive !== true ||
    !concurrentUi.latest?.clockVisible || !concurrentUi.latest?.visualizerVisible || !concurrentUi.latest?.clockText ||
    !Number.isSafeInteger(concurrentUi.clockChanges) || concurrentUi.clockChanges <= 0 ||
    !Number.isFinite(concurrentUi.firstSampleAt) || concurrentUi.firstSampleAt < startAt ||
    !Number.isFinite(concurrentUi.firstClockChangeAt) || concurrentUi.firstClockChangeAt <= concurrentUi.firstSampleAt ||
    concurrentUi.firstClockChangeAt > observedEndAt || concurrentUi.firstClockChangeAt - concurrentUi.firstSampleAt > clockObservationMs)) return fail('clock-or-moving-background-unobserved')
  const mixProof = syntheticControlOnly ? { outcome: 'synthetic-control-only' } : evaluateConcurrentMixStates(stationOutput?.mixStates, stationId, startAt, observedEndAt)
  if (!syntheticControlOnly && mixProof.outcome !== 'mix-states-playing-observed') return fail('concurrent-mix-layer-lost-or-unobserved', { mixProof })
  const contexts = stationOutput?.contexts ?? []
  const context = contexts[0]
  if (contexts.length !== 1 || !context || context.stationId !== stationId || context.route !== 'mixer-station' ||
    context.id !== context.graphId || !Number.isFinite(context.attachedAt) || context.attachedAt > startAt ||
    (context.retiredAt !== null && (!Number.isFinite(context.retiredAt) || context.retiredAt <= observedEndAt))) {
    return fail('station-graph-unproven-or-retired')
  }
  if (stationOutput.errors?.length) return fail('station-output-probe-error')
  const stationSignal = stationOutput.firstSignal
  if (!stationSignal || !aggregate.firstSignal) return fail('independent-station-or-aggregate-signal-unobserved')
  const aggregateContext = aggregate.contexts.find(row => row.id === aggregate.firstSignal.contextId)
  const stationInput = {
    windows: stationOutput.windows, contexts, rawEvidence: stationOutput.rawEvidence,
    probeErrors: stationOutput.errors, firstSignal: stationSignal,
  }
  const aggregateInterval = locateCaptureWitnessInterval(aggregate.windows, aggregate.firstSignal, seconds)
  const stationInterval = locateCaptureWitnessInterval(stationInput.windows, stationSignal, seconds)
  const common = locateConcurrentWitnessInterval({ interval: aggregateInterval, context: aggregateContext, signal: aggregate.firstSignal },
    { interval: stationInterval, context, signal: stationSignal }, seconds)
  if (!common) return fail('station-aggregate-marker-overlap-unproven')
  const timing = { playAt: startAt, readinessAt: startAt, observationEndAt: observedEndAt }
  const aggregateProof = evaluateWitnessedCapture({ ...aggregate, ...timing, holdSeconds: common.aggregateHoldSeconds })
  const stationProof = evaluateWitnessedCapture({ ...stationInput, ...timing, holdSeconds: common.stationHoldSeconds })
  const detail = { graphId: context.graphId, aggregateContextId: context.aggregateContextId, common, aggregateProof, stationProof, mixProof,
    qualityDisposition: 'listening-and-artifact-classification-pending' }
  if (aggregateProof.outcome !== 'witnessed-contiguous' || stationProof.outcome !== 'witnessed-contiguous' ||
    observedEndAt - common.commonStartReceivedAt < seconds * 1000) return fail('independent-witness-or-common-hold-incomplete', detail)
  const stationActivity = summarizeStationOutputActivity(stationOutput.windows, context.id, common)
  if (!stationActivity) return fail('station-output-window-activity-unproven', detail)
  return { outcome: 'station-output-witnessed-contiguous', ...detail, stationActivity }
}

/** Finalize the sealed dual recording without loading a long PCM file into
 * memory. A valid witnessed prefix alone cannot account for extra raw data. */
export async function verifyStationOutputFiles(output, writes, report) {
  const streams = [
    { contexts: report.captureContexts, evidence: report.rawEvidence },
    { contexts: report.stationOutputWitness.contexts, evidence: report.stationOutputWitness.rawEvidence },
  ]
  const settled = await Promise.allSettled(writes.values())
  if (settled.some(result => result.status === 'rejected')) return 'raw-write-failed'
  const entries = await readdir(output).catch(() => null)
  if (!entries) return 'raw-directory-unverified'
  const files = new Set(entries.filter(file => file.endsWith('.f32le')).map(file => join(output, file)))
  if (files.size !== streams.length || writes.size !== files.size) return 'unexpected-raw-files'
  for (const { contexts, evidence } of streams) {
    if (contexts.length !== 1 || evidence.length !== 1) return 'raw-stream-unproven'
    const [context] = contexts
    const [raw] = evidence
    const bytes = context.capturedFrames * 8
    if (!writes.has(raw.file) || !files.delete(raw.file) || raw.contextId !== context.id ||
      !Number.isSafeInteger(bytes) || bytes <= 0 || raw.expectedBytes !== bytes || raw.availableBytes !== bytes ||
      raw.witnessFramesWritten !== context.capturedFrames || !Number.isSafeInteger(raw.witnessPacketsWritten) ||
      raw.witnessPacketsWritten <= 0 || raw.witnessPacketsWritten !== context.witness?.packetCount) {
      return 'raw-stream-unproven'
    }
    const final = await stat(raw.file).catch(() => null)
    if (!final?.isFile() || final.size !== bytes) return 'raw-file-size-mismatch'
  }
  return null
}

/** The concurrent transport verdict supplements the legacy currentFrame
 * verdict. Only a measured legacy frame gap can coexist with a complete
 * witnessed run. Listening and artifact classification remain separate. */
export function evaluateStationOutputRun(report, fileError) {
  const fail = reason => ({ outcome: 'station-output-run-incomplete', reason })
  const { stationOutputWitness: station, workloadCapture: legacy, controls, stoppedAt } = report
  if (report.error !== null || report.probeErrors.length || report.browserErrors.length || station.errors.length) {
    return fail('capture-error')
  }
  if (report.capture.outcome !== 'completed' || report.witnessedCapture?.outcome !== 'witnessed-contiguous' ||
    report.witnessedWorkloadCapture?.outcome !== 'witnessed-contiguous' ||
    station.disposition?.outcome !== 'station-output-witnessed-contiguous') return fail('capture-proof-incomplete')
  const measuredGap = report.outcome === 'workload-capture-incomplete' && legacy?.outcome === 'capture-incomplete' &&
    Number.isFinite(report.workloadSeconds) && report.workloadSeconds > 0 && Number.isFinite(legacy.capturedHoldSeconds) &&
    legacy.capturedHoldSeconds >= 0 && legacy.capturedHoldSeconds < report.workloadSeconds &&
    Number.isFinite(legacy.observedHoldSeconds) && legacy.observedHoldSeconds >= report.workloadSeconds
  if (!measuredGap && (report.outcome !== 'completed' || legacy?.outcome !== 'completed')) return fail('legacy-workload-unproven')
  const ui = station.concurrentUi
  if (!Number.isFinite(ui?.witnessCompleteAt) || ui.witnessCompleteAt > ui.observedEndAt ||
    ui.witnessCompleteAt < ui.firstSampleAt || ui.latest?.playbackState !== 'playing' ||
    !Number.isFinite(ui.observedEndAt) || ui.syntheticControlOnly) return fail('workload-observation-incomplete')
  const stop = controls.find(row => row.label === 'Stop' && row.observedAt >= ui.observedEndAt)
  const retiredAt = station.contexts[0]?.retiredAt
  if (!stop || !Number.isFinite(stoppedAt) || stoppedAt < stop.observedAt ||
    !controls.some(row => row.label === 'state:stopped' && row.observedAt >= stop.observedAt) ||
    !Number.isFinite(retiredAt) || retiredAt < stop.observedAt) return fail('stop-or-retirement-unobserved')
  if (fileError !== null) return fail(fileError)
  return { outcome: 'station-output-run-witnessed-contiguous', legacyWorkloadOutcome: legacy.outcome,
    qualityDisposition: 'listening-and-artifact-classification-pending' }
}
