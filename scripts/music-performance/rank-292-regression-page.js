import * as Tone from 'tone'
import createWebLibrary from '@generative-music/web-library'
import { selectGenerativeFmPlaybackSampleIndex } from '../../lib/atmosphere/generative-fm-sample-index.js'
import pulseEsm from '@generative-music/piece-pulse-code-modulation/dist/esm.js'
import pulseCjs from '@generative-music/piece-pulse-code-modulation/dist/cjs.js'
import westernEsm from '@generative-music/piece-western-medicine/dist/esm.js'
import westernCjs from '@generative-music/piece-western-medicine/dist/cjs.js'
import recipe from './priority-rank-292.json'

/** Exercise the exact installed piece activation with prepared samples and a
 * controlled clock. The score and real Tone attack validation remain active. */
function scoreClock() {
  const transport = Tone.Transport
  const original = transport.scheduleOnce
  const events = []
  transport.scheduleOnce = (callback, delay) => {
    const seconds = Number(String(delay).replace(/^\+/, ''))
    if (!Number.isFinite(seconds)) throw new Error('Nonfinite score recurrence')
    events.push({ callback, delay: seconds })
    return events.length
  }
  return { events, restore: () => { transport.scheduleOnce = original } }
}

function preparedSamples(piece, createSample) {
  return Object.fromEntries(recipe[piece].rendered.map(({ group, notes }) => [
    group, Object.fromEntries(notes.map(note => [note, createSample(group, note)])),
  ]))
}

window.pulseCodeRegression = async ({ distribution, mode }) => {
  const piece = distribution === 'esm' ? pulseEsm : pulseCjs
  await Tone.start()
  const context = Tone.getContext()
  const destination = new Tone.Gain(0).toDestination()
  const sample = context.createBuffer(1, 4800, 48000)
  sample.getChannelData(0).fill(0.01)
  const samples = preparedSamples('pulse-code-modulation', () => sample)
  const initialAttacks = [], melodyAttacks = [], randomCalls = []
  const attack = Tone.Sampler.prototype.triggerAttack
  let phase = 'initial'
  Tone.Sampler.prototype.triggerAttack = function (note, ...args) {
    (phase === 'initial' ? initialAttacks : melodyAttacks).push(note)
    return attack.call(this, note, ...args)
  }
  const clock = scoreClock()
  let deactivate, end
  try {
    let schedule
    window.generativeMusic = { rng: () => 0.2 }
    ;[deactivate, schedule] = await piece({ context, destination, sampleLibrary: {
      request: async () => samples,
      save: () => { throw new Error('Prepared samples unexpectedly rendered') },
    }, onProgress: () => {} })
    // The first 24 choices are the drone recurrence intervals. The next
    // chooses a compatible scale, then seven choices admit its pitch classes.
    const selections = Array(25).fill(0.2)
    if (mode === 'empty') selections.push(...Array(7).fill(0.99))
    else if (mode === 'singleton') selections.push(0.2, ...Array(6).fill(0.99))
    else selections.push(...Array(7).fill(0.2))
    window.generativeMusic.rng = () => {
      const value = selections.shift() ?? 0.2
      randomCalls.push(value)
      return value
    }
    end = schedule()
    if (clock.events.length !== 26 || initialAttacks.length !== 24) {
      throw new Error('Expected 24 drone, one chord and one filter recurrence')
    }
    phase = 'melody'
    let error, firstMelodyAttacks
    try {
      clock.events[24].callback() // First chord's melodic branch.
      firstMelodyAttacks = [...melodyAttacks]
      const successor = clock.events[26]
      if (!successor || successor.delay <= 0) throw new Error('Missing next chord')
      successor.callback()
      if (!clock.events[27]) throw new Error('Missing next chord transition')
      clock.events[27].callback()
    } catch (problem) { error = problem.message }
    return {
      mode, initialAttacks, firstMelodyAttacks, melodyAttacks,
      successorDelays: clock.events.slice(26).map(event => event.delay),
      randomCalls: randomCalls.length, error,
    }
  } finally {
    end?.()
    deactivate?.()
    clock.restore()
    Tone.Sampler.prototype.triggerAttack = attack
    destination.dispose()
  }
}

/** Use asymmetrical note-specific waveforms to distinguish original and
 * reversed native sources. Two overlapping attacks of one prepared note must
 * leave both the first source and the cached media unchanged. */
window.westernMedicineRegression = async distribution => {
  const piece = distribution === 'esm' ? westernEsm : westernCjs
  await Tone.start()
  const context = Tone.getContext()
  const destination = new Tone.Gain(0).toDestination()
  const records = []
  const samples = preparedSamples('western-medicine', (group, note) => {
    const sample = context.createBuffer(1, 4800, 48000)
    const id = records.length + 1
    const raw = sample.getChannelData(0)
    for (let frame = 0; frame < raw.length; frame++) raw[frame] = id / 1000 + frame / raw.length * 0.0005
    records.push({ group, note, sample, original: raw.slice() })
    return sample
  })
  const start = AudioBufferSourceNode.prototype.start
  const starts = []
  AudioBufferSourceNode.prototype.start = function (...args) {
    if (this.buffer?.length === 4800) {
      const raw = this.buffer.getChannelData(0)
      const id = Math.round(Math.min(raw[0], raw.at(-1)) * 1000)
      starts.push({ id, buffer: this.buffer, reversed: raw[0] > raw.at(-1) })
    }
    return start.apply(this, args)
  }
  const clock = scoreClock()
  let deactivate, end
  try {
    let schedule
    window.generativeMusic = { rng: () => 0.1 }
    ;[deactivate, schedule] = await piece({ context, destination, sampleLibrary: {
      request: async () => samples, save: () => { throw new Error('Unexpected render') },
    }, onProgress: () => {} })
    end = schedule()
    const choices = [0.1, 0.9, 0.1]
    window.generativeMusic.rng = () => choices.shift() ?? 0.1
    clock.events[0].callback() // Play the same harmonic note forward.
    const harmonicId = records.findIndex(row => row.group.endsWith('__guitar-harmonics') && row.note === 'C4') + 1
    const harmonics = starts.filter(row => row.id === harmonicId)
    const unchanged = records.every(({ sample, original }) => sample.getChannelData(0).every((value, i) => value === original[i]))
    const stable = harmonics.every(row => {
      const values = row.buffer.getChannelData(0)
      const original = records[harmonicId - 1].original
      return values.every((value, i) => value === original[row.reversed ? original.length - i - 1 : i])
    })
    return { unchanged, stable, harmonicDirections: harmonics.map(row => row.reversed), totalStarts: starts.length }
  } finally {
    end?.()
    deactivate?.()
    clock.restore()
    AudioBufferSourceNode.prototype.start = start
    destination.dispose()
  }
}

import springEsm from '@generative-music/piece-spring-again/dist/esm.js'
import springCjs from '@generative-music/piece-spring-again/dist/cjs.js'
import stratosphericEsm from '@generative-music/piece-stratospheric/dist/esm.js'
import stratosphericCjs from '@generative-music/piece-stratospheric/dist/cjs.js'
import streamEsm from '@generative-music/piece-stream-of-consciousness/dist/esm.js'
import streamCjs from '@generative-music/piece-stream-of-consciousness/dist/cjs.js'
import { createGenerativeFmScheduleScope, generativeFmTransportOwner, runGenerativeFmEndStage } from '../../lib/atmosphere/generative-fm-transport-owner.js'
import { createStationTransportScope } from '../../lib/offline-station-transport.js'

function sineSample(context, seconds) {
  const sample = context.createBuffer(1, Math.round(seconds * 44100), 44100)
  const data = sample.getChannelData(0)
  for (let frame = 0; frame < data.length; frame++) data[frame] = 0.01 * Math.sin(frame * 0.013)
  return sample
}

/** Exercise the same advancing/stopped Transport lifecycle that the Music
 * runtime owns, including actual Tone attacks after same-context replays. */
window.springAgainTrace = async distribution => {
  const piece = distribution === 'esm' ? springEsm : springCjs
  await Tone.start()
  const context = Tone.getContext()
  const transport = Tone.Transport
  const destination = new Tone.Gain(1).toDestination()
  const analyser = new Tone.Analyser('waveform', 1024)
  destination.connect(analyser)
  const sample = sineSample(context, 0.4)
  const samples = {
    ...preparedSamples('spring-again', () => sample),
    'vsco2-violins-susvib': { C3: sample },
    'vsco2-cello-susvib-f': { C1: sample },
  }
  const original = Tone.Sampler.prototype.triggerAttack
  const attacks = []
  Tone.Sampler.prototype.triggerAttack = function (note, ...args) {
    attacks.push({ note, seconds: transport.seconds })
    return original.call(this, note, ...args)
  }
  const receipts = []
  let keepScope
  const options = { start: () => transport.start(), stop: () => transport.stop(Tone.immediate()) }
  const wait = ms => new Promise(resolve => setTimeout(resolve, ms))
  try {
    window.generativeMusic = { rng: () => 0.2 }
    for (const mode of ['cold', 'replay', 'replay2', 'advancing']) {
      if (mode === 'advancing') {
        keepScope = createGenerativeFmScheduleScope(transport)
        generativeFmTransportOwner.acquire(transport, keepScope, options)
        await wait(150)
      }
      const [deactivate, schedule] = await piece({ context, destination, onProgress: () => {}, sampleLibrary: {
        request: async () => samples, save: () => { throw new Error('Unexpected render') },
      } })
      const before = attacks.length
      const advancing = transport.state === 'started'
      const scope = createGenerativeFmScheduleScope(transport, { pieceId: 'spring-again', transportAdvancing: advancing, transportStopped: transport.state === 'stopped' })
      let end, peak = 0
      try {
        end = scope.run(schedule)
        generativeFmTransportOwner.acquire(transport, scope, options)
        for (let interval = 0; interval < 16; interval++) {
          await wait(125)
          for (const value of analyser.getValue()) peak = Math.max(peak, Math.abs(value))
        }
        receipts.push({ mode, advancing, attacks: attacks.slice(before), peak })
      } finally {
        generativeFmTransportOwner.release(transport, scope)
        if (end) runGenerativeFmEndStage(transport, (callback, time) => {
          const delay = Math.max(0, Number(time) - Tone.now())
          return window.setTimeout(() => callback(Tone.now()), delay * 1000)
        }, end)
        deactivate()
        await wait(200)
      }
    }
    return receipts
  } finally {
    if (keepScope) generativeFmTransportOwner.release(transport, keepScope)
    Tone.Sampler.prototype.triggerAttack = original
    analyser.dispose()
    destination.dispose()
  }
}

/** Reproduce the exact negative-zero Transport-time residue measured in the
 * real Music warm replay. Inject only the stopped seconds getter during initial
 * registration; actual pinned Tone creates and dispatches its native events. */
window.springResetResidueRegression = async distribution => {
  const piece = distribution === 'esm' ? springEsm : springCjs
  await Tone.start()
  const context = Tone.getContext()
  const transport = Tone.Transport
  const destination = new Tone.Gain(1).toDestination()
  const analyser = new Tone.Analyser('waveform', 1024)
  destination.connect(analyser)
  const sample = sineSample(context, 0.4)
  const samples = {
    ...preparedSamples('spring-again', () => sample),
    'vsco2-violins-susvib': { C3: sample },
    'vsco2-cello-susvib-f': { C1: sample },
  }
  const residue = -8 * Number.EPSILON
  const initial = [], invoked = [], ticks = [], attacks = []
  const add = transport._addEvent
  const clock = transport._clock
  const clockCallback = clock.callback
  const attack = Tone.Sampler.prototype.triggerAttack
  let recordInitial = false
  let end, deactivate, scope
  const options = { start: () => transport.start(), stop: () => transport.stop(Tone.immediate()) }
  try {
    if (context.transport !== transport || transport.state !== 'stopped') throw new Error('Expected stopped pinned Transport')
    window.generativeMusic = { rng: () => 0.2 }
    let schedule
    ;[deactivate, schedule] = await piece({ context, destination, onProgress: () => {}, sampleLibrary: {
      request: async () => samples, save: () => { throw new Error('Unexpected render') },
    } })
    transport._addEvent = function (event, timeline) {
      if (recordInitial) {
        const id = event.id
        initial.push({ id, tick: event.time, floatTick: event.floatTime })
        const callback = event.callback
        event.callback = function (time) {
          invoked.push({ id, time })
          return callback.call(this, time)
        }
      }
      return add.call(this, event, timeline)
    }
    clock.callback = function (time, tick) {
      if (ticks.length < 5) ticks.push(tick)
      return clockCallback.call(this, time, tick)
    }
    Tone.Sampler.prototype.triggerAttack = function (note, ...args) {
      attacks.push(note)
      return attack.call(this, note, ...args)
    }
    scope = createGenerativeFmScheduleScope(transport, { pieceId: 'spring-again', transportStopped: true })
    const originalSeconds = Object.getOwnPropertyDescriptor(transport, 'seconds')
    Object.defineProperty(transport, 'seconds', { configurable: true, get: () => residue })
    try {
      recordInitial = true
      end = scope.run(schedule)
    } finally {
      recordInitial = false
      if (originalSeconds) Object.defineProperty(transport, 'seconds', originalSeconds)
      else Reflect.deleteProperty(transport, 'seconds')
    }
    generativeFmTransportOwner.acquire(transport, scope, options)
    let peak = 0
    for (let interval = 0; interval < 16; interval++) {
      await new Promise(resolve => setTimeout(resolve, 125))
      for (const value of analyser.getValue()) peak = Math.max(peak, Math.abs(value))
    }
    return { residue, initial, invoked, ticks, attacks, peak }
  } finally {
    if (scope) generativeFmTransportOwner.release(transport, scope)
    if (end) runGenerativeFmEndStage(transport, (callback, time) => {
      const delay = Math.max(0, Number(time) - Tone.now())
      return window.setTimeout(() => callback(Tone.now()), delay * 1000)
    }, end)
    deactivate?.()
    transport._addEvent = add
    clock.callback = clockCallback
    Tone.Sampler.prototype.triggerAttack = attack
    analyser.dispose()
    destination.dispose()
  }
}

/** Diagnose the active short brush substitution by recording the actual
 * native Tone source's duration and the score's scheduled recurrence. */
window.streamStirTrace = async ({ distribution, seconds }) => {
  const piece = distribution === 'esm' ? streamEsm : streamCjs
  await Tone.start()
  const context = Tone.getContext()
  const destination = new Tone.Gain(0).toDestination()
  const sample = sineSample(context, 0.4)
  const stir = sineSample(context, seconds)
  const samples = {
    'stream-of-consciousness__snare-brush-stir': Array(28).fill(stir),
    'stream-of-consciousness__vsco2-piano-mf-reverse': Object.fromEntries(recipe['stream-of-consciousness'].rendered[1].notes.map(note => [note, sample])),
    'stream-of-consciousness__vsco2-piano-mf-low': Object.fromEntries(recipe['stream-of-consciousness'].rendered[2].notes.map(note => [note, sample])),
    'snare-brush-hit-p': Array(28).fill(sample),
    'ride-brush-p': Array(25).fill(sample),
  }
  const clock = scoreClock()
  const start = Tone.ToneBufferSource.prototype.start
  const starts = []
  Tone.ToneBufferSource.prototype.start = function (time, offset, duration) {
    if (Math.abs(this.buffer.duration - seconds) < 1 / 44100) {
      starts.push({ time, offset, duration, fadeIn: this.fadeIn, fadeOut: this.fadeOut, sampleSeconds: this.buffer.duration })
    }
    return start.call(this, time, offset, duration)
  }
  let end, deactivate, receipt
  try {
    window.generativeMusic = { rng: () => 0.2 }
    let schedule
    ;[deactivate, schedule] = await piece({ context, destination, onProgress: () => {}, sampleLibrary: {
      request: async () => samples, save: () => { throw new Error('Unexpected render') },
    } })
    end = schedule()
    const successor = clock.events[0]
    successor.callback()
    receipt = { seconds, starts, firstDelay: successor.delay, recurrence: clock.events.at(-1).delay }
  } finally {
    try { end?.() } catch (error) { if (receipt) receipt.cleanupError = error.message; else throw error }
    deactivate?.()
    clock.restore()
    Tone.ToneBufferSource.prototype.start = start
    destination.dispose()
  }
  return receipt
}

/** A short reversed piano render is a valid input that makes the score defer
 * the source start. Stop the stage with both started and queued piano voices. */
window.streamReverseCleanupRegression = async distribution => {
  const piece = distribution === 'esm' ? streamEsm : streamCjs
  await Tone.start()
  const context = Tone.getContext()
  const destination = new Tone.Gain(0).toDestination()
  const short = sineSample(context, 0.4)
  const ordinary = sineSample(context, 0.6)
  const samples = {
    'stream-of-consciousness__snare-brush-stir': Array(28).fill(sineSample(context, 20)),
    'stream-of-consciousness__vsco2-piano-mf-reverse': Object.fromEntries(recipe['stream-of-consciousness'].rendered[1].notes.map(note => [note, short])),
    'stream-of-consciousness__vsco2-piano-mf-low': Object.fromEntries(recipe['stream-of-consciousness'].rendered[2].notes.map(note => [note, ordinary])),
    'snare-brush-hit-p': Array(28).fill(ordinary),
    'ride-brush-p': Array(25).fill(ordinary),
  }
  const clock = scoreClock()
  const start = Tone.ToneBufferSource.prototype.start
  const dispose = Tone.ToneBufferSource.prototype.dispose
  let starts = 0, disposals = 0
  const isReverse = source => Math.abs(source.buffer?.duration - 0.4) < 1 / 44100
  Tone.ToneBufferSource.prototype.start = function (...args) {
    if (isReverse(this)) starts++
    return start.apply(this, args)
  }
  Tone.ToneBufferSource.prototype.dispose = function (...args) {
    if (isReverse(this)) disposals++
    return dispose.apply(this, args)
  }
  let end, deactivate
  try {
    window.generativeMusic = { rng: () => 0.2 }
    let schedule
    ;[deactivate, schedule] = await piece({ context, destination, onProgress: () => {}, sampleLibrary: {
      request: async () => samples, save: () => { throw new Error('Unexpected render') },
    } })
    end = schedule()
    if (starts !== 0) throw new Error('Expected delayed reverse piano starts')
    clock.events[1].callback()
    if (starts !== 1) throw new Error('Expected first delayed reverse piano start')
    const stale = clock.events[2].callback
    let cleanupError, staleError
    try { end() } catch (error) { cleanupError = error.message }
    try { stale() } catch (error) { staleError = error.message }
    return { cleanupError, staleError, starts, disposals }
  } finally {
    deactivate?.()
    clock.restore()
    Tone.ToneBufferSource.prototype.start = start
    Tone.ToneBufferSource.prototype.dispose = dispose
    destination.dispose()
  }
}

/** The actual pinned piece consumes stir ordinal zero on either source
 * alternative. The Music projection must drop only the unreachable fetches,
 * with the same first source, authored attack and recurrence. */
window.streamProjectionRegression = async ({ distribution, branch, projected }) => {
  const piece = distribution === 'esm' ? streamEsm : streamCjs
  await Tone.start()
  const context = Tone.getContext()
  const destination = new Tone.Gain(0).toDestination()
  const seconds = branch === 'prepared' ? 20 : 0.803
  const ordinary = sineSample(context, 0.6)
  const first = sineSample(context, seconds)
  const second = sineSample(context, 0.5)
  const third = sineSample(context, 0.7)
  const stirGroup = branch === 'prepared' ? 'stream-of-consciousness__snare-brush-stir' : 'snare-brush-stir'
  const originalIndex = {
    [stirGroup]: ['stir-first', 'stir-second', 'stir-third'],
    'stream-of-consciousness__vsco2-piano-mf-reverse': Object.fromEntries(recipe['stream-of-consciousness'].rendered[1].notes.map(note => [note, 'reverse-' + note])),
    'stream-of-consciousness__vsco2-piano-mf-low': Object.fromEntries(recipe['stream-of-consciousness'].rendered[2].notes.map(note => [note, 'low-' + note])),
    'snare-brush-hit-p': ['hit-first', 'hit-second', 'hit-third'],
    'ride-brush-p': ['ride-first', 'ride-second', 'ride-third'],
  }
  const requests = []
  const sampleIndex = projected ? selectGenerativeFmPlaybackSampleIndex('stream-of-consciousness', originalIndex) : originalIndex
  const library = createWebLibrary({ sampleIndex, provider: {
    async request(_context, urls) {
      requests.push(...urls)
      return urls.map(url => ({ 'stir-first': first, 'stir-second': second, 'stir-third': third })[url] ?? ordinary)
    },
    save() {},
  } })
  const clock = scoreClock()
  const start = Tone.ToneBufferSource.prototype.start
  const originalRandom = Math.random
  let randomState = 292035
  Math.random = () => {
    randomState = (Math.imul(randomState, 1664525) + 1013904223) >>> 0
    return randomState / 4294967296
  }
  let end, deactivate, output
  try {
    window.generativeMusic = { rng: () => 0.2 }
    let schedule
    ;[deactivate, schedule] = await piece({ context, destination, onProgress: () => {}, sampleLibrary: library })
    Tone.ToneBufferSource.prototype.start = function (time, offset, duration) {
      if (Math.abs(this.buffer.duration - seconds) < 1 / 44100) {
        if (output) throw new Error('Unexpected additional stir start')
        const pcm = this.buffer.get()
        const frameValues = new Float32Array(pcm.length * pcm.numberOfChannels)
        for (let channel = 0; channel < pcm.numberOfChannels; channel++) frameValues.set(pcm.getChannelData(channel), channel * pcm.length)
        output = { time, offset, duration, fadeIn: this.fadeIn, fadeOut: this.fadeOut, sampleSeconds: pcm.duration, frameValues }
      }
      return start.call(this, time, offset, duration)
    }
    end = schedule()
    if (!output) throw new Error('The expected ordinal-zero stir never started')
    const { frameValues, ...attack } = output
    const pcmDigest = await crypto.subtle.digest('SHA-256', frameValues.buffer)
    return { requests, attack, recurrence: clock.events[0].delay,
      pcmSha256: [...new Uint8Array(pcmDigest)].map(value => value.toString(16).padStart(2, '0')).join('') }
  } finally {
    end?.()
    deactivate?.()
    clock.restore()
    Math.random = originalRandom
    Tone.ToneBufferSource.prototype.start = start
    destination.dispose()
  }
}

/** Recreate the actual installed advancing-clock residue relative to an
 * already dispatched tick. Only inject the Transport position during the
 * three initial registrations; pinned Tone dispatches the live clock and
 * the real Spring score, sampler and analyser run normally. */
window.springNativeAdvancingRegression = async ({ distribution, mode }) => {
  const piece = distribution === 'esm' ? springEsm : springCjs
  await Tone.start()
  const context = Tone.getContext(), transport = Tone.Transport
  const destination = new Tone.Gain(1).toDestination()
  const analyser = new Tone.Analyser('waveform', 1024)
  destination.connect(analyser)
  const sample = sineSample(context, 0.4)
  const samples = {
    ...preparedSamples('spring-again', () => sample),
    'vsco2-violins-susvib': { C3: sample },
    'vsco2-cello-susvib-f': { C1: sample },
  }
  const clock = transport._clock
  const clockCallback = clock.callback, add = transport._addEvent
  const attack = Tone.Sampler.prototype.triggerAttack
  const initial = [], invoked = [], ticks = [], attacks = []
  let lastProcessedTick, recordInitial = false, recordTicks = false
  let deactivate, end, scope
  const wait = ms => new Promise(resolve => setTimeout(resolve, ms))
  try {
    if (context.transport !== transport || transport.state !== 'stopped') throw new Error('Expected pinned Transport')
    window.generativeMusic = { rng: () => 0.2 }
    let schedule
    ;[deactivate, schedule] = await piece({ context, destination, onProgress: () => {}, sampleLibrary: {
      request: async () => samples, save: () => { throw new Error('Unexpected render') },
    } })
    clock.callback = function (time, tick) {
      lastProcessedTick = tick
      if (recordTicks && ticks.length < 96) ticks.push(tick)
      return clockCallback.call(this, time, tick)
    }
    transport._addEvent = function (event, timeline) {
      if (recordInitial) {
        const id = event.id
        initial.push({ id, tick: event.time, floatTick: event.floatTime })
        const callback = event.callback
        event.callback = function (time) {
          invoked.push({ id, time })
          return callback.call(this, time)
        }
      }
      return add.call(this, event, timeline)
    }
    Tone.Sampler.prototype.triggerAttack = function (note, ...args) {
      attacks.push(note)
      return attack.call(this, note, ...args)
    }
    transport.start()
    for (let attempt = 0; attempt < 20 && lastProcessedTick === undefined; attempt++) await wait(25)
    if (transport.state !== 'started' || lastProcessedTick === undefined) throw new Error('Expected advancing live pinned clock')
    const previousTick = lastProcessedTick
    const ticksPerSecond = transport.PPQ * transport.bpm.value / 60
    // The failing native trace was float 7813.12, with 7813 already
    // dispatched. A positive control uses the same relative 50ms lead.
    const measuredFraction = 0.12
    const position = (previousTick + measuredFraction) / ticksPerSecond
      + (mode === 'future-control' ? 0.05 : 0)
    scope = createStationTransportScope(transport, {
      pieceId: 'spring-again', transportAdvancing: mode === 'candidate',
    })
    const secondsDescriptor = Object.getOwnPropertyDescriptor(transport, 'seconds')
    Object.defineProperty(transport, 'seconds', { configurable: true, get: () => position })
    try {
      recordInitial = recordTicks = true
      end = scope.run(schedule)
    } finally {
      recordInitial = false
      if (secondsDescriptor) Object.defineProperty(transport, 'seconds', secondsDescriptor)
      else Reflect.deleteProperty(transport, 'seconds')
    }
    // Native startScheduling calls start even for an advancing transport.
    transport.start()
    let peak = 0
    for (let interval = 0; interval < 16; interval++) {
      await wait(125)
      for (const value of analyser.getValue()) peak = Math.max(peak, Math.abs(value))
    }
    return { previousTick, measuredFraction, ticksPerSecond, position, initial, invoked, ticks, attacks, peak }
  } finally {
    scope?.stop()
    if (end) runGenerativeFmEndStage(transport, (callback, time) => {
      const delay = Math.max(0, Number(time) - Tone.now())
      return window.setTimeout(() => callback(Tone.now()), delay * 1000)
    }, end)
    deactivate?.()
    transport.stop(Tone.immediate())
    transport._addEvent = add
    clock.callback = clockCallback
    Tone.Sampler.prototype.triggerAttack = attack
    analyser.dispose()
    destination.dispose()
  }
}

/** The installed Stratospheric source normalizes two 11-role groups to one
 * relative-zero initial event each. Reproduce the actual measured negative
 * stopped residue with the pinned score and an unchanged seeded RNG. */
window.stratosphericStoppedResidueRegression = async ({ distribution, mode }) => {
  const piece = distribution === 'esm' ? stratosphericEsm : stratosphericCjs
  await Tone.start()
  const context = Tone.getContext(), transport = Tone.Transport
  const destination = new Tone.Gain(1).toDestination()
  const analyser = new Tone.Analyser('waveform', 1024)
  destination.connect(analyser)
  const sample = sineSample(context, 0.4)
  const samples = {
    'stratospheric__guitar-coil-spank': Array(11).fill(sample),
    'stratospheric__guitar-dusty': Array(11).fill(sample),
  }
  const initial = [], invoked = [], ticks = [], starts = [], draws = []
  let seed = 292031
  const clock = transport._clock, callback = clock.callback, add = transport._addEvent
  const sourceStart = AudioBufferSourceNode.prototype.start
  let scope, end, deactivate, recording = false
  const options = { start: () => transport.start(), stop: () => transport.stop(Tone.immediate()) }
  try {
    if (context.transport !== transport || transport.state !== 'stopped') throw Error('Expected stopped pinned Transport')
    window.generativeMusic = { rng: () => {
      seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0
      const value = seed / 4294967296
      draws.push(value)
      return value
    } }
    let schedule
    ;[deactivate, schedule] = await piece({ context, destination, onProgress: () => {}, sampleLibrary: {
      request: async () => samples, save: () => { throw Error('Unexpected render') },
    } })
    transport._addEvent = function (event, timeline) {
      if (recording) {
        const id = event.id
        initial.push({ id, tick: event.time, floatTick: event.floatTime })
        const original = event.callback
        event.callback = function (time) { invoked.push({ id, time }); return original.call(this, time) }
      }
      return add.call(this, event, timeline)
    }
    clock.callback = function (time, tick) {
      if (ticks.length < 64) ticks.push(tick)
      return callback.call(this, time, tick)
    }
    AudioBufferSourceNode.prototype.start = function (...args) {
      if (this.context instanceof AudioContext && this.buffer?.duration >= 0.3) starts.push({ duration: this.buffer.duration, rate: this.playbackRate.value })
      return Reflect.apply(sourceStart, this, args)
    }
    const residue = (mode === 'positive-control' ? 8 : -8) * Number.EPSILON
    scope = createGenerativeFmScheduleScope(transport, { pieceId: 'stratospheric', transportStopped: mode === 'candidate' })
    const descriptor = Object.getOwnPropertyDescriptor(transport, 'seconds')
    Object.defineProperty(transport, 'seconds', { configurable: true, get: () => residue })
    try {
      recording = true
      end = scope.run(schedule)
    } finally {
      recording = false
      if (descriptor) Object.defineProperty(transport, 'seconds', descriptor)
      else Reflect.deleteProperty(transport, 'seconds')
    }
    generativeFmTransportOwner.acquire(transport, scope, options)
    let peak = 0
    for (let interval = 0; interval < 16; interval++) {
      await new Promise(resolve => setTimeout(resolve, 125))
      for (const value of analyser.getValue()) peak = Math.max(peak, Math.abs(value))
    }
    return { residue, initial, invoked, ticks, starts, draws, peak }
  } finally {
    if (scope) generativeFmTransportOwner.release(transport, scope)
    if (end) runGenerativeFmEndStage(transport, (callback, time) => {
      const delay = Math.max(0, Number(time) - Tone.now())
      return window.setTimeout(() => callback(Tone.now()), delay * 1000)
    }, end)
    deactivate?.()
    transport._addEvent = add
    clock.callback = callback
    AudioBufferSourceNode.prototype.start = sourceStart
    analyser.dispose()
    destination.dispose()
  }
}
