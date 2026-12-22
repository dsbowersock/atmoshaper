"use client"

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react"
import {
  ATMOSPHERE_STORAGE_KEY,
  LEGACY_ATMOSPHERE_STORAGE_KEY,
  createDefaultAtmosphereStorage,
  parseAtmosphereStorage,
  serializeAtmosphereStorage,
} from "@/lib/atmosphere/storage"
import { BACKGROUND_STORAGE_KEYS } from "@/lib/background-options"
import { useAccountShellBootstrap } from "@/components/providers/account-shell-bootstrap-provider"
import { cancelGenerativeFmPrewarm, currentGenerativeFmPrewarmSignal } from "@/lib/atmosphere/generative-fm-payload-prewarm"
import { startAbortableGenerativeFmPrewarm } from "@/lib/atmosphere/generative-fm-provider"
import {
  resolveAtmosphereStationArtworkInput,
  type AtmosphereStationArtworkInput,
} from "@/lib/atmosphere/station-artwork"
import { createAtmosphereMediaCarrier, createAtmosphereMediaSessionController } from "@/lib/atmosphere/media-platform"
import { createAtmosphereInterruptionMonitor } from "@/lib/atmosphere/media-interruption-monitor"
import {
  readAtmosphereInterruptionPreference,
  writeAtmosphereInterruptionPreference,
} from "@/lib/atmosphere/interruption-preference"
import {
  commitOwnedPlaybackEffect,
  createAtmospherePlaybackLifecycle,
  settleSourceRuntimeStartup,
  transitionAtmospherePlayback,
} from "@/lib/atmosphere/playback-lifecycle"
import { canOverlapStationHandoff } from "@/lib/atmosphere/station-handoff-policy"
import { ATMOSPHERE_PUBLIC_LABELS } from "@/lib/atmosphere/public-labels"
import { resolveAtmospherePublicTitle } from "@/lib/atmosphere/public-presentation"
import {
  createMusicVisualizerAccountIntentTracker,
  normalizeMusicVisualizerAccountPreferences,
  normalizeMusicVisualizerDevicePreferences,
  shouldApplyMusicVisualizerAccountWriteCompletion,
} from "@/lib/music-visualizer"
import type { AtmoShaperLayer, AtmoShaperRecipe } from "@/lib/atmoshaper/recipe.js"
import { resumeAtmoShaperAudioContext } from "@/lib/atmoshaper/audio-activation.js"
import {
  areAtmoShaperRecipesEqual,
  createAtmoShaperProviderCommandGate,
  executeAtmoShaperPromotionCommand,
  executeAtmoShaperRecipeReconciliation,
  isSameAtmoShaperLayerSource,
  type AtmoShaperPromotionAdoptionReceipt,
} from "@/lib/atmoshaper/provider-command-gate"
import { PUBLIC_PRODUCT_IDENTITY } from "@/lib/public-product-identity"

type PlaybackState = "stopped" | "loading" | "playing" | "interrupted" | "paused" | "failed"
export type MusicPlaybackKind = "station" | "atmoshaper" | null
type PlaybackKind = MusicPlaybackKind

type AtmoShaperPromotionSettlement =
  | "commit"
  | "restore-committed"
  | "retire-unowned"
  | "superseded"

export type AtmoShaperPromotionResult =
  | { status: "promoted" }
  | { status: "failed", error: string }
  | { status: "superseded" }

/** Pure ownership predicates used by the async promotion transaction. */
function hasCommittedAtmoShaperMediaOwnership(
  runtimeOwner: "committed" | "preview" | null,
  playbackKind: PlaybackKind,
  playbackState: PlaybackState,
) {
  return (
    runtimeOwner === "committed"
    && playbackKind === "atmoshaper"
    && playbackState !== "stopped"
    && playbackState !== "failed"
  )
}

/**
 * Resolves the promotion after its runtime await. Preview cancellation may
 * retire an unpublished transfer or restore an already-owned committed mix,
 * while a newer global owner always wins without being touched.
 */
function settleAtmoShaperPromotion(input: {
  transactionCurrent: boolean
  previewCurrent: boolean
  runtimeCurrent: boolean
  requestCurrent: boolean
  sessionCurrent: boolean
  hadMediaOwnership: boolean
}): AtmoShaperPromotionSettlement {
  if (!input.transactionCurrent) return "superseded"
  if (!input.requestCurrent || !input.sessionCurrent) return "superseded"
  if (!input.previewCurrent) {
    return input.hadMediaOwnership ? "restore-committed" : "retire-unowned"
  }
  return input.runtimeCurrent ? "commit" : "superseded"
}

/** Maps private ownership cleanup to the stable UI-facing transaction result. */
function toAtmoShaperPromotionResult(
  settlement: AtmoShaperPromotionSettlement,
  error?: string,
): AtmoShaperPromotionResult {
  if (error) return { status: "failed", error }
  return settlement === "commit"
    ? { status: "promoted" }
    : { status: "superseded" }
}

/** Admits an awaited preview only while its exact local and global intent remains current. */
function canContinueAtmoShaperPreviewRequest(input: {
  previewRequestCurrent: boolean
  playbackRequestCurrent: boolean
  sessionCurrent: boolean
}) {
  return input.previewRequestCurrent && input.playbackRequestCurrent && input.sessionCurrent
}

/** True when preview audio is audible without a committed media owner. */
function isAtmoShaperPreviewOnlyPlayback(
  runtimeOwner: "committed" | "preview" | null,
  playbackKind: PlaybackKind,
  playbackState: PlaybackState,
) {
  if (runtimeOwner === "preview") return true
  return (
    runtimeOwner === "committed"
    && playbackKind === "atmoshaper"
    && !hasCommittedAtmoShaperMediaOwnership(runtimeOwner, playbackKind, playbackState)
  )
}

/**
 * Keeps explicit Stop authoritative until a new Play intent is recorded. The
 * runtime may still publish its final stopped snapshot, but late playing or
 * failed callbacks from the disposing committed graph are stale.
 */
type AtmoShaperRuntimeOwner = "committed" | "preview" | null

function canPublishAtmoShaperCommittedSnapshot(input: {
  explicitIntent: "play" | "pause" | "stop" | null
  runtimeOwner: AtmoShaperRuntimeOwner
  snapshotStatus: AtmoShaperRuntimeSnapshot["status"]
}) {
  return (
    input.runtimeOwner !== "committed"
    || input.explicitIntent !== "stop"
    || input.snapshotStatus === "stopped"
  )
}

type ToneProofDroneDiagnostics = {
  sessionId: number
  audioContextState: string
  startedAt: number
  currentTime: number
  elapsed: number
}

const STOPPED_PLAYER_RETENTION_MS = 60_000

type RuntimeReadinessState = {
  status: "idle" | "preparing" | "ready" | "error"
  error: string | null
}

type PendingStation = {
  id: string
  title: string
  artworkInput?: AtmosphereStationArtworkInput
  status: "loading" | "failed"
  phase?: "sequential" | "restoring"
  error?: string
}

type PlaybackStartOptions = {
  artworkInput?: AtmosphereStationArtworkInput
  origin?: "in-app" | "media-session"
  continueSession?: boolean
}

export interface MusicVisualizerState {
  backgroundId: string | null
  accountDefaultBackgroundId: string | null
  showClock: boolean
  storageStatus: "loading" | "available" | "unavailable" | "unsupported-version"
  storageError: string | null
  accountStatus: "anonymous" | "loading" | "synced" | "saving" | "error"
  accountError: string | null
  signedIn: boolean
}

type AtmoShaperRuntimeSnapshot = {
  status: "stopped" | "loading" | "playing" | "paused" | "failed"
  recipe: AtmoShaperRecipe | null
  layers: Record<string, {
    status: "loading" | "playing" | "paused" | "failed"
    error?: string
  }>
  activeLayers: Record<string, AtmoShaperLayer>
  preview: AtmoShaperPreviewSnapshot | null
}

type AtmoShaperPreviewSnapshot = {
  layer: AtmoShaperLayer
  status: "loading" | "playing" | "paused" | "failed"
  error?: string
}

type AtmoShaperBrowserQaDiagnostics = {
  activePlaybackKind: PlaybackKind
  activeStationId: string | null
  error: string | null
  playbackState: PlaybackState
  recipe: AtmoShaperRecipe | null
  atmoShaperPreview: AtmoShaperPreviewSnapshot | null
  runtime: AtmoShaperRuntimeSnapshot | null
}

const atmoShaperBrowserQaBuild = process.env.NEXT_PUBLIC_ATMOSHAPER_BROWSER_QA === "1"

type LoadedAtmoShaperRuntime = {
  start: (recipe: AtmoShaperRecipe) => Promise<void>
  applyRecipe: (recipe: AtmoShaperRecipe) => Promise<void>
  pause: () => Promise<void>
  resume: () => Promise<void>
  stop: () => Promise<void>
  dispose: () => Promise<void>
  startPreview: (layer: AtmoShaperLayer) => Promise<void>
  setPreviewVolume: (volume: number) => Promise<void>
  stopPreview: () => Promise<void>
  promotePreview: (recipe: AtmoShaperRecipe) => Promise<void>
  setMasterVolume: (volume: number) => void
  getSnapshot: () => AtmoShaperRuntimeSnapshot
}

interface MusicContextType {
  activePlaybackKind: PlaybackKind
  activeStationId: string | null
  activeStationTitle: string | null
  activeStationArtwork: AtmosphereStationArtworkInput | null
  canNavigateStations: boolean
  atmoShaperSnapshot: AtmoShaperRuntimeSnapshot | null
  atmoShaperPreview: AtmoShaperPreviewSnapshot | null
  playbackState: PlaybackState
  loadingProgress: number | null
  loadingStartedAt: number | null
  pendingStation: PendingStation | null
  cancelPendingStation: () => void
  retryPendingStation: () => Promise<void>
  error: string | null
  runtimeReadiness: RuntimeReadinessState
  favorites: string[]
  recentStations: string[]
  volume: number
  miniPlayerCollapsed: boolean
  visualizer: MusicVisualizerState
  playStation: (stationId: string, options?: PlaybackStartOptions) => Promise<void>
  playAtmoShaper: (recipe: AtmoShaperRecipe) => Promise<void>
  updateAtmoShaper: (recipe: AtmoShaperRecipe) => Promise<void>
  retryAtmoShaperLayer: (layerId: string) => Promise<void>
  previewAtmoShaperLayer: (layer: AtmoShaperLayer) => Promise<void>
  prepareAtmoShaperAudio: () => Promise<void>
  setAtmoShaperPreviewVolume: (volume: number) => Promise<void>
  stopAtmoShaperPreview: () => Promise<void>
  promoteAtmoShaperPreview: (recipe: AtmoShaperRecipe) => Promise<AtmoShaperPromotionResult>
  playNextStation: () => Promise<void>
  playPreviousStation: () => Promise<void>
  prewarmStation: (
    stationId: string,
    options?: { includeSamplePayloads?: boolean, signal?: AbortSignal, idle?: boolean },
  ) => Promise<void>
  retryRuntimeReadiness: () => void
  pauseCurrent: () => Promise<void>
  restartCurrent: () => Promise<void>
  stopCurrent: () => Promise<void>
  mediaIntegrationAvailable: boolean
  resumeAfterInterruptionDefault: boolean
  resumeAfterInterruptionForSession: boolean
  interruptionNoticeSessionId: number | null
  setSessionResumeAfterInterruption: (value: boolean) => void
  setResumeAfterInterruptionDefault: (value: boolean) => void
  dismissInterruptionNotice: (sessionId: number) => void
  setVolume: (volume: number) => void
  toggleFavorite: (stationId: string) => void
  setMiniPlayerCollapsed: (collapsed: boolean) => void
  selectVisualizerBackground: (backgroundId: string) => void
  setVisualizerShowClock: (showClock: boolean) => void
  setCurrentVisualizerBackgroundAsDefault: () => Promise<void>
  restoreVisualizerAccountDefault: () => void
  retryVisualizerAccountSync: () => Promise<void>
  /** Reads the active production Tone graph for guarded continuity QA. */
  getPlaybackDiagnostics: () => ToneProofDroneDiagnostics | null
}

interface AtmosphereStorageState {
  version: number
  favorites: string[]
  recentStations: string[]
  volume: number
  miniPlayerCollapsed: boolean
  visualizer: {
    backgroundId: string | null
    showClock: boolean
  }
  migrations: {
    legacyMusicBackground: true
  }
}

type MusicVisualizerAccountPreferences = {
  defaultBackgroundId: string | null
  showClock: boolean
}

type StoredAtmosphereHydration = {
  state: AtmosphereStorageState
  storageStatus: MusicVisualizerState["storageStatus"]
  storageError: string | null
}

interface RuntimeAdapterPayload {
  isCurrent: () => boolean
  signal: AbortSignal
  station: {
    id: string
    title?: string
    description?: string
    artist?: string
    attribution?: {
      artist?: string
    }
    enabled?: boolean
    disabledReason?: string
    runtime?: {
      adapterId?: string
      defaultOptions?: Record<string, number>
      hostedSampleIndexUrl?: string
      hostedSampleIndexFormatUrls?: Partial<Record<"opus" | "aac" | "mp3", string>>
      pieceId?: string
      sampleNameGroups?: Array<string | string[]>
    }
  }
}

interface AtmosphereMediaSession {
  metadata: unknown
  playbackState: "none" | "paused" | "playing"
  setActionHandler: (
    action: "play" | "pause" | "stop" | "previoustrack" | "nexttrack",
    handler: (() => void) | null,
  ) => void
  setPositionState?: (state?: object) => void
}

type AtmosphereStationMetadata = { id: string, title: string, artist: string }

type AtmosphereStation = RuntimeAdapterPayload["station"] & {
  id: string
  title: string
  artist: string
  enabled: boolean
  attribution: {
    artist?: string
  }
}

type AtmosphereRuntimeCleanup = (() => void | Promise<void>) & {
  dispose?: (seconds?: number) => void | Promise<void>
  activate?: () => void
  fadeIn?: () => void
  waitForSignal?: (signal: AbortSignal) => Promise<void>
}

type AtmosphereRuntimeAdapter = (
  payload: RuntimeAdapterPayload,
) => Promise<void | AtmosphereRuntimeCleanup> | void | AtmosphereRuntimeCleanup

type AtmosphereRuntimeStartResult = {
  status: "active" | "stale"
  requestId: number
}

type AtmosphereRuntimeStopResult = {
  requestId: number
}

type AtmosphereRuntimeController = {
  start: (station: RuntimeAdapterPayload["station"], options?: { onTransition?: (phase: "sequential" | "restoring" | undefined) => void }) => Promise<AtmosphereRuntimeStartResult>
  stop: () => AtmosphereRuntimeStopResult
  stopAndWait: () => Promise<AtmosphereRuntimeStopResult>
  cancelPending: () => Promise<void>
  waitForTransition: () => Promise<void>
  hasActiveGraph: () => boolean
  getActiveStationId: () => string | null
}

type AtmosphereRuntimeModules = {
  getAtmosphereStationById: (stationId: string) => AtmosphereStation
  playableStationIds: string[]
  supportsPreparedStationPlayback: boolean
  createAtmosphereRuntimeController: (params: {
    adapters: Record<string, AtmosphereRuntimeAdapter>
    retainIncumbent?: boolean
    shouldOverlap?: (incumbent: RuntimeAdapterPayload["station"], candidate: RuntimeAdapterPayload["station"]) => boolean
  }) => AtmosphereRuntimeController
  prewarmGenerativeFmPiece: (options: {
    station: RuntimeAdapterPayload["station"]
    includeSamplePayloads?: boolean
    signal?: AbortSignal
  }) => Promise<void>
  setGenerativeFmPieceVolume: (volume: number) => void
  setToneProofDroneVolume: (volume: number) => void
  getToneProofDroneDiagnostics: () => ToneProofDroneDiagnostics | null
  getAtmosphereAudioContext: () => EventTarget & { state: unknown }
  startAtmosphereAudioContext: () => Promise<void>
  startGenerativeFmPiece: (options: {
    deferActivation?: boolean
    signal?: AbortSignal
    isCurrent?: () => boolean
    onLoadProgress?: (progress: number) => void
    station: RuntimeAdapterPayload["station"]
    volume?: number
    readVolume?: () => number
  }) => Promise<void | AtmosphereRuntimeCleanup>
  startToneProofDrone: (options?: {
    deferActivation?: boolean
    baseFrequency?: number
    detuneCents?: number
    fadeSeconds?: number
    volume?: number
    readVolume?: () => number
    isCurrent?: () => boolean
  }) => Promise<void | AtmosphereRuntimeCleanup>
}

type LoadedAtmosphereRuntime = AtmosphereRuntimeModules & {
  controller: AtmosphereRuntimeController
}

const defaultStorage = createDefaultAtmosphereStorage() as AtmosphereStorageState

const defaultMusicContext: MusicContextType = {
  activePlaybackKind: null,
  activeStationId: null,
  activeStationTitle: null,
  activeStationArtwork: null,
  canNavigateStations: false,
  atmoShaperSnapshot: null,
  atmoShaperPreview: null,
  playbackState: "stopped",
  loadingProgress: null,
  loadingStartedAt: null,
  pendingStation: null,
  cancelPendingStation: () => undefined,
  retryPendingStation: async () => undefined,
  error: null,
  runtimeReadiness: { status: "idle", error: null },
  favorites: defaultStorage.favorites,
  recentStations: defaultStorage.recentStations,
  volume: defaultStorage.volume,
  miniPlayerCollapsed: defaultStorage.miniPlayerCollapsed,
  visualizer: {
    backgroundId: defaultStorage.visualizer.backgroundId,
    accountDefaultBackgroundId: null,
    showClock: defaultStorage.visualizer.showClock,
    storageStatus: "loading",
    storageError: null,
    accountStatus: "loading",
    accountError: null,
    signedIn: false,
  },
  playStation: async () => undefined,
  playAtmoShaper: async () => undefined,
  updateAtmoShaper: async () => undefined,
  retryAtmoShaperLayer: async () => undefined,
  previewAtmoShaperLayer: async () => undefined,
  prepareAtmoShaperAudio: async () => undefined,
  setAtmoShaperPreviewVolume: async () => undefined,
  stopAtmoShaperPreview: async () => undefined,
  promoteAtmoShaperPreview: async () => ({ status: "superseded" }),
  playNextStation: async () => undefined,
  playPreviousStation: async () => undefined,
  prewarmStation: async () => undefined,
  retryRuntimeReadiness: () => undefined,
  pauseCurrent: async () => undefined,
  restartCurrent: async () => undefined,
  stopCurrent: async () => undefined,
  mediaIntegrationAvailable: false,
  resumeAfterInterruptionDefault: true,
  resumeAfterInterruptionForSession: true,
  interruptionNoticeSessionId: null,
  setSessionResumeAfterInterruption: () => undefined,
  setResumeAfterInterruptionDefault: () => undefined,
  dismissInterruptionNotice: () => undefined,
  setVolume: () => undefined,
  toggleFavorite: () => undefined,
  setMiniPlayerCollapsed: () => undefined,
  selectVisualizerBackground: () => undefined,
  setVisualizerShowClock: () => undefined,
  setCurrentVisualizerBackgroundAsDefault: async () => undefined,
  restoreVisualizerAccountDefault: () => undefined,
  retryVisualizerAccountSync: async () => undefined,
  getPlaybackDiagnostics: () => null,
}

const MusicContext = createContext<MusicContextType>(defaultMusicContext)

export function MusicProvider({ children }: { children: ReactNode }) {
  const {
    ownerKey,
    syncEnabled,
    status: bootstrapStatus,
    appSettings: bootstrapAppSettings,
    retryFallback,
    writeAppSettingsPatch,
  } = useAccountShellBootstrap()
  const [activePlaybackKind, setActivePlaybackKind] = useState<PlaybackKind>(null)
  const [activeStationId, setActiveStationId] = useState<string | null>(null)
  const [activeStationTitle, setActiveStationTitle] = useState<string | null>(null)
  const [activeStationArtwork, setActiveStationArtwork] = useState<AtmosphereStationArtworkInput | null>(null)
  const [atmoShaperSnapshot, setAtmoShaperSnapshot] = useState<AtmoShaperRuntimeSnapshot | null>(null)
  const [atmoShaperPreview, setAtmoShaperPreview] = useState<AtmoShaperPreviewSnapshot | null>(null)
  const [playbackState, setPlaybackState] = useState<PlaybackState>("stopped")
  const [loadingProgress, setLoadingProgress] = useState<number | null>(null)
  const [loadingStartedAt, setLoadingStartedAt] = useState<number | null>(null)
  const [pendingStation, setPendingStation] = useState<PendingStation | null>(null)
  const pendingStationRef = useRef<PendingStation | null>(null)
  const [error, setError] = useState<string | null>(null)
  const errorRef = useRef<string | null>(null)
  const [runtimeReadiness, setRuntimeReadiness] = useState<RuntimeReadinessState>({
    status: "idle",
    error: null,
  })
  const [storageState, setStorageState] = useState(defaultStorage)
  const [storageHydrated, setStorageHydrated] = useState(false)
  const [storageStatus, setStorageStatus] = useState<MusicVisualizerState["storageStatus"]>("loading")
  const [storageError, setStorageError] = useState<string | null>(null)
  const [accountDefaultBackgroundId, setAccountDefaultBackgroundId] = useState<string | null>(null)
  const [accountStatus, setAccountStatus] = useState<MusicVisualizerState["accountStatus"]>("loading")
  const [accountError, setAccountError] = useState<string | null>(null)
  const [accountSignedIn, setAccountSignedIn] = useState(false)
  const [mediaIntegrationAvailable, setMediaIntegrationAvailable] = useState(false)
  const [resumeAfterInterruptionDefault, setResumeAfterInterruptionDefaultState] = useState(true)
  const [resumeAfterInterruptionForSession, setResumeAfterInterruptionForSession] = useState(true)
  const [interruptionNoticeSessionId, setInterruptionNoticeSessionId] = useState<number | null>(null)
  const playbackRequestIdRef = useRef(0)
  const stationCarrierRequestRef = useRef(0)
  const playbackSessionGenerationRef = useRef(0)
  const stoppedPlayerRetentionTimeoutRef = useRef<number | null>(null)
  const loadingStationIdRef = useRef<string | null>(null)
  const volumeRef = useRef(defaultStorage.volume)
  const runtimeRef = useRef<LoadedAtmosphereRuntime | null>(null)
  const runtimeLoadPromiseRef = useRef<Promise<LoadedAtmosphereRuntime> | null>(null)
  const atmoShaperRuntimeRef = useRef<LoadedAtmoShaperRuntime | null>(null)
  const atmoShaperPendingRuntimeRef = useRef<Promise<LoadedAtmoShaperRuntime> | null>(null)
  const atmoShaperDisposalPromiseRef = useRef<Promise<void>>(Promise.resolve())
  const atmoShaperRuntimeLeaseRef = useRef(0)
  const atmoShaperPreviewLeaseRef = useRef(0)
  const atmoShaperPreviewRequestLeaseRef = useRef(0)
  const atmoShaperPreviewRef = useRef<AtmoShaperPreviewSnapshot | null>(null)
  const atmoShaperRuntimeOwnerRef = useRef<AtmoShaperRuntimeOwner>(null)
  const atmoShaperPreviewInterruptedRef = useRef(false)
  const atmoShaperRecipeRef = useRef<AtmoShaperRecipe | null>(null)
  const atmoShaperDesiredRecipeRef = useRef<AtmoShaperRecipe | null>(null)
  const atmoShaperRecipeRevisionRef = useRef(0)
  const atmoShaperDesiredTransportRef = useRef<"playing" | "paused">("paused")
  const atmoShaperStartupPromiseRef = useRef<Promise<unknown> | null>(null)
  const atmoShaperPromotionRef = useRef<{
    generation: number
    previewLease: number
    runtimeLease: number
  } | null>(null)
  const atmoShaperPromotionGenerationRef = useRef(0)
  const atmoShaperPromotionPromiseRef = useRef<Promise<AtmoShaperPromotionResult> | null>(null)
  const atmoShaperPromotedPreviewRef = useRef<AtmoShaperPromotionAdoptionReceipt | null>(null)
  const atmoShaperCommandGateRef = useRef<ReturnType<typeof createAtmoShaperProviderCommandGate> | null>(null)
  if (atmoShaperCommandGateRef.current === null) {
    atmoShaperCommandGateRef.current = createAtmoShaperProviderCommandGate()
  }
  const storageStateRef = useRef(defaultStorage)
  const accountRequestIdRef = useRef(0)
  const adoptedAccountOwnerRef = useRef<{ ownerKey: string | null, syncEnabled: boolean }>({
    ownerKey,
    syncEnabled,
  })
  const accountSyncVerifiedRef = useRef(false)
  const accountPreferencesHydratedRef = useRef(false)
  const accountDefaultBackgroundIdRef = useRef<string | null>(null)
  const pendingAccountDefaultBackgroundIdRef = useRef<string | null>(null)
  const failedAccountPayloadRef = useRef<MusicVisualizerAccountPreferences | null>(null)
  const accountWritePendingRef = useRef<{ ownerKey: string, requestId: number } | null>(null)
  const [accountIntentTracker] = useState(() => createMusicVisualizerAccountIntentTracker())
  const isMountedRef = useRef(true)
  const activePlaybackKindRef = useRef<PlaybackKind>(null)
  const activeStationIdRef = useRef<string | null>(null)
  const activeStationMetadataRef = useRef<AtmosphereStationMetadata | null>(null)
  const activeStationArtworkRef = useRef<AtmosphereStationArtworkInput | null>(null)
  const mediaCarrierRef = useRef<ReturnType<typeof createAtmosphereMediaCarrier> | null>(null)
  const mediaSessionControllerRef = useRef<ReturnType<typeof createAtmosphereMediaSessionController> | null>(null)
  const interruptionMonitorRef = useRef<ReturnType<typeof createAtmosphereInterruptionMonitor> | null>(null)
  const interruptionMonitorUsesRuntimeContextRef = useRef(false)
  const carrierEventBridgeRef = useRef<EventTarget | null>(null)
  const playbackLifecycleRef = useRef(createAtmospherePlaybackLifecycle())
  const resumeAfterInterruptionDefaultRef = useRef(true)
  const playStationRef = useRef<MusicContextType["playStation"]>(async () => undefined)
  const playNextStationRef = useRef<MusicContextType["playNextStation"]>(async () => undefined)
  const playPreviousStationRef = useRef<MusicContextType["playPreviousStation"]>(async () => undefined)
  const pauseCurrentRef = useRef<() => Promise<void>>(async () => undefined)
  const restartCurrentRef = useRef<(origin?: PlaybackStartOptions["origin"]) => Promise<void>>(async () => undefined)
  const stopCurrentRef = useRef<() => Promise<void>>(async () => undefined)
  const interruptionStartedRef = useRef<() => void>(() => undefined)
  const interruptionRecoveredRef = useRef<() => void>(() => undefined)
  const ambiguousPauseRef = useRef<() => void>(() => undefined)

  const commitPlaybackLifecycle = useCallback((event: Parameters<typeof transitionAtmospherePlayback>[1]) => {
    const transition = transitionAtmospherePlayback(playbackLifecycleRef.current, event)
    playbackLifecycleRef.current = transition.state
    setPlaybackState(transition.state.status as PlaybackState)
    setResumeAfterInterruptionForSession(transition.state.resumeAfterInterruption)
    setInterruptionNoticeSessionId(transition.state.noticeSessionId)
    return transition
  }, [])

  /** Idempotently retires the single pending explicit-Stop deadline. */
  const cancelStoppedPlayerRetirement = useCallback(() => {
    if (stoppedPlayerRetentionTimeoutRef.current === null) return
    window.clearTimeout(stoppedPlayerRetentionTimeoutRef.current)
    stoppedPlayerRetentionTimeoutRef.current = null
  }, [])

  /** Clears retained identity only while the exact stopped source still owns it. */
  const retireStoppedPlayer = useCallback((
    sessionGeneration: number,
    stoppedStationId: string | null,
    stoppedPlaybackKind: Exclude<PlaybackKind, null>,
  ) => {
    stoppedPlayerRetentionTimeoutRef.current = null
    // A restart or replacement advances the captured generation/owner. Retire
    // only the exact source that remained stopped for the complete deadline.
    if (
      sessionGeneration !== playbackSessionGenerationRef.current
      || playbackLifecycleRef.current.status !== "stopped"
      || activePlaybackKindRef.current !== stoppedPlaybackKind
      || (stoppedPlaybackKind === "station" && activeStationIdRef.current !== stoppedStationId)
    ) return

    activePlaybackKindRef.current = null
    activeStationIdRef.current = null
    activeStationMetadataRef.current = null
    activeStationArtworkRef.current = null
    setActivePlaybackKind(null)
    setActiveStationId(null)
    setActiveStationTitle(null)
    setActiveStationArtwork(null)
    setAtmoShaperSnapshot(null)
  }, [])

  /** Replaces the prior Stop deadline so retention is anchored to the latest intent. */
  const scheduleStoppedPlayerRetirement = useCallback((
    sessionGeneration: number,
    stoppedStationId: string | null,
    stoppedPlaybackKind: PlaybackKind,
  ) => {
    cancelStoppedPlayerRetirement()
    if (!stoppedPlaybackKind) return
    stoppedPlayerRetentionTimeoutRef.current = window.setTimeout(
      () => retireStoppedPlayer(sessionGeneration, stoppedStationId, stoppedPlaybackKind),
      STOPPED_PLAYER_RETENTION_MS,
    )
  }, [cancelStoppedPlayerRetirement, retireStoppedPlayer])

  useEffect(() => () => {
    cancelStoppedPlayerRetirement()
  }, [cancelStoppedPlayerRetirement])

  const publishMediaSession = useCallback((
    station: AtmosphereStationMetadata,
    state: PlaybackState,
  ) => {
    const controller = mediaSessionControllerRef.current
    if (!controller) return
    const canNavigateStations = activePlaybackKindRef.current === "station"
    const mediaPlaybackState = state === "paused" || state === "interrupted"
      ? "paused"
      : state === "failed" || state === "stopped"
        ? "none"
        : "playing"
    controller.publish({
      metadata: station,
      playbackState: mediaPlaybackState,
      handlers: {
        play: () => void restartCurrentRef.current("media-session"),
        pause: () => {
          const monitor = interruptionMonitorRef.current
          if (monitor?.isInterrupted()) return
          if (monitor?.hasCurrentInterruptionSignal()) {
            interruptionStartedRef.current()
            return
          }
          void pauseCurrentRef.current()
        },
        stop: () => void stopCurrentRef.current(),
        previoustrack: canNavigateStations
          ? () => void playPreviousStationRef.current()
          : undefined,
        nexttrack: canNavigateStations
          ? () => void playNextStationRef.current()
          : undefined,
      },
    })
  }, [])

  /** Upgrade the early carrier observer with the generator's existing context once. */
  const ensureInterruptionMonitor = useCallback((runtime: LoadedAtmosphereRuntime) => {
    if (interruptionMonitorUsesRuntimeContextRef.current || !carrierEventBridgeRef.current) return
    const audioSession = (navigator as unknown as {
      audioSession?: EventTarget & { state: unknown, type?: unknown }
    }).audioSession
    let audioContext: (EventTarget & { state: unknown }) | null = null
    try {
      audioContext = runtime.getAtmosphereAudioContext()
    } catch {
      // Tone context access is optional for interruption fallback.
    }
    try {
      interruptionMonitorRef.current?.dispose()
      const monitor = createAtmosphereInterruptionMonitor({
        audioSession,
        audioContext,
        carrier: carrierEventBridgeRef.current,
        documentTarget: document,
        onInterrupted: () => interruptionStartedRef.current(),
        onRecovered: () => interruptionRecoveredRef.current(),
        onAmbiguousPause: () => ambiguousPauseRef.current(),
      })
      interruptionMonitorRef.current = monitor
      monitor.start()
      interruptionMonitorUsesRuntimeContextRef.current = true
    } catch {
      // Interruption APIs are optional and can disappear independently of the
      // audible generator, which must remain usable when observation fails.
    }
  }, [])

  const reportStationLoadProgress = useCallback((stationId: string, progress: number) => {
    if (loadingStationIdRef.current !== stationId) {
      return
    }

    setLoadingProgress((current) => Math.max(current ?? 0, clampLoadingProgress(progress)))
  }, [])

  const getRuntime = useCallback(() => {
    if (runtimeRef.current) {
      return Promise.resolve(runtimeRef.current)
    }

    if (!runtimeLoadPromiseRef.current) {
      setRuntimeReadiness({ status: "preparing", error: null })
      runtimeLoadPromiseRef.current = loadAtmosphereRuntimeModules().then((modules) => {
        const controller = modules.createAtmosphereRuntimeController({
          retainIncumbent: modules.supportsPreparedStationPlayback,
          shouldOverlap: (incumbent, candidate) => canOverlapStationHandoff({
            memoryGiB: (navigator as Navigator & { deviceMemory?: number }).deviceMemory,
            hardwareConcurrency: navigator.hardwareConcurrency,
            incumbentId: incumbent.id,
            candidateId: candidate.id,
          }),
          adapters: {
            "tone-proof-drone": async ({ station, isCurrent }) => modules.startToneProofDrone({
              ...station.runtime?.defaultOptions,
              deferActivation: modules.supportsPreparedStationPlayback,
              isCurrent,
              volume: volumeRef.current,
              readVolume: () => volumeRef.current,
            }),
            "generative-fm-piece": async ({ station, isCurrent, signal }) => modules.startGenerativeFmPiece({
              deferActivation: modules.supportsPreparedStationPlayback,
              isCurrent,
              signal,
              onLoadProgress: (progress) => { if (isCurrent()) reportStationLoadProgress(station.id, progress) },
              station,
              volume: volumeRef.current,
              readVolume: () => volumeRef.current,
            }),
          },
        })
        const runtime = { ...modules, controller }
        runtimeRef.current = runtime
        if (isMountedRef.current) {
          setRuntimeReadiness({ status: "ready", error: null })
        }
        return runtime
      }).catch((caughtError) => {
        if (isMountedRef.current) {
          setRuntimeReadiness({ status: "error", error: "Audio setup failed. Try again." })
        }
        throw caughtError
      })
    }

    return runtimeLoadPromiseRef.current
  }, [reportStationLoadProgress])

  /** Clears only the replacement attempt; the incumbent keeps media ownership. */
  const clearPendingStation = useCallback(() => {
    if (!pendingStationRef.current) return
    pendingStationRef.current = null
    setPendingStation(null)
    loadingStationIdRef.current = null
    setLoadingProgress(null)
    setLoadingStartedAt(null)
  }, [])

  /** A new playback owner invalidates pending UI immediately and stops the
   * controller separately; restoring an old station is no longer desired. */
  const discardPendingStation = useCallback(() => {
    if (!pendingStationRef.current) return
    playbackRequestIdRef.current += 1
    void runtimeRef.current?.controller.cancelPending()
    clearPendingStation()
  }, [clearPendingStation])

  const failRetainedStation = useCallback(() => {
    playbackLifecycleRef.current = { ...playbackLifecycleRef.current, status: "failed" }
    setPlaybackState("failed")
    setError("The previous station could not be restored.")
    mediaCarrierRef.current?.pauseRetained()
    const metadata = activeStationMetadataRef.current
    if (metadata) publishMediaSession(metadata, "paused")
  }, [publishMediaSession])

  const cancelPendingStation = useCallback(() => {
    const pending = pendingStationRef.current
    if (!pending) return
    const requestId = ++playbackRequestIdRef.current
    const controller = runtimeRef.current?.controller
    const transition = controller?.cancelPending()
    if (pending.status === "failed" || (!pending.phase && controller?.hasActiveGraph())) {
      clearPendingStation()
      return
    }
    // Once exclusive retirement begins, cancellation must wait for the
    // incumbent's cached recovery rather than implying it is already audible.
    const restoring = { ...pending, phase: "restoring" as const }
    pendingStationRef.current = restoring
    setPendingStation(restoring)
    void transition?.then(() => {
      if (requestId !== playbackRequestIdRef.current) return
      clearPendingStation()
      if (!controller?.hasActiveGraph()) failRetainedStation()
    })
  }, [clearPendingStation, failRetainedStation])

  const retryPendingStation = useCallback(async () => {
    const pending = pendingStationRef.current
    if (pending?.status === "failed") await playStationRef.current(pending.id, { artworkInput: pending.artworkInput })
  }, [])

  /** Starts a candidate while retaining the live station's lifecycle and metadata. */
  const replacePlayingStation = useCallback(async (runtime: LoadedAtmosphereRuntime, stationId: string, options: PlaybackStartOptions) => {
    const requestId = ++playbackRequestIdRef.current
    void runtime.controller.cancelPending()
    let candidate: PendingStation = { id: stationId, title: options.artworkInput?.title ?? stationId, artworkInput: options.artworkInput, status: "loading", phase: runtime.controller.hasActiveGraph() ? undefined : "restoring" }
    const ownCandidate = (next: PendingStation) => {
      pendingStationRef.current = next
      setPendingStation(next)
    }
    try {
      const station = runtime.getAtmosphereStationById(stationId)
      const artwork = options.artworkInput && options.artworkInput.stationId === stationId
        ? resolveAtmosphereStationArtworkInput(options.artworkInput)
        : resolveAtmosphereStationArtworkInput(station)
      candidate = { ...candidate, title: station.title, artworkInput: artwork ?? undefined }
      ownCandidate(candidate)
      loadingStationIdRef.current = stationId
      setLoadingProgress(0.02)
      setLoadingStartedAt(Date.now())
      if (!station.enabled) throw new Error(station.disabledReason ?? "This station is not playable yet.")
      const result = await runtime.controller.start(station, {
        onTransition(phase) {
          if (requestId === playbackRequestIdRef.current) ownCandidate({ ...candidate, phase })
        },
      })
      if (requestId !== playbackRequestIdRef.current || result.status !== "active") return
      const metadata = { id: station.id, title: station.title, artist: getStationArtist(station) }
      activeStationIdRef.current = station.id
      activeStationMetadataRef.current = metadata
      activeStationArtworkRef.current = artwork
      setActiveStationId(station.id)
      setActiveStationTitle(station.title)
      setActiveStationArtwork(artwork)
      clearPendingStation()
      publishMediaSession(metadata, "playing")
      setStorageState((current) => ({
        ...current,
        recentStations: [station.id, ...current.recentStations.filter((id) => id !== station.id)].slice(0, 12),
      }))
    } catch (caughtError) {
      if (requestId !== playbackRequestIdRef.current) return
      // An older exclusive transition may still be reconstructing the retained
      // incumbent. Its late failure belongs to the latest replacement owner.
      await runtime.controller.waitForTransition()
      if (requestId !== playbackRequestIdRef.current) return
      loadingStationIdRef.current = null
      setLoadingProgress(null)
      setLoadingStartedAt(null)
      if (!runtime.controller.hasActiveGraph()) failRetainedStation()
      ownCandidate({ ...candidate, phase: undefined, status: "failed", error: caughtError instanceof Error ? caughtError.message : "Audio could not start." })
    }
  }, [clearPendingStation, failRetainedStation, publishMediaSession])

  /** Loads the shared Tone context before AtmoShaper exposes an actionable audio control. */
  const prepareAtmoShaperAudio = useCallback(async () => {
    try {
      await getRuntime()
    } catch {
      // The shared readiness state owns the visible retry path.
    }
  }, [getRuntime])

  /**
   * Invalidates AtmoShaper callbacks immediately, then serializes cleanup of
   * both an adopted runtime and a runtime still crossing its lazy-load await.
   * This keeps overlapping source replacements from adopting or starting a
   * superseded audio owner.
   */
  const disposeAtmoShaperRuntime = useCallback(() => {
    atmoShaperRuntimeLeaseRef.current += 1
    atmoShaperPreviewLeaseRef.current += 1
    const runtime = atmoShaperRuntimeRef.current
    const pendingRuntime = atmoShaperPendingRuntimeRef.current
    atmoShaperRuntimeRef.current = null
    atmoShaperPendingRuntimeRef.current = null
    atmoShaperRuntimeOwnerRef.current = null
    atmoShaperPromotedPreviewRef.current = null
    atmoShaperPreviewInterruptedRef.current = false
    atmoShaperPreviewRef.current = null
    setAtmoShaperPreview(null)

    const priorDisposal = atmoShaperDisposalPromiseRef.current
    const nextDisposal = priorDisposal.then(async () => {
      let pending: LoadedAtmoShaperRuntime | null = null
      if (pendingRuntime) {
        try {
          pending = await pendingRuntime
        } catch {
          // A failed lazy runtime has no owned graph to dispose.
        }
      }
      const runtimes = new Set([runtime, pending].filter((value): value is LoadedAtmoShaperRuntime => Boolean(value)))
      await Promise.all([...runtimes].map(async (ownedRuntime) => {
        try {
          await ownedRuntime.dispose()
        } catch {
          // Terminal replacement cleanup must continue for every captured owner.
        }
      }))
    })
    atmoShaperDisposalPromiseRef.current = nextDisposal.catch(() => undefined)
    return nextDisposal
  }, [])

  const persistVisualizerAccountPreferences = useCallback(async (
    preferences: MusicVisualizerAccountPreferences,
  ) => {
    // Local-only routes disable account sync, which must block account-backed writes
    // even when a public provider callback is invoked after the route changes.
    if (!syncEnabled || !ownerKey) {
      return
    }

    if (!accountSyncVerifiedRef.current) {
      setAccountStatus("anonymous")
      setAccountError("Sign in to save a Music visualizer default.")
      return
    }

    const payload = normalizeMusicVisualizerAccountPreferences(preferences)
    const requestId = accountRequestIdRef.current + 1
    accountRequestIdRef.current = requestId
    accountWritePendingRef.current = { ownerKey, requestId }
    failedAccountPayloadRef.current = null
    setAccountStatus("saving")
    setAccountError(null)
    const succeeded = await writeAppSettingsPatch({ musicVisualizer: payload })
    if (!shouldApplyMusicVisualizerAccountWriteCompletion({
      currentOwner: adoptedAccountOwnerRef.current,
      currentRequestId: accountRequestIdRef.current,
      isMounted: isMountedRef.current,
      requestId,
      requestOwnerKey: ownerKey,
    })) {
      return
    }

    if (succeeded) {
      const confirmedPreferences = accountIntentTracker.confirm({
        ownerKey,
        preferences: payload,
      })
      accountPreferencesHydratedRef.current = true
      accountDefaultBackgroundIdRef.current = confirmedPreferences.defaultBackgroundId
      pendingAccountDefaultBackgroundIdRef.current = null
      failedAccountPayloadRef.current = null
      setAccountDefaultBackgroundId(confirmedPreferences.defaultBackgroundId)
      setAccountStatus("synced")
      setAccountError(null)
    } else {
      failedAccountPayloadRef.current = payload
      setAccountStatus("error")
      setAccountError("Music visualizer preferences could not be saved. Try again.")
    }
    if (
      accountWritePendingRef.current?.ownerKey === ownerKey
      && accountWritePendingRef.current.requestId === requestId
    ) {
      accountWritePendingRef.current = null
    }
  }, [accountIntentTracker, ownerKey, syncEnabled, writeAppSettingsPatch])

  // Browser media ownership is provider-scoped so route changes reuse one
  // carrier and one set of notification handlers.
  useEffect(() => {
    const bridge = new EventTarget()
    carrierEventBridgeRef.current = bridge
    mediaCarrierRef.current = createAtmosphereMediaCarrier({
      createAudio: () => new Audio(),
      onEvent: (event) => {
        bridge.dispatchEvent(new CustomEvent(event.type, { detail: { origin: event.origin } }))
      },
    })

    const mediaSession = (navigator as unknown as { mediaSession?: AtmosphereMediaSession }).mediaSession
    const MediaMetadataConstructor = (window as unknown as {
      MediaMetadata?: new (init: {
        title: string
        artist: string
        album: string
        artwork?: Array<{ src: string, sizes: string, type: string }>
      }) => unknown
    }).MediaMetadata
    mediaSessionControllerRef.current = createAtmosphereMediaSessionController({
      mediaSession,
      createMetadata: MediaMetadataConstructor
        ? (init) => new MediaMetadataConstructor(init)
        : null,
    })
    const audioSession = (navigator as unknown as {
      audioSession?: EventTarget & { state: unknown, type?: unknown }
    }).audioSession
    const earlyMonitor = createAtmosphereInterruptionMonitor({
      audioSession,
      audioContext: null,
      carrier: bridge,
      documentTarget: document,
      onInterrupted: () => interruptionStartedRef.current(),
      onRecovered: () => interruptionRecoveredRef.current(),
      onAmbiguousPause: () => ambiguousPauseRef.current(),
    })
    interruptionMonitorRef.current = earlyMonitor
    earlyMonitor.start()

    return () => {
      playbackRequestIdRef.current += 1
      interruptionMonitorRef.current?.dispose()
      interruptionMonitorRef.current = null
      interruptionMonitorUsesRuntimeContextRef.current = false
      mediaSessionControllerRef.current?.dispose()
      mediaSessionControllerRef.current = null
      mediaCarrierRef.current?.dispose()
      mediaCarrierRef.current = null
      carrierEventBridgeRef.current = null
    }
  }, [])

  // The interruption preference is device-local and guarded against browsers
  // that deny storage access.
  useEffect(() => {
    const preference = readAtmosphereInterruptionPreference(() => window.localStorage)
    resumeAfterInterruptionDefaultRef.current = preference.value
    setResumeAfterInterruptionDefaultState(preference.value)
    if (playbackLifecycleRef.current.sessionId === 0) {
      playbackLifecycleRef.current = createAtmospherePlaybackLifecycle(preference.value)
      setResumeAfterInterruptionForSession(preference.value)
    }
  }, [])

  // Keep the provider mounted globally for route-persistent playback, but load
  // the audio catalog/runtime only after a user plays or prewarms a station.
  useEffect(() => () => {
    const runtime = runtimeRef.current
    runtimeRef.current = null
    runtimeLoadPromiseRef.current = null
    void runtime?.controller.stop()
    void disposeAtmoShaperRuntime()
  }, [disposeAtmoShaperRuntime])

  useEffect(() => {
    isMountedRef.current = true
    return () => {
      isMountedRef.current = false
      accountRequestIdRef.current += 1
      accountWritePendingRef.current = null
    }
  }, [])

  // Hydrate non-PHI audio preferences after mount and tolerate storage-denied
  // browser modes without breaking the public workbench.
  useEffect(() => {
    const hydration = readStoredAtmosphereState()
    storageStateRef.current = hydration.state
    setStorageState(hydration.state)
    setStorageStatus(hydration.storageStatus)
    setStorageError(hydration.storageError)
    setStorageHydrated(true)
  }, [])

  // Mirror committed browser preferences for callbacks that need the latest
  // state without introducing side effects inside React state updaters.
  useEffect(() => {
    storageStateRef.current = storageState
  }, [storageState])

  // Persist only after hydration so the default state cannot overwrite an
  // existing browser preference before it has been read.
  useEffect(() => {
    if (!storageHydrated || storageStatus !== "available") {
      return
    }

    const persistenceError = persistStoredAtmosphereState(storageState)
    if (persistenceError) {
      setStorageStatus("unavailable")
      setStorageError(persistenceError)
    }
  }, [storageHydrated, storageState, storageStatus])

  useEffect(() => {
    if (!storageHydrated) {
      return
    }

    const previousOwner = adoptedAccountOwnerRef.current
    const ownerChanged = previousOwner.ownerKey !== ownerKey
      || previousOwner.syncEnabled !== syncEnabled
    adoptedAccountOwnerRef.current = { ownerKey, syncEnabled }

    if (ownerChanged) {
      // Only an ownership transition invalidates the active transport. Shared
      // bootstrap republishes for the same owner must not cancel a newer save.
      accountIntentTracker.clear()
      accountRequestIdRef.current += 1
      accountWritePendingRef.current = null
      accountSyncVerifiedRef.current = false
      accountPreferencesHydratedRef.current = false
      accountDefaultBackgroundIdRef.current = null
      pendingAccountDefaultBackgroundIdRef.current = null
      failedAccountPayloadRef.current = null
      setAccountDefaultBackgroundId(null)
      setAccountError(null)
      setAccountSignedIn(false)
    }

    if (bootstrapStatus === "anonymous" || !syncEnabled || !ownerKey) {
      setAccountStatus("anonymous")
      return
    }

    // A projected owner is already server-authenticated even when its shared
    // preference fallback failed, so explicit PUTs and fallback retry remain usable.
    accountSyncVerifiedRef.current = true
    setAccountSignedIn(true)

    if (bootstrapStatus !== "ready") {
      if (
        !ownerChanged
        && (
          accountIntentTracker.hasIntent(ownerKey)
          || pendingAccountDefaultBackgroundIdRef.current !== null
          || failedAccountPayloadRef.current !== null
          || accountWritePendingRef.current
        )
      ) {
        return
      }
      setAccountStatus(bootstrapStatus === "failed" ? "error" : "loading")
      setAccountError(
        bootstrapStatus === "failed"
          ? "Music visualizer preferences could not be loaded. Try again."
          : null,
      )
      return
    }

    const intentResolution = accountIntentTracker.reconcile({
      ownerKey,
      projection: bootstrapAppSettings.musicVisualizer,
    })
    const accountPreferences = intentResolution.preferences
    accountPreferencesHydratedRef.current = true
    accountDefaultBackgroundIdRef.current = accountPreferences.defaultBackgroundId
    setAccountDefaultBackgroundId(accountPreferences.defaultBackgroundId)
    setStorageState((current) => ({
      ...current,
      visualizer: {
        ...current.visualizer,
        showClock: accountPreferences.showClock,
      },
    }))
    const transportPending = accountWritePendingRef.current !== null
    const transportFailed = failedAccountPayloadRef.current !== null
    if (!transportPending && !transportFailed) {
      setAccountStatus("synced")
      setAccountError(null)
    }
    if (intentResolution.status === "repersist" && !transportPending && !transportFailed) {
      void persistVisualizerAccountPreferences(accountPreferences)
    }
  }, [
    accountIntentTracker,
    bootstrapAppSettings.musicVisualizer,
    bootstrapStatus,
    ownerKey,
    persistVisualizerAccountPreferences,
    storageHydrated,
    syncEnabled,
  ])

  // Keep only the current owner's master output in sync with saved volume.
  // An inactive graph must never be woken or adjusted by preference hydration.
  useEffect(() => {
    volumeRef.current = storageState.volume
    if (activePlaybackKindRef.current === "station") {
      runtimeRef.current?.setToneProofDroneVolume(storageState.volume)
      runtimeRef.current?.setGenerativeFmPieceVolume(storageState.volume)
    } else if (activePlaybackKindRef.current === "atmoshaper") {
      atmoShaperRuntimeRef.current?.setMasterVolume(storageState.volume)
    }
  }, [storageState.volume])

  /** Settle notification/interruption availability without owning generator playback. */
  const settleMediaIntegrationAvailability = useCallback(({
    available,
    continueSession,
    origin,
    requestId,
    sessionGeneration,
    stationCarrierRequest,
  }: {
    available: boolean
    continueSession: boolean
    origin: PlaybackStartOptions["origin"]
    requestId: number
    sessionGeneration: number
    stationCarrierRequest?: number
  }) => {
    const lifecycleStatus = playbackLifecycleRef.current.status
    // Replacing a station does not create a new carrier. Its original held
    // activation still settles against the same continuing media session.
    const sameStationCarrier = stationCarrierRequest !== undefined
      && stationCarrierRequest === stationCarrierRequestRef.current
      && activePlaybackKindRef.current === "station"
      && (lifecycleStatus === "loading" || lifecycleStatus === "playing")
    if (sessionGeneration !== playbackSessionGenerationRef.current
      || (requestId !== playbackRequestIdRef.current && !sameStationCarrier)) return
    const canPublishNotice = lifecycleStatus !== "failed" && lifecycleStatus !== "stopped"
    const integrationAvailable = Boolean(
      available
      && mediaSessionControllerRef.current?.isAvailable()
      && interruptionMonitorRef.current?.isAvailable(),
    )
    setMediaIntegrationAvailable(integrationAvailable)
    if (
      integrationAvailable
      && canPublishNotice
      && origin !== "media-session"
      && !continueSession
      && document.visibilityState !== "hidden"
    ) {
      playbackLifecycleRef.current = {
        ...playbackLifecycleRef.current,
        noticeSessionId: playbackLifecycleRef.current.sessionId,
      }
      setInterruptionNoticeSessionId(playbackLifecycleRef.current.sessionId)
    } else if ((!integrationAvailable || !canPublishNotice) && !continueSession) {
      playbackLifecycleRef.current = {
        ...playbackLifecycleRef.current,
        noticeSessionId: null,
      }
      setInterruptionNoticeSessionId(null)
    }
  }, [])

  useEffect(() => {
    errorRef.current = error
  }, [error])

  /**
   * Publishes the runtime's public snapshot through the provider lease. Preview
   * state is always exposed separately, while only a committed runtime may
   * update the global player lifecycle or AtmoShaper recipe snapshot.
   */
  const publishAtmoShaperRuntimeSnapshot = useCallback((
    snapshot: AtmoShaperRuntimeSnapshot,
    runtimeLease: number,
  ) => {
    if (runtimeLease !== atmoShaperRuntimeLeaseRef.current) return

    // Promotion owns its prepare/commit boundary. Runtime callbacks produced
    // while the handle is moving must not publish a loading player or erase
    // the cancellable preview before the transaction settles.
    if (atmoShaperPromotionRef.current?.runtimeLease === runtimeLease) return

    // A disposing committed graph may report late playing/failed state after
    // explicit Stop. Reject it before preview-facing or global publication.
    if (!canPublishAtmoShaperCommittedSnapshot({
      explicitIntent: playbackLifecycleRef.current.explicitIntent,
      runtimeOwner: atmoShaperRuntimeOwnerRef.current,
      snapshotStatus: snapshot.status,
    })) return

    atmoShaperPreviewRef.current = snapshot.preview
    setAtmoShaperPreview(snapshot.preview)
    if (snapshot.preview?.status === "failed" || !snapshot.preview) {
      atmoShaperPreviewInterruptedRef.current = false
    }

    if (
      atmoShaperRuntimeOwnerRef.current !== "committed"
      || activePlaybackKindRef.current !== "atmoshaper"
    ) return

    const nextSnapshot = {
      ...snapshot,
      recipe: atmoShaperRecipeRef.current ?? snapshot.recipe,
    } as AtmoShaperRuntimeSnapshot
    setAtmoShaperSnapshot(nextSnapshot)
    const lifecycle = playbackLifecycleRef.current
    if (
      lifecycle.status !== "loading"
      && lifecycle.status !== "interrupted"
    ) {
      if (
        nextSnapshot.status === "playing"
        || nextSnapshot.status === "paused"
        || nextSnapshot.status === "failed"
      ) {
        playbackLifecycleRef.current = {
          ...lifecycle,
          status: nextSnapshot.status,
          explicitIntent: nextSnapshot.status === "paused" ? "pause" : "play",
        }
        setPlaybackState(nextSnapshot.status)
      }
    }
    if (nextSnapshot.status === "failed") {
      setError(
        firstAtmoShaperError(nextSnapshot)
          ?? `${ATMOSPHERE_PUBLIC_LABELS.name} could not start any layer.`,
      )
      mediaCarrierRef.current?.stopAndDismiss()
      const metadata = activeStationMetadataRef.current
      if (metadata) publishMediaSession(metadata, "failed")
    } else if (nextSnapshot.status === "stopped") {
      // Preview does not keep an otherwise stopped committed mix published as
      // a global player or Media Session owner.
      commitPlaybackLifecycle({ type: "EXPLICIT_STOP" })
      setError(null)
      mediaCarrierRef.current?.stopAndDismiss()
      mediaSessionControllerRef.current?.clear()
    }
  }, [commitPlaybackLifecycle, publishMediaSession])

  /** Creates the only lazy AtmoShaper composition root for mixes and previews. */
  const loadAtmoShaperRuntime = useCallback((runtimeLease: number) => (
    import("@/lib/atmoshaper/runtime").then(async ({ createAtmoShaperRuntime }) => {
      const runtime = await createAtmoShaperRuntime({
        initialMasterVolume: volumeRef.current,
        onSnapshot(snapshot) {
          publishAtmoShaperRuntimeSnapshot(snapshot as AtmoShaperRuntimeSnapshot, runtimeLease)
        },
      })
      return runtime as LoadedAtmoShaperRuntime
    })
  ), [publishAtmoShaperRuntimeSnapshot])

  // A preinstalled loopback-only browser-QA request receives provider-owned
  // snapshots without exposing audio nodes. The dynamic module is compiled
  // only into the dedicated QA build and remains loopback/request guarded.
  useEffect(() => {
    if (!atmoShaperBrowserQaBuild) return
    const getDiagnostics = (): AtmoShaperBrowserQaDiagnostics => ({
      activePlaybackKind: activePlaybackKindRef.current,
      activeStationId: activeStationIdRef.current,
      error: errorRef.current,
      playbackState: playbackLifecycleRef.current.status as PlaybackState,
      recipe: atmoShaperRecipeRef.current,
      atmoShaperPreview: atmoShaperPreviewRef.current,
      runtime: atmoShaperRuntimeRef.current?.getSnapshot() ?? null,
    })
    let cancelled = false
    let dispose: () => void = () => undefined
    void import("@/lib/atmoshaper/browser-qa").then(({ installAtmoShaperBrowserQaDiagnostics }) => {
      if (cancelled) return
      dispose = installAtmoShaperBrowserQaDiagnostics(getDiagnostics)
    })
    return () => {
      cancelled = true
      dispose()
    }
  }, [])

  /** Retires the ephemeral slot and releases a preview-only runtime. */
  const stopAtmoShaperPreviewSlot = useCallback(async () => {
    const previewLease = ++atmoShaperPreviewLeaseRef.current
    atmoShaperPreviewInterruptedRef.current = false
    const runtimeLease = atmoShaperRuntimeLeaseRef.current
    const runtimeOwner = atmoShaperRuntimeOwnerRef.current
    const runtime = atmoShaperRuntimeRef.current
    const pendingRuntime = atmoShaperPendingRuntimeRef.current
    const pendingPromotion = atmoShaperPromotionPromiseRef.current

    if (!runtime) {
      if (runtimeOwner === "preview" && pendingRuntime) {
        await disposeAtmoShaperRuntime()
        return
      }
      if (previewLease !== atmoShaperPreviewLeaseRef.current) return
      atmoShaperPreviewRef.current = null
      setAtmoShaperPreview(null)
      return
    }

    try {
      await runtime.stopPreview()
    } catch {
      // A preview-only runtime is disposed below; a committed runtime keeps its
      // healthy recipe handles even if terminal preview cleanup was imperfect.
    }
    if (pendingPromotion) {
      try {
        await pendingPromotion
      } catch {
        // The promotion transaction owns its rollback and terminal cleanup.
      }
    }
    if (
      previewLease !== atmoShaperPreviewLeaseRef.current
      || runtimeLease !== atmoShaperRuntimeLeaseRef.current
      || atmoShaperRuntimeRef.current !== runtime
    ) return

    atmoShaperPreviewRef.current = null
    setAtmoShaperPreview(null)
    if (runtimeOwner === "preview") await disposeAtmoShaperRuntime()
  }, [disposeAtmoShaperRuntime])

  /** Public Stop also supersedes preview requests waiting at an ownership boundary. */
  const stopAtmoShaperPreview = useCallback(async () => {
    atmoShaperPreviewRequestLeaseRef.current += 1
    await stopAtmoShaperPreviewSlot()
  }, [stopAtmoShaperPreviewSlot])

  /** Updates only the ephemeral layer; the global player volume stays untouched. */
  const setAtmoShaperPreviewVolume = useCallback(async (volume: number) => {
    const previewLease = atmoShaperPreviewLeaseRef.current
    const runtimeLease = atmoShaperRuntimeLeaseRef.current
    const runtime = atmoShaperRuntimeRef.current
    if (!runtime || !atmoShaperPreviewRef.current) return
    await runtime.setPreviewVolume(volume)
    if (
      previewLease !== atmoShaperPreviewLeaseRef.current
      || runtimeLease !== atmoShaperRuntimeLeaseRef.current
      || atmoShaperRuntimeRef.current !== runtime
    ) return
    const preview = runtime.getSnapshot().preview
    atmoShaperPreviewRef.current = preview
    setAtmoShaperPreview(preview)
  }, [])

  /**
   * Starts one uncommitted source. An ordinary station is fully disposed first,
   * while an existing committed mixer runtime is reused for layered preview.
   */
  const previewAtmoShaperLayer = useCallback(async (layer: AtmoShaperLayer) => {
    cancelGenerativeFmPrewarm()
    const sharedRuntime = runtimeRef.current
    const audioContextUnlock = resumeAtmoShaperAudioContext(sharedRuntime).then(
      () => ({ status: "ready" as const }),
      (caughtError: unknown) => ({ status: "failed" as const, caughtError }),
    )
    if (sharedRuntime) ensureInterruptionMonitor(sharedRuntime)
    const previewRequestLease = ++atmoShaperPreviewRequestLeaseRef.current
    const admittedPlaybackRequestId = playbackRequestIdRef.current
    const admittedSessionGeneration = playbackSessionGenerationRef.current

    // A new preview is a later user intent than an in-flight promotion. Finish
    // its cancellation/rollback first so an adopted old handle cannot remain
    // audible beneath the newer ephemeral slot.
    if (atmoShaperPromotionPromiseRef.current) {
      await stopAtmoShaperPreviewSlot()
    }
    if (!canContinueAtmoShaperPreviewRequest({
      previewRequestCurrent: previewRequestLease === atmoShaperPreviewRequestLeaseRef.current,
      playbackRequestCurrent: admittedPlaybackRequestId === playbackRequestIdRef.current,
      sessionCurrent: admittedSessionGeneration === playbackSessionGenerationRef.current,
    })) return

    const previewLease = ++atmoShaperPreviewLeaseRef.current
    atmoShaperPreviewInterruptedRef.current = false

    if (activePlaybackKindRef.current === "station") {
      discardPendingStation()
      cancelStoppedPlayerRetirement()
      const requestId = playbackRequestIdRef.current + 1
      playbackRequestIdRef.current = requestId
      playbackSessionGenerationRef.current += 1
      const sessionGeneration = playbackSessionGenerationRef.current
      const ordinaryStationDisposal = runtimeRef.current?.controller.stopAndWait()
        ?? Promise.resolve({ requestId: 0 })
      await ordinaryStationDisposal
      if (
        previewLease !== atmoShaperPreviewLeaseRef.current
        || requestId !== playbackRequestIdRef.current
        || sessionGeneration !== playbackSessionGenerationRef.current
        || activePlaybackKindRef.current !== "station"
      ) return

      activePlaybackKindRef.current = null
      activeStationIdRef.current = null
      activeStationMetadataRef.current = null
      activeStationArtworkRef.current = null
      setActivePlaybackKind(null)
      setActiveStationId(null)
      setActiveStationTitle(null)
      setActiveStationArtwork(null)
      setAtmoShaperSnapshot(null)
      commitPlaybackLifecycle({ type: "EXPLICIT_STOP" })
      setLoadingProgress(null)
      setLoadingStartedAt(null)
      loadingStationIdRef.current = null
      setError(null)
      mediaCarrierRef.current?.stopAndDismiss()
      mediaSessionControllerRef.current?.clear()
    }

    if (previewLease !== atmoShaperPreviewLeaseRef.current) return

    let runtimeLease = atmoShaperRuntimeLeaseRef.current
    let runtime = atmoShaperRuntimeRef.current
    const runtimeOwner = atmoShaperRuntimeOwnerRef.current
    const canReuseRuntime = runtimeOwner === "preview" || (
      runtimeOwner === "committed" && activePlaybackKindRef.current === "atmoshaper"
    )

    try {
      const unlock = await audioContextUnlock
      if (unlock.status === "failed") throw unlock.caughtError
      if (!canReuseRuntime) {
        await atmoShaperDisposalPromiseRef.current
        if (previewLease !== atmoShaperPreviewLeaseRef.current) return
        runtimeLease = ++atmoShaperRuntimeLeaseRef.current
        atmoShaperRuntimeOwnerRef.current = "preview"
        const pendingRuntime = loadAtmoShaperRuntime(runtimeLease)
        atmoShaperPendingRuntimeRef.current = pendingRuntime
        runtime = await pendingRuntime
        if (atmoShaperPendingRuntimeRef.current === pendingRuntime) {
          atmoShaperPendingRuntimeRef.current = null
        }
        if (
          previewLease !== atmoShaperPreviewLeaseRef.current
          || runtimeLease !== atmoShaperRuntimeLeaseRef.current
          || atmoShaperRuntimeOwnerRef.current !== "preview"
        ) return
        atmoShaperRuntimeRef.current = runtime
      } else if (!runtime) {
        const pendingRuntime = atmoShaperPendingRuntimeRef.current
        if (!pendingRuntime) return
        runtime = await pendingRuntime
        if (
          previewLease !== atmoShaperPreviewLeaseRef.current
          || runtimeLease !== atmoShaperRuntimeLeaseRef.current
          || (
            atmoShaperRuntimeOwnerRef.current !== "preview"
            && atmoShaperRuntimeOwnerRef.current !== "committed"
          )
        ) return
        atmoShaperRuntimeRef.current = runtime
      }

      interruptionMonitorRef.current?.start()
      await runtime.startPreview(layer)
      if (
        previewLease !== atmoShaperPreviewLeaseRef.current
        || runtimeLease !== atmoShaperRuntimeLeaseRef.current
        || atmoShaperRuntimeRef.current !== runtime
      ) return
      const preview = runtime.getSnapshot().preview
      atmoShaperPreviewRef.current = preview
      setAtmoShaperPreview(preview)
    } catch (caughtError) {
      if (
        previewLease !== atmoShaperPreviewLeaseRef.current
        || runtimeLease !== atmoShaperRuntimeLeaseRef.current
      ) return
      atmoShaperPendingRuntimeRef.current = null
      if (!atmoShaperRuntimeRef.current && atmoShaperRuntimeOwnerRef.current === "preview") {
        atmoShaperRuntimeOwnerRef.current = null
      }
      const failedPreview: AtmoShaperPreviewSnapshot = {
        layer,
        status: "failed",
        error: caughtError instanceof Error ? caughtError.message : "This preview could not start.",
      }
      atmoShaperPreviewRef.current = failedPreview
      setAtmoShaperPreview(failedPreview)
    }
  }, [
    discardPendingStation,
    cancelStoppedPlayerRetirement,
    commitPlaybackLifecycle,
    ensureInterruptionMonitor,
    loadAtmoShaperRuntime,
    stopAtmoShaperPreviewSlot,
  ])

  const playStation = useCallback(async (
    stationId: string,
    options: PlaybackStartOptions = {},
  ) => {
    cancelGenerativeFmPrewarm()
    cancelStoppedPlayerRetirement()
    const readyRuntime = runtimeRef.current
    if (readyRuntime?.supportsPreparedStationPlayback
      && activePlaybackKindRef.current === "station"
      && (playbackLifecycleRef.current.status === "playing" || playbackLifecycleRef.current.status === "loading")
      && readyRuntime.controller.getActiveStationId() !== null
      && readyRuntime.controller.getActiveStationId() === activeStationIdRef.current) {
      // A held carrier can leave the first scheduled graph in Loading. A
      // subsequent accepted selection still has a real incumbent to retain.
      if (playbackLifecycleRef.current.status === "loading") {
        commitPlaybackLifecycle({ type: "START_SUCCEEDED", sessionId: playbackLifecycleRef.current.sessionId })
      }
      if (pendingStationRef.current && stationId === activeStationIdRef.current) {
        cancelPendingStation()
        return
      }
      await replacePlayingStation(readyRuntime, stationId, options)
      return
    }
    discardPendingStation()
    const requestId = playbackRequestIdRef.current + 1
    playbackRequestIdRef.current = requestId
    const atmoShaperPreviewStop = stopAtmoShaperPreview()
    const atmoShaperDisposal = disposeAtmoShaperRuntime()
    const continueSession = options.continueSession === true
      && playbackLifecycleRef.current.sessionId > 0
      && playbackLifecycleRef.current.status !== "stopped"
    if (continueSession) {
      const continued = {
        ...playbackLifecycleRef.current,
        status: "loading" as const,
        explicitIntent: "play" as const,
        interruptionObserved: false,
      }
      playbackLifecycleRef.current = continued
      setPlaybackState("loading")
    } else {
      playbackSessionGenerationRef.current += 1
      commitPlaybackLifecycle({
        type: options.origin === "media-session" ? "BEGIN_EXTERNAL_SESSION" : "BEGIN_IN_APP_SESSION",
        savedDefault: resumeAfterInterruptionDefaultRef.current,
        documentVisible: document.visibilityState !== "hidden",
        integrationAvailable: mediaIntegrationAvailable,
      })
    }
    const sessionGeneration = playbackSessionGenerationRef.current
    const lifecycleSessionId = playbackLifecycleRef.current.sessionId
    const retainedMetadata = activeStationIdRef.current === stationId
      ? activeStationMetadataRef.current
      : null
    const resolvedSuppliedArtwork = options.artworkInput
      ? resolveAtmosphereStationArtworkInput(options.artworkInput)
      : null
    const suppliedArtwork = resolvedSuppliedArtwork?.stationId === stationId
      ? resolvedSuppliedArtwork
      : null
    const retainedArtwork = activeStationIdRef.current === stationId
      ? activeStationArtworkRef.current
      : null
    const initialArtwork = suppliedArtwork ?? retainedArtwork
    activePlaybackKindRef.current = "station"
    activeStationIdRef.current = stationId
    activeStationArtworkRef.current = initialArtwork
    setActivePlaybackKind("station")
    setActiveStationId(stationId)
    setActiveStationTitle(initialArtwork?.title ?? retainedMetadata?.title ?? null)
    setActiveStationArtwork(initialArtwork)
    setAtmoShaperSnapshot(null)
    setLoadingProgress(0.02)
    setLoadingStartedAt(Date.now())
    loadingStationIdRef.current = stationId
    setError(null)
    publishMediaSession(
      retainedMetadata ?? {
        id: stationId,
        title: initialArtwork?.title ?? ATMOSPHERE_PUBLIC_LABELS.name,
        artist: PUBLIC_PRODUCT_IDENTITY.name,
      },
      "loading",
    )

    // Start the carrier before the first await so media ownership is requested
    // in the same user-activation turn as the accepted Play intent.
    const stationCarrierRequest = ++stationCarrierRequestRef.current
    const carrierStartPromise = mediaCarrierRef.current?.start()
      ?? Promise.resolve({ available: false })

    let runtimeAndStation: { runtime: LoadedAtmosphereRuntime, station: AtmosphereStation }
    try {
      const runtime = await getRuntime()
      ensureInterruptionMonitor(runtime)
      const station = runtime.getAtmosphereStationById(stationId)
      runtimeAndStation = { runtime, station }
    } catch (caughtError) {
      if (
        requestId !== playbackRequestIdRef.current
        || sessionGeneration !== playbackSessionGenerationRef.current
      ) {
        return
      }

      loadingStationIdRef.current = null
      setLoadingProgress(null)
      setLoadingStartedAt(null)
      commitPlaybackLifecycle({ type: "START_FAILED", sessionId: lifecycleSessionId })
      mediaCarrierRef.current?.stopAndDismiss()
      mediaSessionControllerRef.current?.clear()
      setError(caughtError instanceof Error ? caughtError.message : "Audio runtime could not load.")
      return
    }
    const { runtime, station } = runtimeAndStation
    const stationArtwork = suppliedArtwork ?? resolveAtmosphereStationArtworkInput(station)

    void carrierStartPromise
      .catch(() => ({ available: false }))
      .then(({ available }) => {
        settleMediaIntegrationAvailability({
          available,
          continueSession,
          origin: options.origin,
          requestId,
          sessionGeneration,
          stationCarrierRequest,
        })
      })

    if (
      requestId !== playbackRequestIdRef.current
      || sessionGeneration !== playbackSessionGenerationRef.current
    ) {
      return
    }

    if (!station.enabled) {
      setActiveStationId(station.id)
      setActiveStationTitle(station.title)
      setActiveStationArtwork(stationArtwork)
      activeStationArtworkRef.current = stationArtwork
      activeStationMetadataRef.current = {
        id: station.id,
        title: station.title,
        artist: getStationArtist(station),
      }
      commitPlaybackLifecycle({ type: "START_FAILED", sessionId: lifecycleSessionId })
      setLoadingProgress(null)
      setLoadingStartedAt(null)
      loadingStationIdRef.current = null
      setError(station.disabledReason ?? "This station is not playable yet.")
      mediaCarrierRef.current?.stopAndDismiss()
      mediaSessionControllerRef.current?.clear()
      return
    }

    const stationMetadata = { id: station.id, title: station.title, artist: getStationArtist(station) }
    setActiveStationId(station.id)
    setActiveStationTitle(station.title)
    setActiveStationArtwork(stationArtwork)
    activeStationIdRef.current = station.id
    activeStationArtworkRef.current = stationArtwork
    activeStationMetadataRef.current = stationMetadata
    setPlaybackState("loading")
    setLoadingProgress(0.05)
    setLoadingStartedAt(Date.now())
    loadingStationIdRef.current = station.id
    setError(null)
    publishMediaSession(stationMetadata, "loading")

    try {
      await atmoShaperPreviewStop
      await atmoShaperDisposal
      if (
        requestId !== playbackRequestIdRef.current
        || sessionGeneration !== playbackSessionGenerationRef.current
      ) {
        return
      }
      const runtimeResult = await runtime.controller.start(station)
      await carrierStartPromise.catch(() => ({ available: false }))
      if (
        runtimeResult.status !== "active"
        || requestId !== playbackRequestIdRef.current
        || sessionGeneration !== playbackSessionGenerationRef.current
      ) {
        return
      }

      loadingStationIdRef.current = null
      setLoadingProgress(null)
      setLoadingStartedAt(null)
      commitPlaybackLifecycle({ type: "START_SUCCEEDED", sessionId: lifecycleSessionId })
      publishMediaSession(stationMetadata, "playing")
      setStorageState((current) => ({
        ...current,
        recentStations: [station.id, ...current.recentStations.filter((id) => id !== station.id)].slice(0, 12),
      }))
    } catch (caughtError) {
      if (
        requestId !== playbackRequestIdRef.current
        || sessionGeneration !== playbackSessionGenerationRef.current
      ) {
        return
      }

      loadingStationIdRef.current = null
      setLoadingProgress(null)
      setLoadingStartedAt(null)
      commitPlaybackLifecycle({ type: "START_FAILED", sessionId: lifecycleSessionId })
      mediaCarrierRef.current?.pauseRetained()
      publishMediaSession(stationMetadata, "paused")
      setError(caughtError instanceof Error ? caughtError.message : "Audio could not start.")
    }
  }, [
    cancelPendingStation,
    discardPendingStation,
    replacePlayingStation,
    cancelStoppedPlayerRetirement,
    commitPlaybackLifecycle,
    disposeAtmoShaperRuntime,
    ensureInterruptionMonitor,
    getRuntime,
    mediaIntegrationAvailable,
    publishMediaSession,
    settleMediaIntegrationAvailability,
    stopAtmoShaperPreview,
  ])

  /**
   * Replaces the ordinary station owner with one lazily composed mixer. The
   * provider owns the cross-source lease; the runtime owns only mix layers.
   */
  const playAtmoShaper = useCallback(async (
    recipe: AtmoShaperRecipe,
    options: Pick<PlaybackStartOptions, "origin"> = {},
  ) => {
    discardPendingStation()
    cancelGenerativeFmPrewarm()
    const sharedRuntime = runtimeRef.current
    const audioContextUnlock = resumeAtmoShaperAudioContext(sharedRuntime)
    if (sharedRuntime) ensureInterruptionMonitor(sharedRuntime)
    cancelStoppedPlayerRetirement()
    const requestId = playbackRequestIdRef.current + 1
    playbackRequestIdRef.current = requestId
    playbackSessionGenerationRef.current += 1
    const sessionGeneration = playbackSessionGenerationRef.current
    commitPlaybackLifecycle({
      type: options.origin === "media-session" ? "BEGIN_EXTERNAL_SESSION" : "BEGIN_IN_APP_SESSION",
      savedDefault: resumeAfterInterruptionDefaultRef.current,
      documentVisible: document.visibilityState !== "hidden",
      integrationAvailable: mediaIntegrationAvailable,
    })
    const lifecycleSessionId = playbackLifecycleRef.current.sessionId

    // Cross-source replacement waits for the ordinary handle's fade/disposal;
    // ordinary station pause and station-to-station replacement remain on the
    // controller's backward-compatible immediate stop path.
    const ordinaryStationDisposal = runtimeRef.current?.controller.stopAndWait()
      ?? Promise.resolve({ requestId: 0 })
    const atmoShaperPreviewStop = stopAtmoShaperPreview()
    const priorAtmoShaperDisposal = disposeAtmoShaperRuntime()
    const runtimeLease = ++atmoShaperRuntimeLeaseRef.current
    atmoShaperRuntimeOwnerRef.current = "committed"
    const pendingRuntime = Promise.all([
      audioContextUnlock,
      ordinaryStationDisposal,
      atmoShaperPreviewStop,
      priorAtmoShaperDisposal,
    ]).then(() => loadAtmoShaperRuntime(runtimeLease))
    atmoShaperPendingRuntimeRef.current = pendingRuntime

    const title = resolveAtmospherePublicTitle(recipe.name)
    const artwork: AtmosphereStationArtworkInput = {
      stationId: `atmoshaper:${recipe.artworkSeed}`,
      title,
      description: `A custom ${ATMOSPHERE_PUBLIC_LABELS.name} mix.`,
      groupId: "atmoshaper",
    }
    const metadata = { id: artwork.stationId, title, artist: PUBLIC_PRODUCT_IDENTITY.name }
    atmoShaperRecipeRef.current = recipe
    atmoShaperDesiredRecipeRef.current = recipe
    atmoShaperRecipeRevisionRef.current += 1
    atmoShaperDesiredTransportRef.current = "playing"
    activePlaybackKindRef.current = "atmoshaper"
    activeStationIdRef.current = null
    activeStationMetadataRef.current = metadata
    activeStationArtworkRef.current = artwork
    setActivePlaybackKind("atmoshaper")
    setActiveStationId(null)
    setActiveStationTitle(title)
    setActiveStationArtwork(artwork)
    setAtmoShaperSnapshot({ status: "loading", recipe, layers: {}, activeLayers: {}, preview: null })
    setLoadingProgress(null)
    setLoadingStartedAt(Date.now())
    loadingStationIdRef.current = null
    setError(null)
    publishMediaSession(metadata, "loading")

    // Preserve the current user-activation turn for platform media ownership.
    const carrierStartPromise = mediaCarrierRef.current?.start()
      ?? Promise.resolve({ available: false })

    try {
      const runtime = await pendingRuntime
      if (atmoShaperPendingRuntimeRef.current === pendingRuntime) {
        atmoShaperPendingRuntimeRef.current = null
      }
      if (runtimeLease !== atmoShaperRuntimeLeaseRef.current) return
      atmoShaperRuntimeRef.current = runtime

      const readStartupState = () => ({
        recipe: atmoShaperRecipeRef.current ?? recipe,
        revision: atmoShaperRecipeRevisionRef.current,
        desiredTransport: atmoShaperDesiredTransportRef.current,
      })
      const isStartupCurrent = () => (
        runtimeLease === atmoShaperRuntimeLeaseRef.current
        && sessionGeneration === playbackSessionGenerationRef.current
        && activePlaybackKindRef.current === "atmoshaper"
      )
      const commandGate = atmoShaperCommandGateRef.current
      if (!commandGate) return
      const guardedStartup = commandGate.run({
        isCurrent: isStartupCurrent,
        execute: () => settleSourceRuntimeStartup({
          runtime,
          isCurrent: isStartupCurrent,
          readState: readStartupState,
        }),
      })
      const startupPromise = guardedStartup.then((result) => (
        result.status === "executed"
          ? result.value
          : { status: "stale" as const, ...readStartupState() }
      ))
      atmoShaperStartupPromiseRef.current = startupPromise
      const startup = await startupPromise.finally(() => {
        if (atmoShaperStartupPromiseRef.current === startupPromise) {
          atmoShaperStartupPromiseRef.current = null
        }
      })
      await carrierStartPromise.catch(() => ({ available: false }))
      if (
        startup.status !== "current"
        || sessionGeneration !== playbackSessionGenerationRef.current
        || runtimeLease !== atmoShaperRuntimeLeaseRef.current
        || activePlaybackKindRef.current !== "atmoshaper"
      ) return

      const snapshot = runtime.getSnapshot()
      const latestMetadata = activeStationMetadataRef.current ?? metadata
      setLoadingStartedAt(null)
      if (snapshot.status === "playing") {
        commitPlaybackLifecycle({ type: "START_SUCCEEDED", sessionId: lifecycleSessionId })
        setError(null)
        publishMediaSession(latestMetadata, "playing")
      } else if (snapshot.status === "paused") {
        setError(null)
        mediaCarrierRef.current?.pauseRetained()
        publishMediaSession(latestMetadata, "paused")
      } else if (snapshot.status === "stopped") {
        // A remove-last edit can settle while carrier startup is still pending.
        commitPlaybackLifecycle({ type: "EXPLICIT_STOP" })
        setError(null)
        mediaCarrierRef.current?.stopAndDismiss()
        mediaSessionControllerRef.current?.clear()
      } else {
        commitPlaybackLifecycle({ type: "START_FAILED", sessionId: lifecycleSessionId })
        setError(
          firstAtmoShaperError(snapshot)
            ?? `${ATMOSPHERE_PUBLIC_LABELS.name} could not start any layer.`,
        )
        mediaCarrierRef.current?.stopAndDismiss()
        publishMediaSession(latestMetadata, "failed")
      }
    } catch (caughtError) {
      if (atmoShaperPendingRuntimeRef.current === pendingRuntime) {
        atmoShaperPendingRuntimeRef.current = null
      }
      if (
        sessionGeneration !== playbackSessionGenerationRef.current
        || activePlaybackKindRef.current !== "atmoshaper"
      ) return
      setLoadingStartedAt(null)
      commitPlaybackLifecycle({ type: "START_FAILED", sessionId: lifecycleSessionId })
      mediaCarrierRef.current?.stopAndDismiss()
      mediaSessionControllerRef.current?.clear()
      setError(
        caughtError instanceof Error
          ? caughtError.message
          : `${ATMOSPHERE_PUBLIC_LABELS.name} audio could not start.`,
      )
    }

    void carrierStartPromise
      .catch(() => ({ available: false }))
      .then(({ available }) => settleMediaIntegrationAvailability({
        available,
        continueSession: false,
        origin: options.origin,
        requestId,
        sessionGeneration,
      }))
  }, [
    discardPendingStation,
    cancelStoppedPlayerRetirement,
    commitPlaybackLifecycle,
    disposeAtmoShaperRuntime,
    ensureInterruptionMonitor,
    loadAtmoShaperRuntime,
    mediaIntegrationAvailable,
    publishMediaSession,
    settleMediaIntegrationAvailability,
    stopAtmoShaperPreview,
  ])

  /**
   * Transfers the live preview handle into the committed mixer owner. Player
   * and Media Session identity are published only after the handle transfer.
   * The carrier is requested earlier to preserve the user-activation turn.
   */
  const promoteAtmoShaperPreview = useCallback(async (recipe: AtmoShaperRecipe) => {
    const runtime = atmoShaperRuntimeRef.current
    const preview = atmoShaperPreviewRef.current
    const runtimeLease = atmoShaperRuntimeLeaseRef.current
    const commandGate = atmoShaperCommandGateRef.current
    if (!runtime || !preview || !commandGate) {
      return toAtmoShaperPromotionResult("superseded")
    }
    if (preview.status !== "playing" && preview.status !== "paused") {
      return preview.status === "failed"
        ? toAtmoShaperPromotionResult(
          "commit",
          preview.error ?? "This preview could not be promoted.",
        )
        : toAtmoShaperPromotionResult("superseded")
    }

    atmoShaperPreviewRequestLeaseRef.current += 1
    const promotionGeneration = ++atmoShaperPromotionGenerationRef.current
    const previewLease = ++atmoShaperPreviewLeaseRef.current
    const hadMediaOwnership = hasCommittedAtmoShaperMediaOwnership(
      atmoShaperRuntimeOwnerRef.current,
      activePlaybackKindRef.current,
      playbackLifecycleRef.current.status as PlaybackState,
    )
    const priorRecipe = atmoShaperRecipeRef.current
    const priorDesiredTransport = atmoShaperDesiredTransportRef.current
    atmoShaperDesiredRecipeRef.current = recipe
    cancelStoppedPlayerRetirement()

    let requestId = playbackRequestIdRef.current
    let sessionGeneration = playbackSessionGenerationRef.current
    if (!hadMediaOwnership) {
      requestId += 1
      playbackRequestIdRef.current = requestId
      playbackSessionGenerationRef.current += 1
      sessionGeneration = playbackSessionGenerationRef.current
    }

    // Request the carrier in the accepted user-activation turn, but never for
    // preview alone. A live committed mix retains its existing carrier; a
    // stopped or failed committed runtime must reacquire a new media session.
    const carrierStartPromise = hadMediaOwnership
      ? null
      : mediaCarrierRef.current?.start() ?? Promise.resolve({ available: false })

    const promotionTransaction = { generation: promotionGeneration, previewLease, runtimeLease }
    atmoShaperPromotionRef.current = promotionTransaction

    const isGlobalTransactionCurrent = () => (
      requestId === playbackRequestIdRef.current
      && sessionGeneration === playbackSessionGenerationRef.current
    )
    const isRuntimeTransactionCurrent = () => (
      runtimeLease === atmoShaperRuntimeLeaseRef.current
      && atmoShaperRuntimeRef.current === runtime
    )
    const isPromotionTransactionCurrent = () => (
      promotionGeneration === atmoShaperPromotionGenerationRef.current
      && atmoShaperPromotionRef.current === promotionTransaction
    )
    const readDesiredPromotionRecipe = () => {
      const desiredRecipe = atmoShaperDesiredRecipeRef.current
      return desiredRecipe?.layers.some((layer) => (
        isSameAtmoShaperLayerSource(layer, preview.layer)
      )) ? desiredRecipe : null
    }

    /** Retires a transfer that never owned media, without touching a newer owner. */
    const retireUnownedPromotion = async (failureMessage?: string) => {
      if (isRuntimeTransactionCurrent()) await disposeAtmoShaperRuntime()
      if (!isGlobalTransactionCurrent()) return

      activePlaybackKindRef.current = null
      activeStationIdRef.current = null
      activeStationMetadataRef.current = null
      activeStationArtworkRef.current = null
      atmoShaperRecipeRef.current = priorRecipe
      atmoShaperDesiredRecipeRef.current = priorRecipe
      atmoShaperDesiredTransportRef.current = "paused"
      setActivePlaybackKind(null)
      setActiveStationId(null)
      setActiveStationTitle(null)
      setActiveStationArtwork(null)
      setAtmoShaperSnapshot(priorRecipe
        ? { status: "stopped", recipe: priorRecipe, layers: {}, activeLayers: {}, preview: null }
        : null)
      setLoadingProgress(null)
      setLoadingStartedAt(null)
      loadingStationIdRef.current = null
      commitPlaybackLifecycle({ type: "EXPLICIT_STOP" })
      mediaCarrierRef.current?.stopAndDismiss()
      mediaSessionControllerRef.current?.clear()
      setError(failureMessage ?? null)
    }

    /** Removes a cancelled promoted layer while retaining the prior live mix. */
    const restoreCommittedPromotion = async (failureMessage?: string) => {
      if (!priorRecipe || !isRuntimeTransactionCurrent() || !isGlobalTransactionCurrent()) return
      const restoration = await commandGate.run({
        isCurrent: () => (
          isPromotionTransactionCurrent()
          && isRuntimeTransactionCurrent()
          && isGlobalTransactionCurrent()
        ),
        execute: async () => {
          if (!areAtmoShaperRecipesEqual(runtime.getSnapshot().recipe, priorRecipe)) {
            await runtime.applyRecipe(priorRecipe)
          }
          return runtime.getSnapshot()
        },
      })
      if (restoration.status === "superseded") return

      atmoShaperDesiredTransportRef.current = priorDesiredTransport
      atmoShaperRecipeRef.current = priorRecipe
      atmoShaperDesiredRecipeRef.current = priorRecipe
      const restoredSnapshot = {
        ...restoration.value,
        recipe: priorRecipe,
        preview: null,
      } as AtmoShaperRuntimeSnapshot
      atmoShaperPromotedPreviewRef.current = null
      if (atmoShaperPromotionRef.current === promotionTransaction) {
        atmoShaperPromotionRef.current = null
      }
      publishAtmoShaperRuntimeSnapshot(restoredSnapshot, runtimeLease)
      setLoadingStartedAt(null)
      if (failureMessage) setError(failureMessage)
    }

    const promotionPromise = (async (): Promise<AtmoShaperPromotionResult> => {
      try {
        let promotionCommand: {
          recipe: AtmoShaperRecipe
          snapshot: AtmoShaperRuntimeSnapshot
          receipt: AtmoShaperPromotionAdoptionReceipt
        } | null = null

        // Recipe sync may advance the desired recipe while preview adoption is
        // in flight. Re-enter the same gate until the adopted handle and latest
        // provider intent converge; no second promote call is needed because
        // the receipt proves the first command adopted this runtime/source.
        while (
          isPromotionTransactionCurrent()
          && isGlobalTransactionCurrent()
          && isRuntimeTransactionCurrent()
          && previewLease === atmoShaperPreviewLeaseRef.current
        ) {
          const desiredRecipe = readDesiredPromotionRecipe()
          if (!desiredRecipe) break
          const queuedPromotion = await commandGate.run({
            isCurrent: () => (
              isPromotionTransactionCurrent()
              && isGlobalTransactionCurrent()
              && isRuntimeTransactionCurrent()
              && previewLease === atmoShaperPreviewLeaseRef.current
              && areAtmoShaperRecipesEqual(readDesiredPromotionRecipe(), desiredRecipe)
            ),
            execute: async () => {
              const result = await executeAtmoShaperPromotionCommand({
                runtime,
                runtimeLease,
                previewLayer: preview.layer,
                desiredRecipe,
                priorReceipt: atmoShaperPromotedPreviewRef.current,
              })
              atmoShaperPromotedPreviewRef.current = result.receipt
              return result
            },
          })
          if (queuedPromotion.status === "executed") {
            promotionCommand = queuedPromotion.value
          }
          const latestDesiredRecipe = readDesiredPromotionRecipe()
          if (
            promotionCommand
            && latestDesiredRecipe
            && areAtmoShaperRecipesEqual(promotionCommand.recipe, latestDesiredRecipe)
          ) break
        }
        if (carrierStartPromise) await carrierStartPromise.catch(() => ({ available: false }))

        const settlement = settleAtmoShaperPromotion({
          transactionCurrent: isPromotionTransactionCurrent(),
          previewCurrent: previewLease === atmoShaperPreviewLeaseRef.current,
          runtimeCurrent: isRuntimeTransactionCurrent(),
          requestCurrent: requestId === playbackRequestIdRef.current,
          sessionCurrent: sessionGeneration === playbackSessionGenerationRef.current,
          hadMediaOwnership,
        })
        if (settlement === "superseded") return toAtmoShaperPromotionResult(settlement)
        if (settlement === "retire-unowned") {
          await retireUnownedPromotion()
          return toAtmoShaperPromotionResult(settlement)
        }
        if (settlement === "restore-committed") {
          await restoreCommittedPromotion()
          return toAtmoShaperPromotionResult(settlement)
        }
        if (
          !promotionCommand
          || !areAtmoShaperRecipesEqual(readDesiredPromotionRecipe(), promotionCommand.recipe)
        ) {
          if (hadMediaOwnership) await restoreCommittedPromotion()
          else await retireUnownedPromotion()
          return toAtmoShaperPromotionResult("superseded")
        }

        const committedRecipe = promotionCommand.recipe

        if (atmoShaperPromotionRef.current === promotionTransaction) {
          atmoShaperPromotionRef.current = null
        }
        const title = resolveAtmospherePublicTitle(committedRecipe.name)
        const artwork: AtmosphereStationArtworkInput = {
          stationId: `atmoshaper:${committedRecipe.artworkSeed}`,
          title,
          description: `A custom ${ATMOSPHERE_PUBLIC_LABELS.name} mix.`,
          groupId: "atmoshaper",
        }
        const metadata = { id: artwork.stationId, title, artist: PUBLIC_PRODUCT_IDENTITY.name }
        atmoShaperRecipeRef.current = committedRecipe
        atmoShaperDesiredRecipeRef.current = committedRecipe
        atmoShaperRecipeRevisionRef.current += 1
        atmoShaperDesiredTransportRef.current = preview.status === "paused" ? "paused" : "playing"
        atmoShaperRuntimeOwnerRef.current = "committed"
        activePlaybackKindRef.current = "atmoshaper"
        activeStationIdRef.current = null
        activeStationMetadataRef.current = metadata
        activeStationArtworkRef.current = artwork
        setActivePlaybackKind("atmoshaper")
        setActiveStationId(null)
        setActiveStationTitle(title)
        setActiveStationArtwork(artwork)
        setLoadingProgress(null)
        setLoadingStartedAt(null)
        loadingStationIdRef.current = null

        if (!hadMediaOwnership) {
          commitPlaybackLifecycle({
            type: "BEGIN_IN_APP_SESSION",
            savedDefault: resumeAfterInterruptionDefaultRef.current,
            documentVisible: document.visibilityState !== "hidden",
            integrationAvailable: mediaIntegrationAvailable,
          })
        }
        const lifecycleSessionId = playbackLifecycleRef.current.sessionId
        const snapshot = {
          ...promotionCommand.snapshot,
          recipe: committedRecipe,
        } as AtmoShaperRuntimeSnapshot
        publishAtmoShaperRuntimeSnapshot(snapshot, runtimeLease)
        if (snapshot.status === "playing") {
          if (!hadMediaOwnership) {
            commitPlaybackLifecycle({ type: "START_SUCCEEDED", sessionId: lifecycleSessionId })
          }
          setError(null)
          publishMediaSession(metadata, "playing")
        } else if (snapshot.status === "paused") {
          if (!hadMediaOwnership) {
            commitPlaybackLifecycle({ type: "START_SUCCEEDED", sessionId: lifecycleSessionId })
            commitPlaybackLifecycle({ type: "EXPLICIT_PAUSE" })
          }
          setError(null)
          mediaCarrierRef.current?.pauseRetained()
          publishMediaSession(metadata, "paused")
        } else if (snapshot.status === "stopped") {
          commitPlaybackLifecycle({ type: "EXPLICIT_STOP" })
          mediaCarrierRef.current?.stopAndDismiss()
          mediaSessionControllerRef.current?.clear()
        } else {
          if (!hadMediaOwnership) {
            commitPlaybackLifecycle({ type: "START_FAILED", sessionId: lifecycleSessionId })
          }
          const failureMessage = firstAtmoShaperError(snapshot)
            ?? `${ATMOSPHERE_PUBLIC_LABELS.name} could not promote this preview.`
          setError(failureMessage)
          mediaCarrierRef.current?.stopAndDismiss()
          publishMediaSession(metadata, "failed")
          return toAtmoShaperPromotionResult("commit", failureMessage)
        }
        return toAtmoShaperPromotionResult("commit")
      } catch (caughtError) {
        if (carrierStartPromise) await carrierStartPromise.catch(() => ({ available: false }))
        if (!isPromotionTransactionCurrent() || !isGlobalTransactionCurrent()) {
          return toAtmoShaperPromotionResult("superseded")
        }
        const message = caughtError instanceof Error
          ? caughtError.message
          : `${ATMOSPHERE_PUBLIC_LABELS.name} preview could not be promoted.`
        if (hadMediaOwnership) {
          await restoreCommittedPromotion(message)
        } else {
          await retireUnownedPromotion(message)
        }
        if (
          promotionGeneration !== atmoShaperPromotionGenerationRef.current
          || !isGlobalTransactionCurrent()
        ) return toAtmoShaperPromotionResult("superseded")
        return toAtmoShaperPromotionResult("commit", message)
      } finally {
        if (atmoShaperPromotionRef.current === promotionTransaction) {
          atmoShaperPromotionRef.current = null
        }
      }
    })()
    atmoShaperPromotionPromiseRef.current = promotionPromise
    let promotionResult: AtmoShaperPromotionResult
    try {
      promotionResult = await promotionPromise
    } finally {
      if (atmoShaperPromotionPromiseRef.current === promotionPromise) {
        atmoShaperPromotionPromiseRef.current = null
      }
    }

    if (carrierStartPromise) {
      void carrierStartPromise
        .catch(() => ({ available: false }))
        .then(({ available }) => settleMediaIntegrationAvailability({
          available,
          continueSession: false,
          origin: "in-app",
          requestId,
          sessionGeneration,
        }))
    }
    return promotionResult
  }, [
    cancelStoppedPlayerRetirement,
    commitPlaybackLifecycle,
    disposeAtmoShaperRuntime,
    mediaIntegrationAvailable,
    publishAtmoShaperRuntimeSnapshot,
    publishMediaSession,
    settleMediaIntegrationAvailability,
  ])

  /** Updates the retained recipe and only reconciles adapters for the active mix owner. */
  const updateAtmoShaper = useCallback(async (recipe: AtmoShaperRecipe) => {
    atmoShaperRecipeRef.current = recipe
    atmoShaperDesiredRecipeRef.current = recipe
    atmoShaperRecipeRevisionRef.current += 1
    const recipeRevision = atmoShaperRecipeRevisionRef.current
    if (activePlaybackKindRef.current !== "atmoshaper") return

    const title = resolveAtmospherePublicTitle(recipe.name)
    const artwork: AtmosphereStationArtworkInput = {
      stationId: `atmoshaper:${recipe.artworkSeed}`,
      title,
      description: `A custom ${ATMOSPHERE_PUBLIC_LABELS.name} mix.`,
      groupId: "atmoshaper",
    }
    const metadata = { id: artwork.stationId, title, artist: PUBLIC_PRODUCT_IDENTITY.name }
    activeStationMetadataRef.current = metadata
    activeStationArtworkRef.current = artwork
    setActiveStationTitle(title)
    setActiveStationArtwork(artwork)

    const runtime = atmoShaperRuntimeRef.current
    const commandGate = atmoShaperCommandGateRef.current
    if (!runtime || !commandGate || atmoShaperStartupPromiseRef.current) {
      const currentSnapshot = runtime?.getSnapshot()
      const pendingStatus = playbackLifecycleRef.current.status === "stopped"
        ? "stopped"
        : atmoShaperDesiredTransportRef.current === "paused" ? "paused" : "loading"
      setAtmoShaperSnapshot({
        status: pendingStatus,
        recipe,
        layers: currentSnapshot?.layers ?? {},
        activeLayers: currentSnapshot?.activeLayers ?? {},
        preview: currentSnapshot?.preview ?? atmoShaperPreviewRef.current,
      })
      return
    }
    const runtimeLease = atmoShaperRuntimeLeaseRef.current
    try {
      const reconciliation = await commandGate.run({
        isCurrent: () => (
          runtimeLease === atmoShaperRuntimeLeaseRef.current
          && atmoShaperRuntimeRef.current === runtime
          && activePlaybackKindRef.current === "atmoshaper"
          && recipeRevision === atmoShaperRecipeRevisionRef.current
          && areAtmoShaperRecipesEqual(atmoShaperDesiredRecipeRef.current, recipe)
        ),
        execute: () => executeAtmoShaperRecipeReconciliation({
          runtime,
          desiredRecipe: recipe,
        }),
      })
      if (
        reconciliation.status === "superseded"
        || recipeRevision !== atmoShaperRecipeRevisionRef.current
        || runtimeLease !== atmoShaperRuntimeLeaseRef.current
        || activePlaybackKindRef.current !== "atmoshaper"
      ) return
      if (reconciliation.value.snapshot.status !== "stopped") {
        publishMediaSession(metadata, playbackLifecycleRef.current.status as PlaybackState)
      }
    } catch (caughtError) {
      if (runtimeLease !== atmoShaperRuntimeLeaseRef.current) return
      setError(
        caughtError instanceof Error
          ? caughtError.message
          : `${ATMOSPHERE_PUBLIC_LABELS.name} could not update.`,
      )
    }
  }, [publishMediaSession])

  /** Reconciles the current recipe when its requested failed layer is still visible. */
  const retryAtmoShaperLayer = useCallback(async (layerId: string) => {
    const runtime = atmoShaperRuntimeRef.current
    const recipe = atmoShaperRecipeRef.current
    const snapshot = runtime?.getSnapshot()
    if (
      activePlaybackKindRef.current !== "atmoshaper"
      || !runtime
      || !recipe
      || snapshot?.layers[layerId]?.status !== "failed"
    ) return
    if (snapshot.status === "failed") {
      // With no surviving layer there is no active media owner to resume.
      // Re-enter the full start path so carrier, lifecycle, and metadata agree.
      await playAtmoShaper(recipe)
    } else {
      const commandGate = atmoShaperCommandGateRef.current
      const runtimeLease = atmoShaperRuntimeLeaseRef.current
      const recipeRevision = atmoShaperRecipeRevisionRef.current
      if (!commandGate) return
      await commandGate.run({
        isCurrent: () => (
          runtimeLease === atmoShaperRuntimeLeaseRef.current
          && atmoShaperRuntimeRef.current === runtime
          && activePlaybackKindRef.current === "atmoshaper"
          && recipeRevision === atmoShaperRecipeRevisionRef.current
        ),
        execute: () => executeAtmoShaperRecipeReconciliation({
          runtime,
          desiredRecipe: recipe,
          force: true,
        }),
      })
    }
  }, [playAtmoShaper])

  const playAdjacentStation = useCallback(async (direction: 1 | -1) => {
    cancelStoppedPlayerRetirement()
    if (activePlaybackKindRef.current !== "station") return
    const navigationRequestId = playbackRequestIdRef.current
    const navigationSessionGeneration = playbackSessionGenerationRef.current
    const runtime = await getRuntime()
    if (
      navigationRequestId !== playbackRequestIdRef.current
      || navigationSessionGeneration !== playbackSessionGenerationRef.current
    ) {
      return
    }
    const playableStationIds = runtime.playableStationIds
    if (playableStationIds.length === 0) {
      return
    }

    const currentStationId = pendingStationRef.current?.status === "loading" ? pendingStationRef.current.id : activeStationIdRef.current
    const currentIndex = currentStationId ? playableStationIds.indexOf(currentStationId) : -1
    const fallbackIndex = direction === 1 ? -1 : 0
    const nextIndex = (currentIndex >= 0 ? currentIndex : fallbackIndex) + direction
    const normalizedIndex = (nextIndex + playableStationIds.length) % playableStationIds.length
    const nextStation = runtime.getAtmosphereStationById(playableStationIds[normalizedIndex])
    const artworkInput = resolveAtmosphereStationArtworkInput(nextStation)
    await playStation(nextStation.id, {
      artworkInput: artworkInput ?? undefined,
      continueSession: true,
    })
  }, [cancelStoppedPlayerRetirement, getRuntime, playStation])

  const playNextStation = useCallback(async () => {
    await playAdjacentStation(1)
  }, [playAdjacentStation])

  const playPreviousStation = useCallback(async () => {
    await playAdjacentStation(-1)
  }, [playAdjacentStation])

  /** Reloads the pre-play route after a failed dynamic import clears only with a fresh module graph. */
  const retryRuntimeReadiness = useCallback(() => {
    window.location.reload()
  }, [])

  const prewarmStation = useCallback(async (
    stationId: string,
    options: { includeSamplePayloads?: boolean, signal?: AbortSignal, idle?: boolean } = {},
  ) => {
    const opportunity = currentGenerativeFmPrewarmSignal()
    const isPlaying = () => playbackLifecycleRef.current.status === "playing"
      || atmoShaperPreviewRef.current?.status === "playing"
    const canPrepare = () => !opportunity.aborted
      && pendingStationRef.current?.status !== "loading"
      && playbackLifecycleRef.current.status !== "loading"
      && atmoShaperPreviewRef.current?.status !== "loading"
      && !(options.idle && isPlaying())
    if (!canPrepare()) return
    try {
      const runtime = await startAbortableGenerativeFmPrewarm(getRuntime, options.signal)
      options.signal?.throwIfAborted()
      if (!canPrepare()) return
      const station = runtime.getAtmosphereStationById(stationId)
      if (!station.enabled || station.runtime?.adapterId !== "generative-fm-piece") {
        return
      }

      await runtime.prewarmGenerativeFmPiece({
        station,
        includeSamplePayloads: options.includeSamplePayloads === true && !isPlaying(),
        signal: options.signal,
      })
    } catch {
      // Prewarm is opportunistic; playback should surface any real runtime error.
    }
  }, [getRuntime])

  const pauseCurrent = useCallback(async () => {
    discardPendingStation()
    const requestId = playbackRequestIdRef.current + 1
    playbackRequestIdRef.current = requestId
    commitPlaybackLifecycle({ type: "EXPLICIT_PAUSE" })
    setLoadingProgress(null)
    setLoadingStartedAt(null)
    loadingStationIdRef.current = null
    setError(null)
    mediaCarrierRef.current?.pauseRetained()
    const metadata = activeStationMetadataRef.current
    if (metadata) publishMediaSession(metadata, "paused")

    try {
      if (activePlaybackKindRef.current === "atmoshaper") {
        atmoShaperDesiredTransportRef.current = "paused"
        const runtime = atmoShaperRuntimeRef.current
        await runtime?.pause()
        const recipe = atmoShaperRecipeRef.current
        const snapshot = runtime?.getSnapshot()
        setAtmoShaperSnapshot(recipe
          ? {
              status: "paused",
              recipe,
              layers: snapshot?.layers ?? {},
              activeLayers: snapshot?.activeLayers ?? {},
              preview: snapshot?.preview ?? atmoShaperPreviewRef.current,
            }
          : null)
      } else if (activePlaybackKindRef.current === "station") {
        // Ordinary station pause intentionally retains its established
        // dispose-and-restart semantics; only AtmoShaper keeps live handles.
        runtimeRef.current?.controller.stop()
      }
    } catch (caughtError) {
      if (requestId !== playbackRequestIdRef.current) {
        return
      }

      setError(caughtError instanceof Error ? caughtError.message : "Audio could not pause.")
    }
  }, [discardPendingStation, commitPlaybackLifecycle, publishMediaSession])

  /** Resumes AtmoShaper handles in place, while ordinary stations restart as before. */
  const restartCurrent = useCallback(async (
    origin: PlaybackStartOptions["origin"] = "in-app",
  ) => {
    const kind = activePlaybackKindRef.current
    if (kind === "station") {
      const stationId = activeStationIdRef.current
      if (stationId) await playStation(stationId, { origin })
      return
    }
    if (kind !== "atmoshaper") return

    const recipe = atmoShaperRecipeRef.current
    const runtime = atmoShaperRuntimeRef.current
    if (!recipe) return
    atmoShaperDesiredTransportRef.current = "playing"
    const startupPromise = atmoShaperStartupPromiseRef.current
    const runtimeStatus = runtime?.getSnapshot().status
    if (!runtime || (!startupPromise && runtimeStatus !== "paused" && runtimeStatus !== "loading")) {
      await playAtmoShaper(recipe, { origin })
      return
    }

    cancelStoppedPlayerRetirement()
    const requestId = playbackRequestIdRef.current + 1
    playbackRequestIdRef.current = requestId
    const sessionId = playbackLifecycleRef.current.sessionId
    playbackLifecycleRef.current = {
      ...playbackLifecycleRef.current,
      status: "loading",
      explicitIntent: "play",
      interruptionObserved: false,
    }
    setPlaybackState("loading")
    setError(null)
    const metadata = activeStationMetadataRef.current
    if (metadata) publishMediaSession(metadata, "loading")
    const carrierStartPromise = mediaCarrierRef.current?.start()
      ?? Promise.resolve({ available: false })

    try {
      await runtime.resume()
      await startupPromise
      await carrierStartPromise.catch(() => ({ available: false }))
      if (
        requestId !== playbackRequestIdRef.current
        || activePlaybackKindRef.current !== "atmoshaper"
      ) return
      const snapshot = runtime.getSnapshot()
      if (snapshot.status === "playing") {
        commitPlaybackLifecycle({ type: "START_SUCCEEDED", sessionId })
        if (metadata) publishMediaSession(metadata, "playing")
      } else {
        commitPlaybackLifecycle({ type: "START_FAILED", sessionId })
        mediaCarrierRef.current?.stopAndDismiss()
        if (metadata) publishMediaSession(metadata, "failed")
        setError(
          firstAtmoShaperError(snapshot)
            ?? `${ATMOSPHERE_PUBLIC_LABELS.name} could not resume.`,
        )
      }
    } catch (caughtError) {
      if (requestId !== playbackRequestIdRef.current) return
      commitPlaybackLifecycle({ type: "START_FAILED", sessionId })
      mediaCarrierRef.current?.stopAndDismiss()
      if (metadata) publishMediaSession(metadata, "failed")
      setError(caughtError instanceof Error ? caughtError.message : "Audio could not resume.")
    }
  }, [
    cancelStoppedPlayerRetirement,
    commitPlaybackLifecycle,
    playAtmoShaper,
    playStation,
    publishMediaSession,
  ])

  const stopCurrent = useCallback(async () => {
    if (
      activePlaybackKindRef.current === null
      && atmoShaperRuntimeOwnerRef.current === "preview"
    ) {
      await stopAtmoShaperPreview()
      return
    }
    discardPendingStation()
    cancelStoppedPlayerRetirement()
    const requestId = playbackRequestIdRef.current + 1
    playbackRequestIdRef.current = requestId
    playbackSessionGenerationRef.current += 1
    const sessionGeneration = playbackSessionGenerationRef.current
    const stoppedPlaybackKind = activePlaybackKindRef.current
    const stoppedStationId = activeStationIdRef.current
    commitPlaybackLifecycle({ type: "EXPLICIT_STOP" })
    scheduleStoppedPlayerRetirement(sessionGeneration, stoppedStationId, stoppedPlaybackKind)
    const atmoShaperPreviewStop = stopAtmoShaperPreview()
    setLoadingProgress(null)
    setLoadingStartedAt(null)
    loadingStationIdRef.current = null
    setError(null)
    mediaCarrierRef.current?.stopAndDismiss()
    mediaSessionControllerRef.current?.clear()

    try {
      if (stoppedPlaybackKind === "atmoshaper") {
        atmoShaperDesiredTransportRef.current = "paused"
        let stopCleanupOwned = false
        const committed = await commitOwnedPlaybackEffect({
          effect: async () => {
            await atmoShaperPreviewStop
            if (
              requestId !== playbackRequestIdRef.current
              || sessionGeneration !== playbackSessionGenerationRef.current
              || activePlaybackKindRef.current !== stoppedPlaybackKind
              || atmoShaperRuntimeOwnerRef.current !== "committed"
            ) return
            stopCleanupOwned = true
            // disposeAtmoShaperRuntime invalidates the runtime lease
            // synchronously; invoke it without yielding after the owner check.
            const runtimeDisposal = disposeAtmoShaperRuntime()
            await runtimeDisposal
          },
          isCurrent: () => (
            stopCleanupOwned
            && requestId === playbackRequestIdRef.current
            && sessionGeneration === playbackSessionGenerationRef.current
            && activePlaybackKindRef.current === stoppedPlaybackKind
          ),
          commit: () => {
            setAtmoShaperSnapshot(atmoShaperRecipeRef.current
              ? {
                  status: "stopped",
                  recipe: atmoShaperRecipeRef.current,
                  layers: {},
                  activeLayers: {},
                  preview: null,
                }
              : null)
          },
        })
        if (!committed) return
      } else if (stoppedPlaybackKind === "station") {
        runtimeRef.current?.controller.stop()
        await atmoShaperPreviewStop
      } else {
        await atmoShaperPreviewStop
      }
    } catch (caughtError) {
      if (requestId !== playbackRequestIdRef.current) return
      setError(caughtError instanceof Error ? caughtError.message : "Audio could not stop.")
    }
  }, [
    discardPendingStation,
    cancelStoppedPlayerRetirement,
    commitPlaybackLifecycle,
    disposeAtmoShaperRuntime,
    scheduleStoppedPlayerRetirement,
    stopAtmoShaperPreview,
  ])

  const handleInterruptionStarted = useCallback(() => {
    const preview = atmoShaperPreviewRef.current
    if (
      isAtmoShaperPreviewOnlyPlayback(
        atmoShaperRuntimeOwnerRef.current,
        activePlaybackKindRef.current,
        playbackLifecycleRef.current.status as PlaybackState,
      )
      && (preview?.status === "playing" || preview?.status === "loading")
    ) {
      const previewLease = atmoShaperPreviewLeaseRef.current
      const runtimeLease = atmoShaperRuntimeLeaseRef.current
      const runtime = atmoShaperRuntimeRef.current
      if (!runtime) return
      atmoShaperPreviewInterruptedRef.current = true
      void runtime.pause().then(() => {
        if (
          previewLease !== atmoShaperPreviewLeaseRef.current
          || runtimeLease !== atmoShaperRuntimeLeaseRef.current
          || atmoShaperRuntimeRef.current !== runtime
          || !isAtmoShaperPreviewOnlyPlayback(
            atmoShaperRuntimeOwnerRef.current,
            activePlaybackKindRef.current,
            playbackLifecycleRef.current.status as PlaybackState,
          )
        ) return
        const nextPreview = runtime.getSnapshot().preview
        atmoShaperPreviewRef.current = nextPreview
        setAtmoShaperPreview(nextPreview)
      }).catch(() => undefined)
      return
    }

    const current = playbackLifecycleRef.current
    if (current.status !== "playing" && current.status !== "loading") return
    discardPendingStation()
    playbackRequestIdRef.current += 1
    const transition = commitPlaybackLifecycle({ type: "INTERRUPTION_STARTED" })
    if (activePlaybackKindRef.current === "atmoshaper") {
      atmoShaperDesiredTransportRef.current = "paused"
      void atmoShaperRuntimeRef.current?.pause().catch((caughtError: unknown) => {
        setError(caughtError instanceof Error ? caughtError.message : "Audio could not pause.")
      })
    } else try {
      runtimeRef.current?.controller.stop()
    } catch (caughtError) {
      setError(caughtError instanceof Error ? caughtError.message : "Audio could not pause.")
    }
    mediaCarrierRef.current?.pauseRetained()
    const metadata = activeStationMetadataRef.current
    if (metadata) publishMediaSession(metadata, "paused")
    if (transition.state.status === "paused") {
      setError(null)
    }
  }, [discardPendingStation, commitPlaybackLifecycle, publishMediaSession])

  const handleInterruptionRecovered = useCallback(() => {
    if (
      atmoShaperPreviewInterruptedRef.current
      && isAtmoShaperPreviewOnlyPlayback(
        atmoShaperRuntimeOwnerRef.current,
        activePlaybackKindRef.current,
        playbackLifecycleRef.current.status as PlaybackState,
      )
    ) {
      atmoShaperPreviewInterruptedRef.current = false
      if (!resumeAfterInterruptionDefaultRef.current) return
      const previewLease = atmoShaperPreviewLeaseRef.current
      const runtimeLease = atmoShaperRuntimeLeaseRef.current
      const runtime = atmoShaperRuntimeRef.current
      if (!runtime) return
      void runtime.resume().then(() => {
        if (
          previewLease !== atmoShaperPreviewLeaseRef.current
          || runtimeLease !== atmoShaperRuntimeLeaseRef.current
          || atmoShaperRuntimeRef.current !== runtime
          || !isAtmoShaperPreviewOnlyPlayback(
            atmoShaperRuntimeOwnerRef.current,
            activePlaybackKindRef.current,
            playbackLifecycleRef.current.status as PlaybackState,
          )
        ) return
        const nextPreview = runtime.getSnapshot().preview
        atmoShaperPreviewRef.current = nextPreview
        setAtmoShaperPreview(nextPreview)
      }).catch(() => undefined)
      return
    }

    const sessionGeneration = playbackSessionGenerationRef.current
    const transition = commitPlaybackLifecycle({ type: "INTERRUPTION_ENDED" })
    const playbackKind = activePlaybackKindRef.current
    const stationId = activeStationIdRef.current
    if (
      transition.effects.includes("RESUME_GENERATOR")
      && sessionGeneration === playbackSessionGenerationRef.current
    ) {
      if (playbackKind === "station" && stationId) {
        void playStationRef.current(stationId, {
          origin: "media-session",
          continueSession: true,
        })
      } else if (playbackKind === "atmoshaper") {
        atmoShaperDesiredTransportRef.current = "playing"
        const runtime = atmoShaperRuntimeRef.current
        const recipe = atmoShaperRecipeRef.current
        if (runtime && recipe) {
          const carrierStartPromise = mediaCarrierRef.current?.start()
            ?? Promise.resolve({ available: false })
          const startupPromise = atmoShaperStartupPromiseRef.current
          const resume = startupPromise || runtime.getSnapshot().status === "paused"
            ? runtime.resume()
            : runtime.start(recipe)
          void Promise.all([
            resume,
            startupPromise,
            carrierStartPromise.catch(() => ({ available: false })),
          ]).then(() => {
            if (
              playbackSessionGenerationRef.current !== sessionGeneration
              || activePlaybackKindRef.current !== "atmoshaper"
            ) return
            if (runtime.getSnapshot().status !== "playing") return
            const metadata = activeStationMetadataRef.current
            if (metadata) publishMediaSession(metadata, "playing")
          }).catch((caughtError: unknown) => {
            setError(caughtError instanceof Error ? caughtError.message : "Audio could not resume.")
          })
        }
      }
    }
  }, [commitPlaybackLifecycle, publishMediaSession])

  useEffect(() => {
    playStationRef.current = playStation
    playNextStationRef.current = playNextStation
    playPreviousStationRef.current = playPreviousStation
    pauseCurrentRef.current = pauseCurrent
    restartCurrentRef.current = restartCurrent
    stopCurrentRef.current = stopCurrent
    interruptionStartedRef.current = handleInterruptionStarted
    interruptionRecoveredRef.current = handleInterruptionRecovered
    ambiguousPauseRef.current = () => void pauseCurrentRef.current()
  }, [
    handleInterruptionRecovered,
    handleInterruptionStarted,
    pauseCurrent,
    playNextStation,
    playPreviousStation,
    playStation,
    restartCurrent,
    stopCurrent,
  ])

  const setSessionResumeAfterInterruption = useCallback((value: boolean) => {
    commitPlaybackLifecycle({ type: "SET_SESSION_RESUME", value })
  }, [commitPlaybackLifecycle])

  const setResumeAfterInterruptionDefault = useCallback((value: boolean) => {
    const result = writeAtmosphereInterruptionPreference(() => window.localStorage, value)
    resumeAfterInterruptionDefaultRef.current = result.value
    setResumeAfterInterruptionDefaultState(result.value)
    commitPlaybackLifecycle({ type: "SET_SESSION_RESUME", value: result.value })
  }, [commitPlaybackLifecycle])

  const dismissInterruptionNotice = useCallback((sessionId: number) => {
    commitPlaybackLifecycle({ type: "DISMISS_NOTICE", sessionId })
  }, [commitPlaybackLifecycle])

  const setVolume = useCallback((nextVolume: number) => {
    const clampedVolume = Math.min(1, Math.max(0, nextVolume))
    volumeRef.current = clampedVolume
    if (activePlaybackKindRef.current === "atmoshaper") {
      atmoShaperRuntimeRef.current?.setMasterVolume(clampedVolume)
    } else if (activePlaybackKindRef.current === "station") {
      runtimeRef.current?.setToneProofDroneVolume(clampedVolume)
      runtimeRef.current?.setGenerativeFmPieceVolume(clampedVolume)
    }
    setStorageState((current) => ({
      ...current,
      volume: clampedVolume,
    }))
  }, [])

  const toggleFavorite = useCallback((stationId: string) => {
    setStorageState((current) => {
      const isFavorite = current.favorites.includes(stationId)
      return {
        ...current,
        favorites: isFavorite
          ? current.favorites.filter((id) => id !== stationId)
          : [stationId, ...current.favorites],
      }
    })
  }, [])

  const setMiniPlayerCollapsed = useCallback((collapsed: boolean) => {
    setStorageState((current) => ({ ...current, miniPlayerCollapsed: collapsed }))
  }, [])

  const selectVisualizerBackground = useCallback((backgroundId: string) => {
    setStorageState((current) => {
      const visualizer = normalizeMusicVisualizerDevicePreferences({
        ...current.visualizer,
        backgroundId,
      })
      return { ...current, visualizer }
    })
  }, [])

  const setVisualizerShowClock = useCallback((showClock: boolean) => {
    const normalizedShowClock = showClock === true
    setStorageState((current) => {
      return {
        ...current,
        visualizer: {
          ...current.visualizer,
          showClock: normalizedShowClock,
        },
      }
    })

    const accountIntent = ownerKey && syncEnabled
      ? accountIntentTracker.record({
        ownerKey,
        changes: { showClock: normalizedShowClock },
        basePreferences: accountPreferencesHydratedRef.current
          ? {
            defaultBackgroundId:
              pendingAccountDefaultBackgroundIdRef.current
              ?? accountDefaultBackgroundIdRef.current,
            showClock: normalizedShowClock,
          }
          : undefined,
      })
      : null
    if (
      accountSyncVerifiedRef.current
      && accountPreferencesHydratedRef.current
      && accountIntent?.preferences
    ) {
      void persistVisualizerAccountPreferences(accountIntent.preferences)
    }
  }, [accountIntentTracker, ownerKey, persistVisualizerAccountPreferences, syncEnabled])

  const setCurrentVisualizerBackgroundAsDefault = useCallback(async () => {
    if (!accountSyncVerifiedRef.current) {
      setAccountStatus("anonymous")
      setAccountError("Sign in to save a Music visualizer default.")
      return
    }

    const backgroundId = storageStateRef.current.visualizer.backgroundId
      ?? accountDefaultBackgroundIdRef.current
    if (!backgroundId) {
      setAccountStatus("error")
      setAccountError("Choose an available Music background before saving a default.")
      return
    }

    pendingAccountDefaultBackgroundIdRef.current = backgroundId
    const accountIntent = ownerKey && syncEnabled
      ? accountIntentTracker.record({
        ownerKey,
        changes: {
          defaultBackgroundId: backgroundId,
          showClock: storageStateRef.current.visualizer.showClock,
        },
        basePreferences: accountPreferencesHydratedRef.current
          ? {
            defaultBackgroundId: accountDefaultBackgroundIdRef.current,
            showClock: storageStateRef.current.visualizer.showClock,
          }
          : undefined,
      })
      : null
    if (!accountPreferencesHydratedRef.current || !accountIntent?.preferences) {
      return
    }
    await persistVisualizerAccountPreferences(accountIntent.preferences)
  }, [accountIntentTracker, ownerKey, persistVisualizerAccountPreferences, syncEnabled])

  const restoreVisualizerAccountDefault = useCallback(() => {
    setStorageState((current) => {
      return {
        ...current,
        visualizer: {
          ...current.visualizer,
          backgroundId: null,
        },
      }
    })
  }, [])

  const retryVisualizerAccountSync = useCallback(async () => {
    const failedPayload = failedAccountPayloadRef.current
    if (failedPayload) {
      await persistVisualizerAccountPreferences(failedPayload)
      return
    }

    if (bootstrapStatus === "failed") {
      await retryFallback()
    }
  }, [bootstrapStatus, persistVisualizerAccountPreferences, retryFallback])

  const getPlaybackDiagnostics = useCallback(() => (
    runtimeRef.current?.getToneProofDroneDiagnostics() ?? null
  ), [])

  const value = useMemo<MusicContextType>(() => ({
    activePlaybackKind,
    activeStationId,
    activeStationTitle,
    activeStationArtwork,
    canNavigateStations: activePlaybackKind === "station" && activeStationId !== null,
    atmoShaperSnapshot,
    atmoShaperPreview,
    playbackState,
    loadingProgress,
    loadingStartedAt,
    pendingStation,
    cancelPendingStation,
    retryPendingStation,
    error,
    runtimeReadiness,
    favorites: storageState.favorites,
    recentStations: storageState.recentStations,
    volume: storageState.volume,
    miniPlayerCollapsed: storageState.miniPlayerCollapsed,
    visualizer: {
      backgroundId: storageState.visualizer.backgroundId,
      accountDefaultBackgroundId,
      showClock: storageState.visualizer.showClock,
      storageStatus,
      storageError,
      accountStatus,
      accountError,
      signedIn: accountSignedIn,
    },
    playStation,
    playAtmoShaper,
    updateAtmoShaper,
    retryAtmoShaperLayer,
    previewAtmoShaperLayer,
    prepareAtmoShaperAudio,
    setAtmoShaperPreviewVolume,
    stopAtmoShaperPreview,
    promoteAtmoShaperPreview,
    playNextStation,
    playPreviousStation,
    prewarmStation,
    retryRuntimeReadiness,
    pauseCurrent,
    restartCurrent,
    stopCurrent,
    mediaIntegrationAvailable,
    resumeAfterInterruptionDefault,
    resumeAfterInterruptionForSession,
    interruptionNoticeSessionId,
    setSessionResumeAfterInterruption,
    setResumeAfterInterruptionDefault,
    dismissInterruptionNotice,
    setVolume,
    toggleFavorite,
    setMiniPlayerCollapsed,
    selectVisualizerBackground,
    setVisualizerShowClock,
    setCurrentVisualizerBackgroundAsDefault,
    restoreVisualizerAccountDefault,
    retryVisualizerAccountSync,
    getPlaybackDiagnostics,
  }), [
    accountDefaultBackgroundId,
    accountError,
    accountSignedIn,
    accountStatus,
    activePlaybackKind,
    activeStationId,
    activeStationArtwork,
    activeStationTitle,
    atmoShaperPreview,
    atmoShaperSnapshot,
    dismissInterruptionNotice,
    error,
    interruptionNoticeSessionId,
    loadingProgress,
    loadingStartedAt,
    pendingStation,
    cancelPendingStation,
    retryPendingStation,
    pauseCurrent,
    playAtmoShaper,
    playNextStation,
    playPreviousStation,
    playStation,
    playbackState,
    prewarmStation,
    retryRuntimeReadiness,
    retryAtmoShaperLayer,
    previewAtmoShaperLayer,
    prepareAtmoShaperAudio,
    promoteAtmoShaperPreview,
    runtimeReadiness,
    mediaIntegrationAvailable,
    resumeAfterInterruptionDefault,
    resumeAfterInterruptionForSession,
    restoreVisualizerAccountDefault,
    restartCurrent,
    retryVisualizerAccountSync,
    getPlaybackDiagnostics,
    selectVisualizerBackground,
    setMiniPlayerCollapsed,
    setAtmoShaperPreviewVolume,
    setResumeAfterInterruptionDefault,
    setSessionResumeAfterInterruption,
    setCurrentVisualizerBackgroundAsDefault,
    setVisualizerShowClock,
    setVolume,
    stopCurrent,
    stopAtmoShaperPreview,
    storageState,
    storageError,
    storageStatus,
    toggleFavorite,
    updateAtmoShaper,
  ])

  return <MusicContext.Provider value={value}>{children}</MusicContext.Provider>
}

export function useMusic() {
  return useContext(MusicContext)
}

function readStoredAtmosphereState(): StoredAtmosphereHydration {
  try {
    const parsed = parseAtmosphereStorage(
      window.localStorage.getItem(ATMOSPHERE_STORAGE_KEY),
      {
        legacyRawValue: window.localStorage.getItem(LEGACY_ATMOSPHERE_STORAGE_KEY),
        legacyBackgroundId: window.localStorage.getItem(BACKGROUND_STORAGE_KEYS.music),
      },
    )

    if (parsed.status === "unsupported-version") {
      return {
        state: createDefaultAtmosphereStorage() as AtmosphereStorageState,
        storageStatus: "unsupported-version",
        storageError: `A newer version of ${ATMOSPHERE_PUBLIC_LABELS.name} preferences is stored on this device.`,
      }
    }

    return {
      state: parsed.state as AtmosphereStorageState,
      storageStatus: "available",
      storageError: null,
    }
  } catch {
    return {
      state: createDefaultAtmosphereStorage() as AtmosphereStorageState,
      storageStatus: "unavailable",
      storageError: `This browser blocked local ${ATMOSPHERE_PUBLIC_LABELS.name} preferences.`,
    }
  }
}

function persistStoredAtmosphereState(storageState: AtmosphereStorageState) {
  try {
    window.localStorage.setItem(ATMOSPHERE_STORAGE_KEY, serializeAtmosphereStorage(storageState))
    return null
  } catch {
    return `This browser blocked local ${ATMOSPHERE_PUBLIC_LABELS.name} preferences.`
  }
}

function clampLoadingProgress(progress: number) {
  return Math.min(1, Math.max(0, Number.isFinite(progress) ? progress : 0))
}

/** Returns one privacy-safe layer failure for the global player status. */
function firstAtmoShaperError(snapshot: AtmoShaperRuntimeSnapshot) {
  return Object.values(snapshot.layers).find(({ error }) => Boolean(error))?.error ?? null
}

/**
 * Loads the station catalog and browser audio runtimes only after playback or
 * prewarm needs them, keeping Tone and Generative.fm out of the global shell.
 */
async function loadAtmosphereRuntimeModules(): Promise<AtmosphereRuntimeModules> {
  const [
    stations,
    runtimeController,
    generativeRuntime,
    toneProofRuntime,
    toneGlobal,
  ] = await Promise.all([
    import("@/lib/atmosphere/stations"),
    import("@/lib/atmosphere/runtime-controller"),
    import("@/lib/atmosphere/generative-fm-platform"),
    import("@/lib/atmosphere/tone-proof-runtime"),
    import("tone/build/esm/core/Global"),
  ])

  return {
    supportsPreparedStationPlayback: generativeRuntime.supportsPreparedStationPlayback,
    createAtmosphereRuntimeController: runtimeController.createAtmosphereRuntimeController,
    getAtmosphereStationById: stations.getAtmosphereStationById as AtmosphereRuntimeModules["getAtmosphereStationById"],
    playableStationIds: stations.getPlayableAtmosphereStations().map((station: AtmosphereStation) => station.id),
    prewarmGenerativeFmPiece: generativeRuntime.prewarmGenerativeFmPiece,
    setGenerativeFmPieceVolume: generativeRuntime.setGenerativeFmPieceVolume,
    setToneProofDroneVolume: toneProofRuntime.setToneProofDroneVolume,
    getToneProofDroneDiagnostics: toneProofRuntime.getToneProofDroneDiagnostics,
    startAtmosphereAudioContext: toneGlobal.start,
    getAtmosphereAudioContext: () => toneGlobal.getContext().rawContext as EventTarget & {
      state: unknown
    },
    startGenerativeFmPiece: generativeRuntime.startGenerativeFmPiece,
    startToneProofDrone: toneProofRuntime.startToneProofDrone,
  }
}

function getStationArtist(station: AtmosphereStation) {
  return station.artist || station.attribution?.artist || PUBLIC_PRODUCT_IDENTITY.name
}
