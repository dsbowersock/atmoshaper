import { createSignalWindow, readSignalFrames } from './signal.mjs'

/** A silent parallel monitor samples the exact graph sent to WebAudio's device
 * destination. The production connection remains intact. No media replacement,
 * fake AudioContext, carrier interception, or forced activation is involved. */
export function buildWebProbe({ threshold = 0.0001, raw = false, rawToken = null } = {}) {
  return `(${installProbe.toString()})(${JSON.stringify({ threshold, raw, rawToken })}, ${JSON.stringify(`
    ${createSignalWindow.toString()}
    ${readSignalFrames.toString()}
    (${registerCapture.toString()})()
  `)})`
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
    }
    process(inputs) {
      const channels = inputs[0]
      if (!channels?.length) return true
      this.window ??= createSignalWindow(globalThis.currentFrame, this.previous)
      readSignalFrames(this.window, channels, globalThis.currentFrame, this.threshold)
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

function installProbe({ threshold, raw, rawToken }, workletSource) {
  const documentId = crypto.randomUUID()
  const probe = window.__atmoPerformance = {
    documentId, timing: [], sampleDelivery: [], sampleCache: [], contexts: [], windows: [], controls: [], decoding: [], rendering: [], errors: [],
  }
  const pendingWrites = new Set()
  Object.defineProperty(probe, 'snapshot', { value: async () => {
    // Capture the frame counts and the corresponding pending disk writes in
    // the same browser task, so later render windows cannot overtake the proof.
    const value = structuredClone(probe)
    await Promise.allSettled([...pendingWrites])
    value.errors = [...probe.errors]
    return value
  } })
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
  function ensureMonitor(context) {
    if (monitors.has(context)) return monitors.get(context)
    const record = { id: probe.contexts.length, sampleRate: context.sampleRate, createdAt: performance.now(), attachedAt: null, firstCapturedFrame: null, capturedFrames: 0,
      stateChanges: [{ state: context.state, at: performance.now() }] }
    context.addEventListener('statechange', () => record.stateChanges.push({ state: context.state, at: performance.now() }))
    probe.contexts.push(record)
    const input = context.createGain()
    input.channelCount = 2
    input.channelCountMode = 'explicit'
    monitors.set(context, { input })
    const url = URL.createObjectURL(new Blob([workletSource], { type: 'text/javascript' }))
    context.audioWorklet.addModule(url).then(() => {
      const monitor = new AudioWorkletNode(context, 'atmo-performance-monitor', {
        processorOptions: { threshold, raw }, outputChannelCount: [2],
      })
      monitor.port.onmessage = ({ data }) => {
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
        probe.windows.push(result)
        if (pcm && window.__atmoWritePCM) {
          const bytes = new Uint8Array(pcm.buffer)
          let binary = ''
          for (let i = 0; i < bytes.length; i += 4096) binary += String.fromCharCode(...bytes.subarray(i, i + 4096))
          const write = window.__atmoWritePCM({ ...result, pcm: btoa(binary), token: rawToken, documentId }).catch(error => probe.errors.push(String(error))).finally(() => pendingWrites.delete(write))
          pendingWrites.add(write)
        }
      }
      monitor.onprocessorerror = () => probe.errors.push('AudioWorklet processor error')
      Reflect.apply(originalConnect, input, [monitor])
      Reflect.apply(originalConnect, monitor, [context.destination])
      record.attachedAt = performance.now()
    }).catch(error => probe.errors.push(`AudioWorklet: ${error}`)).finally(() => URL.revokeObjectURL(url))
    return monitors.get(context)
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
