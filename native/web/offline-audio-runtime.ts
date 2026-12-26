import * as Tone from "tone"
import createWebLibrary from "@generative-music/web-library"
import { selectGenerativeFmPlaybackSampleIndex } from "@/lib/atmosphere/generative-fm-sample-index"
import { loadGenerativeFmPieceModule } from "@/lib/atmosphere/generative-fm-piece-loader"
import { createAmbientAtmoShaperAdapter } from "@/lib/atmoshaper/ambient-audio-runtime"
import type { AtmoShaperProductionSource } from "@/lib/atmoshaper/production-catalog-runtime"
import { createGeneratedAtmoShaperAdapter } from "@/lib/atmoshaper/generated-audio-runtime"
import { mediaUrl, readVerifiedOfflinePack, type PreparationObserver } from "@/lib/offline-media"
import { createStationTransportScope } from "@/lib/offline-station-transport"
import { createNativePreparationQueue, createNativeDecodedSampleCache } from "@/lib/native-station-preparation"
import type { InputNode } from "tone/build/esm/core/context/ToneAudioNode"

/** Both station graphs retired after sequential scheduling and recovery failed. */
export class StationRecoveryFailure extends AggregateError {}

type Handle = { stop(): Promise<void>; volume(value: number): void }
type StationHandle = Handle & {
  stationId: string
  startScheduling(): void; endScheduling(): void; fadeIn(): void; fadeOut(): Promise<void>
  probe(): { peak: number; gain: number; scheduled: boolean }
}
function stationHandle(handle: Handle | undefined): StationHandle | undefined {
  return handle && "startScheduling" in handle ? handle as StationHandle : undefined
}
const STATION_FADE_SECONDS = 0.2
const waitForFade = () => new Promise<void>(resolve => setTimeout(resolve, STATION_FADE_SECONDS * 1000 + 20))
type PackFile = { url: string; data: ArrayBuffer }
type SavedSample = { revision: string; url: string; sha256: string }
type StationSamples = {
  sampleIndex: Awaited<ReturnType<typeof readVerifiedOfflinePack>>["sampleIndex"]
  has(url: string): boolean
  read(url: string): Promise<ArrayBuffer>
  savedSample?(url: string): SavedSample | undefined
  size?(url: string): number
  cacheIdentity?(url: string): string | undefined
}
// Match the website's conservative -60..-12 dB station output policy.
const stationGain = (value: number) => value <= 0 ? 0 : 10 ** ((-60 + Math.max(0, Math.min(1, value)) * 48) / 20)
const isDecodeFailure = (error: unknown) => error instanceof DOMException && error.name === "EncodingError"

/** One app-owned mixer: station replacement is serialized, ambient layers may
 * coexist, and an obsolete async start cannot claim the output after Stop. */
export function createOfflineAudioRuntime(store: Parameters<typeof readVerifiedOfflinePack>[1], options: {
  destination?: InputNode
  masterVolume?: number
  prepareStationSamples?: (id: string, ownerKey: string) => Promise<StationSamples>
  reportSavedDecodeFailure?: (id: string, sample: SavedSample, ownerKey?: string) => Promise<void>
  prepareAmbientPack?: (id: string) => Promise<Awaited<ReturnType<typeof readVerifiedOfflinePack>>>
  /** The service must play this regional recording without an HTML media element. */
  bufferedAmbientRegionId?: string
  /** Native transport alone resumes the shared context when Android grants focus. */
  activate?: () => Promise<void>
  /** The service authorizes scheduling and publication separately from activation. */
  continuousStations?: boolean
} = {}) {
  const layers = new Map<string, Handle>()
  const retiringStations = new Map<string, StationHandle>()
  const generations = new Map<string, number>()
  const master = new Tone.Gain(options.masterVolume ?? 0.6)
  if (options.destination) master.connect(options.destination)
  else master.toDestination()
  let activeStation: string | null = null
  let sequentialTransition: { candidate: string; incumbent: string; restored: boolean } | undefined
  let disposed = false
  // The live runtime bounds activity even when an earlier native request is
  // retiring and its WebView fetch or decode cannot be interrupted yet.
  const sourcePreparation = createNativePreparationQueue(1)
  const samplePreparation = createNativePreparationQueue()
  const reusableSources = createNativeDecodedSampleCache()
  const preparing = new Map<string, AbortController>()
  function cancelPreparation(id: string) {
    preparing.get(id)?.abort()
    preparing.delete(id)
  }
  async function stop(id: string) {
    cancelPreparation(id)
    generations.set(id, (generations.get(id) ?? 0) + 1)
    const handle = layers.get(id); layers.delete(id)
    const active = activeStation === id
    if (active) activeStation = null
    const transition = sequentialTransition
    if (transition?.candidate === id && activeStation === transition.incumbent) {
      stationHandle(layers.get(transition.incumbent))?.fadeIn()
      transition.restored = true
    }
    const station = stationHandle(handle)
    if (active && options.continuousStations && station) {
      retiringStations.set(id, station)
      try { await station.fadeOut() }
      finally {
        retiringStations.delete(id)
        await station.stop()
      }
    } else await handle?.stop()
  }
  return {
    async play(item: { id: string; kind: string; station?: { runtime: { pieceId: string } } }, onProgress: (value: number) => void = () => {},
      initialVolume = item.kind === "station" ? 0.75 : 0.5, observe?: PreparationObserver, ownerKey = item.id) {
      // The service may prepare a new source for the same logical station while
      // its incumbent is still audible. Distinguish graph ownership without
      // changing the catalog identity or source-cache key.
      const key = options.continuousStations && item.kind === "station" ? ownerKey : item.id
      // Called directly by a user gesture before any IndexedDB/decode awaits.
      if (disposed || (options.continuousStations && item.kind === "station" && activeStation === key)) return false
      const activated = options.activate ? options.activate() : Tone.start()
      // Consume ownership synchronously before teardown/decode awaits. An older
      // start must never invalidate a newer request after its own await returns.
      const previous = layers.get(key); layers.delete(key)
      cancelPreparation(key)
      const preparation = new AbortController()
      if (item.kind === "station") preparing.set(key, preparation)
      const generation = (generations.get(key) ?? 0) + 1
      generations.set(key, generation)
      const replacing = item.kind === "station" && !options.continuousStations
      const oldStation = replacing && activeStation && activeStation !== item.id ? activeStation : null
      const retired = oldStation ? stop(oldStation) : Promise.resolve()
      if (replacing) activeStation = item.id
      const isCurrent = () => !disposed && generations.get(key) === generation
      await Promise.all([activated, previous?.stop(), retired])
      if (!isCurrent()) return false
      const pack = item.kind === "ambient" && options.prepareAmbientPack
        ? await options.prepareAmbientPack(item.id)
        : item.kind !== "generated" && (item.kind !== "station" || !options.prepareStationSamples)
          ? await readVerifiedOfflinePack(item.id, store)
          : null
      if (!isCurrent()) return false
      let handle: Handle
      if (item.kind === "station") {
        // Imports allocate no audio graph. Failed imports can be retried without
        // leaving an unreachable gain connected to the app mixer.
        const finishModule = observe?.("module")
        const [pieceModule, source] = await Promise.all([
          loadGenerativeFmPieceModule(item.station!.runtime.pieceId).finally(() => finishModule?.()),
          options.prepareStationSamples && sourcePreparation.run(() => options.prepareStationSamples!(item.id, key), 0, preparation.signal),
        ])
        const piece = pieceModule as (input: object) => Promise<[() => void, () => (() => void)]>
        if (!isCurrent()) return false
        // Set the requested level before connecting/scheduling. A paused layer
        // starts silent; callers without an explicit level retain the old gain.
        const output = new Tone.Gain(options.continuousStations ? 0 : stationGain(initialVolume)).connect(master)
        const decoded = new Map<string, Promise<AudioBuffer>>()
        const raw = Tone.getContext().rawContext as AudioContext
        const files = new Map<string, ArrayBuffer>(pack?.files.map((file: PackFile) => [file.url, file.data]))
        const cacheOwner = (source?.savedSample ? "saved:" : "connected:") + item.id
        function checkCurrent() {
          preparation.signal.throwIfAborted()
          if (!isCurrent()) throw new Error("Playback was stopped.")
        }
        function cachedSource(url: string) {
          const key = source?.cacheIdentity?.(url)
          if (!key) return undefined
          const buffer = reusableSources.get(raw, key, cacheOwner)
          if (buffer) observe?.("source-cache-hit")?.(buffer.length * buffer.numberOfChannels * 4)
          return buffer
        }
        function requestSample(url: string) {
          checkCurrent()
          const existing = decoded.get(url)
          if (existing) {
            observe?.("graph-sample-hit")()
            return existing
          }
          // Verified saved sources have a trustworthy key before reading a
          // sample. A connected source receives one only after its fresh hash.
          const cached = source?.savedSample ? cachedSource(url) : undefined
          const request = cached ? Promise.resolve(cached) : samplePreparation.run(async () => {
            checkCurrent()
            const data = await (source?.read(url) ?? Promise.resolve(files.get(url)))
            checkCurrent()
            if (!data) throw new Error("A required sample is missing. Download the station again.")
            const retained = cachedSource(url)
            if (retained) return retained
            const finishDecode = observe?.("decode")
            let buffer: AudioBuffer | undefined
            try {
              buffer = await raw.decodeAudioData(data.slice(0))
              checkCurrent()
              const key = source?.cacheIdentity?.(url)
              if (key) reusableSources.put(raw, key, cacheOwner, buffer)
              return buffer
            } catch (error) {
              const sample = source?.savedSample?.(url)
              if (isCurrent() && !preparation.signal.aborted && sample && isDecodeFailure(error)) {
                await options.reportSavedDecodeFailure?.(item.id, sample, key)
              }
              throw error
            } finally {
              finishDecode?.(buffer ? buffer.length * buffer.numberOfChannels * 4 : 0)
            }
          }, source?.size?.(url) ?? files.get(url)?.byteLength ?? 0, preparation.signal)
          decoded.set(url, request)
          void request.catch(() => { if (decoded.get(url) === request) decoded.delete(url) })
          return request
        }
        const provider = {
          async has(urls: string[]) { return urls.every(url => decoded.has(url) || (source?.has(url) ?? files.has(url))) },
          async request(_context: unknown, urls: string[]) {
            return Promise.all(urls.map(requestSample))
          },
          async save(entries: Array<[string, AudioBuffer | Tone.ToneAudioBuffer | Record<string, AudioBuffer>]>) {
            // Pinned render helpers submit Tone's Offline buffers via the web
            // library's flattened keys without awaiting save. The generated PCM
            // belongs only to this live graph; a retired graph ignores late saves.
            if (preparation.signal.aborted || !isCurrent()) return
            for (const [url, buffer] of entries) {
              const audioBuffer = buffer instanceof Tone.ToneAudioBuffer ? buffer.get() : buffer
              if (audioBuffer instanceof AudioBuffer) decoded.set(url, Promise.resolve(audioBuffer))
              else throw new Error("Unsupported generated sample cache entry.")
            }
          },
        }
        ;(window as Window & { generativeMusic?: { rng: () => number } }).generativeMusic ??= { rng: Math.random }
        let transport: ReturnType<typeof createStationTransportScope> | undefined
        let deactivate: (() => void) | undefined
        let schedule: (() => (() => void)) | undefined
        let unschedule: (() => void) | undefined
        function endScheduling() {
          transport?.stop()
          transport = undefined
          const end = unschedule
          unschedule = undefined
          end?.()
        }
        function startScheduling() {
          checkCurrent()
          if (!schedule || transport) throw new Error("Station scheduling is unavailable.")
          const stationTransport = Tone.Transport
          const scope = createStationTransportScope(stationTransport, {
            pieceId: item.station!.runtime.pieceId,
            transportAdvancing: stationTransport.state === "started",
          })
          transport = scope
          try {
            unschedule = scope.run(schedule)
            Tone.Transport.start()
          } catch (error) {
            endScheduling()
            throw error
          }
        }
        let analyzer: Tone.Analyser | undefined
        let released = false
        const release = () => {
          if (released) return
          released = true
          preparation.abort()
          if (preparing.get(key) === preparation) preparing.delete(key)
          try { endScheduling() }
          finally {
            try { deactivate?.() }
            finally {
              analyzer?.dispose()
              output.dispose()
              decoded.clear()
            }
          }
        }
        try {
          const sampleIndex = selectGenerativeFmPlaybackSampleIndex(item.station!.runtime.pieceId, source?.sampleIndex ?? pack.sampleIndex)
          const library = createWebLibrary({ sampleIndex, provider })
          const finishActivation = observe?.("piece-activation")
          const result = await piece({ context: Tone.getContext(), destination: output, sampleLibrary: library, onProgress })
            .finally(() => finishActivation?.())
          ;[deactivate, schedule] = result
          if (isCurrent() && !options.continuousStations) startScheduling()
        } catch (error) { release(); throw error }
        const station: StationHandle = {
          stationId: item.id,
          async stop() { release() },
          volume(value) { output.gain.rampTo(stationGain(value), STATION_FADE_SECONDS) },
          startScheduling,
          endScheduling,
          fadeIn() { output.gain.rampTo(stationGain(initialVolume), STATION_FADE_SECONDS, Tone.immediate()) },
          async fadeOut() {
            output.gain.rampTo(0, STATION_FADE_SECONDS, Tone.immediate())
            await waitForFade()
          },
          // Attach only when the synthetic service measurement asks for
          // isolated source attribution. The analyser has no audible output.
          probe() {
            if (!analyzer) {
              analyzer = new Tone.Analyser("waveform", 1024)
              output.connect(analyzer)
            }
            const data = analyzer.getValue() as Float32Array
            let peak = 0
            for (const value of data) peak = Math.max(peak, Math.abs(value))
            return { peak, gain: output.gain.getValueAtTime(Tone.immediate()), scheduled: transport !== undefined }
          },
        }
        handle = station
      } else {
        const blobs = new Map<string, string>()
        function readOpusFile(source: AtmoShaperProductionSource) {
          const format = source.formats.find(format => format.id === "opus")!
          const url = mediaUrl(format.publicUrl)
          const file = pack?.files.find((file: PackFile) => file.url === url)
          if (!file) throw new Error("A required recording is missing. Download this sound again.")
          return file
        }
        const layer = { id: item.id, kind: item.kind === "generated" ? "noise" as const : "ambient" as const, sourceId: item.id, volume: initialVolume, muted: false, settings: { rampSeconds: 0.2 } }
        const adapter = item.kind === "generated" ? createGeneratedAtmoShaperAdapter({ destination: master, layer }) : await createAmbientAtmoShaperAdapter({
          destination: master, layer, isCurrent,
          localRegionalAudioData: item.id === options.bufferedAmbientRegionId
            ? source => readOpusFile(source).data
            : undefined,
          resumeContext: !options.activate,
          reportFailure(error) {
            if (!isCurrent()) return
            void stop(item.id)
            window.dispatchEvent(new CustomEvent("atmoshaper:offline-audio-error", { detail: { id: item.id, message: String(error) } }))
          },
          localAudioUrl(source) {
            const { url, data } = readOpusFile(source)
            if (!blobs.has(url)) {
              blobs.set(url, URL.createObjectURL(new Blob([data], { type: "audio/ogg" })))
            }
            return blobs.get(url)!
          },
        }).catch(async error => {
          for (const url of blobs.values()) URL.revokeObjectURL(url)
          // The supported native ambient adapters decode one recording during
          // startup. Only a verified saved pack has a durable revision.
          const file = pack?.files.length === 1 ? pack.files[0] : undefined
          if (isCurrent() && pack?.revision && file && isDecodeFailure(error)) {
            await options.reportSavedDecodeFailure?.(item.id, { revision: pack.revision, url: file.url, sha256: file.sha256 })
          }
          throw error
        })
        // Ambient startup loads media asynchronously into a muted graph. Stop
        // during that wait must dispose it before any audible fade-in starts.
        if (!isCurrent()) {
          try { await adapter.fadeOutAndDispose() } finally { for (const url of blobs.values()) URL.revokeObjectURL(url) }
          return false
        }
        await adapter.fadeIn()
        handle = {
          async stop() { try { await adapter.fadeOutAndDispose() } finally { for (const url of blobs.values()) URL.revokeObjectURL(url) } },
          volume(value) { layer.volume = Math.max(0, Math.min(1, value)); void adapter.update(layer) },
        }
      }
      if (!isCurrent()) { await handle.stop(); return false }
      layers.set(key, handle)
      return true
    },
    /** Activate only the authorized prepared station. Sequential mode ends
     * the incumbent's schedule before starting the candidate's; its activated
     * graph remains available to restart if scheduling fails. */
    async commitStation(id: string, sequential = false, onCommitted = () => {}) {
      const candidate = stationHandle(layers.get(id))
      if (!options.continuousStations || !candidate || activeStation === id) return false
      const previous = activeStation
      const incumbent = previous ? stationHandle(layers.get(previous)) : undefined
      if (sequential && previous && incumbent) {
        const transition = { candidate: id, incumbent: previous, restored: false }
        sequentialTransition = transition
        try {
          await incumbent.fadeOut()
          if (activeStation !== previous || layers.get(id) !== candidate) {
            if (activeStation === previous && !transition.restored) incumbent.fadeIn()
            return false
          }
          try {
            incumbent.endScheduling()
            candidate.startScheduling()
          } catch (error) {
            // The upstream activation contract permits rescheduling after its
            // end callback. Preserve the incumbent if the new schedule fails.
            try {
              incumbent.startScheduling()
              incumbent.fadeIn()
            } catch (recoveryError) {
              activeStation = null
              // Only acknowledge station loss once both handles have retired.
              // A cleanup rejection leaves the shared document unsafe to reuse.
              await Promise.all([stop(previous), stop(id)])
              throw new StationRecoveryFailure([error, recoveryError], "Incumbent schedule recovery failed.")
            }
            throw error
          }
          activeStation = id
          candidate.fadeIn()
          onCommitted()
          await stop(previous)
        } finally {
          if (sequentialTransition === transition) sequentialTransition = undefined
        }
      } else {
        candidate.startScheduling()
        const retirement = previous ? stop(previous) : Promise.resolve()
        activeStation = id
        candidate.fadeIn()
        onCommitted()
        await retirement
      }
      return true
    },
    activeStationId: () => activeStation === null ? null : stationHandle(layers.get(activeStation))?.stationId ?? null,
    activeStationKey: () => activeStation,
    stationProbes() {
      return [...layers, ...retiringStations].flatMap(([, handle]) => {
        const station = stationHandle(handle)
        return station ? [{ id: station.stationId, ...station.probe() }] : []
      })
    },
    stop,
    volume(id: string, value: number) { layers.get(id)?.volume(value) },
    preparationStats() {
      return { samples: samplePreparation.snapshot(), cache: reusableSources.snapshot() }
    },
    async dispose() {
      disposed = true
      await Promise.all([...new Set([...layers.keys(), ...generations.keys()])].map(stop))
      reusableSources.clear()
      master.dispose()
    },
  }
}
