import * as Tone from 'tone'
import townsend from '@generative-music/piece-townsend/dist/esm.js'
import { sourceRole } from './rank-294-townsend-sources.mjs'

/** Hash the actual decoder output in the master's stereo Float32 frame order.
 * Preserve the input peak separately from the post-compressor destination. */
async function fingerprint(buffer) {
  if (buffer.numberOfChannels !== 2) throw new Error('Expected stereo Townsend media')
  const left = buffer.getChannelData(0)
  const right = buffer.getChannelData(1)
  const pcm = new Float32Array(buffer.length * 2)
  let peak = 0, atOrAboveFullScale = 0
  for (let frame = 0; frame < buffer.length; frame++) {
    const x = left[frame], y = right[frame]
    if (!Number.isFinite(x) || !Number.isFinite(y)) throw new Error('Nonfinite decoded PCM')
    pcm[2 * frame] = x
    pcm[2 * frame + 1] = y
    peak = Math.max(peak, Math.abs(x), Math.abs(y))
    if (Math.abs(x) >= 1) atOrAboveFullScale++
    if (Math.abs(y) >= 1) atOrAboveFullScale++
  }
  const digest = await crypto.subtle.digest('SHA-256', pcm)
  const pcmSha256 = Array.from(new Uint8Array(digest), byte => byte.toString(16).padStart(2, '0')).join('')
  return { pcmSha256, peak, atOrAboveFullScale }
}

/** Follow the actual guitar path to the offline destination. Collect settings
 * at connection time, before the wrapper automates its fade-in gain. */
function guitarPath(source, connections, destination) {
  const path = []
  let node = source
  for (const name of ['Limiter', 'Gain', 'Gain', 'Compressor', 'Destination']) {
    const link = connections.get(node)
    if (!link || link.node.name !== name) throw new Error('Incomplete guitar output path at ' + name)
    path.push(link.settings)
    node = link.node
  }
  if (node !== destination) throw new Error('Unexpected score destination')
  return path
}

/** Use the pinned score, wrapper, native decoders and real output graph.
 * A fresh page per case isolates the deprecated static Transport and RNG. */
window.renderTownsend = async ({ groups, rng, seconds }) => {
  const originalContext = Tone.getContext()
  const offline = new Tone.OfflineContext(2, seconds, 44100)
  const staticTransport = Tone.Transport
  const originalScheduleOnce = staticTransport.scheduleOnce
  const originalScheduleRepeat = staticTransport.scheduleRepeat
  const originalStart = Tone.ToneBufferSource.prototype.start
  const originalConnect = Tone.ToneAudioNode.prototype.connect
  const identities = new Map()
  const connections = new Map()
  const sourceStarts = []
  const schedules = []
  const samples = {}
  const decoded = []
  let path
  try {
    for (const [name, roles] of Object.entries(groups)) {
      samples[name] = Array.isArray(roles) ? [] : {}
      for (const [key, url] of Object.entries(roles)) {
        const response = await fetch(url)
        if (!response.ok) throw new Error(`Unavailable prepared sample ${name}/${key}`)
        const buffer = await offline.rawContext.decodeAudioData(await response.arrayBuffer())
        const role = `${name}/${key}`
        identities.set(buffer, role)
        samples[name][key] = buffer
        decoded.push({
          role, url, frames: buffer.length, sampleRate: buffer.sampleRate,
          channels: buffer.numberOfChannels, ...await fingerprint(buffer),
        })
      }
    }
    Tone.setContext(offline)
    window.generativeMusic = { rng: () => rng }
    // Route only the package's static scheduling calls to the offline clock.
    staticTransport.scheduleOnce = function (...args) {
      schedules.push({ method: 'once', now: offline.now(), time: args[1] })
      return offline.transport.scheduleOnce(...args)
    }
    staticTransport.scheduleRepeat = function (...args) {
      schedules.push({ method: 'repeat', now: offline.now(), time: args[1], offset: args[2] })
      return offline.transport.scheduleRepeat(...args)
    }
    Tone.ToneAudioNode.prototype.connect = function (node, ...args) {
      const settings = { name: node.name }
      if (node instanceof Tone.Gain) settings.gain = node.gain.value
      if (node instanceof Tone.Limiter || node instanceof Tone.Compressor) settings.threshold = node.threshold.value
      if (node instanceof Tone.Compressor) settings.ratio = node.ratio.value
      connections.set(this, { node, settings })
      return originalConnect.call(this, node, ...args)
    }
    Tone.ToneBufferSource.prototype.start = function (...args) {
      const role = sourceRole(identities, this.buffer.get())
      if (role.startsWith('townsend__acoustic-guitar-chords-cmaj/')) {
        path = guitarPath(this, connections, offline.destination)
      }
      sourceStarts.push({ role, now: offline.now(), start: this.toSeconds(args[0]), gain: args[3] ?? 1 })
      return originalStart.apply(this, args)
    }
    const [, schedule] = await townsend({
      context: offline, destination: offline.destination, onProgress: () => {},
      sampleLibrary: {
        request: async () => samples,
        save() { throw new Error('Prepared comparison unexpectedly rendered new source assets') },
      },
    })
    schedule()
    offline.transport.start(0)
    const buffer = (await offline.render(false)).get()
    const channels = buffer.numberOfChannels
    const size = 4 * buffer.length * channels
    const wave = new DataView(new ArrayBuffer(44 + size))
    const fourCC = (offset, value) => {
      for (let i = 0; i < 4; i++) wave.setUint8(offset + i, value.charCodeAt(i))
    }
    fourCC(0, 'RIFF')
    wave.setUint32(4, 36 + size, true)
    fourCC(8, 'WAVE')
    fourCC(12, 'fmt ')
    wave.setUint32(16, 16, true)
    wave.setUint16(20, 3, true)
    wave.setUint16(22, channels, true)
    wave.setUint32(24, buffer.sampleRate, true)
    wave.setUint32(28, buffer.sampleRate * channels * 4, true)
    wave.setUint16(32, channels * 4, true)
    wave.setUint16(34, 32, true)
    fourCC(36, 'data')
    wave.setUint32(40, size, true)
    const pcm = Array.from({ length: channels }, (_, channel) => buffer.getChannelData(channel))
    for (let i = 0; i < buffer.length; i++) {
      for (let channel = 0; channel < channels; channel++) {
        wave.setFloat32(44 + 4 * (i * channels + channel), pcm[channel][i], true)
      }
    }
    const response = await fetch('/score-output', { method: 'POST', body: wave.buffer })
    if (!response.ok) throw new Error('Score evidence write failed')
    return { decoded, sourceStarts, schedules, path }
  } finally {
    Tone.ToneAudioNode.prototype.connect = originalConnect
    Tone.ToneBufferSource.prototype.start = originalStart
    staticTransport.scheduleOnce = originalScheduleOnce
    staticTransport.scheduleRepeat = originalScheduleRepeat
    Tone.setContext(originalContext)
    await offline.close()
  }
}
