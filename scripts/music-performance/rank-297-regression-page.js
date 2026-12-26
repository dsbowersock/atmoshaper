import * as Tone from 'tone'
import dronesEsm from '@generative-music/piece-drones-2/dist/esm.js'
import dronesCjs from '@generative-music/piece-drones-2/dist/cjs.js'

/** Keep the real audio nodes and public stage API. Control only the long
 * autonomous recurrence clock so the stop/replay regression stays brief. */
window.dronesOwnershipRegression = async (distribution) => {
  const piece = distribution === 'esm' ? dronesEsm : dronesCjs
  await Tone.start()
  const context = Tone.getContext()
  const destination = new Tone.Gain(0).toDestination()
  const makeBuffer = seconds => {
    const buffer = context.createBuffer(1, Math.round(seconds * context.sampleRate), context.sampleRate)
    const values = buffer.getChannelData(0)
    for (let i = 0; i < values.length; i++) values[i] = Math.sin(i * 0.03) * 0.01
    return buffer
  }
  const samples = Object.fromEntries(['C4', 'G4', 'C5', 'G5', 'E5'].map(note => [note, makeBuffer(note === 'C4' ? 0.08 : 2)]))
  window.generativeMusic = { rng: () => 0.5 }
  const transport = Tone.Transport
  const scheduleOnce = transport.scheduleOnce
  const start = Tone.BufferSource.prototype.start
  const queue = []
  const sources = []
  let deactivate, end
  try {
    transport.scheduleOnce = (callback, time) => { queue.push({ callback, time }); return queue.length }
    Tone.BufferSource.prototype.start = function (time, ...args) {
      const originalEnded = this.onended
      const row = { source: this, time, playbackRate: this.playbackRate.value, naturalEnded: false }
      this.onended = (...endedArgs) => {
        row.naturalEnded = true
        return originalEnded(...endedArgs)
      }
      sources.push(row)
      return start.call(this, time, ...args)
    }
    let schedule
    ;[deactivate, schedule] = await piece({ context, destination, sampleLibrary: {
      request: async () => ({ 'vsco2-violins-susvib': samples }),
    } })
    end = schedule()
    if (sources.length !== 5 || queue.length !== 8) throw new Error('Unexpected authored initial voices or recurrence count')
    const firstDeadline = performance.now() + 6000
    while (!sources[0].naturalEnded && performance.now() < firstDeadline) {
      await new Promise(resolve => setTimeout(resolve, 40))
    }
    const initialNaturallyEnded = sources.map(row => row.naturalEnded)
    queue[0].callback()
    queue[5].callback()
    const before = sources.map(row => ({ ended: row.naturalEnded, disposed: row.source.disposed }))
    end()
    const after = sources.map(row => ({ ended: row.naturalEnded, disposed: row.source.disposed }))
    queue.length = 0
    end = schedule()
    const replayStartCount = sources.length
    end()
    const replayDisposed = sources.slice(after.length).map(row => row.source.disposed)
    return {
      initialNaturallyEnded, before, after, replayStartCount, replayDisposed,
      starts: sources.map(({ time, playbackRate }) => ({ time, playbackRate })),
    }
  } finally {
    end?.()
    deactivate?.()
    transport.scheduleOnce = scheduleOnce
    Tone.BufferSource.prototype.start = start
    for (const row of sources) if (!row.source.disposed) row.source.dispose()
    destination.dispose()
  }
}
