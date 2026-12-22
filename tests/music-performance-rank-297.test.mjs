import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { runInNewContext } from 'node:vm'
import test from 'node:test'
import { createGenerativeFmScheduleScope } from '../lib/atmosphere/generative-fm-transport-owner.js'

const require = createRequire(import.meta.url)

/** Execute the installed score and utilities unchanged against a deterministic
 * audio-node lifecycle. The real Tone browser regression covers audio separately. */
function loadDronesLifecycle() {
  const sources = []
  const scheduled = new Map()
  let nextId = 0
  const transport = {
    scheduleOnce(callback, time) { scheduled.set(++nextId, { callback, time }); return nextId },
    clear(id) { scheduled.delete(id) },
    state: 'started',
  }
  class AudioNode {
    gain = { value: 0, cancelScheduledValues() {}, setValueAtTime() {}, linearRampToValueAtTime() {}, dispose() {} }
    connect() { return this }
    start() { return this }
    dispose() {}
  }
  class BufferSource extends AudioNode {
    disposals = 0
    constructor() { super(); sources.push(this) }
    set(options) { Object.assign(this, options); return this }
    start(time) { this.time = time; return this }
    dispose() { this.disposals++ }
    finish() { this.onended(); this.dispose() }
  }
  class AudioBuffer {}
  class ToneAudioBuffers {
    constructor(samples) { this.samples = samples }
    get(note) { return this.samples[note] }
  }
  const context = {}
  const Tone = {
    context, getContext: () => context, now: () => 0, Transport: transport,
    Filter: AudioNode, AutoFilter: AudioNode, LFO: AudioNode, Gain: AudioNode, Compressor: AudioNode,
    BufferSource, ToneAudioBuffers, ToneAudioBuffer: class {},
    Midi(note) {
      const pitch = { C: 0, D: 2, E: 4, G: 7 }[note[0]]
      return { toMidi: () => (Number(note[1]) + 1) * 12 + pitch }
    },
    intervalToFrequencyRatio: interval => 2 ** (interval / 12),
  }
  const window = { generativeMusic: { rng: () => 0.5 } }
  function load(name, dependencies) {
    const filename = require.resolve(name)
    const packageRequire = createRequire(filename)
    const packageModule = { exports: {} }
    runInNewContext(readFileSync(filename, 'utf8'), {
      module: packageModule, exports: packageModule.exports, AudioBuffer, window, console,
      require: dependency => dependencies[dependency] ?? packageRequire(dependency),
    }, { filename })
    return packageModule.exports
  }
  const utilities = load('@generative-music/utilities', { tone: Tone })
  const piece = load('@generative-music/piece-drones-2', { tone: Tone, '@generative-music/utilities': utilities })
  const sample = new AudioBuffer()
  return { sources, transport, scheduled, activate: () => piece({ context, destination: new AudioNode(), sampleLibrary: {
    request: async () => ({ 'vsco2-violins-susvib': { C4: sample, C5: sample } }),
  } }) }
}

test('Drones II retires all still-playing initial and recurring voices before replay', async () => {
  const { sources, transport, scheduled, activate } = loadDronesLifecycle()
  const [deactivate, schedule] = await activate()
  const scope = createGenerativeFmScheduleScope(transport, { pieceId: 'drones-2' })
  const end = scope.run(schedule)
  assert.equal(sources.length, 5)
  const [firstRecurrence, , , , , firstLaterDrone] = [...scheduled.values()]
  firstRecurrence.callback()
  firstLaterDrone.callback()
  assert.equal(sources.length, 7)
  assert.ok(sources.every(source => source.time === '+1'))
  assert.deepEqual(sources.map(source => source.reverse), [false, false, false, false, false, false, true])
  sources[0].finish()
  scope.clear()
  end()
  assert.deepEqual(sources.map(source => source.disposals), Array(7).fill(1))
  end()
  assert.deepEqual(sources.map(source => source.disposals), Array(7).fill(1))

  const replayScope = createGenerativeFmScheduleScope(transport, { pieceId: 'drones-2' })
  const endReplay = replayScope.run(schedule)
  assert.equal(sources.length, 12)
  replayScope.clear()
  endReplay()
  deactivate()
  assert.deepEqual(sources.map(source => source.disposals), Array(12).fill(1))
})
