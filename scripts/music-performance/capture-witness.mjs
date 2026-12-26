/** Positive, exactly representable Float32 counters with coprime loop lengths.
 * The joint period is longer than four billion frames; no marker enters the
 * captured station input or the physical output graph. */
export const captureWitnessConfig = Object.freeze({
  version: 1, periods: Object.freeze([65_521, 65_519]), scale: 65_536,
})

export function createCaptureWitnessState(config) {
  return { config, ordinal: 0, frameOffset: 0, started: false, readyFrameOffset: null, expected: [1, 1], signalFaultQuanta: 0, warmupCoveredFrames: 0, warmupFaultFrames: 0 }
}

export function createCaptureWitnessWindow(state) {
  return { ordinal: state.ordinal, frameOffset: state.frameOffset, coveredFrames: 0, uncoveredFrames: 0, faultFrames: 0 }
}

/** Consume every marker sample alongside the captured signal. A null window
 * tracks marker phase while the signal input is initially inactive, without
 * assigning raw offsets to unrecorded frames. Before marker start, a silent or
 * inactive marker input is uncovered. Never rebase a started counter. */
export function readCaptureWitnessFrames(state, window, channels, frames) {
  const { periods, scale } = state.config
  const inactive = !channels?.length
  const stereo = channels?.length === 2 && channels.every(channel => channel.length === frames)
  let coveredFrames = 0, uncoveredFrames = 0, faultFrames = 0
  for (let frame = 0; frame < frames; frame += 1) {
    const left = stereo ? channels[0][frame] : NaN
    const right = stereo ? channels[1][frame] : NaN
    if (!state.started) {
      if (inactive || (left === 0 && right === 0)) {
        uncoveredFrames += 1
        continue
      }
      if (left === 1 / scale && right === 1 / scale) {
        state.started = true
      } else {
        faultFrames += 1
        continue
      }
    }
    if (left === state.expected[0] / scale && right === state.expected[1] / scale) {
      coveredFrames += 1
      if (window && state.readyFrameOffset === null) state.readyFrameOffset = state.frameOffset + frame
    } else faultFrames += 1
    for (let channel = 0; channel < 2; channel += 1) {
      state.expected[channel] = state.expected[channel] === periods[channel] ? 1 : state.expected[channel] + 1
    }
  }
  if (window) {
    window.coveredFrames += coveredFrames
    window.uncoveredFrames += uncoveredFrames
    window.faultFrames += faultFrames
    state.frameOffset += frames
  } else {
    state.warmupCoveredFrames += coveredFrames
    state.warmupFaultFrames += faultFrames
  }
}

/** Packet identity is generated in the worklet, not reconstructed from the
 * main thread's received packet count. */
export function completeCaptureWitnessWindow(state, window) {
  state.ordinal += 1
  return { ...window, readyFrameOffset: state.readyFrameOffset, signalFaultQuanta: state.signalFaultQuanta,
    warmupCoveredFrames: state.warmupCoveredFrames, warmupFaultFrames: state.warmupFaultFrames }
}

/** Both sources use the monitor context's exact sample rate and a common
 * future time. They connect only to its second input via a stereo merger. */
export function connectCaptureWitness(context, monitor, originalConnect, config) {
  const merger = context.createChannelMerger(2)
  const sources = config.periods.map((period, channel) => {
    const buffer = context.createBuffer(1, period, context.sampleRate)
    const samples = buffer.getChannelData(0)
    for (let index = 0; index < period; index += 1) samples[index] = (index + 1) / config.scale
    const source = context.createBufferSource()
    source.buffer = buffer
    source.loop = true
    Reflect.apply(originalConnect, source, [merger, 0, channel])
    return source
  })
  Reflect.apply(originalConnect, merger, [monitor, 0, 1])
  const scheduledAtContextTime = Math.ceil((context.currentTime + .05) * context.sampleRate / 128) * 128 / context.sampleRate
  for (const source of sources) source.start(scheduledAtContextTime)
  const proof = { scheduledAtContextTime, scheduledAtPerformanceTime: performance.now() }
  // Keep the marker lifecycle private; receipt spreads and structured clones
  // must contain only the timing proof, never audio nodes or a callback.
  Object.defineProperty(proof, 'dispose', { value: () => {
    let firstError
    for (const source of sources) {
      try { source.stop() } catch (error) { firstError ??= error }
      try { source.disconnect() } catch (error) { firstError ??= error }
    }
    try { merger.disconnect() } catch (error) { firstError ??= error }
    if (firstError) throw firstError
  } })
  return proof
}
