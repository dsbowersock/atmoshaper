import * as Tone from 'tone'
import awashEsm from '@generative-music/piece-awash/dist/esm.js'
import awashCjs from '@generative-music/piece-awash/dist/cjs.js'

async function measure(buffer) {
  let peak = 0, energy = 0, nonFinite = 0
  const pcm = new Float32Array(buffer.length * buffer.numberOfChannels)
  for (let channel = 0; channel < buffer.numberOfChannels; channel++) {
    const values = buffer.getChannelData(channel)
    pcm.set(values, channel * buffer.length)
    for (const value of values) {
      if (!Number.isFinite(value)) nonFinite++
      peak = Math.max(peak, Math.abs(value))
      energy += value * value
    }
  }
  const digest = await crypto.subtle.digest('SHA-256', pcm.buffer)
  return { duration: buffer.duration, frames: buffer.length, sampleRate: buffer.sampleRate, channels: buffer.numberOfChannels,
    peak, rms: Math.sqrt(energy / pcm.length), nonFinite,
    channelMajorFloat32Sha256: [...new Uint8Array(digest)].map(value => value.toString(16).padStart(2, '0')).join('') }
}

/** Actual pinned Awash activation, using verified complete original guitar and
 * ocean drum WAVs. Observe the parent offline context just before it renders;
 * the implementation's nested impulse context must finish before that point.
 * The probes do not await or wrap the real generate()/render() return values. */
window.awashRealSourceProof = async ({ distribution, sourceIndex, seed }) => {
  const piece = distribution === 'esm' ? awashEsm : awashCjs
  const context = new Tone.Context({ sampleRate: 44100 })
  Tone.setContext(context)
  let deactivate
  const originalRandom = Math.random
  const originalGenerate = Tone.Reverb.prototype.generate
  const originalRender = Tone.OfflineContext.prototype.render
  const randomSource = (() => {
    let state = seed, draws = 0
    return { next() { draws++; state = (Math.imul(state, 1664525) + 1013904223) >>> 0; return state / 4294967296 }, snapshot() { return { state, draws } } }
  })()
  let destination
  const samples = {}, sourceStats = [], savedBuffers = [], generation = [], renderStarts = []
  const effectsByParentContext = new Map()
  try {
    await Tone.start()
    destination = new Tone.Gain(0).toDestination()
    for (const [group, collection] of Object.entries(sourceIndex)) {
      const source = Array.isArray(collection) ? [] : {}
      for (const [key, url] of Object.entries(collection)) {
        const response = await fetch(url)
        if (!response.ok) throw new Error('Verified local source missing')
        const buffer = await context.rawContext.decodeAudioData(await response.arrayBuffer())
        source[key] = buffer
        sourceStats.push({ group, key, url, ...await measure(buffer) })
      }
      samples[group] = source
    }
    window.generativeMusic = { rng: () => .2 }
    Math.random = () => randomSource.next()
    Tone.Reverb.prototype.generate = function (...args) {
      effectsByParentContext.set(this.context, this)
      generation.push({ decay: this.decay, preDelay: this.preDelay, wet: this.wet.value })
      return originalGenerate.apply(this, args)
    }
    Tone.OfflineContext.prototype.render = function (...args) {
      const effect = effectsByParentContext.get(this)
      if (effect) {
        renderStarts.push({ impulsePresent: Boolean(effect._convolver.buffer), impulseDuration: effect._convolver.buffer?.duration ?? null,
          decay: effect.decay, preDelay: effect.preDelay, wet: effect.wet.value })
      }
      return originalRender.apply(this, args)
    }
    ;[deactivate] = await piece({ context, destination, onProgress() {}, sampleLibrary: {
      request: async () => samples,
      save(groups) {
        for (const [group, collection] of groups) for (const [role, sample] of Object.entries(collection)) {
          savedBuffers.push({ group, role, pcm: sample.get() })
        }
      },
    } })
    // Read the final waveform only after activation and all constructor/render
    // traces were captured. This avoids introducing extra awaits in rendering.
    const random = randomSource.snapshot()
    const saved = []
    for (const row of savedBuffers) saved.push({ group: row.group, role: row.role, ...await measure(row.pcm) })
    return { sourceStats, generation, renderStarts, random, saved }
  } finally {
    deactivate?.()
    Tone.Reverb.prototype.generate = originalGenerate
    Tone.OfflineContext.prototype.render = originalRender
    Math.random = originalRandom
    destination?.dispose()
    await context.close()
  }
}
