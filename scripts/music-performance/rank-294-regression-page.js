import * as Tone from 'tone'
import documentaryEsm from '@generative-music/piece-documentary-films/dist/esm.js'
import documentaryCjs from '@generative-music/piece-documentary-films/dist/cjs.js'

/** Exercise the actual pinned score with a controllable transport/audio clock.
 * Tone's own time parser is retained at the sampler seam. Prepared synthetic
 * buffers remove unrelated offline rendering from this timing regression. */
window.documentaryTiming = async ({ distribution, initialClock }) => {
  const piece = distribution === 'esm' ? documentaryEsm : documentaryCjs
  await Tone.start()
  const context = Tone.getContext()
  const originalNow = context.now
  const transport = Tone.getTransport ? Tone.getTransport() : Tone.Transport
  const originalSchedule = transport.scheduleOnce
  const originalAttack = Tone.Sampler.prototype.triggerAttack
  const destination = new Tone.Gain(0).toDestination()
  const buffer = context.createBuffer(1, 4410, 44100)
  const groups = {
    'documentary-films__vsco2-trumpet-sus-mf': Object.fromEntries(['C2', 'D2', 'F2', 'G#2', 'C3', 'D3', 'F3', 'G#3'].map(note => [note, buffer])),
    'documentary-films__vsco2-trombone-sus-mf': Object.fromEntries(['C1', 'D1', 'F1', 'G#1'].map(note => [note, buffer])),
    'documentary-films__vsco2-tuba-sus-mf': { 'A#0': buffer },
  }
  window.generativeMusic = { rng: () => .5 }
  let elapsed = 0, nextId = 0, end, deactivate
  const queue = [], attacks = []
  try {
    let schedule
    ;[deactivate, schedule] = await piece({ context, destination, onProgress: () => {}, sampleLibrary: { request: async () => groups, save() {} } })
    context.now = () => initialClock + elapsed
    transport.scheduleOnce = (callback, delay) => {
      const at = typeof delay === 'string' && delay.startsWith('+') ? elapsed + Number(delay.slice(1)) : Number(delay)
      if (!Number.isFinite(at)) throw new Error(`Nonfinite score schedule: ${delay}`)
      queue.push({ at, callback })
      return ++nextId
    }
    Tone.Sampler.prototype.triggerAttack = function (note, time) {
      // ToneBufferSource.start converts this time via the same Tone context.
      // Record it without accumulating virtual future voices on a live device.
      const absoluteTime = this.toSeconds(time)
      attacks.push({ note, time, elapsed, audioClock: context.now(), absoluteTime, relativeTime: absoluteTime - context.now() })
      return this
    }
    end = schedule()
    let callbackCount = 0
    while (elapsed < 95) {
      // The seeded tuba repeats every 3.5s, alongside three phrase callbacks.
      if (++callbackCount > 40) throw new Error('Documentary virtual callback budget exhausted')
      queue.sort((a,b) => a.at - b.at)
      const next = queue.shift()
      if (!next) throw new Error('Documentary score stopped scheduling')
      elapsed = next.at
      next.callback(initialClock + elapsed)
    }
    return attacks
  } finally {
    end?.()
    deactivate?.()
    context.now = originalNow
    transport.scheduleOnce = originalSchedule
    Tone.Sampler.prototype.triggerAttack = originalAttack
    destination.dispose()
  }
}
