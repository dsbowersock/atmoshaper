import {
  fetchGenerativeFmSampleIndex,
  resolveGenerativeFmMediaOrigin,
  resolveGenerativeFmSampleUrl,
  selectGenerativeFmSampleWarmupUrls,
} from "./generative-fm-sample-index"
import {
  createBoundedGenerativeFmWebProvider,
  createGenerativeFmProviderRequestStats,
  startAbortableGenerativeFmPrewarm,
  waitForAbortableGenerativeFmPrewarm,
} from "./generative-fm-provider"
import {
  loadGenerativeFmPieceModule,
  prepareGenerativeFmPlayback,
} from "./generative-fm-piece-loader"
import {
  canWarmGenerativeFmPayloads,
  cancelGenerativeFmPrewarm,
  createGenerativeFmPayloadPrewarmer,
  openGenerativeFmPrewarm,
  waitForGenerativeFmPayloadDwell,
} from "./generative-fm-payload-prewarm.js"
import { generativeFmTransportOwner } from "./generative-fm-transport-owner.js"
import type { InputNode } from "tone/build/esm/core/context/ToneAudioNode"

type HostedCompressedSampleFormat = "opus" | "aac" | "mp3"
type HostedSampleFormat = HostedCompressedSampleFormat | "wav"

type GenerativeFmRuntimeStation = {
  id: string
  runtime?: {
    hostedSampleIndexUrl?: string
    hostedSampleIndexFormatUrls?: Partial<Record<HostedCompressedSampleFormat, string>>
    pieceId?: string
    sampleNameGroups?: Array<string | string[]>
  }
}

type GenerativeFmRuntimeOptions = {
  destination?: InputNode
  station: GenerativeFmRuntimeStation
  volume?: number
  onLoadProgress?: (progress: number) => void
  isCurrent?: () => boolean
  signal?: AbortSignal
}

type GenerativeFmPlaybackHandle = (() => void) & {
  dispose(): Promise<void>
  setVolume(nextVolume: number, seconds?: number): void
}

type GenerativeFmPrewarmOptions = {
  station: GenerativeFmRuntimeStation
  includeSamplePayloads?: boolean
  signal?: AbortSignal
}

type ToneModule = typeof import("tone")
type GenerativeFmSampleIndex = Record<string, string | string[] | Record<string, string>>
type WebProviderFactory = typeof import("@generative-music/web-provider").default
type WebLibraryFactory = typeof import("@generative-music/web-library").default
type WebLibrary = import("@generative-music/web-library").WebLibrary

type GenerativeMusicPiece = (options: {
  context: unknown
  destination: unknown
  sampleLibrary: WebLibrary
  onProgress: (progress: number) => void
}) => Promise<[deactivate: () => unknown, schedule: () => (() => unknown) | undefined]>

type GenerativeFmRuntimeConfig = {
  pieceId: string
  sampleGroups: Array<string | string[]>
  sampleFormat: HostedSampleFormat
  sampleIndexUrl: string
  mediaOrigin: string
}

type GenerativeFmRuntimeModules = {
  Tone: ToneModule
  createWebProvider: WebProviderFactory
  createWebLibrary: WebLibraryFactory
}

type PreparedGenerativeFmRuntime = GenerativeFmRuntimeConfig & GenerativeFmRuntimeModules & {
  piece: GenerativeMusicPiece
  sampleIndex: GenerativeFmSampleIndex
  preparedFor: "playback" | "prewarm"
}

type PreparedGenerativeFmRuntimeResult = PreparedGenerativeFmRuntime & {
  usedCompletedPrewarm: boolean
}

type PreparedRuntimeCacheEntry = {
  promise: Promise<PreparedGenerativeFmRuntime>
  preparedFor: PreparedGenerativeFmRuntime["preparedFor"]
  settled: boolean
}

type SamplePayloadPrewarmResult = {
  sampleUrlCount: number
  failedUrlCount: number
}

type SamplePayloadPrewarmEntry = SamplePayloadPrewarmResult & { settled: boolean }

let activeVolumeNode: { volume: { value: number, rampTo?: (value: number, seconds: number) => unknown } } | null = null
let runtimeModulesPromise: Promise<GenerativeFmRuntimeModules> | null = null
const preparedRuntimeEntries = new Map<string, PreparedRuntimeCacheEntry>()
const samplePayloadPrewarmEntries = new Map<string, SamplePayloadPrewarmEntry>()
const GENERATIVE_FM_HANDOFF_FADE_SECONDS = 1.2
const SAMPLE_REQUEST_PROGRESS_START = 0.34
const SAMPLE_REQUEST_PROGRESS_SPAN = 0.34
const SAMPLE_PAYLOAD_PREWARM_LIMIT = 12
const MAX_PREPARED_RUNTIMES = 64
const samplePayloadPrewarmer = createGenerativeFmPayloadPrewarmer({
  fetchImpl: (input, init) => fetch(input, init),
})
const HOSTED_SAMPLE_FORMAT_PREFERENCE: ReadonlyArray<{
  id: HostedCompressedSampleFormat
  audioType: string
}> = Object.freeze([
  { id: "opus", audioType: 'audio/ogg; codecs="opus"' },
  { id: "aac", audioType: 'audio/mp4; codecs="mp4a.40.2"' },
  { id: "mp3", audioType: "audio/mpeg" },
])

/**
 * Starts a Generative.fm package inside AtmoShaper's global audio lifecycle.
 * The adapter reuses any already prepared metadata/module promise and requests
 * Tone activation immediately from the user-initiated playback path.
 */
export async function startGenerativeFmPiece({
  destination,
  isCurrent = () => true,
  onLoadProgress,
  station,
  signal,
  volume = 0.75,
}: GenerativeFmRuntimeOptions): Promise<GenerativeFmPlaybackHandle> {
  if (typeof window === "undefined") {
    throw new Error("Generative.fm stations can only start in the browser.")
  }

  signal?.throwIfAborted()
  cancelGenerativeFmPrewarm()
  const startedAt = performance.now()
  reportLoadProgress(onLoadProgress, 0.04)
  const playbackPreparation = await waitForAbortableGenerativeFmPrewarm(
    prepareGenerativeFmPlayback({
      loadRuntimeModules: loadGenerativeFmRuntimeModules,
      prepareRuntime: () => getPreparedGenerativeFmRuntime(station, "playback"),
    }),
    signal,
  )
  signal?.throwIfAborted()
  if (!isCurrent()) return createSilentGenerativeFmHandle()
  const prepared = playbackPreparation.prepared as PreparedGenerativeFmRuntimeResult
  const { preparedAt, toneStartedAt } = playbackPreparation
  reportLoadProgress(onLoadProgress, 0.22)
  const { Tone, createWebProvider, createWebLibrary, piece, pieceId, sampleIndex } = prepared

  reportLoadProgress(onLoadProgress, 0.32)

  const providerRequestStats = createGenerativeFmProviderRequestStats()
  // Mixer previews already supply ownership predicates. Limit that predicate
  // to preparation, since the active graph can still fade out after ownership
  // transfers and retains its source leases until deactivation.
  let preparing = true
  const provider = createBoundedGenerativeFmWebProvider({
    provider: createWebProvider(),
    signal,
    isCurrent: () => !preparing || isCurrent(),
    retainUntilRelease: true,
    privateSourceUrls: graphOwnedMutableSourceUrls(prepared),
    stats: providerRequestStats,
    onSampleDelivery: (detail) => {
      window.dispatchEvent(new CustomEvent("massagelab:atmosphere-sample-delivery", {
        detail: { stationId: station.id, ...detail },
      }))
    },
    onSampleProgress: (progress) => {
      const totalUniqueUrlCount = Math.max(1, progress.totalUniqueUrlCount)
      reportLoadProgress(
        onLoadProgress,
        SAMPLE_REQUEST_PROGRESS_START + (progress.loadedUniqueUrlCount / totalUniqueUrlCount) * SAMPLE_REQUEST_PROGRESS_SPAN,
      )
    },
  })
  const sampleLibrary = createWebLibrary({ sampleIndex, provider: provider as ReturnType<WebProviderFactory> })
  const releaseProvider = () => {
    provider.release()
    recordSampleCacheTiming(station.id, provider.getCacheStats(), providerRequestStats)
  }
  const output = new Tone.Volume(volumeToDecibels(0))
  if (destination) output.connect(destination)
  else output.toDestination()
  let deactivate: () => unknown
  let schedule: () => (() => unknown) | undefined
  try {
    const runtime = await piece({
      context: resolveToneContext(Tone),
      destination: output,
      sampleLibrary,
      onProgress: (progress) => reportLoadProgress(onLoadProgress, 0.32 + clampLoadProgress(progress) * 0.56),
    })
    deactivate = runtime[0]
    schedule = runtime[1]
  } catch (error) {
    runCleanupStep(() => output.dispose())
    releaseProvider()
    throw error
  }

  // A newer request may finish while this piece is preparing. Do not let this
  // stale graph cancel or claim the newer request's shared Tone.Transport.
  if (!isCurrent() || signal?.aborted) {
    runCleanupStep(() => deactivate())
    runCleanupStep(() => output.dispose())
    releaseProvider()
    return createSilentGenerativeFmHandle()
  }
  preparing = false
  const activatedAt = performance.now()
  reportLoadProgress(onLoadProgress, 0.9)

  let transportSession
  try {
    transportSession = generativeFmTransportOwner.replace({
      cancel: () => Tone.Transport.cancel(),
      schedule,
      start: () => Tone.Transport.start(),
    })
  } catch (error) {
    runCleanupStep(() => deactivate())
    runCleanupStep(() => output.dispose())
    releaseProvider()
    throw error
  }
  reportLoadProgress(onLoadProgress, 0.97)

  const scheduledAt = performance.now()
  reportLoadProgress(onLoadProgress, 1)
  const samplePayloadPrewarm = readSamplePayloadPrewarmState(prepared)
  recordStartupTiming({
    stationId: station.id,
    pieceId,
    sampleFormat: prepared.sampleFormat,
    usedPrewarm: prepared.usedCompletedPrewarm,
    usedSamplePayloadPrewarm: samplePayloadPrewarm.settled
      && samplePayloadPrewarm.sampleUrlCount > samplePayloadPrewarm.failedUrlCount,
    samplePayloadPrewarmCount: samplePayloadPrewarm.sampleUrlCount,
    sampleRequestBatchCount: providerRequestStats.batchCount,
    sampleRequestCount: providerRequestStats.requestCount,
    sampleRequestMaxBatchSize: providerRequestStats.maxBatchSize,
    sampleRequestMemoryHitUrlCount: providerRequestStats.memoryHitUrlCount,
    sampleRequestCoalescedUrlCount: providerRequestStats.coalescedUrlCount,
    sampleRequestDispatchedUrlCount: providerRequestStats.dispatchedUrlCount,
    sampleCache: provider.getCacheStats(),
    sampleRequestUniqueUrlCount: providerRequestStats.uniqueUrlCount,
    sampleRequestUrlCount: providerRequestStats.requestedUrlCount,
    prepareWaitMs: Math.max(0, preparedAt - toneStartedAt),
    toneStartMs: Math.max(0, toneStartedAt - startedAt),
    pieceActivateMs: Math.max(0, activatedAt - Math.max(preparedAt, toneStartedAt)),
    scheduleMs: scheduledAt - activatedAt,
    totalMs: scheduledAt - startedAt,
  })
  activeVolumeNode = output
  output.volume.rampTo?.(volumeToDecibels(volume), GENERATIVE_FM_HANDOFF_FADE_SECONDS)

  let cleanupPromise: Promise<void> | null = null
  const beginCleanup = () => {
    if (cleanupPromise) return cleanupPromise
    if (activeVolumeNode === output) {
      activeVolumeNode = null
    }

    try {
      output.volume.rampTo?.(volumeToDecibels(0), GENERATIVE_FM_HANDOFF_FADE_SECONDS)
    } catch {
      // A failed fade must not prevent terminal graph cleanup.
    }

    // Let the old piece fade under the next station. If no newer station has
    // claimed the shared Transport by the end of the fade, stop it as part of
    // the normal user-visible stop path.
    cleanupPromise = new Promise((resolve) => {
      window.setTimeout(() => {
        generativeFmTransportOwner.release(transportSession, {
          stop: () => Tone.Transport.stop(),
          cancel: () => Tone.Transport.cancel(),
        })
        generativeFmTransportOwner.endSchedule(transportSession)
        runCleanupStep(() => deactivate())
        runCleanupStep(() => output.dispose())
        runCleanupStep(releaseProvider)
        resolve()
      }, Math.ceil(GENERATIVE_FM_HANDOFF_FADE_SECONDS * 1000))
    })
    return cleanupPromise
  }
  const stop = (() => {
    void beginCleanup()
  }) as GenerativeFmPlaybackHandle
  stop.setVolume = (nextVolume: number, seconds = 0.08) => {
    if (cleanupPromise) return
    output.volume.rampTo?.(volumeToDecibels(nextVolume), seconds)
  }
  stop.dispose = beginCleanup
  return stop
}

/**
 * Prepares hosted sample-index metadata and browser runtime modules without
 * starting Tone. Optional payload preparation follows dwell and connection
 * policy, while the next playback request can reuse the shared metadata promise.
 */
export async function prewarmGenerativeFmPiece({
  station,
  includeSamplePayloads = false,
  signal,
}: GenerativeFmPrewarmOptions) {
  if (typeof window === "undefined") {
    return
  }

  const opportunity = openGenerativeFmPrewarm({ signal })
  signal = opportunity.signal
  try {
    const prepared = await startAbortableGenerativeFmPrewarm(
      () => getPreparedGenerativeFmRuntime(station, "prewarm"),
      signal,
    )
    signal?.throwIfAborted()
    if (includeSamplePayloads && !activeVolumeNode && canWarmGenerativeFmPayloads()) {
      await waitForGenerativeFmPayloadDwell(signal)
      signal?.throwIfAborted()
      if (!activeVolumeNode && canWarmGenerativeFmPayloads()) {
        await prewarmGenerativeFmSamplePayloads(prepared, signal)
      }
    }
  } finally {
    opportunity.close()
  }
}

export function setGenerativeFmPieceVolume(volume: number) {
  if (!activeVolumeNode) {
    return
  }

  activeVolumeNode.volume.value = volumeToDecibels(volume)
}

/** Returns the callable legacy shape even when an obsolete start allocates no live graph. */
function createSilentGenerativeFmHandle(): GenerativeFmPlaybackHandle {
  const stop = (() => undefined) as GenerativeFmPlaybackHandle
  stop.setVolume = () => undefined
  stop.dispose = async () => undefined
  return stop
}

/** Runs terminal cleanup best-effort so a package callback cannot strand later owners. */
function runCleanupStep(step: () => unknown) {
  try {
    step()
  } catch {
    // The graph is already terminal; continue releasing the remaining owners.
  }
}

async function getPreparedGenerativeFmRuntime(
  station: GenerativeFmRuntimeStation,
  preparedFor: PreparedGenerativeFmRuntime["preparedFor"],
): Promise<PreparedGenerativeFmRuntimeResult> {
  const config = readGenerativeFmRuntimeConfig(station)
  const cacheKey = preparedRuntimeCacheKey(config)
  const cachedEntry = preparedRuntimeEntries.get(cacheKey)
  if (cachedEntry) {
    preparedRuntimeEntries.delete(cacheKey)
    preparedRuntimeEntries.set(cacheKey, cachedEntry)
    const usedCompletedPrewarm = preparedFor === "playback"
      && cachedEntry.preparedFor === "prewarm"
      && cachedEntry.settled
    const prepared = await cachedEntry.promise
    return { ...prepared, usedCompletedPrewarm }
  }

  const entry: PreparedRuntimeCacheEntry = {
    preparedFor,
    settled: false,
    promise: Promise.resolve(null as never),
  }

  entry.promise = Promise.all([
    fetchGenerativeFmSampleIndex({
      sampleIndexUrl: config.sampleIndexUrl,
      sampleGroups: config.sampleGroups,
      mediaOrigin: config.mediaOrigin,
    }) as Promise<GenerativeFmSampleIndex>,
    loadGenerativeFmRuntimeModules(),
    loadGenerativeFmPiece(config.pieceId),
  ]).then(([sampleIndex, modules, piece]) => ({
    ...config,
    ...modules,
    piece,
    sampleIndex,
    preparedFor,
  })).then((prepared) => {
    entry.settled = true
    trimSettledEntries(preparedRuntimeEntries)
    return prepared
  }).catch((error) => {
    preparedRuntimeEntries.delete(cacheKey)
    throw error
  })

  preparedRuntimeEntries.set(cacheKey, entry)
  const prepared = await entry.promise
  return { ...prepared, usedCompletedPrewarm: false }
}

function readGenerativeFmRuntimeConfig(station: GenerativeFmRuntimeStation): GenerativeFmRuntimeConfig {
  const { sampleFormat, sampleIndexUrl } = selectHostedSampleIndexUrl(station.runtime)
  if (!sampleIndexUrl) {
    throw new Error("Generative.fm station is missing a hosted sample-index URL.")
  }

  const sampleGroups = station.runtime?.sampleNameGroups
  if (!sampleGroups || sampleGroups.length === 0) {
    throw new Error("Generative.fm station is missing package sample-name groups.")
  }

  const pieceId = station.runtime?.pieceId
  if (!pieceId) {
    throw new Error("Generative.fm station is missing a package piece id.")
  }

  // Next embeds this literal public setting at build time. Retain the legacy
  // default until the separately approved branded binding and rollout exist.
  const mediaOrigin = resolveGenerativeFmMediaOrigin(process.env.NEXT_PUBLIC_GENERATIVE_FM_MEDIA_ORIGIN)
  return {
    pieceId, sampleFormat, sampleGroups, mediaOrigin,
    sampleIndexUrl: resolveGenerativeFmSampleUrl(sampleIndexUrl, mediaOrigin),
  }
}

/**
 * Selects the hosted sample-index URL and audio format for runtime prep.
 * The resolved sampleFormat also partitions the prepared-runtime cache so an
 * Opus, AAC, MP3, and WAV preparations cannot accidentally reuse each other.
 *
 * @param runtime Station runtime metadata with the WAV fallback URL and optional format sidecars.
 * @returns The selected sample format and its sample-index URL, if configured.
 */
function selectHostedSampleIndexUrl(runtime: GenerativeFmRuntimeStation["runtime"]) {
  for (const format of HOSTED_SAMPLE_FORMAT_PREFERENCE) {
    const sampleIndexUrl = runtime?.hostedSampleIndexFormatUrls?.[format.id]
    if (sampleIndexUrl && canPlayAudioType(format.audioType)) {
      return { sampleFormat: format.id, sampleIndexUrl }
    }
  }

  return { sampleFormat: "wav" as const, sampleIndexUrl: runtime?.hostedSampleIndexUrl }
}

/**
 * Safely checks browser playback support for an audio MIME type.
 *
 * @param audioType MIME type passed to HTMLAudioElement.canPlayType.
 * @returns True when the browser reports playback support; false on failure or unsupported types.
 */
function canPlayAudioType(audioType: string) {
  try {
    const audio = document.createElement("audio")
    return audio.canPlayType(audioType) !== ""
  } catch {
    return false
  }
}

function preparedRuntimeCacheKey({ pieceId, sampleFormat, sampleGroups, sampleIndexUrl, mediaOrigin }: GenerativeFmRuntimeConfig) {
  // Origin also partitions an unchanged third-party index with rebound payloads.
  return JSON.stringify([pieceId, sampleFormat, sampleIndexUrl, sampleGroups, mediaOrigin])
}

/**
 * These pinned pieces mutate the supplied prepared AudioBuffer through Tone's
 * reversal or a package-specific buffer property. Keep those exact collections
 * graph-owned even when their hosted URL matches another cached source.
 */
function graphOwnedMutableSourceUrls({ pieceId, sampleIndex }: PreparedGenerativeFmRuntime) {
  const mutableGroups: Record<string, string[]> = {
    awash: ["awash__vcsl-ocean-drum"],
    lullaby: ["explosion"],
    "western-medicine": [
      "western-medicine__guitar-harmonics",
      "western-medicine__vsco2-marimba",
      "western-medicine__vsco2-harp",
      "western-medicine__vsco2-piano-mf",
    ],
  }
  return new Set(selectGenerativeFmSampleWarmupUrls({
    sampleIndex,
    sampleGroups: mutableGroups[pieceId] ?? [],
    maxUrls: Number.MAX_SAFE_INTEGER,
  }))
}

/** Bound settled metadata and payload bookkeeping to the catalog-sized working set. */
function trimSettledEntries<T extends { settled: boolean }>(entries: Map<string, T>) {
  for (const [key, entry] of entries) {
    if (entries.size <= MAX_PREPARED_RUNTIMES) break
    if (entry.settled) entries.delete(key)
  }
}

/**
 * Warms compressed samples for a likely selection within the shared queue.
 * Successful results are remembered for telemetry; unsuccessful or interrupted
 * work stays retryable and WAV fallback remains lazy.
 */
async function prewarmGenerativeFmSamplePayloads(
  prepared: PreparedGenerativeFmRuntime,
  signal?: AbortSignal,
): Promise<SamplePayloadPrewarmResult> {
  const cacheKey = preparedRuntimeCacheKey(prepared)
  const existingEntry = samplePayloadPrewarmEntries.get(cacheKey)
  if (existingEntry && !existingEntry.failedUrlCount) return existingEntry

  if (prepared.sampleFormat === "wav") return { sampleUrlCount: 0, failedUrlCount: 0 }
  const sampleUrls = selectGenerativeFmSampleWarmupUrls({
    sampleIndex: prepared.sampleIndex,
    sampleGroups: prepared.sampleGroups,
    maxUrls: SAMPLE_PAYLOAD_PREWARM_LIMIT,
  })
  const result = await warmSamplePayloadUrls(sampleUrls, signal)
  signal?.throwIfAborted()
  samplePayloadPrewarmEntries.set(cacheKey, { ...result, settled: true })
  trimSettledEntries(samplePayloadPrewarmEntries)
  return result
}

/**
 * Reads the current payload-prewarm cache state without requiring a cache hit.
 * Missing entries default to an unsettled, zero-count state so telemetry can be
 * emitted safely for immediate playback and WAV fallback paths.
 */
function readSamplePayloadPrewarmState(prepared: PreparedGenerativeFmRuntime) {
  const entry = samplePayloadPrewarmEntries.get(preparedRuntimeCacheKey(prepared))
  return {
    sampleUrlCount: entry?.sampleUrlCount ?? 0,
    failedUrlCount: entry?.failedUrlCount ?? 0,
    settled: entry?.settled ?? false,
  }
}

/** Delegate to the page-wide encoded prewarm queue. */
function warmSamplePayloadUrls(sampleUrls: string[], signal?: AbortSignal) {
  return samplePayloadPrewarmer.warm(sampleUrls, signal)
}

function loadGenerativeFmRuntimeModules() {
  runtimeModulesPromise = runtimeModulesPromise ?? Promise.all([
    import("tone"),
    import("@generative-music/web-provider"),
    import("@generative-music/web-library"),
  ]).then(([Tone, { default: createWebProvider }, { default: createWebLibrary }]) => ({
    Tone,
    createWebProvider,
    createWebLibrary,
  })).catch((error) => {
    runtimeModulesPromise = null
    throw error
  })

  return runtimeModulesPromise
}

function resolveToneContext(Tone: ToneModule) {
  if (typeof Tone.getContext === "function") {
    return Tone.getContext()
  }

  return Tone.context
}

async function loadGenerativeFmPiece(pieceId: string): Promise<GenerativeMusicPiece> {
  return loadGenerativeFmPieceModule(pieceId) as Promise<GenerativeMusicPiece>
}

/**
 * Maps UI volume values from 0..1 onto a conservative -60 dB..-12 dB range.
 * The -12 dB upper cap is intentional so imported Generative.fm pieces stay
 * below unity gain inside AtmoShaper's shared audio graph.
 */
function volumeToDecibels(volume: number) {
  const clampedVolume = Math.min(1, Math.max(0, Number.isFinite(volume) ? volume : 0.75))
  return -60 + clampedVolume * 48
}

function reportLoadProgress(onLoadProgress: GenerativeFmRuntimeOptions["onLoadProgress"], progress: number) {
  try {
    onLoadProgress?.(clampLoadProgress(progress))
  } catch {
    // Progress reporting is best-effort UI feedback and must not block audio startup.
  }
}

function clampLoadProgress(progress: number) {
  return Math.min(1, Math.max(0, Number.isFinite(progress) ? progress : 0))
}

function recordStartupTiming(detail: {
  stationId: string
  pieceId: string
  sampleFormat: HostedSampleFormat
  usedPrewarm: boolean
  usedSamplePayloadPrewarm: boolean
  samplePayloadPrewarmCount: number
  sampleRequestBatchCount: number
  sampleRequestCount: number
  sampleRequestMaxBatchSize: number
  sampleRequestMemoryHitUrlCount: number
  sampleRequestCoalescedUrlCount: number
  sampleRequestDispatchedUrlCount: number
  sampleCache: ReturnType<ReturnType<typeof createBoundedGenerativeFmWebProvider>["getCacheStats"]>
  sampleRequestUniqueUrlCount: number
  sampleRequestUrlCount: number
  prepareWaitMs: number
  toneStartMs: number
  pieceActivateMs: number
  scheduleMs: number
  totalMs: number
}) {
  window.dispatchEvent(new CustomEvent("massagelab:atmosphere-startup-timing", { detail }))

  try {
    if (window.localStorage.getItem("massagelab:atmosphere:debug") === "1") {
      console.info("MassageLab Atmosphere startup timing", detail)
    }
  } catch {
    // Local storage can be unavailable in private or restricted browser contexts.
  }
}

/** Captures the source-cache state after the graph has relinquished ownership. */
function recordSampleCacheTiming(
  stationId: string,
  cache: ReturnType<ReturnType<typeof createBoundedGenerativeFmWebProvider>["getCacheStats"]>,
  requests: ReturnType<typeof createGenerativeFmProviderRequestStats>,
) {
  window.dispatchEvent(new CustomEvent("massagelab:atmosphere-sample-cache", {
    detail: { stationId, cache, requests: { ...requests } },
  }))
}
