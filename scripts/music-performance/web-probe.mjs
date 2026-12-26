import { createSignalWindow, readSignalFrames } from './signal.mjs'
import { captureWitnessConfig, connectCaptureWitness, createCaptureWitnessState, createCaptureWitnessWindow, readCaptureWitnessFrames, completeCaptureWitnessWindow } from './capture-witness.mjs'
import { locateCaptureWitnessInterval } from './capture-witness-report.mjs'
import { locateConcurrentWitnessInterval } from './station-output-witness.mjs'

/** Playwright serializes this predicate. Only a transition after the trusted
 * Play belongs to this attempt, even when the toolbar retains an older state.
 * Preserve a fast failure that a later toolbar update could hide. */
export function playbackTerminal(controlCount) {
  const controls = window.__atmoPerformance.controls
  const play = controls.findIndex((control, index) => index >= controlCount && /^Play(?:\s|$)/i.test(control.label))
  if (play < 0) return false
  const attempt = controls.slice(play + 1)
  const failure = attempt.find(control => control.label === 'state:failed')
  if (failure) return failure
  // Recovery can reach playing again without another Play. Time the current
  // transition and wait if the toolbar has moved ahead of the observer.
  const latest = attempt.findLast(control => control.label.startsWith('state:'))
  if (latest?.label !== 'state:playing') return false
  const state = document.querySelector('[data-testid="music-player-toolbar"]')?.getAttribute('data-playback-state')
  return state === 'playing' ? latest : false
}

/** Tone 14.9.17 uses standardized-audio-context GainNode wrappers. Their
 * pinned `_nativeAudioNode` is the actual gain already connected to the mixer.
 * Do not pass a wrapper (or a merely AudioNode-shaped object) to a native tap. */
export function resolveStationOutputNode(node, NativeAudioNode) {
  const native = node instanceof NativeAudioNode ? node : node?._nativeAudioNode
  return native instanceof NativeAudioNode ? native : null
}

/** A silent parallel monitor samples the exact graph sent to WebAudio's device
 * destination. The production connection remains intact. No media replacement,
 * fake AudioContext, carrier interception, or forced activation is involved. */
export function buildWebProbe({ threshold = 0.0001, raw = false, rawToken = null, witness = false, stationOutputWitness = null } = {}) {
  if (witness && !raw) throw Error('Capture witness requires raw PCM recording.')
  if (stationOutputWitness !== null && (!witness || typeof stationOutputWitness !== 'string' || !stationOutputWitness)) throw Error('Station output witness requires one station and raw witnessed capture.')
  return `(${installProbe.toString()})(${JSON.stringify({ threshold, raw, rawToken, witness: witness ? captureWitnessConfig : null, stationOutputWitness })}, ${JSON.stringify(buildCaptureWorkletSource(witness))}, ${witness ? `(${connectCaptureWitness.toString()}), (${locateCaptureWitnessInterval.toString()})` : 'null, null'}, ${stationOutputWitness ? `(${locateConcurrentWitnessInterval.toString()}), (${resolveStationOutputNode.toString()})` : 'null, null'})`
}

/** Serialize the actual monitor processor for the isolated audio render scope. */
export function buildCaptureWorkletSource(witness = false) {
  return `
    ${createSignalWindow.toString()}
    ${readSignalFrames.toString()}
    ${witness ? `${createCaptureWitnessState.toString()}
    ${createCaptureWitnessWindow.toString()}
    ${readCaptureWitnessFrames.toString()}
    ${completeCaptureWitnessWindow.toString()}` : ''}
    (${registerCapture.toString()})()
  `
}

function registerCapture() {
  class CaptureProcessor extends globalThis.AudioWorkletProcessor {
    constructor(options) {
      super()
      this.threshold = options.processorOptions.threshold
      this.raw = options.processorOptions.raw
      this.window = null
      this.previous = []
      this.pcm = []
      this.witness = options.processorOptions.witness ? createCaptureWitnessState(options.processorOptions.witness) : null
    }
    process(inputs, outputs) {
      const channels = inputs[0]
      if (this.witness) {
        // Neither marker channel may ever contribute to monitor output.
        for (const output of outputs) for (const channel of output) channel.fill(0)
        if (!channels?.length && this.witness.frameOffset === 0) {
          readCaptureWitnessFrames(this.witness, null, inputs[1], outputs[0]?.[0]?.length ?? 0)
        } else if (channels?.length !== 2 || !channels[0]?.length || channels[1].length !== channels[0].length) this.witness.signalFaultQuanta += 1
      }
      if (!channels?.length || (this.witness && !channels[0]?.length)) return true
      if (!this.window) {
        this.window = createSignalWindow(globalThis.currentFrame, this.previous)
        if (this.witness) {
          this.window.firstAudibleOffset = null
          this.witnessWindow = createCaptureWitnessWindow(this.witness)
        }
      }
      readSignalFrames(this.window, channels, globalThis.currentFrame, this.threshold)
      if (this.witness) readCaptureWitnessFrames(this.witness, this.witnessWindow, inputs[1], channels[0].length)
      if (this.raw) {
        const stereo = new Float32Array(channels[0].length * 2)
        for (let i = 0; i < channels[0].length; i += 1) {
          stereo[i * 2] = channels[0][i]
          stereo[i * 2 + 1] = (channels[1] ?? channels[0])[i]
        }
        this.pcm.push(stereo)
      }
      if (this.window.frames >= globalThis.sampleRate / 10) {
        const { previous, ...reading } = this.window
        const pcm = this.raw ? new Float32Array(this.window.frames * 2) : null
        if (pcm) {
          let offset = 0
          for (const chunk of this.pcm) {
            pcm.set(chunk, offset)
            offset += chunk.length
          }
        }
        if (this.witness) reading.witness = completeCaptureWitnessWindow(this.witness, this.witnessWindow)
        this.port.postMessage({ ...reading, sampleRate: globalThis.sampleRate, pcm }, pcm ? [pcm.buffer] : [])
        this.previous = previous
        this.window = null
        this.pcm = []
      }
      return true
    }
  }

  globalThis.registerProcessor('atmo-performance-monitor', CaptureProcessor)
}

function installProbe({ threshold, raw, rawToken, witness, stationOutputWitness }, workletSource, connectWitness, locateWitnessInterval, locateConcurrentInterval, resolveOutputNode) {
  const documentId = crypto.randomUUID()
  const probe = window.__atmoPerformance = {
    documentId, timing: [], sampleDelivery: [], sampleCache: [], contexts: [], windows: [], controls: [], decoding: [], rendering: [], errors: [],
  }
  const pendingWrites = new Set()
  let sealed = false
  if (stationOutputWitness) {
    probe.stationOutput = { contexts: [], windows: [], errors: [], mixStates: [] }
    window.__massagelabStationOutputQa = { enabled: true, mixState: true }
    Object.defineProperty(probe, 'concurrentWitnessInterval', { value: locateConcurrentInterval })
    window.addEventListener('massagelab:atmosphere-mix-state', ({ detail }) => {
      probe.stationOutput.mixStates.push({ at: performance.now(), ...detail })
    })
  }
  Object.defineProperty(probe, 'snapshot', { value: async (final = false) => {
    // Seal every witnessed stream in this task before awaiting writes so
    // late worklet messages cannot extend the recorded raw file.
    if (witness && final) sealed = true
    // Capture the frame counts and the corresponding pending disk writes in
    // the same browser task, so later render windows cannot overtake the proof.
    const value = structuredClone(probe)
    await Promise.allSettled([...pendingWrites])
    value.errors = [...probe.errors]
    if (value.stationOutput) value.stationOutput.errors = [...probe.stationOutput.errors]
    return value
  } })
  if (witness) Object.defineProperty(probe, 'witnessedInterval', { value: (signal, holdSeconds, windows = probe.windows) => locateWitnessInterval(windows, signal, holdSeconds) })
  document.addEventListener('click', event => {
    const button = event.target instanceof Element && event.target.closest('button')
    const label = button && (button.getAttribute('aria-label') || button.textContent || '').trim()
    if (event.isTrusted && /^(Play|Stop|Pause|Next station|Previous station)(\s|$)/i.test(label || '')) {
      probe.controls.push({ label, observedAt: performance.now() })
    }
  }, true)
  window.addEventListener('massagelab:atmosphere-startup-timing', event => {
    probe.timing.push({ ...event.detail, observedAt: performance.now() })
  })
  window.addEventListener('massagelab:atmosphere-sample-delivery', event => {
    probe.sampleDelivery.push({ ...event.detail, observedAt: performance.now() })
  })
  window.addEventListener('massagelab:atmosphere-sample-cache', event => {
    probe.sampleCache.push({ ...event.detail, observedAt: performance.now() })
  })
  let lastState = null
  const observeState = () => {
    const state = document.querySelector('[data-testid="music-player-toolbar"]')?.getAttribute('data-playback-state') ?? null
    if (state !== lastState) {
      lastState = state
      probe.controls.push({ label: `state:${state}`, observedAt: performance.now() })
    }
  }
  new MutationObserver(observeState).observe(document, { attributes: true, attributeFilter: ['data-playback-state'], childList: true, subtree: true })
  const originalConnect = AudioNode.prototype.connect
  const originalDisconnect = AudioNode.prototype.disconnect
  const monitors = new WeakMap()
  const mirrored = new WeakMap()
  const worklets = new WeakMap()
  function loadMonitor(context) {
    if (!worklets.has(context)) {
      const url = URL.createObjectURL(new Blob([workletSource], { type: 'text/javascript' }))
      worklets.set(context, context.audioWorklet.addModule(url).finally(() => URL.revokeObjectURL(url)))
    }
    return worklets.get(context)
  }
  function contextRecord(context, id) {
    return { id, sampleRate: context.sampleRate, createdAt: performance.now(), attachedAt: null, firstCapturedFrame: null, capturedFrames: 0,
      stateChanges: [{ state: context.state, at: performance.now() }] }
  }
  // One monitor per aggregate context, plus a separately retired mixer
  // station tap when explicitly requested. Keep their raw/witness identities
  // and windows independent even when both share the same audio clock.
  function createMonitor(context, record, stream, stationGraph = null) {
    const stateChanged = () => record.stateChanges.push({ state: context.state, at: performance.now() })
    context.addEventListener('statechange', stateChanged)
    if (record.stateChanges.at(-1)?.state !== context.state) stateChanged()
    const input = context.createGain()
    input.channelCount = 2
    input.channelCountMode = 'explicit'
    let disposed = false
    let monitor = null
    let marker = null
    const ready = loadMonitor(context).then(() => {
      if (disposed) return
      monitor = new AudioWorkletNode(context, 'atmo-performance-monitor', {
        processorOptions: { threshold, raw, witness }, outputChannelCount: [2],
        ...(witness ? { numberOfInputs: 2, channelCount: 2, channelCountMode: 'explicit', channelInterpretation: 'discrete' } : {}),
      })
      monitor.port.onmessage = ({ data }) => {
        if (sealed) return
        const { pcm, ...reading } = data
        const timestamp = context.getOutputTimestamp?.()
        const validTimestamp = timestamp?.performanceTime > 0
        const clockOffsetMs = validTimestamp
          ? timestamp.performanceTime - timestamp.contextTime * 1000
          : performance.now() - context.currentTime * 1000
        record.firstCapturedFrame ??= reading.startFrame
        const result = {
          ...reading, contextId: record.id, fileFrameOffset: record.capturedFrames, clockOffsetMs, clockSource: validTimestamp ? 'output-timestamp' : 'context-time-estimate',
          receivedAt: performance.now(),
        }
        record.capturedFrames += reading.frames
        if (witness) record.witness.packetCount += 1
        stream.windows.push(result)
        if (pcm && window.__atmoWritePCM) {
          const bytes = new Uint8Array(pcm.buffer)
          let binary = ''
          for (let i = 0; i < bytes.length; i += 4096) binary += String.fromCharCode(...bytes.subarray(i, i + 4096))
          const write = window.__atmoWritePCM({ ...result, pcm: btoa(binary), token: rawToken, documentId, ...(stationGraph ? { stationGraph } : {}) })
            .catch(error => stream.errors.push(String(error))).finally(() => pendingWrites.delete(write))
          pendingWrites.add(write)
        }
      }
      monitor.onprocessorerror = () => stream.errors.push('AudioWorklet processor error')
      Reflect.apply(originalConnect, input, [monitor])
      if (witness) {
        marker = connectWitness(context, monitor, originalConnect, witness)
        record.witness = { ...witness, ...marker, packetCount: 0 }
      }
      // The processor outputs silence. Use originalConnect so this monitoring
      // output is not itself mirrored into the aggregate capture.
      Reflect.apply(originalConnect, monitor, [context.destination])
      record.attachedAt = performance.now()
    }).catch(error => stream.errors.push(`AudioWorklet: ${error}`))
    return { input, record, ready, dispose() {
      if (disposed) return
      disposed = true
      context.removeEventListener('statechange', stateChanged)
      try { marker?.dispose() }
      finally {
        try { input.disconnect() }
        finally { monitor?.disconnect() }
      }
    } }
  }
  function ensureMonitor(context) {
    if (monitors.has(context)) return monitors.get(context)
    const record = contextRecord(context, probe.contexts.length)
    probe.contexts.push(record)
    const recorder = createMonitor(context, record, probe)
    monitors.set(context, recorder)
    return recorder
  }
  if (stationOutputWitness) {
    const station = probe.stationOutput
    const branches = new Map()
    window.addEventListener('massagelab:atmosphere-station-output', ({ detail }) => {
      if (detail?.route !== 'mixer-station') return
      const node = resolveOutputNode(detail.output, AudioNode)
      if (detail.stationId !== stationOutputWitness || !Number.isSafeInteger(detail.graphId) || detail.graphId <= 0 ||
        branches.has(detail.graphId) || !node || !(node.context instanceof AudioContext)) {
        station.errors.push('Unexpected mixer station graph.')
        return
      }
      const context = node.context
      const aggregate = monitors.get(context)
      if (!aggregate) {
        station.errors.push('Mixer graph has no corresponding aggregate context.')
        return
      }
      const stationGraph = { graphId: detail.graphId, stationId: detail.stationId, route: detail.route, aggregateContextId: aggregate.record.id }
      const record = { ...contextRecord(context, detail.graphId), ...stationGraph, retiredAt: null, events: [] }
      station.contexts.push(record)
      const branch = { record, node, recorder: null }
      branches.set(record.graphId, branch)
      // The host binds the actual QA graph to the verified page before any
      // separate PCM writes are permitted. Do not attach a retired graph.
      const registration = Promise.resolve().then(() => window.__atmoRegisterStationOutput({ token: rawToken, documentId, contextId: record.id,
        sampleRate: record.sampleRate, ...stationGraph })).then(() => {
        if (record.retiredAt !== null) return
        const recorder = createMonitor(context, record, station, stationGraph)
        branch.recorder = recorder
        Reflect.apply(originalConnect, branch.node, [recorder.input])
      }).catch(error => station.errors.push(String(error))).finally(() => pendingWrites.delete(registration))
      pendingWrites.add(registration)
    })
    window.addEventListener('massagelab:atmosphere-handoff', ({ detail }) => {
      const branch = branches.get(detail?.graphId)
      if (!branch) return
      branch.record.events.push({ ...detail, at: performance.now() })
      if (detail.phase !== 'disposed' || branch.record.retiredAt !== null) return
      branch.record.retiredAt = performance.now()
      if (branch.recorder) {
        try {
          Reflect.apply(originalDisconnect, branch.node, [branch.recorder.input])
        } catch (error) { station.errors.push(String(error)) }
        try { branch.recorder.dispose() }
        catch (error) { station.errors.push(String(error)) }
      }
      // Keep the graph's evidence and identity guard, but no retired audio node.
      branch.node = null
      branch.recorder = null
    })
  }
  AudioNode.prototype.connect = function (target, ...args) {
    const result = Reflect.apply(originalConnect, this, [target, ...args])
    if (target instanceof AudioDestinationNode && this.context instanceof AudioContext) {
      try {
        const { input } = ensureMonitor(this.context)
        Reflect.apply(originalConnect, this, [input, args[0] ?? 0, 0])
        mirrored.set(this, input)
      } catch (error) { probe.errors.push(String(error)) }
    }
    return result
  }
  AudioNode.prototype.disconnect = function (...args) {
    const result = Reflect.apply(originalDisconnect, this, args)
    const input = mirrored.get(this)
    // The no-argument form already disconnects the mirrored branch.
    if (input && args[0] instanceof AudioDestinationNode) {
      try { Reflect.apply(originalDisconnect, this, [input, ...args.slice(1)]) } catch (error) { probe.errors.push(String(error)) }
    }
    return result
  }
  const decode = BaseAudioContext.prototype.decodeAudioData
  BaseAudioContext.prototype.decodeAudioData = function (data, ...callbacks) {
    const start = performance.now()
    const encodedBytes = data.byteLength
    const promise = Reflect.apply(decode, this, [data, ...callbacks])
    promise.then(buffer => probe.decoding.push({
      startedAt: start, elapsedMs: performance.now() - start, encodedBytes,
      decodedBytes: buffer.length * buffer.numberOfChannels * 4, channels: buffer.numberOfChannels,
    }), () => probe.decoding.push({ startedAt: start, elapsedMs: performance.now() - start, encodedBytes, failed: true }))
    return promise
  }
  const render = OfflineAudioContext.prototype.startRendering
  OfflineAudioContext.prototype.startRendering = function (...args) {
    const start = performance.now()
    const promise = Reflect.apply(render, this, args)
    promise.then(buffer => probe.rendering.push({
      startedAt: start, elapsedMs: performance.now() - start,
      renderedBytes: buffer.length * buffer.numberOfChannels * 4,
    }), () => probe.rendering.push({ startedAt: start, elapsedMs: performance.now() - start, failed: true }))
    return promise
  }
}
