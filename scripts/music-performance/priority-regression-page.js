import * as Tone from 'tone'
import createWebLibrary from '@generative-music/web-library'
import { selectGenerativeFmPlaybackSampleIndex } from '../../lib/atmosphere/generative-fm-sample-index.js'
import pinwheelsEsm from '@generative-music/piece-pinwheels/dist/esm.js'
import pinwheelsCjs from '@generative-music/piece-pinwheels/dist/cjs.js'

/** A controllable transport clock exercises the installed score in its normal
 * activation API without waiting for hundreds of seconds between successors.
 * Actual Tone sampler validation remains active; synthetic audio is used only
 * for this deterministic scheduling regression. */
window.pinwheelsRegression = async (distribution) => {
  const piece = distribution === 'esm' ? pinwheelsEsm : pinwheelsCjs
  await Tone.start()
  const context = Tone.getContext()
  const sample = context.createBuffer(1, 4800, 48000)
  const destination = new Tone.Gain(0).toDestination()
  window.generativeMusic = { rng: () => 0.1 }
  const originalRandom = Math.random
  Math.random = () => 0.1
  const queue = []
  let elapsed = 0
  const notes = []
  const transport = Tone.getTransport ? Tone.getTransport() : Tone.Transport
  const scheduleOnce = transport.scheduleOnce
  const triggerAttack = Tone.Sampler.prototype.triggerAttack
  transport.scheduleOnce = (callback, delay) => {
    const at = String(delay).startsWith('+') ? elapsed + Number(String(delay).slice(1)) : Number(delay)
    if (!Number.isFinite(at)) throw new Error('Non-finite scheduled time')
    queue.push({ callback, at })
    return queue.length
  }
  Tone.Sampler.prototype.triggerAttack = function (note, ...args) {
    if (!/^[A-G][#b]?[3-6]$/.test(note)) throw new Error(`Invalid generated note ${note} after ${notes.length} notes, ${elapsed}s`)
    notes.push(note)
    // Keep the real sampler validation, while avoiding an accumulated burst
    // of active voices when hundreds of callbacks share the same audio time.
    if (notes.length <= 12) return triggerAttack.call(this, note, ...args)
    return this
  }
  let end, deactivate
  try {
    let schedule
    ;[deactivate, schedule] = await piece({ context, destination, sampleLibrary: {
      request: async () => ({ 'vsco2-piano-mf': { C3: sample, C4: sample, C5: sample } }),
      save: () => {},
    } })
    end = schedule()
    while (elapsed < 1800 || notes.length < 800) {
      queue.sort((a, b) => a.at - b.at)
      const next = queue.shift()
      if (!next) throw new Error('Pinwheel stopped scheduling')
      elapsed = next.at
      next.callback(elapsed)
    }
    return { noteCount: notes.length, elapsed, octaves: [...new Set(notes.map(note => note.at(-1)))].sort() }
  } finally {
    end?.()
    deactivate?.()
    transport.scheduleOnce = scheduleOnce
    Tone.Sampler.prototype.triggerAttack = triggerAttack
    Math.random = originalRandom
    destination.dispose()
  }
}

import aboveRainEsm from '@generative-music/piece-above-the-rain/dist/esm.js'
import aboveRainCjs from '@generative-music/piece-above-the-rain/dist/cjs.js'

/** The five published chorus keys omit two authored notes. Exercise real Tone
 * rendering and both selector branches using the same public activation API. */
window.aboveRainRegression = async (distribution) => {
  const piece = distribution === 'esm' ? aboveRainEsm : aboveRainCjs
  await Tone.start()
  const context = Tone.getContext()
  const destination = new Tone.Gain(0).toDestination()
  window.generativeMusic = { rng: () => 0.5 }
  const sample = context.createBuffer(1, 96000, 48000)
  const pcm = sample.getChannelData(0)
  for (let i = 0; i < pcm.length; i++) pcm[i] = 0.01 * Math.sin(i * 0.03)
  const sources = {
    'sso-chorus-female': Object.fromEntries(['C5', 'D5', 'E5', 'G5', 'C6'].map(note => [note, sample])),
    'vsco2-trumpet-sus-mf': { C3: sample, E3: sample, G3: sample },
  }
  const saved = {}
  let deactivate, end
  const queue = []
  const transport = Tone.Transport
  const scheduleOnce = transport.scheduleOnce
  let schedule
  try {
    ;[deactivate, schedule] = await piece({ context, destination, onProgress: () => {}, sampleLibrary: {
      request: async () => sources,
      save: (entries) => { Object.assign(saved, Object.fromEntries(entries)) },
    } })
    transport.scheduleOnce = (callback, delay) => { queue.push({ callback, delay }); return queue.length }
    end = schedule() // 0.5 selects F5 in the middle layer.
    if (queue.length !== 3) throw new Error(`Expected three chorus recurrences; received ${queue.length}`)
    const random = [0.1, 0.5, 0.5]
    window.generativeMusic.rng = () => random.shift() ?? 0.5
    queue[1].callback() // A5, without changing the trumpet or recurrence rules.
    if (queue.length !== 4) throw new Error('A5 did not continue the middle chorus layer')
    const chorus = saved['above-the-rain__sso-chorus-female']
    return { keys: Object.keys(chorus).sort(), durations: Object.fromEntries(Object.entries(chorus).map(([note, buffer]) => [note, buffer.duration])) }
  } finally {
    end?.()
    deactivate?.()
    transport.scheduleOnce = scheduleOnce
    destination.dispose()
  }
}

import animaliaEsm from '@generative-music/piece-animalia-chordata/dist/esm.js'
import animaliaCjs from '@generative-music/piece-animalia-chordata/dist/cjs.js'

/** Both source recordings are shorter than the authored three-second offset.
 * Instrument actual native start calls and future Transport recurrence while
 * keeping the real pinned Tone reverb and generator activation. */
window.animaliaRegression = async (distribution, mode = "source") => {
  const piece = distribution === 'esm' ? animaliaEsm : animaliaCjs
  await Tone.start()
  const context = Tone.getContext()
  const destination = new Tone.Gain(0).toDestination()
  const sourceSeconds = { atOffset: 3, offsetValid: 4, longSource: 9 }[mode] ?? 0.55
  const sample = context.createBuffer(1, Math.round(sourceSeconds * 48000), 48000)
  const pcm = sample.getChannelData(0)
  for (let i = 0; i < pcm.length; i++) pcm[i] = 0.01 * Math.sin(i * 0.03)
  window.generativeMusic = { rng: () => 0.5 }
  const transport = Tone.Transport
  const scheduleOnce = transport.scheduleOnce
  const start = AudioBufferSourceNode.prototype.start
  const starts = [], delays = [], scheduled = [], requests = []
  const dryName = 'animalia-chordata__whales-dryer', wetName = 'animalia-chordata__whales-wetter'
  const ready = context.createBuffer(1, 44100 * 12, 44100)
  ready.getChannelData(0).fill(0.01)
  const index = { whales: ['source-first', 'source-other'] }
  if (mode === 'pair' || mode === 'partial' || mode.startsWith('invalid')) index[dryName] = ['dry-first', 'dry-other']
  if (mode === 'pair' || mode.startsWith('invalid')) index[wetName] = ['wet-first', 'wet-other']
  if (mode.startsWith('empty')) { index[dryName] = []; index[wetName] = [] }
  if (mode === 'invalidMissing' || mode === 'emptyMissing') delete index.whales
  const library = createWebLibrary({ sampleIndex: selectGenerativeFmPlaybackSampleIndex('animalia-chordata', index), provider: {
    request: async (_context, urls) => {
      requests.push(...urls)
      return urls.map(url => url.startsWith('source') || mode.startsWith('invalid') ? sample : ready)
    },
    save: () => { throw new Error('Unexpected incomplete generated collection save') },
  } })
  let deactivate, end
  try {
    let schedule
    ;[deactivate, schedule] = await piece({ context, destination, onProgress: () => {}, sampleLibrary: library })
    transport.scheduleOnce = (callback, delay) => {
      delays.push(Number(String(delay).replace(/^\+/, '')))
      scheduled.push(callback)
      return scheduled.length
    }
    AudioBufferSourceNode.prototype.start = function (time, offset, duration) {
      const row = { offset, duration, bufferDuration: this.buffer.duration, rate: this.playbackRate.value }
      if (offset === 3) {
        const values = this.buffer.getChannelData(0)
        const frame = Math.round(offset * this.buffer.sampleRate)
        let preOffsetPeak = 0, afterOffsetPeak = 0
        for (let i = 0; i < frame; i++) preOffsetPeak = Math.max(preOffsetPeak, Math.abs(values[i]))
        for (let i = frame; i < Math.min(values.length, frame + this.buffer.sampleRate); i++) afterOffsetPeak = Math.max(afterOffsetPeak, Math.abs(values[i]))
        Object.assign(row, { preOffsetPeak, afterOffsetPeak })
      }
      starts.push(row)
      return start.call(this, time, offset, duration)
    }
    // Include two recurrences at the highest allowed playback rate; the
    // source must be long enough even with the largest authored overlap.
    end = schedule()
    window.generativeMusic.rng = () => 0.999999
    scheduled[0]()
    scheduled[1]()
    return { starts: [...starts], delays: [...delays], requests }
  } catch (error) {
    if (mode === 'invalidMissing' || mode === 'emptyMissing') return { error: error.message, requests }
    throw error
  } finally {
    end?.()
    deactivate?.()
    transport.scheduleOnce = scheduleOnce
    AudioBufferSourceNode.prototype.start = start
    destination.dispose()
  }
}
