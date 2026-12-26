import * as Tone from "tone"
import { getAtmosphereStationById } from "@/lib/atmosphere/stations"
import { getAtmoShaperProductionConcept } from "@/lib/atmoshaper/production-catalog-runtime"
import { prepareNativeAmbientPack } from "@/lib/native-ambient-source"
import { hasNativeStationPlayer } from "@/lib/native-station-catalog"
import { prepareNativeStationSamples } from "@/lib/native-station-sample-source"
import { createOfflineMediaStore, mediaUrl, OfflinePackVerificationError } from "@/lib/offline-media"
import { createOfflineAudioRuntime, StationRecoveryFailure } from "./offline-audio-runtime"

const regionalAmbientId = "moodist-heavy-rain"
type AudioPlayerWindow = Window & {
  AtmoShaperAudioHost?: { postMessage(message: string): void }
  atmoNativeAudio?: typeof player
}
const host = window as AudioPlayerWindow
const report = (message: string): void => host.AtmoShaperAudioHost?.postMessage(message)
const store = createOfflineMediaStore()
let output: Tone.Gain | undefined
let probe: Tone.Analyser | undefined
let playingToken = 0
let runtime: ReturnType<typeof createOfflineAudioRuntime> | undefined
let paused = false
let transportRevision = 0
let contextChange: Promise<void> = Promise.resolve()
const TRANSPORT_FADE_SECONDS = 0.08
const wait = (milliseconds: number) => new Promise<void>(resolve => setTimeout(resolve, milliseconds))
type Phase = { count: number; active: number; peakActive: number; elapsedMs: number; bytes: number }
type Preparation = { stationId: string; revision: number; startedAt: number; preparedAt: number | null; readyAt: number | null; phases: Record<string, Phase> }
let latestPreparation: Preparation | undefined

/** Service-document lifetime only. Record aggregate preparation counts and
 * elapsed operation times without retaining URLs, media bytes or user data. */
function beginPreparation(stationId: string, revision: number) {
  const preparation: Preparation = { stationId, revision, startedAt: performance.now(), preparedAt: null, readyAt: null, phases: {} }
  latestPreparation = preparation
  return {
    preparation,
    observe(name: string) {
      const phase = preparation.phases[name] ??= { count: 0, active: 0, peakActive: 0, elapsedMs: 0, bytes: 0 }
      phase.count++
      phase.active++
      phase.peakActive = Math.max(phase.peakActive, phase.active)
      const started = performance.now()
      return (bytes = 0) => {
        phase.active--
        phase.elapsedMs += performance.now() - started
        phase.bytes += bytes
      }
    },
  }
}

type StationRequest = { id: string; ownerKey: string; revision: number; preparation: Preparation; controller: AbortController; ready: boolean; savedOnly: boolean; savedDecodeFailed?: boolean; observe: ReturnType<typeof beginPreparation>["observe"] }
type MixRequest = { request: number; controller: AbortController; savedOnly: boolean; savedDecodeFailed?: boolean }
let stationRequest: StationRequest | undefined
let activeStation: StationRequest | undefined
// A canceled activation must settle, and a fading graph must retire, before
// another candidate may allocate; the shared sample permits remain bounded.
let stationWork: Promise<void> = Promise.resolve()
let stopped = false
const mix = new Map<string, MixRequest>()

function ensureSession(token: number) {
  if (playingToken === 0) playingToken = token
  return token === playingToken && !stopped
}

/** Order suspend/resume calls even when Android changes focus during startup. */
function updateContext() {
  const context = Tone.getContext().rawContext as AudioContext
  const change = contextChange.then(() => paused ? context.suspend() : context.resume())
  contextChange = change.catch(() => undefined)
  return change
}

function getRuntime() {
  if (runtime) return runtime
  output = new Tone.Gain(paused ? 0 : 1).toDestination()
  runtime = createOfflineAudioRuntime(store, {
    destination: output,
    continuousStations: true,
    activate: updateContext,
    bufferedAmbientRegionId: regionalAmbientId,
    prepareStationSamples: async (id, ownerKey) => {
      const request = stationRequest
      if (request?.id !== id || request.ownerKey !== ownerKey) throw new Error("The station request was superseded.")
      try {
        return await prepareNativeStationSamples({ id, kind: "station", station: getAtmosphereStationById(id) }, store, {
          signal: request.controller.signal,
          isOnline: request.savedOnly ? false : undefined,
          observe: request.observe,
          // The native interceptor strips this locally scoped marker before
          // opening the canonical upstream URL; source/cache keys stay intact.
          fetchImpl(input, init) {
            const url = new URL(mediaUrl(String(input)))
            url.searchParams.set("atmoStationRequest", String(request.revision))
            return fetch(url, init)
          },
        })
      } catch (error) {
        if (!request.savedOnly) throw error
        throw new OfflinePackVerificationError("Saved station samples could not be verified.", { cause: error })
      }
    },
    async reportSavedDecodeFailure(id, sample, ownerKey) {
      const request = ownerKey !== undefined && stationRequest?.ownerKey === ownerKey ? stationRequest : mix.get(id)
      if (!request) return
      request.savedDecodeFailed = true
      await store.markDecodeFailure(id, sample).catch(() => undefined)
    },
    prepareAmbientPack: async id => {
      const attempt = mix.get(id)
      try {
        return await prepareNativeAmbientPack({ id, kind: "ambient", concept: getAtmoShaperProductionConcept(id) }, store, {
          signal: attempt?.controller.signal,
          isOnline: attempt?.savedOnly ? false : undefined,
        })
      } catch (error) {
        if (!attempt?.savedOnly) throw error
        throw new OfflinePackVerificationError("Saved recordings could not be verified.", { cause: error })
      }
    },
  })
  return runtime
}

/** Cancel only the pending revision. The audible graph belongs to the
 * separately committed request, even while a new selection is preparing. */
function clearPending() {
  const previous = stationRequest
  if (!previous) return
  stationRequest = undefined
  previous.controller.abort()
  const retirement = previous.ownerKey === activeStation?.ownerKey ? undefined : runtime?.stop(previous.ownerKey)
  stationWork = Promise.allSettled([stationWork, retirement]).then(() => undefined)
}

function clearStation() {
  clearPending()
  const previous = activeStation
  activeStation = undefined
  if (previous) {
    previous.controller.abort()
    const retirement = runtime?.stop(previous.ownerKey)
    stationWork = Promise.allSettled([stationWork, retirement]).then(() => undefined)
  }
}

function reportLayerFailure(id: string, error?: unknown) {
  const attempt = mix.get(id)
  if (!attempt) return
  mix.delete(id)
  attempt.controller.abort()
  const status = attempt.savedDecodeFailed || error instanceof OfflinePackVerificationError ? "layer-unreadable" : "layer-failed"
  report(`${status}:${playingToken}:${attempt.request}`)
}

window.addEventListener("atmoshaper:offline-audio-error", event => reportLayerFailure((event as CustomEvent).detail.id))

/** The foreground service owns this document. The UI never loads this entry
 * and cannot create a second audio graph while reattaching to the service. */
const player = {
  play(id: string, token: number, revision: number, savedOnly = false) {
    if (!ensureSession(token)) return
    clearPending()
    if (activeStation?.id === id && activeStation.savedOnly === savedOnly) {
      report(`station-already-active:${token}:${revision}`)
      return
    }
    // For a source-mode replacement, keep the incumbent's graph alive until
    // the separately keyed candidate has prepared and can commit normally.
    const ownerKey = activeStation?.id === id ? `${id}#${savedOnly ? "saved" : "connected"}` : id
    const { preparation, observe } = beginPreparation(id, revision)
    const request: StationRequest = { id, ownerKey, revision, preparation, controller: new AbortController(), ready: false, savedOnly, observe }
    stationRequest = request
    stationWork = stationWork.then(async () => {
      if (stationRequest !== request) return
      try {
        const station = getAtmosphereStationById(id)
        if (!hasNativeStationPlayer(station)) throw new Error("This station has no supported native engine.")
        let lastProgress = -1
        const played = await getRuntime().play({ kind: "station", id, station: { runtime: { pieceId: station.runtime.pieceId } } },
          progress => {
            if (stationRequest !== request || !Number.isFinite(progress)) return
            const percent = Math.max(0, Math.min(99, Math.floor(progress * 100)))
            if (percent > lastProgress) {
              lastProgress = percent
              report(`station-progress:${token}:${revision}:${percent}`)
            }
          }, undefined, observe, ownerKey)
        if (stationRequest !== request) return
        if (!played) throw new Error("The station could not start.")
        request.ready = true
        preparation.preparedAt = performance.now()
        report(`station-ready:${token}:${revision}`)
      } catch (error) {
        if (stationRequest !== request) return
        stationRequest = undefined
        request.controller.abort()
        if (activeStation?.ownerKey !== ownerKey) await runtime?.stop(ownerKey).catch(() => undefined)
        const status = request.savedDecodeFailed || error instanceof OfflinePackVerificationError ? "station-unreadable" : "station-failed"
        report(`${status}:${token}:${revision}`)
      }
    })
  },

  /** Native authorizes a prepared candidate, but identity is published only
   * once the candidate has actually scheduled and begun its gain ramp. */
  commitStation(token: number, revision: number, sequential = false) {
    if (!ensureSession(token)) return
    const request = stationRequest
    if (!request?.ready || request.revision !== revision || paused) {
      report(`station-canceled:${token}:${revision}`)
      return
    }
    const transition = runtime!.commitStation(request.ownerKey, sequential, () => {
      stationRequest = undefined
      activeStation = request
      request.preparation.readyAt = performance.now()
      report(`station-committed:${token}:${revision}`)
    }).then(committed => {
      if (!committed) report(`station-canceled:${token}:${revision}`)
    }).catch(async error => {
      if (stationRequest === request) {
        stationRequest = undefined
        request.controller.abort()
        try {
          await runtime!.stop(request.ownerKey)
        } catch {
          report(`station-ownership-failed:${token}:${revision}`)
          return
        }
      }
      const owner = runtime!.activeStationKey()
      if (error instanceof StationRecoveryFailure && activeStation && owner === null) {
        activeStation.controller.abort()
        activeStation = undefined
        report(`station-recovery-failed:${token}:${revision}`)
      } else if (owner === (activeStation?.ownerKey ?? null)) {
        report(`station-failed:${token}:${revision}`)
      } else {
        // A missing or unexpected key alone cannot prove both graphs retired.
        report(`station-ownership-failed:${token}:${revision}`)
      }
    })
    stationWork = Promise.allSettled([stationWork, transition]).then(() => undefined)
  },

  cancelStation(token: number, revision: number) {
    if (token === playingToken && stationRequest?.revision === revision) clearPending()
  },

  stopStation(token: number) {
    if (token === playingToken) clearStation()
  },

  /** Service shutdown immediately revokes every start, then leaves a short
   * interval for audible handles to ramp out before the WebView closes. */
  stopAll(token: number) {
    if (!ensureSession(token)) return
    stopped = true
    clearStation()
    for (const [id, attempt] of mix) {
      attempt.controller.abort()
      void runtime?.stop(id).catch(() => undefined)
    }
    mix.clear()
    output?.gain.rampTo(0, TRANSPORT_FADE_SECONDS, Tone.immediate())
  },

  async setPaused(next: boolean, token: number, revision: number) {
    if (!ensureSession(token) || revision <= transportRevision) return
    transportRevision = revision
    paused = next
    try {
      if (next) {
        if (output) {
          output.gain.rampTo(0, TRANSPORT_FADE_SECONDS, Tone.immediate())
          await wait(Math.ceil(TRANSPORT_FADE_SECONDS * 1000) + 20)
          if (revision !== transportRevision || stopped) return
        }
        await updateContext()
      } else {
        await updateContext()
        if (revision !== transportRevision || stopped) return
        output?.gain.rampTo(1, TRANSPORT_FADE_SECONDS, Tone.immediate())
        report(`playing:${token}:${revision}`)
      }
    } catch {
      if (revision === transportRevision && !stopped) report(`transport-failed:${token}:${revision}`)
    }
  },

  async playLayer(id: string, kind: string, volume: number, token: number, request: number, savedOnly = false) {
    if (!ensureSession(token) || mix.has(id)) return
    const attempt = { request, controller: new AbortController(), savedOnly }
    mix.set(id, attempt)
    try {
      const validNoise = kind === "generated" && /^noise:(white|pink|brown)$/.test(id)
      // Android WebView's media elements request audio focus themselves and
      // suspend the foreground mix. This owner can only play buffer voices.
      const validAmbient = kind === "ambient" && (id === regionalAmbientId ||
        getAtmoShaperProductionConcept(id).playbackMode?.kind === "prebaked-intro-loop")
      if (!validNoise && !validAmbient) throw new Error("This sound is unavailable in the native mixer.")
      const played = await getRuntime().play({ id, kind }, undefined, volume)
      if (mix.get(id) !== attempt) return
      if (played) report(`layer-playing:${token}:${request}`)
      else reportLayerFailure(id)
    } catch (error) {
      if (mix.get(id) === attempt) reportLayerFailure(id, error)
    }
  },

  async stopLayer(id: string, token: number, request: number) {
    if (token !== playingToken) return
    const attempt = mix.get(id)
    try {
      if (attempt?.request === request) {
        mix.delete(id)
        attempt.controller.abort()
        await runtime?.stop(id)
      }
    } finally {
      report(`layer-stopped:${token}:${request}`)
    }
  },

  setLayerVolume(id: string, volume: number, token: number) {
    if (token === playingToken && mix.has(id)) runtime?.volume(id, volume)
  },

  /** Late debugger attachment can still read the service's aggregate phases. */
  preparationProbe() {
    return latestPreparation ? { ...latestPreparation, resources: runtime?.preparationStats() } : null
  },

  /** On-demand waveform evidence through the preview WebView debugger. This
   * taps the same gain feeding the device output and schedules no sound. */
  outputProbe() {
    const context = Tone.getContext()
    const result = {
      peak: 0, currentTime: context.currentTime, state: context.state,
      stationId: activeStation?.id ?? null, pendingStationId: stationRequest?.id ?? null,
      stationOutputs: context.state === "running" ? runtime?.stationProbes() ?? [] : [],
    }
    if (!output || context.state !== "running") return result
    if (!probe) {
      probe = new Tone.Analyser("waveform", 1024)
      output.connect(probe)
    }
    const data = probe.getValue() as Float32Array
    for (const value of data) result.peak = Math.max(result.peak, Math.abs(value))
    return result
  },
}

host.atmoNativeAudio = player
report("ready")
