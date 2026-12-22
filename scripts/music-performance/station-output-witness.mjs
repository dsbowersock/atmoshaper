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
    commonStartReceivedAt: Math.max(aggregate.interval.startReceivedAt, branch.interval.startReceivedAt),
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
  const detail = { graphId: context.graphId, aggregateContextId: context.aggregateContextId, common, aggregateProof, stationProof }
  if (aggregateProof.outcome !== 'witnessed-contiguous' || stationProof.outcome !== 'witnessed-contiguous' ||
    observedEndAt - common.commonStartReceivedAt < seconds * 1000) return fail('independent-witness-or-common-hold-incomplete', detail)
  return { outcome: 'station-output-witnessed-contiguous', ...detail }
}
