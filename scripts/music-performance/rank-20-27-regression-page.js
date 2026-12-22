import * as Tone from 'tone'
import didgeridoobeatsEsm from '@generative-music/piece-didgeridoobeats/dist/esm.js'
import didgeridoobeatsCjs from '@generative-music/piece-didgeridoobeats/dist/cjs.js'
import eyesClosedEsm from '@generative-music/piece-eyes-closed/dist/esm.js'
import eyesClosedCjs from '@generative-music/piece-eyes-closed/dist/cjs.js'
import lullabyEsm from '@generative-music/piece-lullaby/dist/esm.js'
import lullabyCjs from '@generative-music/piece-lullaby/dist/cjs.js'
import createWebLibrary from '@generative-music/web-library'
import { selectGenerativeFmPlaybackSampleIndex } from '../../lib/atmosphere/generative-fm-sample-index.js'

function selectPiece(pieceEsm, pieceCjs, distribution) {
  return distribution === 'esm' ? pieceEsm : pieceCjs
}

/** Two real score-created sources are scheduled together. Ending the first
 * must leave the second owned by the score until the wrapped stage is stopped. */
window.didgeridoobeatsOwnership = async (distribution, firstOrdinal) => {
  const piece = selectPiece(didgeridoobeatsEsm, didgeridoobeatsCjs, distribution)
  await Tone.start()
  const context = Tone.getContext()
  const sample = context.createBuffer(1, 44100 * 3, 44100)
  sample.getChannelData(0).fill(0.01)
  const destination = new Tone.Gain(0).toDestination()
  window.generativeMusic = { rng: () => 0.5 }
  const transport = Tone.Transport
  const scheduleOnce = transport.scheduleOnce
  const sourceStart = Tone.ToneBufferSource.prototype.start
  const sourceStop = Tone.ToneBufferSource.prototype.stop
  const scheduled = [], attacks = [], stopped = []
  let end, deactivate
  try {
    let schedule
    ;[deactivate, schedule] = await piece({ context, destination, onProgress: () => {}, sampleLibrary: {
      request: async () => ({
        'didgeridoobeats__vcsl-didgeridoo-sus': [sample, sample, sample],
        'itslucid-lofi-hats': [sample], 'itslucid-lofi-kick': [sample], 'itslucid-lofi-snare': [sample],
      }),
      save: () => { throw new Error('Prepared fixture unexpectedly rendered a sample') },
    } })
    transport.scheduleOnce = (callback, delay) => {
      scheduled.push({ callback, delay })
      return scheduled.length
    }
    Tone.ToneBufferSource.prototype.start = function (...args) {
      attacks.push(this)
      return sourceStart.call(this, ...args)
    }
    Tone.ToneBufferSource.prototype.stop = function (...args) {
      if (attacks.includes(this)) stopped.push(attacks.indexOf(this))
      return sourceStop.call(this, ...args)
    }
    end = schedule()
    const startDrone = scheduled.find(event => event.delay === '+1')
    if (!startDrone) throw new Error('Didgeridoo opening callback missing')
    window.generativeMusic.rng = () => (firstOrdinal + 0.1) / 3
    startDrone.callback()
    const recurrence = scheduled.at(-1)
    window.generativeMusic.rng = () => 0.1
    recurrence.callback()
    if (attacks.length !== 2) throw new Error(`Expected two real score-created sources; found ${attacks.length}`)
    // Exercise the actual score's completion callback without racing the
    // real-time clock. Both instances were created and started by Tone.
    attacks[0].onended()
    stopped.length = 0
    end()
    end = undefined
    return { attackCount: attacks.length, stopped: [...stopped] }
  } finally {
    end?.()
    deactivate?.()
    transport.scheduleOnce = scheduleOnce
    Tone.ToneBufferSource.prototype.start = sourceStart
    Tone.ToneBufferSource.prototype.stop = sourceStop
    for (const source of attacks) source.dispose()
    destination.dispose()
  }
}

/** Record the original score's source-only requests and actual Tone start
 * offsets. A test clip shorter than a possible authored offset distinguishes
 * intentional piano rests from a glissando request whose buffer cannot start. */
window.eyesClosedSource = async (distribution, rng, glissPath, singleGlissIndex = false) => {
  const piece = selectPiece(eyesClosedEsm, eyesClosedCjs, distribution)
  await Tone.start()
  const context = Tone.getContext()
  const gliss = glissPath
    ? await context.rawContext.decodeAudioData(await (await fetch(glissPath)).arrayBuffer())
    : context.createBuffer(1, 44100 * 2, 44100)
  const piano = context.createBuffer(1, 44100, 44100)
  if (!glissPath) gliss.getChannelData(0).fill(0.01)
  piano.getChannelData(0).fill(0.02)
  const index = { 'dan-tranh-gliss-ps': singleGlissIndex ? ['gliss-first'] : ['gliss-first', 'gliss-unused'], 'vsco2-piano-mf': { C2: 'piano-c2', G2: 'piano-g2' } }
  const requests = [], scoreStarts = [], nativeStarts = [], recurrence = []
  const library = createWebLibrary({ sampleIndex: selectGenerativeFmPlaybackSampleIndex('eyes-closed', index), provider: {
    request: async (_context, urls) => {
      requests.push(...urls)
      return urls.map(url => url.startsWith('gliss') ? gliss : piano)
    },
    save: () => { throw new Error('Eyes Closed has no rendered groups') },
  } })
  const destination = new Tone.Gain(0).toDestination()
  window.generativeMusic = { rng: () => rng }
  const transport = Tone.Transport
  const scheduleOnce = transport.scheduleOnce
  const toneStart = Tone.ToneBufferSource.prototype.start
  const nativeStart = AudioBufferSourceNode.prototype.start
  let end, deactivate
  try {
    let schedule
    ;[deactivate, schedule] = await piece({ context, destination, sampleLibrary: library, onProgress: () => {} })
    transport.scheduleOnce = (_callback, delay) => { recurrence.push(delay); return recurrence.length }
    Tone.ToneBufferSource.prototype.start = function (time, offset, duration, ...args) {
      scoreStarts.push({ time, offset, duration, bufferDuration: this.buffer.duration })
      return toneStart.call(this, time, offset, duration, ...args)
    }
    AudioBufferSourceNode.prototype.start = function (time, offset, ...args) {
      // Tone also starts internal control-signal buffers. Only the selected
      // glissando's exact decoded duration belongs to this source trace.
      if (this.buffer?.duration === gliss.duration) nativeStarts.push({ offset, duration: this.buffer.duration })
      return nativeStart.call(this, time, offset, ...args)
    }
    end = schedule()
    let sourceWindow
    if (glissPath) {
      // Measure the actual decoded window selected by the score's first
      // offset, at its original gain, including an out-of-range selection.
      const first = Math.floor(scoreStarts[0].offset * gliss.sampleRate)
      const last = Math.min(gliss.length, first + 8 * gliss.sampleRate)
      let peak = 0, sumSquares = 0, samples = 0
      for (let channel = 0; channel < gliss.numberOfChannels; channel++) {
        const data = gliss.getChannelData(channel)
        for (let frame = first; frame < last; frame++) {
          const value = data[frame]
          peak = Math.max(peak, Math.abs(value))
          sumSquares += value * value
          samples++
        }
      }
      sourceWindow = { duration: gliss.duration, channels: gliss.numberOfChannels, sampleRate: gliss.sampleRate,
        requestedOffset: scoreStarts[0].offset, frames: Math.max(0, last - first), peak, rms: samples ? Math.sqrt(sumSquares / samples) : 0 }
    }
    return { requests, scoreStarts, nativeStarts, recurrence: [...recurrence], sourceWindow }
  } finally {
    end?.()
    deactivate?.()
    transport.scheduleOnce = scheduleOnce
    Tone.ToneBufferSource.prototype.start = toneStart
    AudioBufferSourceNode.prototype.start = nativeStart
    destination.dispose()
  }
}

/** Inspect the actual Lullaby activation's offline input, using asymmetric
 * decoded AudioBuffers as the app providers do. The raw buffer property is
 * observable independently of the rendered waveform's playback direction. */
window.lullabyExplosionDirection = async (distribution) => {
  const piece = selectPiece(lullabyEsm, lullabyCjs, distribution)
  await Tone.start()
  const context = Tone.getContext()
  const bird = context.createBuffer(1, 44100 * 0.25, 44100)
  const piano = context.createBuffer(1, 44100 * 0.25, 44100)
  const first = context.createBuffer(1, 44100 * 0.25, 44100)
  const second = context.createBuffer(1, 44100 * 0.25, 44100)
  bird.getChannelData(0).fill(0.012)
  piano.getChannelData(0).fill(0.013)
  first.getChannelData(0)[0] = 0.1
  first.getChannelData(0)[first.length - 1] = 0.02
  second.getChannelData(0)[0] = 0.04
  second.getChannelData(0)[second.length - 1] = 0.03
  const destination = new Tone.Gain(0).toDestination()
  const nativeStart = AudioBufferSourceNode.prototype.start
  const renderInputs = []
  let deactivate
  try {
    AudioBufferSourceNode.prototype.start = function (...args) {
      const values = this.buffer?.getChannelData(0)
      if (values?.length === first.length && (values[0] > 0.019 || values.at(-1) > 0.019)) {
        renderInputs.push({ beginning: values[0], ending: values.at(-1) })
      }
      return nativeStart.call(this, ...args)
    }
    ;[deactivate] = await piece({ context, destination, onProgress: () => {}, sampleLibrary: {
      request: async () => ({ 'vsco2-piano-mf': { C3: piano }, birds: [bird], explosion: [first, second] }),
      save: () => {},
    } })
    return { renderInputs, rawProperty: first.reverse ?? null, firstBeginning: first.getChannelData(0)[0], firstEnding: first.getChannelData(0).at(-1) }
  } finally {
    deactivate?.()
    AudioBufferSourceNode.prototype.start = nativeStart
    destination.dispose()
  }
}

/** Exercise both compatible pack alternatives through the actual provider and
 * pinned score. Distinct buffer lengths identify the selected bird/explosion
 * and the recurring score's timings without modifying the complete indexes. */
window.lullabyOrdinalProjection = async (distribution, prepared) => {
  const piece = selectPiece(lullabyEsm, lullabyCjs, distribution)
  await Tone.start()
  const context = Tone.getContext()
  const buffers = {}
  for (const [key, seconds, value] of [
    ['bird-first', 7, 0.01], ['bird-unused', 8, 0.02],
    ['explosion-first', 0.5, 0.03], ['explosion-unused', 0.75, 0.04], ['piano-c3', 0.25, 0.05],
  ]) {
    const sample = context.createBuffer(1, Math.round(44100 * seconds), 44100)
    sample.getChannelData(0).fill(value)
    buffers[key] = sample
  }
  const prefix = prepared ? 'lullaby__' : ''
  const index = { [prefix + 'birds']: ['bird-first', 'bird-unused'], [prefix + 'explosion']: ['explosion-first', 'explosion-unused'], 'vsco2-piano-mf': { C3:'piano-c3' } }
  const requests = [], saved = [], recurrences = [], starts = []
  const library = createWebLibrary({ sampleIndex: selectGenerativeFmPlaybackSampleIndex('lullaby', index), provider: {
    request: async (_context, urls) => { requests.push(...urls); return urls.map(url => buffers[url]) },
    save: async entries => { saved.push(...entries.map(([key]) => key)) },
  } })
  const destination = new Tone.Gain(0).toDestination()
  window.generativeMusic = { rng: () => 0.5 }
  const transport = Tone.Transport, scheduleOnce = transport.scheduleOnce
  const toneStart = Tone.ToneBufferSource.prototype.start
  let deactivate, end
  try {
    let schedule
    ;[deactivate, schedule] = await piece({ context, destination, sampleLibrary: library, onProgress: () => {} })
    transport.scheduleOnce = (callback, delay) => { recurrences.push({ callback, delay }); return recurrences.length }
    Tone.ToneBufferSource.prototype.start = function (...args) {
      const bufferDuration = this.buffer.duration
      // The piano fixture has a distinct duration. The other two lengths are
      // source/ordinal-sensitive through both the rendered and fallback paths.
      if (bufferDuration !== 0.25) starts.push({ bufferDuration, rate:this.playbackRate.value, args })
      return toneStart.call(this, ...args)
    }
    end = schedule()
    const [birdRepeat, explosionRepeat] = recurrences.slice(-2)
    birdRepeat.callback()
    explosionRepeat.callback()
    return { requests:[...requests], saved:[...saved], starts, repeats:recurrences.slice(-2).map(event => event.delay), originalIndex:index }
  } finally {
    end?.()
    deactivate?.()
    Tone.ToneBufferSource.prototype.start = toneStart
    transport.scheduleOnce = scheduleOnce
    destination.dispose()
  }
}

/** The ordinary website build has no native asset define. Its actual pinned
 * Tone and standardized-audio-context Freeverb must retain Blob registration. */
window.webFreeverbRegistration = async () => {
  await Tone.start()
  const sample = Tone.getContext().createBuffer(1, 44100 * 0.25, 44100)
  sample.getChannelData(0).fill(0.01)
  const original = AudioWorklet.prototype.addModule
  const urls = []
  try {
    AudioWorklet.prototype.addModule = function (url, ...args) {
      urls.push(new URL(url, location.href).href)
      return original.call(this, url, ...args)
    }
    const result = await Tone.Offline(() => {
      const effect = new Tone.Freeverb({ roomSize:0.7, wet:0.5 }).toDestination()
      new Tone.ToneBufferSource(sample).connect(effect).start(0)
    }, 0.5, 1, 44100)
    let peak = 0
    for (const value of result.get().getChannelData(0)) peak = Math.max(peak, Math.abs(value))
    result.dispose()
    return { urls, peak }
  } finally {
    AudioWorklet.prototype.addModule = original
  }
}
