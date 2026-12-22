import * as Tone from 'tone'
import { createBuffer, renderBuffer, sampleNote } from '@generative-music/utilities'

const sampleRate = 44100 // Original desktop audit context.

function seededRandom(seed) {
  let state = seed >>> 0
  return () => {
    state = (state + 0x6d2b79f5) >>> 0
    let value = Math.imul(state ^ (state >>> 15), state | 1)
    value ^= value + Math.imul(value ^ (value >>> 7), value | 61)
    return ((value ^ (value >>> 14)) >>> 0) / 4294967296
  }
}

async function decode(url, raw) {
  const response = await fetch(url)
  if (!response.ok) throw new Error(`Missing fixture ${url}`)
  return raw.decodeAudioData(await response.arrayBuffer())
}

/** Serialize the Float32 master exactly, preserving every channel and frame. */
function floatWave(buffer) {
  const size = 4 * buffer.length * buffer.numberOfChannels
  const wav = new DataView(new ArrayBuffer(44 + size))
  function fourCC(offset, value) { for (let i = 0; i < 4; i++) wav.setUint8(offset + i, value.charCodeAt(i)) }
  fourCC(0, 'RIFF'); wav.setUint32(4, 36 + size, true); fourCC(8, 'WAVE')
  fourCC(12, 'fmt '); wav.setUint32(16, 16, true); wav.setUint16(20, 3, true)
  wav.setUint16(22, buffer.numberOfChannels, true); wav.setUint32(24, buffer.sampleRate, true)
  wav.setUint32(28, buffer.sampleRate * buffer.numberOfChannels * 4, true)
  wav.setUint16(32, buffer.numberOfChannels * 4, true); wav.setUint16(34, 32, true)
  fourCC(36, 'data'); wav.setUint32(40, size, true)
  const channels = Array.from({ length: buffer.numberOfChannels }, (_, i) => buffer.getChannelData(i))
  for (let frame = 0; frame < buffer.length; frame++) for (let channel = 0; channel < channels.length; channel++) {
    wav.setFloat32(44 + (frame * channels.length + channel) * 4, channels[channel][frame], true)
  }
  return wav.buffer
}

function statistics(buffer) {
  const blockFrames = Math.max(1, Math.round(buffer.sampleRate / 10))
  let peak = 0, sum = 0, nonFinite = 0, clipped = 0, maxDelta = 0, first = null, last = null, end = 0
  const envelope = []
  for (let channel = 0; channel < buffer.numberOfChannels; channel++) {
    const values = buffer.getChannelData(channel)
    end = Math.max(end, Math.abs(values.at(-1)))
    for (let i = 0; i < values.length; i++) {
      const value = values[i]
      if (!Number.isFinite(value)) nonFinite++
      const amplitude = Math.abs(value)
      peak = Math.max(peak, amplitude)
      sum += value * value
      if (amplitude >= 1) clipped++
      if (i > 0) maxDelta = Math.max(maxDelta, Math.abs(value - values[i - 1]))
      if (amplitude > 0.0001) { first = Math.min(first ?? i, i); last = Math.max(last ?? i, i) }
      const block = Math.floor(i / blockFrames)
      envelope[block] = Math.max(envelope[block] ?? 0, amplitude)
    }
  }
  return { sampleRate: buffer.sampleRate, channels: buffer.numberOfChannels, frames: buffer.length, duration: buffer.duration,
    peak, rms: Math.sqrt(sum / (buffer.length * buffer.numberOfChannels)), nonFinite, clipped, maxDelta, end,
    firstThresholdFrame: first, lastThresholdFrame: last, peakEnvelope100ms: envelope }
}

/** Match the pinned utility's renderBuffer invocation, including nearest-note
 * transposition before reverb and Animalia's supported short-source tail. Each
 * independent render uses the exact same Tone implementation in a fresh page. */
window.renderStationAsset = async descriptor => {
  Math.random = seededRandom(descriptor.seed)
  const context = new Tone.Context({ sampleRate })
  Tone.setContext(context)
  await Tone.start()
  let source, rendered
  try {
    const selected = descriptor.note ? sampleNote({ note: descriptor.note, pitchShift: 0, sampledNotes: Object.keys(descriptor.sources) }) : { sampledNote: undefined, playbackRate: 1 }
    const sourceUrl = descriptor.note ? descriptor.sources[selected.sampledNote] : descriptor.source
    source = await createBuffer(await decode(sourceUrl, context.rawContext))
    source.reverse = descriptor.reverse ?? false
    const sourceStats = statistics(source.get())
    // Preserve the original source waveform and authored three-second
    // playback offset by positioning the short adaptation at that ordinal
    // within the exact same Reverb render. Longer originals need no padding.
    const sourceAligned = descriptor.prependSeconds && sourceStats.duration <= 3
    if (sourceAligned) {
      const buffer = source.get()
      const frames = Math.round(descriptor.prependSeconds * buffer.sampleRate)
      const padded = context.createBuffer(buffer.numberOfChannels, buffer.length + frames, buffer.sampleRate)
      for (let channel = 0; channel < buffer.numberOfChannels; channel++) {
        padded.copyToChannel(buffer.getChannelData(channel), channel, frames)
      }
      source.dispose()
      source = await createBuffer(padded)
    }
    const duration = sourceAligned ? (descriptor.minimumRenderDuration ?? 12.3)
      : descriptor.shortSourceTail && sourceStats.duration < 9 ? 9.3 : source.duration / selected.playbackRate
    const extra = duration - source.duration / selected.playbackRate
    rendered = await renderBuffer({
      buffer: source, duration,
      bufferSourceOptions: descriptor.originalExactNote ? {} : { playbackRate: selected.playbackRate },
      getDestination: () => {
        const effect = new Tone.Reverb(descriptor.decay).toDestination()
        if (descriptor.wet !== undefined) effect.set({ wet: descriptor.wet })
        return effect.generate()
      },
    })
    const pcm = rendered.get()
    const result = statistics(pcm)
    if (result.nonFinite > 0 || result.peak === 0) throw new Error('Invalid rendered PCM')
    const response = await fetch('/float-master', { method: 'POST', body: floatWave(pcm) })
    if (!response.ok) throw new Error('Fixture master write failed')
    return { ...selected, sourceUrl, sourceStats, addedTailSeconds: extra, result }
  } finally { rendered?.dispose(); source?.dispose(); await context.close() }
}

/** Compare actual Chromium decodes at the reference rate, including codec
 * padding, end edges and peak envelopes. Lag is selected using a bounded sparse
 * correlation search, then the aligned PCM comparison uses every frame. */
window.compareStationAsset = async (referenceUrl, variants) => {
  const context = new AudioContext({ sampleRate })
  try {
    const reference = await decode(referenceUrl, context)
    const result = {}
    for (const [name, url] of Object.entries(variants)) {
      const candidate = await decode(url, context)
      if (candidate.numberOfChannels !== reference.numberOfChannels) throw new Error(`Channel shape changed for ${name}`)
      const first = reference.getChannelData(0), second = candidate.getChannelData(0)
      function correlation(lag) {
        let xy = 0, xx = 0, yy = 0
        const start = Math.max(0, -lag), end = Math.min(first.length, second.length - lag, sampleRate * 8)
        for (let i = start; i < end; i += 47) { const x = first[i], y = second[i + lag]; xy += x*y; xx += x*x; yy += y*y }
        return xy / Math.sqrt(xx*yy) || 0
      }
      let lag = 0, best = correlation(0)
      for (let candidateLag = -2048; candidateLag <= 2048; candidateLag += 16) {
        const score = correlation(candidateLag)
        if (score > best) { best = score; lag = candidateLag }
      }
      const coarse = lag
      for (let candidateLag = coarse - 15; candidateLag <= coarse + 15; candidateLag++) {
        const score = correlation(candidateLag)
        if (score > best) { best = score; lag = candidateLag }
      }
      let sum = 0, power = 0, candidatePower = 0, cross = 0, count = 0, peakError = 0
      for (let channel = 0; channel < reference.numberOfChannels; channel++) {
        const a = reference.getChannelData(channel), b = candidate.getChannelData(channel)
        for (let i = Math.max(0, -lag); i < Math.min(a.length, b.length - lag); i++) {
          const error = a[i] - b[i + lag]
          peakError = Math.max(peakError, Math.abs(error))
          sum += error * error; power += a[i] * a[i]; candidatePower += b[i + lag] * b[i + lag]; cross += a[i] * b[i + lag]; count++
        }
      }
      result[name] = { ...statistics(candidate), lag, alignedFrames: count / reference.numberOfChannels, correlation: cross / Math.sqrt(power*candidatePower), rmsError: Math.sqrt(sum/count), peakError }
    }
    return result
  } finally { await context.close() }
}
