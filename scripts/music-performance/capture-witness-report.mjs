import { captureWitnessConfig } from './capture-witness.mjs'

/** Independently check the worklet's packet order and raw-frame positions.
 * Invalid marker samples are retained as evidence; impossible bookkeeping is
 * rejected before a host append. */
export function validateCaptureWitnessPacket(row, previous = { ordinal: 0, frameOffset: 0, readyFrameOffset: null, signalFaultQuanta: 0 }) {
  const { witness, frames, fileFrameOffset, sampleRate, firstAudibleFrame, firstAudibleOffset } = row
  const invalid = () => { throw Error('Invalid capture witness packet.') }
  if (!witness || !Number.isSafeInteger(frames) || frames <= 0 || !Number.isSafeInteger(sampleRate) || sampleRate <= 0) invalid()
  const { ordinal, frameOffset, readyFrameOffset, coveredFrames, uncoveredFrames, faultFrames, signalFaultQuanta, warmupCoveredFrames, warmupFaultFrames } = witness
  if (![ordinal, frameOffset, coveredFrames, uncoveredFrames, faultFrames, signalFaultQuanta, warmupCoveredFrames, warmupFaultFrames].every(value => Number.isSafeInteger(value) && value >= 0) ||
    !Number.isSafeInteger(frameOffset + frames) || !Number.isSafeInteger(ordinal + 1) ||
    ordinal !== previous.ordinal || frameOffset !== previous.frameOffset || fileFrameOffset !== frameOffset ||
    coveredFrames + uncoveredFrames + faultFrames !== frames || signalFaultQuanta < previous.signalFaultQuanta ||
    (previous.sampleRate !== undefined && previous.sampleRate !== sampleRate)) invalid()
  if (previous.ordinal > 0 && (warmupCoveredFrames !== previous.warmupCoveredFrames || warmupFaultFrames !== previous.warmupFaultFrames)) invalid()
  if (readyFrameOffset === null ? coveredFrames !== 0 : !Number.isSafeInteger(readyFrameOffset) || readyFrameOffset < 0 || readyFrameOffset >= frameOffset + frames) invalid()
  if (previous.readyFrameOffset !== null ? readyFrameOffset !== previous.readyFrameOffset : readyFrameOffset !== null && (readyFrameOffset < frameOffset || !coveredFrames)) invalid()
  if (firstAudibleFrame === null ? firstAudibleOffset !== null : !Number.isSafeInteger(firstAudibleFrame) || !Number.isSafeInteger(firstAudibleOffset) || firstAudibleOffset < 0 || firstAudibleOffset >= frames) invalid()
  return { ordinal: ordinal + 1, frameOffset: frameOffset + frames, readyFrameOffset, signalFaultQuanta, warmupCoveredFrames, warmupFaultFrames, sampleRate }
}

/** Locate a requested PCM interval without using currentFrame coordinates.
 * The accepted interval begins at the actual threshold or at the first valid
 * marker if attachment was later. Its wall anchor is conservatively the
 * packet arrival, never a backdated estimate of marker or sample time. */
export function locateCaptureWitnessInterval(windows, signal, holdSeconds) {
  if (!signal?.witness || !Number.isSafeInteger(signal.firstAudibleOffset) || signal.firstAudibleOffset < 0 || signal.firstAudibleOffset >= signal.frames ||
    !Number.isSafeInteger(signal.sampleRate) || signal.sampleRate <= 0 || !Number.isSafeInteger(signal.witness.frameOffset) ||
    !Number.isFinite(holdSeconds) || holdSeconds <= 0) return null
  const signalFrameOffset = signal.witness.frameOffset + signal.firstAudibleOffset
  const last = windows.findLast(row => row.contextId === signal.contextId)
  const readyFrameOffset = last?.witness?.readyFrameOffset
  if (!Number.isSafeInteger(readyFrameOffset)) return null
  const startFrameOffset = Math.max(signalFrameOffset, readyFrameOffset)
  const start = windows.find(row => row.contextId === signal.contextId && row.witness &&
    row.witness.frameOffset <= startFrameOffset && row.witness.frameOffset + row.frames > startFrameOffset)
  const endFrameOffset = startFrameOffset + Math.ceil(holdSeconds * signal.sampleRate)
  if (!start || !Number.isFinite(start.receivedAt) || !Number.isSafeInteger(endFrameOffset)) return null
  return {
    contextId: signal.contextId, sampleRate: signal.sampleRate, signalFrameOffset, readyFrameOffset, startFrameOffset,
    endFrameOffset, startReceivedAt: start.receivedAt,
    excludedAfterSignalFrames: startFrameOffset - signalFrameOffset,
  }
}

/** A separate opt-in evidence disposition. The legacy coordinate outcome is
 * never changed. Marker continuity demonstrates that the probe acquired the
 * requested sequence of concurrent rendered frames, subject to actual PCM and
 * listening review, and says nothing about the physical transducer. */
export function evaluateWitnessedCapture({ playAt, readinessAt, firstSignal, holdSeconds, observationEndAt, windows, contexts, rawEvidence, probeErrors, prePlaySignal = false }) {
  const incomplete = (reason, detail = {}) => ({ outcome: 'witness-incomplete', reason, ...detail })
  if (!Number.isFinite(playAt) || !Number.isFinite(readinessAt) || !firstSignal || !Number.isSafeInteger(firstSignal.firstAudibleFrame) ||
    !Number.isSafeInteger(firstSignal.aboveThresholdFrames) || firstSignal.aboveThresholdFrames <= 0 || prePlaySignal || probeErrors.length) return incomplete('input-readiness-signal-or-probe')
  const interval = locateCaptureWitnessInterval(windows, firstSignal, holdSeconds)
  if (!interval) return incomplete('marker-start-or-threshold-unobserved')
  const fail = (reason, detail) => incomplete(reason, { ...interval, ...detail })
  const context = contexts.find(row => row.id === interval.contextId)
  const raw = rawEvidence.find(row => row.contextId === interval.contextId)
  if (!context || context.witness?.version !== captureWitnessConfig.version ||
    context.witness.scale !== captureWitnessConfig.scale || context.witness.periods?.length !== captureWitnessConfig.periods.length ||
    !captureWitnessConfig.periods.every((period, index) => context.witness.periods[index] === period) ||
    context.sampleRate !== interval.sampleRate || !Number.isFinite(context.witness.scheduledAtContextTime) || context.witness.scheduledAtContextTime < 0 ||
    !Number.isFinite(context.witness.scheduledAtPerformanceTime) || context.witness.scheduledAtPerformanceTime > interval.startReceivedAt) return fail('marker-configuration-unobserved')
  // Reject an interval for which a whole joint marker period could have been
  // skipped unnoticed. Ordinary supported 30/90-minute holds are much shorter.
  const jointPeriodFrames = captureWitnessConfig.periods[0] * captureWitnessConfig.periods[1]
  if (!Number.isFinite(context.createdAt) || !Number.isFinite(observationEndAt) || context.capturedFrames >= jointPeriodFrames ||
    observationEndAt - context.createdAt >= jointPeriodFrames * 1000 / interval.sampleRate) return fail('marker-period-or-wall-clock')
  const selected = windows.filter(row => row.contextId === interval.contextId)
  const thresholdPacket = selected.find(row => row.witness?.ordinal === firstSignal.witness.ordinal)
  if (!thresholdPacket || thresholdPacket.firstAudibleFrame !== firstSignal.firstAudibleFrame ||
    thresholdPacket.firstAudibleOffset !== firstSignal.firstAudibleOffset || thresholdPacket.witness.frameOffset !== firstSignal.witness.frameOffset ||
    thresholdPacket.aboveThresholdFrames !== firstSignal.aboveThresholdFrames || thresholdPacket.sampleRate !== firstSignal.sampleRate ||
    thresholdPacket.clockOffsetMs !== firstSignal.clockOffsetMs) return fail('threshold-packet-unproven')
  let progress
  let previousReceivedAt = -Infinity
  try {
    for (const row of selected) {
      progress = validateCaptureWitnessPacket(row, progress)
      if (!Number.isFinite(row.receivedAt) || row.receivedAt < previousReceivedAt) throw Error('Capture packet arrival order mismatch.')
      previousReceivedAt = row.receivedAt
    }
  } catch { return fail('packet-order-or-metadata') }
  if (progress && progress.frameOffset + progress.warmupCoveredFrames >= jointPeriodFrames) return fail('marker-period-or-wall-clock')
  if (!progress || progress.ordinal !== context.witness.packetCount || progress.frameOffset !== context.capturedFrames ||
    !raw || raw.expectedBytes !== context.capturedFrames * 8 || !Number.isSafeInteger(raw.availableBytes) ||
    !Number.isSafeInteger(raw.witnessFramesWritten) || !Number.isSafeInteger(raw.witnessPacketsWritten) ||
    raw.witnessFramesWritten < context.capturedFrames || raw.witnessPacketsWritten < progress.ordinal ||
    (raw.witnessPacketsWritten === progress.ordinal) !== (raw.witnessFramesWritten === context.capturedFrames) ||
    raw.availableBytes < raw.witnessFramesWritten * 8) return fail('guarded-raw-prefix-unproven')
  const observedWallSeconds = (observationEndAt - interval.startReceivedAt) / 1000
  if (!Number.isFinite(observedWallSeconds) || observedWallSeconds < holdSeconds) return fail('wall-hold-incomplete', { observedWallSeconds })
  const end = selected.find(row => row.witness.frameOffset + row.frames >= interval.endFrameOffset)
  if (!end || end.receivedAt > observationEndAt) return fail('raw-hold-incomplete', { observedWallSeconds })
  for (const row of selected) {
    const { witness } = row
    if (witness.frameOffset > end.witness.frameOffset) break
    const expectedUncovered = Math.max(0, Math.min(row.frames, interval.readyFrameOffset - witness.frameOffset))
    if (witness.faultFrames || witness.warmupFaultFrames || witness.signalFaultQuanta || witness.uncoveredFrames !== expectedUncovered ||
      witness.coveredFrames !== row.frames - expectedUncovered) return fail('marker-or-signal-input-discontinuity', { faultPacketOrdinal: witness.ordinal })
  }
  // A real context suspension may pause both counters together. Permit the
  // initial activation after Play, but require its running state by the first
  // accepted packet and no subsequent interruption during the observation.
  const thresholdAt = firstSignal.firstAudibleFrame * 1000 / interval.sampleRate + firstSignal.clockOffsetMs
  if (!Number.isFinite(thresholdAt) || thresholdAt < playAt || thresholdAt > observationEndAt || !Array.isArray(context.stateChanges)) return fail('context-not-continuously-running')
  const states = context.stateChanges
  if (states.some((change, index) => !Number.isFinite(change.at) || (index > 0 && states[index - 1].at > change.at))) return fail('context-not-continuously-running')
  const initialIndex = states.findLastIndex(change => change.at <= playAt)
  const runningIndex = states[initialIndex]?.state === 'running' ? initialIndex : states.findIndex(change => change.at >= playAt && change.state === 'running')
  const runningAt = states[runningIndex]?.at
  if (!Number.isFinite(runningAt) || runningAt > interval.startReceivedAt ||
    states.some((change, index) => index > runningIndex && change.at <= observationEndAt && change.state !== 'running')) return fail('context-not-continuously-running')
  return { outcome: 'witnessed-contiguous', ...interval, observedWallSeconds, coveredSeconds: (interval.endFrameOffset - interval.startFrameOffset) / interval.sampleRate }
}
