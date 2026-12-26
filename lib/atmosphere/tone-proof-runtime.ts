// Tone 14's top-level browser field resolves to a non-static bundle under
// Next/Turbopack, so the spike uses Tone's ESM files until package resolution
// can be revisited without breaking production builds.
import { createStationOutput, waitForStationFade } from "./station-output"
import { Filter } from "tone/build/esm/component/filter/Filter"
import { start } from "tone/build/esm/core/Global"
import type { InputNode } from "tone/build/esm/core/context/ToneAudioNode"
import { Oscillator } from "tone/build/esm/source/oscillator/Oscillator"

type ToneProofDroneOptions = {
  baseFrequency?: number
  deferActivation?: boolean
  destination?: InputNode
  detuneCents?: number
  fadeSeconds?: number
  /** False once a newer request owns shared audio; stale starts must stay inert. */
  isCurrent?: () => boolean
  volume?: number
  /** Current top-level station volume after asynchronous preparation. */
  readVolume?: () => number
}

type ToneProofDronePlaybackHandle = (() => void) & {
  dispose(seconds?: number): Promise<void>
  activate?(): void
  fadeIn?(): void
  waitForSignal?(signal: AbortSignal): Promise<void>
  setVolume(nextVolume: number, seconds?: number): void
}

type StationOutput = ReturnType<typeof createStationOutput>
const volumeNodes = new Set<StationOutput>()
let activeProofSession: {
  id: number
  startedAt: number
  output: StationOutput["output"]
} | null = null
let nextProofSessionId = 1

export interface ToneProofDroneDiagnostics {
  sessionId: number
  audioContextState: string
  startedAt: number
  currentTime: number
  elapsed: number
}

/**
 * Reads the active production Tone graph without creating or advancing it.
 * Guarded QA surfaces use this to prove playback identity and audio-context
 * time survive unrelated React draft updates.
 */
export function getToneProofDroneDiagnostics(): ToneProofDroneDiagnostics | null {
  if (!activeProofSession) {
    return null
  }
  const rawContext = activeProofSession.output.context.rawContext
  const currentTime = rawContext.currentTime
  return {
    sessionId: activeProofSession.id,
    audioContextState: rawContext.state,
    startedAt: activeProofSession.startedAt,
    currentTime,
    elapsed: currentTime - activeProofSession.startedAt,
  }
}

/**
 * Starts the first MassageLab-owned browser generator used to prove the global
 * Atmosphere lifecycle. The station intentionally avoids imported samples so
 * routing, autoplay, and cleanup can be validated before sample-heavy pieces.
 */
export async function startToneProofDrone({
  baseFrequency = 110,
  deferActivation = false,
  destination,
  detuneCents = 7,
  fadeSeconds = 1.2,
  isCurrent = () => true,
  volume = 0.75,
  readVolume,
}: ToneProofDroneOptions = {}): Promise<ToneProofDronePlaybackHandle> {
  if (typeof window === "undefined") {
    throw new Error("Tone proof stations can only start in the browser.")
  }

  await start()

  // Activation is asynchronous, so confirm ownership before allocating nodes.
  if (!isCurrent()) {
    return createSilentToneProofHandle()
  }

  const safeBaseFrequency = toFinitePositive(baseFrequency, 110)
  const detuneRatio = Math.pow(2, toFiniteNumber(detuneCents, 7) / 1200)
  const safeFadeSeconds = toFiniteNonNegative(fadeSeconds, 1.2)
  const output = createStationOutput("mlab-proof-drone", readVolume?.() ?? volume, destination)
  const filter = new Filter(620, "lowpass", -12).connect(output.source)
  const baseOscillator = new Oscillator(safeBaseFrequency, "sine").connect(filter)
  const detunedOscillator = new Oscillator(safeBaseFrequency * detuneRatio, "sine").connect(filter)
  const lowOscillator = new Oscillator(safeBaseFrequency / 2, "triangle").connect(filter)
  let disposed = false
  let scheduled = false
  let cleanupPromise: Promise<void> | null = null
  let retirementSeconds = Infinity
  let fadeWait: ReturnType<typeof waitForStationFade> | null = null
  if (!destination) volumeNodes.add(output)

  function activate() {
    if (disposed || scheduled) return
    baseOscillator.start()
    detunedOscillator.start("+0.03")
    lowOscillator.start("+0.08")
    scheduled = true
    output.report("scheduled")
  }
  function unschedule() {
    if (!scheduled) return
    scheduled = false
    baseOscillator.stop()
    detunedOscillator.stop()
    lowOscillator.stop()
    output.report("unscheduled")
  }
  function fadeIn() {
    if (disposed) return
    if (readVolume) output.setVolume(readVolume(), 0)
    activeProofSession = {
      id: nextProofSessionId++,
      startedAt: output.output.context.rawContext.currentTime,
      output: output.output,
    }
    output.fadeTo(1, safeFadeSeconds)
  }

  const beginCleanup = (seconds = safeFadeSeconds) => {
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
    if (activeProofSession?.output === output.output) activeProofSession = null
    output.fadeTo(0, seconds)
    cleanupPromise = (async () => {
      if (seconds > 0 && scheduled) {
        fadeWait = waitForStationFade(seconds)
        await fadeWait.promise
      }
      unschedule()
      disposeToneNode(baseOscillator)
      disposeToneNode(detunedOscillator)
      disposeToneNode(lowOscillator)
      disposeToneNode(filter)
      volumeNodes.delete(output)
      output.dispose()
    })()
    return cleanupPromise
  }
  const stopPlayback = (() => { void beginCleanup() }) as ToneProofDronePlaybackHandle
  stopPlayback.setVolume = (nextVolume, seconds = 0.08) => { if (!disposed) output.setVolume(nextVolume, seconds) }
  stopPlayback.dispose = beginCleanup
  stopPlayback.activate = activate
  stopPlayback.fadeIn = fadeIn
  stopPlayback.waitForSignal = output.waitForSignal
  if (!deferActivation) {
    try {
      activate()
      fadeIn()
    } catch (error) {
      await beginCleanup(0)
      throw error
    }
  }
  return stopPlayback
}

export function setToneProofDroneVolume(volume: number) {
  for (const node of volumeNodes) node.setVolume(volume)
}

/** Preserves callable cleanup compatibility for starts invalidated before graph allocation. */
function createSilentToneProofHandle(): ToneProofDronePlaybackHandle {
  const stopPlayback = (() => undefined) as ToneProofDronePlaybackHandle
  stopPlayback.setVolume = () => undefined
  stopPlayback.dispose = async () => undefined
  return stopPlayback
}

function toFinitePositive(value: number, fallback: number) {
  return Number.isFinite(value) && value > 0 ? value : fallback
}

function toFiniteNumber(value: number, fallback: number) {
  return Number.isFinite(value) ? value : fallback
}

function toFiniteNonNegative(value: number, fallback: number) {
  return Number.isFinite(value) && value >= 0 ? value : fallback
}

function disposeToneNode(node: { stop?: () => unknown; dispose: () => unknown }) {
  try {
    node.stop?.()
  } catch {
    // Terminal cleanup continues through the rest of the private graph.
  }
  try {
    node.dispose()
  } catch {
    // Terminal cleanup has no live recovery path for an individual node.
  }
}
