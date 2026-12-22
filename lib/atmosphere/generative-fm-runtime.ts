import {
  fetchGenerativeFmSampleIndex,
  resolveGenerativeFmMediaOrigin,
  resolveGenerativeFmSampleUrl,
  selectGenerativeFmSampleWarmupUrls,
  selectGenerativeFmPlaybackSampleIndex,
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
import { createGenerativeFmScheduleScope, generativeFmTransportOwner, runGenerativeFmEndStage } from "./generative-fm-transport-owner.js"
import { createStationOutput, STATION_FADE_SECONDS, waitForStationFade } from "./station-output"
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
  deferActivation?: boolean
  station: GenerativeFmRuntimeStation
  volume?: number
  /** Current top-level station volume after asynchronous preparation. */
  readVolume?: () => number
  onLoadProgress?: (progress: number) => void
  isCurrent?: () => boolean
  signal?: AbortSignal
}

type GenerativeFmPlaybackHandle = (() => void) & {
  dispose(seconds?: number): Promise<void>
  activate?(): void
  fadeIn?(): void
  waitForSignal?(signal: AbortSignal): Promise<void>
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

type StationOutput = ReturnType<typeof createStationOutput>
let activeVolumeNode: StationOutput | null = null
const volumeNodes = new Set<StationOutput>()
let runtimeModulesPromise: Promise<GenerativeFmRuntimeModules> | null = null
const preparedRuntimeEntries = new Map<string, PreparedRuntimeCacheEntry>()
const samplePayloadPrewarmEntries = new Map<string, SamplePayloadPrewarmEntry>()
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
  deferActivation = false,
  isCurrent = () => true,
  onLoadProgress,
  station,
  signal,
  volume = 0.75,
  readVolume,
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
  const output = createStationOutput(station.id, readVolume?.() ?? volume, destination)
  if (!destination) volumeNodes.add(output)
  let deactivate: () => unknown
  let schedule: () => (() => unknown) | undefined
  try {
    const runtime = await piece({
      context: resolveToneContext(Tone),
      destination: output.source,
      sampleLibrary,
      onProgress: (progress) => reportLoadProgress(onLoadProgress, 0.32 + clampLoadProgress(progress) * 0.56),
    })
    deactivate = runtime[0]
    schedule = runtime[1]
  } catch (error) {
    volumeNodes.delete(output)
    runCleanupStep(() => output.dispose())
    releaseProvider()
    throw error
  }

  // A newer request may finish while this piece is preparing. Do not let this
  // stale graph cancel or claim the newer request's shared Tone.Transport.
  if (!isCurrent() || signal?.aborted) {
    runCleanupStep(() => deactivate())
    volumeNodes.delete(output)
    runCleanupStep(() => output.dispose())
    releaseProvider()
    return createSilentGenerativeFmHandle()
  }
  preparing = false
  const activatedAt = performance.now()
  reportLoadProgress(onLoadProgress, 0.9)

  let scheduleScope: ReturnType<typeof createGenerativeFmScheduleScope> | null = null
  let endStage: (() => unknown) | undefined
  let disposed = false
  let cleanupPromise: Promise<void> | null = null
  let retirementSeconds = Infinity
  let fadeWait: ReturnType<typeof waitForStationFade> | null = null
  let firstActivation = true

  function activate() {
    if (disposed || scheduleScope) return
    const transportState = Tone.Transport.state
    const scope = createGenerativeFmScheduleScope(Tone.Transport, {
      transportAdvancing: transportState === "started",
      transportStopped: transportState === "stopped",
      pieceId,
    })
    try {
      endStage = scope.run(schedule)
      generativeFmTransportOwner.acquire(Tone.Transport, scope, {
        start: () => Tone.Transport.start(),
        stop: () => Tone.Transport.stop(Tone.immediate()),
      })
      scheduleScope = scope
      output.report("scheduled", { transportState: Tone.Transport.state })
    } catch (error) {
      runCleanupStep(() => generativeFmTransportOwner.release(Tone.Transport, scope))
      finishEndStage()
      throw error
    }
    if (!firstActivation) return
    firstActivation = false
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
  }

  /** The pinned wrapActivate end-stage schedules its gain disposal at audio
   * now + .1s. It is cleanup, so it must survive the final Transport stop. */
  function finishEndStage() {
    const ending = endStage
    endStage = undefined
    if (!ending) return
    runCleanupStep(() => runGenerativeFmEndStage(Tone.Transport, (callback, time) => {
      const seconds = Math.max(0, Number(time) - Tone.now())
      return window.setTimeout(() => runCleanupStep(() => callback(Tone.now())), seconds * 1000)
    }, ending))
  }

  function endSchedule() {
    const scope = scheduleScope
    if (!scope) return
    scheduleScope = null
    runCleanupStep(() => generativeFmTransportOwner.release(Tone.Transport, scope))
    finishEndStage()
    output.report("unscheduled", { transportState: Tone.Transport.state })
  }

  function fadeIn() {
    if (disposed) return
    // The user may have changed volume while preparing a muted candidate.
    if (readVolume) output.setVolume(readVolume(), 0)
    activeVolumeNode = output
    output.fadeTo(1, STATION_FADE_SECONDS)
  }

  const beginCleanup = (seconds = STATION_FADE_SECONDS) => {
    if (cleanupPromise) {
      if (seconds < retirementSeconds) {
        retirementSeconds = seconds
        output.fadeTo(0, seconds)
        fadeWait?.reschedule(seconds)
      }
      return cleanupPromise
    }
    retirementSeconds = seconds
    disposed = true
    if (activeVolumeNode === output) activeVolumeNode = null
    runCleanupStep(() => output.fadeTo(0, seconds))
    cleanupPromise = (async () => {
      if (seconds > 0 && scheduleScope) {
        fadeWait = waitForStationFade(seconds)
        await fadeWait.promise
      }
      endSchedule()
      runCleanupStep(deactivate)
      volumeNodes.delete(output)
      runCleanupStep(() => output.dispose())
      runCleanupStep(releaseProvider)
    })()
    return cleanupPromise
  }
  const stop = (() => { void beginCleanup() }) as GenerativeFmPlaybackHandle
  stop.setVolume = (nextVolume: number, seconds = 0.08) => {
    if (!disposed) output.setVolume(nextVolume, seconds)
  }
  stop.dispose = beginCleanup
  stop.activate = activate
  stop.fadeIn = fadeIn
  stop.waitForSignal = output.waitForSignal
  if (!deferActivation) {
    try {
      activate()
      fadeIn()
    } catch (error) {
      await beginCleanup(0)
      throw error
    }
  }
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
  for (const output of volumeNodes) output.setVolume(volume)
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
    sampleIndex: selectGenerativeFmPlaybackSampleIndex(config.pieceId, sampleIndex),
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
