import * as Tone from 'tone'
import createWebLibrary from '@generative-music/web-library'
import gammaEsm from '@generative-music/piece-420hz-gamma-waves-for-big-brain/dist/esm.js'
import gammaCjs from '@generative-music/piece-420hz-gamma-waves-for-big-brain/dist/cjs.js'
import awashEsm from '@generative-music/piece-awash/dist/esm.js'
import awashCjs from '@generative-music/piece-awash/dist/cjs.js'
import { selectGenerativeFmPlaybackSampleIndex } from '../../lib/atmosphere/generative-fm-sample-index.js'

function distinctSample(context, ordinal, seconds) {
  const buffer = context.createBuffer(1, Math.round(seconds * 44100), 44100)
  const pcm = buffer.getChannelData(0)
  for (let i = 0; i < pcm.length; i++) pcm[i] = 0.01 * (ordinal + 1) * Math.sin(i * (ordinal + 1) * 0.013)
  return buffer
}

/** Exercise the actual pinned web library request and schedule callbacks with
 * distinct PCM and durations. Both original and optimized activated scores
 * must select the same wave twice and retain its timing and musical fades. */
window.gammaOrdinalRegression = async ({ distribution, projected }) => {
  const piece = distribution === 'esm' ? gammaEsm : gammaCjs
  await Tone.start()
  const context = Tone.getContext()
  const destination = new Tone.Gain(0).toDestination()
  const noteSample = distinctSample(context, 8, 0.6)
  const first = distinctSample(context, 0, 8)
  const waves = [first, ...Array.from({ length: 6 }, (_, index) => distinctSample(context, index + 1, 9 + index))]
  const originalIndex = {
    waves: waves.map((_, index) => `wave-${index}`),
    'vsco2-piano-mf': { C3: 'piano-c3', C4: 'piano-c4' },
    'sso-chorus-male': { D3: 'chorus-d3', D4: 'chorus-d4' },
  }
  const requests = []
  const sampleIndex = projected ? selectGenerativeFmPlaybackSampleIndex('420hz-gamma-waves-for-big-brain', originalIndex) : originalIndex
  const library = createWebLibrary({ sampleIndex, provider: {
    async request(_context, urls) {
      requests.push(...urls)
      return urls.map(url => url.startsWith('wave-') ? waves[Number(url.slice(5))] : noteSample)
    },
    save() { throw new Error('The pinned Gamma score requests only direct samples') },
  } })
  const transport = Tone.Transport
  const scheduleOnce = transport.scheduleOnce
  const start = Tone.ToneBufferSource.prototype.start
  const events = []
  const attacks = []
  const audio = []
  let deactivate, end
  transport.scheduleOnce = (callback, delay) => {
    events.push({ callback, delay })
    return events.length
  }
  window.generativeMusic = { rng: () => 0.2 }
  try {
    let schedule
    ;[deactivate, schedule] = await piece({ context, destination, onProgress: () => {}, sampleLibrary: library })
    Tone.ToneBufferSource.prototype.start = function (time, offset, duration) {
      if (this.buffer.duration >= 8) {
        const pcm = this.buffer.get()
        attacks.push({ time, offset, duration, rate: this.playbackRate.value, fadeIn: this.fadeIn, fadeOut: this.fadeOut, sampleSeconds: pcm.duration })
        audio.push(pcm.getChannelData(0).slice())
      }
      return start.call(this, time, offset, duration)
    }
    end = schedule()
    if (attacks.length !== 1) throw new Error('Expected the first authored wave to start')
    const firstRecurrence = events.at(-1)
    firstRecurrence.callback()
    const secondRecurrence = events.at(-1)
    const pcmDigests = await Promise.all(audio.map(async pcm => {
      const digest = await crypto.subtle.digest('SHA-256', pcm.buffer)
      return [...new Uint8Array(digest)].map(value => value.toString(16).padStart(2, '0')).join('')
    }))
    return { requests, attacks, recurrences: [firstRecurrence.delay, secondRecurrence.delay], pcmDigests, packWaveCount: originalIndex.waves.length }
  } finally {
    end?.()
    deactivate?.()
    transport.scheduleOnce = scheduleOnce
    Tone.ToneBufferSource.prototype.start = start
    destination.dispose()
  }
}

/** Observe actual Awash source activation before the bounded local recipe
 * render. Constructor-only Reverb can race its impulse generation, so retain
 * every saved role's signal evidence even when a role is silent. */
window.awashConstructorProbe = async distribution => {
  const piece = distribution === 'esm' ? awashEsm : awashCjs
  await Tone.start()
  const context = Tone.getContext()
  const destination = new Tone.Gain(0).toDestination()
  const notes = ['C3', 'D#3', 'G3', 'A#3', 'C4', 'D#4', 'G4', 'A#4']
  const samples = {
    'dry-guitar-vib': Object.fromEntries(notes.map((note, index) => [note, distinctSample(context, index, 0.8)])),
    'vcsl-ocean-drum': Array.from({ length: 3 }, (_, index) => distinctSample(context, index + 8, 4 + index)),
  }
  const saved = []
  const generate = Tone.Reverb.prototype.generate
  let generationCount = 0
  let randomState = 29103017
  const originalRandom = Math.random
  Math.random = () => {
    randomState = (Math.imul(randomState, 1664525) + 1013904223) >>> 0
    return randomState / 4294967296
  }
  Tone.Reverb.prototype.generate = function (...args) {
    generationCount++
    return generate.apply(this, args)
  }
  let deactivate
  try {
    window.generativeMusic = { rng: () => 0.2 }
    ;[deactivate] = await piece({ context, destination, onProgress: () => {}, sampleLibrary: {
      request: async () => samples,
      save(groups) {
        for (const [name, collection] of groups) for (const [role, sample] of Object.entries(collection)) {
          const pcm = sample.get()
          let peak = 0, energy = 0, nonFinite = 0
          for (let channel = 0; channel < pcm.numberOfChannels; channel++) for (const value of pcm.getChannelData(channel)) {
            if (!Number.isFinite(value)) nonFinite++
            peak = Math.max(peak, Math.abs(value))
            energy += value * value
          }
          saved.push({ name, role, duration: pcm.duration, peak, energy, nonFinite })
        }
      },
    } })
    return { saved, generationCount }
  } finally {
    deactivate?.()
    Tone.Reverb.prototype.generate = generate
    Math.random = originalRandom
    destination.dispose()
  }
}
