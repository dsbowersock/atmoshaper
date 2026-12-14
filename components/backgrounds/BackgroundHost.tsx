"use client"

import type { ComponentType, CSSProperties } from "react"
import { useCallback, useEffect, useMemo, useRef, useState } from "react"
import { useSettings } from "@/components/providers/settings-provider"
import { cn } from "@/lib/utils"
import {
  getClockTrialBackground,
  resolveAccessibleBackgroundDefinition,
  type BackgroundAccessSnapshot,
  type BackgroundCategory,
  type BackgroundId,
  userCanUseBackground,
} from "@/components/backgrounds/backgroundRegistry"
import { backgroundPaletteRegistry } from "@/components/backgrounds/backgroundPaletteRegistry"
import {
  BACKGROUND_COMPACT_VIEWPORT_QUERY,
  DITHER_STILL_VIEWPORT_QUERY,
  SMALL_CANVAS_STILL_VIEWPORT_QUERY,
  useMediaQuery,
} from "@/components/backgrounds/use-media-query"
import {
  createBackgroundHostDiagnosticSnapshot,
  type BackgroundHostLoadStatus,
} from "@/components/backgrounds/backgroundHostDiagnostics"
import {
  CLOCK_TRIAL_RENDERER_READY_IDS,
  PATTERNED_ACTIVE_RENDERER_IDS,
  reduceBackgroundRendererReadiness,
  shouldRenderBackgroundFallbackUnderlay,
  type BackgroundRendererAttempt,
} from "@/components/backgrounds/backgroundUnderlayPolicy"
import type {
  BackgroundEffectProps,
  BackgroundRendererLifecycleProps,
} from "@/components/backgrounds/effects/css-backgrounds"
import { resolveBackgroundEffectProps, resolveBackgroundFallbackStyle } from "@/components/backgrounds/resolveBackgroundEffectProps"
import { useAmbientMotionPreference } from "@/components/backgrounds/use-ambient-reduced-motion"
import { canCustomizeBackgroundColors } from "@/lib/background-palette"
import styles from "@/components/backgrounds/BackgroundHost.module.css"

export type ClockTrialPresentation = "loading" | "playing" | "open" | "still" | "unavailable"

// These renderers draw a complete still when their own viewport policy pauses
// animation. The trial must confirm that draw before reporting the still.
const CLOCK_TRIAL_COMPACT_STILL_QUERIES: Partial<Record<BackgroundId, string>> = {
  "massage-lab-dither": DITHER_STILL_VIEWPORT_QUERY,
  "massage-lab-balatro": SMALL_CANVAS_STILL_VIEWPORT_QUERY,
  "massage-lab-beams": SMALL_CANVAS_STILL_VIEWPORT_QUERY,
  "massage-lab-color-bends": SMALL_CANVAS_STILL_VIEWPORT_QUERY,
  "massage-lab-dot-field": SMALL_CANVAS_STILL_VIEWPORT_QUERY,
  "massage-lab-floating-lines": SMALL_CANVAS_STILL_VIEWPORT_QUERY,
  "massage-lab-galaxy": SMALL_CANVAS_STILL_VIEWPORT_QUERY,
  "massage-lab-letter-glitch": SMALL_CANVAS_STILL_VIEWPORT_QUERY,
  "massage-lab-liquid-chrome": SMALL_CANVAS_STILL_VIEWPORT_QUERY,
  "massage-lab-orb": SMALL_CANVAS_STILL_VIEWPORT_QUERY,
  "massage-lab-pixel-blast": SMALL_CANVAS_STILL_VIEWPORT_QUERY,
  "massage-lab-prismatic-burst": SMALL_CANVAS_STILL_VIEWPORT_QUERY,
  "massage-lab-ripple-grid": SMALL_CANVAS_STILL_VIEWPORT_QUERY,
  "massage-lab-shape-grid": SMALL_CANVAS_STILL_VIEWPORT_QUERY,
  "massage-lab-side-rays": SMALL_CANVAS_STILL_VIEWPORT_QUERY,
  "massage-lab-silk": SMALL_CANVAS_STILL_VIEWPORT_QUERY,
  "massage-lab-waves": SMALL_CANVAS_STILL_VIEWPORT_QUERY,
}

// The route may keep ambient motion on while its timer runs. These renderers
// still consult the OS preference independently when they draw the trial.
const CLOCK_TRIAL_SYSTEM_STILL_IDS: ReadonlySet<BackgroundId> = new Set([
  "massage-lab-aerial-rays",
  "massage-lab-aurora",
  "massage-lab-background-lines",
  "massage-lab-collision-beams",
  "massage-lab-deep-space-nebula",
  "massage-lab-faulty-terminal",
  "massage-lab-glowing-stars",
  "massage-lab-gradient",
  "massage-lab-gradient-animation",
  "massage-lab-gradient-blinds",
  "massage-lab-grid-distortion",
  "massage-lab-grid-motion",
  "massage-lab-lamp-effect",
  "massage-lab-light-pillar",
  "massage-lab-meteors",
  "massage-lab-pixel-liquid",
  "massage-lab-pixel-snow",
  "massage-lab-reveal-dots",
  "massage-lab-spotlight",
  "massage-lab-stars",
])

interface BackgroundHostProps extends Omit<
  BackgroundEffectProps,
  keyof BackgroundRendererLifecycleProps | "bubblesClockWebGL" | "bubblesClockViewportTile" | "descentClockCompositor" | "floatingLinesClockAtlas" | "hexGridClockRaster" | "signalCometsClockWebGL" | "simulationClockCellPass" | "skybreakClockRaster" | "prismaticBurstClockDemandingShader" | "prismaticBurstNote8Screen"
    | "note8ClockGlyphsReady" | "onNote8ClockGlyphPreparation"
> {
  selectedId?: BackgroundId | string | null
  access: BackgroundAccessSnapshot
  category?: BackgroundCategory
  /**
   * Supplies the one committed-or-draft palette contract shared by Chimer,
   * Clock, and Music. Unsupported media intentionally ignores this input.
   */
  backgroundPalette?: {
    palette: {
      mode: string
      primaryColor: string
      harmony: string
      swatches: readonly string[]
    }
    mapping: Readonly<Record<string, number>>
  } | null
  style?: CSSProperties
  /** Renders the static representative while avoiding animated effect work. */
  motionEnabled?: boolean
  /** Records guarded review intent without bypassing pause or reduced motion. */
  forceEffectMount?: boolean
  /** Enables eligible website Clock renderer upgrades after the selected background resolves. */
  websiteClockWebGL?: boolean
  /** Matches the Clock readout used to measure the Note 8 Screen rendition. */
  note8PrismaticScreenReadout?: boolean
  note8ClockGlyphsReady?: boolean
  onNote8ClockGlyphPreparation?: (prepare: boolean) => void
  /**
   * Development-only review aid that bypasses ambient reduced-motion settings
   * while preserving an explicit `motionEnabled={false}` pause. Production
   * builds always ignore this override.
   */
  forceAmbientMotionForReview?: boolean
  /**
   * Development diagnostics only: makes the four readiness-aware renderers
   * take their null-context path only when diagnostics and renderer-readiness
   * requirements are enabled, without changing production behavior.
   */
  forceRendererContextFailureForReview?: boolean
  testId?: string
  /** Exposes actual lazy-load and post-adapter props on data attributes for guarded QA surfaces. */
  diagnostics?: boolean
  /** Opts this Clock display instance into the trial allowlist and reports presentation changes. */
  onClockTrialPresentation?: (presentation: ClockTrialPresentation) => void
  /** Development gallery observer. Access still resolves through the ordinary host path. */
  onDevelopmentPreviewPresentation?: (presentation: ClockTrialPresentation) => void
}

/** Reports compact rendering when either viewport dimension is at most 479px. */
function useCompactBackgroundViewport() {
  return useMediaQuery(BACKGROUND_COMPACT_VIEWPORT_QUERY)
}

export function BackgroundHost(props: BackgroundHostProps) {
  const {
    selectedId,
    access,
    category,
    backgroundPalette,
    websiteClockWebGL = false,
    note8PrismaticScreenReadout = false,
    note8ClockGlyphsReady,
    onNote8ClockGlyphPreparation,
    className,
    style,
    motionEnabled = true,
    forceEffectMount = false,
    forceAmbientMotionForReview = false,
    forceRendererContextFailureForReview = false,
    testId = "background-host",
    diagnostics = false,
    onClockTrialPresentation,
    onDevelopmentPreviewPresentation,
    ...effectPropsInput
  } = props
  // Running timer ticks recreate the JSX prop objects. Canonicalizing the
  // complete effect-only input keeps adapter resolution stable until an
  // actual renderer value changes.
  const effectPropsInputSignature = JSON.stringify(effectPropsInput)
  const stableEffectPropsInput = useMemo(
    () => JSON.parse(effectPropsInputSignature) as BackgroundEffectProps,
    [effectPropsInputSignature],
  )
  const {
    solidColor,
    staticGradient,
    mainColor,
    orbColor,
    sparkles,
    gradientAnimation,
    massageLabGradient,
    massageLabHole,
    massageLabStars,
    massageLabLightSpeed,
    massageLabElectricMist,
    massageLabAstralFlow,
    massageLabDeepSpaceNebula,
    massageLabGridBloom,
    massageLabChromeFlow,
    massageLabWaveCurrent,
    massageLabSynthesis,
    massageLabFerrofluid,
    massageLabLightfall,
    massageLabLiquidEther,
    massageLabPrism,
    massageLabDarkVeil,
    massageLabLightPillar,
    massageLabSilk,
    massageLabFloatingLines,
    massageLabSideRays,
    massageLabLightRays,
    massageLabPixelBlast,
    massageLabColorBends,
    massageLabEvilEye,
    massageLabLineWaves,
    massageLabRadar,
    massageLabSoftAurora,
    massageLabPlasma,
    massageLabPlasmaWave,
    massageLabParticles,
    massageLabGradientBlinds,
    massageLabGrainient,
    massageLabGridScan,
    massageLabBeams,
    massageLabPixelSnow,
    massageLabLightning,
    massageLabPrismaticBurst,
    massageLabGalaxy,
    massageLabDither,
    massageLabFaultyTerminal,
    massageLabRippleGrid,
    massageLabDotField,
    massageLabDotGrid,
    massageLabThreads,
    massageLabIridescence,
    massageLabWaves,
    massageLabGridDistortion,
    massageLabOrb,
    massageLabLetterGlitch,
    massageLabGridMotion,
    massageLabShapeGrid,
    massageLabLiquidChrome,
    massageLabBalatro,
    massageLabNovatrix,
    massageLabMatrixRain,
    massageLabPhotonBeam,
    massageLab3DGlobe,
    massageLabRetroGrid,
    massageLabAerialRays,
    massageLabAurora,
    massageLabDottedGlow,
    massageLabBubble,
    massageLabBackgroundBeams,
    massageLabCollisionBeams,
    massageLabGlowingStars,
    massageLabMeteors,
    massageLabDna,
    massageLabTwistedCubes,
    backgroundLines,
    shootingStars,
    canvasRevealDots,
    spotlight,
    lamp,
    vortex,
    wavy,
    pixelLiquid,
    tileGrid,
    hexGrid,
    auroraBars,
  } = stableEffectPropsInput
  const { settings } = useSettings()
  const trialEntry = onClockTrialPresentation && category === "clock"
    ? getClockTrialBackground(selectedId)
    : undefined
  const developmentPreviewPresentation = process.env.NODE_ENV === "development" && category === "clock"
    ? onDevelopmentPreviewPresentation
    : undefined
  const waitForPreviewMotion = Boolean(trialEntry || developmentPreviewPresentation)
  const { reducedMotion: ambientReducedMotion, systemReducedMotion, isResolved: motionPreferenceResolved } = useAmbientMotionPreference(
    settings.ambientMotionMode,
    { waitForSystemPreference: waitForPreviewMotion },
  )
  const compactViewport = useCompactBackgroundViewport()
  const compactTrialStillQuery = trialEntry ? CLOCK_TRIAL_COMPACT_STILL_QUERIES[trialEntry.id] ?? null : null
  const compactTrialStill = useMediaQuery(compactTrialStillQuery, null)
  const previewUsesCompactStill = compactTrialStillQuery !== null && compactTrialStill === true
  const previewUsesSystemStill = Boolean(systemReducedMotion && trialEntry && CLOCK_TRIAL_SYSTEM_STILL_IDS.has(trialEntry.id))
  const previewMotionPending = waitForPreviewMotion && (
    !motionPreferenceResolved || (compactTrialStillQuery !== null && compactTrialStill === null)
  )
  const entry = useMemo(
    () => trialEntry ?? resolveAccessibleBackgroundDefinition(selectedId, access, category),
    [access, category, selectedId, trialEntry],
  )
  // Temporary colors are applied inside this trial host only. Durable Clock
  // and other host instances still require the selected effect's access.
  const canCustomize = Boolean(trialEntry) || canCustomizeBackgroundColors({
    hasBackgroundAccess: userCanUseBackground(entry, access),
  })
  // An explicit pause uses the same resolved renderer contract as ambient
  // reduced motion. Static-capable effects still mount, but pause internally.
  const allowAmbientMotionForReview = process.env.NODE_ENV !== "production"
    && forceAmbientMotionForReview
  const reduceMotion = !motionEnabled || (!allowAmbientMotionForReview && ambientReducedMotion)
  const [loadedEffect, setLoadedEffect] = useState<{
    id: string
    loadGeneration: number
    component: ComponentType<BackgroundEffectProps>
  } | null>(null)
  const loadGenerationRef = useRef(0)
  const [readyRendererAttempt, setReadyRendererAttempt] = useState<
    BackgroundRendererAttempt | null
  >(null)
  const [loadStatus, setLoadStatus] = useState<BackgroundHostLoadStatus>("idle")
  const [loadError, setLoadError] = useState<string | null>(null)
  const shouldLoadEffect = Boolean(
    !previewMotionPending && entry.component &&
      (!reduceMotion || entry.motionIntensity === "static" || entry.supportsReducedMotionStatic),
  )
  const { baseEffectProps, effectProps } = useMemo(() => {
    const baseEffectProps = {
    solidColor,
    staticGradient,
    mainColor,
    orbColor,
    sparkles,
    gradientAnimation,
    massageLabGradient,
    massageLabHole,
    massageLabStars,
    massageLabLightSpeed,
    massageLabElectricMist,
    massageLabAstralFlow,
    massageLabDeepSpaceNebula,
    massageLabGridBloom,
    massageLabChromeFlow,
    massageLabWaveCurrent,
    massageLabSynthesis,
    massageLabFerrofluid,
    massageLabLightfall,
    massageLabLiquidEther,
    massageLabPrism,
    massageLabDarkVeil,
    massageLabLightPillar,
    massageLabSilk,
    massageLabFloatingLines,
    massageLabSideRays,
    massageLabLightRays,
    massageLabPixelBlast,
    massageLabColorBends,
    massageLabEvilEye,
    massageLabLineWaves,
    massageLabRadar,
    massageLabSoftAurora,
    massageLabPlasma,
    massageLabPlasmaWave,
    massageLabParticles,
    massageLabGradientBlinds,
    massageLabGrainient,
    massageLabGridScan,
    massageLabBeams,
    massageLabPixelSnow,
    massageLabLightning,
    massageLabPrismaticBurst,
    massageLabGalaxy,
    massageLabDither,
    massageLabFaultyTerminal,
    massageLabRippleGrid,
    massageLabDotField,
    massageLabDotGrid,
    massageLabThreads,
    massageLabIridescence,
    massageLabWaves,
    massageLabGridDistortion,
    massageLabOrb,
    massageLabLetterGlitch,
    massageLabGridMotion,
    massageLabShapeGrid,
    massageLabLiquidChrome,
    massageLabBalatro,
    massageLabNovatrix,
    massageLabMatrixRain,
    massageLabPhotonBeam,
    massageLab3DGlobe,
    massageLabRetroGrid,
    massageLabAerialRays,
    massageLabAurora,
    massageLabDottedGlow,
    massageLabBubble,
    massageLabBackgroundBeams,
    massageLabCollisionBeams,
    massageLabGlowingStars,
    massageLabMeteors,
    massageLabDna,
    massageLabTwistedCubes,
    reduceMotion,
    compactViewport,
    backgroundLines,
    shootingStars,
    canvasRevealDots,
    spotlight,
    lamp,
    vortex,
    wavy,
    pixelLiquid,
    tileGrid,
    hexGrid,
      auroraBars,
    }
    return {
      baseEffectProps,
      // A missing saved palette is Source mode, not an instruction to bypass
      // renderer-owned Source overrides such as Ripple Grid's rainbow switch.
      effectProps: resolveBackgroundEffectProps({
        selectedId: entry.id,
        effectProps: baseEffectProps,
        palette: backgroundPalette?.palette,
        mapping: backgroundPalette?.mapping,
        canCustomize,
      }),
    }
  }, [
    solidColor,
    staticGradient,
    mainColor,
    orbColor,
    sparkles,
    gradientAnimation,
    massageLabGradient,
    massageLabHole,
    massageLabStars,
    massageLabLightSpeed,
    massageLabElectricMist,
    massageLabAstralFlow,
    massageLabDeepSpaceNebula,
    massageLabGridBloom,
    massageLabChromeFlow,
    massageLabWaveCurrent,
    massageLabSynthesis,
    massageLabFerrofluid,
    massageLabLightfall,
    massageLabLiquidEther,
    massageLabPrism,
    massageLabDarkVeil,
    massageLabLightPillar,
    massageLabSilk,
    massageLabFloatingLines,
    massageLabSideRays,
    massageLabLightRays,
    massageLabPixelBlast,
    massageLabColorBends,
    massageLabEvilEye,
    massageLabLineWaves,
    massageLabRadar,
    massageLabSoftAurora,
    massageLabPlasma,
    massageLabPlasmaWave,
    massageLabParticles,
    massageLabGradientBlinds,
    massageLabGrainient,
    massageLabGridScan,
    massageLabBeams,
    massageLabPixelSnow,
    massageLabLightning,
    massageLabPrismaticBurst,
    massageLabGalaxy,
    massageLabDither,
    massageLabFaultyTerminal,
    massageLabRippleGrid,
    massageLabDotField,
    massageLabDotGrid,
    massageLabThreads,
    massageLabIridescence,
    massageLabWaves,
    massageLabGridDistortion,
    massageLabOrb,
    massageLabLetterGlitch,
    massageLabGridMotion,
    massageLabShapeGrid,
    massageLabLiquidChrome,
    massageLabBalatro,
    massageLabNovatrix,
    massageLabMatrixRain,
    massageLabPhotonBeam,
    massageLab3DGlobe,
    massageLabRetroGrid,
    massageLabAerialRays,
    massageLabAurora,
    massageLabDottedGlow,
    massageLabBubble,
    massageLabBackgroundBeams,
    massageLabCollisionBeams,
    massageLabGlowingStars,
    massageLabMeteors,
    massageLabDna,
    massageLabTwistedCubes,
    reduceMotion,
    compactViewport,
    backgroundLines,
    shootingStars,
    canvasRevealDots,
    spotlight,
    lamp,
    vortex,
    wavy,
    pixelLiquid,
    tileGrid,
    hexGrid,
    auroraBars,
    backgroundPalette,
    canCustomize,
    entry.id,
  ])

  useEffect(() => {
    let mounted = true
    const loadGeneration = loadGenerationRef.current + 1
    loadGenerationRef.current = loadGeneration
    setLoadedEffect(null)
    setLoadError(null)

    if (!shouldLoadEffect || !entry.component) {
      setLoadStatus("idle")
      return () => {
        mounted = false
      }
    }

    setLoadStatus("loading")
    entry.component()
      .then((module) => {
        if (mounted) {
          setLoadedEffect({
            id: entry.id,
            loadGeneration,
            component: module.default,
          })
          setLoadStatus("loaded")
        }
      })
      .catch((error: unknown) => {
        if (mounted) {
          setLoadedEffect(null)
          setLoadStatus("error")
          setLoadError(error instanceof Error ? error.message : "Background renderer failed to load.")
        }
      })

    return () => {
      mounted = false
    }
  }, [entry, shouldLoadEffect])

  const BackgroundComponent = loadedEffect?.id === entry.id
    ? loadedEffect.component
    : null
  const patternedRendererNeedsReadiness = PATTERNED_ACTIVE_RENDERER_IDS.has(entry.id)
  const requiresRendererReadiness = patternedRendererNeedsReadiness
    || Boolean(trialEntry && CLOCK_TRIAL_RENDERER_READY_IDS.has(trialEntry.id))
  const canConfirmPresentation = requiresRendererReadiness || backgroundPaletteRegistry[entry.id]?.rendererFamily === "css-dom"
  const activeRendererAttempt = BackgroundComponent && loadedEffect
    ? { backgroundId: entry.id, loadGeneration: loadedEffect.loadGeneration }
    : null
  const activeRendererBackgroundId = activeRendererAttempt?.backgroundId ?? null
  const activeRendererLoadGeneration = activeRendererAttempt?.loadGeneration ?? null
  const effectReady = Boolean(
    activeRendererAttempt
      && readyRendererAttempt?.backgroundId === activeRendererAttempt.backgroundId
      && readyRendererAttempt.loadGeneration === activeRendererAttempt.loadGeneration,
  )
  const onPreviewPresentation = onClockTrialPresentation ?? developmentPreviewPresentation
  const previewUsesRequestedRenderer = entry.id === selectedId && shouldLoadEffect
  const hostRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    const host = hostRef.current
    if (!host || !trialEntry || !onClockTrialPresentation || !requiresRendererReadiness) return

    const fallbackChecks = new Set<number>()
    // The renderer's target listener runs after this host capture listener.
    const checkAfterFallback = (unavailable: () => boolean) => {
      const check = window.setTimeout(() => {
        fallbackChecks.delete(check)
        if (unavailable()) onClockTrialPresentation("unavailable")
      }, 0)
      fallbackChecks.add(check)
    }
    const handleContextLoss = (event: Event) => {
      const canvas = event.target
      if (event.type === "contextlost" && trialEntry.id === "massage-lab-hole"
        && canvas instanceof HTMLCanvasElement && canvas.hasAttribute("data-descent-authored-surface")
        && canvas.closest('[data-active-renderer="canvas-2d-webgl-instanced"]')) {
        // The instanced draw uses its own wire geometry and line raster. If it
        // later loses context, the existing fallback check requires a Canvas redraw.
        return
      }
      if (event.type === "contextlost" && trialEntry.id === "massage-lab-hole"
        && canvas instanceof HTMLCanvasElement && canvas.hasAttribute("data-descent-fallback-surface")) {
        const scene = host.querySelector<HTMLElement>('[data-active-renderer="canvas-2d"][data-descent-fallback-glow]')
        if (scene) {
          // The optional surface must disappear while the original Canvas stays ready.
          checkAfterFallback(() => host.contains(scene)
            && (host.contains(canvas) || scene.dataset.activeRenderer !== "canvas-2d"))
          return
        }
      }
      if (event.type === "webglcontextlost" && canvas instanceof HTMLCanvasElement) {
        const fallback = canvas.dataset.webglContextFallback
        const scene = fallback ? canvas.closest<HTMLElement>("[data-active-renderer]") : null
        if (fallback && scene && host.contains(scene)) {
          // Keep the trial active only when the same scene confirms its fallback draw.
          checkAfterFallback(() => host.contains(scene) && scene.dataset.activeRenderer !== fallback)
          return
        }
      }
      onClockTrialPresentation("unavailable")
    }
    host.addEventListener("webglcontextlost", handleContextLoss, true)
    host.addEventListener("contextlost", handleContextLoss, true)
    return () => {
      host.removeEventListener("webglcontextlost", handleContextLoss, true)
      host.removeEventListener("contextlost", handleContextLoss, true)
      for (const check of fallbackChecks) window.clearTimeout(check)
    }
  }, [onClockTrialPresentation, requiresRendererReadiness, trialEntry])

  useEffect(() => {
    // Wait for the actual system preference before reporting a terminal outcome.
    if (!onPreviewPresentation || previewMotionPending) return
    // Require the selected renderer before reporting a reduced-motion still.
    if ((onClockTrialPresentation && !trialEntry) || !previewUsesRequestedRenderer) {
      onPreviewPresentation("unavailable")
      return
    }
    if (loadStatus === "error") {
      onPreviewPresentation("unavailable")
      return
    }
    if (!BackgroundComponent || (requiresRendererReadiness && !effectReady)) {
      if (trialEntry) onClockTrialPresentation?.("loading")
      return
    }

    // A CSS effect is presented after its mounted styles have had a chance
    // to paint. Renderers with a first-frame signal also have to report ready.
    let secondFrame = 0
    const firstFrame = requestAnimationFrame(() => {
      secondFrame = requestAnimationFrame(() => {
        onPreviewPresentation(reduceMotion || previewUsesCompactStill || previewUsesSystemStill || entry.motionIntensity === "static"
          ? "still"
          : canConfirmPresentation ? "playing" : "open")
      })
    })
    return () => {
      cancelAnimationFrame(firstFrame)
      cancelAnimationFrame(secondFrame)
    }
  }, [BackgroundComponent, canConfirmPresentation, effectReady, entry.motionIntensity, loadStatus, onClockTrialPresentation, onPreviewPresentation, previewUsesRequestedRenderer, reduceMotion, requiresRendererReadiness, trialEntry, previewMotionPending, previewUsesCompactStill, previewUsesSystemStill])

  // Capture both identities so a stale lazy renderer cannot mark a newer
  // background or retry generation ready after it has been replaced.
  const handleRenderReadyChange = useCallback((ready: boolean) => {
    if (activeRendererBackgroundId === null || activeRendererLoadGeneration === null) {
      return
    }
    setReadyRendererAttempt((currentReadyAttempt) => reduceBackgroundRendererReadiness(
      currentReadyAttempt,
      {
        attempt: {
          backgroundId: activeRendererBackgroundId,
          loadGeneration: activeRendererLoadGeneration,
        },
        ready,
      },
    ))
  }, [activeRendererBackgroundId, activeRendererLoadGeneration])
  const forceRendererContextFailure = process.env.NODE_ENV !== "production"
    && diagnostics
    && patternedRendererNeedsReadiness
    && forceRendererContextFailureForReview
  const shouldRenderFallbackUnderlay = shouldRenderBackgroundFallbackUnderlay({
    backgroundId: entry.id,
    effectReady,
  })
  const adapter = backgroundPaletteRegistry[entry.id]
  const fallbackStyle = useMemo(
    () => (backgroundPalette
      ? resolveBackgroundFallbackStyle({
          selectedId: entry.id,
          fallbackStyle: entry.fallbackStyle,
          palette: backgroundPalette.palette,
          mapping: backgroundPalette.mapping,
          canCustomize,
        })
      : entry.fallbackStyle),
    [backgroundPalette, canCustomize, entry.fallbackStyle, entry.id],
  )
  const fallbackRemountKey = useMemo(
    // The full resolved style signature is intentional: legacy fallbacks mix
    // shorthand and longhands, so palette edits must not retain stale families.
    () => `${entry.id}:${backgroundPalette?.palette.mode ?? "source"}:${canCustomize}:${JSON.stringify(fallbackStyle ?? null)}`,
    [backgroundPalette?.palette.mode, canCustomize, entry.id, fallbackStyle],
  )
  const diagnosticSnapshot = diagnostics && adapter
    ? createBackgroundHostDiagnosticSnapshot({
        requestedId: entry.id,
        loadedId: loadedEffect?.id ?? null,
        loadStatus,
        adapter,
        baseEffectProps,
        appliedEffectProps: effectProps,
        reducedMotion: reduceMotion,
        error: loadError,
      })
    : null

  return (
    <div
      ref={hostRef}
      aria-hidden="true"
      className={cn(styles.host, !className && styles.hostDefault, className)}
      data-background-id={entry.id}
      data-background-effect-mounted={BackgroundComponent ? "true" : "false"}
      data-background-effect-ready={requiresRendererReadiness ? String(effectReady) : undefined}
      data-background-underlay={shouldRenderFallbackUnderlay ? "visible" : "suppressed"}
      data-background-fallback-only={
        shouldLoadEffect && !BackgroundComponent ? "true" : "false"
      }
      data-background-motion={motionEnabled ? "playing" : "paused"}
      data-background-review-mount-requested={diagnostics && forceEffectMount ? "true" : undefined}
      data-background-review-motion-forced={diagnostics && allowAmbientMotionForReview && ambientReducedMotion && motionEnabled ? "true" : undefined}
      data-background-provider={entry.provider}
      data-background-diagnostic-requested-id={diagnosticSnapshot?.requestedId}
      data-background-diagnostic-loaded-id={diagnosticSnapshot?.loadedId ?? undefined}
      data-background-diagnostic-status={diagnosticSnapshot?.status}
      data-background-diagnostic-family={diagnosticSnapshot?.rendererFamily}
      data-background-diagnostic-targets={
        diagnosticSnapshot
          ? JSON.stringify(diagnosticSnapshot.resolvedRendererTargets)
          : undefined
      }
      data-background-diagnostic-application-changed={
        diagnosticSnapshot ? String(diagnosticSnapshot.applicationChanged) : undefined
      }
      data-background-diagnostic-applied={
        diagnosticSnapshot
          ? String(Boolean(backgroundPalette && adapter?.status === "supported"))
          : undefined
      }
      data-background-diagnostic-fallback={
        diagnosticSnapshot ? String(diagnosticSnapshot.fallback) : undefined
      }
      data-background-diagnostic-error={diagnosticSnapshot?.error ?? undefined}
      data-background-diagnostic-reduced-motion={
        diagnosticSnapshot ? String(diagnosticSnapshot.reducedMotion) : undefined
      }
      data-testid={testId}
      style={style}
    >
      {shouldRenderFallbackUnderlay ? (
        <div
          // Registry fallbacks mix legacy background shorthand and longhands.
          // Remounting this decorative layer avoids stale style-family reconciliation.
          key={fallbackRemountKey}
          className={cn(styles.fallback, entry.fallbackClassName)}
          style={fallbackStyle}
        />
      ) : null}
      {BackgroundComponent ? (
        <BackgroundComponent
          {...effectProps}
          enableRoamingSweepCanvas={category === "clock" && entry.id === "massage-lab-background-beams"}
          equalizerClockCanvas={category === "clock" && entry.id === "massage-lab-aurora-bars"}
          starlightClockWebGL={category === "clock" && entry.id === "massage-lab-light-speed"}
          bubblesClockWebGL={websiteClockWebGL && category === "clock" && entry.id === "massage-lab-bubble"}
          dnaClockCanvas={websiteClockWebGL && category === "clock" && !trialEntry
            && entry.id === "massage-lab-dna"}
          constellationClockPackedAtlas={websiteClockWebGL && category === "clock"
            && entry.id === "massage-lab-galaxy"}
          prismaticBurstClockStockShader={websiteClockWebGL && category === "clock" && !trialEntry
            && entry.id === "massage-lab-prismatic-burst"}
          prismaticBurstClockDemandingShader={category === "clock" && !trialEntry
            && entry.id === "massage-lab-prismatic-burst"}
          {...(note8PrismaticScreenReadout && category === "clock" && !trialEntry
            && entry.id === "massage-lab-prismatic-burst"
            ? { prismaticBurstNote8Screen: true, note8ClockGlyphsReady, onNote8ClockGlyphPreparation }
            : undefined)}
          bubblesClockViewportTile={websiteClockWebGL && category === "clock" && !trialEntry
            && entry.id === "massage-lab-bubble"}
          hexGridClockRaster={websiteClockWebGL && category === "clock" && !trialEntry
            && entry.id === "massage-lab-hex-grid"}
          floatingLinesClockAtlas={
            websiteClockWebGL && category === "clock" && entry.id === "massage-lab-floating-lines"
              ? trialEntry ? "trial" : "fullscreen"
              : undefined
          }
          signalCometsClockWebGL={websiteClockWebGL && category === "clock"
            && !trialEntry && entry.id === "massage-lab-background-lines" ? "fullscreen" : undefined}
          descentClockCompositor={
            websiteClockWebGL && category === "clock" && entry.id === "massage-lab-hole" ? "instanced" : undefined
          }
          {...(requiresRendererReadiness
            ? {
                onRenderReadyChange: handleRenderReadyChange,
                respectSystemReducedMotionInTrial: Boolean(trialEntry),
                forceContextFailureForReview: forceRendererContextFailure,
              }
            : {})}
        />
      ) : null}
    </div>
  )
}
