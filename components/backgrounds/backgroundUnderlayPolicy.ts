/**
 * These renderers paint their own patterned field. Their registry fallback is
 * useful through lazy import and renderer initialization, but duplicates the
 * active renderer after that renderer has completed its first frame.
 */
export const PATTERNED_ACTIVE_RENDERER_IDS: ReadonlySet<string> = new Set([
  "massage-lab-ripple-grid",
  "massage-lab-dot-field",
  "massage-lab-dot-grid",
  "massage-lab-shape-grid",
])

/** First-frame signals available to Clock trials. The additional renderers
 * keep their normal underlay, including after the trial receives its signal. */
export const CLOCK_TRIAL_RENDERER_READY_IDS: ReadonlySet<string> = new Set([
  ...PATTERNED_ACTIVE_RENDERER_IDS,
  "massage-lab-3d-globe",
  "massage-lab-dotted-glow",
  "massage-lab-hole",
  "massage-lab-light-speed",
  "massage-lab-electric-mist",
  "massage-lab-astral-flow",
  "massage-lab-deep-space-nebula",
  "massage-lab-grid-bloom",
  "massage-lab-chrome-flow",
  "massage-lab-ferrofluid",
  "massage-lab-dark-veil",
  "massage-lab-silk",
  "massage-lab-side-rays",
  "massage-lab-light-rays",
  "massage-lab-evil-eye",
  "massage-lab-line-waves",
  "massage-lab-plasma",
  "massage-lab-plasma-wave",
  "massage-lab-synthesis",
  "massage-lab-threads",
  "massage-lab-iridescence",
  "massage-lab-lightfall",
  "massage-lab-prism",
  "massage-lab-light-pillar",
  "massage-lab-floating-lines",
  "massage-lab-pixel-blast",
  "massage-lab-color-bends",
  "massage-lab-radar",
  "massage-lab-soft-aurora",
  "massage-lab-novatrix",
  "massage-lab-grid-distortion",
  "massage-lab-liquid-chrome",
  "massage-lab-balatro",
  "massage-lab-orb",
  "massage-lab-waves",
  "massage-lab-letter-glitch",
  "massage-lab-matrix-rain",
  "massage-lab-photon-beam",
  "massage-lab-reveal-dots",
  "massage-lab-wavy-background",
  "massage-lab-vortex",
  "massage-lab-pixel-liquid",
  "massage-lab-tile-grid",
  "massage-lab-hex-grid",
  "massage-lab-retro-grid",
  "massage-lab-wave-current",
  "massage-lab-beams",
  "massage-lab-particles",
  "massage-lab-gradient-blinds",
  "massage-lab-grainient",
  "massage-lab-grid-scan",
  "massage-lab-pixel-snow",
  "massage-lab-prismatic-burst",
  "massage-lab-galaxy",
  "massage-lab-dither",
  "massage-lab-sparkles",
  "massage-lab-liquid-ether",
  "massage-lab-lightning",
  "massage-lab-faulty-terminal",
])

export interface BackgroundRendererAttempt {
  backgroundId: string
  loadGeneration: number
}

export type BackgroundRendererReadinessAction = {
  attempt: BackgroundRendererAttempt
  ready: boolean
}

function isSameRendererAttempt(
  left: BackgroundRendererAttempt | null,
  right: BackgroundRendererAttempt,
): boolean {
  return left?.backgroundId === right.backgroundId
    && left.loadGeneration === right.loadGeneration
}

/**
 * Tracks the exact lazy-load generation that completed a frame. A stale
 * renderer cleanup cannot clear a newer attempt for the same background ID.
 */
export function reduceBackgroundRendererReadiness(
  currentReadyAttempt: BackgroundRendererAttempt | null,
  { attempt, ready }: BackgroundRendererReadinessAction,
): BackgroundRendererAttempt | null {
  if (ready) {
    return attempt
  }

  return isSameRendererAttempt(currentReadyAttempt, attempt)
    ? null
    : currentReadyAttempt
}

/** Preserves fallbacks until a proven duplicate renderer completes a frame. */
export function shouldRenderBackgroundFallbackUnderlay({
  backgroundId,
  effectReady,
}: {
  backgroundId: string
  effectReady: boolean
}): boolean {
  return !effectReady || !PATTERNED_ACTIVE_RENDERER_IDS.has(backgroundId)
}
