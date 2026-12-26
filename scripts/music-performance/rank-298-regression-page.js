import * as Tone from 'tone'
import createWebLibrary from '@generative-music/web-library'
import zedEsm from '@generative-music/piece-zed/dist/esm.js'
import zedCjs from '@generative-music/piece-zed/dist/cjs.js'
import lastTransitEsm from '@generative-music/piece-last-transit/dist/esm.js'
import lastTransitCjs from '@generative-music/piece-last-transit/dist/cjs.js'
import { selectGenerativeFmPlaybackSampleIndex } from '../../lib/atmosphere/generative-fm-sample-index.js'

const sampleRate = 44100
const padNotes = ['C3', 'D3', 'E3', 'F3', 'G3', 'A3', 'B3', 'C4']

function distinctSample(context, ordinal, seconds) {
  const buffer = context.createBuffer(1, Math.round(seconds * sampleRate), sampleRate)
  const pcm = buffer.getChannelData(0)
  for (let i = 0; i < pcm.length; i++) pcm[i] = 0.01 * (ordinal + 1) * Math.sin(i * (ordinal + 1) * 0.013)
  return buffer
}

/** Hash the exact channel-interleaved Float32 PCM used by the stage WAV. */
async function measure(buffer) {
  const channels = Array.from({ length: buffer.numberOfChannels }, (_, channel) => buffer.getChannelData(channel))
  const view = new DataView(new ArrayBuffer(buffer.length * channels.length * 4))
  let peak = 0, energy = 0, nonFinite = 0
  for (let frame = 0; frame < buffer.length; frame++) for (let channel = 0; channel < channels.length; channel++) {
    const value = channels[channel][frame]
    if (!Number.isFinite(value)) nonFinite++
    peak = Math.max(peak, Math.abs(value))
    energy += value * value
    view.setFloat32((frame * channels.length + channel) * 4, value, true)
  }
  const digest = await crypto.subtle.digest('SHA-256', view.buffer)
  return { frames: buffer.length, channels: buffer.numberOfChannels, sampleRate: buffer.sampleRate, seconds: buffer.duration,
    peak, rms: Math.sqrt(energy / (buffer.length * channels.length)), nonFinite,
    pcmSha256: [...new Uint8Array(digest)].map(value => value.toString(16).padStart(2, '0')).join('') }
}

function recurrenceCapture() {
  const transport = Tone.Transport, original = transport.scheduleOnce, events = []
  transport.scheduleOnce = (callback, delay) => { events.push({ callback, delay }); return events.length }
  return { events, restore: () => { transport.scheduleOnce = original } }
}

/** Activate the real pinned package and web-library provider with distinct
 * prepared pad/noise PCM. Exercise repeated schedule and retirement while
 * controlling only the long autonomous recurrence clock. */
window.zedOrdinalRegression = async ({ distribution, projected }) => {
  const piece = distribution === 'esm' ? zedEsm : zedCjs
  await Tone.start()
  const context = Tone.getContext(), destination = new Tone.Gain(0).toDestination()
  const pads = Object.fromEntries(padNotes.map((note, ordinal) => [note, distinctSample(context, ordinal + 11, 0.8)]))
  const noise = Array.from({ length: 11 }, (_, index) => distinctSample(context, index, 2 + index / 10))
  const index = { 'zed__pad': Object.fromEntries(padNotes.map(note => [note, `pad-${note}`])), 'zed__noise': noise.map((_, i) => `noise-${i}`) }
  const sampleIndex = projected ? selectGenerativeFmPlaybackSampleIndex('zed', index) : index
  const requests = [], players = [], attacks = []
  const library = createWebLibrary({ sampleIndex, provider: {
    async request(_context, urls) {
      requests.push(...urls)
      return urls.map(url => url.startsWith('noise-') ? noise[Number(url.slice(6))] : pads[url.slice(4)])
    },
    save() { throw new Error('Prepared Zed activation should not render or save') },
  } })
  const trace = recurrenceCapture(), originalPlayerStart = Tone.Player.prototype.start, originalAttack = Tone.Sampler.prototype.triggerAttackRelease
  let deactivate, end
  try {
    window.generativeMusic = { rng: () => 0.2 }
    Tone.Player.prototype.start = function (...args) {
      players.push({ pcm: this.buffer.get(), loop: this.loop, playbackRate: this.playbackRate })
      return originalPlayerStart.apply(this, args)
    }
    Tone.Sampler.prototype.triggerAttackRelease = function (note, duration, time, ...args) {
      attacks.push({ note, duration, time })
      return originalAttack.call(this, note, duration, time, ...args)
    }
    let schedule
    ;[deactivate, schedule] = await piece({ context, destination, onProgress() {}, sampleLibrary: library })
    end = schedule()
    if (trace.events.length !== 1) throw new Error('Expected initial chord recurrence')
    trace.events[0].callback()
    const firstDelays = trace.events.map(row => row.delay)
    end()
    trace.events.length = 0
    end = schedule()
    const replayDelays = trace.events.map(row => row.delay)
    const selected = []
    for (const { pcm, ...row } of players) selected.push({ ...row, ...await measure(pcm) })
    return { requests, originalNoiseCount: index['zed__noise'].length, selected, expectedFirst: await measure(noise[0]), attacks, firstDelays, replayDelays }
  } finally {
    end?.()
    deactivate?.()
    Tone.Player.prototype.start = originalPlayerStart
    Tone.Sampler.prototype.triggerAttackRelease = originalAttack
    trace.restore()
    destination.dispose()
  }
}

// Match the pinned stage tool's deterministic per-role mulberry32 impulse.
function seededRandom(seed) {
  let state = seed >>> 0
  return () => {
    state = (state + 0x6d2b79f5) >>> 0
    let value = Math.imul(state ^ (state >>> 15), state | 1)
    value ^= value + Math.imul(value ^ (value >>> 7), value | 61)
    return ((value ^ (value >>> 14)) >>> 0) / 4294967296
  }
}

/** Exercise actual Last Transit package activation with the exact staged
 * input or Float32 singleton. Preserve the authored recurrence and inspect
 * the PCM chosen by the real BufferSource rather than a fixture mock. */
window.lastTransitRegression = async ({ distribution, prepared, seed }) => {
  const piece = distribution === 'esm' ? lastTransitEsm : lastTransitCjs
  const originalRandom = Math.random
  Math.random = seededRandom(seed)
  const context = new Tone.Context({ sampleRate })
  Tone.setContext(context)
  await Tone.start()
  const destination = new Tone.Gain(0).toDestination()
  const response = await fetch(prepared ? '/prepared.wav' : '/original.wav')
  if (!response.ok) throw new Error('Missing verified Last Transit role')
  const input = await context.rawContext.decodeAudioData(await response.arrayBuffer())
  const trace = recurrenceCapture(), originalStart = Tone.BufferSource.prototype.start, originalConnect = Tone.LFO.prototype.connect
  const starts = [], saves = [], lfoRates = []
  let deactivate, end
  try {
    window.generativeMusic = { rng: () => 0.2 }
    const sampleLibrary = {
      request: async () => ({ [prepared ? 'last-transit__idling-truck' : 'idling-truck']: [input] }),
      save(groups) { for (const [group, values] of groups) for (const [ordinal, value] of values.entries()) saves.push({ group, ordinal, pcm: value.get() }) },
    }
    let schedule
    ;[deactivate, schedule] = await piece({ context, destination, onProgress() {}, sampleLibrary })
    Tone.BufferSource.prototype.start = function (...args) {
      const [time, offset, duration] = args
      starts.push({ time, offset, duration, pcm: this.buffer.get() })
      return originalStart.apply(this, args)
    }
    Tone.LFO.prototype.connect = function (...args) {
      lfoRates.push({ min: this.min, max: this.max, frequency: this.frequency.value })
      return originalConnect.apply(this, args)
    }
    end = schedule()
    if (starts.length !== 1 || trace.events.length !== 1) throw new Error('Expected one initial singleton and one recurrence')
    trace.events[0].callback()
    const delays = trace.events.map(row => row.delay)
    const selected = [], saved = []
    for (const { pcm, ...row } of starts) selected.push({ ...row, ...await measure(pcm) })
    for (const { pcm, ...row } of saves) saved.push({ ...row, ...await measure(pcm) })
    return { input: await measure(input), selected, saved, delays, lfoRates }
  } finally {
    end?.()
    deactivate?.()
    trace.restore()
    Tone.BufferSource.prototype.start = originalStart
    Tone.LFO.prototype.connect = originalConnect
    Math.random = originalRandom
    destination.dispose()
    await context.close()
  }
}
