"use client"

import { type CSSProperties, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react"
import { Check, Maximize2, Minimize2, Minus, Pause, Play, Plus, Redo2, Undo2, X } from "lucide-react"
import { useRouter } from "next/navigation"
import { BACKGROUND_VISUAL_FILTERS, matchesBackgroundVisualFilter, readSavedBackgroundIds, writeSavedBackgroundIds } from "@/lib/background-catalog"
import { DEFAULT_BACKGROUND_ID } from "@/lib/background-options"
import { BackgroundAcquisitionDialog } from "@/components/backgrounds/BackgroundAcquisitionDialog"
import { ClockAndroidCompatibilityGuide } from "@/components/backgrounds/ClockBackgroundCompatibility"
import { BackgroundCarousel } from "@/components/backgrounds/background-carousel"
import { useBackgroundCreditStatus } from "@/components/backgrounds/BackgroundCommerceProvider"
import { BackgroundHost } from "@/components/backgrounds/BackgroundHost"
import { BACKGROUND_PALETTE_METADATA_SUFFIXES, backgroundPaletteRegistry } from "@/components/backgrounds/backgroundPaletteRegistry"
import { canUseBackgroundId, getBackgroundOptionsForCategory, mergeBackgroundAccessOwnership, resolveAccessibleBackgroundDefinition, type BackgroundAccessSnapshot, type BackgroundId, type BackgroundDefinition, userCanUseBackground } from "@/components/backgrounds/backgroundRegistry"
import { triggerHapticFeedback } from "@/lib/haptics"
import { ColorPickerInput, ColorPickerSwatch } from "@/components/chimer-controls/GlobalColorPicker"
import { StyledRangeControl } from "@/components/chimer-controls/StyledRangeControl"
import { StyledToggleControl } from "@/components/chimer-controls/StyledToggleControl"
import { BackgroundPaletteEditor } from "@/components/chimer-controls/BackgroundPaletteEditor"
import { BackgroundColorPresetManager, BackgroundVisualPresetManager, type BackgroundPresetDraftAction } from "@/components/chimer-controls/BackgroundPresetManager"
import { DnaBackgroundControls, type DnaBackgroundControlOptions } from "@/components/chimer-controls/DnaBackgroundControls"
import { DarkVeilHueShiftControl, DarkVeilResolutionScaleControl } from "@/components/chimer-controls/DarkVeilBackgroundControls"
import { VortexParticleHueControl } from "@/components/chimer-controls/VortexBackgroundControls"
import { StaticGradientControls, type StaticGradientControlOptions } from "@/components/chimer-controls/StaticGradientControls"
import { TwistedCubesBackgroundControls, type TwistedCubesBackgroundControlOptions } from "@/components/chimer-controls/TwistedCubesBackgroundControls"
import { Button } from "@/components/ui/button"
import { Switch } from "@/components/ui/switch"
import type { MusicVisualizerState } from "@/components/providers/music-provider"
import { DEFAULT_CHIMER_SETTINGS, parseGlobeCoordinateDraft } from "@/lib/chimer-timer"
import { getChimerClockFontMetrics } from "@/lib/chimer-clock-font-metrics"
import { canCustomizeBackgroundColors } from "@/lib/background-palette"
import { PUBLIC_PRODUCT_IDENTITY } from "@/lib/public-product-identity"
import { buildBackgroundVisualOpeningSnapshot, buildBackgroundVisualPendingCommit, createBackgroundVisualDraft, getCommittedBackgroundVisualSnapshot, partitionBackgroundVisualSettingChange, reduceBackgroundVisualDraft, resolveBackgroundVisualPendingOutcome } from "@/lib/background-visual-draft"
import { getConnectedVisualFocusTarget } from "@/lib/visual-draft-navigation"
import { normalizeBackgroundColorMapping } from "@/lib/background-palette"
import { resolveDnaTwistedCubesBackgroundHostProps } from "@/lib/dna-twisted-cubes-background-host"
import { getDnaBackgroundOptionsFromChimerSettings, toDnaChimerSettingsPatch } from "@/lib/dna-background"
import { getTwistedCubesBackgroundOptionsFromChimerSettings, toTwistedCubesChimerSettingsPatch } from "@/lib/twisted-cubes-background"
import { getStaticGradientBackgroundOptionsFromChimerSettings, toStaticGradientChimerSettingsPatch } from "@/lib/static-gradient-background"
import { MASSAGE_LAB_ASTRAL_FLOW_DISPLAY_SPEED_MAX, MASSAGE_LAB_ASTRAL_FLOW_DISPLAY_SPEED_MIN, MASSAGE_LAB_ASTRAL_FLOW_DISPLAY_SPEED_STEP, MASSAGE_LAB_DEEP_SPACE_NEBULA_DISPLAY_SPEED_MAX, MASSAGE_LAB_DEEP_SPACE_NEBULA_DISPLAY_SPEED_MIN, MASSAGE_LAB_DEEP_SPACE_NEBULA_DISPLAY_SPEED_STEP, MASSAGE_LAB_GRID_BLOOM_DISPLAY_SPEED_MAX, MASSAGE_LAB_GRID_BLOOM_DISPLAY_SPEED_MIN, MASSAGE_LAB_GRID_BLOOM_DISPLAY_SPEED_STEP, MASSAGE_LAB_LIQUID_CHROME_DISPLAY_FLOW_SPEED_MAX, MASSAGE_LAB_LIQUID_CHROME_DISPLAY_FLOW_SPEED_MIN, MASSAGE_LAB_LIQUID_CHROME_DISPLAY_FLOW_SPEED_STEP, MASSAGE_LAB_LIQUID_CHROME_DISPLAY_TIME_SCALE_MAX, MASSAGE_LAB_LIQUID_CHROME_DISPLAY_TIME_SCALE_MIN, MASSAGE_LAB_LIQUID_CHROME_DISPLAY_TIME_SCALE_STEP, MASSAGE_LAB_WAVES_DISPLAY_SPEED_MAX, MASSAGE_LAB_WAVES_DISPLAY_SPEED_MIN, MASSAGE_LAB_WAVES_DISPLAY_SPEED_STEP, MASSAGE_LAB_SYNTHESIS_DISPLAY_SPEED_MAX, MASSAGE_LAB_SYNTHESIS_DISPLAY_SPEED_MIN, MASSAGE_LAB_SYNTHESIS_DISPLAY_SPEED_STEP, MASSAGE_LAB_NOVATRIX_DISPLAY_AMPLITUDE_MAX, MASSAGE_LAB_NOVATRIX_DISPLAY_AMPLITUDE_MIN, MASSAGE_LAB_NOVATRIX_DISPLAY_AMPLITUDE_STEP, MASSAGE_LAB_NOVATRIX_DISPLAY_SPEED_MAX, MASSAGE_LAB_NOVATRIX_DISPLAY_SPEED_MIN, MASSAGE_LAB_NOVATRIX_DISPLAY_SPEED_STEP, MASSAGE_LAB_HACKER_DISPLAY_SPEED_MAX, MASSAGE_LAB_HACKER_DISPLAY_SPEED_MIN, MASSAGE_LAB_HACKER_DISPLAY_SPEED_STEP, MASSAGE_LAB_PHOTON_BEAM_DISPLAY_SPEED_MAX, MASSAGE_LAB_PHOTON_BEAM_DISPLAY_SPEED_MIN, MASSAGE_LAB_PHOTON_BEAM_DISPLAY_SPEED_STEP, getMassageLabAstralFlowDisplaySpeed, getMassageLabAstralFlowSourceSpeed, getMassageLabDeepSpaceNebulaDisplaySpeed, getMassageLabDeepSpaceNebulaSourceSpeed, getMassageLabGridBloomDisplaySpeed, getMassageLabGridBloomSourceSpeed, getMassageLabChromeFlowDisplayFlowSpeed, getMassageLabChromeFlowDisplayTimeScale, getMassageLabChromeFlowSourceFlowSpeed, getMassageLabChromeFlowSourceTimeScale, getMassageLabCatalogChromeFlowDisplaySpeed, getMassageLabCatalogChromeFlowSourceSpeed, getMassageLabWaveCurrentDisplaySpeed, getMassageLabWaveCurrentSourceSpeed, getMassageLabSynthesisDisplaySpeed, getMassageLabSynthesisSourceSpeed, getMassageLabNovatrixDisplayAmplitude, getMassageLabNovatrixDisplaySpeed, getMassageLabNovatrixSourceAmplitude, getMassageLabNovatrixSourceSpeed, getMassageLabMatrixRainDisplaySpeed, getMassageLabMatrixRainSourceSpeed, getMassageLab3DGlobeScaleDisplayPercent, getMassageLab3DGlobeScaleFromDisplayPercent, getMassageLabShapeGridSpeedDisplayPercent, getMassageLabShapeGridSpeedFromDisplayPercent, getMassageLabPhotonBeamDisplaySpeed, getMassageLabPhotonBeamSourceSpeed, type MassageLabPrismAnimationType, type MassageLabLightPillarBlendMode, type MassageLabFloatingLinesBlendMode, type MassageLabSideRaysOrigin, type MassageLabLightRaysOrigin, type MassageLabPixelBlastVariant, type MassageLabPlasmaDirection, type MassageLabGradientBlindsBlendMode, type MassageLabGradientBlindsShineDirection, type MassageLabGridScanDirection, type MassageLabGridScanLineStyle, type MassageLabPixelSnowVariant, type MassageLabPrismaticBurstAnimationType, type MassageLabPrismaticBurstMixBlendMode, type MassageLabLightPillarQuality, type ChimerSettings } from "./set-timer"
import styles from "./running-timer.module.css"
import { ClockBackgroundTrialFaceContext, usePublishClockBackgroundTrialFace } from "@/components/backgrounds/ClockBackgroundTrialFace"
import { canPrepareClockGlyphs, CurrentTimeDisplay } from "./current-time-display"
import { GridMotionMantraEditor } from "./grid-motion-mantra-editor"
import { ImmersivePanelShell, type ImmersivePanelId } from "./immersive-panel-shell"
import { readVisualPanelOpened, writeVisualPanelOpened } from "./immersive-panel-visual-hint.js"
import { TileGridFadeTimeControl } from "./tile-grid-fade-time-control"
import { UnsavedVisualChangesDialog } from "./unsaved-visual-changes-dialog"
import { VisualDraftNavigationGuard, type VisualDraftNavigationIntent } from "./visual-draft-navigation-guard"

type PrimaryDisplay = "timer" | "currentTime"
type BackgroundVisualCategory = "all" | "animated" | "image" | "interactive" | "premium" | "saved" | "static" | "shader" | "video"
type VisualAccessRebaseIntent = {
  type: "rebase-background"
  sourceBackgroundId: BackgroundId
  backgroundId: BackgroundId
}
type PendingVisualIntent = ({ type: "close-panel" } | { type: "change-panel"; panel: Exclude<ImmersivePanelId, null> } | {
  type: "select-background"
  backgroundId: BackgroundId
  /**
   * Transient ownership returned by the acquisition flow. The account access
   * snapshot can lag a redemption, so Apply and Discard must carry these IDs
   * through the unsaved-changes continuation.
   */
  newlyOwnedBackgroundIds: readonly string[]
} | VisualAccessRebaseIntent | { type: "navigate"; href: string | null; historyDelta: number | null; replace: boolean }) & {
  restoreFocusTarget: HTMLElement | null
}

const VISUAL_CUSTOMIZATION_HINT = "Customize this background in Visual."
const VISUAL_CUSTOMIZATION_HINT_DURATION_MS = 6500

type CurrentTimeParts = {
  time: string
  meridiem: string
}

const MIN_FONT_SIZE = 12
const MAX_FONT_SIZE = 70
const FONT_SIZE_STEP = 3
const FONT_FIT_EDGE_INSET_PX = 2
const SWAP_ANIMATION_MS = 360
const DEFAULT_PRIMARY_FONT_COLOR = "#FFFFFF"
const DEFAULT_SECONDARY_FONT_COLOR = "#FF7A1A"
const DEFAULT_CLOCK_MODE_FONT_COLOR = "#FFFFFF"

const HEX_COLOR_PATTERN = /^#(?:[0-9a-f]{3}|[0-9a-f]{6})$/i

function clampNumber(value: number, min: number, max: number) {
  return Math.min(max, Math.max(min, value))
}

/**
 * Resolves the saved-state message with dirty drafts taking precedence over
 * storage loading/unavailability, then stale/pending account sync, and Saved.
 */
function getVisualDraftStatusText({
  dirty,
  storageStatus,
  syncStatus,
}: {
  dirty: boolean
  storageStatus: RunningTimerProps["mode"]["storageStatus"]
  syncStatus: RunningTimerProps["backgroundPreferenceSyncStatus"]
}) {
  if (dirty) return "Unsaved changes"
  if (storageStatus === "loading") return "Loading saved preferences…"
  if (storageStatus !== "available") return "Changes active for this visit"
  if (syncStatus === "stale") return "Saved on this device. Account sync failed."
  if (syncStatus === "pending") return "Applied on this device. Syncing account…"
  return "Saved"
}

function normalizeHexColor(value: string, fallback: string) {
  if (typeof value !== "string") {
    return fallback
  }

  const trimmed = value.trim()
  if (!HEX_COLOR_PATTERN.test(trimmed)) {
    return fallback
  }

  if (trimmed.length === 4) {
    return `#${trimmed[1]}${trimmed[1]}${trimmed[2]}${trimmed[2]}${trimmed[3]}${trimmed[3]}`.toLowerCase()
  }

  return trimmed.toLowerCase()
}

function getCssHsl(color: string, fallback: string) {
  const normalized = normalizeHexColor(color, fallback)
  const { red, green, blue } = parseColorToRgb(normalized)
  const { h, s, l } = rgbToHsl(red, green, blue)

  return `${Math.round(h)} ${Math.round(s)}% ${Math.round(l)}%`
}

function getCssHslColor(color: string, fallback: string, alpha = 1) {
  return `hsl(${getCssHsl(color, fallback)} / ${clampNumber(alpha, 0, 1)})`
}

function getClockFontStack(fontFamily: ChimerSettings["clockFontFamily"]) {
  switch (fontFamily) {
    case "mono":
      return 'ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, "Liberation Mono", monospace'
    case "sans":
      return 'Inter, ui-sans-serif, system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif'
    case "serif":
      return 'Georgia, Cambria, "Times New Roman", Times, serif'
    case "digital":
    default:
      return '"Digital Clock", "Digital", ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace'
  }
}

function buildClockTextShadow(params: { shadowEnabled: boolean; shadowColor: string; shadowStrength: number; shadowDirection: number; shadowDistance: number; shadowFeather: number; glowEnabled: boolean; glowColor: string; glowStrength: number }) {
  const parts: string[] = []

  if (params.shadowEnabled && params.shadowStrength > 0) {
    const alpha = 0.14 + params.shadowStrength * 0.48
    const angleRadians = (params.shadowDirection * Math.PI) / 180
    const distance = clampNumber(params.shadowDistance, 0, 32)
    const offsetX = Math.cos(angleRadians) * distance
    const offsetY = Math.sin(angleRadians) * distance
    const feather = clampNumber(params.shadowFeather, 0, 32)
    parts.push(`${offsetX.toFixed(1)}px ${offsetY.toFixed(1)}px ${feather.toFixed(1)}px ${getCssHslColor(params.shadowColor, "#000000", alpha)}`)
  }

  if (params.glowEnabled && params.glowStrength > 0) {
    const alpha = 0.12 + params.glowStrength * 0.34
    parts.push(`0 0 ${0.045 + params.glowStrength * 0.08}em ${getCssHslColor(params.glowColor, "#FF7A1A", alpha)}`, `0 0 ${0.18 + params.glowStrength * 0.2}em ${getCssHslColor(params.glowColor, "#FF7A1A", alpha * 0.7)}`, `0 0 ${0.42 + params.glowStrength * 0.26}em ${getCssHslColor(params.glowColor, "#FF7A1A", alpha * 0.42)}`)
  }

  return parts.length > 0 ? parts.join(", ") : "none"
}

function parseColorToRgb(value: string) {
  const normalized = normalizeHexColor(value, "#000000")
  const hex = normalized.slice(1)
  return {
    red: Number.parseInt(hex.slice(0, 2), 16),
    green: Number.parseInt(hex.slice(2, 4), 16),
    blue: Number.parseInt(hex.slice(4, 6), 16),
  }
}

function rgbToHsl(red: number, green: number, blue: number) {
  const r = clampNumber(red, 0, 255) / 255
  const g = clampNumber(green, 0, 255) / 255
  const b = clampNumber(blue, 0, 255) / 255
  const maxChannel = Math.max(r, g, b)
  const minChannel = Math.min(r, g, b)
  const delta = maxChannel - minChannel
  let hue = 0
  let saturation = 0
  const lightness = (maxChannel + minChannel) / 2

  if (delta !== 0) {
    saturation = lightness > 0.5 ? delta / (2 - maxChannel - minChannel) : delta / (maxChannel + minChannel)

    switch (maxChannel) {
      case r: {
        hue = (g - b) / delta + (g < b ? 6 : 0)
        break
      }
      case g: {
        hue = (b - r) / delta + 2
        break
      }
      case b: {
        hue = (r - g) / delta + 4
        break
      }
    }

    hue *= 60
  }

  return {
    h: clampNumber(hue, 0, 360),
    s: clampNumber(saturation * 100, 0, 100),
    l: clampNumber(lightness * 100, 0, 100),
  }
}

export interface ImmersiveDisplayMode {
  context: "chimer" | "clock" | "musicVisualizer"
  backgroundCategory: "chimer" | "clock" | "music"
  selectedBackgroundId: string | null
  showClock: boolean
  canToggleClock: boolean
  initialPanel: ImmersivePanelId
  unavailableBackgroundMessage: string | null
  storageStatus: MusicVisualizerState["storageStatus"]
  storageError: string | null
  wakeLockMessage: string | null
  onShowClockChange?: (showClock: boolean) => void
  onBackgroundChange: (
    backgroundId: string,
    accessOverride?: BackgroundAccessSnapshot,
  ) => void
  onClose: () => void
  musicDefaultActions?: {
    signedIn: boolean
    currentIsDefault: boolean
    accountStatus: MusicVisualizerState["accountStatus"]
    accountError: string | null
    onSetDefault: () => Promise<void>
    onRestoreDefault: () => void
    onRetry: () => Promise<void>
  }
}

interface RunningTimerProps {
  mode: ImmersiveDisplayMode
  /** Only the website Clock screen opts its main display into the GPU candidate. */
  websiteClockWebGL?: boolean
  compareLiveClockPicker?: boolean
  nativeBackgroundPanelRequest?: number
  consumeNativeBackgroundPanelRequest?: (request: number) => boolean
  timeDisplay: { hours: string; minutes: string; seconds: string }
  activeTimeDisplay: { hours: string; minutes: string; seconds: string }
  currentTime: CurrentTimeParts
  status: "running" | "paused" | "complete" | "clock"
  isFullscreen: boolean
  isAlerting: boolean
  fontSize: number
  movingBackgroundEnabled: boolean
  keepTimerScreenAwake: boolean
  clockRotationEnabled: boolean
  clockRotationRange: number
  clockRotationDuration: number
  clockForwardGlowEnabled: boolean
  clockForwardGlowStrength: number
  clockForwardGlowLength: number
  clockForwardGlowBlur: number
  showTimerSeconds: boolean
  showCurrentTimeSeconds: boolean
  timeFormat: ChimerSettings["timeFormat"]
  primaryFontColor: string
  secondaryFontColor: string
  clockModeFontColor: string
  clockFontFamily: ChimerSettings["clockFontFamily"]
  clockStrokeEnabled: boolean
  clockStrokeColor: string
  clockStrokeWidth: number
  clockShadowEnabled: boolean
  clockShadowColor: string
  clockShadowStrength: number
  clockShadowDirection: number
  clockShadowDistance: number
  clockShadowFeather: number
  clockGlowEnabled: boolean
  clockGlowColor: string
  clockGlowStrength: number
  sparklesMaxSize: number
  sparklesMinSize: number
  sparklesParticleDensity: number
  sparklesSpeed: number
  gradientAnimationSpeed: number
  gradientAnimationSize: number
  massageLabGradientOpacity: number
  massageLabStarsSpeed: number
  massageLabStarsDensity: number
  massageLabStarsParallax: number
  massageLabHoleLineCount: number
  massageLabHoleDiscCount: number
  massageLabLightSpeedWarpSpeed: number
  massageLabLightSpeedParticleCount: number
  massageLabLightSpeedIntensity: number
  massageLabLightSpeedRadius: number
  massageLabLightSpeedCylinderLength: number
  massageLabElectricMistSpeed: number
  massageLabElectricMistDetail: number
  massageLabElectricMistDistortion: number
  massageLabElectricMistBrightness: number
  massageLabAstralFlowSpeed: number
  massageLabAstralFlowFlowMin: number
  massageLabAstralFlowFlowMax: number
  massageLabDeepSpaceNebulaSpeed: number
  massageLabGridBloomSpeed: number
  massageLabGridBloomGridScale: number
  massageLabGridBloomRotationSpeed: number
  massageLabGridBloomFadeFalloff: number
  massageLabGridBloomDistortionAmount: number
  massageLabGridBloomFlowSpeedX: number
  massageLabGridBloomFlowSpeedY: number
  massageLabChromeFlowFlowSpeed: number
  massageLabChromeFlowTimeScale: number
  massageLabWaveCurrentSpeedX: number
  massageLabWaveCurrentSpeedY: number
  massageLabWaveCurrentAmplitude: number
  massageLabFerrofluidSpeed: number
  massageLabFerrofluidScale: number
  massageLabFerrofluidTurbulence: number
  massageLabFerrofluidFluidity: number
  massageLabFerrofluidRimWidth: number
  massageLabFerrofluidSharpness: number
  massageLabFerrofluidShimmer: number
  massageLabFerrofluidGlow: number
  massageLabFerrofluidFlowDirection: ChimerSettings["massageLabFerrofluidFlowDirection"]
  massageLabFerrofluidOpacity: number
  massageLabLightfallSpeed: number
  massageLabLightfallStreakCount: number
  massageLabLightfallStreakWidth: number
  massageLabLightfallStreakLength: number
  massageLabLightfallGlow: number
  massageLabLightfallDensity: number
  massageLabLightfallTwinkle: number
  massageLabLightfallZoom: number
  massageLabLightfallBackgroundGlow: number
  massageLabLightfallOpacity: number
  massageLabLightfallCursorEnabled: boolean
  massageLabLightfallCursorStrength: number
  massageLabLightfallCursorRadius: number
  massageLabLightfallCursorDampening: number
  massageLabLiquidEtherCursorEnabled: boolean
  massageLabLiquidEtherMouseForce: number
  massageLabLiquidEtherCursorSize: number
  massageLabLiquidEtherIsViscous: boolean
  massageLabLiquidEtherViscous: number
  massageLabLiquidEtherIterationsViscous: number
  massageLabLiquidEtherIterationsPoisson: number
  massageLabLiquidEtherDt: number
  massageLabLiquidEtherBfecc: boolean
  massageLabLiquidEtherResolution: number
  massageLabLiquidEtherIsBounce: boolean
  massageLabLiquidEtherAutoDemo: boolean
  massageLabLiquidEtherAutoSpeed: number
  massageLabLiquidEtherAutoIntensity: number
  massageLabLiquidEtherAutoResumeDelay: number
  massageLabLiquidEtherAutoRampDuration: number
  massageLabLiquidEtherOpacity: number
  massageLabPrismHeight: number
  massageLabPrismBaseWidth: number
  massageLabPrismAnimationType: MassageLabPrismAnimationType
  massageLabPrismGlow: number
  massageLabPrismOffsetX: number
  massageLabPrismOffsetY: number
  massageLabPrismNoise: number
  massageLabPrismTransparent: boolean
  massageLabPrismScale: number
  massageLabPrismHueShift: number
  massageLabPrismColorFrequency: number
  massageLabPrismHoverStrength: number
  massageLabPrismInertia: number
  massageLabPrismBloom: number
  massageLabPrismTimeScale: number
  massageLabDarkVeilHueShift: number
  massageLabDarkVeilNoiseIntensity: number
  massageLabDarkVeilScanlineIntensity: number
  massageLabDarkVeilSpeed: number
  massageLabDarkVeilScanlineFrequency: number
  massageLabDarkVeilWarpAmount: number
  massageLabDarkVeilResolutionScale: number
  massageLabLightPillarIntensity: number
  massageLabLightPillarRotationSpeed: number
  massageLabLightPillarInteractive: boolean
  massageLabLightPillarGlowAmount: number
  massageLabLightPillarWidth: number
  massageLabLightPillarHeight: number
  massageLabLightPillarNoiseIntensity: number
  massageLabLightPillarBlendMode: MassageLabLightPillarBlendMode
  massageLabLightPillarRotation: number
  massageLabLightPillarQuality: MassageLabLightPillarQuality
  massageLabSilkSpeed: number
  massageLabSilkScale: number
  massageLabSilkNoiseIntensity: number
  massageLabSilkRotation: number
  massageLabFloatingLinesEnableTop: boolean
  massageLabFloatingLinesEnableMiddle: boolean
  massageLabFloatingLinesEnableBottom: boolean
  massageLabFloatingLinesTopLineCount: number
  massageLabFloatingLinesMiddleLineCount: number
  massageLabFloatingLinesBottomLineCount: number
  massageLabFloatingLinesTopLineDistance: number
  massageLabFloatingLinesMiddleLineDistance: number
  massageLabFloatingLinesBottomLineDistance: number
  massageLabFloatingLinesTopWaveX: number
  massageLabFloatingLinesTopWaveY: number
  massageLabFloatingLinesTopWaveRotate: number
  massageLabFloatingLinesMiddleWaveX: number
  massageLabFloatingLinesMiddleWaveY: number
  massageLabFloatingLinesMiddleWaveRotate: number
  massageLabFloatingLinesBottomWaveX: number
  massageLabFloatingLinesBottomWaveY: number
  massageLabFloatingLinesBottomWaveRotate: number
  massageLabFloatingLinesAnimationSpeed: number
  massageLabFloatingLinesInteractive: boolean
  massageLabFloatingLinesBendRadius: number
  massageLabFloatingLinesBendStrength: number
  massageLabFloatingLinesMouseDamping: number
  massageLabFloatingLinesParallax: boolean
  massageLabFloatingLinesParallaxStrength: number
  massageLabFloatingLinesBlendMode: MassageLabFloatingLinesBlendMode
  massageLabSideRaysSpeed: number
  massageLabSideRaysIntensity: number
  massageLabSideRaysSpread: number
  massageLabSideRaysOrigin: MassageLabSideRaysOrigin
  massageLabSideRaysTilt: number
  massageLabSideRaysSaturation: number
  massageLabSideRaysBlend: number
  massageLabSideRaysFalloff: number
  massageLabSideRaysOpacity: number
  massageLabLightRaysOrigin: MassageLabLightRaysOrigin
  massageLabLightRaysSpeed: number
  massageLabLightRaysSpread: number
  massageLabLightRaysLength: number
  massageLabLightRaysPulsating: boolean
  massageLabLightRaysFadeDistance: number
  massageLabLightRaysSaturation: number
  massageLabLightRaysFollowMouse: boolean
  massageLabLightRaysMouseInfluence: number
  massageLabLightRaysNoiseAmount: number
  massageLabLightRaysDistortion: number
  massageLabPixelBlastVariant: MassageLabPixelBlastVariant
  massageLabPixelBlastPixelSize: number
  massageLabPixelBlastAntialias: boolean
  massageLabPixelBlastPatternScale: number
  massageLabPixelBlastPatternDensity: number
  massageLabPixelBlastLiquid: boolean
  massageLabPixelBlastLiquidStrength: number
  massageLabPixelBlastLiquidRadius: number
  massageLabPixelBlastPixelSizeJitter: number
  massageLabPixelBlastEnableRipples: boolean
  massageLabPixelBlastRippleIntensityScale: number
  massageLabPixelBlastRippleThickness: number
  massageLabPixelBlastRippleSpeed: number
  massageLabPixelBlastLiquidWobbleSpeed: number
  massageLabPixelBlastAutoPauseOffscreen: boolean
  massageLabPixelBlastSpeed: number
  massageLabPixelBlastTransparent: boolean
  massageLabPixelBlastEdgeFade: number
  massageLabPixelBlastNoiseAmount: number
  massageLabColorBendsRotation: number
  massageLabColorBendsSpeed: number
  massageLabColorBendsTransparent: boolean
  massageLabColorBendsAutoRotate: number
  massageLabColorBendsScale: number
  massageLabColorBendsFrequency: number
  massageLabColorBendsWarpStrength: number
  massageLabColorBendsInteractive: boolean
  massageLabColorBendsMouseInfluence: number
  massageLabColorBendsParallax: number
  massageLabColorBendsNoise: number
  massageLabColorBendsIterations: number
  massageLabColorBendsIntensity: number
  massageLabColorBendsBandWidth: number
  massageLabEvilEyeIntensity: number
  massageLabEvilEyePupilSize: number
  massageLabEvilEyeIrisWidth: number
  massageLabEvilEyeGlowIntensity: number
  massageLabEvilEyeScale: number
  massageLabEvilEyeNoiseScale: number
  massageLabEvilEyePupilFollow: number
  massageLabEvilEyeFlameSpeed: number
  massageLabEvilEyeInteractive: boolean
  massageLabLineWavesSpeed: number
  massageLabLineWavesInnerLineCount: number
  massageLabLineWavesOuterLineCount: number
  massageLabLineWavesWarpIntensity: number
  massageLabLineWavesRotation: number
  massageLabLineWavesEdgeFadeWidth: number
  massageLabLineWavesColorCycleSpeed: number
  massageLabLineWavesBrightness: number
  massageLabLineWavesEnableMouseInteraction: boolean
  massageLabLineWavesMouseInfluence: number
  massageLabRadarSpeed: number
  massageLabRadarScale: number
  massageLabRadarRingCount: number
  massageLabRadarSpokeCount: number
  massageLabRadarRingThickness: number
  massageLabRadarSpokeThickness: number
  massageLabRadarSweepSpeed: number
  massageLabRadarSweepWidth: number
  massageLabRadarSweepLobes: number
  massageLabRadarFalloff: number
  massageLabRadarBrightness: number
  massageLabRadarEnableMouseInteraction: boolean
  massageLabRadarMouseInfluence: number
  massageLabSoftAuroraSpeed: number
  massageLabSoftAuroraScale: number
  massageLabSoftAuroraBrightness: number
  massageLabSoftAuroraNoiseFrequency: number
  massageLabSoftAuroraNoiseAmplitude: number
  massageLabSoftAuroraBandHeight: number
  massageLabSoftAuroraBandSpread: number
  massageLabSoftAuroraOctaveDecay: number
  massageLabSoftAuroraLayerOffset: number
  massageLabSoftAuroraColorSpeed: number
  massageLabSoftAuroraEnableMouseInteraction: boolean
  massageLabSoftAuroraMouseInfluence: number
  massageLabPlasmaSpeed: number
  massageLabPlasmaDirection: MassageLabPlasmaDirection
  massageLabPlasmaScale: number
  massageLabPlasmaOpacity: number
  massageLabPlasmaMouseInteractive: boolean
  massageLabPlasmaWaveXOffset: number
  massageLabPlasmaWaveYOffset: number
  massageLabPlasmaWaveRotationDeg: number
  massageLabPlasmaWaveFocalLength: number
  massageLabPlasmaWaveSpeedOne: number
  massageLabPlasmaWaveSpeedTwo: number
  massageLabPlasmaWaveDirectionTwo: 1 | -1
  massageLabPlasmaWaveBendOne: number
  massageLabPlasmaWaveBendTwo: number
  massageLabParticlesCount: number
  massageLabParticlesSpread: number
  massageLabParticlesSpeed: number
  massageLabParticlesMoveOnHover: boolean
  massageLabParticlesHoverFactor: number
  massageLabParticlesAlpha: boolean
  massageLabParticlesBaseSize: number
  massageLabParticlesSizeRandomness: number
  massageLabParticlesCameraDistance: number
  massageLabParticlesDisableRotation: boolean
  massageLabParticlesPixelRatio: number
  massageLabGradientBlindsAngle: number
  massageLabGradientBlindsNoise: number
  massageLabGradientBlindsBlindCount: number
  massageLabGradientBlindsBlindMinWidth: number
  massageLabGradientBlindsMouseDampening: number
  massageLabGradientBlindsMirror: boolean
  massageLabGradientBlindsSpotlightRadius: number
  massageLabGradientBlindsSpotlightSoftness: number
  massageLabGradientBlindsSpotlightOpacity: number
  massageLabGradientBlindsDistort: number
  massageLabGradientBlindsShineDirection: MassageLabGradientBlindsShineDirection
  massageLabGradientBlindsBlendMode: MassageLabGradientBlindsBlendMode
  massageLabGradientBlindsDpr: number
  massageLabGradientBlindsEnableMouseInteraction: boolean
  massageLabGrainientTimeSpeed: number
  massageLabGrainientColorBalance: number
  massageLabGrainientWarpStrength: number
  massageLabGrainientWarpFrequency: number
  massageLabGrainientWarpSpeed: number
  massageLabGrainientWarpAmplitude: number
  massageLabGrainientBlendAngle: number
  massageLabGrainientBlendSoftness: number
  massageLabGrainientRotationAmount: number
  massageLabGrainientNoiseScale: number
  massageLabGrainientGrainAmount: number
  massageLabGrainientGrainScale: number
  massageLabGrainientGrainAnimated: boolean
  massageLabGrainientContrast: number
  massageLabGrainientGamma: number
  massageLabGrainientSaturation: number
  massageLabGrainientCenterX: number
  massageLabGrainientCenterY: number
  massageLabGrainientZoom: number
  massageLabGridScanSensitivity: number
  massageLabGridScanLineThickness: number
  massageLabGridScanScanOpacity: number
  massageLabGridScanGridScale: number
  massageLabGridScanLineStyle: MassageLabGridScanLineStyle
  massageLabGridScanLineJitter: number
  massageLabGridScanDirection: MassageLabGridScanDirection
  massageLabGridScanNoiseIntensity: number
  massageLabGridScanBloomOpacity: number
  massageLabGridScanScanGlow: number
  massageLabGridScanScanSoftness: number
  massageLabGridScanPhaseTaper: number
  massageLabGridScanScanDuration: number
  massageLabGridScanScanDelay: number
  massageLabGridScanEnablePointerInteraction: boolean
  massageLabGridScanScanOnClick: boolean
  massageLabBeamsBeamWidth: number
  massageLabBeamsBeamHeight: number
  massageLabBeamsBeamNumber: number
  massageLabBeamsSpeed: number
  massageLabBeamsNoiseIntensity: number
  massageLabBeamsScale: number
  massageLabBeamsRotation: number
  massageLabPixelSnowFlakeSize: number
  massageLabPixelSnowMinFlakeSize: number
  massageLabPixelSnowPixelResolution: number
  massageLabPixelSnowSpeed: number
  massageLabPixelSnowDepthFade: number
  massageLabPixelSnowFarPlane: number
  massageLabPixelSnowBrightness: number
  massageLabPixelSnowGamma: number
  massageLabPixelSnowDensity: number
  massageLabPixelSnowVariant: MassageLabPixelSnowVariant
  massageLabPixelSnowDirection: number
  massageLabLightningXOffset: number
  massageLabLightningSpeed: number
  massageLabLightningIntensity: number
  massageLabLightningSize: number
  massageLabPrismaticBurstIntensity: number
  massageLabPrismaticBurstSpeed: number
  massageLabPrismaticBurstAnimationType: MassageLabPrismaticBurstAnimationType
  massageLabPrismaticBurstDistort: number
  massageLabPrismaticBurstOffsetX: number
  massageLabPrismaticBurstOffsetY: number
  massageLabPrismaticBurstHoverDampness: number
  massageLabPrismaticBurstRayCount: number
  massageLabPrismaticBurstMixBlendMode: MassageLabPrismaticBurstMixBlendMode
  massageLabGalaxyHueShift: number
  massageLabGalaxyFocalX: number
  massageLabGalaxyFocalY: number
  massageLabGalaxyRotationDeg: number
  massageLabGalaxyStarSpeed: number
  massageLabGalaxyDensity: number
  massageLabGalaxySpeed: number
  massageLabGalaxyMouseInteraction: boolean
  massageLabGalaxyGlowIntensity: number
  massageLabGalaxySaturation: number
  massageLabGalaxyMouseRepulsion: boolean
  massageLabGalaxyRepulsionStrength: number
  massageLabGalaxyTwinkleIntensity: number
  massageLabGalaxyRotationSpeed: number
  massageLabGalaxyAutoCenterRepulsion: number
  massageLabGalaxyTransparent: boolean
  massageLabDitherWaveSpeed: number
  massageLabDitherWaveFrequency: number
  massageLabDitherWaveAmplitude: number
  massageLabDitherColorNum: number
  massageLabDitherPixelSize: number
  massageLabDitherMouseInteraction: boolean
  massageLabDitherMouseRadius: number
  massageLabFaultyTerminalScale: number
  massageLabFaultyTerminalGridMulX: number
  massageLabFaultyTerminalGridMulY: number
  massageLabFaultyTerminalDigitSize: number
  massageLabFaultyTerminalTimeScale: number
  massageLabFaultyTerminalScanlineIntensity: number
  massageLabFaultyTerminalGlitchAmount: number
  massageLabFaultyTerminalFlickerAmount: number
  massageLabFaultyTerminalNoiseAmp: number
  massageLabFaultyTerminalChromaticAberration: number
  massageLabFaultyTerminalDither: number
  massageLabFaultyTerminalCurvature: number
  massageLabFaultyTerminalMouseReact: boolean
  massageLabFaultyTerminalMouseStrength: number
  massageLabFaultyTerminalPageLoadAnimation: boolean
  massageLabFaultyTerminalBrightness: number
  massageLabRippleGridRippleIntensity: number
  massageLabRippleGridGridSize: number
  massageLabRippleGridGridThickness: number
  massageLabRippleGridFadeDistance: number
  massageLabRippleGridVignetteStrength: number
  massageLabRippleGridGlowIntensity: number
  massageLabRippleGridOpacity: number
  massageLabRippleGridGridRotation: number
  massageLabRippleGridMouseInteraction: boolean
  massageLabRippleGridMouseInteractionRadius: number
  massageLabDotFieldDotRadius: number
  massageLabDotFieldDotSpacing: number
  massageLabDotFieldCursorRadius: number
  massageLabDotFieldCursorForce: number
  massageLabDotFieldBulgeOnly: boolean
  massageLabDotFieldBulgeStrength: number
  massageLabDotFieldGlowRadius: number
  massageLabDotFieldSparkle: boolean
  massageLabDotFieldWaveAmplitude: number
  massageLabDotFieldCursorInteraction: boolean
  massageLabDotGridDotSize: number
  massageLabDotGridGap: number
  massageLabDotGridProximity: number
  massageLabDotGridSpeedTrigger: number
  massageLabDotGridShockRadius: number
  massageLabDotGridShockStrength: number
  massageLabDotGridMaxSpeed: number
  massageLabDotGridResistance: number
  massageLabDotGridReturnDuration: number
  massageLabDotGridCursorInteraction: boolean
  massageLabDotGridSimulateCursorInteraction: boolean
  massageLabDotGridSimulationSpeed: number
  massageLabDotGridClickShock: boolean
  massageLabThreadsAmplitude: number
  massageLabThreadsDistance: number
  massageLabThreadsEnableMouseInteraction: boolean
  massageLabIridescenceSpeed: number
  massageLabIridescenceAmplitude: number
  massageLabIridescenceMouseReact: boolean
  massageLabWavesTransparentBackground: boolean
  massageLabWavesSpeedX: number
  massageLabWavesSpeedY: number
  massageLabWavesAmplitudeX: number
  massageLabWavesAmplitudeY: number
  massageLabWavesGapX: number
  massageLabWavesGapY: number
  massageLabWavesFriction: number
  massageLabWavesTension: number
  massageLabWavesMaxCursorMove: number
  massageLabWavesCursorInteraction: boolean
  massageLabGridDistortionGrid: number
  massageLabGridDistortionMouse: number
  massageLabGridDistortionStrength: number
  massageLabGridDistortionRelaxation: number
  massageLabGridDistortionCursorInteraction: boolean
  massageLabGridDistortionSimulateCursorInteraction: boolean
  massageLabGridDistortionSimulationSpeed: number
  massageLabOrbHoverIntensity: number
  massageLabOrbRotateOnHover: boolean
  massageLabOrbForceHoverState: boolean
  massageLabOrbCursorInteraction: boolean
  massageLabLetterGlitchGlitchSpeed: number
  massageLabLetterGlitchCenterVignette: boolean
  massageLabLetterGlitchOuterVignette: boolean
  massageLabLetterGlitchSmooth: boolean
  massageLabLetterGlitchCharacters: string
  massageLabGridMotionMaxMoveAmount: number
  massageLabGridMotionBaseDuration: number
  massageLabGridMotionCursorInteraction: boolean
  massageLabGridMotionMantras: string[]
  massageLabShapeGridDirection: ChimerSettings["massageLabShapeGridDirection"]
  massageLabShapeGridSpeed: number
  massageLabShapeGridSquareSize: number
  massageLabShapeGridShape: ChimerSettings["massageLabShapeGridShape"]
  massageLabShapeGridHoverTrailAmount: number
  massageLabShapeGridCursorInteraction: boolean
  massageLabLiquidChromeSpeed: number
  massageLabLiquidChromeAmplitude: number
  massageLabLiquidChromeFrequencyX: number
  massageLabLiquidChromeFrequencyY: number
  massageLabLiquidChromeInteractive: boolean
  massageLabBalatroSpinRotation: number
  massageLabBalatroSpinSpeed: number
  massageLabBalatroOffsetX: number
  massageLabBalatroOffsetY: number
  massageLabBalatroContrast: number
  massageLabBalatroLighting: number
  massageLabBalatroSpinAmount: number
  massageLabBalatroPixelFilter: number
  massageLabBalatroSpinEase: number
  massageLabBalatroIsRotate: boolean
  massageLabBalatroMouseInteraction: boolean
  massageLabNovatrixSpeed: number
  massageLabNovatrixAmplitude: number
  massageLabMatrixRainSpeed: number
  massageLabMatrixRainFontSize: number
  massageLabPhotonBeamLineCount: number
  massageLabPhotonBeamSpreadHeight: number
  massageLabPhotonBeamSpreadDepth: number
  massageLabPhotonBeamCurveLength: number
  massageLabPhotonBeamStraightLength: number
  massageLabPhotonBeamCurvePower: number
  massageLabPhotonBeamWaveSpeed: number
  massageLabPhotonBeamWaveHeight: number
  massageLabPhotonBeamLineOpacity: number
  massageLabPhotonBeamSignalCount: number
  massageLabPhotonBeamSpeedGlobal: number
  massageLabPhotonBeamTrailLength: number
  massageLabPhotonBeamBloomStrength: number
  massageLabPhotonBeamBloomRadius: number
  massageLab3DGlobeViewStyle: ChimerSettings["massageLab3DGlobeViewStyle"]
  massageLab3DGlobeGraphicMapSamples: number
  massageLab3DGlobeAutoRotateSpeed: number
  massageLab3DGlobeReverseSpin: boolean
  massageLab3DGlobeScale: number
  massageLab3DGlobeBumpScale: number
  massageLab3DGlobeAmbientIntensity: number
  massageLab3DGlobePointLightIntensity: number
  massageLab3DGlobeLightingMode: "manual" | "sun"
  massageLab3DGlobeEnablePan: boolean
  massageLab3DGlobePanX: number
  massageLab3DGlobePanY: number
  massageLab3DGlobeShowTilt: boolean
  massageLab3DGlobeShowAtmosphere: boolean
  massageLab3DGlobeAtmosphereIntensity: number
  massageLab3DGlobeAtmosphereBlur: number
  massageLab3DGlobeShowWireframe: boolean
  massageLab3DGlobeMarkerEnabled: boolean
  massageLab3DGlobeMarkerLat: number
  massageLab3DGlobeMarkerLng: number
  massageLab3DGlobeMarkerLabel: string
  massageLab3DGlobeMarkerIcon: "pin" | "person" | "heart" | "star" | "home"
  massageLab3DGlobeMarkerSize: number
  massageLabRetroGridAngle: number
  massageLabRetroGridCellSize: number
  massageLabRetroGridOpacity: number
  massageLabAerialRaysCount: number
  massageLabAerialRaysBlur: number
  massageLabAerialRaysSpeed: number
  massageLabAerialRaysLength: number
  massageLabAerialRaysOpacity: number
  massageLabSynthesisSpeed: number
  massageLabSynthesisComplexity: number
  massageLabSynthesisScale: number
  massageLabSynthesisDistortion: number
  massageLabSynthesisGlowIntensity: number
  massageLabSynthesisFlowFrequency: number
  massageLabAuroraSpeed: number
  massageLabAuroraIntensity: number
  massageLabAuroraBlur: number
  massageLabAuroraReach: number
  massageLabDottedGlowSpeed: number
  massageLabDottedGlowDotSize: number
  massageLabDottedGlowDotSpacing: number
  massageLabDottedGlowOpacity: number
  massageLabDottedGlowGlowStrength: number
  massageLabBubbleSpeed: number
  massageLabBubbleIntensity: number
  massageLabBubbleSize: number
  massageLabBubbleBlur: number
  massageLabBubbleBlendStrength: number
  massageLabBackgroundBeamsSpeed: number
  massageLabBackgroundBeamsIntensity: number
  massageLabBackgroundBeamsBeamWidth: number
  massageLabBackgroundBeamsGlowStrength: number
  massageLabCollisionBeamsSpeed: number
  massageLabCollisionBeamsIntensity: number
  massageLabCollisionBeamsBeamWidth: number
  massageLabCollisionBeamsBurstSize: number
  massageLabGlowingStarsSpeed: number
  massageLabGlowingStarsIntensity: number
  massageLabGlowingStarsActiveStars: number
  massageLabGlowingStarsStarSize: number
  massageLabGlowingStarsGlowStrength: number
  massageLabMeteorsSpeed: number
  massageLabMeteorsIntensity: number
  massageLabMeteorsCount: number
  massageLabMeteorsSize: number
  massageLabMeteorsTailLength: number
  backgroundLinesDuration: number
  backgroundLinesIntensity: number
  backgroundLinesCount: number
  backgroundLinesWidth: number
  backgroundLinesGlowStrength: number
  shootingStarsDensity: number
  shootingStarsTwinkle: boolean
  shootingStarsTwinkleSpeed: number
  shootingStarsShootingSpeed: number
  shootingStarsFrequency: number
  canvasRevealDotsDotSize: number
  canvasRevealDotsDotSpacing: number
  canvasRevealDotsOpacity: number
  canvasRevealDotsAnimationSpeed: number
  canvasRevealDotsShowGradient: boolean
  spotlightOpacity: number
  spotlightWidth: number
  spotlightHeight: number
  spotlightSmallWidth: number
  spotlightTranslateY: number
  spotlightDuration: number
  spotlightXOffset: number
  lampGlowOpacity: number
  lampBeamWidth: number
  lampGlowWidth: number
  lampVerticalOffset: number
  lampPulseSpeed: number
  vortexBaseHue: number
  vortexParticleCount: number
  vortexRangeY: number
  vortexBaseSpeed: number
  vortexRangeSpeed: number
  vortexBaseRadius: number
  vortexRangeRadius: number
  wavyWaveWidth: number
  wavyBlur: number
  wavySpeed: "slow" | "fast"
  wavyWaveOpacity: number
  auroraBarsBarCount: number
  auroraBarsSpeed: number
  auroraBarsBlur: number
  auroraBarsGap: number
  auroraBarsMaxHeightRatio: number
  auroraBarsMinHeightRatio: number
  pixelLiquidPixelSize: number
  pixelLiquidDetail: ChimerSettings["pixelLiquidDetail"]
  pixelLiquidMotionSpeed: number
  tileGridTileSize: number
  tileGridJointSize: number
  tileGridChangeFrequency: number
  tileGridActivePercent: number
  tileGridOpacity: number
  hexGridHexSize: number
  hexGridJointSize: number
  hexGridChangeFrequency: number
  hexGridActivePercent: number
  hexGridOpacity: number
  committedSettings: ChimerSettings
  backgroundVisualPreferences: ChimerSettings["backgroundVisualPreferences"]
  backgroundPreferenceSyncStatus: "local" | "pending" | "stale" | "synced"
  backgroundAccess: BackgroundAccessSnapshot
  activeIntervalMinutes: number | null
  onPause: () => void
  onFullscreen: () => void
  onSettingsChange: (
    settings: Partial<ChimerSettings>,
    accessOverride?: BackgroundAccessSnapshot,
  ) => void
  onFontSizeChange: (fontSize: number) => void
  onAdjustActiveRemainingMinutes: (deltaMinutes: number) => void
  onSetActiveRemainingDuration: (hours: number, minutes: number) => void
  onSetActiveIntervalMinutes: (minutes: number) => void
  onVisualDraftPreviewChange: (properties: Partial<ChimerSettings> | null) => void
  onApplyBackgroundVisualPreferences: (commit: { visualBackgroundId: BackgroundId; sourceVisualBackgroundId?: BackgroundId; backgroundId?: BackgroundId; backgroundVisualPreferences: ChimerSettings["backgroundVisualPreferences"]; properties: Partial<ChimerSettings>; accessOverride?: BackgroundAccessSnapshot; activateBackground?: boolean }) => void
  onRetryBackgroundVisualPreferences: () => void
  hapticsEnabled: boolean
}

export function RunningTimer({
  mode,
  websiteClockWebGL = false,
  compareLiveClockPicker = false,
  nativeBackgroundPanelRequest,
  consumeNativeBackgroundPanelRequest,
  timeDisplay,
  activeTimeDisplay,
  currentTime,
  status,
  isFullscreen,
  isAlerting,
  fontSize,
  movingBackgroundEnabled,
  keepTimerScreenAwake,
  clockRotationEnabled,
  clockRotationRange,
  clockRotationDuration,
  clockForwardGlowEnabled,
  clockForwardGlowStrength,
  clockForwardGlowLength,
  clockForwardGlowBlur,
  showTimerSeconds,
  showCurrentTimeSeconds,
  timeFormat,
  primaryFontColor,
  secondaryFontColor,
  clockModeFontColor,
  clockFontFamily,
  clockStrokeEnabled,
  clockStrokeColor,
  clockStrokeWidth,
  clockShadowEnabled,
  clockShadowColor,
  clockShadowStrength,
  clockShadowDirection,
  clockShadowDistance,
  clockShadowFeather,
  clockGlowEnabled,
  clockGlowColor,
  clockGlowStrength,
  sparklesMaxSize,
  sparklesMinSize,
  sparklesParticleDensity,
  sparklesSpeed,
  gradientAnimationSpeed,
  gradientAnimationSize,
  massageLabGradientOpacity,
  massageLabStarsSpeed,
  massageLabStarsDensity,
  massageLabStarsParallax,
  massageLabHoleLineCount,
  massageLabHoleDiscCount,
  massageLabLightSpeedWarpSpeed,
  massageLabLightSpeedParticleCount,
  massageLabLightSpeedIntensity,
  massageLabLightSpeedRadius,
  massageLabLightSpeedCylinderLength,
  massageLabElectricMistSpeed,
  massageLabElectricMistDetail,
  massageLabElectricMistDistortion,
  massageLabElectricMistBrightness,
  massageLabAstralFlowSpeed,
  massageLabAstralFlowFlowMin,
  massageLabAstralFlowFlowMax,
  massageLabDeepSpaceNebulaSpeed,
  massageLabGridBloomSpeed,
  massageLabGridBloomGridScale,
  massageLabGridBloomRotationSpeed,
  massageLabGridBloomFadeFalloff,
  massageLabGridBloomDistortionAmount,
  massageLabGridBloomFlowSpeedX,
  massageLabGridBloomFlowSpeedY,
  massageLabChromeFlowFlowSpeed,
  massageLabChromeFlowTimeScale,
  massageLabWaveCurrentSpeedX,
  massageLabWaveCurrentSpeedY,
  massageLabWaveCurrentAmplitude,
  massageLabFerrofluidSpeed,
  massageLabFerrofluidScale,
  massageLabFerrofluidTurbulence,
  massageLabFerrofluidFluidity,
  massageLabFerrofluidRimWidth,
  massageLabFerrofluidSharpness,
  massageLabFerrofluidShimmer,
  massageLabFerrofluidGlow,
  massageLabFerrofluidFlowDirection,
  massageLabFerrofluidOpacity,
  massageLabLightfallSpeed,
  massageLabLightfallStreakCount,
  massageLabLightfallStreakWidth,
  massageLabLightfallStreakLength,
  massageLabLightfallGlow,
  massageLabLightfallDensity,
  massageLabLightfallTwinkle,
  massageLabLightfallZoom,
  massageLabLightfallBackgroundGlow,
  massageLabLightfallOpacity,
  massageLabLightfallCursorEnabled,
  massageLabLightfallCursorStrength,
  massageLabLightfallCursorRadius,
  massageLabLightfallCursorDampening,
  massageLabLiquidEtherCursorEnabled,
  massageLabLiquidEtherMouseForce,
  massageLabLiquidEtherCursorSize,
  massageLabLiquidEtherIsViscous,
  massageLabLiquidEtherViscous,
  massageLabLiquidEtherIterationsViscous,
  massageLabLiquidEtherIterationsPoisson,
  massageLabLiquidEtherDt,
  massageLabLiquidEtherBfecc,
  massageLabLiquidEtherResolution,
  massageLabLiquidEtherIsBounce,
  massageLabLiquidEtherAutoDemo,
  massageLabLiquidEtherAutoSpeed,
  massageLabLiquidEtherAutoIntensity,
  massageLabLiquidEtherAutoResumeDelay,
  massageLabLiquidEtherAutoRampDuration,
  massageLabLiquidEtherOpacity,
  massageLabPrismHeight,
  massageLabPrismBaseWidth,
  massageLabPrismAnimationType,
  massageLabPrismGlow,
  massageLabPrismOffsetX,
  massageLabPrismOffsetY,
  massageLabPrismNoise,
  massageLabPrismTransparent,
  massageLabPrismScale,
  massageLabPrismHueShift,
  massageLabPrismColorFrequency,
  massageLabPrismHoverStrength,
  massageLabPrismInertia,
  massageLabPrismBloom,
  massageLabPrismTimeScale,
  massageLabDarkVeilHueShift,
  massageLabDarkVeilNoiseIntensity,
  massageLabDarkVeilScanlineIntensity,
  massageLabDarkVeilSpeed,
  massageLabDarkVeilScanlineFrequency,
  massageLabDarkVeilWarpAmount,
  massageLabDarkVeilResolutionScale,
  massageLabLightPillarIntensity,
  massageLabLightPillarRotationSpeed,
  massageLabLightPillarInteractive,
  massageLabLightPillarGlowAmount,
  massageLabLightPillarWidth,
  massageLabLightPillarHeight,
  massageLabLightPillarNoiseIntensity,
  massageLabLightPillarBlendMode,
  massageLabLightPillarRotation,
  massageLabLightPillarQuality,
  massageLabSilkSpeed,
  massageLabSilkScale,
  massageLabSilkNoiseIntensity,
  massageLabSilkRotation,
  massageLabFloatingLinesEnableTop,
  massageLabFloatingLinesEnableMiddle,
  massageLabFloatingLinesEnableBottom,
  massageLabFloatingLinesTopLineCount,
  massageLabFloatingLinesMiddleLineCount,
  massageLabFloatingLinesBottomLineCount,
  massageLabFloatingLinesTopLineDistance,
  massageLabFloatingLinesMiddleLineDistance,
  massageLabFloatingLinesBottomLineDistance,
  massageLabFloatingLinesTopWaveX,
  massageLabFloatingLinesTopWaveY,
  massageLabFloatingLinesTopWaveRotate,
  massageLabFloatingLinesMiddleWaveX,
  massageLabFloatingLinesMiddleWaveY,
  massageLabFloatingLinesMiddleWaveRotate,
  massageLabFloatingLinesBottomWaveX,
  massageLabFloatingLinesBottomWaveY,
  massageLabFloatingLinesBottomWaveRotate,
  massageLabFloatingLinesAnimationSpeed,
  massageLabFloatingLinesInteractive,
  massageLabFloatingLinesBendRadius,
  massageLabFloatingLinesBendStrength,
  massageLabFloatingLinesMouseDamping,
  massageLabFloatingLinesParallax,
  massageLabFloatingLinesParallaxStrength,
  massageLabFloatingLinesBlendMode,
  massageLabSideRaysSpeed,
  massageLabSideRaysIntensity,
  massageLabSideRaysSpread,
  massageLabSideRaysOrigin,
  massageLabSideRaysTilt,
  massageLabSideRaysSaturation,
  massageLabSideRaysBlend,
  massageLabSideRaysFalloff,
  massageLabSideRaysOpacity,
  massageLabLightRaysOrigin,
  massageLabLightRaysSpeed,
  massageLabLightRaysSpread,
  massageLabLightRaysLength,
  massageLabLightRaysPulsating,
  massageLabLightRaysFadeDistance,
  massageLabLightRaysSaturation,
  massageLabLightRaysFollowMouse,
  massageLabLightRaysMouseInfluence,
  massageLabLightRaysNoiseAmount,
  massageLabLightRaysDistortion,
  massageLabPixelBlastVariant,
  massageLabPixelBlastPixelSize,
  massageLabPixelBlastAntialias,
  massageLabPixelBlastPatternScale,
  massageLabPixelBlastPatternDensity,
  massageLabPixelBlastLiquid,
  massageLabPixelBlastLiquidStrength,
  massageLabPixelBlastLiquidRadius,
  massageLabPixelBlastPixelSizeJitter,
  massageLabPixelBlastEnableRipples,
  massageLabPixelBlastRippleIntensityScale,
  massageLabPixelBlastRippleThickness,
  massageLabPixelBlastRippleSpeed,
  massageLabPixelBlastLiquidWobbleSpeed,
  massageLabPixelBlastAutoPauseOffscreen,
  massageLabPixelBlastSpeed,
  massageLabPixelBlastTransparent,
  massageLabPixelBlastEdgeFade,
  massageLabPixelBlastNoiseAmount,
  massageLabColorBendsRotation,
  massageLabColorBendsSpeed,
  massageLabColorBendsTransparent,
  massageLabColorBendsAutoRotate,
  massageLabColorBendsScale,
  massageLabColorBendsFrequency,
  massageLabColorBendsWarpStrength,
  massageLabColorBendsInteractive,
  massageLabColorBendsMouseInfluence,
  massageLabColorBendsParallax,
  massageLabColorBendsNoise,
  massageLabColorBendsIterations,
  massageLabColorBendsIntensity,
  massageLabColorBendsBandWidth,
  massageLabEvilEyeIntensity,
  massageLabEvilEyePupilSize,
  massageLabEvilEyeIrisWidth,
  massageLabEvilEyeGlowIntensity,
  massageLabEvilEyeScale,
  massageLabEvilEyeNoiseScale,
  massageLabEvilEyePupilFollow,
  massageLabEvilEyeFlameSpeed,
  massageLabEvilEyeInteractive,
  massageLabLineWavesSpeed,
  massageLabLineWavesInnerLineCount,
  massageLabLineWavesOuterLineCount,
  massageLabLineWavesWarpIntensity,
  massageLabLineWavesRotation,
  massageLabLineWavesEdgeFadeWidth,
  massageLabLineWavesColorCycleSpeed,
  massageLabLineWavesBrightness,
  massageLabLineWavesEnableMouseInteraction,
  massageLabLineWavesMouseInfluence,
  massageLabRadarSpeed,
  massageLabRadarScale,
  massageLabRadarRingCount,
  massageLabRadarSpokeCount,
  massageLabRadarRingThickness,
  massageLabRadarSpokeThickness,
  massageLabRadarSweepSpeed,
  massageLabRadarSweepWidth,
  massageLabRadarSweepLobes,
  massageLabRadarFalloff,
  massageLabRadarBrightness,
  massageLabRadarEnableMouseInteraction,
  massageLabRadarMouseInfluence,
  massageLabSoftAuroraSpeed,
  massageLabSoftAuroraScale,
  massageLabSoftAuroraBrightness,
  massageLabSoftAuroraNoiseFrequency,
  massageLabSoftAuroraNoiseAmplitude,
  massageLabSoftAuroraBandHeight,
  massageLabSoftAuroraBandSpread,
  massageLabSoftAuroraOctaveDecay,
  massageLabSoftAuroraLayerOffset,
  massageLabSoftAuroraColorSpeed,
  massageLabSoftAuroraEnableMouseInteraction,
  massageLabSoftAuroraMouseInfluence,
  massageLabPlasmaSpeed,
  massageLabPlasmaDirection,
  massageLabPlasmaScale,
  massageLabPlasmaOpacity,
  massageLabPlasmaMouseInteractive,
  massageLabPlasmaWaveXOffset,
  massageLabPlasmaWaveYOffset,
  massageLabPlasmaWaveRotationDeg,
  massageLabPlasmaWaveFocalLength,
  massageLabPlasmaWaveSpeedOne,
  massageLabPlasmaWaveSpeedTwo,
  massageLabPlasmaWaveDirectionTwo,
  massageLabPlasmaWaveBendOne,
  massageLabPlasmaWaveBendTwo,
  massageLabParticlesCount,
  massageLabParticlesSpread,
  massageLabParticlesSpeed,
  massageLabParticlesMoveOnHover,
  massageLabParticlesHoverFactor,
  massageLabParticlesAlpha,
  massageLabParticlesBaseSize,
  massageLabParticlesSizeRandomness,
  massageLabParticlesCameraDistance,
  massageLabParticlesDisableRotation,
  massageLabParticlesPixelRatio,
  massageLabGradientBlindsAngle,
  massageLabGradientBlindsNoise,
  massageLabGradientBlindsBlindCount,
  massageLabGradientBlindsBlindMinWidth,
  massageLabGradientBlindsMouseDampening,
  massageLabGradientBlindsMirror,
  massageLabGradientBlindsSpotlightRadius,
  massageLabGradientBlindsSpotlightSoftness,
  massageLabGradientBlindsSpotlightOpacity,
  massageLabGradientBlindsDistort,
  massageLabGradientBlindsShineDirection,
  massageLabGradientBlindsBlendMode,
  massageLabGradientBlindsDpr,
  massageLabGradientBlindsEnableMouseInteraction,
  massageLabGrainientTimeSpeed,
  massageLabGrainientColorBalance,
  massageLabGrainientWarpStrength,
  massageLabGrainientWarpFrequency,
  massageLabGrainientWarpSpeed,
  massageLabGrainientWarpAmplitude,
  massageLabGrainientBlendAngle,
  massageLabGrainientBlendSoftness,
  massageLabGrainientRotationAmount,
  massageLabGrainientNoiseScale,
  massageLabGrainientGrainAmount,
  massageLabGrainientGrainScale,
  massageLabGrainientGrainAnimated,
  massageLabGrainientContrast,
  massageLabGrainientGamma,
  massageLabGrainientSaturation,
  massageLabGrainientCenterX,
  massageLabGrainientCenterY,
  massageLabGrainientZoom,
  massageLabGridScanSensitivity,
  massageLabGridScanLineThickness,
  massageLabGridScanScanOpacity,
  massageLabGridScanGridScale,
  massageLabGridScanLineStyle,
  massageLabGridScanLineJitter,
  massageLabGridScanDirection,
  massageLabGridScanNoiseIntensity,
  massageLabGridScanBloomOpacity,
  massageLabGridScanScanGlow,
  massageLabGridScanScanSoftness,
  massageLabGridScanPhaseTaper,
  massageLabGridScanScanDuration,
  massageLabGridScanScanDelay,
  massageLabGridScanEnablePointerInteraction,
  massageLabGridScanScanOnClick,
  massageLabBeamsBeamWidth,
  massageLabBeamsBeamHeight,
  massageLabBeamsBeamNumber,
  massageLabBeamsSpeed,
  massageLabBeamsNoiseIntensity,
  massageLabBeamsScale,
  massageLabBeamsRotation,
  massageLabPixelSnowFlakeSize,
  massageLabPixelSnowMinFlakeSize,
  massageLabPixelSnowPixelResolution,
  massageLabPixelSnowSpeed,
  massageLabPixelSnowDepthFade,
  massageLabPixelSnowFarPlane,
  massageLabPixelSnowBrightness,
  massageLabPixelSnowGamma,
  massageLabPixelSnowDensity,
  massageLabPixelSnowVariant,
  massageLabPixelSnowDirection,
  massageLabLightningXOffset,
  massageLabLightningSpeed,
  massageLabLightningIntensity,
  massageLabLightningSize,
  massageLabPrismaticBurstIntensity,
  massageLabPrismaticBurstSpeed,
  massageLabPrismaticBurstAnimationType,
  massageLabPrismaticBurstDistort,
  massageLabPrismaticBurstOffsetX,
  massageLabPrismaticBurstOffsetY,
  massageLabPrismaticBurstHoverDampness,
  massageLabPrismaticBurstRayCount,
  massageLabPrismaticBurstMixBlendMode,
  massageLabGalaxyHueShift,
  massageLabGalaxyFocalX,
  massageLabGalaxyFocalY,
  massageLabGalaxyRotationDeg,
  massageLabGalaxyStarSpeed,
  massageLabGalaxyDensity,
  massageLabGalaxySpeed,
  massageLabGalaxyMouseInteraction,
  massageLabGalaxyGlowIntensity,
  massageLabGalaxySaturation,
  massageLabGalaxyMouseRepulsion,
  massageLabGalaxyRepulsionStrength,
  massageLabGalaxyTwinkleIntensity,
  massageLabGalaxyRotationSpeed,
  massageLabGalaxyAutoCenterRepulsion,
  massageLabGalaxyTransparent,
  massageLabDitherWaveSpeed,
  massageLabDitherWaveFrequency,
  massageLabDitherWaveAmplitude,
  massageLabDitherColorNum,
  massageLabDitherPixelSize,
  massageLabDitherMouseInteraction,
  massageLabDitherMouseRadius,
  massageLabFaultyTerminalScale,
  massageLabFaultyTerminalGridMulX,
  massageLabFaultyTerminalGridMulY,
  massageLabFaultyTerminalDigitSize,
  massageLabFaultyTerminalTimeScale,
  massageLabFaultyTerminalScanlineIntensity,
  massageLabFaultyTerminalGlitchAmount,
  massageLabFaultyTerminalFlickerAmount,
  massageLabFaultyTerminalNoiseAmp,
  massageLabFaultyTerminalChromaticAberration,
  massageLabFaultyTerminalDither,
  massageLabFaultyTerminalCurvature,
  massageLabFaultyTerminalMouseReact,
  massageLabFaultyTerminalMouseStrength,
  massageLabFaultyTerminalPageLoadAnimation,
  massageLabFaultyTerminalBrightness,
  massageLabRippleGridRippleIntensity,
  massageLabRippleGridGridSize,
  massageLabRippleGridGridThickness,
  massageLabRippleGridFadeDistance,
  massageLabRippleGridVignetteStrength,
  massageLabRippleGridGlowIntensity,
  massageLabRippleGridOpacity,
  massageLabRippleGridGridRotation,
  massageLabRippleGridMouseInteraction,
  massageLabRippleGridMouseInteractionRadius,
  massageLabDotFieldDotRadius,
  massageLabDotFieldDotSpacing,
  massageLabDotFieldCursorRadius,
  massageLabDotFieldCursorForce,
  massageLabDotFieldBulgeOnly,
  massageLabDotFieldBulgeStrength,
  massageLabDotFieldGlowRadius,
  massageLabDotFieldSparkle,
  massageLabDotFieldWaveAmplitude,
  massageLabDotFieldCursorInteraction,
  massageLabDotGridDotSize,
  massageLabDotGridGap,
  massageLabDotGridProximity,
  massageLabDotGridSpeedTrigger,
  massageLabDotGridShockRadius,
  massageLabDotGridShockStrength,
  massageLabDotGridMaxSpeed,
  massageLabDotGridResistance,
  massageLabDotGridReturnDuration,
  massageLabDotGridCursorInteraction,
  massageLabDotGridSimulateCursorInteraction,
  massageLabDotGridSimulationSpeed,
  massageLabDotGridClickShock,
  massageLabThreadsAmplitude,
  massageLabThreadsDistance,
  massageLabThreadsEnableMouseInteraction,
  massageLabIridescenceSpeed,
  massageLabIridescenceAmplitude,
  massageLabIridescenceMouseReact,
  massageLabWavesTransparentBackground,
  massageLabWavesSpeedX,
  massageLabWavesSpeedY,
  massageLabWavesAmplitudeX,
  massageLabWavesAmplitudeY,
  massageLabWavesGapX,
  massageLabWavesGapY,
  massageLabWavesFriction,
  massageLabWavesTension,
  massageLabWavesMaxCursorMove,
  massageLabWavesCursorInteraction,
  massageLabGridDistortionGrid,
  massageLabGridDistortionMouse,
  massageLabGridDistortionStrength,
  massageLabGridDistortionRelaxation,
  massageLabGridDistortionCursorInteraction,
  massageLabGridDistortionSimulateCursorInteraction,
  massageLabGridDistortionSimulationSpeed,
  massageLabOrbHoverIntensity,
  massageLabOrbRotateOnHover,
  massageLabOrbForceHoverState,
  massageLabOrbCursorInteraction,
  massageLabLetterGlitchGlitchSpeed,
  massageLabLetterGlitchCenterVignette,
  massageLabLetterGlitchOuterVignette,
  massageLabLetterGlitchSmooth,
  massageLabLetterGlitchCharacters,
  massageLabGridMotionMaxMoveAmount,
  massageLabGridMotionBaseDuration,
  massageLabGridMotionCursorInteraction,
  massageLabGridMotionMantras,
  massageLabShapeGridDirection,
  massageLabShapeGridSpeed,
  massageLabShapeGridSquareSize,
  massageLabShapeGridShape,
  massageLabShapeGridHoverTrailAmount,
  massageLabShapeGridCursorInteraction,
  massageLabLiquidChromeSpeed,
  massageLabLiquidChromeAmplitude,
  massageLabLiquidChromeFrequencyX,
  massageLabLiquidChromeFrequencyY,
  massageLabLiquidChromeInteractive,
  massageLabBalatroSpinRotation,
  massageLabBalatroSpinSpeed,
  massageLabBalatroOffsetX,
  massageLabBalatroOffsetY,
  massageLabBalatroContrast,
  massageLabBalatroLighting,
  massageLabBalatroSpinAmount,
  massageLabBalatroPixelFilter,
  massageLabBalatroSpinEase,
  massageLabBalatroIsRotate,
  massageLabBalatroMouseInteraction,
  massageLabNovatrixSpeed,
  massageLabNovatrixAmplitude,
  massageLabMatrixRainSpeed,
  massageLabMatrixRainFontSize,
  massageLabPhotonBeamLineCount,
  massageLabPhotonBeamSpreadHeight,
  massageLabPhotonBeamSpreadDepth,
  massageLabPhotonBeamCurveLength,
  massageLabPhotonBeamStraightLength,
  massageLabPhotonBeamCurvePower,
  massageLabPhotonBeamWaveSpeed,
  massageLabPhotonBeamWaveHeight,
  massageLabPhotonBeamLineOpacity,
  massageLabPhotonBeamSignalCount,
  massageLabPhotonBeamSpeedGlobal,
  massageLabPhotonBeamTrailLength,
  massageLabPhotonBeamBloomStrength,
  massageLabPhotonBeamBloomRadius,
  massageLab3DGlobeViewStyle,
  massageLab3DGlobeGraphicMapSamples,
  massageLab3DGlobeAutoRotateSpeed,
  massageLab3DGlobeReverseSpin,
  massageLab3DGlobeScale,
  massageLab3DGlobeBumpScale,
  massageLab3DGlobeAmbientIntensity,
  massageLab3DGlobePointLightIntensity,
  massageLab3DGlobeLightingMode,
  massageLab3DGlobeEnablePan,
  massageLab3DGlobePanX,
  massageLab3DGlobePanY,
  massageLab3DGlobeShowTilt,
  massageLab3DGlobeShowAtmosphere,
  massageLab3DGlobeAtmosphereIntensity,
  massageLab3DGlobeAtmosphereBlur,
  massageLab3DGlobeShowWireframe,
  massageLab3DGlobeMarkerEnabled,
  massageLab3DGlobeMarkerLat,
  massageLab3DGlobeMarkerLng,
  massageLab3DGlobeMarkerLabel,
  massageLab3DGlobeMarkerIcon,
  massageLab3DGlobeMarkerSize,
  massageLabRetroGridAngle,
  massageLabRetroGridCellSize,
  massageLabRetroGridOpacity,
  massageLabAerialRaysCount,
  massageLabAerialRaysBlur,
  massageLabAerialRaysSpeed,
  massageLabAerialRaysLength,
  massageLabAerialRaysOpacity,
  massageLabSynthesisSpeed,
  massageLabSynthesisComplexity,
  massageLabSynthesisScale,
  massageLabSynthesisDistortion,
  massageLabSynthesisGlowIntensity,
  massageLabSynthesisFlowFrequency,
  massageLabAuroraSpeed,
  massageLabAuroraIntensity,
  massageLabAuroraBlur,
  massageLabAuroraReach,
  massageLabDottedGlowSpeed,
  massageLabDottedGlowDotSize,
  massageLabDottedGlowDotSpacing,
  massageLabDottedGlowOpacity,
  massageLabDottedGlowGlowStrength,
  massageLabBubbleSpeed,
  massageLabBubbleIntensity,
  massageLabBubbleSize,
  massageLabBubbleBlur,
  massageLabBubbleBlendStrength,
  massageLabBackgroundBeamsSpeed,
  massageLabBackgroundBeamsIntensity,
  massageLabBackgroundBeamsBeamWidth,
  massageLabBackgroundBeamsGlowStrength,
  massageLabCollisionBeamsSpeed,
  massageLabCollisionBeamsIntensity,
  massageLabCollisionBeamsBeamWidth,
  massageLabCollisionBeamsBurstSize,
  massageLabGlowingStarsSpeed,
  massageLabGlowingStarsIntensity,
  massageLabGlowingStarsActiveStars,
  massageLabGlowingStarsStarSize,
  massageLabGlowingStarsGlowStrength,
  massageLabMeteorsSpeed,
  massageLabMeteorsIntensity,
  massageLabMeteorsCount,
  massageLabMeteorsSize,
  massageLabMeteorsTailLength,
  backgroundLinesDuration,
  backgroundLinesIntensity,
  backgroundLinesCount,
  backgroundLinesWidth,
  backgroundLinesGlowStrength,
  shootingStarsDensity,
  shootingStarsTwinkle,
  shootingStarsTwinkleSpeed,
  shootingStarsShootingSpeed,
  shootingStarsFrequency,
  canvasRevealDotsDotSize,
  canvasRevealDotsDotSpacing,
  canvasRevealDotsOpacity,
  canvasRevealDotsAnimationSpeed,
  canvasRevealDotsShowGradient,
  spotlightOpacity,
  spotlightWidth,
  spotlightHeight,
  spotlightSmallWidth,
  spotlightTranslateY,
  spotlightDuration,
  spotlightXOffset,
  lampGlowOpacity,
  lampBeamWidth,
  lampGlowWidth,
  lampVerticalOffset,
  lampPulseSpeed,
  vortexBaseHue,
  vortexParticleCount,
  vortexRangeY,
  vortexBaseSpeed,
  vortexRangeSpeed,
  vortexBaseRadius,
  vortexRangeRadius,
  wavyWaveWidth,
  wavyBlur,
  wavySpeed,
  wavyWaveOpacity,
  auroraBarsBarCount,
  auroraBarsSpeed,
  auroraBarsBlur,
  auroraBarsGap,
  auroraBarsMaxHeightRatio,
  auroraBarsMinHeightRatio,
  pixelLiquidPixelSize,
  pixelLiquidDetail,
  pixelLiquidMotionSpeed,
  tileGridTileSize,
  tileGridJointSize,
  tileGridChangeFrequency,
  tileGridActivePercent,
  tileGridOpacity,
  hexGridHexSize,
  hexGridJointSize,
  hexGridChangeFrequency,
  hexGridActivePercent,
  hexGridOpacity,
  committedSettings,
  backgroundVisualPreferences,
  backgroundPreferenceSyncStatus,
  backgroundAccess,
  activeIntervalMinutes,
  onPause,
  onFullscreen,
  onSettingsChange,
  onFontSizeChange,
  onAdjustActiveRemainingMinutes,
  onSetActiveRemainingDuration,
  onSetActiveIntervalMinutes,
  onVisualDraftPreviewChange,
  onApplyBackgroundVisualPreferences,
  onRetryBackgroundVisualPreferences,
  hapticsEnabled,
}: RunningTimerProps) {
  const router = useRouter()
  const creditStatus = useBackgroundCreditStatus()
  const [activePanel, setActivePanel] = useState<ImmersivePanelId>(null)
  const effectiveBackgroundAccess = backgroundAccess
  const isPaused = status === "paused"
  const isComplete = status === "complete"
  const isClockMode = status === "clock"
  const shouldRenderTimerDisplay = mode.context === "chimer" && !isClockMode
  const canEditActiveTimer = status === "running" || status === "paused"
  const backgroundCategory = mode.backgroundCategory
  const backgroundId = mode.selectedBackgroundId ?? DEFAULT_BACKGROUND_ID
  const selectedBackgroundDefinition = resolveAccessibleBackgroundDefinition(backgroundId, effectiveBackgroundAccess, backgroundCategory)
  const visualBackgroundId = selectedBackgroundDefinition.id
  const isLiveBackgroundSession = status === "running" || status === "paused" || status === "clock"
  const shouldRenderLiveBackground = mode.selectedBackgroundId !== null && (isLiveBackgroundSession || !canUseBackgroundId(backgroundId, effectiveBackgroundAccess, backgroundCategory))
  // Background is an opaque full-screen modal, so retain no hidden canvas/WebGL
  // renderer beneath it. The selected ID and all render settings remain in this
  // parent and are passed unchanged when closing remounts the host.
  const [clockTrialVisible, setClockTrialVisible] = useState(false)
  const shouldSuspendCoveredLiveBackground = activePanel === "background" || clockTrialVisible
  const astralFlowDisplaySpeed = getMassageLabAstralFlowDisplaySpeed(massageLabAstralFlowSpeed)
  const deepSpaceNebulaDisplaySpeed = getMassageLabDeepSpaceNebulaDisplaySpeed(massageLabDeepSpaceNebulaSpeed)
  const gridBloomDisplaySpeed = getMassageLabGridBloomDisplaySpeed(massageLabGridBloomSpeed)
  const liquidChromeFlowSpeed = getMassageLabChromeFlowDisplayFlowSpeed(massageLabChromeFlowFlowSpeed)
  const liquidChromeTimeScale = getMassageLabChromeFlowDisplayTimeScale(massageLabChromeFlowTimeScale)
  const wavesSpeedX = getMassageLabWaveCurrentDisplaySpeed(massageLabWaveCurrentSpeedX)
  const wavesSpeedY = getMassageLabWaveCurrentDisplaySpeed(massageLabWaveCurrentSpeedY)
  const novatrixSpeed = getMassageLabNovatrixDisplaySpeed(massageLabNovatrixSpeed)
  const novatrixAmplitude = getMassageLabNovatrixDisplayAmplitude(massageLabNovatrixAmplitude)
  const matrixRainSpeed = getMassageLabMatrixRainDisplaySpeed(massageLabMatrixRainSpeed)
  const photonBeamSpeed = getMassageLabPhotonBeamDisplaySpeed(massageLabPhotonBeamSpeedGlobal)
  const synthesisDisplaySpeed = getMassageLabSynthesisDisplaySpeed(massageLabSynthesisSpeed)
  const catalogChromeFlowDisplaySpeed = getMassageLabCatalogChromeFlowDisplaySpeed(massageLabLiquidChromeSpeed)
  const [primaryDisplay, setPrimaryDisplay] = useState<PrimaryDisplay>(isClockMode ? "currentTime" : "timer")
  const [visualDraft, setVisualDraft] = useState<ReturnType<typeof createBackgroundVisualDraft> | null>(null)
  const [pendingVisualIntent, setPendingVisualIntent] = useState<PendingVisualIntent | null>(null)
  const [deferredVisualRebase, setDeferredVisualRebase] = useState<VisualAccessRebaseIntent | null>(null)
  const [acquisition, setAcquisition] = useState<{
    background: BackgroundDefinition
    mode: "locked" | "keep-permanently"
  } | null>(null)
  const endClockTrial = useCallback(() => {
    setAcquisition(null)
    setActivePanel(null)
  }, [setAcquisition, setActivePanel])
  const [visualHintMessage, setVisualHintMessage] = useState<string | null>(null)
  const [backgroundCategoryFilter, setBackgroundCategoryFilter] = useState<BackgroundVisualCategory>("all")
  const [savedBackgroundIds, setSavedBackgroundIds] = useState<BackgroundId[]>([])
  const [visualDraftBackgroundId, setVisualDraftBackgroundId] = useState<BackgroundId | null>(null)
  const [globeMarkerDraft, setGlobeMarkerDraft] = useState(() => ({
    latitude: String(massageLab3DGlobeMarkerLat),
    longitude: String(massageLab3DGlobeMarkerLng),
  }))
  const [globeLocationMessage, setGlobeLocationMessage] = useState<string | null>(null)
  const currentVisualSnapshot = useMemo(
    () => (visualDraft && visualDraftBackgroundId === visualBackgroundId ? getCommittedBackgroundVisualSnapshot(visualDraft) : null),
    [visualBackgroundId, visualDraft, visualDraftBackgroundId],
  )
  const visualEditorBackgroundId = visualDraftBackgroundId ?? visualBackgroundId
  const currentVisualEditorSnapshot = useMemo(
    () => (visualDraft && visualDraftBackgroundId === visualEditorBackgroundId ? getCommittedBackgroundVisualSnapshot(visualDraft) : null),
    [visualDraft, visualDraftBackgroundId, visualEditorBackgroundId],
  )
  // One committed-or-draft settings projection feeds every immersive context;
  // the compact option objects keep the Host boundary from growing 22 props.
  const effectiveLiveBackgroundSettings = useMemo(
    () => ({ ...committedSettings, ...(currentVisualSnapshot?.properties ?? {}) }),
    [committedSettings, currentVisualSnapshot],
  )
  const effectiveDnaTwistedCubesHostProps = useMemo(
    () => resolveDnaTwistedCubesBackgroundHostProps({
      settings: effectiveLiveBackgroundSettings,
      category: backgroundCategory,
    }),
    [backgroundCategory, effectiveLiveBackgroundSettings],
  )
  const effectiveStaticGradientOptions = useMemo<StaticGradientControlOptions>(
    () => getStaticGradientBackgroundOptionsFromChimerSettings(effectiveLiveBackgroundSettings),
    [effectiveLiveBackgroundSettings],
  )
  const effectiveVisualEditorSettings = useMemo(
    () => ({ ...committedSettings, ...(currentVisualEditorSnapshot?.properties ?? {}) }),
    [committedSettings, currentVisualEditorSnapshot],
  )
  const visualEditorDnaOptions = useMemo<DnaBackgroundControlOptions>(
    () => getDnaBackgroundOptionsFromChimerSettings(effectiveVisualEditorSettings),
    [effectiveVisualEditorSettings],
  )
  const visualEditorTwistedCubesOptions = useMemo<TwistedCubesBackgroundControlOptions>(
    () => getTwistedCubesBackgroundOptionsFromChimerSettings(effectiveVisualEditorSettings),
    [effectiveVisualEditorSettings],
  )
  const visualEditorStaticGradientOptions = useMemo<StaticGradientControlOptions>(
    () => getStaticGradientBackgroundOptionsFromChimerSettings(effectiveVisualEditorSettings),
    [effectiveVisualEditorSettings],
  )
  const visualEditorBackgroundDefinition = useMemo(
    () => getBackgroundOptionsForCategory(backgroundCategory).find(
      (option) => option.id === visualEditorBackgroundId,
    ) ?? selectedBackgroundDefinition,
    [backgroundCategory, selectedBackgroundDefinition, visualEditorBackgroundId],
  )
  const canCustomizeSelectedBackground = canCustomizeBackgroundColors({
    hasBackgroundAccess: userCanUseBackground(
      visualEditorBackgroundDefinition,
      effectiveBackgroundAccess,
    ),
  })
  const effectivePaletteState = currentVisualSnapshot?.palette ?? backgroundVisualPreferences.palette
  const [controlState, setControlState] = useState<"visible" | "faded" | "hidden">("visible")
  const pressHaptic = useCallback(() => {
    triggerHapticFeedback(hapticsEnabled)
  }, [hapticsEnabled])
  const [fitFontSize, setFitFontSize] = useState<number | null>(null)
  const [maxFittedFontSize, setMaxFittedFontSize] = useState<number | null>(null)
  const [swapAnimationTarget, setSwapAnimationTarget] = useState<PrimaryDisplay | null>(null)
  const fadeTimerRef = useRef<number | null>(null)
  const hideTimerRef = useRef<number | null>(null)
  const protectedDisplayRef = useRef<HTMLElement | null>(null)
  const primaryDisplayRef = useRef<HTMLButtonElement | null>(null)
  const primaryContentRef = useRef<HTMLSpanElement | null>(null)
  const visualPanelOpenedRef = useRef(false)
  const visualPanelOpenedHydratedRef = useRef(false)
  const visualHintTimeoutRef = useRef<number | null>(null)
  const initialPanelAppliedRef = useRef(false)

  useEffect(() => {
    if (nativeBackgroundPanelRequest) {
      initialPanelAppliedRef.current = true
    } else if (!initialPanelAppliedRef.current && mode.initialPanel) {
      initialPanelAppliedRef.current = true
      setActivePanel(mode.initialPanel)
    }
  }, [mode.initialPanel, nativeBackgroundPanelRequest])

  useEffect(() => {
    if (mode.unavailableBackgroundMessage) {
      setActivePanel("background")
    }
  }, [mode.unavailableBackgroundMessage])

  useEffect(() => {
    setGlobeMarkerDraft({
      latitude: String(massageLab3DGlobeMarkerLat),
      longitude: String(massageLab3DGlobeMarkerLng),
    })
  }, [massageLab3DGlobeMarkerLat, massageLab3DGlobeMarkerLng])

  useEffect(() => {
    visualPanelOpenedRef.current = readVisualPanelOpened()
    visualPanelOpenedHydratedRef.current = true
  }, [])

  useEffect(
    () => () => {
      if (visualHintTimeoutRef.current !== null) {
        window.clearTimeout(visualHintTimeoutRef.current)
      }
    },
    [],
  )

  const clearVisualHint = useCallback(() => {
    if (visualHintTimeoutRef.current !== null) {
      window.clearTimeout(visualHintTimeoutRef.current)
      visualHintTimeoutRef.current = null
    }
    setVisualHintMessage(null)
  }, [])

  const showVisualHint = useCallback(() => {
    clearVisualHint()
    setVisualHintMessage(VISUAL_CUSTOMIZATION_HINT)
    visualHintTimeoutRef.current = window.setTimeout(() => {
      setVisualHintMessage(null)
      visualHintTimeoutRef.current = null
    }, VISUAL_CUSTOMIZATION_HINT_DURATION_MS)
  }, [clearVisualHint])

  const handleActivePanelChange = useCallback(
    (nextPanel: ImmersivePanelId) => {
      if (nextPanel === "visual") {
        visualPanelOpenedRef.current = true
        visualPanelOpenedHydratedRef.current = true
        writeVisualPanelOpened()
        clearVisualHint()
        const adapter = backgroundPaletteRegistry[visualBackgroundId]
        setVisualDraftBackgroundId(visualBackgroundId)
        setVisualDraft(
          createBackgroundVisualDraft(
            buildBackgroundVisualOpeningSnapshot({
              preferences: backgroundVisualPreferences,
              backgroundId: visualBackgroundId,
              committedSettings,
              adapter,
            }),
          ),
        )
      } else {
        setVisualDraftBackgroundId(null)
        setVisualDraft(null)
        setDeferredVisualRebase(null)
      }
      setActivePanel(nextPanel)
    },
    [backgroundVisualPreferences, clearVisualHint, committedSettings, setVisualDraft, visualBackgroundId],
  )

  /**
   * Opens a clean draft for the access-safe renderer identity. An Apply outcome
   * may supply its complete pending commit so the new draft does not briefly
   * reopen from stale parent props while React commits the preference update.
   */
  const rebaseVisualDraft = useCallback((
    targetBackgroundId: BackgroundId,
    commit: ReturnType<typeof buildBackgroundVisualPendingCommit> | null = null,
  ) => {
    setVisualDraftBackgroundId(targetBackgroundId)
    setVisualDraft(
      createBackgroundVisualDraft(
        buildBackgroundVisualOpeningSnapshot({
          preferences: commit?.backgroundVisualPreferences ?? backgroundVisualPreferences,
          backgroundId: targetBackgroundId,
          committedSettings: commit
            ? { ...committedSettings, ...commit.properties }
            : committedSettings,
          adapter: backgroundPaletteRegistry[targetBackgroundId],
        }),
      ),
    )
  }, [backgroundVisualPreferences, committedSettings, setVisualDraft])

  // Access-driven identity changes resolve in strict precedence: clear a
  // matching deferred rebase, retarget a deferred rebase, queue the dirty-draft
  // decision dialog, or silently rebase a clean draft.
  useEffect(() => {
    if (activePanel !== "visual") {
      return
    }
    if (visualDraft && visualDraftBackgroundId === visualBackgroundId) {
      if (deferredVisualRebase) {
        setDeferredVisualRebase(null)
      }
      return
    }
    if (visualDraft?.dirty && visualDraftBackgroundId) {
      if (deferredVisualRebase?.sourceBackgroundId === visualDraftBackgroundId) {
        if (deferredVisualRebase.backgroundId !== visualBackgroundId) {
          setDeferredVisualRebase({
            ...deferredVisualRebase,
            backgroundId: visualBackgroundId,
          })
        }
        return
      }
      setPendingVisualIntent((current) => {
        if (current && current.type !== "rebase-background") {
          return current
        }
        if (
          current?.sourceBackgroundId === visualDraftBackgroundId
          && current.backgroundId === visualBackgroundId
        ) {
          return current
        }
        return {
          type: "rebase-background",
          sourceBackgroundId: visualDraftBackgroundId,
          backgroundId: visualBackgroundId,
          restoreFocusTarget: getConnectedVisualFocusTarget(document.activeElement) as HTMLElement | null,
        }
      })
      return
    }
    setDeferredVisualRebase(null)
    setPendingVisualIntent((current) => current?.type === "rebase-background" ? null : current)
    rebaseVisualDraft(visualBackgroundId)
  }, [
    activePanel,
    deferredVisualRebase,
    rebaseVisualDraft,
    visualBackgroundId,
    visualDraft,
    visualDraftBackgroundId,
  ])

  useEffect(() => {
    onVisualDraftPreviewChange(currentVisualSnapshot ? (currentVisualSnapshot.properties as Partial<ChimerSettings>) : null)
  }, [currentVisualSnapshot, onVisualDraftPreviewChange])

  useEffect(
    () => () => {
      // Closing the immersive session can unmount before the null draft state
      // renders, so explicitly release the parent's transient preview bridge.
      onVisualDraftPreviewChange(null)
    },
    [onVisualDraftPreviewChange],
  )

  const dispatchVisualDraft = useCallback(
    (action: Record<string, unknown>) => {
      setVisualDraft((current) => (current ? reduceBackgroundVisualDraft(current, action) : current))
    },
    [setVisualDraft],
  )
  const isTimerPrimary = primaryDisplay === "timer"
  const isCurrentTimePrimary = isClockMode || !isTimerPrimary
  const resolvedShowTimerSeconds = showTimerSeconds !== false
  const resolvedPrimaryFontColor = primaryFontColor || DEFAULT_PRIMARY_FONT_COLOR
  const resolvedSecondaryFontColor = secondaryFontColor || DEFAULT_SECONDARY_FONT_COLOR
  const resolvedClockModeFontColor = clockModeFontColor || DEFAULT_CLOCK_MODE_FONT_COLOR
  const resolvedClockStrokeColor = clockStrokeColor || DEFAULT_CHIMER_SETTINGS.clockStrokeColor
  const resolvedClockShadowColor = clockShadowColor || DEFAULT_CHIMER_SETTINGS.clockShadowColor
  const resolvedClockGlowColor = clockGlowColor || DEFAULT_CHIMER_SETTINGS.clockGlowColor
  const resolvedTimerDisplayColor = isTimerPrimary ? resolvedPrimaryFontColor : resolvedSecondaryFontColor
  const resolvedCurrentTimeDisplayColor = isClockMode ? resolvedClockModeFontColor : isCurrentTimePrimary ? resolvedPrimaryFontColor : resolvedSecondaryFontColor
  const resolvedClockTextShadow = buildClockTextShadow({
    shadowEnabled: clockShadowEnabled,
    shadowColor: resolvedClockShadowColor,
    shadowStrength: clockShadowStrength,
    shadowDirection: clockShadowDirection,
    shadowDistance: clockShadowDistance,
    shadowFeather: clockShadowFeather,
    glowEnabled: clockGlowEnabled,
    glowColor: resolvedClockGlowColor,
    glowStrength: clockGlowStrength,
  })
  const primaryActionLabel = isPaused ? "Resume timer" : "Pause timer"
  const statusText = isComplete ? "Session complete" : isPaused ? "Paused" : "Running"
  const hasTimerSeconds = Boolean(timeDisplay.seconds)
  const timerDisplayFitUnits = hasTimerSeconds ? (timeDisplay.hours === "00" ? 3.02 : 4.35) : timeDisplay.hours === "00" ? 1.45 : 3.1
  const currentTimeSegmentCount = currentTime.time ? currentTime.time.split(":").length : 2
  const currentTimeDisplayFitUnits = currentTimeSegmentCount > 2 ? 3.42 : 2.38
  const primaryDisplayFitUnits = isTimerPrimary ? timerDisplayFitUnits : currentTimeDisplayFitUnits
  const currentTimeDisplayShapeKey = currentTime.time.includes(":") ? `${currentTimeSegmentCount}:${currentTime.meridiem ? "meridiem" : "plain"}` : `${currentTime.time}:${currentTime.meridiem}`
  const primaryDisplayContentKey = isTimerPrimary ? `${timeDisplay.hours}:${timeDisplay.minutes}:${timeDisplay.seconds}` : currentTimeDisplayShapeKey
  const effectiveMaxFontSize = Math.min(MAX_FONT_SIZE, maxFittedFontSize ?? MAX_FONT_SIZE)
  const effectiveFontSize = Math.min(fontSize, effectiveMaxFontSize)
  const canIncreaseFontSize = effectiveFontSize < effectiveMaxFontSize - 0.05
  const canDecreaseFontSize = effectiveFontSize > MIN_FONT_SIZE + 0.05
  const activeRemainingHours = Number(activeTimeDisplay.hours)
  const activeRemainingMinutes = Number(activeTimeDisplay.minutes)
  const visibleBackgroundOptions = useMemo(() => getBackgroundOptionsForCategory(backgroundCategory).filter((option) => matchesBackgroundVisualFilter(option, backgroundCategoryFilter, savedBackgroundIds)), [backgroundCategory, backgroundCategoryFilter, savedBackgroundIds])
  const hasVisibleBackgrounds = visibleBackgroundOptions.length > 0

  const clearControlTimers = useCallback(() => {
    if (fadeTimerRef.current) {
      window.clearTimeout(fadeTimerRef.current)
      fadeTimerRef.current = null
    }

    if (hideTimerRef.current) {
      window.clearTimeout(hideTimerRef.current)
      hideTimerRef.current = null
    }
  }, [])

  const scheduleControlHide = useCallback(
    (options: { force?: boolean } = {}) => {
      clearControlTimers()

      if (activePanel && !options.force) {
        setControlState("visible")
        return
      }

      fadeTimerRef.current = window.setTimeout(() => setControlState("faded"), 3000)
      hideTimerRef.current = window.setTimeout(() => setControlState("hidden"), 6000)
    },
    [activePanel, clearControlTimers],
  )

  const revealControls = useCallback(() => {
    setControlState("visible")
    scheduleControlHide()
  }, [scheduleControlHide])

  const scheduleHideAfterControlAction = useCallback(
    (options: { force?: boolean } = {}) => {
      window.setTimeout(() => scheduleControlHide(options), 0)
    },
    [scheduleControlHide],
  )

  useEffect(() => {
    if (isComplete || isClockMode) {
      return
    }

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.code !== "Space" || event.repeat) {
        return
      }

      const target = event.target as HTMLElement | null
      if (target?.closest("input, textarea, select, [contenteditable='true'], [data-chimer-control='true']")) {
        return
      }

      event.preventDefault()
      onPause()
      scheduleHideAfterControlAction({ force: true })
    }

    window.addEventListener("keydown", handleKeyDown)
    return () => window.removeEventListener("keydown", handleKeyDown)
  }, [isClockMode, isComplete, onPause, scheduleHideAfterControlAction])

  useEffect(() => {
    revealControls()
    const options: AddEventListenerOptions = { passive: true }
    const handleInteraction = () => revealControls()

    window.addEventListener("pointermove", handleInteraction, options)
    window.addEventListener("pointerdown", handleInteraction, options)
    window.addEventListener("touchstart", handleInteraction, options)
    window.addEventListener("keydown", handleInteraction)
    window.addEventListener("focusin", handleInteraction)

    return () => {
      clearControlTimers()
      window.removeEventListener("pointermove", handleInteraction)
      window.removeEventListener("pointerdown", handleInteraction)
      window.removeEventListener("touchstart", handleInteraction)
      window.removeEventListener("keydown", handleInteraction)
      window.removeEventListener("focusin", handleInteraction)
    }
  }, [clearControlTimers, revealControls])

  useEffect(() => {
    if (isClockMode) {
      setPrimaryDisplay("currentTime")
      setSwapAnimationTarget(null)
    }
  }, [isClockMode])

  useEffect(() => {
    if (!swapAnimationTarget) {
      return
    }

    const timeout = window.setTimeout(() => setSwapAnimationTarget(null), SWAP_ANIMATION_MS)
    return () => window.clearTimeout(timeout)
  }, [swapAnimationTarget])

  useEffect(() => {
    if (activePanel) {
      clearControlTimers()
      setControlState("visible")
      return
    }

    scheduleControlHide()
  }, [activePanel, clearControlTimers, scheduleControlHide])

  useEffect(() => {
    const loadedSavedBackgroundIds = readSavedBackgroundIds(window.localStorage) as BackgroundId[]
    setSavedBackgroundIds(loadedSavedBackgroundIds)
  }, [])

  useLayoutEffect(() => {
    const primaryElement = primaryDisplayRef.current
    const contentElement = primaryContentRef.current

    if (!primaryElement || !contentElement) {
      return
    }

    let animationFrame = 0

    const fitPrimaryDisplay = () => {
      window.cancelAnimationFrame(animationFrame)
      animationFrame = window.requestAnimationFrame(() => {
        const preferredFontSize = Math.max(1, window.innerWidth * (fontSize / 100))
        const availableRect = primaryElement.getBoundingClientRect()
        const availableWidth = availableRect.width
        const availableHeight = availableRect.height
        const viewportWidth = window.innerWidth
        if (!availableWidth || !availableHeight || !viewportWidth) {
          return
        }

        const targetWidth = Math.max(1, availableWidth - FONT_FIT_EDGE_INSET_PX)
        const targetHeight = Math.max(1, availableHeight - FONT_FIT_EDGE_INSET_PX)
        primaryElement.style.setProperty("--chimer-fit-font-size", `${preferredFontSize}px`)
        const contentRect = contentElement.getBoundingClientRect()
        const contentWidth = isCurrentTimePrimary ? contentRect.width : Math.max(contentElement.scrollWidth, contentRect.width)
        const contentHeight = isCurrentTimePrimary ? contentRect.height : Math.max(contentElement.scrollHeight, contentRect.height)

        if (!contentWidth || !contentHeight) {
          return
        }

        const measuredMaxFontSizePx = Math.max(1, preferredFontSize * (targetWidth / contentWidth))
        const measuredMaxHeightFontSizePx = Math.max(1, preferredFontSize * (targetHeight / contentHeight))
        const profiledMaxFontSizePx = primaryDisplayFitUnits ? targetWidth / primaryDisplayFitUnits : Number.POSITIVE_INFINITY
        const maxFontSizePx = Math.min(measuredMaxFontSizePx, measuredMaxHeightFontSizePx, profiledMaxFontSizePx)
        const nextFontSize = Math.min(preferredFontSize, maxFontSizePx)
        const nextMaxFittedFontSize = Math.min(MAX_FONT_SIZE, (maxFontSizePx / viewportWidth) * 100)
        primaryElement.style.setProperty("--chimer-fit-font-size", `${nextFontSize}px`)
        setMaxFittedFontSize((current) => {
          if (current !== null && Math.abs(current - nextMaxFittedFontSize) < 0.05) {
            return current
          }

          return nextMaxFittedFontSize
        })
        setFitFontSize((current) => {
          if (current !== null && Math.abs(current - nextFontSize) < 0.5) {
            return current
          }

          return nextFontSize
        })
      })
    }

    fitPrimaryDisplay()

    const resizeObserver = typeof ResizeObserver !== "undefined" ? new ResizeObserver(fitPrimaryDisplay) : null

    resizeObserver?.observe(primaryElement)
    window.addEventListener("resize", fitPrimaryDisplay)
    void document.fonts?.ready.then(fitPrimaryDisplay).catch(() => undefined)

    return () => {
      window.cancelAnimationFrame(animationFrame)
      resizeObserver?.disconnect()
      window.removeEventListener("resize", fitPrimaryDisplay)
    }
  }, [clockFontFamily, fontSize, isClockMode, isCurrentTimePrimary, primaryDisplay, primaryDisplayContentKey, primaryDisplayFitUnits, showCurrentTimeSeconds])

  const handlePrimarySwitch = (nextDisplay: PrimaryDisplay) => {
    if (nextDisplay === primaryDisplay) {
      return
    }

    setSwapAnimationTarget(nextDisplay)
    setPrimaryDisplay(nextDisplay)
    scheduleHideAfterControlAction({ force: true })
  }

  const handleFontSizeChange = (direction: "increase" | "decrease") => {
    const clampedCurrent = Math.min(fontSize, effectiveMaxFontSize)
    const nextFontSize = direction === "increase" ? Math.min(effectiveMaxFontSize, clampedCurrent + FONT_SIZE_STEP) : Math.max(MIN_FONT_SIZE, clampedCurrent - FONT_SIZE_STEP)

    if (Math.abs(nextFontSize - fontSize) < 0.05) {
      scheduleHideAfterControlAction({ force: true })
      return
    }

    onFontSizeChange(Number(nextFontSize.toFixed(2)))
    scheduleHideAfterControlAction({ force: true })
  }

  const handleFontSizeRangeChange = (nextFontSize: number) => {
    const clampedNextFontSize = Math.min(effectiveMaxFontSize, Math.max(MIN_FONT_SIZE, nextFontSize))

    if (Math.abs(clampedNextFontSize - fontSize) < 0.05) {
      scheduleHideAfterControlAction({ force: true })
      return
    }

    onFontSizeChange(Number(clampedNextFontSize.toFixed(2)))
    scheduleHideAfterControlAction({ force: true })
  }

  const handleBackgroundFilterChange = (nextFilter: BackgroundVisualCategory) => {
    if (nextFilter === backgroundCategoryFilter) {
      return
    }

    setBackgroundCategoryFilter(nextFilter)
  }

  const getSelectableBackground = (
    nextBackgroundId: BackgroundId,
    newlyOwnedBackgroundIds: readonly string[] = [],
  ) => {
    const nextBackgroundDefinition = visibleBackgroundOptions.find((option) => option.id === nextBackgroundId)
    const selectionAccess = mergeBackgroundAccessOwnership(
      effectiveBackgroundAccess,
      newlyOwnedBackgroundIds,
    )

    if (!nextBackgroundDefinition || !userCanUseBackground(nextBackgroundDefinition, selectionAccess)) {
      return null
    }
    return nextBackgroundDefinition
  }

  const finishBackgroundSelection = () => {
    setActivePanel(null)
    setVisualDraftBackgroundId(null)
    setVisualDraft(null)

    if (!visualPanelOpenedHydratedRef.current) {
      visualPanelOpenedRef.current = readVisualPanelOpened()
      visualPanelOpenedHydratedRef.current = true
    }
    if (!visualPanelOpenedRef.current) {
      showVisualHint()
    }
  }

  const performBackgroundSelection = (
    nextBackgroundId: BackgroundId,
    newlyOwnedBackgroundIds: readonly string[] = [],
  ) => {
    const selectionAccess = mergeBackgroundAccessOwnership(
      effectiveBackgroundAccess,
      newlyOwnedBackgroundIds,
    )
    if (!getSelectableBackground(nextBackgroundId, newlyOwnedBackgroundIds)) {
      return
    }
    // Reselecting the active card only closes the picker; rebuilding its
    // destination snapshot would replace the user's current visual tuning.
    if (nextBackgroundId === visualBackgroundId) {
      finishBackgroundSelection()
      return
    }

    const currentBackgroundId = visualBackgroundId
    const commit = buildBackgroundVisualPendingCommit({
      preferences: backgroundVisualPreferences,
      currentBackgroundId,
      currentSnapshot: buildBackgroundVisualOpeningSnapshot({
        preferences: backgroundVisualPreferences,
        backgroundId: currentBackgroundId,
        committedSettings,
        adapter: backgroundPaletteRegistry[currentBackgroundId],
      }),
      targetBackgroundId: nextBackgroundId,
      targetAdapter: backgroundPaletteRegistry[nextBackgroundId],
      commitCanonicalBackgroundSelection: mode.context !== "musicVisualizer",
    })
    onApplyBackgroundVisualPreferences({
      visualBackgroundId: commit.visualBackgroundId as BackgroundId,
      sourceVisualBackgroundId: commit.sourceVisualBackgroundId as BackgroundId,
      ...("backgroundId" in commit ? { backgroundId: commit.backgroundId as BackgroundId } : {}),
      backgroundVisualPreferences: commit.backgroundVisualPreferences as ChimerSettings["backgroundVisualPreferences"],
      properties: commit.properties as Partial<ChimerSettings>,
      accessOverride: selectionAccess,
      activateBackground: true,
    })
    if (mode.context === "musicVisualizer") {
      mode.onBackgroundChange(nextBackgroundId, selectionAccess)
    }
    finishBackgroundSelection()
  }

  const handleBackgroundSelection = (
    nextBackgroundId: BackgroundId,
    newlyOwnedBackgroundIds: readonly string[] = [],
  ) => {
    if (!getSelectableBackground(nextBackgroundId, newlyOwnedBackgroundIds)) {
      return
    }
    if (nextBackgroundId === visualBackgroundId) {
      const accessOverride = newlyOwnedBackgroundIds.length > 0
        ? mergeBackgroundAccessOwnership(
          effectiveBackgroundAccess,
          newlyOwnedBackgroundIds,
        )
        : undefined
      const shouldActivateBackground = !movingBackgroundEnabled
      if (accessOverride || shouldActivateBackground) {
        // Keep same-card activation and acquisition in one settings update
        // without rebuilding the current Visual snapshot.
        onSettingsChange(
          shouldActivateBackground ? { movingBackgroundEnabled: true } : {},
          accessOverride,
        )
      }
      // Never clear a dirty draft just because its already-selected card was
      // pressed; the user must still choose Apply or Discard explicitly.
      if (!visualDraft?.dirty) {
        finishBackgroundSelection()
      }
      return
    }
    if (visualDraft?.dirty) {
      setPendingVisualIntent({
        type: "select-background",
        backgroundId: nextBackgroundId,
        newlyOwnedBackgroundIds,
        restoreFocusTarget: getConnectedVisualFocusTarget(document.activeElement) as HTMLElement | null,
      })
      return
    }
    performBackgroundSelection(nextBackgroundId, newlyOwnedBackgroundIds)
  }

  const buildVisualDraftCommit = useCallback(
    (intent: PendingVisualIntent | null = null) => {
      const sourceBackgroundId = intent?.type === "rebase-background"
        ? intent.sourceBackgroundId
        : visualDraftBackgroundId
      if (!visualDraft || !sourceBackgroundId || visualDraftBackgroundId !== sourceBackgroundId) {
        return null
      }
      const targetBackgroundId =
        intent?.type === "select-background" || intent?.type === "rebase-background"
          ? intent.backgroundId
          : null
      return buildBackgroundVisualPendingCommit({
        preferences: backgroundVisualPreferences,
        currentBackgroundId: sourceBackgroundId,
        currentSnapshot: getCommittedBackgroundVisualSnapshot(visualDraft),
        targetBackgroundId,
        targetAdapter: targetBackgroundId ? backgroundPaletteRegistry[targetBackgroundId] : null,
        commitCanonicalBackgroundSelection:
          intent?.type === "select-background" && mode.context !== "musicVisualizer",
      })
    },
    [backgroundVisualPreferences, mode.context, visualDraft, visualDraftBackgroundId],
  )

  const commitVisualDraft = useCallback(() => {
    const rebaseIntent = deferredVisualRebase
      ? { ...deferredVisualRebase, restoreFocusTarget: null }
      : null
    const commit = buildVisualDraftCommit(rebaseIntent)
    if (!visualDraft || !commit) {
      return
    }
    onApplyBackgroundVisualPreferences({
      visualBackgroundId: commit.visualBackgroundId as BackgroundId,
      sourceVisualBackgroundId: commit.sourceVisualBackgroundId as BackgroundId,
      ...("backgroundId" in commit ? { backgroundId: commit.backgroundId as BackgroundId } : {}),
      backgroundVisualPreferences: commit.backgroundVisualPreferences as ChimerSettings["backgroundVisualPreferences"],
      properties: commit.properties as Partial<ChimerSettings>,
    })
    if (deferredVisualRebase) {
      rebaseVisualDraft(deferredVisualRebase.backgroundId, commit)
      setDeferredVisualRebase(null)
      return
    }
    setVisualDraft(reduceBackgroundVisualDraft(visualDraft, { type: "apply" }))
  }, [
    buildVisualDraftCommit,
    deferredVisualRebase,
    onApplyBackgroundVisualPreferences,
    rebaseVisualDraft,
    setVisualDraft,
    visualDraft,
  ])

  const continuePendingVisualIntent = (intent: PendingVisualIntent, selectionCommitted = false) => {
    if (intent.type === "rebase-background") {
      rebaseVisualDraft(intent.backgroundId)
      return
    }
    if (intent.type === "close-panel") {
      setActivePanel(null)
      return
    }
    if (intent.type === "change-panel") {
      handleActivePanelChange(intent.panel)
      return
    }
    if (intent.type === "select-background") {
      const selectionAccess = mergeBackgroundAccessOwnership(
        effectiveBackgroundAccess,
        intent.newlyOwnedBackgroundIds,
      )
      if (selectionCommitted) {
        if (mode.context === "musicVisualizer") {
          mode.onBackgroundChange(intent.backgroundId, selectionAccess)
        }
        finishBackgroundSelection()
      } else {
        performBackgroundSelection(intent.backgroundId, intent.newlyOwnedBackgroundIds)
      }
      return
    }
    if (intent.historyDelta !== null) {
      window.setTimeout(() => window.history.go(intent.historyDelta ?? 0), 0)
      return
    }
    if (intent.href) {
      if (intent.replace) {
        router.replace(intent.href)
      } else {
        router.push(intent.href)
      }
    } else {
      mode.onClose()
    }
  }

  const handlePanelChangeRequest = useCallback(
    (nextPanel: ImmersivePanelId) => {
      if (!visualDraft?.dirty) {
        return true
      }
      setPendingVisualIntent(
        nextPanel
          ? {
              type: "change-panel",
              panel: nextPanel,
              restoreFocusTarget: getConnectedVisualFocusTarget(document.activeElement) as HTMLElement | null,
            }
          : {
              type: "close-panel",
              restoreFocusTarget: getConnectedVisualFocusTarget(document.activeElement) as HTMLElement | null,
            },
      )
      return false
    },
    [setPendingVisualIntent, visualDraft?.dirty],
  )

  useEffect(() => {
    if (!nativeBackgroundPanelRequest || !consumeNativeBackgroundPanelRequest?.(nativeBackgroundPanelRequest)) return
    // The external picker action respects the same dirty draft decision as
    // the toolbar and leaves any open decision dialog in control.
    if (pendingVisualIntent || activePanel === "background") return
    if (activePanel !== "visual" || handlePanelChangeRequest("background")) {
      handleActivePanelChange("background")
    }
  }, [activePanel, consumeNativeBackgroundPanelRequest, handleActivePanelChange, handlePanelChangeRequest, nativeBackgroundPanelRequest, pendingVisualIntent])

  const handleVisualNavigationAttempt = useCallback(
    (navigation: VisualDraftNavigationIntent) => {
      setPendingVisualIntent({
        type: "navigate",
        href: navigation.href,
        historyDelta: navigation.historyDelta,
        replace: navigation.replace,
        restoreFocusTarget: navigation.restoreFocusTarget,
      })
    },
    [setPendingVisualIntent],
  )

  const resolvePendingVisualIntent = (outcome: "apply" | "discard" | "keep") => {
    const intent = pendingVisualIntent
    const commit = outcome === "apply" ? buildVisualDraftCommit(intent) : null
    const selectionAccess = intent?.type === "select-background"
      ? mergeBackgroundAccessOwnership(effectiveBackgroundAccess, intent.newlyOwnedBackgroundIds)
      : undefined
    const resolution = resolveBackgroundVisualPendingOutcome({
      outcome,
      intent,
      commit,
    })
    if (resolution.commit) {
      onApplyBackgroundVisualPreferences({
        visualBackgroundId: resolution.commit.visualBackgroundId as BackgroundId,
        sourceVisualBackgroundId: resolution.commit.sourceVisualBackgroundId as BackgroundId,
        ...("backgroundId" in resolution.commit ? { backgroundId: resolution.commit.backgroundId as BackgroundId } : {}),
        backgroundVisualPreferences: resolution.commit.backgroundVisualPreferences as ChimerSettings["backgroundVisualPreferences"],
        properties: resolution.commit.properties as Partial<ChimerSettings>,
        ...(selectionAccess ? { accessOverride: selectionAccess } : {}),
        ...(intent?.type === "select-background"
          ? { activateBackground: true }
          : {}),
      })
    }
    setPendingVisualIntent(null)
    if (intent?.type === "rebase-background") {
      if (outcome === "keep") {
        setDeferredVisualRebase(intent)
      } else {
        setDeferredVisualRebase(null)
        rebaseVisualDraft(intent.backgroundId, resolution.commit)
      }
      return
    }
    if (outcome !== "keep") {
      setVisualDraftBackgroundId(null)
      setVisualDraft(null)
    }
    if (resolution.resumeIntent) {
      continuePendingVisualIntent(resolution.resumeIntent, outcome === "apply" && resolution.resumeIntent.type === "select-background")
    }
  }

  const handleBackgroundSavedToggle = (nextBackgroundId: BackgroundId) => {
    setSavedBackgroundIds((current) => {
      const isSaved = current.includes(nextBackgroundId)
      const next = isSaved ? current.filter((id) => id !== nextBackgroundId) : [...current, nextBackgroundId]

      writeSavedBackgroundIds(window.localStorage, next)
      return next
    })
  }

  const handlePauseControl = () => {
    onPause()
    scheduleHideAfterControlAction({ force: true })
  }

  const handleFullscreenControl = () => {
    onFullscreen()
    scheduleHideAfterControlAction({ force: true })
  }

  const handleSettingsChange = (nextSettings: Partial<ChimerSettings>) => {
    const adapter = backgroundPaletteRegistry[visualEditorBackgroundId]
    const partitioned = partitionBackgroundVisualSettingChange({
      nextSettings,
      draftOpen: Boolean(visualDraft),
      visualPropertyKeys: adapter?.visualPropertyKeys ?? [],
      legacyColorPropertyKeys: adapter?.status === "supported" ? adapter.roles.map((role) => role.sourceSettingKey) : [],
      legacyPaletteMetadataSuffixes: BACKGROUND_PALETTE_METADATA_SUFFIXES,
    })
    if (visualDraft && Object.keys(partitioned.draftProperties).length > 0) {
      const current = getCommittedBackgroundVisualSnapshot(visualDraft)
      dispatchVisualDraft({
        type: "replace",
        snapshot: {
          ...current,
          properties: {
            ...current.properties,
            ...partitioned.draftProperties,
          },
        },
      })
    }

    if (Object.keys(partitioned.committedSettings).length > 0) {
      onSettingsChange(partitioned.committedSettings as Partial<ChimerSettings>)
    }
    scheduleControlHide()
  }

  const handleActiveRemainingHoursChange = (value: string) => {
    onSetActiveRemainingDuration(Number(value), activeRemainingMinutes)
  }

  const handleActiveRemainingMinutesChange = (value: string) => {
    onSetActiveRemainingDuration(activeRemainingHours, Number(value))
  }

  const handleActiveIntervalChange = (value: string) => {
    onSetActiveIntervalMinutes(Number(value))
  }

  const handleActiveRemainingStep = (deltaMinutes: number) => {
    onAdjustActiveRemainingMinutes(deltaMinutes)
  }

  const commitGlobeCoordinate = (axis: "latitude" | "longitude") => {
    const isLatitude = axis === "latitude"
    const value = parseGlobeCoordinateDraft(
      globeMarkerDraft[axis],
      isLatitude ? -90 : -180,
      isLatitude ? 90 : 180,
    )
    if (value === null) {
      setGlobeMarkerDraft((current) => ({
        ...current,
        [axis]: String(isLatitude ? massageLab3DGlobeMarkerLat : massageLab3DGlobeMarkerLng),
      }))
      return
    }
    handleSettingsChange(isLatitude
      ? { massageLab3DGlobeMarkerLat: value }
      : { massageLab3DGlobeMarkerLng: value })
  }

  const getCurrentLocationForGlobe = () => {
    pressHaptic()
    if (typeof navigator === "undefined" || !navigator.geolocation) {
      setGlobeLocationMessage("Location access is unavailable in this browser.")
      return
    }

    setGlobeLocationMessage(null)
    navigator.geolocation.getCurrentPosition(({ coords }) => {
      setGlobeMarkerDraft({
        latitude: coords.latitude.toFixed(4),
        longitude: coords.longitude.toFixed(4),
      })
      handleSettingsChange({
        massageLab3DGlobeMarkerEnabled: true,
        massageLab3DGlobeMarkerLat: Number(coords.latitude.toFixed(4)),
        massageLab3DGlobeMarkerLng: Number(coords.longitude.toFixed(4)),
      })
    }, () => {
      setGlobeLocationMessage("We could not access your location. Check browser permission and try again.")
    }, { timeout: 10_000 })
  }

  const massageLab3DGlobeScaleDisplayPercent = getMassageLab3DGlobeScaleDisplayPercent(massageLab3DGlobeScale)
  const isGraphicGlobe = massageLab3DGlobeViewStyle === "graphic"
  const followSun = massageLab3DGlobeLightingMode === "sun"
  const renderBackgroundControls = (option: BackgroundDefinition) => (
    <fieldset disabled={!canCustomizeSelectedBackground} className={`${styles.backgroundCardControls} ${styles.immersiveSelectedBackgroundControls} ${visualDraft ? `${styles.hideLegacyColorControls} ${styles.hideLegacyPaletteMetadataControls}` : ""} ${option.id === "massage-lab-moving-gradient" ? styles.immersiveLampColorControls : ""}`}>
      {!isClockMode && (
        <div className={styles.colorRow}>
          <span>Primary color</span>
          <ColorPickerSwatch label="Primary display color" value={resolvedPrimaryFontColor} fallback={DEFAULT_PRIMARY_FONT_COLOR} onChange={(nextColor) => handleSettingsChange({ primaryFontColor: nextColor })} className={styles.colorSwatchPicker} buttonClassName={styles.colorSwatchButton} />
        </div>
      )}

      {!isClockMode ? (
        <div className={styles.colorRow}>
          <span>Secondary color</span>
          <ColorPickerSwatch label="Secondary display color" value={resolvedSecondaryFontColor} fallback={DEFAULT_SECONDARY_FONT_COLOR} onChange={(nextColor) => handleSettingsChange({ secondaryFontColor: nextColor })} className={styles.colorSwatchPicker} buttonClassName={styles.colorSwatchButton} />
        </div>
      ) : null}

      {option.id === "massage-lab-moving-gradient" && <></>}

      {option.id === "massage-lab-gradient-animation" && (
        <>
          <label className={styles.rangeRow}>
            <span>Speed</span>
            <input
              type="range"
              min="0.25"
              max="2.5"
              step="0.25"
              value={gradientAnimationSpeed}
              onChange={(event) =>
                handleSettingsChange({
                  gradientAnimationSpeed: Number(event.target.value),
                })
              }
              aria-label="Animated gradient speed"
            />
          </label>

          <label className={styles.rangeRow}>
            <span>Glow size</span>
            <input
              type="range"
              min="45"
              max="120"
              step="5"
              value={gradientAnimationSize}
              onChange={(event) =>
                handleSettingsChange({
                  gradientAnimationSize: Number(event.target.value),
                })
              }
              aria-label="Animated gradient glow size"
            />
          </label>
        </>
      )}

      {option.id === "massage-lab-gradient" && (
        <>
          <label className={styles.rangeRow}>
            <span>Opacity ({Math.round(massageLabGradientOpacity * 100)}%)</span>
            <input
              type="range"
              min="0.15"
              max="1"
              step="0.01"
              value={massageLabGradientOpacity}
              onChange={(event) =>
                handleSettingsChange({
                  massageLabGradientOpacity: Number(event.target.value),
                })
              }
              aria-label={`${PUBLIC_PRODUCT_IDENTITY.name} gradient opacity`}
            />
          </label>
        </>
      )}

      {option.id === "massage-lab-hole" && (
        <>
          <label className={styles.rangeRow}>
            <span>Line count ({massageLabHoleLineCount})</span>
            <input
              type="range"
              min="12"
              max="96"
              step="1"
              value={massageLabHoleLineCount}
              onChange={(event) =>
                handleSettingsChange({
                  massageLabHoleLineCount: Number(event.target.value),
                })
              }
              aria-label={`${PUBLIC_PRODUCT_IDENTITY.name} Hole line count`}
            />
          </label>

          <label className={styles.rangeRow}>
            <span>Disc count ({massageLabHoleDiscCount})</span>
            <input
              type="range"
              min="12"
              max="96"
              step="1"
              value={massageLabHoleDiscCount}
              onChange={(event) =>
                handleSettingsChange({
                  massageLabHoleDiscCount: Number(event.target.value),
                })
              }
              aria-label={`${PUBLIC_PRODUCT_IDENTITY.name} Hole disc count`}
            />
          </label>
        </>
      )}

      {option.id === "massage-lab-light-speed" && (
        <>
          <label className={styles.rangeRow}>
            <span>Warp speed ({massageLabLightSpeedWarpSpeed.toFixed(2)}x)</span>
            <input
              type="range"
              min="0.1"
              max="24"
              step="0.01"
              value={massageLabLightSpeedWarpSpeed}
              onChange={(event) =>
                handleSettingsChange({
                  massageLabLightSpeedWarpSpeed: Number(event.target.value),
                })
              }
              aria-label="Light Speed warp speed"
            />
          </label>

          <label className={styles.rangeRow}>
            <span>Particles ({massageLabLightSpeedParticleCount})</span>
            <input
              type="range"
              min="20"
              max="200"
              step="5"
              value={massageLabLightSpeedParticleCount}
              onChange={(event) =>
                handleSettingsChange({
                  massageLabLightSpeedParticleCount: Number(event.target.value),
                })
              }
              aria-label="Light Speed particle count"
            />
          </label>

          <label className={styles.rangeRow}>
            <span>Glow ({massageLabLightSpeedIntensity.toFixed(2)}x)</span>
            <input
              type="range"
              min="0.25"
              max="6"
              step="0.05"
              value={massageLabLightSpeedIntensity}
              onChange={(event) =>
                handleSettingsChange({
                  massageLabLightSpeedIntensity: Number(event.target.value),
                })
              }
              aria-label="Light Speed glow intensity"
            />
          </label>

          <label className={styles.rangeRow}>
            <span>Tunnel radius ({massageLabLightSpeedRadius}px)</span>
            <input
              type="range"
              min="6"
              max="60"
              step="1"
              value={massageLabLightSpeedRadius}
              onChange={(event) =>
                handleSettingsChange({
                  massageLabLightSpeedRadius: Number(event.target.value),
                })
              }
              aria-label="Light Speed tunnel radius"
            />
          </label>

          <label className={styles.rangeRow}>
            <span>Field length ({massageLabLightSpeedCylinderLength}px)</span>
            <input
              type="range"
              min="40"
              max="300"
              step="5"
              value={massageLabLightSpeedCylinderLength}
              onChange={(event) =>
                handleSettingsChange({
                  massageLabLightSpeedCylinderLength: Number(event.target.value),
                })
              }
              aria-label="Light Speed field length"
            />
          </label>
        </>
      )}

      {option.id === "massage-lab-stars" && (
        <>
          <label className={styles.rangeRow}>
            <span>Speed ({massageLabStarsSpeed}s)</span>
            <input
              type="range"
              min="18"
              max="120"
              step="1"
              value={massageLabStarsSpeed}
              onChange={(event) =>
                handleSettingsChange({
                  massageLabStarsSpeed: Number(event.target.value),
                })
              }
              aria-label={`${PUBLIC_PRODUCT_IDENTITY.name} Stars speed`}
            />
          </label>

          <label className={styles.rangeRow}>
            <span>Density ({Math.round(massageLabStarsDensity * 100)}%)</span>
            <input
              type="range"
              min="0.25"
              max="1.5"
              step="0.05"
              value={massageLabStarsDensity}
              onChange={(event) =>
                handleSettingsChange({
                  massageLabStarsDensity: Number(event.target.value),
                })
              }
              aria-label={`${PUBLIC_PRODUCT_IDENTITY.name} Stars density`}
            />
          </label>

          <label className={styles.rangeRow}>
            <span>Parallax ({Math.round(massageLabStarsParallax * 1000) / 10}%)</span>
            <input
              type="range"
              min="0"
              max="0.12"
              step="0.005"
              value={massageLabStarsParallax}
              onChange={(event) =>
                handleSettingsChange({
                  massageLabStarsParallax: Number(event.target.value),
                })
              }
              aria-label={`${PUBLIC_PRODUCT_IDENTITY.name} Stars parallax strength`}
            />
          </label>
        </>
      )}

      {option.id === "massage-lab-sparkles" && (
        <>
          <label className={styles.rangeRow}>
            <span>Density</span>
            <input
              type="range"
              min="20"
              max="220"
              step="1"
              value={sparklesParticleDensity}
              onChange={(event) =>
                handleSettingsChange({
                  sparklesParticleDensity: Number(event.target.value),
                })
              }
              aria-label="Sparkles particle density"
            />
          </label>

          <label className={styles.rangeRow}>
            <span>Speed</span>
            <input
              type="range"
              min="0.5"
              max="8"
              step="0.5"
              value={sparklesSpeed}
              onChange={(event) =>
                handleSettingsChange({
                  sparklesSpeed: Number(event.target.value),
                })
              }
              aria-label="Sparkles animation speed"
            />
          </label>

          <label className={styles.rangeRow}>
            <span>Size</span>
            <input
              type="range"
              min="1"
              max="6"
              step="0.5"
              value={sparklesMaxSize}
              onChange={(event) =>
                handleSettingsChange({
                  sparklesMaxSize: Number(event.target.value),
                })
              }
              aria-label="Sparkles particle size"
            />
          </label>
        </>
      )}

      {option.id === "massage-lab-electric-mist" && (
        <>
          <label className={styles.rangeRow}>
            <span>Animation speed ({Math.round(massageLabElectricMistSpeed)}%)</span>
            <input
              type="range"
              min="1"
              max="100"
              step="1"
              value={massageLabElectricMistSpeed}
              onChange={(event) =>
                handleSettingsChange({
                  massageLabElectricMistSpeed: Number(event.target.value),
                })
              }
              aria-label="Electric Mist animation speed"
            />
          </label>

          <label className={styles.rangeRow}>
            <span>Noise detail ({massageLabElectricMistDetail.toFixed(1)})</span>
            <input
              type="range"
              min="0.5"
              max="4"
              step="0.1"
              value={massageLabElectricMistDetail}
              onChange={(event) =>
                handleSettingsChange({
                  massageLabElectricMistDetail: Number(event.target.value),
                })
              }
              aria-label="Electric Mist noise detail"
            />
          </label>

          <label className={styles.rangeRow}>
            <span>Distortion ({massageLabElectricMistDistortion.toFixed(1)}x)</span>
            <input
              type="range"
              min="0"
              max="6"
              step="0.1"
              value={massageLabElectricMistDistortion}
              onChange={(event) =>
                handleSettingsChange({
                  massageLabElectricMistDistortion: Number(event.target.value),
                })
              }
              aria-label="Electric Mist distortion"
            />
          </label>

          <label className={styles.rangeRow}>
            <span>Brightness ({Math.round(massageLabElectricMistBrightness)}%)</span>
            <input
              type="range"
              min="1"
              max="100"
              step="1"
              value={massageLabElectricMistBrightness}
              onChange={(event) =>
                handleSettingsChange({
                  massageLabElectricMistBrightness: Number(event.target.value),
                })
              }
              aria-label="Electric Mist brightness"
            />
          </label>
        </>
      )}

      {option.id === "massage-lab-astral-flow" && (
        <>
          <label className={styles.rangeRow}>
            <span>Animation speed ({astralFlowDisplaySpeed}%)</span>
            <input
              type="range"
              min={MASSAGE_LAB_ASTRAL_FLOW_DISPLAY_SPEED_MIN}
              max={MASSAGE_LAB_ASTRAL_FLOW_DISPLAY_SPEED_MAX}
              step={MASSAGE_LAB_ASTRAL_FLOW_DISPLAY_SPEED_STEP}
              value={astralFlowDisplaySpeed}
              onChange={(event) =>
                handleSettingsChange({
                  massageLabAstralFlowSpeed: getMassageLabAstralFlowSourceSpeed(Number(event.target.value)),
                })
              }
              aria-label="Astral Flow animation speed"
            />
          </label>

          <label className={styles.rangeRow}>
            <span>Flow min ({massageLabAstralFlowFlowMin.toFixed(1)})</span>
            <input
              type="range"
              min="0.5"
              max="10"
              step="0.1"
              value={massageLabAstralFlowFlowMin}
              onChange={(event) =>
                handleSettingsChange({
                  massageLabAstralFlowFlowMin: Number(event.target.value),
                })
              }
              aria-label="Astral Flow flow min"
            />
          </label>

          <label className={styles.rangeRow}>
            <span>Flow max ({massageLabAstralFlowFlowMax.toFixed(1)})</span>
            <input
              type="range"
              min="1"
              max="12"
              step="0.1"
              value={massageLabAstralFlowFlowMax}
              onChange={(event) =>
                handleSettingsChange({
                  massageLabAstralFlowFlowMax: Number(event.target.value),
                })
              }
              aria-label="Astral Flow flow max"
            />
          </label>
        </>
      )}

      {option.id === "massage-lab-deep-space-nebula" && (
        <>
          <label className={styles.rangeRow}>
            <span>Animation speed ({deepSpaceNebulaDisplaySpeed}%)</span>
            <input
              type="range"
              min={MASSAGE_LAB_DEEP_SPACE_NEBULA_DISPLAY_SPEED_MIN}
              max={MASSAGE_LAB_DEEP_SPACE_NEBULA_DISPLAY_SPEED_MAX}
              step={MASSAGE_LAB_DEEP_SPACE_NEBULA_DISPLAY_SPEED_STEP}
              value={deepSpaceNebulaDisplaySpeed}
              onChange={(event) =>
                handleSettingsChange({
                  massageLabDeepSpaceNebulaSpeed: getMassageLabDeepSpaceNebulaSourceSpeed(Number(event.target.value)),
                })
              }
              aria-label="Deep Space Nebula animation speed"
            />
          </label>
        </>
      )}

      {option.id === "massage-lab-grid-bloom" && (
        <>
          <label className={styles.rangeRow}>
            <span>Animation speed ({gridBloomDisplaySpeed}%)</span>
            <input
              type="range"
              min={MASSAGE_LAB_GRID_BLOOM_DISPLAY_SPEED_MIN}
              max={MASSAGE_LAB_GRID_BLOOM_DISPLAY_SPEED_MAX}
              step={MASSAGE_LAB_GRID_BLOOM_DISPLAY_SPEED_STEP}
              value={gridBloomDisplaySpeed}
              onChange={(event) =>
                handleSettingsChange({
                  massageLabGridBloomSpeed: getMassageLabGridBloomSourceSpeed(Number(event.target.value)),
                })
              }
              aria-label="Grid Bloom animation speed"
            />
          </label>

          <label className={styles.rangeRow}>
            <span>Grid density ({massageLabGridBloomGridScale.toFixed(0)})</span>
            <input
              type="range"
              min="4"
              max="32"
              step="1"
              value={massageLabGridBloomGridScale}
              onChange={(event) =>
                handleSettingsChange({
                  massageLabGridBloomGridScale: Number(event.target.value),
                })
              }
              aria-label="Grid Bloom grid density"
            />
          </label>

          <label className={styles.rangeRow}>
            <span>Rotation speed ({massageLabGridBloomRotationSpeed.toFixed(1)}x)</span>
            <input
              type="range"
              min="-3"
              max="3"
              step="0.1"
              value={massageLabGridBloomRotationSpeed}
              onChange={(event) =>
                handleSettingsChange({
                  massageLabGridBloomRotationSpeed: Number(event.target.value),
                })
              }
              aria-label="Grid Bloom rotation speed"
            />
          </label>

          <label className={styles.rangeRow}>
            <span>Fade falloff ({massageLabGridBloomFadeFalloff.toFixed(1)})</span>
            <input
              type="range"
              min="1"
              max="24"
              step="0.5"
              value={massageLabGridBloomFadeFalloff}
              onChange={(event) =>
                handleSettingsChange({
                  massageLabGridBloomFadeFalloff: Number(event.target.value),
                })
              }
              aria-label="Grid Bloom fade falloff"
            />
          </label>

          <label className={styles.rangeRow}>
            <span>Distortion ({massageLabGridBloomDistortionAmount.toFixed(2)})</span>
            <input
              type="range"
              min="0"
              max="0.5"
              step="0.01"
              value={massageLabGridBloomDistortionAmount}
              onChange={(event) =>
                handleSettingsChange({
                  massageLabGridBloomDistortionAmount: Number(event.target.value),
                })
              }
              aria-label="Grid Bloom distortion"
            />
          </label>

          <label className={styles.rangeRow}>
            <span>Flow X ({massageLabGridBloomFlowSpeedX.toFixed(1)})</span>
            <input
              type="range"
              min="-2"
              max="2"
              step="0.1"
              value={massageLabGridBloomFlowSpeedX}
              onChange={(event) =>
                handleSettingsChange({
                  massageLabGridBloomFlowSpeedX: Number(event.target.value),
                })
              }
              aria-label="Grid Bloom flow X"
            />
          </label>

          <label className={styles.rangeRow}>
            <span>Flow Y ({massageLabGridBloomFlowSpeedY.toFixed(1)})</span>
            <input
              type="range"
              min="-2"
              max="2"
              step="0.1"
              value={massageLabGridBloomFlowSpeedY}
              onChange={(event) =>
                handleSettingsChange({
                  massageLabGridBloomFlowSpeedY: Number(event.target.value),
                })
              }
              aria-label="Grid Bloom flow Y"
            />
          </label>
        </>
      )}

      {option.id === "massage-lab-chrome-flow" && (
        <>
          <label className={styles.rangeRow}>
            <span>Flow speed ({liquidChromeFlowSpeed}%)</span>
            <input
              type="range"
              min={MASSAGE_LAB_LIQUID_CHROME_DISPLAY_FLOW_SPEED_MIN}
              max={MASSAGE_LAB_LIQUID_CHROME_DISPLAY_FLOW_SPEED_MAX}
              step={MASSAGE_LAB_LIQUID_CHROME_DISPLAY_FLOW_SPEED_STEP}
              value={liquidChromeFlowSpeed}
              onChange={(event) =>
                handleSettingsChange({
                  massageLabChromeFlowFlowSpeed: getMassageLabChromeFlowSourceFlowSpeed(Number(event.target.value)),
                })
              }
              aria-label="Liquid Chrome flow speed"
            />
          </label>

          <label className={styles.rangeRow}>
            <span>Time scale ({liquidChromeTimeScale}%)</span>
            <input
              type="range"
              min={MASSAGE_LAB_LIQUID_CHROME_DISPLAY_TIME_SCALE_MIN}
              max={MASSAGE_LAB_LIQUID_CHROME_DISPLAY_TIME_SCALE_MAX}
              step={MASSAGE_LAB_LIQUID_CHROME_DISPLAY_TIME_SCALE_STEP}
              value={liquidChromeTimeScale}
              onChange={(event) =>
                handleSettingsChange({
                  massageLabChromeFlowTimeScale: getMassageLabChromeFlowSourceTimeScale(Number(event.target.value)),
                })
              }
              aria-label="Liquid Chrome time scale"
            />
          </label>
        </>
      )}

      {option.id === "massage-lab-3d-globe" && (
        <>
          <label className={styles.selectRow}>
            <span>View style</span>
            <select
              value={massageLab3DGlobeViewStyle}
              onChange={(event) =>
                handleSettingsChange({
                  massageLab3DGlobeViewStyle: event.target.value as ChimerSettings["massageLab3DGlobeViewStyle"],
                })
              }
              aria-label="3D Globe view style"
            >
              <option value="realistic">Realistic</option>
              <option value="graphic">Graphic</option>
            </select>
          </label>

          {isGraphicGlobe ? (
            <>
              <label className={styles.rangeRow}>
                <span>Dot density ({Math.round(massageLab3DGlobeGraphicMapSamples / 1000)}k)</span>
                <input
                  type="range"
                  min="1000"
                  max="10000"
                  step="1000"
                  value={massageLab3DGlobeGraphicMapSamples}
                  onChange={(event) =>
                    handleSettingsChange({
                      massageLab3DGlobeGraphicMapSamples: Number(event.target.value),
                    })
                  }
                  aria-label="3D Globe graphic dot density"
                />
              </label>
            </>
          ) : (
            <></>
          )}

          {!followSun && (
            <>
              <label className={styles.rangeRow}>
                <span>
                  Rotation speed ({massageLab3DGlobeAutoRotateSpeed.toFixed(2)}
                  x)
                </span>
                <input
                  type="range"
                  min="0.01"
                  max="2"
                  step="0.01"
                  value={massageLab3DGlobeAutoRotateSpeed}
                  onChange={(event) =>
                    handleSettingsChange({
                      massageLab3DGlobeAutoRotateSpeed: Number(event.target.value),
                    })
                  }
                  aria-label="3D Globe rotation speed"
                />
              </label>
            </>
          )}

          <label className={styles.switchRow}>
            <span>Follow Sun</span>
            <input
              type="checkbox"
              checked={followSun}
              onChange={(event) =>
                handleSettingsChange({
                  massageLab3DGlobeLightingMode: event.target.checked ? "sun" : "manual",
                })
              }
              aria-label="3D Globe follow sun"
            />
          </label>

          <label className={styles.switchRow}>
            <span>Pan controls</span>
            <input
              type="checkbox"
              checked={massageLab3DGlobeEnablePan}
              onChange={(event) =>
                handleSettingsChange({
                  massageLab3DGlobeEnablePan: event.target.checked,
                })
              }
              aria-label="3D Globe pan controls"
            />
          </label>

          {massageLab3DGlobeEnablePan && (
            <>
              <label className={styles.rangeRow}>
                <span>Pan X Left/Right ({Math.round(massageLab3DGlobePanX)}%)</span>
                <input
                  type="range"
                  min="-50"
                  max="50"
                  step="1"
                  value={massageLab3DGlobePanX}
                  onChange={(event) =>
                    handleSettingsChange({
                      massageLab3DGlobePanX: Number(event.target.value),
                    })
                  }
                  aria-label="3D Globe pan X left right"
                />
              </label>

              <label className={styles.rangeRow}>
                <span>Pan Y Up/Down ({Math.round(massageLab3DGlobePanY)}%)</span>
                <input
                  type="range"
                  min="-50"
                  max="50"
                  step="1"
                  value={massageLab3DGlobePanY}
                  onChange={(event) =>
                    handleSettingsChange({
                      massageLab3DGlobePanY: Number(event.target.value),
                    })
                  }
                  aria-label="3D Globe pan Y up down"
                />
              </label>
            </>
          )}

          <label className={styles.rangeRow}>
            <span>Globe size ({massageLab3DGlobeScaleDisplayPercent}%)</span>
            <input
              type="range"
              min="1"
              max="100"
              step="1"
              value={massageLab3DGlobeScaleDisplayPercent}
              onChange={(event) =>
                handleSettingsChange({
                  massageLab3DGlobeScale: getMassageLab3DGlobeScaleFromDisplayPercent(Number(event.target.value)),
                })
              }
              aria-label="3D Globe size"
            />
          </label>

          {!isGraphicGlobe && (
            <label className={styles.rangeRow}>
              <span>Bump scale ({massageLab3DGlobeBumpScale.toFixed(1)})</span>
              <input
                type="range"
                min="0"
                max="3"
                step="0.1"
                value={massageLab3DGlobeBumpScale}
                onChange={(event) =>
                  handleSettingsChange({
                    massageLab3DGlobeBumpScale: Number(event.target.value),
                  })
                }
                aria-label="3D Globe bump scale"
              />
            </label>
          )}

          {!followSun && (
            <>
              <label className={styles.rangeRow}>
                <span>Ambient light ({massageLab3DGlobeAmbientIntensity.toFixed(1)})</span>
                <input
                  type="range"
                  min="0"
                  max="2"
                  step="0.1"
                  value={massageLab3DGlobeAmbientIntensity}
                  onChange={(event) =>
                    handleSettingsChange({
                      massageLab3DGlobeAmbientIntensity: Number(event.target.value),
                    })
                  }
                  aria-label="3D Globe ambient light"
                />
              </label>

              <label className={styles.rangeRow}>
                <span>Point light ({massageLab3DGlobePointLightIntensity.toFixed(1)})</span>
                <input
                  type="range"
                  min="0"
                  max="4"
                  step="0.1"
                  value={massageLab3DGlobePointLightIntensity}
                  onChange={(event) =>
                    handleSettingsChange({
                      massageLab3DGlobePointLightIntensity: Number(event.target.value),
                    })
                  }
                  aria-label="3D Globe point light"
                />
              </label>
            </>
          )}

          {!isGraphicGlobe && (
            <>
              <label className={styles.switchRow}>
                <span>Atmosphere</span>
                <input
                  type="checkbox"
                  checked={massageLab3DGlobeShowAtmosphere}
                  onChange={(event) =>
                    handleSettingsChange({
                      massageLab3DGlobeShowAtmosphere: event.target.checked,
                    })
                  }
                  aria-label="3D Globe show atmosphere"
                />
              </label>

              {massageLab3DGlobeShowAtmosphere && (
                <>
                  <label className={styles.rangeRow}>
                    <span>Atmosphere ({massageLab3DGlobeAtmosphereIntensity.toFixed(1)})</span>
                    <input
                      type="range"
                      min="0"
                      max="2"
                      step="0.1"
                      value={massageLab3DGlobeAtmosphereIntensity}
                      onChange={(event) =>
                        handleSettingsChange({
                          massageLab3DGlobeAtmosphereIntensity: Number(event.target.value),
                        })
                      }
                      aria-label="3D Globe atmosphere intensity"
                    />
                  </label>
                  <label className={styles.rangeRow}>
                    <span>Atmosphere blur ({massageLab3DGlobeAtmosphereBlur.toFixed(1)})</span>
                    <input
                      type="range"
                      min="0.5"
                      max="5"
                      step="0.1"
                      value={massageLab3DGlobeAtmosphereBlur}
                      onChange={(event) =>
                        handleSettingsChange({
                          massageLab3DGlobeAtmosphereBlur: Number(event.target.value),
                        })
                      }
                      aria-label="3D Globe atmosphere blur"
                    />
                  </label>
                </>
              )}

              <label className={styles.switchRow}>
                <span>Wireframe</span>
                <input
                  type="checkbox"
                  checked={massageLab3DGlobeShowWireframe}
                  onChange={(event) =>
                    handleSettingsChange({
                      massageLab3DGlobeShowWireframe: event.target.checked,
                    })
                  }
                  aria-label="3D Globe show wireframe"
                />
              </label>

              {massageLab3DGlobeShowWireframe && <></>}
            </>
          )}

          <label className={styles.switchRow}>
            <span>Location marker</span>
            <input
              type="checkbox"
              checked={massageLab3DGlobeMarkerEnabled}
              onChange={(event) =>
                handleSettingsChange({
                  massageLab3DGlobeMarkerEnabled: event.target.checked,
                })
              }
              aria-label="3D Globe location marker"
            />
          </label>

          {massageLab3DGlobeMarkerEnabled && (
            <>
              <div className={styles.locationGrid}>
                <label className={styles.textField}>
                  <span>Latitude</span>
                  <input
                    type="number"
                    min="-90"
                    max="90"
                    step="0.0001"
                    value={globeMarkerDraft.latitude}
                    onChange={(event) => setGlobeMarkerDraft((current) => ({
                      ...current,
                      latitude: event.target.value,
                    }))}
                    onBlur={() => commitGlobeCoordinate("latitude")}
                    onKeyDown={(event) => {
                      if (event.key === "Enter") event.currentTarget.blur()
                    }}
                    aria-label="3D Globe marker latitude"
                  />
                </label>
                <label className={styles.textField}>
                  <span>Longitude</span>
                  <input
                    type="number"
                    min="-180"
                    max="180"
                    step="0.0001"
                    value={globeMarkerDraft.longitude}
                    onChange={(event) => setGlobeMarkerDraft((current) => ({
                      ...current,
                      longitude: event.target.value,
                    }))}
                    onBlur={() => commitGlobeCoordinate("longitude")}
                    onKeyDown={(event) => {
                      if (event.key === "Enter") event.currentTarget.blur()
                    }}
                    aria-label="3D Globe marker longitude"
                  />
                </label>
              </div>
              <button type="button" className={`${styles.inlineButton} ${styles.tactileButton}`} onClick={getCurrentLocationForGlobe}>
                Use my location
              </button>
              {globeLocationMessage ? (
                <p className={styles.locationStatus} role="status" aria-live="polite">
                  {globeLocationMessage}
                </p>
              ) : null}
              <label className={styles.textField}>
                <span>Marker label</span>
                <input
                  type="text"
                  placeholder="Optional"
                  value={massageLab3DGlobeMarkerLabel}
                  onChange={(event) =>
                    handleSettingsChange({
                      massageLab3DGlobeMarkerLabel: event.target.value,
                    })
                  }
                  aria-label="3D Globe marker label"
                />
              </label>
              <label className={styles.selectRow}>
                <span>Marker icon</span>
                <select
                  value={massageLab3DGlobeMarkerIcon}
                  onChange={(event) =>
                    handleSettingsChange({
                      massageLab3DGlobeMarkerIcon: event.target.value as ChimerSettings["massageLab3DGlobeMarkerIcon"],
                    })
                  }
                  aria-label="3D Globe marker icon"
                >
                  <option value="pin">Pin</option>
                  <option value="person">Person</option>
                  <option value="heart">Heart</option>
                  <option value="star">Star</option>
                  <option value="home">Home</option>
                </select>
              </label>
              <label className={styles.rangeRow}>
                <span>Marker size ({Math.round(massageLab3DGlobeMarkerSize * 100)}%)</span>
                <input
                  type="range"
                  min="0.03"
                  max="0.16"
                  step="0.005"
                  value={massageLab3DGlobeMarkerSize}
                  onChange={(event) =>
                    handleSettingsChange({
                      massageLab3DGlobeMarkerSize: Number(event.target.value),
                    })
                  }
                  aria-label="3D Globe marker size"
                />
              </label>
            </>
          )}
        </>
      )}

      {option.id === "massage-lab-retro-grid" && (
        <>
          <label className={styles.rangeRow}>
            <span>Angle ({massageLabRetroGridAngle.toFixed(0)} deg)</span>
            <input
              type="range"
              min="1"
              max="89"
              step="1"
              value={massageLabRetroGridAngle}
              onChange={(event) =>
                handleSettingsChange({
                  massageLabRetroGridAngle: Number(event.target.value),
                })
              }
              aria-label="Endless Perspective angle"
            />
          </label>

          <label className={styles.rangeRow}>
            <span>Cell size ({massageLabRetroGridCellSize.toFixed(0)}px)</span>
            <input
              type="range"
              min="12"
              max="160"
              step="1"
              value={massageLabRetroGridCellSize}
              onChange={(event) =>
                handleSettingsChange({
                  massageLabRetroGridCellSize: Number(event.target.value),
                })
              }
              aria-label="Endless Perspective cell size"
            />
          </label>

          <label className={styles.rangeRow}>
            <span>Grid opacity ({Math.round(massageLabRetroGridOpacity * 100)}%)</span>
            <input
              type="range"
              min="0.05"
              max="1"
              step="0.01"
              value={massageLabRetroGridOpacity}
              onChange={(event) =>
                handleSettingsChange({
                  massageLabRetroGridOpacity: Number(event.target.value),
                })
              }
              aria-label="Endless Perspective opacity"
            />
          </label>
        </>
      )}

      {option.id === "massage-lab-aerial-rays" && (
        <>
          <label className={styles.rangeRow}>
            <span>Ray count ({massageLabAerialRaysCount})</span>
            <input
              type="range"
              min="1"
              max="20"
              step="1"
              value={massageLabAerialRaysCount}
              onChange={(event) =>
                handleSettingsChange({
                  massageLabAerialRaysCount: Number(event.target.value),
                })
              }
              aria-label="Light Rays count"
            />
          </label>

          <label className={styles.rangeRow}>
            <span>Blur ({massageLabAerialRaysBlur.toFixed(0)}px)</span>
            <input
              type="range"
              min="0"
              max="80"
              step="1"
              value={massageLabAerialRaysBlur}
              onChange={(event) =>
                handleSettingsChange({
                  massageLabAerialRaysBlur: Number(event.target.value),
                })
              }
              aria-label="Light Rays blur"
            />
          </label>

          <label className={styles.rangeRow}>
            <span>Speed ({massageLabAerialRaysSpeed.toFixed(1)}s)</span>
            <input
              type="range"
              min="2"
              max="40"
              step="0.5"
              value={massageLabAerialRaysSpeed}
              onChange={(event) =>
                handleSettingsChange({
                  massageLabAerialRaysSpeed: Number(event.target.value),
                })
              }
              aria-label="Light Rays speed"
            />
          </label>

          <label className={styles.rangeRow}>
            <span>Ray length ({massageLabAerialRaysLength.toFixed(0)}vh)</span>
            <input
              type="range"
              min="24"
              max="120"
              step="1"
              value={massageLabAerialRaysLength}
              onChange={(event) =>
                handleSettingsChange({
                  massageLabAerialRaysLength: Number(event.target.value),
                })
              }
              aria-label="Light Rays length"
            />
          </label>

          <label className={styles.rangeRow}>
            <span>Ray opacity ({Math.round(massageLabAerialRaysOpacity * 100)}%)</span>
            <input
              type="range"
              min="0.05"
              max="1"
              step="0.01"
              value={massageLabAerialRaysOpacity}
              onChange={(event) =>
                handleSettingsChange({
                  massageLabAerialRaysOpacity: Number(event.target.value),
                })
              }
              aria-label="Light Rays opacity"
            />
          </label>
        </>
      )}

      {option.id === "massage-lab-wave-current" && (
        <>
          <label className={styles.rangeRow}>
            <span>Speed X ({wavesSpeedX}%)</span>
            <input
              type="range"
              min={MASSAGE_LAB_WAVES_DISPLAY_SPEED_MIN}
              max={MASSAGE_LAB_WAVES_DISPLAY_SPEED_MAX}
              step={MASSAGE_LAB_WAVES_DISPLAY_SPEED_STEP}
              value={wavesSpeedX}
              onChange={(event) =>
                handleSettingsChange({
                  massageLabWaveCurrentSpeedX: getMassageLabWaveCurrentSourceSpeed(Number(event.target.value)),
                })
              }
              aria-label="Waves speed X"
            />
          </label>

          <label className={styles.rangeRow}>
            <span>Speed Y ({wavesSpeedY}%)</span>
            <input
              type="range"
              min={MASSAGE_LAB_WAVES_DISPLAY_SPEED_MIN}
              max={MASSAGE_LAB_WAVES_DISPLAY_SPEED_MAX}
              step={MASSAGE_LAB_WAVES_DISPLAY_SPEED_STEP}
              value={wavesSpeedY}
              onChange={(event) =>
                handleSettingsChange({
                  massageLabWaveCurrentSpeedY: getMassageLabWaveCurrentSourceSpeed(Number(event.target.value)),
                })
              }
              aria-label="Waves speed Y"
            />
          </label>

          <label className={styles.rangeRow}>
            <span>Amplitude ({massageLabWaveCurrentAmplitude.toFixed(0)})</span>
            <input
              type="range"
              min="8"
              max="64"
              step="1"
              value={massageLabWaveCurrentAmplitude}
              onChange={(event) =>
                handleSettingsChange({
                  massageLabWaveCurrentAmplitude: Number(event.target.value),
                })
              }
              aria-label="Waves amplitude"
            />
          </label>
        </>
      )}

      {option.id === "massage-lab-ferrofluid" && (
        <>
          <label className={styles.selectRow}>
            <span>Flow direction</span>
            <select
              value={massageLabFerrofluidFlowDirection}
              onChange={(event) =>
                handleSettingsChange({
                  massageLabFerrofluidFlowDirection: event.target.value as ChimerSettings["massageLabFerrofluidFlowDirection"],
                })
              }
              aria-label="Ferrofluid flow direction"
            >
              <option value="down">Down</option>
              <option value="up">Up</option>
              <option value="left">Left</option>
              <option value="right">Right</option>
            </select>
          </label>

          <label className={styles.rangeRow}>
            <span>Animation speed ({massageLabFerrofluidSpeed.toFixed(2)}x)</span>
            <input
              type="range"
              min="0.05"
              max="2"
              step="0.05"
              value={massageLabFerrofluidSpeed}
              onChange={(event) =>
                handleSettingsChange({
                  massageLabFerrofluidSpeed: Number(event.target.value),
                })
              }
              aria-label="Ferrofluid animation speed"
            />
          </label>

          <label className={styles.rangeRow}>
            <span>Scale ({massageLabFerrofluidScale.toFixed(1)})</span>
            <input
              type="range"
              min="0.5"
              max="4"
              step="0.1"
              value={massageLabFerrofluidScale}
              onChange={(event) =>
                handleSettingsChange({
                  massageLabFerrofluidScale: Number(event.target.value),
                })
              }
              aria-label="Ferrofluid scale"
            />
          </label>

          <label className={styles.rangeRow}>
            <span>Turbulence ({massageLabFerrofluidTurbulence.toFixed(2)})</span>
            <input
              type="range"
              min="0"
              max="2"
              step="0.05"
              value={massageLabFerrofluidTurbulence}
              onChange={(event) =>
                handleSettingsChange({
                  massageLabFerrofluidTurbulence: Number(event.target.value),
                })
              }
              aria-label="Ferrofluid turbulence"
            />
          </label>

          <label className={styles.rangeRow}>
            <span>Fluidity ({massageLabFerrofluidFluidity.toFixed(3)})</span>
            <input
              type="range"
              min="0.001"
              max="0.4"
              step="0.001"
              value={massageLabFerrofluidFluidity}
              onChange={(event) =>
                handleSettingsChange({
                  massageLabFerrofluidFluidity: Number(event.target.value),
                })
              }
              aria-label="Ferrofluid fluidity"
            />
          </label>

          <label className={styles.rangeRow}>
            <span>Rim width ({massageLabFerrofluidRimWidth.toFixed(2)})</span>
            <input
              type="range"
              min="0.03"
              max="0.5"
              step="0.01"
              value={massageLabFerrofluidRimWidth}
              onChange={(event) =>
                handleSettingsChange({
                  massageLabFerrofluidRimWidth: Number(event.target.value),
                })
              }
              aria-label="Ferrofluid rim width"
            />
          </label>

          <label className={styles.rangeRow}>
            <span>Sharpness ({massageLabFerrofluidSharpness.toFixed(1)})</span>
            <input
              type="range"
              min="0.5"
              max="6"
              step="0.1"
              value={massageLabFerrofluidSharpness}
              onChange={(event) =>
                handleSettingsChange({
                  massageLabFerrofluidSharpness: Number(event.target.value),
                })
              }
              aria-label="Ferrofluid sharpness"
            />
          </label>

          <label className={styles.rangeRow}>
            <span>Shimmer ({massageLabFerrofluidShimmer.toFixed(1)})</span>
            <input
              type="range"
              min="0"
              max="4"
              step="0.1"
              value={massageLabFerrofluidShimmer}
              onChange={(event) =>
                handleSettingsChange({
                  massageLabFerrofluidShimmer: Number(event.target.value),
                })
              }
              aria-label="Ferrofluid shimmer"
            />
          </label>

          <label className={styles.rangeRow}>
            <span>Glow ({massageLabFerrofluidGlow.toFixed(1)})</span>
            <input
              type="range"
              min="0.1"
              max="5"
              step="0.1"
              value={massageLabFerrofluidGlow}
              onChange={(event) =>
                handleSettingsChange({
                  massageLabFerrofluidGlow: Number(event.target.value),
                })
              }
              aria-label="Ferrofluid glow"
            />
          </label>

          <label className={styles.rangeRow}>
            <span>Opacity ({Math.round(massageLabFerrofluidOpacity * 100)}%)</span>
            <input
              type="range"
              min="0.05"
              max="1"
              step="0.01"
              value={massageLabFerrofluidOpacity}
              onChange={(event) =>
                handleSettingsChange({
                  massageLabFerrofluidOpacity: Number(event.target.value),
                })
              }
              aria-label="Ferrofluid opacity"
            />
          </label>
        </>
      )}

      {option.id === "massage-lab-lightfall" && (
        <>
          <label className={styles.rangeRow}>
            <span>Animation speed ({massageLabLightfallSpeed.toFixed(2)}x)</span>
            <input
              type="range"
              min="0.05"
              max="2"
              step="0.05"
              value={massageLabLightfallSpeed}
              onChange={(event) =>
                handleSettingsChange({
                  massageLabLightfallSpeed: Number(event.target.value),
                })
              }
              aria-label="Lightfall animation speed"
            />
          </label>

          <label className={styles.rangeRow}>
            <span>Streak count ({massageLabLightfallStreakCount.toFixed(0)})</span>
            <input
              type="range"
              min="1"
              max="16"
              step="1"
              value={massageLabLightfallStreakCount}
              onChange={(event) =>
                handleSettingsChange({
                  massageLabLightfallStreakCount: Number(event.target.value),
                })
              }
              aria-label="Lightfall streak count"
            />
          </label>

          <label className={styles.rangeRow}>
            <span>Streak width ({massageLabLightfallStreakWidth.toFixed(1)})</span>
            <input
              type="range"
              min="0.2"
              max="3"
              step="0.1"
              value={massageLabLightfallStreakWidth}
              onChange={(event) =>
                handleSettingsChange({
                  massageLabLightfallStreakWidth: Number(event.target.value),
                })
              }
              aria-label="Lightfall streak width"
            />
          </label>

          <label className={styles.rangeRow}>
            <span>Streak length ({massageLabLightfallStreakLength.toFixed(1)})</span>
            <input
              type="range"
              min="0.2"
              max="3"
              step="0.1"
              value={massageLabLightfallStreakLength}
              onChange={(event) =>
                handleSettingsChange({
                  massageLabLightfallStreakLength: Number(event.target.value),
                })
              }
              aria-label="Lightfall streak length"
            />
          </label>

          <label className={styles.rangeRow}>
            <span>Glow ({massageLabLightfallGlow.toFixed(1)})</span>
            <input
              type="range"
              min="0.1"
              max="3"
              step="0.1"
              value={massageLabLightfallGlow}
              onChange={(event) =>
                handleSettingsChange({
                  massageLabLightfallGlow: Number(event.target.value),
                })
              }
              aria-label="Lightfall glow"
            />
          </label>

          <label className={styles.rangeRow}>
            <span>Density ({massageLabLightfallDensity.toFixed(2)})</span>
            <input
              type="range"
              min="0.05"
              max="2"
              step="0.05"
              value={massageLabLightfallDensity}
              onChange={(event) =>
                handleSettingsChange({
                  massageLabLightfallDensity: Number(event.target.value),
                })
              }
              aria-label="Lightfall density"
            />
          </label>

          <label className={styles.rangeRow}>
            <span>Twinkle ({Math.round(massageLabLightfallTwinkle * 100)}%)</span>
            <input
              type="range"
              min="0"
              max="1"
              step="0.05"
              value={massageLabLightfallTwinkle}
              onChange={(event) =>
                handleSettingsChange({
                  massageLabLightfallTwinkle: Number(event.target.value),
                })
              }
              aria-label="Lightfall twinkle"
            />
          </label>

          <label className={styles.rangeRow}>
            <span>Zoom ({massageLabLightfallZoom.toFixed(1)})</span>
            <input
              type="range"
              min="1"
              max="6"
              step="0.1"
              value={massageLabLightfallZoom}
              onChange={(event) =>
                handleSettingsChange({
                  massageLabLightfallZoom: Number(event.target.value),
                })
              }
              aria-label="Lightfall zoom"
            />
          </label>

          <label className={styles.rangeRow}>
            <span>Background glow ({massageLabLightfallBackgroundGlow.toFixed(2)})</span>
            <input
              type="range"
              min="0"
              max="1.5"
              step="0.05"
              value={massageLabLightfallBackgroundGlow}
              onChange={(event) =>
                handleSettingsChange({
                  massageLabLightfallBackgroundGlow: Number(event.target.value),
                })
              }
              aria-label="Lightfall background glow"
            />
          </label>

          <label className={styles.rangeRow}>
            <span>Opacity ({Math.round(massageLabLightfallOpacity * 100)}%)</span>
            <input
              type="range"
              min="0.05"
              max="1"
              step="0.01"
              value={massageLabLightfallOpacity}
              onChange={(event) =>
                handleSettingsChange({
                  massageLabLightfallOpacity: Number(event.target.value),
                })
              }
              aria-label="Lightfall opacity"
            />
          </label>

          <label className={styles.switchRow}>
            <span>Cursor glow</span>
            <input
              type="checkbox"
              checked={massageLabLightfallCursorEnabled}
              onChange={(event) =>
                handleSettingsChange({
                  massageLabLightfallCursorEnabled: event.target.checked,
                })
              }
              aria-label="Lightfall cursor glow"
            />
          </label>

          {massageLabLightfallCursorEnabled && (
            <>
              <label className={styles.rangeRow}>
                <span>Cursor strength ({massageLabLightfallCursorStrength.toFixed(2)})</span>
                <input
                  type="range"
                  min="0"
                  max="2"
                  step="0.05"
                  value={massageLabLightfallCursorStrength}
                  onChange={(event) =>
                    handleSettingsChange({
                      massageLabLightfallCursorStrength: Number(event.target.value),
                    })
                  }
                  aria-label="Lightfall cursor strength"
                />
              </label>

              <label className={styles.rangeRow}>
                <span>Cursor radius ({massageLabLightfallCursorRadius.toFixed(2)})</span>
                <input
                  type="range"
                  min="0.05"
                  max="3"
                  step="0.05"
                  value={massageLabLightfallCursorRadius}
                  onChange={(event) =>
                    handleSettingsChange({
                      massageLabLightfallCursorRadius: Number(event.target.value),
                    })
                  }
                  aria-label="Lightfall cursor radius"
                />
              </label>

              <label className={styles.rangeRow}>
                <span>Cursor smoothing ({massageLabLightfallCursorDampening.toFixed(2)})</span>
                <input
                  type="range"
                  min="0"
                  max="1"
                  step="0.05"
                  value={massageLabLightfallCursorDampening}
                  onChange={(event) =>
                    handleSettingsChange({
                      massageLabLightfallCursorDampening: Number(event.target.value),
                    })
                  }
                  aria-label="Lightfall cursor smoothing"
                />
              </label>
            </>
          )}
        </>
      )}

      {option.id === "massage-lab-liquid-ether" && (
        <>
          <label className={styles.switchRow}>
            <span>Cursor fluid push</span>
            <input
              type="checkbox"
              checked={massageLabLiquidEtherCursorEnabled}
              onChange={(event) =>
                handleSettingsChange({
                  massageLabLiquidEtherCursorEnabled: event.target.checked,
                })
              }
              aria-label="Liquid Ether cursor fluid push"
            />
          </label>

          {massageLabLiquidEtherCursorEnabled && (
            <>
              <label className={styles.rangeRow}>
                <span>Mouse force ({massageLabLiquidEtherMouseForce.toFixed(0)})</span>
                <input
                  type="range"
                  min="0"
                  max="80"
                  step="1"
                  value={massageLabLiquidEtherMouseForce}
                  onChange={(event) =>
                    handleSettingsChange({
                      massageLabLiquidEtherMouseForce: Number(event.target.value),
                    })
                  }
                  aria-label="Liquid Ether mouse force"
                />
              </label>

              <label className={styles.rangeRow}>
                <span>Cursor size ({massageLabLiquidEtherCursorSize.toFixed(0)}px)</span>
                <input
                  type="range"
                  min="20"
                  max="280"
                  step="5"
                  value={massageLabLiquidEtherCursorSize}
                  onChange={(event) =>
                    handleSettingsChange({
                      massageLabLiquidEtherCursorSize: Number(event.target.value),
                    })
                  }
                  aria-label="Liquid Ether cursor size"
                />
              </label>
            </>
          )}

          <label className={styles.switchRow}>
            <span>Motion</span>
            <input
              type="checkbox"
              checked={massageLabLiquidEtherAutoDemo}
              onChange={(event) =>
                handleSettingsChange({
                  massageLabLiquidEtherAutoDemo: event.target.checked,
                })
              }
              aria-label="Liquid Ether motion"
            />
          </label>

          {massageLabLiquidEtherAutoDemo && (
            <>
              <label className={styles.rangeRow}>
                <span>Speed ({massageLabLiquidEtherAutoSpeed.toFixed(2)}x)</span>
                <input
                  type="range"
                  min="0.05"
                  max="2"
                  step="0.05"
                  value={massageLabLiquidEtherAutoSpeed}
                  onChange={(event) =>
                    handleSettingsChange({
                      massageLabLiquidEtherAutoSpeed: Number(event.target.value),
                    })
                  }
                  aria-label="Liquid Ether speed"
                />
              </label>

              <label className={styles.rangeRow}>
                <span>Intensity ({massageLabLiquidEtherAutoIntensity.toFixed(1)})</span>
                <input
                  type="range"
                  min="0"
                  max="5"
                  step="0.1"
                  value={massageLabLiquidEtherAutoIntensity}
                  onChange={(event) =>
                    handleSettingsChange({
                      massageLabLiquidEtherAutoIntensity: Number(event.target.value),
                    })
                  }
                  aria-label="Liquid Ether intensity"
                />
              </label>

              <label className={styles.rangeRow}>
                <span>Resume ({(massageLabLiquidEtherAutoResumeDelay / 1000).toFixed(1)}s)</span>
                <input
                  type="range"
                  min="250"
                  max="5000"
                  step="250"
                  value={massageLabLiquidEtherAutoResumeDelay}
                  onChange={(event) =>
                    handleSettingsChange({
                      massageLabLiquidEtherAutoResumeDelay: Number(event.target.value),
                    })
                  }
                  aria-label="Liquid Ether resume delay"
                />
              </label>

              <label className={styles.rangeRow}>
                <span>
                  Ramp ({massageLabLiquidEtherAutoRampDuration.toFixed(1)}
                  s)
                </span>
                <input
                  type="range"
                  min="0"
                  max="3"
                  step="0.1"
                  value={massageLabLiquidEtherAutoRampDuration}
                  onChange={(event) =>
                    handleSettingsChange({
                      massageLabLiquidEtherAutoRampDuration: Number(event.target.value),
                    })
                  }
                  aria-label="Liquid Ether ramp duration"
                />
              </label>
            </>
          )}

          <label className={styles.switchRow}>
            <span>Viscous fluid</span>
            <input
              type="checkbox"
              checked={massageLabLiquidEtherIsViscous}
              onChange={(event) =>
                handleSettingsChange({
                  massageLabLiquidEtherIsViscous: event.target.checked,
                })
              }
              aria-label="Liquid Ether viscous fluid"
            />
          </label>

          {massageLabLiquidEtherIsViscous && (
            <label className={styles.rangeRow}>
              <span>Viscosity ({massageLabLiquidEtherViscous.toFixed(0)})</span>
              <input
                type="range"
                min="0"
                max="80"
                step="1"
                value={massageLabLiquidEtherViscous}
                onChange={(event) =>
                  handleSettingsChange({
                    massageLabLiquidEtherViscous: Number(event.target.value),
                  })
                }
                aria-label="Liquid Ether viscosity"
              />
            </label>
          )}

          <label className={styles.rangeRow}>
            <span>Viscous iterations ({massageLabLiquidEtherIterationsViscous.toFixed(0)})</span>
            <input
              type="range"
              min="4"
              max="64"
              step="1"
              value={massageLabLiquidEtherIterationsViscous}
              onChange={(event) =>
                handleSettingsChange({
                  massageLabLiquidEtherIterationsViscous: Number(event.target.value),
                })
              }
              aria-label="Liquid Ether viscous iterations"
            />
          </label>

          <label className={styles.rangeRow}>
            <span>Poisson iterations ({massageLabLiquidEtherIterationsPoisson.toFixed(0)})</span>
            <input
              type="range"
              min="4"
              max="64"
              step="1"
              value={massageLabLiquidEtherIterationsPoisson}
              onChange={(event) =>
                handleSettingsChange({
                  massageLabLiquidEtherIterationsPoisson: Number(event.target.value),
                })
              }
              aria-label="Liquid Ether Poisson iterations"
            />
          </label>

          <label className={styles.rangeRow}>
            <span>Delta time ({massageLabLiquidEtherDt.toFixed(3)})</span>
            <input
              type="range"
              min="0.004"
              max="0.04"
              step="0.001"
              value={massageLabLiquidEtherDt}
              onChange={(event) =>
                handleSettingsChange({
                  massageLabLiquidEtherDt: Number(event.target.value),
                })
              }
              aria-label="Liquid Ether delta time"
            />
          </label>

          <label className={styles.rangeRow}>
            <span>Resolution ({massageLabLiquidEtherResolution.toFixed(2)})</span>
            <input
              type="range"
              min="0.2"
              max="1"
              step="0.05"
              value={massageLabLiquidEtherResolution}
              onChange={(event) =>
                handleSettingsChange({
                  massageLabLiquidEtherResolution: Number(event.target.value),
                })
              }
              aria-label="Liquid Ether resolution"
            />
          </label>

          <label className={styles.switchRow}>
            <span>BFECC advection</span>
            <input
              type="checkbox"
              checked={massageLabLiquidEtherBfecc}
              onChange={(event) =>
                handleSettingsChange({
                  massageLabLiquidEtherBfecc: event.target.checked,
                })
              }
              aria-label="Liquid Ether BFECC advection"
            />
          </label>

          <label className={styles.switchRow}>
            <span>Bounce edges</span>
            <input
              type="checkbox"
              checked={massageLabLiquidEtherIsBounce}
              onChange={(event) =>
                handleSettingsChange({
                  massageLabLiquidEtherIsBounce: event.target.checked,
                })
              }
              aria-label="Liquid Ether bounce edges"
            />
          </label>

          <label className={styles.rangeRow}>
            <span>Opacity ({Math.round(massageLabLiquidEtherOpacity * 100)}%)</span>
            <input
              type="range"
              min="0.05"
              max="1"
              step="0.01"
              value={massageLabLiquidEtherOpacity}
              onChange={(event) =>
                handleSettingsChange({
                  massageLabLiquidEtherOpacity: Number(event.target.value),
                })
              }
              aria-label="Liquid Ether opacity"
            />
          </label>
        </>
      )}

      {option.id === "massage-lab-prism" && (
        <>
          <label className={styles.selectRow}>
            <span>Rotation mode</span>
            <select
              value={massageLabPrismAnimationType}
              onChange={(event) =>
                handleSettingsChange({
                  massageLabPrismAnimationType: event.target.value as MassageLabPrismAnimationType,
                })
              }
              aria-label="Prism rotation mode"
            >
              <option value="rotate">Source rotate</option>
              <option value="3drotate">3D rotate</option>
              <option value="hover">Hover cursor</option>
            </select>
          </label>

          <label className={styles.rangeRow}>
            <span>Height ({massageLabPrismHeight.toFixed(1)})</span>
            <input
              type="range"
              min="0.5"
              max="8"
              step="0.1"
              value={massageLabPrismHeight}
              onChange={(event) =>
                handleSettingsChange({
                  massageLabPrismHeight: Number(event.target.value),
                })
              }
              aria-label="Prism height"
            />
          </label>

          <label className={styles.rangeRow}>
            <span>Base width ({massageLabPrismBaseWidth.toFixed(1)})</span>
            <input
              type="range"
              min="0.5"
              max="10"
              step="0.1"
              value={massageLabPrismBaseWidth}
              onChange={(event) =>
                handleSettingsChange({
                  massageLabPrismBaseWidth: Number(event.target.value),
                })
              }
              aria-label="Prism base width"
            />
          </label>

          <label className={styles.rangeRow}>
            <span>Glow ({massageLabPrismGlow.toFixed(2)})</span>
            <input
              type="range"
              min="0"
              max="3"
              step="0.05"
              value={massageLabPrismGlow}
              onChange={(event) =>
                handleSettingsChange({
                  massageLabPrismGlow: Number(event.target.value),
                })
              }
              aria-label="Prism glow"
            />
          </label>

          <label className={styles.rangeRow}>
            <span>Bloom ({massageLabPrismBloom.toFixed(2)})</span>
            <input
              type="range"
              min="0"
              max="3"
              step="0.05"
              value={massageLabPrismBloom}
              onChange={(event) =>
                handleSettingsChange({
                  massageLabPrismBloom: Number(event.target.value),
                })
              }
              aria-label="Prism bloom"
            />
          </label>

          <label className={styles.rangeRow}>
            <span>Noise ({massageLabPrismNoise.toFixed(2)})</span>
            <input
              type="range"
              min="0"
              max="1"
              step="0.02"
              value={massageLabPrismNoise}
              onChange={(event) =>
                handleSettingsChange({
                  massageLabPrismNoise: Number(event.target.value),
                })
              }
              aria-label="Prism noise"
            />
          </label>

          <label className={styles.rangeRow}>
            <span>Scale ({massageLabPrismScale.toFixed(1)})</span>
            <input
              type="range"
              min="0.5"
              max="7"
              step="0.1"
              value={massageLabPrismScale}
              onChange={(event) =>
                handleSettingsChange({
                  massageLabPrismScale: Number(event.target.value),
                })
              }
              aria-label="Prism scale"
            />
          </label>

          <label className={styles.rangeRow}>
            <span>Hue shift ({massageLabPrismHueShift.toFixed(2)})</span>
            <input
              type="range"
              min="-3.1416"
              max="3.1416"
              step="0.05"
              value={massageLabPrismHueShift}
              onChange={(event) =>
                handleSettingsChange({
                  massageLabPrismHueShift: Number(event.target.value),
                })
              }
              aria-label="Prism hue shift"
            />
          </label>

          <label className={styles.rangeRow}>
            <span>Color frequency ({massageLabPrismColorFrequency.toFixed(2)})</span>
            <input
              type="range"
              min="0.1"
              max="3"
              step="0.05"
              value={massageLabPrismColorFrequency}
              onChange={(event) =>
                handleSettingsChange({
                  massageLabPrismColorFrequency: Number(event.target.value),
                })
              }
              aria-label="Prism color frequency"
            />
          </label>

          <label className={styles.rangeRow}>
            <span>Time scale ({massageLabPrismTimeScale.toFixed(2)}x)</span>
            <input
              type="range"
              min="0"
              max="2"
              step="0.05"
              value={massageLabPrismTimeScale}
              onChange={(event) =>
                handleSettingsChange({
                  massageLabPrismTimeScale: Number(event.target.value),
                })
              }
              aria-label="Prism time scale"
            />
          </label>

          {massageLabPrismAnimationType === "hover" && (
            <>
              <label className={styles.rangeRow}>
                <span>Hover strength ({massageLabPrismHoverStrength.toFixed(1)})</span>
                <input
                  type="range"
                  min="0"
                  max="4"
                  step="0.1"
                  value={massageLabPrismHoverStrength}
                  onChange={(event) =>
                    handleSettingsChange({
                      massageLabPrismHoverStrength: Number(event.target.value),
                    })
                  }
                  aria-label="Prism hover strength"
                />
              </label>

              <label className={styles.rangeRow}>
                <span>Hover inertia ({massageLabPrismInertia.toFixed(2)})</span>
                <input
                  type="range"
                  min="0.01"
                  max="0.4"
                  step="0.01"
                  value={massageLabPrismInertia}
                  onChange={(event) =>
                    handleSettingsChange({
                      massageLabPrismInertia: Number(event.target.value),
                    })
                  }
                  aria-label="Prism hover inertia"
                />
              </label>
            </>
          )}

          <label className={styles.rangeRow}>
            <span>Offset X ({massageLabPrismOffsetX.toFixed(0)}px)</span>
            <input
              type="range"
              min="-400"
              max="400"
              step="10"
              value={massageLabPrismOffsetX}
              onChange={(event) =>
                handleSettingsChange({
                  massageLabPrismOffsetX: Number(event.target.value),
                })
              }
              aria-label="Prism horizontal offset"
            />
          </label>

          <label className={styles.rangeRow}>
            <span>Offset Y ({massageLabPrismOffsetY.toFixed(0)}px)</span>
            <input
              type="range"
              min="-400"
              max="400"
              step="10"
              value={massageLabPrismOffsetY}
              onChange={(event) =>
                handleSettingsChange({
                  massageLabPrismOffsetY: Number(event.target.value),
                })
              }
              aria-label="Prism vertical offset"
            />
          </label>

          <label className={styles.switchRow}>
            <span>Transparent blend</span>
            <input
              type="checkbox"
              checked={massageLabPrismTransparent}
              onChange={(event) =>
                handleSettingsChange({
                  massageLabPrismTransparent: event.target.checked,
                })
              }
              aria-label="Prism transparent blend"
            />
          </label>
        </>
      )}

      {option.id === "massage-lab-dark-veil" && (
        <>
          <label className={styles.rangeRow}>
            <span>Animation speed ({massageLabDarkVeilSpeed.toFixed(2)}x)</span>
            <input
              type="range"
              min="0"
              max="2"
              step="0.05"
              value={massageLabDarkVeilSpeed}
              onChange={(event) =>
                handleSettingsChange({
                  massageLabDarkVeilSpeed: Number(event.target.value),
                })
              }
              aria-label="Dark Veil animation speed"
            />
          </label>

          <label className={styles.rangeRow}>
            <span>Noise ({massageLabDarkVeilNoiseIntensity.toFixed(2)})</span>
            <input
              type="range"
              min="0"
              max="1"
              step="0.01"
              value={massageLabDarkVeilNoiseIntensity}
              onChange={(event) =>
                handleSettingsChange({
                  massageLabDarkVeilNoiseIntensity: Number(event.target.value),
                })
              }
              aria-label="Dark Veil noise intensity"
            />
          </label>

          <label className={styles.rangeRow}>
            <span>Scanline intensity ({massageLabDarkVeilScanlineIntensity.toFixed(2)})</span>
            <input
              type="range"
              min="0"
              max="1"
              step="0.01"
              value={massageLabDarkVeilScanlineIntensity}
              onChange={(event) =>
                handleSettingsChange({
                  massageLabDarkVeilScanlineIntensity: Number(event.target.value),
                })
              }
              aria-label="Dark Veil scanline intensity"
            />
          </label>

          <label className={styles.rangeRow}>
            <span>Scanline frequency ({massageLabDarkVeilScanlineFrequency.toFixed(1)})</span>
            <input
              type="range"
              min="0"
              max="40"
              step="0.5"
              value={massageLabDarkVeilScanlineFrequency}
              onChange={(event) =>
                handleSettingsChange({
                  massageLabDarkVeilScanlineFrequency: Number(event.target.value),
                })
              }
              aria-label="Dark Veil scanline frequency"
            />
          </label>

          <label className={styles.rangeRow}>
            <span>Warp ({massageLabDarkVeilWarpAmount.toFixed(2)})</span>
            <input
              type="range"
              min="0"
              max="2"
              step="0.01"
              value={massageLabDarkVeilWarpAmount}
              onChange={(event) =>
                handleSettingsChange({
                  massageLabDarkVeilWarpAmount: Number(event.target.value),
                })
              }
              aria-label="Dark Veil warp amount"
            />
          </label>

          <DarkVeilResolutionScaleControl
            value={massageLabDarkVeilResolutionScale}
            hapticsEnabled={hapticsEnabled}
            onChange={(value) => handleSettingsChange({ massageLabDarkVeilResolutionScale: value })}
          />
        </>
      )}

      {option.id === "massage-lab-light-pillar" && (
        <>
          <label className={styles.selectRow}>
            <span>Quality</span>
            <select
              value={massageLabLightPillarQuality}
              onChange={(event) =>
                handleSettingsChange({
                  massageLabLightPillarQuality: event.target.value as MassageLabLightPillarQuality,
                })
              }
              aria-label="Light Pillar quality"
            >
              <option value="low">Low</option>
              <option value="medium">Medium</option>
              <option value="high">High</option>
            </select>
          </label>

          <label className={styles.selectRow}>
            <span>Blend mode</span>
            <select
              value={massageLabLightPillarBlendMode}
              onChange={(event) =>
                handleSettingsChange({
                  massageLabLightPillarBlendMode: event.target.value as MassageLabLightPillarBlendMode,
                })
              }
              aria-label="Light Pillar blend mode"
            >
              <option value="screen">Screen</option>
              <option value="normal">Normal</option>
              <option value="lighten">Lighten</option>
              <option value="plus-lighter">Plus lighter</option>
            </select>
          </label>

          <label className={styles.rangeRow}>
            <span>Intensity ({massageLabLightPillarIntensity.toFixed(2)})</span>
            <input
              type="range"
              min="0.1"
              max="3"
              step="0.05"
              value={massageLabLightPillarIntensity}
              onChange={(event) =>
                handleSettingsChange({
                  massageLabLightPillarIntensity: Number(event.target.value),
                })
              }
              aria-label="Light Pillar intensity"
            />
          </label>

          <label className={styles.rangeRow}>
            <span>Rotation speed ({massageLabLightPillarRotationSpeed.toFixed(2)}x)</span>
            <input
              type="range"
              min="0"
              max="2"
              step="0.05"
              value={massageLabLightPillarRotationSpeed}
              onChange={(event) =>
                handleSettingsChange({
                  massageLabLightPillarRotationSpeed: Number(event.target.value),
                })
              }
              aria-label="Light Pillar rotation speed"
            />
          </label>

          <label className={styles.switchRow}>
            <span>Cursor rotation</span>
            <input
              type="checkbox"
              checked={massageLabLightPillarInteractive}
              onChange={(event) =>
                handleSettingsChange({
                  massageLabLightPillarInteractive: event.target.checked,
                })
              }
              aria-label="Light Pillar cursor rotation"
            />
          </label>

          <label className={styles.rangeRow}>
            <span>Glow amount ({massageLabLightPillarGlowAmount.toFixed(3)})</span>
            <input
              type="range"
              min="0.001"
              max="0.03"
              step="0.001"
              value={massageLabLightPillarGlowAmount}
              onChange={(event) =>
                handleSettingsChange({
                  massageLabLightPillarGlowAmount: Number(event.target.value),
                })
              }
              aria-label="Light Pillar glow amount"
            />
          </label>

          <label className={styles.rangeRow}>
            <span>Pillar width ({massageLabLightPillarWidth.toFixed(1)})</span>
            <input
              type="range"
              min="0.5"
              max="8"
              step="0.1"
              value={massageLabLightPillarWidth}
              onChange={(event) =>
                handleSettingsChange({
                  massageLabLightPillarWidth: Number(event.target.value),
                })
              }
              aria-label="Light Pillar width"
            />
          </label>

          <label className={styles.rangeRow}>
            <span>Pillar height ({massageLabLightPillarHeight.toFixed(2)})</span>
            <input
              type="range"
              min="0.1"
              max="2"
              step="0.05"
              value={massageLabLightPillarHeight}
              onChange={(event) =>
                handleSettingsChange({
                  massageLabLightPillarHeight: Number(event.target.value),
                })
              }
              aria-label="Light Pillar height"
            />
          </label>

          <label className={styles.rangeRow}>
            <span>Noise ({massageLabLightPillarNoiseIntensity.toFixed(2)})</span>
            <input
              type="range"
              min="0"
              max="1"
              step="0.01"
              value={massageLabLightPillarNoiseIntensity}
              onChange={(event) =>
                handleSettingsChange({
                  massageLabLightPillarNoiseIntensity: Number(event.target.value),
                })
              }
              aria-label="Light Pillar noise intensity"
            />
          </label>

          <label className={styles.rangeRow}>
            <span>Pillar rotation ({massageLabLightPillarRotation.toFixed(0)} deg)</span>
            <input
              type="range"
              min="-180"
              max="180"
              step="1"
              value={massageLabLightPillarRotation}
              onChange={(event) =>
                handleSettingsChange({
                  massageLabLightPillarRotation: Number(event.target.value),
                })
              }
              aria-label="Light Pillar rotation"
            />
          </label>
        </>
      )}

      {option.id === "massage-lab-silk" && (
        <>
          <label className={styles.rangeRow}>
            <span>Speed ({massageLabSilkSpeed.toFixed(1)}x)</span>
            <input
              type="range"
              min="0"
              max="10"
              step="0.1"
              value={massageLabSilkSpeed}
              onChange={(event) =>
                handleSettingsChange({
                  massageLabSilkSpeed: Number(event.target.value),
                })
              }
              aria-label="Silk speed"
            />
          </label>

          <label className={styles.rangeRow}>
            <span>Scale ({massageLabSilkScale.toFixed(2)})</span>
            <input
              type="range"
              min="0.2"
              max="4"
              step="0.05"
              value={massageLabSilkScale}
              onChange={(event) =>
                handleSettingsChange({
                  massageLabSilkScale: Number(event.target.value),
                })
              }
              aria-label="Silk scale"
            />
          </label>

          <label className={styles.rangeRow}>
            <span>Noise ({massageLabSilkNoiseIntensity.toFixed(2)})</span>
            <input
              type="range"
              min="0"
              max="4"
              step="0.05"
              value={massageLabSilkNoiseIntensity}
              onChange={(event) =>
                handleSettingsChange({
                  massageLabSilkNoiseIntensity: Number(event.target.value),
                })
              }
              aria-label="Silk noise intensity"
            />
          </label>

          <label className={styles.rangeRow}>
            <span>Rotation ({massageLabSilkRotation.toFixed(2)} rad)</span>
            <input
              type="range"
              min="-3.1416"
              max="3.1416"
              step="0.05"
              value={massageLabSilkRotation}
              onChange={(event) =>
                handleSettingsChange({
                  massageLabSilkRotation: Number(event.target.value),
                })
              }
              aria-label="Silk rotation"
            />
          </label>
        </>
      )}

      {option.id === "massage-lab-floating-lines" && (
        <>
          <label className={styles.selectRow}>
            <span>Blend mode</span>
            <select
              value={massageLabFloatingLinesBlendMode}
              onChange={(event) =>
                handleSettingsChange({
                  massageLabFloatingLinesBlendMode: event.target.value as MassageLabFloatingLinesBlendMode,
                })
              }
              aria-label="Floating Lines blend mode"
            >
              <option value="screen">Screen</option>
              <option value="normal">Normal</option>
              <option value="lighten">Lighten</option>
              <option value="plus-lighter">Plus lighter</option>
            </select>
          </label>

          <label className={styles.rangeRow}>
            <span>Animation speed ({massageLabFloatingLinesAnimationSpeed.toFixed(2)}x)</span>
            <input
              type="range"
              min="0"
              max="4"
              step="0.05"
              value={massageLabFloatingLinesAnimationSpeed}
              onChange={(event) =>
                handleSettingsChange({
                  massageLabFloatingLinesAnimationSpeed: Number(event.target.value),
                })
              }
              aria-label="Floating Lines animation speed"
            />
          </label>

          <label className={styles.switchRow}>
            <span>Top wave</span>
            <input
              type="checkbox"
              checked={massageLabFloatingLinesEnableTop}
              onChange={(event) =>
                handleSettingsChange({
                  massageLabFloatingLinesEnableTop: event.target.checked,
                })
              }
              aria-label="Floating Lines top wave"
            />
          </label>
          <label className={styles.rangeRow}>
            <span>Top count ({massageLabFloatingLinesTopLineCount})</span>
            <input
              type="range"
              min="0"
              max="32"
              step="1"
              value={massageLabFloatingLinesTopLineCount}
              onChange={(event) =>
                handleSettingsChange({
                  massageLabFloatingLinesTopLineCount: Number(event.target.value),
                })
              }
              aria-label="Floating Lines top line count"
            />
          </label>
          <label className={styles.rangeRow}>
            <span>Top spacing ({massageLabFloatingLinesTopLineDistance.toFixed(1)})</span>
            <input
              type="range"
              min="0.1"
              max="20"
              step="0.1"
              value={massageLabFloatingLinesTopLineDistance}
              onChange={(event) =>
                handleSettingsChange({
                  massageLabFloatingLinesTopLineDistance: Number(event.target.value),
                })
              }
              aria-label="Floating Lines top line spacing"
            />
          </label>
          <label className={styles.rangeRow}>
            <span>Top X ({massageLabFloatingLinesTopWaveX.toFixed(1)})</span>
            <input
              type="range"
              min="-20"
              max="20"
              step="0.1"
              value={massageLabFloatingLinesTopWaveX}
              onChange={(event) =>
                handleSettingsChange({
                  massageLabFloatingLinesTopWaveX: Number(event.target.value),
                })
              }
              aria-label="Floating Lines top wave X"
            />
          </label>
          <label className={styles.rangeRow}>
            <span>Top Y ({massageLabFloatingLinesTopWaveY.toFixed(1)})</span>
            <input
              type="range"
              min="-4"
              max="4"
              step="0.1"
              value={massageLabFloatingLinesTopWaveY}
              onChange={(event) =>
                handleSettingsChange({
                  massageLabFloatingLinesTopWaveY: Number(event.target.value),
                })
              }
              aria-label="Floating Lines top wave Y"
            />
          </label>
          <label className={styles.rangeRow}>
            <span>Top rotation ({massageLabFloatingLinesTopWaveRotate.toFixed(2)})</span>
            <input
              type="range"
              min="-4"
              max="4"
              step="0.05"
              value={massageLabFloatingLinesTopWaveRotate}
              onChange={(event) =>
                handleSettingsChange({
                  massageLabFloatingLinesTopWaveRotate: Number(event.target.value),
                })
              }
              aria-label="Floating Lines top wave rotation"
            />
          </label>

          <label className={styles.switchRow}>
            <span>Middle wave</span>
            <input
              type="checkbox"
              checked={massageLabFloatingLinesEnableMiddle}
              onChange={(event) =>
                handleSettingsChange({
                  massageLabFloatingLinesEnableMiddle: event.target.checked,
                })
              }
              aria-label="Floating Lines middle wave"
            />
          </label>
          <label className={styles.rangeRow}>
            <span>Middle count ({massageLabFloatingLinesMiddleLineCount})</span>
            <input
              type="range"
              min="0"
              max="32"
              step="1"
              value={massageLabFloatingLinesMiddleLineCount}
              onChange={(event) =>
                handleSettingsChange({
                  massageLabFloatingLinesMiddleLineCount: Number(event.target.value),
                })
              }
              aria-label="Floating Lines middle line count"
            />
          </label>
          <label className={styles.rangeRow}>
            <span>Middle spacing ({massageLabFloatingLinesMiddleLineDistance.toFixed(1)})</span>
            <input
              type="range"
              min="0.1"
              max="20"
              step="0.1"
              value={massageLabFloatingLinesMiddleLineDistance}
              onChange={(event) =>
                handleSettingsChange({
                  massageLabFloatingLinesMiddleLineDistance: Number(event.target.value),
                })
              }
              aria-label="Floating Lines middle line spacing"
            />
          </label>
          <label className={styles.rangeRow}>
            <span>Middle X ({massageLabFloatingLinesMiddleWaveX.toFixed(1)})</span>
            <input
              type="range"
              min="-20"
              max="20"
              step="0.1"
              value={massageLabFloatingLinesMiddleWaveX}
              onChange={(event) =>
                handleSettingsChange({
                  massageLabFloatingLinesMiddleWaveX: Number(event.target.value),
                })
              }
              aria-label="Floating Lines middle wave X"
            />
          </label>
          <label className={styles.rangeRow}>
            <span>Middle Y ({massageLabFloatingLinesMiddleWaveY.toFixed(1)})</span>
            <input
              type="range"
              min="-4"
              max="4"
              step="0.1"
              value={massageLabFloatingLinesMiddleWaveY}
              onChange={(event) =>
                handleSettingsChange({
                  massageLabFloatingLinesMiddleWaveY: Number(event.target.value),
                })
              }
              aria-label="Floating Lines middle wave Y"
            />
          </label>
          <label className={styles.rangeRow}>
            <span>Middle rotation ({massageLabFloatingLinesMiddleWaveRotate.toFixed(2)})</span>
            <input
              type="range"
              min="-4"
              max="4"
              step="0.05"
              value={massageLabFloatingLinesMiddleWaveRotate}
              onChange={(event) =>
                handleSettingsChange({
                  massageLabFloatingLinesMiddleWaveRotate: Number(event.target.value),
                })
              }
              aria-label="Floating Lines middle wave rotation"
            />
          </label>

          <label className={styles.switchRow}>
            <span>Bottom wave</span>
            <input
              type="checkbox"
              checked={massageLabFloatingLinesEnableBottom}
              onChange={(event) =>
                handleSettingsChange({
                  massageLabFloatingLinesEnableBottom: event.target.checked,
                })
              }
              aria-label="Floating Lines bottom wave"
            />
          </label>
          <label className={styles.rangeRow}>
            <span>Bottom count ({massageLabFloatingLinesBottomLineCount})</span>
            <input
              type="range"
              min="0"
              max="32"
              step="1"
              value={massageLabFloatingLinesBottomLineCount}
              onChange={(event) =>
                handleSettingsChange({
                  massageLabFloatingLinesBottomLineCount: Number(event.target.value),
                })
              }
              aria-label="Floating Lines bottom line count"
            />
          </label>
          <label className={styles.rangeRow}>
            <span>Bottom spacing ({massageLabFloatingLinesBottomLineDistance.toFixed(1)})</span>
            <input
              type="range"
              min="0.1"
              max="20"
              step="0.1"
              value={massageLabFloatingLinesBottomLineDistance}
              onChange={(event) =>
                handleSettingsChange({
                  massageLabFloatingLinesBottomLineDistance: Number(event.target.value),
                })
              }
              aria-label="Floating Lines bottom line spacing"
            />
          </label>
          <label className={styles.rangeRow}>
            <span>Bottom X ({massageLabFloatingLinesBottomWaveX.toFixed(1)})</span>
            <input
              type="range"
              min="-20"
              max="20"
              step="0.1"
              value={massageLabFloatingLinesBottomWaveX}
              onChange={(event) =>
                handleSettingsChange({
                  massageLabFloatingLinesBottomWaveX: Number(event.target.value),
                })
              }
              aria-label="Floating Lines bottom wave X"
            />
          </label>
          <label className={styles.rangeRow}>
            <span>Bottom Y ({massageLabFloatingLinesBottomWaveY.toFixed(1)})</span>
            <input
              type="range"
              min="-4"
              max="4"
              step="0.1"
              value={massageLabFloatingLinesBottomWaveY}
              onChange={(event) =>
                handleSettingsChange({
                  massageLabFloatingLinesBottomWaveY: Number(event.target.value),
                })
              }
              aria-label="Floating Lines bottom wave Y"
            />
          </label>
          <label className={styles.rangeRow}>
            <span>Bottom rotation ({massageLabFloatingLinesBottomWaveRotate.toFixed(2)})</span>
            <input
              type="range"
              min="-4"
              max="4"
              step="0.05"
              value={massageLabFloatingLinesBottomWaveRotate}
              onChange={(event) =>
                handleSettingsChange({
                  massageLabFloatingLinesBottomWaveRotate: Number(event.target.value),
                })
              }
              aria-label="Floating Lines bottom wave rotation"
            />
          </label>

          <label className={styles.switchRow}>
            <span>Cursor bend</span>
            <input
              type="checkbox"
              checked={massageLabFloatingLinesInteractive}
              onChange={(event) =>
                handleSettingsChange({
                  massageLabFloatingLinesInteractive: event.target.checked,
                })
              }
              aria-label="Floating Lines cursor bend"
            />
          </label>

          <label className={styles.rangeRow}>
            <span>Bend radius ({massageLabFloatingLinesBendRadius.toFixed(1)})</span>
            <input
              type="range"
              min="0.1"
              max="20"
              step="0.1"
              value={massageLabFloatingLinesBendRadius}
              onChange={(event) =>
                handleSettingsChange({
                  massageLabFloatingLinesBendRadius: Number(event.target.value),
                })
              }
              aria-label="Floating Lines bend radius"
            />
          </label>

          <label className={styles.rangeRow}>
            <span>Bend strength ({massageLabFloatingLinesBendStrength.toFixed(2)})</span>
            <input
              type="range"
              min="-2"
              max="2"
              step="0.05"
              value={massageLabFloatingLinesBendStrength}
              onChange={(event) =>
                handleSettingsChange({
                  massageLabFloatingLinesBendStrength: Number(event.target.value),
                })
              }
              aria-label="Floating Lines bend strength"
            />
          </label>

          <label className={styles.rangeRow}>
            <span>Mouse damping ({massageLabFloatingLinesMouseDamping.toFixed(2)})</span>
            <input
              type="range"
              min="0.01"
              max="1"
              step="0.01"
              value={massageLabFloatingLinesMouseDamping}
              onChange={(event) =>
                handleSettingsChange({
                  massageLabFloatingLinesMouseDamping: Number(event.target.value),
                })
              }
              aria-label="Floating Lines mouse damping"
            />
          </label>

          <label className={styles.switchRow}>
            <span>Parallax</span>
            <input
              type="checkbox"
              checked={massageLabFloatingLinesParallax}
              onChange={(event) =>
                handleSettingsChange({
                  massageLabFloatingLinesParallax: event.target.checked,
                })
              }
              aria-label="Floating Lines parallax"
            />
          </label>

          <label className={styles.rangeRow}>
            <span>Parallax strength ({massageLabFloatingLinesParallaxStrength.toFixed(2)})</span>
            <input
              type="range"
              min="0"
              max="1"
              step="0.01"
              value={massageLabFloatingLinesParallaxStrength}
              onChange={(event) =>
                handleSettingsChange({
                  massageLabFloatingLinesParallaxStrength: Number(event.target.value),
                })
              }
              aria-label="Floating Lines parallax strength"
            />
          </label>
        </>
      )}

      {option.id === "massage-lab-side-rays" && (
        <>
          <label className={styles.selectRow}>
            <span>Origin</span>
            <select
              value={massageLabSideRaysOrigin}
              onChange={(event) =>
                handleSettingsChange({
                  massageLabSideRaysOrigin: event.target.value as MassageLabSideRaysOrigin,
                })
              }
              aria-label="Side Rays origin"
            >
              <option value="top-right">Top right</option>
              <option value="top-left">Top left</option>
              <option value="bottom-right">Bottom right</option>
              <option value="bottom-left">Bottom left</option>
            </select>
          </label>

          <label className={styles.rangeRow}>
            <span>Speed ({massageLabSideRaysSpeed.toFixed(1)}x)</span>
            <input
              type="range"
              min="0"
              max="8"
              step="0.1"
              value={massageLabSideRaysSpeed}
              onChange={(event) =>
                handleSettingsChange({
                  massageLabSideRaysSpeed: Number(event.target.value),
                })
              }
              aria-label="Side Rays speed"
            />
          </label>

          <label className={styles.rangeRow}>
            <span>Intensity ({massageLabSideRaysIntensity.toFixed(1)})</span>
            <input
              type="range"
              min="0"
              max="6"
              step="0.1"
              value={massageLabSideRaysIntensity}
              onChange={(event) =>
                handleSettingsChange({
                  massageLabSideRaysIntensity: Number(event.target.value),
                })
              }
              aria-label="Side Rays intensity"
            />
          </label>

          <label className={styles.rangeRow}>
            <span>Spread ({massageLabSideRaysSpread.toFixed(1)})</span>
            <input
              type="range"
              min="0.1"
              max="5"
              step="0.1"
              value={massageLabSideRaysSpread}
              onChange={(event) =>
                handleSettingsChange({
                  massageLabSideRaysSpread: Number(event.target.value),
                })
              }
              aria-label="Side Rays spread"
            />
          </label>

          <label className={styles.rangeRow}>
            <span>Tilt ({massageLabSideRaysTilt.toFixed(0)} deg)</span>
            <input
              type="range"
              min="-90"
              max="90"
              step="1"
              value={massageLabSideRaysTilt}
              onChange={(event) =>
                handleSettingsChange({
                  massageLabSideRaysTilt: Number(event.target.value),
                })
              }
              aria-label="Side Rays tilt"
            />
          </label>

          <label className={styles.rangeRow}>
            <span>Saturation ({massageLabSideRaysSaturation.toFixed(1)})</span>
            <input
              type="range"
              min="0"
              max="3"
              step="0.1"
              value={massageLabSideRaysSaturation}
              onChange={(event) =>
                handleSettingsChange({
                  massageLabSideRaysSaturation: Number(event.target.value),
                })
              }
              aria-label="Side Rays saturation"
            />
          </label>

          <label className={styles.rangeRow}>
            <span>Blend ({massageLabSideRaysBlend.toFixed(2)})</span>
            <input
              type="range"
              min="0"
              max="1"
              step="0.01"
              value={massageLabSideRaysBlend}
              onChange={(event) =>
                handleSettingsChange({
                  massageLabSideRaysBlend: Number(event.target.value),
                })
              }
              aria-label="Side Rays blend"
            />
          </label>

          <label className={styles.rangeRow}>
            <span>Falloff ({massageLabSideRaysFalloff.toFixed(1)})</span>
            <input
              type="range"
              min="0.2"
              max="4"
              step="0.1"
              value={massageLabSideRaysFalloff}
              onChange={(event) =>
                handleSettingsChange({
                  massageLabSideRaysFalloff: Number(event.target.value),
                })
              }
              aria-label="Side Rays falloff"
            />
          </label>

          <label className={styles.rangeRow}>
            <span>Opacity ({Math.round(massageLabSideRaysOpacity * 100)}%)</span>
            <input
              type="range"
              min="0"
              max="1"
              step="0.01"
              value={massageLabSideRaysOpacity}
              onChange={(event) =>
                handleSettingsChange({
                  massageLabSideRaysOpacity: Number(event.target.value),
                })
              }
              aria-label="Side Rays opacity"
            />
          </label>
        </>
      )}

      {option.id === "massage-lab-light-rays" && (
        <>
          <label className={styles.selectRow}>
            <span>Origin</span>
            <select
              value={massageLabLightRaysOrigin}
              onChange={(event) =>
                handleSettingsChange({
                  massageLabLightRaysOrigin: event.target.value as MassageLabLightRaysOrigin,
                })
              }
              aria-label="Light Rays origin"
            >
              <option value="top-left">Top left</option>
              <option value="top-center">Top center</option>
              <option value="top-right">Top right</option>
              <option value="left">Left</option>
              <option value="right">Right</option>
              <option value="bottom-left">Bottom left</option>
              <option value="bottom-center">Bottom center</option>
              <option value="bottom-right">Bottom right</option>
            </select>
          </label>

          <label className={styles.selectRow}>
            <input
              type="checkbox"
              checked={massageLabLightRaysPulsating}
              onChange={(event) =>
                handleSettingsChange({
                  massageLabLightRaysPulsating: event.target.checked,
                })
              }
              aria-label="Light Rays pulsating"
            />
            <span>Pulsating rays</span>
          </label>

          <label className={styles.selectRow}>
            <input
              type="checkbox"
              checked={massageLabLightRaysFollowMouse}
              onChange={(event) =>
                handleSettingsChange({
                  massageLabLightRaysFollowMouse: event.target.checked,
                })
              }
              aria-label="Light Rays follow mouse"
            />
            <span>Follow cursor</span>
          </label>

          <label className={styles.rangeRow}>
            <span>Speed ({massageLabLightRaysSpeed.toFixed(1)}x)</span>
            <input
              type="range"
              min="0"
              max="4"
              step="0.1"
              value={massageLabLightRaysSpeed}
              onChange={(event) =>
                handleSettingsChange({
                  massageLabLightRaysSpeed: Number(event.target.value),
                })
              }
              aria-label="Light Rays speed"
            />
          </label>

          <label className={styles.rangeRow}>
            <span>Spread ({massageLabLightRaysSpread.toFixed(1)})</span>
            <input
              type="range"
              min="0.1"
              max="4"
              step="0.1"
              value={massageLabLightRaysSpread}
              onChange={(event) =>
                handleSettingsChange({
                  massageLabLightRaysSpread: Number(event.target.value),
                })
              }
              aria-label="Light Rays spread"
            />
          </label>

          <label className={styles.rangeRow}>
            <span>Length ({massageLabLightRaysLength.toFixed(1)})</span>
            <input
              type="range"
              min="0.25"
              max="5"
              step="0.05"
              value={massageLabLightRaysLength}
              onChange={(event) =>
                handleSettingsChange({
                  massageLabLightRaysLength: Number(event.target.value),
                })
              }
              aria-label="Light Rays length"
            />
          </label>

          <label className={styles.rangeRow}>
            <span>Fade distance ({massageLabLightRaysFadeDistance.toFixed(1)})</span>
            <input
              type="range"
              min="0.1"
              max="3"
              step="0.1"
              value={massageLabLightRaysFadeDistance}
              onChange={(event) =>
                handleSettingsChange({
                  massageLabLightRaysFadeDistance: Number(event.target.value),
                })
              }
              aria-label="Light Rays fade distance"
            />
          </label>

          <label className={styles.rangeRow}>
            <span>Saturation ({massageLabLightRaysSaturation.toFixed(1)})</span>
            <input
              type="range"
              min="0"
              max="3"
              step="0.1"
              value={massageLabLightRaysSaturation}
              onChange={(event) =>
                handleSettingsChange({
                  massageLabLightRaysSaturation: Number(event.target.value),
                })
              }
              aria-label="Light Rays saturation"
            />
          </label>

          <label className={styles.rangeRow}>
            <span>Mouse influence ({massageLabLightRaysMouseInfluence.toFixed(2)})</span>
            <input
              type="range"
              min="0"
              max="1"
              step="0.01"
              value={massageLabLightRaysMouseInfluence}
              onChange={(event) =>
                handleSettingsChange({
                  massageLabLightRaysMouseInfluence: Number(event.target.value),
                })
              }
              aria-label="Light Rays mouse influence"
            />
          </label>

          <label className={styles.rangeRow}>
            <span>Noise ({massageLabLightRaysNoiseAmount.toFixed(2)})</span>
            <input
              type="range"
              min="0"
              max="1"
              step="0.01"
              value={massageLabLightRaysNoiseAmount}
              onChange={(event) =>
                handleSettingsChange({
                  massageLabLightRaysNoiseAmount: Number(event.target.value),
                })
              }
              aria-label="Light Rays noise amount"
            />
          </label>

          <label className={styles.rangeRow}>
            <span>Distortion ({massageLabLightRaysDistortion.toFixed(2)})</span>
            <input
              type="range"
              min="0"
              max="2"
              step="0.01"
              value={massageLabLightRaysDistortion}
              onChange={(event) =>
                handleSettingsChange({
                  massageLabLightRaysDistortion: Number(event.target.value),
                })
              }
              aria-label="Light Rays distortion"
            />
          </label>
        </>
      )}

      {option.id === "massage-lab-pixel-blast" && (
        <>
          <label className={styles.selectRow}>
            <span>Shape</span>
            <select
              value={massageLabPixelBlastVariant}
              onChange={(event) =>
                handleSettingsChange({
                  massageLabPixelBlastVariant: event.target.value as MassageLabPixelBlastVariant,
                })
              }
              aria-label={`${PUBLIC_PRODUCT_IDENTITY.name} Pixel Blast shape`}
            >
              <option value="square">Square</option>
              <option value="circle">Circle</option>
              <option value="triangle">Triangle</option>
              <option value="diamond">Diamond</option>
            </select>
          </label>

          <label className={styles.selectRow}>
            <input
              type="checkbox"
              checked={massageLabPixelBlastAntialias}
              onChange={(event) =>
                handleSettingsChange({
                  massageLabPixelBlastAntialias: event.target.checked,
                })
              }
              aria-label={`${PUBLIC_PRODUCT_IDENTITY.name} Pixel Blast antialias`}
            />
            <span>Antialias edges</span>
          </label>

          <label className={styles.selectRow}>
            <input
              type="checkbox"
              checked={massageLabPixelBlastEnableRipples}
              onChange={(event) =>
                handleSettingsChange({
                  massageLabPixelBlastEnableRipples: event.target.checked,
                })
              }
              aria-label={`${PUBLIC_PRODUCT_IDENTITY.name} Pixel Blast ripple clicks`}
            />
            <span>Ripple clicks</span>
          </label>

          <label className={styles.selectRow}>
            <input
              type="checkbox"
              checked={massageLabPixelBlastLiquid}
              onChange={(event) =>
                handleSettingsChange({
                  massageLabPixelBlastLiquid: event.target.checked,
                })
              }
              aria-label={`${PUBLIC_PRODUCT_IDENTITY.name} Pixel Blast liquid pointer warp`}
            />
            <span>Liquid pointer warp</span>
          </label>

          <label className={styles.selectRow}>
            <input
              type="checkbox"
              checked={massageLabPixelBlastTransparent}
              onChange={(event) =>
                handleSettingsChange({
                  massageLabPixelBlastTransparent: event.target.checked,
                })
              }
              aria-label={`${PUBLIC_PRODUCT_IDENTITY.name} Pixel Blast transparent background`}
            />
            <span>Transparent background</span>
          </label>

          <label className={styles.selectRow}>
            <input
              type="checkbox"
              checked={massageLabPixelBlastAutoPauseOffscreen}
              onChange={(event) =>
                handleSettingsChange({
                  massageLabPixelBlastAutoPauseOffscreen: event.target.checked,
                })
              }
              aria-label={`${PUBLIC_PRODUCT_IDENTITY.name} Pixel Blast pause offscreen`}
            />
            <span>Pause offscreen</span>
          </label>

          <label className={styles.rangeRow}>
            <span>Pixel size ({massageLabPixelBlastPixelSize.toFixed(0)})</span>
            <input
              type="range"
              min="1"
              max="16"
              step="1"
              value={massageLabPixelBlastPixelSize}
              onChange={(event) =>
                handleSettingsChange({
                  massageLabPixelBlastPixelSize: Number(event.target.value),
                })
              }
              aria-label={`${PUBLIC_PRODUCT_IDENTITY.name} Pixel Blast pixel size`}
            />
          </label>

          <label className={styles.rangeRow}>
            <span>Pattern scale ({massageLabPixelBlastPatternScale.toFixed(2)})</span>
            <input
              type="range"
              min="0.25"
              max="8"
              step="0.05"
              value={massageLabPixelBlastPatternScale}
              onChange={(event) =>
                handleSettingsChange({
                  massageLabPixelBlastPatternScale: Number(event.target.value),
                })
              }
              aria-label={`${PUBLIC_PRODUCT_IDENTITY.name} Pixel Blast pattern scale`}
            />
          </label>

          <label className={styles.rangeRow}>
            <span>Density ({massageLabPixelBlastPatternDensity.toFixed(2)})</span>
            <input
              type="range"
              min="0"
              max="2"
              step="0.05"
              value={massageLabPixelBlastPatternDensity}
              onChange={(event) =>
                handleSettingsChange({
                  massageLabPixelBlastPatternDensity: Number(event.target.value),
                })
              }
              aria-label={`${PUBLIC_PRODUCT_IDENTITY.name} Pixel Blast pattern density`}
            />
          </label>

          <label className={styles.rangeRow}>
            <span>Speed ({massageLabPixelBlastSpeed.toFixed(2)}x)</span>
            <input
              type="range"
              min="0"
              max="3"
              step="0.05"
              value={massageLabPixelBlastSpeed}
              onChange={(event) =>
                handleSettingsChange({
                  massageLabPixelBlastSpeed: Number(event.target.value),
                })
              }
              aria-label={`${PUBLIC_PRODUCT_IDENTITY.name} Pixel Blast speed`}
            />
          </label>

          <label className={styles.rangeRow}>
            <span>Pixel jitter ({massageLabPixelBlastPixelSizeJitter.toFixed(2)})</span>
            <input
              type="range"
              min="0"
              max="1"
              step="0.01"
              value={massageLabPixelBlastPixelSizeJitter}
              onChange={(event) =>
                handleSettingsChange({
                  massageLabPixelBlastPixelSizeJitter: Number(event.target.value),
                })
              }
              aria-label={`${PUBLIC_PRODUCT_IDENTITY.name} Pixel Blast pixel jitter`}
            />
          </label>

          <label className={styles.rangeRow}>
            <span>Edge fade ({massageLabPixelBlastEdgeFade.toFixed(2)})</span>
            <input
              type="range"
              min="0"
              max="1"
              step="0.01"
              value={massageLabPixelBlastEdgeFade}
              onChange={(event) =>
                handleSettingsChange({
                  massageLabPixelBlastEdgeFade: Number(event.target.value),
                })
              }
              aria-label={`${PUBLIC_PRODUCT_IDENTITY.name} Pixel Blast edge fade`}
            />
          </label>

          <label className={styles.rangeRow}>
            <span>Ripple intensity ({massageLabPixelBlastRippleIntensityScale.toFixed(2)})</span>
            <input
              type="range"
              min="0"
              max="4"
              step="0.05"
              value={massageLabPixelBlastRippleIntensityScale}
              onChange={(event) =>
                handleSettingsChange({
                  massageLabPixelBlastRippleIntensityScale: Number(event.target.value),
                })
              }
              aria-label={`${PUBLIC_PRODUCT_IDENTITY.name} Pixel Blast ripple intensity`}
            />
          </label>

          <label className={styles.rangeRow}>
            <span>Ripple thickness ({massageLabPixelBlastRippleThickness.toFixed(2)})</span>
            <input
              type="range"
              min="0.01"
              max="0.5"
              step="0.01"
              value={massageLabPixelBlastRippleThickness}
              onChange={(event) =>
                handleSettingsChange({
                  massageLabPixelBlastRippleThickness: Number(event.target.value),
                })
              }
              aria-label={`${PUBLIC_PRODUCT_IDENTITY.name} Pixel Blast ripple thickness`}
            />
          </label>

          <label className={styles.rangeRow}>
            <span>Ripple speed ({massageLabPixelBlastRippleSpeed.toFixed(2)})</span>
            <input
              type="range"
              min="0.05"
              max="2"
              step="0.05"
              value={massageLabPixelBlastRippleSpeed}
              onChange={(event) =>
                handleSettingsChange({
                  massageLabPixelBlastRippleSpeed: Number(event.target.value),
                })
              }
              aria-label={`${PUBLIC_PRODUCT_IDENTITY.name} Pixel Blast ripple speed`}
            />
          </label>

          <label className={styles.rangeRow}>
            <span>Liquid strength ({massageLabPixelBlastLiquidStrength.toFixed(2)})</span>
            <input
              type="range"
              min="0"
              max="0.4"
              step="0.01"
              value={massageLabPixelBlastLiquidStrength}
              onChange={(event) =>
                handleSettingsChange({
                  massageLabPixelBlastLiquidStrength: Number(event.target.value),
                })
              }
              aria-label={`${PUBLIC_PRODUCT_IDENTITY.name} Pixel Blast liquid strength`}
            />
          </label>

          <label className={styles.rangeRow}>
            <span>Liquid radius ({massageLabPixelBlastLiquidRadius.toFixed(1)})</span>
            <input
              type="range"
              min="0.1"
              max="4"
              step="0.1"
              value={massageLabPixelBlastLiquidRadius}
              onChange={(event) =>
                handleSettingsChange({
                  massageLabPixelBlastLiquidRadius: Number(event.target.value),
                })
              }
              aria-label={`${PUBLIC_PRODUCT_IDENTITY.name} Pixel Blast liquid radius`}
            />
          </label>

          <label className={styles.rangeRow}>
            <span>Liquid wobble ({massageLabPixelBlastLiquidWobbleSpeed.toFixed(1)})</span>
            <input
              type="range"
              min="0"
              max="10"
              step="0.1"
              value={massageLabPixelBlastLiquidWobbleSpeed}
              onChange={(event) =>
                handleSettingsChange({
                  massageLabPixelBlastLiquidWobbleSpeed: Number(event.target.value),
                })
              }
              aria-label={`${PUBLIC_PRODUCT_IDENTITY.name} Pixel Blast liquid wobble speed`}
            />
          </label>

          <label className={styles.rangeRow}>
            <span>Noise ({massageLabPixelBlastNoiseAmount.toFixed(2)})</span>
            <input
              type="range"
              min="0"
              max="0.4"
              step="0.01"
              value={massageLabPixelBlastNoiseAmount}
              onChange={(event) =>
                handleSettingsChange({
                  massageLabPixelBlastNoiseAmount: Number(event.target.value),
                })
              }
              aria-label={`${PUBLIC_PRODUCT_IDENTITY.name} Pixel Blast noise amount`}
            />
          </label>
        </>
      )}

      {option.id === "massage-lab-color-bends" && (
        <>
          <label className={styles.selectRow}>
            <input
              type="checkbox"
              checked={massageLabColorBendsTransparent}
              onChange={(event) =>
                handleSettingsChange({
                  massageLabColorBendsTransparent: event.target.checked,
                })
              }
              aria-label={`${PUBLIC_PRODUCT_IDENTITY.name} Color Bends transparent background`}
            />
            <span>Transparent background</span>
          </label>

          <label className={styles.selectRow}>
            <input
              type="checkbox"
              checked={massageLabColorBendsInteractive}
              onChange={(event) =>
                handleSettingsChange({
                  massageLabColorBendsInteractive: event.target.checked,
                })
              }
              aria-label={`${PUBLIC_PRODUCT_IDENTITY.name} Color Bends pointer interaction`}
            />
            <span>Pointer interaction</span>
          </label>

          <label className={styles.rangeRow}>
            <span>Rotation ({massageLabColorBendsRotation.toFixed(0)}deg)</span>
            <input
              type="range"
              min="-360"
              max="360"
              step="1"
              value={massageLabColorBendsRotation}
              onChange={(event) =>
                handleSettingsChange({
                  massageLabColorBendsRotation: Number(event.target.value),
                })
              }
              aria-label={`${PUBLIC_PRODUCT_IDENTITY.name} Color Bends rotation`}
            />
          </label>

          <label className={styles.rangeRow}>
            <span>Speed ({massageLabColorBendsSpeed.toFixed(2)}x)</span>
            <input
              type="range"
              min="0"
              max="3"
              step="0.05"
              value={massageLabColorBendsSpeed}
              onChange={(event) =>
                handleSettingsChange({
                  massageLabColorBendsSpeed: Number(event.target.value),
                })
              }
              aria-label={`${PUBLIC_PRODUCT_IDENTITY.name} Color Bends speed`}
            />
          </label>

          <label className={styles.rangeRow}>
            <span>Auto rotate ({massageLabColorBendsAutoRotate.toFixed(0)}deg/s)</span>
            <input
              type="range"
              min="-180"
              max="180"
              step="1"
              value={massageLabColorBendsAutoRotate}
              onChange={(event) =>
                handleSettingsChange({
                  massageLabColorBendsAutoRotate: Number(event.target.value),
                })
              }
              aria-label={`${PUBLIC_PRODUCT_IDENTITY.name} Color Bends auto rotate`}
            />
          </label>

          <label className={styles.rangeRow}>
            <span>Scale ({massageLabColorBendsScale.toFixed(2)})</span>
            <input
              type="range"
              min="0.1"
              max="4"
              step="0.05"
              value={massageLabColorBendsScale}
              onChange={(event) =>
                handleSettingsChange({
                  massageLabColorBendsScale: Number(event.target.value),
                })
              }
              aria-label={`${PUBLIC_PRODUCT_IDENTITY.name} Color Bends scale`}
            />
          </label>

          <label className={styles.rangeRow}>
            <span>Frequency ({massageLabColorBendsFrequency.toFixed(2)})</span>
            <input
              type="range"
              min="0.1"
              max="4"
              step="0.05"
              value={massageLabColorBendsFrequency}
              onChange={(event) =>
                handleSettingsChange({
                  massageLabColorBendsFrequency: Number(event.target.value),
                })
              }
              aria-label={`${PUBLIC_PRODUCT_IDENTITY.name} Color Bends frequency`}
            />
          </label>

          <label className={styles.rangeRow}>
            <span>Warp ({massageLabColorBendsWarpStrength.toFixed(2)})</span>
            <input
              type="range"
              min="0"
              max="3"
              step="0.05"
              value={massageLabColorBendsWarpStrength}
              onChange={(event) =>
                handleSettingsChange({
                  massageLabColorBendsWarpStrength: Number(event.target.value),
                })
              }
              aria-label={`${PUBLIC_PRODUCT_IDENTITY.name} Color Bends warp strength`}
            />
          </label>

          <label className={styles.rangeRow}>
            <span>Mouse influence ({massageLabColorBendsMouseInfluence.toFixed(2)})</span>
            <input
              type="range"
              min="0"
              max="3"
              step="0.05"
              value={massageLabColorBendsMouseInfluence}
              onChange={(event) =>
                handleSettingsChange({
                  massageLabColorBendsMouseInfluence: Number(event.target.value),
                })
              }
              aria-label={`${PUBLIC_PRODUCT_IDENTITY.name} Color Bends mouse influence`}
            />
          </label>

          <label className={styles.rangeRow}>
            <span>Parallax ({massageLabColorBendsParallax.toFixed(2)})</span>
            <input
              type="range"
              min="0"
              max="2"
              step="0.05"
              value={massageLabColorBendsParallax}
              onChange={(event) =>
                handleSettingsChange({
                  massageLabColorBendsParallax: Number(event.target.value),
                })
              }
              aria-label={`${PUBLIC_PRODUCT_IDENTITY.name} Color Bends parallax`}
            />
          </label>

          <label className={styles.rangeRow}>
            <span>Noise ({massageLabColorBendsNoise.toFixed(2)})</span>
            <input
              type="range"
              min="0"
              max="1"
              step="0.01"
              value={massageLabColorBendsNoise}
              onChange={(event) =>
                handleSettingsChange({
                  massageLabColorBendsNoise: Number(event.target.value),
                })
              }
              aria-label={`${PUBLIC_PRODUCT_IDENTITY.name} Color Bends noise`}
            />
          </label>

          <label className={styles.rangeRow}>
            <span>Iterations ({massageLabColorBendsIterations.toFixed(0)})</span>
            <input
              type="range"
              min="1"
              max="5"
              step="1"
              value={massageLabColorBendsIterations}
              onChange={(event) =>
                handleSettingsChange({
                  massageLabColorBendsIterations: Number(event.target.value),
                })
              }
              aria-label={`${PUBLIC_PRODUCT_IDENTITY.name} Color Bends iterations`}
            />
          </label>

          <label className={styles.rangeRow}>
            <span>Intensity ({massageLabColorBendsIntensity.toFixed(2)})</span>
            <input
              type="range"
              min="0.1"
              max="4"
              step="0.05"
              value={massageLabColorBendsIntensity}
              onChange={(event) =>
                handleSettingsChange({
                  massageLabColorBendsIntensity: Number(event.target.value),
                })
              }
              aria-label={`${PUBLIC_PRODUCT_IDENTITY.name} Color Bends intensity`}
            />
          </label>

          <label className={styles.rangeRow}>
            <span>Band width ({massageLabColorBendsBandWidth.toFixed(1)})</span>
            <input
              type="range"
              min="0.5"
              max="16"
              step="0.1"
              value={massageLabColorBendsBandWidth}
              onChange={(event) =>
                handleSettingsChange({
                  massageLabColorBendsBandWidth: Number(event.target.value),
                })
              }
              aria-label={`${PUBLIC_PRODUCT_IDENTITY.name} Color Bends band width`}
            />
          </label>
        </>
      )}

      {option.id === "massage-lab-evil-eye" && (
        <>
          <label className={styles.selectRow}>
            <input
              type="checkbox"
              checked={massageLabEvilEyeInteractive}
              onChange={(event) =>
                handleSettingsChange({
                  massageLabEvilEyeInteractive: event.target.checked,
                })
              }
              aria-label={`${PUBLIC_PRODUCT_IDENTITY.name} Evil Eye pointer interaction`}
            />
            <span>Pointer pupil follow</span>
          </label>

          <label className={styles.rangeRow}>
            <span>Intensity ({massageLabEvilEyeIntensity.toFixed(2)})</span>
            <input
              type="range"
              min="0"
              max="3"
              step="0.05"
              value={massageLabEvilEyeIntensity}
              onChange={(event) =>
                handleSettingsChange({
                  massageLabEvilEyeIntensity: Number(event.target.value),
                })
              }
              aria-label={`${PUBLIC_PRODUCT_IDENTITY.name} Evil Eye intensity`}
            />
          </label>

          <label className={styles.rangeRow}>
            <span>Pupil size ({massageLabEvilEyePupilSize.toFixed(2)})</span>
            <input
              type="range"
              min="0.1"
              max="2"
              step="0.05"
              value={massageLabEvilEyePupilSize}
              onChange={(event) =>
                handleSettingsChange({
                  massageLabEvilEyePupilSize: Number(event.target.value),
                })
              }
              aria-label={`${PUBLIC_PRODUCT_IDENTITY.name} Evil Eye pupil size`}
            />
          </label>

          <label className={styles.rangeRow}>
            <span>Iris width ({massageLabEvilEyeIrisWidth.toFixed(2)})</span>
            <input
              type="range"
              min="0.05"
              max="1"
              step="0.01"
              value={massageLabEvilEyeIrisWidth}
              onChange={(event) =>
                handleSettingsChange({
                  massageLabEvilEyeIrisWidth: Number(event.target.value),
                })
              }
              aria-label={`${PUBLIC_PRODUCT_IDENTITY.name} Evil Eye iris width`}
            />
          </label>

          <label className={styles.rangeRow}>
            <span>Glow ({massageLabEvilEyeGlowIntensity.toFixed(2)})</span>
            <input
              type="range"
              min="0"
              max="1.5"
              step="0.05"
              value={massageLabEvilEyeGlowIntensity}
              onChange={(event) =>
                handleSettingsChange({
                  massageLabEvilEyeGlowIntensity: Number(event.target.value),
                })
              }
              aria-label={`${PUBLIC_PRODUCT_IDENTITY.name} Evil Eye glow intensity`}
            />
          </label>

          <label className={styles.rangeRow}>
            <span>Scale ({massageLabEvilEyeScale.toFixed(2)})</span>
            <input
              type="range"
              min="0.25"
              max="2"
              step="0.05"
              value={massageLabEvilEyeScale}
              onChange={(event) =>
                handleSettingsChange({
                  massageLabEvilEyeScale: Number(event.target.value),
                })
              }
              aria-label={`${PUBLIC_PRODUCT_IDENTITY.name} Evil Eye scale`}
            />
          </label>

          <label className={styles.rangeRow}>
            <span>Noise scale ({massageLabEvilEyeNoiseScale.toFixed(2)})</span>
            <input
              type="range"
              min="0.1"
              max="4"
              step="0.05"
              value={massageLabEvilEyeNoiseScale}
              onChange={(event) =>
                handleSettingsChange({
                  massageLabEvilEyeNoiseScale: Number(event.target.value),
                })
              }
              aria-label={`${PUBLIC_PRODUCT_IDENTITY.name} Evil Eye noise scale`}
            />
          </label>

          <label className={styles.rangeRow}>
            <span>Pupil follow ({massageLabEvilEyePupilFollow.toFixed(2)})</span>
            <input
              type="range"
              min="0"
              max="2"
              step="0.05"
              value={massageLabEvilEyePupilFollow}
              onChange={(event) =>
                handleSettingsChange({
                  massageLabEvilEyePupilFollow: Number(event.target.value),
                })
              }
              aria-label={`${PUBLIC_PRODUCT_IDENTITY.name} Evil Eye pupil follow`}
            />
          </label>

          <label className={styles.rangeRow}>
            <span>Flame speed ({massageLabEvilEyeFlameSpeed.toFixed(2)}x)</span>
            <input
              type="range"
              min="0"
              max="3"
              step="0.05"
              value={massageLabEvilEyeFlameSpeed}
              onChange={(event) =>
                handleSettingsChange({
                  massageLabEvilEyeFlameSpeed: Number(event.target.value),
                })
              }
              aria-label={`${PUBLIC_PRODUCT_IDENTITY.name} Evil Eye flame speed`}
            />
          </label>
        </>
      )}

      {option.id === "massage-lab-line-waves" && (
        <>
          <label className={styles.selectRow}>
            <input
              type="checkbox"
              checked={massageLabLineWavesEnableMouseInteraction}
              onChange={(event) =>
                handleSettingsChange({
                  massageLabLineWavesEnableMouseInteraction: event.target.checked,
                })
              }
              aria-label={`${PUBLIC_PRODUCT_IDENTITY.name} Line Waves mouse warp`}
            />
            <span>Pointer warp</span>
          </label>

          <label className={styles.rangeRow}>
            <span>Speed ({massageLabLineWavesSpeed.toFixed(2)}x)</span>
            <input
              type="range"
              min="0"
              max="3"
              step="0.05"
              value={massageLabLineWavesSpeed}
              onChange={(event) =>
                handleSettingsChange({
                  massageLabLineWavesSpeed: Number(event.target.value),
                })
              }
              aria-label={`${PUBLIC_PRODUCT_IDENTITY.name} Line Waves speed`}
            />
          </label>

          <label className={styles.rangeRow}>
            <span>Inner lines ({massageLabLineWavesInnerLineCount.toFixed(0)})</span>
            <input
              type="range"
              min="1"
              max="96"
              step="1"
              value={massageLabLineWavesInnerLineCount}
              onChange={(event) =>
                handleSettingsChange({
                  massageLabLineWavesInnerLineCount: Number(event.target.value),
                })
              }
              aria-label={`${PUBLIC_PRODUCT_IDENTITY.name} Line Waves inner line count`}
            />
          </label>

          <label className={styles.rangeRow}>
            <span>Outer lines ({massageLabLineWavesOuterLineCount.toFixed(0)})</span>
            <input
              type="range"
              min="1"
              max="96"
              step="1"
              value={massageLabLineWavesOuterLineCount}
              onChange={(event) =>
                handleSettingsChange({
                  massageLabLineWavesOuterLineCount: Number(event.target.value),
                })
              }
              aria-label={`${PUBLIC_PRODUCT_IDENTITY.name} Line Waves outer line count`}
            />
          </label>

          <label className={styles.rangeRow}>
            <span>Warp ({massageLabLineWavesWarpIntensity.toFixed(2)})</span>
            <input
              type="range"
              min="0"
              max="3"
              step="0.05"
              value={massageLabLineWavesWarpIntensity}
              onChange={(event) =>
                handleSettingsChange({
                  massageLabLineWavesWarpIntensity: Number(event.target.value),
                })
              }
              aria-label={`${PUBLIC_PRODUCT_IDENTITY.name} Line Waves warp intensity`}
            />
          </label>

          <label className={styles.rangeRow}>
            <span>Rotation ({massageLabLineWavesRotation.toFixed(0)}deg)</span>
            <input
              type="range"
              min="-180"
              max="180"
              step="1"
              value={massageLabLineWavesRotation}
              onChange={(event) =>
                handleSettingsChange({
                  massageLabLineWavesRotation: Number(event.target.value),
                })
              }
              aria-label={`${PUBLIC_PRODUCT_IDENTITY.name} Line Waves rotation`}
            />
          </label>

          <label className={styles.rangeRow}>
            <span>Edge fade ({massageLabLineWavesEdgeFadeWidth.toFixed(2)})</span>
            <input
              type="range"
              min="-1"
              max="1"
              step="0.05"
              value={massageLabLineWavesEdgeFadeWidth}
              onChange={(event) =>
                handleSettingsChange({
                  massageLabLineWavesEdgeFadeWidth: Number(event.target.value),
                })
              }
              aria-label={`${PUBLIC_PRODUCT_IDENTITY.name} Line Waves edge fade width`}
            />
          </label>

          <label className={styles.rangeRow}>
            <span>Color cycle ({massageLabLineWavesColorCycleSpeed.toFixed(2)}x)</span>
            <input
              type="range"
              min="0"
              max="4"
              step="0.05"
              value={massageLabLineWavesColorCycleSpeed}
              onChange={(event) =>
                handleSettingsChange({
                  massageLabLineWavesColorCycleSpeed: Number(event.target.value),
                })
              }
              aria-label={`${PUBLIC_PRODUCT_IDENTITY.name} Line Waves color cycle speed`}
            />
          </label>

          <label className={styles.rangeRow}>
            <span>Brightness ({massageLabLineWavesBrightness.toFixed(2)})</span>
            <input
              type="range"
              min="0"
              max="1.5"
              step="0.05"
              value={massageLabLineWavesBrightness}
              onChange={(event) =>
                handleSettingsChange({
                  massageLabLineWavesBrightness: Number(event.target.value),
                })
              }
              aria-label={`${PUBLIC_PRODUCT_IDENTITY.name} Line Waves brightness`}
            />
          </label>

          <label className={styles.rangeRow}>
            <span>Mouse influence ({massageLabLineWavesMouseInfluence.toFixed(2)})</span>
            <input
              type="range"
              min="0"
              max="4"
              step="0.05"
              value={massageLabLineWavesMouseInfluence}
              onChange={(event) =>
                handleSettingsChange({
                  massageLabLineWavesMouseInfluence: Number(event.target.value),
                })
              }
              aria-label={`${PUBLIC_PRODUCT_IDENTITY.name} Line Waves mouse influence`}
            />
          </label>
        </>
      )}

      {option.id === "massage-lab-radar" && (
        <>
          <label className={styles.selectRow}>
            <input
              type="checkbox"
              checked={massageLabRadarEnableMouseInteraction}
              onChange={(event) =>
                handleSettingsChange({
                  massageLabRadarEnableMouseInteraction: event.target.checked,
                })
              }
              aria-label={`${PUBLIC_PRODUCT_IDENTITY.name} Radar pointer offset`}
            />
            <span>Pointer offset</span>
          </label>

          <label className={styles.rangeRow}>
            <span>Speed ({massageLabRadarSpeed.toFixed(2)}x)</span>
            <input
              type="range"
              min="0"
              max="3"
              step="0.05"
              value={massageLabRadarSpeed}
              onChange={(event) =>
                handleSettingsChange({
                  massageLabRadarSpeed: Number(event.target.value),
                })
              }
              aria-label={`${PUBLIC_PRODUCT_IDENTITY.name} Radar speed`}
            />
          </label>

          <label className={styles.rangeRow}>
            <span>Scale ({massageLabRadarScale.toFixed(2)})</span>
            <input
              type="range"
              min="0.1"
              max="2"
              step="0.05"
              value={massageLabRadarScale}
              onChange={(event) =>
                handleSettingsChange({
                  massageLabRadarScale: Number(event.target.value),
                })
              }
              aria-label={`${PUBLIC_PRODUCT_IDENTITY.name} Radar scale`}
            />
          </label>

          <label className={styles.rangeRow}>
            <span>Rings ({massageLabRadarRingCount.toFixed(0)})</span>
            <input
              type="range"
              min="1"
              max="40"
              step="1"
              value={massageLabRadarRingCount}
              onChange={(event) =>
                handleSettingsChange({
                  massageLabRadarRingCount: Number(event.target.value),
                })
              }
              aria-label={`${PUBLIC_PRODUCT_IDENTITY.name} Radar ring count`}
            />
          </label>

          <label className={styles.rangeRow}>
            <span>Spokes ({massageLabRadarSpokeCount.toFixed(0)})</span>
            <input
              type="range"
              min="1"
              max="40"
              step="1"
              value={massageLabRadarSpokeCount}
              onChange={(event) =>
                handleSettingsChange({
                  massageLabRadarSpokeCount: Number(event.target.value),
                })
              }
              aria-label={`${PUBLIC_PRODUCT_IDENTITY.name} Radar spoke count`}
            />
          </label>

          <label className={styles.rangeRow}>
            <span>Ring thickness ({massageLabRadarRingThickness.toFixed(3)})</span>
            <input
              type="range"
              min="0.001"
              max="0.25"
              step="0.001"
              value={massageLabRadarRingThickness}
              onChange={(event) =>
                handleSettingsChange({
                  massageLabRadarRingThickness: Number(event.target.value),
                })
              }
              aria-label={`${PUBLIC_PRODUCT_IDENTITY.name} Radar ring thickness`}
            />
          </label>

          <label className={styles.rangeRow}>
            <span>Spoke thickness ({massageLabRadarSpokeThickness.toFixed(3)})</span>
            <input
              type="range"
              min="0.001"
              max="0.1"
              step="0.001"
              value={massageLabRadarSpokeThickness}
              onChange={(event) =>
                handleSettingsChange({
                  massageLabRadarSpokeThickness: Number(event.target.value),
                })
              }
              aria-label={`${PUBLIC_PRODUCT_IDENTITY.name} Radar spoke thickness`}
            />
          </label>

          <label className={styles.rangeRow}>
            <span>Sweep speed ({massageLabRadarSweepSpeed.toFixed(2)}x)</span>
            <input
              type="range"
              min="0"
              max="4"
              step="0.05"
              value={massageLabRadarSweepSpeed}
              onChange={(event) =>
                handleSettingsChange({
                  massageLabRadarSweepSpeed: Number(event.target.value),
                })
              }
              aria-label={`${PUBLIC_PRODUCT_IDENTITY.name} Radar sweep speed`}
            />
          </label>

          <label className={styles.rangeRow}>
            <span>Sweep width ({massageLabRadarSweepWidth.toFixed(2)})</span>
            <input
              type="range"
              min="0.1"
              max="12"
              step="0.1"
              value={massageLabRadarSweepWidth}
              onChange={(event) =>
                handleSettingsChange({
                  massageLabRadarSweepWidth: Number(event.target.value),
                })
              }
              aria-label={`${PUBLIC_PRODUCT_IDENTITY.name} Radar sweep width`}
            />
          </label>

          <label className={styles.rangeRow}>
            <span>Sweep lobes ({massageLabRadarSweepLobes.toFixed(0)})</span>
            <input
              type="range"
              min="1"
              max="12"
              step="1"
              value={massageLabRadarSweepLobes}
              onChange={(event) =>
                handleSettingsChange({
                  massageLabRadarSweepLobes: Number(event.target.value),
                })
              }
              aria-label={`${PUBLIC_PRODUCT_IDENTITY.name} Radar sweep lobes`}
            />
          </label>

          <label className={styles.rangeRow}>
            <span>Falloff ({massageLabRadarFalloff.toFixed(2)})</span>
            <input
              type="range"
              min="0"
              max="8"
              step="0.1"
              value={massageLabRadarFalloff}
              onChange={(event) =>
                handleSettingsChange({
                  massageLabRadarFalloff: Number(event.target.value),
                })
              }
              aria-label={`${PUBLIC_PRODUCT_IDENTITY.name} Radar falloff`}
            />
          </label>

          <label className={styles.rangeRow}>
            <span>Brightness ({massageLabRadarBrightness.toFixed(2)})</span>
            <input
              type="range"
              min="0"
              max="3"
              step="0.05"
              value={massageLabRadarBrightness}
              onChange={(event) =>
                handleSettingsChange({
                  massageLabRadarBrightness: Number(event.target.value),
                })
              }
              aria-label={`${PUBLIC_PRODUCT_IDENTITY.name} Radar brightness`}
            />
          </label>

          <label className={styles.rangeRow}>
            <span>Mouse influence ({massageLabRadarMouseInfluence.toFixed(2)})</span>
            <input
              type="range"
              min="0"
              max="1"
              step="0.01"
              value={massageLabRadarMouseInfluence}
              onChange={(event) =>
                handleSettingsChange({
                  massageLabRadarMouseInfluence: Number(event.target.value),
                })
              }
              aria-label={`${PUBLIC_PRODUCT_IDENTITY.name} Radar mouse influence`}
            />
          </label>
        </>
      )}

      {option.id === "massage-lab-soft-aurora" && (
        <>
          <label className={styles.checkboxRow}>
            <span>Mouse shift</span>
            <input
              type="checkbox"
              checked={massageLabSoftAuroraEnableMouseInteraction}
              onChange={(event) =>
                handleSettingsChange({
                  massageLabSoftAuroraEnableMouseInteraction: event.target.checked,
                })
              }
              aria-label={`${PUBLIC_PRODUCT_IDENTITY.name} Soft Aurora mouse shift`}
            />
          </label>

          <label className={styles.rangeRow}>
            <span>Speed ({massageLabSoftAuroraSpeed.toFixed(2)}x)</span>
            <input
              type="range"
              min="0"
              max="3"
              step="0.05"
              value={massageLabSoftAuroraSpeed}
              onChange={(event) =>
                handleSettingsChange({
                  massageLabSoftAuroraSpeed: Number(event.target.value),
                })
              }
              aria-label={`${PUBLIC_PRODUCT_IDENTITY.name} Soft Aurora speed`}
            />
          </label>

          <label className={styles.rangeRow}>
            <span>Scale ({massageLabSoftAuroraScale.toFixed(2)})</span>
            <input
              type="range"
              min="0.1"
              max="4"
              step="0.05"
              value={massageLabSoftAuroraScale}
              onChange={(event) =>
                handleSettingsChange({
                  massageLabSoftAuroraScale: Number(event.target.value),
                })
              }
              aria-label={`${PUBLIC_PRODUCT_IDENTITY.name} Soft Aurora scale`}
            />
          </label>

          <label className={styles.rangeRow}>
            <span>Brightness ({massageLabSoftAuroraBrightness.toFixed(2)})</span>
            <input
              type="range"
              min="0"
              max="3"
              step="0.05"
              value={massageLabSoftAuroraBrightness}
              onChange={(event) =>
                handleSettingsChange({
                  massageLabSoftAuroraBrightness: Number(event.target.value),
                })
              }
              aria-label={`${PUBLIC_PRODUCT_IDENTITY.name} Soft Aurora brightness`}
            />
          </label>

          <label className={styles.rangeRow}>
            <span>Noise frequency ({massageLabSoftAuroraNoiseFrequency.toFixed(2)})</span>
            <input
              type="range"
              min="0.1"
              max="8"
              step="0.05"
              value={massageLabSoftAuroraNoiseFrequency}
              onChange={(event) =>
                handleSettingsChange({
                  massageLabSoftAuroraNoiseFrequency: Number(event.target.value),
                })
              }
              aria-label={`${PUBLIC_PRODUCT_IDENTITY.name} Soft Aurora noise frequency`}
            />
          </label>

          <label className={styles.rangeRow}>
            <span>Noise amplitude ({massageLabSoftAuroraNoiseAmplitude.toFixed(2)})</span>
            <input
              type="range"
              min="0"
              max="4"
              step="0.05"
              value={massageLabSoftAuroraNoiseAmplitude}
              onChange={(event) =>
                handleSettingsChange({
                  massageLabSoftAuroraNoiseAmplitude: Number(event.target.value),
                })
              }
              aria-label={`${PUBLIC_PRODUCT_IDENTITY.name} Soft Aurora noise amplitude`}
            />
          </label>

          <label className={styles.rangeRow}>
            <span>Band height ({massageLabSoftAuroraBandHeight.toFixed(2)})</span>
            <input
              type="range"
              min="-1"
              max="2"
              step="0.05"
              value={massageLabSoftAuroraBandHeight}
              onChange={(event) =>
                handleSettingsChange({
                  massageLabSoftAuroraBandHeight: Number(event.target.value),
                })
              }
              aria-label={`${PUBLIC_PRODUCT_IDENTITY.name} Soft Aurora band height`}
            />
          </label>

          <label className={styles.rangeRow}>
            <span>Band spread ({massageLabSoftAuroraBandSpread.toFixed(2)})</span>
            <input
              type="range"
              min="0.1"
              max="4"
              step="0.05"
              value={massageLabSoftAuroraBandSpread}
              onChange={(event) =>
                handleSettingsChange({
                  massageLabSoftAuroraBandSpread: Number(event.target.value),
                })
              }
              aria-label={`${PUBLIC_PRODUCT_IDENTITY.name} Soft Aurora band spread`}
            />
          </label>

          <label className={styles.rangeRow}>
            <span>Octave decay ({massageLabSoftAuroraOctaveDecay.toFixed(2)})</span>
            <input
              type="range"
              min="0"
              max="1"
              step="0.01"
              value={massageLabSoftAuroraOctaveDecay}
              onChange={(event) =>
                handleSettingsChange({
                  massageLabSoftAuroraOctaveDecay: Number(event.target.value),
                })
              }
              aria-label={`${PUBLIC_PRODUCT_IDENTITY.name} Soft Aurora octave decay`}
            />
          </label>

          <label className={styles.rangeRow}>
            <span>Layer offset ({massageLabSoftAuroraLayerOffset.toFixed(2)})</span>
            <input
              type="range"
              min="-6"
              max="6"
              step="0.05"
              value={massageLabSoftAuroraLayerOffset}
              onChange={(event) =>
                handleSettingsChange({
                  massageLabSoftAuroraLayerOffset: Number(event.target.value),
                })
              }
              aria-label={`${PUBLIC_PRODUCT_IDENTITY.name} Soft Aurora layer offset`}
            />
          </label>

          <label className={styles.rangeRow}>
            <span>Color speed ({massageLabSoftAuroraColorSpeed.toFixed(2)}x)</span>
            <input
              type="range"
              min="0"
              max="4"
              step="0.05"
              value={massageLabSoftAuroraColorSpeed}
              onChange={(event) =>
                handleSettingsChange({
                  massageLabSoftAuroraColorSpeed: Number(event.target.value),
                })
              }
              aria-label={`${PUBLIC_PRODUCT_IDENTITY.name} Soft Aurora color speed`}
            />
          </label>

          <label className={styles.rangeRow}>
            <span>Mouse influence ({massageLabSoftAuroraMouseInfluence.toFixed(2)})</span>
            <input
              type="range"
              min="0"
              max="1"
              step="0.01"
              value={massageLabSoftAuroraMouseInfluence}
              onChange={(event) =>
                handleSettingsChange({
                  massageLabSoftAuroraMouseInfluence: Number(event.target.value),
                })
              }
              aria-label={`${PUBLIC_PRODUCT_IDENTITY.name} Soft Aurora mouse influence`}
            />
          </label>
        </>
      )}

      {option.id === "massage-lab-plasma" && (
        <>
          <label className={styles.selectRow}>
            <span>Direction</span>
            <select
              value={massageLabPlasmaDirection}
              onChange={(event) =>
                handleSettingsChange({
                  massageLabPlasmaDirection: event.target.value as MassageLabPlasmaDirection,
                })
              }
              aria-label={`${PUBLIC_PRODUCT_IDENTITY.name} Plasma direction`}
            >
              <option value="forward">Forward</option>
              <option value="reverse">Reverse</option>
              <option value="pingpong">Ping-pong</option>
            </select>
          </label>

          <label className={styles.checkboxRow}>
            <span>Mouse warp</span>
            <input
              type="checkbox"
              checked={massageLabPlasmaMouseInteractive}
              onChange={(event) =>
                handleSettingsChange({
                  massageLabPlasmaMouseInteractive: event.target.checked,
                })
              }
              aria-label={`${PUBLIC_PRODUCT_IDENTITY.name} Plasma mouse warp`}
            />
          </label>

          <label className={styles.rangeRow}>
            <span>Speed ({massageLabPlasmaSpeed.toFixed(2)}x)</span>
            <input
              type="range"
              min="0"
              max="3"
              step="0.05"
              value={massageLabPlasmaSpeed}
              onChange={(event) =>
                handleSettingsChange({
                  massageLabPlasmaSpeed: Number(event.target.value),
                })
              }
              aria-label={`${PUBLIC_PRODUCT_IDENTITY.name} Plasma speed`}
            />
          </label>

          <label className={styles.rangeRow}>
            <span>Scale ({massageLabPlasmaScale.toFixed(2)})</span>
            <input
              type="range"
              min="0.2"
              max="4"
              step="0.05"
              value={massageLabPlasmaScale}
              onChange={(event) =>
                handleSettingsChange({
                  massageLabPlasmaScale: Number(event.target.value),
                })
              }
              aria-label={`${PUBLIC_PRODUCT_IDENTITY.name} Plasma scale`}
            />
          </label>

          <label className={styles.rangeRow}>
            <span>Opacity ({Math.round(massageLabPlasmaOpacity * 100)}%)</span>
            <input
              type="range"
              min="0"
              max="1"
              step="0.01"
              value={massageLabPlasmaOpacity}
              onChange={(event) =>
                handleSettingsChange({
                  massageLabPlasmaOpacity: Number(event.target.value),
                })
              }
              aria-label={`${PUBLIC_PRODUCT_IDENTITY.name} Plasma opacity`}
            />
          </label>
        </>
      )}

      {option.id === "massage-lab-plasma-wave" && (
        <>
          <label className={styles.selectRow}>
            <span>Wave 2 direction</span>
            <select
              value={massageLabPlasmaWaveDirectionTwo}
              onChange={(event) =>
                handleSettingsChange({
                  massageLabPlasmaWaveDirectionTwo: Number(event.target.value) as 1 | -1,
                })
              }
              aria-label={`${PUBLIC_PRODUCT_IDENTITY.name} Plasma Wave secondary direction`}
            >
              <option value={1}>Forward</option>
              <option value={-1}>Reverse</option>
            </select>
          </label>

          <label className={styles.rangeRow}>
            <span>Rotation ({massageLabPlasmaWaveRotationDeg.toFixed(0)}deg)</span>
            <input
              type="range"
              min="-180"
              max="180"
              step="1"
              value={massageLabPlasmaWaveRotationDeg}
              onChange={(event) =>
                handleSettingsChange({
                  massageLabPlasmaWaveRotationDeg: Number(event.target.value),
                })
              }
              aria-label={`${PUBLIC_PRODUCT_IDENTITY.name} Plasma Wave rotation`}
            />
          </label>

          <label className={styles.rangeRow}>
            <span>Focal length ({massageLabPlasmaWaveFocalLength.toFixed(2)})</span>
            <input
              type="range"
              min="0.2"
              max="2"
              step="0.05"
              value={massageLabPlasmaWaveFocalLength}
              onChange={(event) =>
                handleSettingsChange({
                  massageLabPlasmaWaveFocalLength: Number(event.target.value),
                })
              }
              aria-label={`${PUBLIC_PRODUCT_IDENTITY.name} Plasma Wave focal length`}
            />
          </label>

          <label className={styles.rangeRow}>
            <span>Wave 1 speed ({massageLabPlasmaWaveSpeedOne.toFixed(2)})</span>
            <input
              type="range"
              min="0"
              max="0.5"
              step="0.01"
              value={massageLabPlasmaWaveSpeedOne}
              onChange={(event) =>
                handleSettingsChange({
                  massageLabPlasmaWaveSpeedOne: Number(event.target.value),
                })
              }
              aria-label={`${PUBLIC_PRODUCT_IDENTITY.name} Plasma Wave speed 1`}
            />
          </label>

          <label className={styles.rangeRow}>
            <span>Wave 2 speed ({massageLabPlasmaWaveSpeedTwo.toFixed(2)})</span>
            <input
              type="range"
              min="0"
              max="0.5"
              step="0.01"
              value={massageLabPlasmaWaveSpeedTwo}
              onChange={(event) =>
                handleSettingsChange({
                  massageLabPlasmaWaveSpeedTwo: Number(event.target.value),
                })
              }
              aria-label={`${PUBLIC_PRODUCT_IDENTITY.name} Plasma Wave speed 2`}
            />
          </label>

          <label className={styles.rangeRow}>
            <span>Wave 1 bend ({massageLabPlasmaWaveBendOne.toFixed(2)})</span>
            <input
              type="range"
              min="0"
              max="3"
              step="0.05"
              value={massageLabPlasmaWaveBendOne}
              onChange={(event) =>
                handleSettingsChange({
                  massageLabPlasmaWaveBendOne: Number(event.target.value),
                })
              }
              aria-label={`${PUBLIC_PRODUCT_IDENTITY.name} Plasma Wave bend 1`}
            />
          </label>

          <label className={styles.rangeRow}>
            <span>Wave 2 bend ({massageLabPlasmaWaveBendTwo.toFixed(2)})</span>
            <input
              type="range"
              min="0"
              max="3"
              step="0.05"
              value={massageLabPlasmaWaveBendTwo}
              onChange={(event) =>
                handleSettingsChange({
                  massageLabPlasmaWaveBendTwo: Number(event.target.value),
                })
              }
              aria-label={`${PUBLIC_PRODUCT_IDENTITY.name} Plasma Wave bend 2`}
            />
          </label>

          <label className={styles.rangeRow}>
            <span>X offset ({massageLabPlasmaWaveXOffset.toFixed(0)}px)</span>
            <input
              type="range"
              min="-800"
              max="800"
              step="10"
              value={massageLabPlasmaWaveXOffset}
              onChange={(event) =>
                handleSettingsChange({
                  massageLabPlasmaWaveXOffset: Number(event.target.value),
                })
              }
              aria-label={`${PUBLIC_PRODUCT_IDENTITY.name} Plasma Wave x offset`}
            />
          </label>

          <label className={styles.rangeRow}>
            <span>Y offset ({massageLabPlasmaWaveYOffset.toFixed(0)}px)</span>
            <input
              type="range"
              min="-800"
              max="800"
              step="10"
              value={massageLabPlasmaWaveYOffset}
              onChange={(event) =>
                handleSettingsChange({
                  massageLabPlasmaWaveYOffset: Number(event.target.value),
                })
              }
              aria-label={`${PUBLIC_PRODUCT_IDENTITY.name} Plasma Wave y offset`}
            />
          </label>
        </>
      )}

      {option.id === "massage-lab-particles" && (
        <>
          <label className={styles.checkboxRow}>
            <input
              type="checkbox"
              checked={massageLabParticlesMoveOnHover}
              onChange={(event) =>
                handleSettingsChange({
                  massageLabParticlesMoveOnHover: event.target.checked,
                })
              }
            />
            <span>Move on cursor</span>
          </label>

          <label className={styles.checkboxRow}>
            <input
              type="checkbox"
              checked={massageLabParticlesAlpha}
              onChange={(event) =>
                handleSettingsChange({
                  massageLabParticlesAlpha: event.target.checked,
                })
              }
            />
            <span>Soft alpha particles</span>
          </label>

          <label className={styles.checkboxRow}>
            <input
              type="checkbox"
              checked={!massageLabParticlesDisableRotation}
              onChange={(event) =>
                handleSettingsChange({
                  massageLabParticlesDisableRotation: !event.target.checked,
                })
              }
            />
            <span>Rotate cloud</span>
          </label>

          <label className={styles.rangeRow}>
            <span>Particle count ({massageLabParticlesCount.toFixed(0)})</span>
            <input
              type="range"
              min="20"
              max="1500"
              step="10"
              value={massageLabParticlesCount}
              onChange={(event) =>
                handleSettingsChange({
                  massageLabParticlesCount: Number(event.target.value),
                })
              }
              aria-label={`${PUBLIC_PRODUCT_IDENTITY.name} Particles particle count`}
            />
          </label>

          <label className={styles.rangeRow}>
            <span>Spread ({massageLabParticlesSpread.toFixed(1)})</span>
            <input
              type="range"
              min="1"
              max="30"
              step="0.5"
              value={massageLabParticlesSpread}
              onChange={(event) =>
                handleSettingsChange({
                  massageLabParticlesSpread: Number(event.target.value),
                })
              }
              aria-label={`${PUBLIC_PRODUCT_IDENTITY.name} Particles spread`}
            />
          </label>

          <label className={styles.rangeRow}>
            <span>Speed ({massageLabParticlesSpeed.toFixed(2)})</span>
            <input
              type="range"
              min="0"
              max="1"
              step="0.01"
              value={massageLabParticlesSpeed}
              onChange={(event) =>
                handleSettingsChange({
                  massageLabParticlesSpeed: Number(event.target.value),
                })
              }
              aria-label={`${PUBLIC_PRODUCT_IDENTITY.name} Particles speed`}
            />
          </label>

          <label className={styles.rangeRow}>
            <span>Hover push ({massageLabParticlesHoverFactor.toFixed(1)})</span>
            <input
              type="range"
              min="0"
              max="5"
              step="0.1"
              value={massageLabParticlesHoverFactor}
              onChange={(event) =>
                handleSettingsChange({
                  massageLabParticlesHoverFactor: Number(event.target.value),
                })
              }
              aria-label={`${PUBLIC_PRODUCT_IDENTITY.name} Particles hover push`}
            />
          </label>

          <label className={styles.rangeRow}>
            <span>Base size ({massageLabParticlesBaseSize.toFixed(0)})</span>
            <input
              type="range"
              min="10"
              max="300"
              step="5"
              value={massageLabParticlesBaseSize}
              onChange={(event) =>
                handleSettingsChange({
                  massageLabParticlesBaseSize: Number(event.target.value),
                })
              }
              aria-label={`${PUBLIC_PRODUCT_IDENTITY.name} Particles base size`}
            />
          </label>

          <label className={styles.rangeRow}>
            <span>Size randomness ({massageLabParticlesSizeRandomness.toFixed(1)})</span>
            <input
              type="range"
              min="0"
              max="3"
              step="0.1"
              value={massageLabParticlesSizeRandomness}
              onChange={(event) =>
                handleSettingsChange({
                  massageLabParticlesSizeRandomness: Number(event.target.value),
                })
              }
              aria-label={`${PUBLIC_PRODUCT_IDENTITY.name} Particles size randomness`}
            />
          </label>

          <label className={styles.rangeRow}>
            <span>Camera distance ({massageLabParticlesCameraDistance.toFixed(0)})</span>
            <input
              type="range"
              min="5"
              max="60"
              step="1"
              value={massageLabParticlesCameraDistance}
              onChange={(event) =>
                handleSettingsChange({
                  massageLabParticlesCameraDistance: Number(event.target.value),
                })
              }
              aria-label={`${PUBLIC_PRODUCT_IDENTITY.name} Particles camera distance`}
            />
          </label>

          <label className={styles.rangeRow}>
            <span>Pixel ratio ({massageLabParticlesPixelRatio.toFixed(1)})</span>
            <input
              type="range"
              min="0.5"
              max="2"
              step="0.1"
              value={massageLabParticlesPixelRatio}
              onChange={(event) =>
                handleSettingsChange({
                  massageLabParticlesPixelRatio: Number(event.target.value),
                })
              }
              aria-label={`${PUBLIC_PRODUCT_IDENTITY.name} Particles pixel ratio`}
            />
          </label>
        </>
      )}

      {option.id === "massage-lab-gradient-blinds" && (
        <>
          <label className={styles.checkboxRow}>
            <input
              type="checkbox"
              checked={massageLabGradientBlindsEnableMouseInteraction}
              onChange={(event) =>
                handleSettingsChange({
                  massageLabGradientBlindsEnableMouseInteraction: event.target.checked,
                })
              }
            />
            <span>Enable cursor spotlight</span>
          </label>

          <label className={styles.checkboxRow}>
            <input
              type="checkbox"
              checked={massageLabGradientBlindsMirror}
              onChange={(event) =>
                handleSettingsChange({
                  massageLabGradientBlindsMirror: event.target.checked,
                })
              }
            />
            <span>Mirror gradient</span>
          </label>

          <label className={styles.selectRow}>
            <span>Shine direction</span>
            <select
              value={massageLabGradientBlindsShineDirection}
              onChange={(event) =>
                handleSettingsChange({
                  massageLabGradientBlindsShineDirection: event.target.value as MassageLabGradientBlindsShineDirection,
                })
              }
              aria-label={`${PUBLIC_PRODUCT_IDENTITY.name} Gradient Blinds shine direction`}
            >
              <option value="left">Left</option>
              <option value="right">Right</option>
            </select>
          </label>

          <label className={styles.selectRow}>
            <span>Blend mode</span>
            <select
              value={massageLabGradientBlindsBlendMode}
              onChange={(event) =>
                handleSettingsChange({
                  massageLabGradientBlindsBlendMode: event.target.value as MassageLabGradientBlindsBlendMode,
                })
              }
              aria-label={`${PUBLIC_PRODUCT_IDENTITY.name} Gradient Blinds blend mode`}
            >
              <option value="normal">Normal</option>
              <option value="screen">Screen</option>
              <option value="lighten">Lighten</option>
              <option value="plus-lighter">Plus lighter</option>
            </select>
          </label>

          <label className={styles.rangeRow}>
            <span>Angle ({massageLabGradientBlindsAngle.toFixed(0)}deg)</span>
            <input
              type="range"
              min="-180"
              max="180"
              step="1"
              value={massageLabGradientBlindsAngle}
              onChange={(event) =>
                handleSettingsChange({
                  massageLabGradientBlindsAngle: Number(event.target.value),
                })
              }
              aria-label={`${PUBLIC_PRODUCT_IDENTITY.name} Gradient Blinds angle`}
            />
          </label>

          <label className={styles.rangeRow}>
            <span>Noise ({massageLabGradientBlindsNoise.toFixed(2)})</span>
            <input
              type="range"
              min="0"
              max="1"
              step="0.01"
              value={massageLabGradientBlindsNoise}
              onChange={(event) =>
                handleSettingsChange({
                  massageLabGradientBlindsNoise: Number(event.target.value),
                })
              }
              aria-label={`${PUBLIC_PRODUCT_IDENTITY.name} Gradient Blinds noise`}
            />
          </label>

          <label className={styles.rangeRow}>
            <span>Blind count ({massageLabGradientBlindsBlindCount.toFixed(0)})</span>
            <input
              type="range"
              min="1"
              max="80"
              step="1"
              value={massageLabGradientBlindsBlindCount}
              onChange={(event) =>
                handleSettingsChange({
                  massageLabGradientBlindsBlindCount: Number(event.target.value),
                })
              }
              aria-label={`${PUBLIC_PRODUCT_IDENTITY.name} Gradient Blinds blind count`}
            />
          </label>

          <label className={styles.rangeRow}>
            <span>Min blind width ({massageLabGradientBlindsBlindMinWidth.toFixed(0)}px)</span>
            <input
              type="range"
              min="0"
              max="240"
              step="5"
              value={massageLabGradientBlindsBlindMinWidth}
              onChange={(event) =>
                handleSettingsChange({
                  massageLabGradientBlindsBlindMinWidth: Number(event.target.value),
                })
              }
              aria-label={`${PUBLIC_PRODUCT_IDENTITY.name} Gradient Blinds minimum blind width`}
            />
          </label>

          <label className={styles.rangeRow}>
            <span>Mouse damping ({massageLabGradientBlindsMouseDampening.toFixed(2)})</span>
            <input
              type="range"
              min="0"
              max="1"
              step="0.01"
              value={massageLabGradientBlindsMouseDampening}
              onChange={(event) =>
                handleSettingsChange({
                  massageLabGradientBlindsMouseDampening: Number(event.target.value),
                })
              }
              aria-label={`${PUBLIC_PRODUCT_IDENTITY.name} Gradient Blinds mouse damping`}
            />
          </label>

          <label className={styles.rangeRow}>
            <span>Spotlight radius ({massageLabGradientBlindsSpotlightRadius.toFixed(2)})</span>
            <input
              type="range"
              min="0.05"
              max="1.5"
              step="0.01"
              value={massageLabGradientBlindsSpotlightRadius}
              onChange={(event) =>
                handleSettingsChange({
                  massageLabGradientBlindsSpotlightRadius: Number(event.target.value),
                })
              }
              aria-label={`${PUBLIC_PRODUCT_IDENTITY.name} Gradient Blinds spotlight radius`}
            />
          </label>

          <label className={styles.rangeRow}>
            <span>Spotlight softness ({massageLabGradientBlindsSpotlightSoftness.toFixed(1)})</span>
            <input
              type="range"
              min="0.2"
              max="4"
              step="0.1"
              value={massageLabGradientBlindsSpotlightSoftness}
              onChange={(event) =>
                handleSettingsChange({
                  massageLabGradientBlindsSpotlightSoftness: Number(event.target.value),
                })
              }
              aria-label={`${PUBLIC_PRODUCT_IDENTITY.name} Gradient Blinds spotlight softness`}
            />
          </label>

          <label className={styles.rangeRow}>
            <span>Spotlight opacity ({massageLabGradientBlindsSpotlightOpacity.toFixed(2)})</span>
            <input
              type="range"
              min="0"
              max="2"
              step="0.01"
              value={massageLabGradientBlindsSpotlightOpacity}
              onChange={(event) =>
                handleSettingsChange({
                  massageLabGradientBlindsSpotlightOpacity: Number(event.target.value),
                })
              }
              aria-label={`${PUBLIC_PRODUCT_IDENTITY.name} Gradient Blinds spotlight opacity`}
            />
          </label>

          <label className={styles.rangeRow}>
            <span>Distortion ({massageLabGradientBlindsDistort.toFixed(2)})</span>
            <input
              type="range"
              min="0"
              max="5"
              step="0.05"
              value={massageLabGradientBlindsDistort}
              onChange={(event) =>
                handleSettingsChange({
                  massageLabGradientBlindsDistort: Number(event.target.value),
                })
              }
              aria-label={`${PUBLIC_PRODUCT_IDENTITY.name} Gradient Blinds distortion`}
            />
          </label>

          <label className={styles.rangeRow}>
            <span>Pixel ratio ({massageLabGradientBlindsDpr.toFixed(1)})</span>
            <input
              type="range"
              min="0.5"
              max="2"
              step="0.1"
              value={massageLabGradientBlindsDpr}
              onChange={(event) =>
                handleSettingsChange({
                  massageLabGradientBlindsDpr: Number(event.target.value),
                })
              }
              aria-label={`${PUBLIC_PRODUCT_IDENTITY.name} Gradient Blinds pixel ratio`}
            />
          </label>
        </>
      )}

      {option.id === "massage-lab-grainient" && (
        <>
          <label className={styles.checkboxRow}>
            <input
              type="checkbox"
              checked={massageLabGrainientGrainAnimated}
              onChange={(event) =>
                handleSettingsChange({
                  massageLabGrainientGrainAnimated: event.target.checked,
                })
              }
            />
            <span>Animated grain</span>
          </label>

          <label className={styles.rangeRow}>
            <span>Time speed ({massageLabGrainientTimeSpeed.toFixed(2)})</span>
            <input
              type="range"
              min="0"
              max="2"
              step="0.01"
              value={massageLabGrainientTimeSpeed}
              onChange={(event) =>
                handleSettingsChange({
                  massageLabGrainientTimeSpeed: Number(event.target.value),
                })
              }
              aria-label={`${PUBLIC_PRODUCT_IDENTITY.name} Grainient time speed`}
            />
          </label>

          <label className={styles.rangeRow}>
            <span>Color balance ({massageLabGrainientColorBalance.toFixed(2)})</span>
            <input
              type="range"
              min="-1"
              max="1"
              step="0.01"
              value={massageLabGrainientColorBalance}
              onChange={(event) =>
                handleSettingsChange({
                  massageLabGrainientColorBalance: Number(event.target.value),
                })
              }
              aria-label={`${PUBLIC_PRODUCT_IDENTITY.name} Grainient color balance`}
            />
          </label>

          <label className={styles.rangeRow}>
            <span>Warp strength ({massageLabGrainientWarpStrength.toFixed(2)})</span>
            <input
              type="range"
              min="0"
              max="5"
              step="0.05"
              value={massageLabGrainientWarpStrength}
              onChange={(event) =>
                handleSettingsChange({
                  massageLabGrainientWarpStrength: Number(event.target.value),
                })
              }
              aria-label={`${PUBLIC_PRODUCT_IDENTITY.name} Grainient warp strength`}
            />
          </label>

          <label className={styles.rangeRow}>
            <span>Warp frequency ({massageLabGrainientWarpFrequency.toFixed(1)})</span>
            <input
              type="range"
              min="0.1"
              max="20"
              step="0.1"
              value={massageLabGrainientWarpFrequency}
              onChange={(event) =>
                handleSettingsChange({
                  massageLabGrainientWarpFrequency: Number(event.target.value),
                })
              }
              aria-label={`${PUBLIC_PRODUCT_IDENTITY.name} Grainient warp frequency`}
            />
          </label>

          <label className={styles.rangeRow}>
            <span>Warp speed ({massageLabGrainientWarpSpeed.toFixed(2)})</span>
            <input
              type="range"
              min="0"
              max="6"
              step="0.05"
              value={massageLabGrainientWarpSpeed}
              onChange={(event) =>
                handleSettingsChange({
                  massageLabGrainientWarpSpeed: Number(event.target.value),
                })
              }
              aria-label={`${PUBLIC_PRODUCT_IDENTITY.name} Grainient warp speed`}
            />
          </label>

          <label className={styles.rangeRow}>
            <span>Warp amplitude ({massageLabGrainientWarpAmplitude.toFixed(0)})</span>
            <input
              type="range"
              min="1"
              max="160"
              step="1"
              value={massageLabGrainientWarpAmplitude}
              onChange={(event) =>
                handleSettingsChange({
                  massageLabGrainientWarpAmplitude: Number(event.target.value),
                })
              }
              aria-label={`${PUBLIC_PRODUCT_IDENTITY.name} Grainient warp amplitude`}
            />
          </label>

          <label className={styles.rangeRow}>
            <span>Blend angle ({massageLabGrainientBlendAngle.toFixed(0)}deg)</span>
            <input
              type="range"
              min="-180"
              max="180"
              step="1"
              value={massageLabGrainientBlendAngle}
              onChange={(event) =>
                handleSettingsChange({
                  massageLabGrainientBlendAngle: Number(event.target.value),
                })
              }
              aria-label={`${PUBLIC_PRODUCT_IDENTITY.name} Grainient blend angle`}
            />
          </label>

          <label className={styles.rangeRow}>
            <span>Blend softness ({massageLabGrainientBlendSoftness.toFixed(2)})</span>
            <input
              type="range"
              min="0"
              max="1"
              step="0.01"
              value={massageLabGrainientBlendSoftness}
              onChange={(event) =>
                handleSettingsChange({
                  massageLabGrainientBlendSoftness: Number(event.target.value),
                })
              }
              aria-label={`${PUBLIC_PRODUCT_IDENTITY.name} Grainient blend softness`}
            />
          </label>

          <label className={styles.rangeRow}>
            <span>Rotation amount ({massageLabGrainientRotationAmount.toFixed(0)})</span>
            <input
              type="range"
              min="0"
              max="1200"
              step="10"
              value={massageLabGrainientRotationAmount}
              onChange={(event) =>
                handleSettingsChange({
                  massageLabGrainientRotationAmount: Number(event.target.value),
                })
              }
              aria-label={`${PUBLIC_PRODUCT_IDENTITY.name} Grainient rotation amount`}
            />
          </label>

          <label className={styles.rangeRow}>
            <span>Noise scale ({massageLabGrainientNoiseScale.toFixed(1)})</span>
            <input
              type="range"
              min="0.1"
              max="8"
              step="0.1"
              value={massageLabGrainientNoiseScale}
              onChange={(event) =>
                handleSettingsChange({
                  massageLabGrainientNoiseScale: Number(event.target.value),
                })
              }
              aria-label={`${PUBLIC_PRODUCT_IDENTITY.name} Grainient noise scale`}
            />
          </label>

          <label className={styles.rangeRow}>
            <span>Grain amount ({massageLabGrainientGrainAmount.toFixed(2)})</span>
            <input
              type="range"
              min="0"
              max="1"
              step="0.01"
              value={massageLabGrainientGrainAmount}
              onChange={(event) =>
                handleSettingsChange({
                  massageLabGrainientGrainAmount: Number(event.target.value),
                })
              }
              aria-label={`${PUBLIC_PRODUCT_IDENTITY.name} Grainient grain amount`}
            />
          </label>

          <label className={styles.rangeRow}>
            <span>Grain scale ({massageLabGrainientGrainScale.toFixed(1)})</span>
            <input
              type="range"
              min="0.1"
              max="12"
              step="0.1"
              value={massageLabGrainientGrainScale}
              onChange={(event) =>
                handleSettingsChange({
                  massageLabGrainientGrainScale: Number(event.target.value),
                })
              }
              aria-label={`${PUBLIC_PRODUCT_IDENTITY.name} Grainient grain scale`}
            />
          </label>

          <label className={styles.rangeRow}>
            <span>Contrast ({massageLabGrainientContrast.toFixed(2)})</span>
            <input
              type="range"
              min="0.2"
              max="4"
              step="0.05"
              value={massageLabGrainientContrast}
              onChange={(event) =>
                handleSettingsChange({
                  massageLabGrainientContrast: Number(event.target.value),
                })
              }
              aria-label={`${PUBLIC_PRODUCT_IDENTITY.name} Grainient contrast`}
            />
          </label>

          <label className={styles.rangeRow}>
            <span>Gamma ({massageLabGrainientGamma.toFixed(2)})</span>
            <input
              type="range"
              min="0.2"
              max="4"
              step="0.05"
              value={massageLabGrainientGamma}
              onChange={(event) =>
                handleSettingsChange({
                  massageLabGrainientGamma: Number(event.target.value),
                })
              }
              aria-label={`${PUBLIC_PRODUCT_IDENTITY.name} Grainient gamma`}
            />
          </label>

          <label className={styles.rangeRow}>
            <span>Saturation ({massageLabGrainientSaturation.toFixed(2)})</span>
            <input
              type="range"
              min="0"
              max="3"
              step="0.05"
              value={massageLabGrainientSaturation}
              onChange={(event) =>
                handleSettingsChange({
                  massageLabGrainientSaturation: Number(event.target.value),
                })
              }
              aria-label={`${PUBLIC_PRODUCT_IDENTITY.name} Grainient saturation`}
            />
          </label>

          <label className={styles.rangeRow}>
            <span>Center X ({massageLabGrainientCenterX.toFixed(2)})</span>
            <input
              type="range"
              min="-1"
              max="1"
              step="0.01"
              value={massageLabGrainientCenterX}
              onChange={(event) =>
                handleSettingsChange({
                  massageLabGrainientCenterX: Number(event.target.value),
                })
              }
              aria-label={`${PUBLIC_PRODUCT_IDENTITY.name} Grainient center X`}
            />
          </label>

          <label className={styles.rangeRow}>
            <span>Center Y ({massageLabGrainientCenterY.toFixed(2)})</span>
            <input
              type="range"
              min="-1"
              max="1"
              step="0.01"
              value={massageLabGrainientCenterY}
              onChange={(event) =>
                handleSettingsChange({
                  massageLabGrainientCenterY: Number(event.target.value),
                })
              }
              aria-label={`${PUBLIC_PRODUCT_IDENTITY.name} Grainient center Y`}
            />
          </label>

          <label className={styles.rangeRow}>
            <span>Zoom ({massageLabGrainientZoom.toFixed(2)})</span>
            <input
              type="range"
              min="0.2"
              max="3"
              step="0.05"
              value={massageLabGrainientZoom}
              onChange={(event) =>
                handleSettingsChange({
                  massageLabGrainientZoom: Number(event.target.value),
                })
              }
              aria-label={`${PUBLIC_PRODUCT_IDENTITY.name} Grainient zoom`}
            />
          </label>
        </>
      )}

      {option.id === "massage-lab-grid-scan" && (
        <>
          <label className={styles.checkboxRow}>
            <input
              type="checkbox"
              checked={massageLabGridScanEnablePointerInteraction}
              onChange={(event) =>
                handleSettingsChange({
                  massageLabGridScanEnablePointerInteraction: event.target.checked,
                })
              }
            />
            <span>Pointer skew</span>
          </label>

          <label className={styles.checkboxRow}>
            <input
              type="checkbox"
              checked={massageLabGridScanScanOnClick}
              onChange={(event) =>
                handleSettingsChange({
                  massageLabGridScanScanOnClick: event.target.checked,
                })
              }
            />
            <span>Click scan pulses</span>
          </label>

          <label className={styles.selectRow}>
            <span>Line style</span>
            <select
              value={massageLabGridScanLineStyle}
              onChange={(event) =>
                handleSettingsChange({
                  massageLabGridScanLineStyle: event.target.value as MassageLabGridScanLineStyle,
                })
              }
              aria-label={`${PUBLIC_PRODUCT_IDENTITY.name} Grid Scan line style`}
            >
              <option value="solid">Solid</option>
              <option value="dashed">Dashed</option>
              <option value="dotted">Dotted</option>
            </select>
          </label>

          <label className={styles.selectRow}>
            <span>Scan direction</span>
            <select
              value={massageLabGridScanDirection}
              onChange={(event) =>
                handleSettingsChange({
                  massageLabGridScanDirection: event.target.value as MassageLabGridScanDirection,
                })
              }
              aria-label={`${PUBLIC_PRODUCT_IDENTITY.name} Grid Scan direction`}
            >
              <option value="forward">Forward</option>
              <option value="backward">Backward</option>
              <option value="pingpong">Ping pong</option>
            </select>
          </label>

          <label className={styles.rangeRow}>
            <span>Sensitivity ({massageLabGridScanSensitivity.toFixed(2)})</span>
            <input
              type="range"
              min="0"
              max="1"
              step="0.01"
              value={massageLabGridScanSensitivity}
              onChange={(event) =>
                handleSettingsChange({
                  massageLabGridScanSensitivity: Number(event.target.value),
                })
              }
              aria-label={`${PUBLIC_PRODUCT_IDENTITY.name} Grid Scan sensitivity`}
            />
          </label>

          <label className={styles.rangeRow}>
            <span>Line thickness ({massageLabGridScanLineThickness.toFixed(1)})</span>
            <input
              type="range"
              min="0.2"
              max="6"
              step="0.1"
              value={massageLabGridScanLineThickness}
              onChange={(event) =>
                handleSettingsChange({
                  massageLabGridScanLineThickness: Number(event.target.value),
                })
              }
              aria-label={`${PUBLIC_PRODUCT_IDENTITY.name} Grid Scan line thickness`}
            />
          </label>

          <label className={styles.rangeRow}>
            <span>Scan opacity ({massageLabGridScanScanOpacity.toFixed(2)})</span>
            <input
              type="range"
              min="0"
              max="1"
              step="0.01"
              value={massageLabGridScanScanOpacity}
              onChange={(event) =>
                handleSettingsChange({
                  massageLabGridScanScanOpacity: Number(event.target.value),
                })
              }
              aria-label={`${PUBLIC_PRODUCT_IDENTITY.name} Grid Scan opacity`}
            />
          </label>

          <label className={styles.rangeRow}>
            <span>Grid scale ({massageLabGridScanGridScale.toFixed(2)})</span>
            <input
              type="range"
              min="0.02"
              max="0.5"
              step="0.01"
              value={massageLabGridScanGridScale}
              onChange={(event) =>
                handleSettingsChange({
                  massageLabGridScanGridScale: Number(event.target.value),
                })
              }
              aria-label={`${PUBLIC_PRODUCT_IDENTITY.name} Grid Scan grid scale`}
            />
          </label>

          <label className={styles.rangeRow}>
            <span>Line jitter ({massageLabGridScanLineJitter.toFixed(2)})</span>
            <input
              type="range"
              min="0"
              max="1"
              step="0.01"
              value={massageLabGridScanLineJitter}
              onChange={(event) =>
                handleSettingsChange({
                  massageLabGridScanLineJitter: Number(event.target.value),
                })
              }
              aria-label={`${PUBLIC_PRODUCT_IDENTITY.name} Grid Scan line jitter`}
            />
          </label>

          <label className={styles.rangeRow}>
            <span>Noise ({massageLabGridScanNoiseIntensity.toFixed(3)})</span>
            <input
              type="range"
              min="0"
              max="0.25"
              step="0.005"
              value={massageLabGridScanNoiseIntensity}
              onChange={(event) =>
                handleSettingsChange({
                  massageLabGridScanNoiseIntensity: Number(event.target.value),
                })
              }
              aria-label={`${PUBLIC_PRODUCT_IDENTITY.name} Grid Scan noise`}
            />
          </label>

          <label className={styles.rangeRow}>
            <span>Bloom opacity ({massageLabGridScanBloomOpacity.toFixed(2)})</span>
            <input
              type="range"
              min="0"
              max="2"
              step="0.05"
              value={massageLabGridScanBloomOpacity}
              onChange={(event) =>
                handleSettingsChange({
                  massageLabGridScanBloomOpacity: Number(event.target.value),
                })
              }
              aria-label={`${PUBLIC_PRODUCT_IDENTITY.name} Grid Scan bloom opacity`}
            />
          </label>

          <label className={styles.rangeRow}>
            <span>Scan glow ({massageLabGridScanScanGlow.toFixed(2)})</span>
            <input
              type="range"
              min="0.1"
              max="3"
              step="0.05"
              value={massageLabGridScanScanGlow}
              onChange={(event) =>
                handleSettingsChange({
                  massageLabGridScanScanGlow: Number(event.target.value),
                })
              }
              aria-label={`${PUBLIC_PRODUCT_IDENTITY.name} Grid Scan glow`}
            />
          </label>

          <label className={styles.rangeRow}>
            <span>Scan softness ({massageLabGridScanScanSoftness.toFixed(1)})</span>
            <input
              type="range"
              min="0.2"
              max="6"
              step="0.1"
              value={massageLabGridScanScanSoftness}
              onChange={(event) =>
                handleSettingsChange({
                  massageLabGridScanScanSoftness: Number(event.target.value),
                })
              }
              aria-label={`${PUBLIC_PRODUCT_IDENTITY.name} Grid Scan softness`}
            />
          </label>

          <label className={styles.rangeRow}>
            <span>Phase taper ({massageLabGridScanPhaseTaper.toFixed(2)})</span>
            <input
              type="range"
              min="0"
              max="0.49"
              step="0.01"
              value={massageLabGridScanPhaseTaper}
              onChange={(event) =>
                handleSettingsChange({
                  massageLabGridScanPhaseTaper: Number(event.target.value),
                })
              }
              aria-label={`${PUBLIC_PRODUCT_IDENTITY.name} Grid Scan phase taper`}
            />
          </label>

          <label className={styles.rangeRow}>
            <span>Scan duration ({massageLabGridScanScanDuration.toFixed(2)}s)</span>
            <input
              type="range"
              min="0.05"
              max="10"
              step="0.05"
              value={massageLabGridScanScanDuration}
              onChange={(event) =>
                handleSettingsChange({
                  massageLabGridScanScanDuration: Number(event.target.value),
                })
              }
              aria-label={`${PUBLIC_PRODUCT_IDENTITY.name} Grid Scan duration`}
            />
          </label>

          <label className={styles.rangeRow}>
            <span>Scan delay ({massageLabGridScanScanDelay.toFixed(2)}s)</span>
            <input
              type="range"
              min="0"
              max="10"
              step="0.05"
              value={massageLabGridScanScanDelay}
              onChange={(event) =>
                handleSettingsChange({
                  massageLabGridScanScanDelay: Number(event.target.value),
                })
              }
              aria-label={`${PUBLIC_PRODUCT_IDENTITY.name} Grid Scan delay`}
            />
          </label>
        </>
      )}

      {option.id === "massage-lab-beams" && (
        <>
          <label className={styles.rangeRow}>
            <span>Beam width ({massageLabBeamsBeamWidth.toFixed(1)})</span>
            <input
              type="range"
              min="0.2"
              max="6"
              step="0.1"
              value={massageLabBeamsBeamWidth}
              onChange={(event) =>
                handleSettingsChange({
                  massageLabBeamsBeamWidth: Number(event.target.value),
                })
              }
              aria-label={`${PUBLIC_PRODUCT_IDENTITY.name} Beams width`}
            />
          </label>

          <label className={styles.rangeRow}>
            <span>Beam height ({massageLabBeamsBeamHeight.toFixed(0)})</span>
            <input
              type="range"
              min="4"
              max="32"
              step="1"
              value={massageLabBeamsBeamHeight}
              onChange={(event) =>
                handleSettingsChange({
                  massageLabBeamsBeamHeight: Number(event.target.value),
                })
              }
              aria-label={`${PUBLIC_PRODUCT_IDENTITY.name} Beams height`}
            />
          </label>

          <label className={styles.rangeRow}>
            <span>Beam count ({massageLabBeamsBeamNumber.toFixed(0)})</span>
            <input
              type="range"
              min="1"
              max="48"
              step="1"
              value={massageLabBeamsBeamNumber}
              onChange={(event) =>
                handleSettingsChange({
                  massageLabBeamsBeamNumber: Number(event.target.value),
                })
              }
              aria-label={`${PUBLIC_PRODUCT_IDENTITY.name} Beams count`}
            />
          </label>

          <label className={styles.rangeRow}>
            <span>Speed ({massageLabBeamsSpeed.toFixed(2)}x)</span>
            <input
              type="range"
              min="0"
              max="8"
              step="0.05"
              value={massageLabBeamsSpeed}
              onChange={(event) =>
                handleSettingsChange({
                  massageLabBeamsSpeed: Number(event.target.value),
                })
              }
              aria-label={`${PUBLIC_PRODUCT_IDENTITY.name} Beams speed`}
            />
          </label>

          <label className={styles.rangeRow}>
            <span>Noise ({massageLabBeamsNoiseIntensity.toFixed(2)})</span>
            <input
              type="range"
              min="0"
              max="4"
              step="0.05"
              value={massageLabBeamsNoiseIntensity}
              onChange={(event) =>
                handleSettingsChange({
                  massageLabBeamsNoiseIntensity: Number(event.target.value),
                })
              }
              aria-label={`${PUBLIC_PRODUCT_IDENTITY.name} Beams noise`}
            />
          </label>

          <label className={styles.rangeRow}>
            <span>Scale ({massageLabBeamsScale.toFixed(2)})</span>
            <input
              type="range"
              min="0.02"
              max="1.5"
              step="0.01"
              value={massageLabBeamsScale}
              onChange={(event) =>
                handleSettingsChange({
                  massageLabBeamsScale: Number(event.target.value),
                })
              }
              aria-label={`${PUBLIC_PRODUCT_IDENTITY.name} Beams scale`}
            />
          </label>

          <label className={styles.rangeRow}>
            <span>Rotation ({massageLabBeamsRotation.toFixed(0)}deg)</span>
            <input
              type="range"
              min="-180"
              max="180"
              step="1"
              value={massageLabBeamsRotation}
              onChange={(event) =>
                handleSettingsChange({
                  massageLabBeamsRotation: Number(event.target.value),
                })
              }
              aria-label={`${PUBLIC_PRODUCT_IDENTITY.name} Beams rotation`}
            />
          </label>
        </>
      )}

      {option.id === "massage-lab-pixel-snow" && (
        <>
          <label className={styles.selectRow}>
            <span>Variant</span>
            <select
              value={massageLabPixelSnowVariant}
              onChange={(event) =>
                handleSettingsChange({
                  massageLabPixelSnowVariant: event.target.value as MassageLabPixelSnowVariant,
                })
              }
              aria-label={`${PUBLIC_PRODUCT_IDENTITY.name} Pixel Snow variant`}
            >
              <option value="square">Square</option>
              <option value="round">Round</option>
              <option value="snowflake">Snowflake</option>
            </select>
          </label>

          <label className={styles.rangeRow}>
            <span>Flake size ({massageLabPixelSnowFlakeSize.toFixed(3)})</span>
            <input
              type="range"
              min="0.001"
              max="0.08"
              step="0.001"
              value={massageLabPixelSnowFlakeSize}
              onChange={(event) =>
                handleSettingsChange({
                  massageLabPixelSnowFlakeSize: Number(event.target.value),
                })
              }
              aria-label={`${PUBLIC_PRODUCT_IDENTITY.name} Pixel Snow flake size`}
            />
          </label>

          <label className={styles.rangeRow}>
            <span>Minimum flake ({massageLabPixelSnowMinFlakeSize.toFixed(2)})</span>
            <input
              type="range"
              min="0.1"
              max="6"
              step="0.05"
              value={massageLabPixelSnowMinFlakeSize}
              onChange={(event) =>
                handleSettingsChange({
                  massageLabPixelSnowMinFlakeSize: Number(event.target.value),
                })
              }
              aria-label={`${PUBLIC_PRODUCT_IDENTITY.name} Pixel Snow minimum flake size`}
            />
          </label>

          <label className={styles.rangeRow}>
            <span>Pixel resolution ({massageLabPixelSnowPixelResolution.toFixed(0)})</span>
            <input
              type="range"
              min="40"
              max="640"
              step="10"
              value={massageLabPixelSnowPixelResolution}
              onChange={(event) =>
                handleSettingsChange({
                  massageLabPixelSnowPixelResolution: Number(event.target.value),
                })
              }
              aria-label={`${PUBLIC_PRODUCT_IDENTITY.name} Pixel Snow pixel resolution`}
            />
          </label>

          <label className={styles.rangeRow}>
            <span>Speed ({massageLabPixelSnowSpeed.toFixed(2)}x)</span>
            <input
              type="range"
              min="0"
              max="5"
              step="0.05"
              value={massageLabPixelSnowSpeed}
              onChange={(event) =>
                handleSettingsChange({
                  massageLabPixelSnowSpeed: Number(event.target.value),
                })
              }
              aria-label={`${PUBLIC_PRODUCT_IDENTITY.name} Pixel Snow speed`}
            />
          </label>

          <label className={styles.rangeRow}>
            <span>Depth fade ({massageLabPixelSnowDepthFade.toFixed(1)})</span>
            <input
              type="range"
              min="1"
              max="40"
              step="0.5"
              value={massageLabPixelSnowDepthFade}
              onChange={(event) =>
                handleSettingsChange({
                  massageLabPixelSnowDepthFade: Number(event.target.value),
                })
              }
              aria-label={`${PUBLIC_PRODUCT_IDENTITY.name} Pixel Snow depth fade`}
            />
          </label>

          <label className={styles.rangeRow}>
            <span>Far plane ({massageLabPixelSnowFarPlane.toFixed(0)})</span>
            <input
              type="range"
              min="4"
              max="80"
              step="1"
              value={massageLabPixelSnowFarPlane}
              onChange={(event) =>
                handleSettingsChange({
                  massageLabPixelSnowFarPlane: Number(event.target.value),
                })
              }
              aria-label={`${PUBLIC_PRODUCT_IDENTITY.name} Pixel Snow far plane`}
            />
          </label>

          <label className={styles.rangeRow}>
            <span>Brightness ({massageLabPixelSnowBrightness.toFixed(2)})</span>
            <input
              type="range"
              min="0.1"
              max="4"
              step="0.05"
              value={massageLabPixelSnowBrightness}
              onChange={(event) =>
                handleSettingsChange({
                  massageLabPixelSnowBrightness: Number(event.target.value),
                })
              }
              aria-label={`${PUBLIC_PRODUCT_IDENTITY.name} Pixel Snow brightness`}
            />
          </label>

          <label className={styles.rangeRow}>
            <span>Gamma ({massageLabPixelSnowGamma.toFixed(3)})</span>
            <input
              type="range"
              min="0.1"
              max="2"
              step="0.01"
              value={massageLabPixelSnowGamma}
              onChange={(event) =>
                handleSettingsChange({
                  massageLabPixelSnowGamma: Number(event.target.value),
                })
              }
              aria-label={`${PUBLIC_PRODUCT_IDENTITY.name} Pixel Snow gamma`}
            />
          </label>

          <label className={styles.rangeRow}>
            <span>Density ({massageLabPixelSnowDensity.toFixed(2)})</span>
            <input
              type="range"
              min="0.02"
              max="1"
              step="0.01"
              value={massageLabPixelSnowDensity}
              onChange={(event) =>
                handleSettingsChange({
                  massageLabPixelSnowDensity: Number(event.target.value),
                })
              }
              aria-label={`${PUBLIC_PRODUCT_IDENTITY.name} Pixel Snow density`}
            />
          </label>

          <label className={styles.rangeRow}>
            <span>Direction ({massageLabPixelSnowDirection.toFixed(0)}deg)</span>
            <input
              type="range"
              min="0"
              max="360"
              step="1"
              value={massageLabPixelSnowDirection}
              onChange={(event) =>
                handleSettingsChange({
                  massageLabPixelSnowDirection: Number(event.target.value),
                })
              }
              aria-label={`${PUBLIC_PRODUCT_IDENTITY.name} Pixel Snow direction`}
            />
          </label>
        </>
      )}

      {option.id === "massage-lab-lightning" && (
        <>
          <label className={styles.rangeRow}>
            <span>X offset ({massageLabLightningXOffset.toFixed(2)})</span>
            <input
              type="range"
              min="-2"
              max="2"
              step="0.05"
              value={massageLabLightningXOffset}
              onChange={(event) =>
                handleSettingsChange({
                  massageLabLightningXOffset: Number(event.target.value),
                })
              }
              aria-label={`${PUBLIC_PRODUCT_IDENTITY.name} Lightning X offset`}
            />
          </label>

          <label className={styles.rangeRow}>
            <span>Speed ({massageLabLightningSpeed.toFixed(2)}x)</span>
            <input
              type="range"
              min="0"
              max="5"
              step="0.05"
              value={massageLabLightningSpeed}
              onChange={(event) =>
                handleSettingsChange({
                  massageLabLightningSpeed: Number(event.target.value),
                })
              }
              aria-label={`${PUBLIC_PRODUCT_IDENTITY.name} Lightning speed`}
            />
          </label>

          <label className={styles.rangeRow}>
            <span>Intensity ({massageLabLightningIntensity.toFixed(2)})</span>
            <input
              type="range"
              min="0.1"
              max="5"
              step="0.05"
              value={massageLabLightningIntensity}
              onChange={(event) =>
                handleSettingsChange({
                  massageLabLightningIntensity: Number(event.target.value),
                })
              }
              aria-label={`${PUBLIC_PRODUCT_IDENTITY.name} Lightning intensity`}
            />
          </label>

          <label className={styles.rangeRow}>
            <span>Size ({massageLabLightningSize.toFixed(2)})</span>
            <input
              type="range"
              min="0.2"
              max="5"
              step="0.05"
              value={massageLabLightningSize}
              onChange={(event) =>
                handleSettingsChange({
                  massageLabLightningSize: Number(event.target.value),
                })
              }
              aria-label={`${PUBLIC_PRODUCT_IDENTITY.name} Lightning size`}
            />
          </label>
        </>
      )}

      {option.id === "massage-lab-prismatic-burst" && (
        <>
          <label className={styles.selectRow}>
            <span>Animation</span>
            <select
              value={massageLabPrismaticBurstAnimationType}
              onChange={(event) =>
                handleSettingsChange({
                  massageLabPrismaticBurstAnimationType: event.target.value as MassageLabPrismaticBurstAnimationType,
                })
              }
              aria-label={`${PUBLIC_PRODUCT_IDENTITY.name} Prismatic Burst animation`}
            >
              <option value="rotate3d">Rotate 3D</option>
              <option value="rotate">Rotate</option>
              <option value="hover">Cursor hover</option>
            </select>
          </label>

          <label className={styles.selectRow}>
            <span>Blend</span>
            <select
              value={massageLabPrismaticBurstMixBlendMode}
              onChange={(event) =>
                handleSettingsChange({
                  massageLabPrismaticBurstMixBlendMode: event.target.value as MassageLabPrismaticBurstMixBlendMode,
                })
              }
              aria-label={`${PUBLIC_PRODUCT_IDENTITY.name} Prismatic Burst blend mode`}
            >
              <option value="lighten">Lighten</option>
              <option value="screen">Screen</option>
              <option value="none">None</option>
            </select>
          </label>

          <label className={styles.rangeRow}>
            <span>Intensity ({massageLabPrismaticBurstIntensity.toFixed(2)})</span>
            <input
              type="range"
              min="0"
              max="5"
              step="0.05"
              value={massageLabPrismaticBurstIntensity}
              onChange={(event) =>
                handleSettingsChange({
                  massageLabPrismaticBurstIntensity: Number(event.target.value),
                })
              }
              aria-label={`${PUBLIC_PRODUCT_IDENTITY.name} Prismatic Burst intensity`}
            />
          </label>

          <label className={styles.rangeRow}>
            <span>Speed ({massageLabPrismaticBurstSpeed.toFixed(2)}x)</span>
            <input
              type="range"
              min="0"
              max="3"
              step="0.05"
              value={massageLabPrismaticBurstSpeed}
              onChange={(event) =>
                handleSettingsChange({
                  massageLabPrismaticBurstSpeed: Number(event.target.value),
                })
              }
              aria-label={`${PUBLIC_PRODUCT_IDENTITY.name} Prismatic Burst speed`}
            />
          </label>

          <label className={styles.rangeRow}>
            <span>Distortion ({massageLabPrismaticBurstDistort.toFixed(1)})</span>
            <input
              type="range"
              min="0"
              max="50"
              step="0.5"
              value={massageLabPrismaticBurstDistort}
              onChange={(event) =>
                handleSettingsChange({
                  massageLabPrismaticBurstDistort: Number(event.target.value),
                })
              }
              aria-label={`${PUBLIC_PRODUCT_IDENTITY.name} Prismatic Burst distortion`}
            />
          </label>

          <label className={styles.rangeRow}>
            <span>Offset X ({massageLabPrismaticBurstOffsetX.toFixed(0)}px)</span>
            <input
              type="range"
              min="-1000"
              max="1000"
              step="10"
              value={massageLabPrismaticBurstOffsetX}
              onChange={(event) =>
                handleSettingsChange({
                  massageLabPrismaticBurstOffsetX: Number(event.target.value),
                })
              }
              aria-label={`${PUBLIC_PRODUCT_IDENTITY.name} Prismatic Burst offset X`}
            />
          </label>

          <label className={styles.rangeRow}>
            <span>Offset Y ({massageLabPrismaticBurstOffsetY.toFixed(0)}px)</span>
            <input
              type="range"
              min="-1000"
              max="1000"
              step="10"
              value={massageLabPrismaticBurstOffsetY}
              onChange={(event) =>
                handleSettingsChange({
                  massageLabPrismaticBurstOffsetY: Number(event.target.value),
                })
              }
              aria-label={`${PUBLIC_PRODUCT_IDENTITY.name} Prismatic Burst offset Y`}
            />
          </label>

          <label className={styles.rangeRow}>
            <span>Hover damping ({massageLabPrismaticBurstHoverDampness.toFixed(2)})</span>
            <input
              type="range"
              min="0"
              max="1"
              step="0.01"
              value={massageLabPrismaticBurstHoverDampness}
              onChange={(event) =>
                handleSettingsChange({
                  massageLabPrismaticBurstHoverDampness: Number(event.target.value),
                })
              }
              aria-label={`${PUBLIC_PRODUCT_IDENTITY.name} Prismatic Burst hover damping`}
            />
          </label>

          <label className={styles.rangeRow}>
            <span>Ray count ({massageLabPrismaticBurstRayCount.toFixed(0)})</span>
            <input
              type="range"
              min="0"
              max="64"
              step="1"
              value={massageLabPrismaticBurstRayCount}
              onChange={(event) =>
                handleSettingsChange({
                  massageLabPrismaticBurstRayCount: Number(event.target.value),
                })
              }
              aria-label={`${PUBLIC_PRODUCT_IDENTITY.name} Prismatic Burst ray count`}
            />
          </label>
        </>
      )}

      {option.id === "massage-lab-galaxy" && (
        <>
          <label className={styles.selectRow}>
            <input
              type="checkbox"
              checked={massageLabGalaxyTransparent}
              onChange={(event) =>
                handleSettingsChange({
                  massageLabGalaxyTransparent: event.target.checked,
                })
              }
              aria-label={`${PUBLIC_PRODUCT_IDENTITY.name} Galaxy transparent background`}
            />
            <span>Transparent background</span>
          </label>

          <label className={styles.selectRow}>
            <input
              type="checkbox"
              checked={massageLabGalaxyMouseInteraction}
              onChange={(event) =>
                handleSettingsChange({
                  massageLabGalaxyMouseInteraction: event.target.checked,
                })
              }
              aria-label={`${PUBLIC_PRODUCT_IDENTITY.name} Galaxy cursor interaction`}
            />
            <span>Cursor interaction</span>
          </label>

          <label className={styles.selectRow}>
            <input
              type="checkbox"
              checked={massageLabGalaxyMouseRepulsion}
              onChange={(event) =>
                handleSettingsChange({
                  massageLabGalaxyMouseRepulsion: event.target.checked,
                })
              }
              aria-label={`${PUBLIC_PRODUCT_IDENTITY.name} Galaxy cursor repulsion`}
            />
            <span>Cursor repulsion</span>
          </label>

          <label className={styles.rangeRow}>
            <span>Focal X ({massageLabGalaxyFocalX.toFixed(2)})</span>
            <input
              type="range"
              min="0"
              max="1"
              step="0.01"
              value={massageLabGalaxyFocalX}
              onChange={(event) =>
                handleSettingsChange({
                  massageLabGalaxyFocalX: Number(event.target.value),
                })
              }
              aria-label={`${PUBLIC_PRODUCT_IDENTITY.name} Galaxy focal X`}
            />
          </label>

          <label className={styles.rangeRow}>
            <span>Focal Y ({massageLabGalaxyFocalY.toFixed(2)})</span>
            <input
              type="range"
              min="0"
              max="1"
              step="0.01"
              value={massageLabGalaxyFocalY}
              onChange={(event) =>
                handleSettingsChange({
                  massageLabGalaxyFocalY: Number(event.target.value),
                })
              }
              aria-label={`${PUBLIC_PRODUCT_IDENTITY.name} Galaxy focal Y`}
            />
          </label>

          <label className={styles.rangeRow}>
            <span>Rotation ({massageLabGalaxyRotationDeg.toFixed(0)}deg)</span>
            <input
              type="range"
              min="-360"
              max="360"
              step="1"
              value={massageLabGalaxyRotationDeg}
              onChange={(event) =>
                handleSettingsChange({
                  massageLabGalaxyRotationDeg: Number(event.target.value),
                })
              }
              aria-label={`${PUBLIC_PRODUCT_IDENTITY.name} Galaxy rotation`}
            />
          </label>

          <label className={styles.rangeRow}>
            <span>Star speed ({massageLabGalaxyStarSpeed.toFixed(2)})</span>
            <input
              type="range"
              min="0"
              max="5"
              step="0.05"
              value={massageLabGalaxyStarSpeed}
              onChange={(event) =>
                handleSettingsChange({
                  massageLabGalaxyStarSpeed: Number(event.target.value),
                })
              }
              aria-label={`${PUBLIC_PRODUCT_IDENTITY.name} Galaxy star speed`}
            />
          </label>

          <label className={styles.rangeRow}>
            <span>Density ({massageLabGalaxyDensity.toFixed(2)})</span>
            <input
              type="range"
              min="0.1"
              max="3"
              step="0.05"
              value={massageLabGalaxyDensity}
              onChange={(event) =>
                handleSettingsChange({
                  massageLabGalaxyDensity: Number(event.target.value),
                })
              }
              aria-label={`${PUBLIC_PRODUCT_IDENTITY.name} Galaxy density`}
            />
          </label>

          <label className={styles.rangeRow}>
            <span>Speed ({massageLabGalaxySpeed.toFixed(2)}x)</span>
            <input
              type="range"
              min="0"
              max="5"
              step="0.05"
              value={massageLabGalaxySpeed}
              onChange={(event) =>
                handleSettingsChange({
                  massageLabGalaxySpeed: Number(event.target.value),
                })
              }
              aria-label={`${PUBLIC_PRODUCT_IDENTITY.name} Galaxy speed`}
            />
          </label>

          <label className={styles.rangeRow}>
            <span>Glow ({massageLabGalaxyGlowIntensity.toFixed(2)})</span>
            <input
              type="range"
              min="0.01"
              max="2"
              step="0.01"
              value={massageLabGalaxyGlowIntensity}
              onChange={(event) =>
                handleSettingsChange({
                  massageLabGalaxyGlowIntensity: Number(event.target.value),
                })
              }
              aria-label={`${PUBLIC_PRODUCT_IDENTITY.name} Galaxy glow intensity`}
            />
          </label>

          <label className={styles.rangeRow}>
            <span>Saturation ({massageLabGalaxySaturation.toFixed(2)})</span>
            <input
              type="range"
              min="0"
              max="2"
              step="0.01"
              value={massageLabGalaxySaturation}
              onChange={(event) =>
                handleSettingsChange({
                  massageLabGalaxySaturation: Number(event.target.value),
                })
              }
              aria-label={`${PUBLIC_PRODUCT_IDENTITY.name} Galaxy saturation`}
            />
          </label>

          <label className={styles.rangeRow}>
            <span>Twinkle ({massageLabGalaxyTwinkleIntensity.toFixed(2)})</span>
            <input
              type="range"
              min="0"
              max="1"
              step="0.01"
              value={massageLabGalaxyTwinkleIntensity}
              onChange={(event) =>
                handleSettingsChange({
                  massageLabGalaxyTwinkleIntensity: Number(event.target.value),
                })
              }
              aria-label={`${PUBLIC_PRODUCT_IDENTITY.name} Galaxy twinkle intensity`}
            />
          </label>

          <label className={styles.rangeRow}>
            <span>Rotation speed ({massageLabGalaxyRotationSpeed.toFixed(2)})</span>
            <input
              type="range"
              min="-2"
              max="2"
              step="0.01"
              value={massageLabGalaxyRotationSpeed}
              onChange={(event) =>
                handleSettingsChange({
                  massageLabGalaxyRotationSpeed: Number(event.target.value),
                })
              }
              aria-label={`${PUBLIC_PRODUCT_IDENTITY.name} Galaxy rotation speed`}
            />
          </label>

          <label className={styles.rangeRow}>
            <span>Repulsion ({massageLabGalaxyRepulsionStrength.toFixed(2)})</span>
            <input
              type="range"
              min="0"
              max="6"
              step="0.05"
              value={massageLabGalaxyRepulsionStrength}
              onChange={(event) =>
                handleSettingsChange({
                  massageLabGalaxyRepulsionStrength: Number(event.target.value),
                })
              }
              aria-label={`${PUBLIC_PRODUCT_IDENTITY.name} Galaxy repulsion strength`}
            />
          </label>

          <label className={styles.rangeRow}>
            <span>Center repulsion ({massageLabGalaxyAutoCenterRepulsion.toFixed(2)})</span>
            <input
              type="range"
              min="0"
              max="6"
              step="0.05"
              value={massageLabGalaxyAutoCenterRepulsion}
              onChange={(event) =>
                handleSettingsChange({
                  massageLabGalaxyAutoCenterRepulsion: Number(event.target.value),
                })
              }
              aria-label={`${PUBLIC_PRODUCT_IDENTITY.name} Galaxy center repulsion`}
            />
          </label>
        </>
      )}

      {option.id === "massage-lab-dither" && (
        <>
          <label className={styles.selectRow}>
            <input
              type="checkbox"
              checked={massageLabDitherMouseInteraction}
              onChange={(event) =>
                handleSettingsChange({
                  massageLabDitherMouseInteraction: event.target.checked,
                })
              }
              aria-label={`${PUBLIC_PRODUCT_IDENTITY.name} Dither cursor interaction`}
            />
            <span>Cursor interaction</span>
          </label>

          <label className={styles.rangeRow}>
            <span>Wave speed ({massageLabDitherWaveSpeed.toFixed(3)})</span>
            <input
              type="range"
              min="0"
              max="0.5"
              step="0.005"
              value={massageLabDitherWaveSpeed}
              onChange={(event) =>
                handleSettingsChange({
                  massageLabDitherWaveSpeed: Number(event.target.value),
                })
              }
              aria-label={`${PUBLIC_PRODUCT_IDENTITY.name} Dither wave speed`}
            />
          </label>

          <label className={styles.rangeRow}>
            <span>Wave frequency ({massageLabDitherWaveFrequency.toFixed(1)})</span>
            <input
              type="range"
              min="0.5"
              max="8"
              step="0.1"
              value={massageLabDitherWaveFrequency}
              onChange={(event) =>
                handleSettingsChange({
                  massageLabDitherWaveFrequency: Number(event.target.value),
                })
              }
              aria-label={`${PUBLIC_PRODUCT_IDENTITY.name} Dither wave frequency`}
            />
          </label>

          <label className={styles.rangeRow}>
            <span>Wave amplitude ({massageLabDitherWaveAmplitude.toFixed(2)})</span>
            <input
              type="range"
              min="0"
              max="1"
              step="0.01"
              value={massageLabDitherWaveAmplitude}
              onChange={(event) =>
                handleSettingsChange({
                  massageLabDitherWaveAmplitude: Number(event.target.value),
                })
              }
              aria-label={`${PUBLIC_PRODUCT_IDENTITY.name} Dither wave amplitude`}
            />
          </label>

          <label className={styles.rangeRow}>
            <span>Color count ({massageLabDitherColorNum})</span>
            <input
              type="range"
              min="2"
              max="16"
              step="1"
              value={massageLabDitherColorNum}
              onChange={(event) =>
                handleSettingsChange({
                  massageLabDitherColorNum: Number(event.target.value),
                })
              }
              aria-label={`${PUBLIC_PRODUCT_IDENTITY.name} Dither color count`}
            />
          </label>

          <label className={styles.rangeRow}>
            <span>Pixel size ({massageLabDitherPixelSize}px)</span>
            <input
              type="range"
              min="1"
              max="24"
              step="1"
              value={massageLabDitherPixelSize}
              onChange={(event) =>
                handleSettingsChange({
                  massageLabDitherPixelSize: Number(event.target.value),
                })
              }
              aria-label={`${PUBLIC_PRODUCT_IDENTITY.name} Dither pixel size`}
            />
          </label>

          {massageLabDitherMouseInteraction ? (
            <label className={styles.rangeRow}>
              <span>Cursor radius ({massageLabDitherMouseRadius.toFixed(2)})</span>
              <input
                type="range"
                min="0.05"
                max="3"
                step="0.05"
                value={massageLabDitherMouseRadius}
                onChange={(event) =>
                  handleSettingsChange({
                    massageLabDitherMouseRadius: Number(event.target.value),
                  })
                }
                aria-label={`${PUBLIC_PRODUCT_IDENTITY.name} Dither cursor radius`}
              />
            </label>
          ) : null}
        </>
      )}

      {option.id === "massage-lab-faulty-terminal" && (
        <>
          <label className={styles.selectRow}>
            <input
              type="checkbox"
              checked={massageLabFaultyTerminalMouseReact}
              onChange={(event) =>
                handleSettingsChange({
                  massageLabFaultyTerminalMouseReact: event.target.checked,
                })
              }
              aria-label={`${PUBLIC_PRODUCT_IDENTITY.name} Faulty Terminal cursor reaction`}
            />
            <span>Cursor reaction</span>
          </label>

          <label className={styles.selectRow}>
            <input
              type="checkbox"
              checked={massageLabFaultyTerminalPageLoadAnimation}
              onChange={(event) =>
                handleSettingsChange({
                  massageLabFaultyTerminalPageLoadAnimation: event.target.checked,
                })
              }
              aria-label={`${PUBLIC_PRODUCT_IDENTITY.name} Faulty Terminal page-load animation`}
            />
            <span>Page-load animation</span>
          </label>

          <label className={styles.rangeRow}>
            <span>Scale ({massageLabFaultyTerminalScale.toFixed(2)})</span>
            <input
              type="range"
              min="0.25"
              max="4"
              step="0.05"
              value={massageLabFaultyTerminalScale}
              onChange={(event) =>
                handleSettingsChange({
                  massageLabFaultyTerminalScale: Number(event.target.value),
                })
              }
              aria-label={`${PUBLIC_PRODUCT_IDENTITY.name} Faulty Terminal scale`}
            />
          </label>

          <label className={styles.rangeRow}>
            <span>Grid X ({massageLabFaultyTerminalGridMulX.toFixed(2)})</span>
            <input
              type="range"
              min="0.25"
              max="6"
              step="0.05"
              value={massageLabFaultyTerminalGridMulX}
              onChange={(event) =>
                handleSettingsChange({
                  massageLabFaultyTerminalGridMulX: Number(event.target.value),
                })
              }
              aria-label={`${PUBLIC_PRODUCT_IDENTITY.name} Faulty Terminal grid X multiplier`}
            />
          </label>

          <label className={styles.rangeRow}>
            <span>Grid Y ({massageLabFaultyTerminalGridMulY.toFixed(2)})</span>
            <input
              type="range"
              min="0.25"
              max="6"
              step="0.05"
              value={massageLabFaultyTerminalGridMulY}
              onChange={(event) =>
                handleSettingsChange({
                  massageLabFaultyTerminalGridMulY: Number(event.target.value),
                })
              }
              aria-label={`${PUBLIC_PRODUCT_IDENTITY.name} Faulty Terminal grid Y multiplier`}
            />
          </label>

          <label className={styles.rangeRow}>
            <span>Digit size ({massageLabFaultyTerminalDigitSize.toFixed(2)})</span>
            <input
              type="range"
              min="0.5"
              max="4"
              step="0.05"
              value={massageLabFaultyTerminalDigitSize}
              onChange={(event) =>
                handleSettingsChange({
                  massageLabFaultyTerminalDigitSize: Number(event.target.value),
                })
              }
              aria-label={`${PUBLIC_PRODUCT_IDENTITY.name} Faulty Terminal digit size`}
            />
          </label>

          <label className={styles.rangeRow}>
            <span>Time scale ({massageLabFaultyTerminalTimeScale.toFixed(2)})</span>
            <input
              type="range"
              min="0"
              max="2"
              step="0.01"
              value={massageLabFaultyTerminalTimeScale}
              onChange={(event) =>
                handleSettingsChange({
                  massageLabFaultyTerminalTimeScale: Number(event.target.value),
                })
              }
              aria-label={`${PUBLIC_PRODUCT_IDENTITY.name} Faulty Terminal time scale`}
            />
          </label>

          <label className={styles.rangeRow}>
            <span>Scanlines ({massageLabFaultyTerminalScanlineIntensity.toFixed(2)})</span>
            <input
              type="range"
              min="0"
              max="2"
              step="0.01"
              value={massageLabFaultyTerminalScanlineIntensity}
              onChange={(event) =>
                handleSettingsChange({
                  massageLabFaultyTerminalScanlineIntensity: Number(event.target.value),
                })
              }
              aria-label={`${PUBLIC_PRODUCT_IDENTITY.name} Faulty Terminal scanline intensity`}
            />
          </label>

          <label className={styles.rangeRow}>
            <span>Glitch ({massageLabFaultyTerminalGlitchAmount.toFixed(2)})</span>
            <input
              type="range"
              min="0"
              max="3"
              step="0.01"
              value={massageLabFaultyTerminalGlitchAmount}
              onChange={(event) =>
                handleSettingsChange({
                  massageLabFaultyTerminalGlitchAmount: Number(event.target.value),
                })
              }
              aria-label={`${PUBLIC_PRODUCT_IDENTITY.name} Faulty Terminal glitch amount`}
            />
          </label>

          <label className={styles.rangeRow}>
            <span>Flicker ({massageLabFaultyTerminalFlickerAmount.toFixed(2)})</span>
            <input
              type="range"
              min="0"
              max="2"
              step="0.01"
              value={massageLabFaultyTerminalFlickerAmount}
              onChange={(event) =>
                handleSettingsChange({
                  massageLabFaultyTerminalFlickerAmount: Number(event.target.value),
                })
              }
              aria-label={`${PUBLIC_PRODUCT_IDENTITY.name} Faulty Terminal flicker amount`}
            />
          </label>

          <label className={styles.rangeRow}>
            <span>Noise ({massageLabFaultyTerminalNoiseAmp.toFixed(2)})</span>
            <input
              type="range"
              min="0"
              max="2"
              step="0.01"
              value={massageLabFaultyTerminalNoiseAmp}
              onChange={(event) =>
                handleSettingsChange({
                  massageLabFaultyTerminalNoiseAmp: Number(event.target.value),
                })
              }
              aria-label={`${PUBLIC_PRODUCT_IDENTITY.name} Faulty Terminal noise amplitude`}
            />
          </label>

          <label className={styles.rangeRow}>
            <span>Chromatic ({massageLabFaultyTerminalChromaticAberration.toFixed(1)})</span>
            <input
              type="range"
              min="0"
              max="8"
              step="0.1"
              value={massageLabFaultyTerminalChromaticAberration}
              onChange={(event) =>
                handleSettingsChange({
                  massageLabFaultyTerminalChromaticAberration: Number(event.target.value),
                })
              }
              aria-label={`${PUBLIC_PRODUCT_IDENTITY.name} Faulty Terminal chromatic aberration`}
            />
          </label>

          <label className={styles.rangeRow}>
            <span>Dither ({massageLabFaultyTerminalDither.toFixed(0)})</span>
            <input
              type="range"
              min="0"
              max="255"
              step="1"
              value={massageLabFaultyTerminalDither}
              onChange={(event) =>
                handleSettingsChange({
                  massageLabFaultyTerminalDither: Number(event.target.value),
                })
              }
              aria-label={`${PUBLIC_PRODUCT_IDENTITY.name} Faulty Terminal dither`}
            />
          </label>

          <label className={styles.rangeRow}>
            <span>Curvature ({massageLabFaultyTerminalCurvature.toFixed(2)})</span>
            <input
              type="range"
              min="0"
              max="1"
              step="0.01"
              value={massageLabFaultyTerminalCurvature}
              onChange={(event) =>
                handleSettingsChange({
                  massageLabFaultyTerminalCurvature: Number(event.target.value),
                })
              }
              aria-label={`${PUBLIC_PRODUCT_IDENTITY.name} Faulty Terminal curvature`}
            />
          </label>

          <label className={styles.rangeRow}>
            <span>Brightness ({massageLabFaultyTerminalBrightness.toFixed(2)})</span>
            <input
              type="range"
              min="0.1"
              max="3"
              step="0.01"
              value={massageLabFaultyTerminalBrightness}
              onChange={(event) =>
                handleSettingsChange({
                  massageLabFaultyTerminalBrightness: Number(event.target.value),
                })
              }
              aria-label={`${PUBLIC_PRODUCT_IDENTITY.name} Faulty Terminal brightness`}
            />
          </label>

          {massageLabFaultyTerminalMouseReact ? (
            <label className={styles.rangeRow}>
              <span>Cursor strength ({massageLabFaultyTerminalMouseStrength.toFixed(2)})</span>
              <input
                type="range"
                min="0"
                max="2"
                step="0.01"
                value={massageLabFaultyTerminalMouseStrength}
                onChange={(event) =>
                  handleSettingsChange({
                    massageLabFaultyTerminalMouseStrength: Number(event.target.value),
                  })
                }
                aria-label={`${PUBLIC_PRODUCT_IDENTITY.name} Faulty Terminal cursor strength`}
              />
            </label>
          ) : null}
        </>
      )}

      {option.id === "massage-lab-ripple-grid" && (
        <>
          <label className={styles.selectRow}>
            <input
              type="checkbox"
              checked={massageLabRippleGridMouseInteraction}
              onChange={(event) =>
                handleSettingsChange({
                  massageLabRippleGridMouseInteraction: event.target.checked,
                })
              }
              aria-label={`${PUBLIC_PRODUCT_IDENTITY.name} Ripple Grid cursor interaction`}
            />
            <span>Cursor interaction</span>
          </label>

          <label className={styles.rangeRow}>
            <span>Ripple ({massageLabRippleGridRippleIntensity.toFixed(3)})</span>
            <input
              type="range"
              min="0"
              max="0.3"
              step="0.005"
              value={massageLabRippleGridRippleIntensity}
              onChange={(event) =>
                handleSettingsChange({
                  massageLabRippleGridRippleIntensity: Number(event.target.value),
                })
              }
              aria-label={`${PUBLIC_PRODUCT_IDENTITY.name} Ripple Grid ripple intensity`}
            />
          </label>

          <label className={styles.rangeRow}>
            <span>Grid size ({massageLabRippleGridGridSize.toFixed(1)})</span>
            <input
              type="range"
              min="2"
              max="30"
              step="0.5"
              value={massageLabRippleGridGridSize}
              onChange={(event) =>
                handleSettingsChange({
                  massageLabRippleGridGridSize: Number(event.target.value),
                })
              }
              aria-label={`${PUBLIC_PRODUCT_IDENTITY.name} Ripple Grid size`}
            />
          </label>

          <label className={styles.rangeRow}>
            <span>Thickness ({massageLabRippleGridGridThickness.toFixed(1)})</span>
            <input
              type="range"
              min="1"
              max="50"
              step="0.5"
              value={massageLabRippleGridGridThickness}
              onChange={(event) =>
                handleSettingsChange({
                  massageLabRippleGridGridThickness: Number(event.target.value),
                })
              }
              aria-label={`${PUBLIC_PRODUCT_IDENTITY.name} Ripple Grid thickness`}
            />
          </label>

          <label className={styles.rangeRow}>
            <span>Fade ({massageLabRippleGridFadeDistance.toFixed(2)})</span>
            <input
              type="range"
              min="0.2"
              max="5"
              step="0.05"
              value={massageLabRippleGridFadeDistance}
              onChange={(event) =>
                handleSettingsChange({
                  massageLabRippleGridFadeDistance: Number(event.target.value),
                })
              }
              aria-label={`${PUBLIC_PRODUCT_IDENTITY.name} Ripple Grid fade distance`}
            />
          </label>

          <label className={styles.rangeRow}>
            <span>Vignette ({massageLabRippleGridVignetteStrength.toFixed(2)})</span>
            <input
              type="range"
              min="0.1"
              max="6"
              step="0.05"
              value={massageLabRippleGridVignetteStrength}
              onChange={(event) =>
                handleSettingsChange({
                  massageLabRippleGridVignetteStrength: Number(event.target.value),
                })
              }
              aria-label={`${PUBLIC_PRODUCT_IDENTITY.name} Ripple Grid vignette strength`}
            />
          </label>

          <label className={styles.rangeRow}>
            <span>Glow ({massageLabRippleGridGlowIntensity.toFixed(2)})</span>
            <input
              type="range"
              min="0"
              max="1"
              step="0.01"
              value={massageLabRippleGridGlowIntensity}
              onChange={(event) =>
                handleSettingsChange({
                  massageLabRippleGridGlowIntensity: Number(event.target.value),
                })
              }
              aria-label={`${PUBLIC_PRODUCT_IDENTITY.name} Ripple Grid glow intensity`}
            />
          </label>

          <label className={styles.rangeRow}>
            <span>Opacity ({massageLabRippleGridOpacity.toFixed(2)})</span>
            <input
              type="range"
              min="0"
              max="1"
              step="0.01"
              value={massageLabRippleGridOpacity}
              onChange={(event) =>
                handleSettingsChange({
                  massageLabRippleGridOpacity: Number(event.target.value),
                })
              }
              aria-label={`${PUBLIC_PRODUCT_IDENTITY.name} Ripple Grid opacity`}
            />
          </label>

          <label className={styles.rangeRow}>
            <span>Rotation ({massageLabRippleGridGridRotation.toFixed(0)}deg)</span>
            <input
              type="range"
              min="-180"
              max="180"
              step="1"
              value={massageLabRippleGridGridRotation}
              onChange={(event) =>
                handleSettingsChange({
                  massageLabRippleGridGridRotation: Number(event.target.value),
                })
              }
              aria-label={`${PUBLIC_PRODUCT_IDENTITY.name} Ripple Grid rotation`}
            />
          </label>

          {massageLabRippleGridMouseInteraction ? (
            <label className={styles.rangeRow}>
              <span>Cursor radius ({massageLabRippleGridMouseInteractionRadius.toFixed(2)})</span>
              <input
                type="range"
                min="0.1"
                max="5"
                step="0.05"
                value={massageLabRippleGridMouseInteractionRadius}
                onChange={(event) =>
                  handleSettingsChange({
                    massageLabRippleGridMouseInteractionRadius: Number(event.target.value),
                  })
                }
                aria-label={`${PUBLIC_PRODUCT_IDENTITY.name} Ripple Grid cursor radius`}
              />
            </label>
          ) : null}
        </>
      )}

      {option.id === "massage-lab-dot-field" && (
        <>
          <label className={styles.switchRow}>
            <span>Cursor interaction</span>
            <input
              type="checkbox"
              checked={massageLabDotFieldCursorInteraction}
              onChange={(event) =>
                handleSettingsChange({
                  massageLabDotFieldCursorInteraction: event.target.checked,
                })
              }
              aria-label={`${PUBLIC_PRODUCT_IDENTITY.name} Dot Field cursor interaction`}
            />
          </label>

          <label className={styles.switchRow}>
            <span>Bulge mode</span>
            <input
              type="checkbox"
              checked={massageLabDotFieldBulgeOnly}
              onChange={(event) =>
                handleSettingsChange({
                  massageLabDotFieldBulgeOnly: event.target.checked,
                })
              }
              aria-label={`${PUBLIC_PRODUCT_IDENTITY.name} Dot Field bulge mode`}
            />
          </label>

          <label className={styles.switchRow}>
            <span>Sparkle</span>
            <input
              type="checkbox"
              checked={massageLabDotFieldSparkle}
              onChange={(event) =>
                handleSettingsChange({
                  massageLabDotFieldSparkle: event.target.checked,
                })
              }
              aria-label={`${PUBLIC_PRODUCT_IDENTITY.name} Dot Field sparkle`}
            />
          </label>

          <label className={styles.rangeRow}>
            <span>Dot radius ({massageLabDotFieldDotRadius.toFixed(1)})</span>
            <input
              type="range"
              min="0.5"
              max="8"
              step="0.1"
              value={massageLabDotFieldDotRadius}
              onChange={(event) =>
                handleSettingsChange({
                  massageLabDotFieldDotRadius: Number(event.target.value),
                })
              }
              aria-label={`${PUBLIC_PRODUCT_IDENTITY.name} Dot Field dot radius`}
            />
          </label>

          <label className={styles.rangeRow}>
            <span>Dot spacing ({massageLabDotFieldDotSpacing.toFixed(1)})</span>
            <input
              type="range"
              min="4"
              max="48"
              step="0.5"
              value={massageLabDotFieldDotSpacing}
              onChange={(event) =>
                handleSettingsChange({
                  massageLabDotFieldDotSpacing: Number(event.target.value),
                })
              }
              aria-label={`${PUBLIC_PRODUCT_IDENTITY.name} Dot Field dot spacing`}
            />
          </label>

          {massageLabDotFieldCursorInteraction ? (
            <>
              <label className={styles.rangeRow}>
                <span>Cursor radius ({massageLabDotFieldCursorRadius.toFixed(0)})</span>
                <input
                  type="range"
                  min="60"
                  max="900"
                  step="10"
                  value={massageLabDotFieldCursorRadius}
                  onChange={(event) =>
                    handleSettingsChange({
                      massageLabDotFieldCursorRadius: Number(event.target.value),
                    })
                  }
                  aria-label={`${PUBLIC_PRODUCT_IDENTITY.name} Dot Field cursor radius`}
                />
              </label>
              <label className={styles.rangeRow}>
                <span>Cursor force ({massageLabDotFieldCursorForce.toFixed(2)})</span>
                <input
                  type="range"
                  min="0.01"
                  max="1"
                  step="0.01"
                  value={massageLabDotFieldCursorForce}
                  onChange={(event) =>
                    handleSettingsChange({
                      massageLabDotFieldCursorForce: Number(event.target.value),
                    })
                  }
                  aria-label={`${PUBLIC_PRODUCT_IDENTITY.name} Dot Field cursor force`}
                />
              </label>
              <label className={styles.rangeRow}>
                <span>Bulge strength ({massageLabDotFieldBulgeStrength.toFixed(0)})</span>
                <input
                  type="range"
                  min="0"
                  max="160"
                  step="1"
                  value={massageLabDotFieldBulgeStrength}
                  onChange={(event) =>
                    handleSettingsChange({
                      massageLabDotFieldBulgeStrength: Number(event.target.value),
                    })
                  }
                  aria-label={`${PUBLIC_PRODUCT_IDENTITY.name} Dot Field bulge strength`}
                />
              </label>
              <label className={styles.rangeRow}>
                <span>Glow radius ({massageLabDotFieldGlowRadius.toFixed(0)})</span>
                <input
                  type="range"
                  min="0"
                  max="360"
                  step="4"
                  value={massageLabDotFieldGlowRadius}
                  onChange={(event) =>
                    handleSettingsChange({
                      massageLabDotFieldGlowRadius: Number(event.target.value),
                    })
                  }
                  aria-label={`${PUBLIC_PRODUCT_IDENTITY.name} Dot Field glow radius`}
                />
              </label>
            </>
          ) : null}

          <label className={styles.rangeRow}>
            <span>Wave ({massageLabDotFieldWaveAmplitude.toFixed(1)})</span>
            <input
              type="range"
              min="0"
              max="48"
              step="0.5"
              value={massageLabDotFieldWaveAmplitude}
              onChange={(event) =>
                handleSettingsChange({
                  massageLabDotFieldWaveAmplitude: Number(event.target.value),
                })
              }
              aria-label={`${PUBLIC_PRODUCT_IDENTITY.name} Dot Field wave amplitude`}
            />
          </label>
        </>
      )}

      {option.id === "massage-lab-dot-grid" && (
        <>
          <label className={styles.switchRow}>
            <span>Cursor interaction</span>
            <input
              type="checkbox"
              checked={massageLabDotGridCursorInteraction}
              onChange={(event) =>
                handleSettingsChange({
                  massageLabDotGridCursorInteraction: event.target.checked,
                })
              }
              aria-label={`${PUBLIC_PRODUCT_IDENTITY.name} Dot Grid cursor interaction`}
            />
          </label>
          <label className={styles.switchRow}>
            <span>Simulate cursor interaction</span>
            <input
              type="checkbox"
              checked={massageLabDotGridSimulateCursorInteraction}
              onChange={(event) =>
                handleSettingsChange({
                  massageLabDotGridSimulateCursorInteraction: event.target.checked,
                })
              }
              aria-label={`${PUBLIC_PRODUCT_IDENTITY.name} Dot Grid simulate cursor interaction`}
            />
          </label>
          {massageLabDotGridSimulateCursorInteraction ? (
            <label className={styles.rangeRow}>
              <span>Fake cursor speed ({massageLabDotGridSimulationSpeed.toFixed(1)}x)</span>
              <input
                type="range"
                min="0.3"
                max="2"
                step="0.1"
                value={massageLabDotGridSimulationSpeed}
                onChange={(event) =>
                  handleSettingsChange({
                    massageLabDotGridSimulationSpeed: Number(event.target.value),
                  })
                }
                aria-label={`${PUBLIC_PRODUCT_IDENTITY.name} Dot Grid fake cursor speed`}
              />
            </label>
          ) : null}
          <label className={styles.switchRow}>
            <span>Click shock</span>
            <input
              type="checkbox"
              checked={massageLabDotGridClickShock}
              onChange={(event) =>
                handleSettingsChange({
                  massageLabDotGridClickShock: event.target.checked,
                })
              }
              aria-label={`${PUBLIC_PRODUCT_IDENTITY.name} Dot Grid click shock`}
            />
          </label>

          <label className={styles.rangeRow}>
            <span>Dot size ({massageLabDotGridDotSize.toFixed(1)})</span>
            <input
              type="range"
              min="2"
              max="40"
              step="0.5"
              value={massageLabDotGridDotSize}
              onChange={(event) =>
                handleSettingsChange({
                  massageLabDotGridDotSize: Number(event.target.value),
                })
              }
              aria-label={`${PUBLIC_PRODUCT_IDENTITY.name} Dot Grid dot size`}
            />
          </label>
          <label className={styles.rangeRow}>
            <span>Gap ({massageLabDotGridGap.toFixed(1)})</span>
            <input
              type="range"
              min="4"
              max="80"
              step="0.5"
              value={massageLabDotGridGap}
              onChange={(event) =>
                handleSettingsChange({
                  massageLabDotGridGap: Number(event.target.value),
                })
              }
              aria-label={`${PUBLIC_PRODUCT_IDENTITY.name} Dot Grid gap`}
            />
          </label>
          <label className={styles.rangeRow}>
            <span>Proximity ({massageLabDotGridProximity.toFixed(0)})</span>
            <input
              type="range"
              min="40"
              max="500"
              step="5"
              value={massageLabDotGridProximity}
              onChange={(event) =>
                handleSettingsChange({
                  massageLabDotGridProximity: Number(event.target.value),
                })
              }
              aria-label={`${PUBLIC_PRODUCT_IDENTITY.name} Dot Grid proximity`}
            />
          </label>
          <label className={styles.rangeRow}>
            <span>Speed trigger ({massageLabDotGridSpeedTrigger.toFixed(0)})</span>
            <input
              type="range"
              min="0"
              max="1000"
              step="10"
              value={massageLabDotGridSpeedTrigger}
              onChange={(event) =>
                handleSettingsChange({
                  massageLabDotGridSpeedTrigger: Number(event.target.value),
                })
              }
              aria-label={`${PUBLIC_PRODUCT_IDENTITY.name} Dot Grid speed trigger`}
            />
          </label>
          <label className={styles.rangeRow}>
            <span>Shock radius ({massageLabDotGridShockRadius.toFixed(0)})</span>
            <input
              type="range"
              min="40"
              max="700"
              step="10"
              value={massageLabDotGridShockRadius}
              onChange={(event) =>
                handleSettingsChange({
                  massageLabDotGridShockRadius: Number(event.target.value),
                })
              }
              aria-label={`${PUBLIC_PRODUCT_IDENTITY.name} Dot Grid shock radius`}
            />
          </label>
          <label className={styles.rangeRow}>
            <span>Shock strength ({massageLabDotGridShockStrength.toFixed(1)})</span>
            <input
              type="range"
              min="0"
              max="12"
              step="0.1"
              value={massageLabDotGridShockStrength}
              onChange={(event) =>
                handleSettingsChange({
                  massageLabDotGridShockStrength: Number(event.target.value),
                })
              }
              aria-label={`${PUBLIC_PRODUCT_IDENTITY.name} Dot Grid shock strength`}
            />
          </label>
          <label className={styles.rangeRow}>
            <span>Max speed ({massageLabDotGridMaxSpeed.toFixed(0)})</span>
            <input
              type="range"
              min="100"
              max="8000"
              step="100"
              value={massageLabDotGridMaxSpeed}
              onChange={(event) =>
                handleSettingsChange({
                  massageLabDotGridMaxSpeed: Number(event.target.value),
                })
              }
              aria-label={`${PUBLIC_PRODUCT_IDENTITY.name} Dot Grid max speed`}
            />
          </label>
          <label className={styles.rangeRow}>
            <span>Resistance ({massageLabDotGridResistance.toFixed(0)})</span>
            <input
              type="range"
              min="120"
              max="1600"
              step="20"
              value={massageLabDotGridResistance}
              onChange={(event) =>
                handleSettingsChange({
                  massageLabDotGridResistance: Number(event.target.value),
                })
              }
              aria-label={`${PUBLIC_PRODUCT_IDENTITY.name} Dot Grid resistance`}
            />
          </label>
          <label className={styles.rangeRow}>
            <span>Return ({massageLabDotGridReturnDuration.toFixed(2)}s)</span>
            <input
              type="range"
              min="0.1"
              max="4"
              step="0.05"
              value={massageLabDotGridReturnDuration}
              onChange={(event) =>
                handleSettingsChange({
                  massageLabDotGridReturnDuration: Number(event.target.value),
                })
              }
              aria-label={`${PUBLIC_PRODUCT_IDENTITY.name} Dot Grid return duration`}
            />
          </label>
        </>
      )}

      {option.id === "massage-lab-threads" && (
        <>
          <label className={styles.switchRow}>
            <span>Mouse interaction</span>
            <input
              type="checkbox"
              checked={massageLabThreadsEnableMouseInteraction}
              onChange={(event) =>
                handleSettingsChange({
                  massageLabThreadsEnableMouseInteraction: event.target.checked,
                })
              }
              aria-label={`${PUBLIC_PRODUCT_IDENTITY.name} Threads mouse interaction`}
            />
          </label>

          <label className={styles.rangeRow}>
            <span>Amplitude ({massageLabThreadsAmplitude.toFixed(2)})</span>
            <input
              type="range"
              min="0"
              max="3"
              step="0.05"
              value={massageLabThreadsAmplitude}
              onChange={(event) =>
                handleSettingsChange({
                  massageLabThreadsAmplitude: Number(event.target.value),
                })
              }
              aria-label={`${PUBLIC_PRODUCT_IDENTITY.name} Threads amplitude`}
            />
          </label>

          <label className={styles.rangeRow}>
            <span>Distance ({massageLabThreadsDistance.toFixed(2)})</span>
            <input
              type="range"
              min="-1"
              max="1.5"
              step="0.05"
              value={massageLabThreadsDistance}
              onChange={(event) =>
                handleSettingsChange({
                  massageLabThreadsDistance: Number(event.target.value),
                })
              }
              aria-label={`${PUBLIC_PRODUCT_IDENTITY.name} Threads distance`}
            />
          </label>
        </>
      )}

      {option.id === "massage-lab-iridescence" && (
        <>
          <label className={styles.switchRow}>
            <span>Mouse reaction</span>
            <input
              type="checkbox"
              checked={massageLabIridescenceMouseReact}
              onChange={(event) =>
                handleSettingsChange({
                  massageLabIridescenceMouseReact: event.target.checked,
                })
              }
              aria-label={`${PUBLIC_PRODUCT_IDENTITY.name} Iridescence mouse reaction`}
            />
          </label>

          <label className={styles.rangeRow}>
            <span>Speed ({massageLabIridescenceSpeed.toFixed(2)})</span>
            <input
              type="range"
              min="0"
              max="3"
              step="0.05"
              value={massageLabIridescenceSpeed}
              onChange={(event) =>
                handleSettingsChange({
                  massageLabIridescenceSpeed: Number(event.target.value),
                })
              }
              aria-label={`${PUBLIC_PRODUCT_IDENTITY.name} Iridescence speed`}
            />
          </label>

          <label className={styles.rangeRow}>
            <span>Amplitude ({massageLabIridescenceAmplitude.toFixed(2)})</span>
            <input
              type="range"
              min="0"
              max="1"
              step="0.01"
              value={massageLabIridescenceAmplitude}
              onChange={(event) =>
                handleSettingsChange({
                  massageLabIridescenceAmplitude: Number(event.target.value),
                })
              }
              aria-label={`${PUBLIC_PRODUCT_IDENTITY.name} Iridescence amplitude`}
            />
          </label>
        </>
      )}

      {option.id === "massage-lab-waves" && (
        <>
          <label className={styles.switchRow}>
            <span>Transparent background</span>
            <input
              type="checkbox"
              checked={massageLabWavesTransparentBackground}
              onChange={(event) =>
                handleSettingsChange({
                  massageLabWavesTransparentBackground: event.target.checked,
                })
              }
              aria-label={`${PUBLIC_PRODUCT_IDENTITY.name} Waves transparent background`}
            />
          </label>

          {!massageLabWavesTransparentBackground ? <></> : null}

          <label className={styles.switchRow}>
            <span>Cursor interaction</span>
            <input
              type="checkbox"
              checked={massageLabWavesCursorInteraction}
              onChange={(event) =>
                handleSettingsChange({
                  massageLabWavesCursorInteraction: event.target.checked,
                })
              }
              aria-label={`${PUBLIC_PRODUCT_IDENTITY.name} Waves cursor interaction`}
            />
          </label>

          <label className={styles.rangeRow}>
            <span>Wave speed X ({massageLabWavesSpeedX.toFixed(4)})</span>
            <input
              type="range"
              min="0"
              max="0.05"
              step="0.0005"
              value={massageLabWavesSpeedX}
              onChange={(event) =>
                handleSettingsChange({
                  massageLabWavesSpeedX: Number(event.target.value),
                })
              }
              aria-label={`${PUBLIC_PRODUCT_IDENTITY.name} Waves X speed`}
            />
          </label>

          <label className={styles.rangeRow}>
            <span>Wave speed Y ({massageLabWavesSpeedY.toFixed(4)})</span>
            <input
              type="range"
              min="0"
              max="0.05"
              step="0.0005"
              value={massageLabWavesSpeedY}
              onChange={(event) =>
                handleSettingsChange({
                  massageLabWavesSpeedY: Number(event.target.value),
                })
              }
              aria-label={`${PUBLIC_PRODUCT_IDENTITY.name} Waves Y speed`}
            />
          </label>

          <label className={styles.rangeRow}>
            <span>Amplitude X ({massageLabWavesAmplitudeX.toFixed(0)})</span>
            <input
              type="range"
              min="0"
              max="96"
              step="1"
              value={massageLabWavesAmplitudeX}
              onChange={(event) =>
                handleSettingsChange({
                  massageLabWavesAmplitudeX: Number(event.target.value),
                })
              }
              aria-label={`${PUBLIC_PRODUCT_IDENTITY.name} Waves X amplitude`}
            />
          </label>

          <label className={styles.rangeRow}>
            <span>Amplitude Y ({massageLabWavesAmplitudeY.toFixed(0)})</span>
            <input
              type="range"
              min="0"
              max="96"
              step="1"
              value={massageLabWavesAmplitudeY}
              onChange={(event) =>
                handleSettingsChange({
                  massageLabWavesAmplitudeY: Number(event.target.value),
                })
              }
              aria-label={`${PUBLIC_PRODUCT_IDENTITY.name} Waves Y amplitude`}
            />
          </label>

          <label className={styles.rangeRow}>
            <span>Line gap X ({massageLabWavesGapX.toFixed(0)})</span>
            <input
              type="range"
              min="4"
              max="40"
              step="1"
              value={massageLabWavesGapX}
              onChange={(event) =>
                handleSettingsChange({
                  massageLabWavesGapX: Number(event.target.value),
                })
              }
              aria-label={`${PUBLIC_PRODUCT_IDENTITY.name} Waves X gap`}
            />
          </label>

          <label className={styles.rangeRow}>
            <span>Point gap Y ({massageLabWavesGapY.toFixed(0)})</span>
            <input
              type="range"
              min="8"
              max="96"
              step="1"
              value={massageLabWavesGapY}
              onChange={(event) =>
                handleSettingsChange({
                  massageLabWavesGapY: Number(event.target.value),
                })
              }
              aria-label={`${PUBLIC_PRODUCT_IDENTITY.name} Waves Y gap`}
            />
          </label>

          <label className={styles.rangeRow}>
            <span>Friction ({massageLabWavesFriction.toFixed(3)})</span>
            <input
              type="range"
              min="0.8"
              max="0.99"
              step="0.005"
              value={massageLabWavesFriction}
              onChange={(event) =>
                handleSettingsChange({
                  massageLabWavesFriction: Number(event.target.value),
                })
              }
              aria-label={`${PUBLIC_PRODUCT_IDENTITY.name} Waves friction`}
            />
          </label>

          <label className={styles.rangeRow}>
            <span>Tension ({massageLabWavesTension.toFixed(3)})</span>
            <input
              type="range"
              min="0.001"
              max="0.05"
              step="0.001"
              value={massageLabWavesTension}
              onChange={(event) =>
                handleSettingsChange({
                  massageLabWavesTension: Number(event.target.value),
                })
              }
              aria-label={`${PUBLIC_PRODUCT_IDENTITY.name} Waves tension`}
            />
          </label>

          <label className={styles.rangeRow}>
            <span>Cursor movement ({massageLabWavesMaxCursorMove.toFixed(0)})</span>
            <input
              type="range"
              min="0"
              max="240"
              step="5"
              value={massageLabWavesMaxCursorMove}
              onChange={(event) =>
                handleSettingsChange({
                  massageLabWavesMaxCursorMove: Number(event.target.value),
                })
              }
              aria-label={`${PUBLIC_PRODUCT_IDENTITY.name} Waves max cursor movement`}
            />
          </label>
        </>
      )}

      {option.id === "massage-lab-grid-distortion" && (
        <>
          <label className={styles.switchRow}>
            <span>Cursor interaction</span>
            <input
              type="checkbox"
              checked={massageLabGridDistortionCursorInteraction}
              onChange={(event) =>
                handleSettingsChange({
                  massageLabGridDistortionCursorInteraction: event.target.checked,
                })
              }
              aria-label={`${PUBLIC_PRODUCT_IDENTITY.name} Grid Distortion cursor interaction`}
            />
          </label>
          <label className={styles.switchRow}>
            <span>Simulate cursor interaction</span>
            <input
              type="checkbox"
              checked={massageLabGridDistortionSimulateCursorInteraction}
              onChange={(event) =>
                handleSettingsChange({
                  massageLabGridDistortionSimulateCursorInteraction: event.target.checked,
                })
              }
              aria-label={`${PUBLIC_PRODUCT_IDENTITY.name} Grid Distortion simulate cursor interaction`}
            />
          </label>
          {massageLabGridDistortionSimulateCursorInteraction ? (
            <label className={styles.rangeRow}>
              <span>Fake cursor speed ({massageLabGridDistortionSimulationSpeed.toFixed(1)}x)</span>
              <input
                type="range"
                min="0.3"
                max="2"
                step="0.1"
                value={massageLabGridDistortionSimulationSpeed}
                onChange={(event) =>
                  handleSettingsChange({
                    massageLabGridDistortionSimulationSpeed: Number(event.target.value),
                  })
                }
                aria-label={`${PUBLIC_PRODUCT_IDENTITY.name} Grid Distortion fake cursor speed`}
              />
            </label>
          ) : null}

          <label className={styles.rangeRow}>
            <span>Grid ({massageLabGridDistortionGrid.toFixed(0)})</span>
            <input
              type="range"
              min="4"
              max="40"
              step="1"
              value={massageLabGridDistortionGrid}
              onChange={(event) =>
                handleSettingsChange({
                  massageLabGridDistortionGrid: Number(event.target.value),
                })
              }
              aria-label={`${PUBLIC_PRODUCT_IDENTITY.name} Grid Distortion grid`}
            />
          </label>

          <label className={styles.rangeRow}>
            <span>Mouse radius ({massageLabGridDistortionMouse.toFixed(2)})</span>
            <input
              type="range"
              min="0.02"
              max="0.5"
              step="0.01"
              value={massageLabGridDistortionMouse}
              onChange={(event) =>
                handleSettingsChange({
                  massageLabGridDistortionMouse: Number(event.target.value),
                })
              }
              aria-label={`${PUBLIC_PRODUCT_IDENTITY.name} Grid Distortion mouse radius`}
            />
          </label>

          <label className={styles.rangeRow}>
            <span>Strength ({massageLabGridDistortionStrength.toFixed(2)})</span>
            <input
              type="range"
              min="0"
              max="0.6"
              step="0.01"
              value={massageLabGridDistortionStrength}
              onChange={(event) =>
                handleSettingsChange({
                  massageLabGridDistortionStrength: Number(event.target.value),
                })
              }
              aria-label={`${PUBLIC_PRODUCT_IDENTITY.name} Grid Distortion strength`}
            />
          </label>

          <label className={styles.rangeRow}>
            <span>Relaxation ({massageLabGridDistortionRelaxation.toFixed(2)})</span>
            <input
              type="range"
              min="0.75"
              max="0.99"
              step="0.01"
              value={massageLabGridDistortionRelaxation}
              onChange={(event) =>
                handleSettingsChange({
                  massageLabGridDistortionRelaxation: Number(event.target.value),
                })
              }
              aria-label={`${PUBLIC_PRODUCT_IDENTITY.name} Grid Distortion relaxation`}
            />
          </label>
        </>
      )}

      {option.id === "massage-lab-orb" && (
        <>
          <label className={styles.switchRow}>
            <span>Cursor interaction</span>
            <input
              type="checkbox"
              checked={massageLabOrbCursorInteraction}
              onChange={(event) =>
                handleSettingsChange({
                  massageLabOrbCursorInteraction: event.target.checked,
                })
              }
              aria-label={`${PUBLIC_PRODUCT_IDENTITY.name} Orb cursor interaction`}
            />
          </label>

          <label className={styles.switchRow}>
            <span>Rotate on hover</span>
            <input
              type="checkbox"
              checked={massageLabOrbRotateOnHover}
              onChange={(event) =>
                handleSettingsChange({
                  massageLabOrbRotateOnHover: event.target.checked,
                })
              }
              aria-label={`${PUBLIC_PRODUCT_IDENTITY.name} Orb rotate on hover`}
            />
          </label>

          <label className={styles.switchRow}>
            <span>Force hover state</span>
            <input
              type="checkbox"
              checked={massageLabOrbForceHoverState}
              onChange={(event) =>
                handleSettingsChange({
                  massageLabOrbForceHoverState: event.target.checked,
                })
              }
              aria-label={`${PUBLIC_PRODUCT_IDENTITY.name} Orb force hover state`}
            />
          </label>

          <label className={styles.rangeRow}>
            <span>Hover intensity ({massageLabOrbHoverIntensity.toFixed(2)})</span>
            <input
              type="range"
              min="0"
              max="1"
              step="0.01"
              value={massageLabOrbHoverIntensity}
              onChange={(event) =>
                handleSettingsChange({
                  massageLabOrbHoverIntensity: Number(event.target.value),
                })
              }
              aria-label={`${PUBLIC_PRODUCT_IDENTITY.name} Orb hover intensity`}
            />
          </label>
        </>
      )}

      {option.id === "massage-lab-letter-glitch" && (
        <>
          <label className={styles.switchRow}>
            <span>Center vignette</span>
            <input
              type="checkbox"
              checked={massageLabLetterGlitchCenterVignette}
              onChange={(event) =>
                handleSettingsChange({
                  massageLabLetterGlitchCenterVignette: event.target.checked,
                })
              }
              aria-label={`${PUBLIC_PRODUCT_IDENTITY.name} Letter Glitch center vignette`}
            />
          </label>

          <label className={styles.switchRow}>
            <span>Outer vignette</span>
            <input
              type="checkbox"
              checked={massageLabLetterGlitchOuterVignette}
              onChange={(event) =>
                handleSettingsChange({
                  massageLabLetterGlitchOuterVignette: event.target.checked,
                })
              }
              aria-label={`${PUBLIC_PRODUCT_IDENTITY.name} Letter Glitch outer vignette`}
            />
          </label>

          <label className={styles.switchRow}>
            <span>Smooth colors</span>
            <input
              type="checkbox"
              checked={massageLabLetterGlitchSmooth}
              onChange={(event) =>
                handleSettingsChange({
                  massageLabLetterGlitchSmooth: event.target.checked,
                })
              }
              aria-label={`${PUBLIC_PRODUCT_IDENTITY.name} Letter Glitch smooth colors`}
            />
          </label>

          <label className={styles.rangeRow}>
            <span>Glitch speed ({massageLabLetterGlitchGlitchSpeed.toFixed(0)} ms)</span>
            <input
              type="range"
              min="16"
              max="500"
              step="1"
              value={massageLabLetterGlitchGlitchSpeed}
              onChange={(event) =>
                handleSettingsChange({
                  massageLabLetterGlitchGlitchSpeed: Number(event.target.value),
                })
              }
              aria-label={`${PUBLIC_PRODUCT_IDENTITY.name} Letter Glitch speed`}
            />
          </label>
        </>
      )}

      {option.id === "massage-lab-grid-motion" && (
        <>
          <label className={styles.switchRow}>
            <span>Cursor interaction</span>
            <input
              type="checkbox"
              checked={massageLabGridMotionCursorInteraction}
              onChange={(event) =>
                handleSettingsChange({
                  massageLabGridMotionCursorInteraction: event.target.checked,
                })
              }
              aria-label={`${PUBLIC_PRODUCT_IDENTITY.name} Grid Motion cursor interaction`}
            />
          </label>

          <label className={styles.rangeRow}>
            <span>Row travel ({massageLabGridMotionMaxMoveAmount.toFixed(0)})</span>
            <input
              type="range"
              min="0"
              max="600"
              step="10"
              value={massageLabGridMotionMaxMoveAmount}
              onChange={(event) =>
                handleSettingsChange({
                  massageLabGridMotionMaxMoveAmount: Number(event.target.value),
                })
              }
              aria-label={`${PUBLIC_PRODUCT_IDENTITY.name} Grid Motion row travel`}
            />
          </label>

          <label className={styles.rangeRow}>
            <span>Ease duration ({massageLabGridMotionBaseDuration.toFixed(2)}s)</span>
            <input
              type="range"
              min="0.1"
              max="2"
              step="0.05"
              value={massageLabGridMotionBaseDuration}
              onChange={(event) =>
                handleSettingsChange({
                  massageLabGridMotionBaseDuration: Number(event.target.value),
                })
              }
              aria-label={`${PUBLIC_PRODUCT_IDENTITY.name} Grid Motion base duration`}
            />
          </label>

          <GridMotionMantraEditor
            value={massageLabGridMotionMantras}
            onChange={(next) =>
              handleSettingsChange({ massageLabGridMotionMantras: next })
            }
          />
        </>
      )}

      {option.id === "massage-lab-shape-grid" && (
        <>
          <label className={styles.selectRow}>
            <span>Direction</span>
            <select
              value={massageLabShapeGridDirection}
              onChange={(event) =>
                handleSettingsChange({
                  massageLabShapeGridDirection: event.target.value as ChimerSettings["massageLabShapeGridDirection"],
                })
              }
              aria-label={`${PUBLIC_PRODUCT_IDENTITY.name} Shape Grid direction`}
            >
              <option value="right">Right</option>
              <option value="left">Left</option>
              <option value="up">Up</option>
              <option value="down">Down</option>
              <option value="diagonal">Diagonal</option>
            </select>
          </label>

          <label className={styles.selectRow}>
            <span>Shape</span>
            <select
              value={massageLabShapeGridShape}
              onChange={(event) =>
                handleSettingsChange({
                  massageLabShapeGridShape: event.target.value as ChimerSettings["massageLabShapeGridShape"],
                })
              }
              aria-label={`${PUBLIC_PRODUCT_IDENTITY.name} Shape Grid shape`}
            >
              <option value="square">Square</option>
              <option value="circle">Circle</option>
              <option value="triangle">Triangle</option>
              <option value="hexagon">Hexagon</option>
            </select>
          </label>

          <label className={styles.switchRow}>
            <span>Cursor interaction</span>
            <input
              type="checkbox"
              checked={massageLabShapeGridCursorInteraction}
              onChange={(event) =>
                handleSettingsChange({
                  massageLabShapeGridCursorInteraction: event.target.checked,
                })
              }
              aria-label={`${PUBLIC_PRODUCT_IDENTITY.name} Shape Grid cursor interaction`}
            />
          </label>

          <label className={styles.rangeRow}>
            <span>Speed ({getMassageLabShapeGridSpeedDisplayPercent(massageLabShapeGridSpeed)}%)</span>
            <input
              type="range"
              min="0"
              max="100"
              step="2.5"
              value={getMassageLabShapeGridSpeedDisplayPercent(massageLabShapeGridSpeed)}
              onChange={(event) =>
                handleSettingsChange({
                  massageLabShapeGridSpeed: getMassageLabShapeGridSpeedFromDisplayPercent(Number(event.target.value)),
                })
              }
              aria-label={`${PUBLIC_PRODUCT_IDENTITY.name} Shape Grid speed percentage`}
            />
          </label>

          <label className={styles.rangeRow}>
            <span>Cell size ({massageLabShapeGridSquareSize.toFixed(0)})</span>
            <input
              type="range"
              min="12"
              max="96"
              step="1"
              value={massageLabShapeGridSquareSize}
              onChange={(event) =>
                handleSettingsChange({
                  massageLabShapeGridSquareSize: Number(event.target.value),
                })
              }
              aria-label={`${PUBLIC_PRODUCT_IDENTITY.name} Shape Grid cell size`}
            />
          </label>

          <label className={styles.rangeRow}>
            <span>Hover trail ({massageLabShapeGridHoverTrailAmount.toFixed(0)})</span>
            <input
              type="range"
              min="0"
              max="12"
              step="1"
              value={massageLabShapeGridHoverTrailAmount}
              onChange={(event) =>
                handleSettingsChange({
                  massageLabShapeGridHoverTrailAmount: Number(event.target.value),
                })
              }
              aria-label={`${PUBLIC_PRODUCT_IDENTITY.name} Shape Grid hover trail`}
            />
          </label>
        </>
      )}

      {option.id === "massage-lab-liquid-chrome" && (
        <>
          <label className={styles.switchRow}>
            <span>Cursor interaction</span>
            <input
              type="checkbox"
              checked={massageLabLiquidChromeInteractive}
              onChange={(event) =>
                handleSettingsChange({
                  massageLabLiquidChromeInteractive: event.target.checked,
                })
              }
              aria-label={`${PUBLIC_PRODUCT_IDENTITY.name} Liquid Chrome cursor interaction`}
            />
          </label>

          <label className={styles.rangeRow}>
            <span>Speed ({catalogChromeFlowDisplaySpeed}%)</span>
            <input
              type="range"
              min="0.1"
              max="100"
              step="0.1"
              value={catalogChromeFlowDisplaySpeed}
              onChange={(event) =>
                handleSettingsChange({
                  massageLabLiquidChromeSpeed: getMassageLabCatalogChromeFlowSourceSpeed(Number(event.target.value)),
                })
              }
              aria-label="Molten Mirror speed percentage"
            />
          </label>

          <label className={styles.rangeRow}>
            <span>Amplitude ({massageLabLiquidChromeAmplitude.toFixed(2)})</span>
            <input
              type="range"
              min="0"
              max="1"
              step="0.01"
              value={massageLabLiquidChromeAmplitude}
              onChange={(event) =>
                handleSettingsChange({
                  massageLabLiquidChromeAmplitude: Number(event.target.value),
                })
              }
              aria-label="Molten Mirror amplitude"
            />
          </label>

          <label className={styles.rangeRow}>
            <span>Frequency X ({massageLabLiquidChromeFrequencyX.toFixed(1)})</span>
            <input
              type="range"
              min="0.1"
              max="12"
              step="0.1"
              value={massageLabLiquidChromeFrequencyX}
              onChange={(event) =>
                handleSettingsChange({
                  massageLabLiquidChromeFrequencyX: Number(event.target.value),
                })
              }
              aria-label="Molten Mirror frequency X"
            />
          </label>

          <label className={styles.rangeRow}>
            <span>Frequency Y ({massageLabLiquidChromeFrequencyY.toFixed(1)})</span>
            <input
              type="range"
              min="0.1"
              max="12"
              step="0.1"
              value={massageLabLiquidChromeFrequencyY}
              onChange={(event) =>
                handleSettingsChange({
                  massageLabLiquidChromeFrequencyY: Number(event.target.value),
                })
              }
              aria-label="Molten Mirror frequency Y"
            />
          </label>
        </>
      )}

      {option.id === "massage-lab-balatro" && (
        <>
          <label className={styles.switchRow}>
            <span>Mouse interaction</span>
            <input
              type="checkbox"
              checked={massageLabBalatroMouseInteraction}
              onChange={(event) =>
                handleSettingsChange({
                  massageLabBalatroMouseInteraction: event.target.checked,
                })
              }
              aria-label={`${PUBLIC_PRODUCT_IDENTITY.name} Balatro mouse interaction`}
            />
          </label>

          <label className={styles.switchRow}>
            <span>Rotate field</span>
            <input
              type="checkbox"
              checked={massageLabBalatroIsRotate}
              onChange={(event) =>
                handleSettingsChange({
                  massageLabBalatroIsRotate: event.target.checked,
                })
              }
              aria-label={`${PUBLIC_PRODUCT_IDENTITY.name} Balatro rotate field`}
            />
          </label>

          <label className={styles.rangeRow}>
            <span>Spin speed ({massageLabBalatroSpinSpeed.toFixed(1)})</span>
            <input
              type="range"
              min="0"
              max="14"
              step="0.1"
              value={massageLabBalatroSpinSpeed}
              onChange={(event) =>
                handleSettingsChange({
                  massageLabBalatroSpinSpeed: Number(event.target.value),
                })
              }
              aria-label={`${PUBLIC_PRODUCT_IDENTITY.name} Balatro spin speed`}
            />
          </label>

          <label className={styles.rangeRow}>
            <span>Spin rotation ({massageLabBalatroSpinRotation.toFixed(1)})</span>
            <input
              type="range"
              min="-8"
              max="8"
              step="0.1"
              value={massageLabBalatroSpinRotation}
              onChange={(event) =>
                handleSettingsChange({
                  massageLabBalatroSpinRotation: Number(event.target.value),
                })
              }
              aria-label={`${PUBLIC_PRODUCT_IDENTITY.name} Balatro spin rotation`}
            />
          </label>

          <label className={styles.rangeRow}>
            <span>Contrast ({massageLabBalatroContrast.toFixed(1)})</span>
            <input
              type="range"
              min="0.5"
              max="8"
              step="0.1"
              value={massageLabBalatroContrast}
              onChange={(event) =>
                handleSettingsChange({
                  massageLabBalatroContrast: Number(event.target.value),
                })
              }
              aria-label={`${PUBLIC_PRODUCT_IDENTITY.name} Balatro contrast`}
            />
          </label>

          <label className={styles.rangeRow}>
            <span>Lighting ({massageLabBalatroLighting.toFixed(2)})</span>
            <input
              type="range"
              min="0"
              max="1"
              step="0.01"
              value={massageLabBalatroLighting}
              onChange={(event) =>
                handleSettingsChange({
                  massageLabBalatroLighting: Number(event.target.value),
                })
              }
              aria-label={`${PUBLIC_PRODUCT_IDENTITY.name} Balatro lighting`}
            />
          </label>

          <label className={styles.rangeRow}>
            <span>Spin amount ({massageLabBalatroSpinAmount.toFixed(2)})</span>
            <input
              type="range"
              min="0"
              max="1"
              step="0.01"
              value={massageLabBalatroSpinAmount}
              onChange={(event) =>
                handleSettingsChange({
                  massageLabBalatroSpinAmount: Number(event.target.value),
                })
              }
              aria-label={`${PUBLIC_PRODUCT_IDENTITY.name} Balatro spin amount`}
            />
          </label>

          <label className={styles.rangeRow}>
            <span>Pixel filter ({massageLabBalatroPixelFilter.toFixed(0)})</span>
            <input
              type="range"
              min="120"
              max="1200"
              step="5"
              value={massageLabBalatroPixelFilter}
              onChange={(event) =>
                handleSettingsChange({
                  massageLabBalatroPixelFilter: Number(event.target.value),
                })
              }
              aria-label={`${PUBLIC_PRODUCT_IDENTITY.name} Balatro pixel filter`}
            />
          </label>

          <label className={styles.rangeRow}>
            <span>Spin ease ({massageLabBalatroSpinEase.toFixed(2)})</span>
            <input
              type="range"
              min="0"
              max="3"
              step="0.01"
              value={massageLabBalatroSpinEase}
              onChange={(event) =>
                handleSettingsChange({
                  massageLabBalatroSpinEase: Number(event.target.value),
                })
              }
              aria-label={`${PUBLIC_PRODUCT_IDENTITY.name} Balatro spin ease`}
            />
          </label>
        </>
      )}

      {option.id === "massage-lab-photon-beam" && (
        <>
          <label className={styles.rangeRow}>
            <span>Animation speed ({photonBeamSpeed}%)</span>
            <input
              type="range"
              min={MASSAGE_LAB_PHOTON_BEAM_DISPLAY_SPEED_MIN}
              max={MASSAGE_LAB_PHOTON_BEAM_DISPLAY_SPEED_MAX}
              step={MASSAGE_LAB_PHOTON_BEAM_DISPLAY_SPEED_STEP}
              value={photonBeamSpeed}
              onChange={(event) =>
                handleSettingsChange({
                  massageLabPhotonBeamSpeedGlobal: getMassageLabPhotonBeamSourceSpeed(Number(event.target.value)),
                })
              }
              aria-label="Photon Beam animation speed"
            />
          </label>

          <label className={styles.rangeRow}>
            <span>Lines ({massageLabPhotonBeamLineCount})</span>
            <input
              type="range"
              min="12"
              max="160"
              step="1"
              value={massageLabPhotonBeamLineCount}
              onChange={(event) =>
                handleSettingsChange({
                  massageLabPhotonBeamLineCount: Number(event.target.value),
                })
              }
              aria-label="Photon Beam line count"
            />
          </label>

          <label className={styles.rangeRow}>
            <span>Signals ({massageLabPhotonBeamSignalCount})</span>
            <input
              type="range"
              min="0"
              max="220"
              step="1"
              value={massageLabPhotonBeamSignalCount}
              onChange={(event) =>
                handleSettingsChange({
                  massageLabPhotonBeamSignalCount: Number(event.target.value),
                })
              }
              aria-label="Photon Beam signal count"
            />
          </label>

          <label className={styles.rangeRow}>
            <span>Spread ({massageLabPhotonBeamSpreadHeight.toFixed(0)})</span>
            <input
              type="range"
              min="5"
              max="90"
              step="1"
              value={massageLabPhotonBeamSpreadHeight}
              onChange={(event) =>
                handleSettingsChange({
                  massageLabPhotonBeamSpreadHeight: Number(event.target.value),
                })
              }
              aria-label="Photon Beam spread height"
            />
          </label>

          <label className={styles.rangeRow}>
            <span>Depth ({massageLabPhotonBeamSpreadDepth.toFixed(0)})</span>
            <input
              type="range"
              min="0"
              max="60"
              step="1"
              value={massageLabPhotonBeamSpreadDepth}
              onChange={(event) =>
                handleSettingsChange({
                  massageLabPhotonBeamSpreadDepth: Number(event.target.value),
                })
              }
              aria-label="Photon Beam spread depth"
            />
          </label>

          <label className={styles.rangeRow}>
            <span>Trail length ({massageLabPhotonBeamTrailLength})</span>
            <input
              type="range"
              min="1"
              max="16"
              step="1"
              value={massageLabPhotonBeamTrailLength}
              onChange={(event) =>
                handleSettingsChange({
                  massageLabPhotonBeamTrailLength: Number(event.target.value),
                })
              }
              aria-label="Photon Beam trail length"
            />
          </label>

          <label className={styles.rangeRow}>
            <span>
              Line opacity ({Math.round(massageLabPhotonBeamLineOpacity * 100)}
              %)
            </span>
            <input
              type="range"
              min="0.05"
              max="1"
              step="0.01"
              value={massageLabPhotonBeamLineOpacity}
              onChange={(event) =>
                handleSettingsChange({
                  massageLabPhotonBeamLineOpacity: Number(event.target.value),
                })
              }
              aria-label="Photon Beam line opacity"
            />
          </label>

          <label className={styles.rangeRow}>
            <span>Bloom strength ({massageLabPhotonBeamBloomStrength.toFixed(1)})</span>
            <input
              type="range"
              min="0"
              max="6"
              step="0.1"
              value={massageLabPhotonBeamBloomStrength}
              onChange={(event) =>
                handleSettingsChange({
                  massageLabPhotonBeamBloomStrength: Number(event.target.value),
                })
              }
              aria-label="Photon Beam bloom strength"
            />
          </label>

          <label className={styles.rangeRow}>
            <span>Bloom radius ({massageLabPhotonBeamBloomRadius.toFixed(2)})</span>
            <input
              type="range"
              min="0"
              max="1.5"
              step="0.05"
              value={massageLabPhotonBeamBloomRadius}
              onChange={(event) =>
                handleSettingsChange({
                  massageLabPhotonBeamBloomRadius: Number(event.target.value),
                })
              }
              aria-label="Photon Beam bloom radius"
            />
          </label>

          <label className={styles.rangeRow}>
            <span>Wave speed ({massageLabPhotonBeamWaveSpeed.toFixed(2)})</span>
            <input
              type="range"
              min="0"
              max="8"
              step="0.05"
              value={massageLabPhotonBeamWaveSpeed}
              onChange={(event) =>
                handleSettingsChange({
                  massageLabPhotonBeamWaveSpeed: Number(event.target.value),
                })
              }
              aria-label="Photon Beam wave speed"
            />
          </label>

          <label className={styles.rangeRow}>
            <span>Wave height ({massageLabPhotonBeamWaveHeight.toFixed(3)})</span>
            <input
              type="range"
              min="0"
              max="1"
              step="0.005"
              value={massageLabPhotonBeamWaveHeight}
              onChange={(event) =>
                handleSettingsChange({
                  massageLabPhotonBeamWaveHeight: Number(event.target.value),
                })
              }
              aria-label="Photon Beam wave height"
            />
          </label>

          <label className={styles.rangeRow}>
            <span>Curve length ({massageLabPhotonBeamCurveLength.toFixed(0)})</span>
            <input
              type="range"
              min="16"
              max="120"
              step="1"
              value={massageLabPhotonBeamCurveLength}
              onChange={(event) =>
                handleSettingsChange({
                  massageLabPhotonBeamCurveLength: Number(event.target.value),
                })
              }
              aria-label="Photon Beam curve length"
            />
          </label>

          <label className={styles.rangeRow}>
            <span>Straight length ({massageLabPhotonBeamStraightLength.toFixed(0)})</span>
            <input
              type="range"
              min="40"
              max="220"
              step="1"
              value={massageLabPhotonBeamStraightLength}
              onChange={(event) =>
                handleSettingsChange({
                  massageLabPhotonBeamStraightLength: Number(event.target.value),
                })
              }
              aria-label="Photon Beam straight length"
            />
          </label>

          <label className={styles.rangeRow}>
            <span>Curve power ({massageLabPhotonBeamCurvePower.toFixed(2)})</span>
            <input
              type="range"
              min="0.2"
              max="2"
              step="0.01"
              value={massageLabPhotonBeamCurvePower}
              onChange={(event) =>
                handleSettingsChange({
                  massageLabPhotonBeamCurvePower: Number(event.target.value),
                })
              }
              aria-label="Photon Beam curve power"
            />
          </label>
        </>
      )}

      {option.id === "massage-lab-matrix-rain" && (
        <>
          <label className={styles.rangeRow}>
            <span>Animation speed ({matrixRainSpeed}%)</span>
            <input
              type="range"
              min={MASSAGE_LAB_HACKER_DISPLAY_SPEED_MIN}
              max={MASSAGE_LAB_HACKER_DISPLAY_SPEED_MAX}
              step={MASSAGE_LAB_HACKER_DISPLAY_SPEED_STEP}
              value={matrixRainSpeed}
              onChange={(event) =>
                handleSettingsChange({
                  massageLabMatrixRainSpeed: getMassageLabMatrixRainSourceSpeed(Number(event.target.value)),
                })
              }
              aria-label="Matrix Rain animation speed"
            />
          </label>

          <label className={styles.rangeRow}>
            <span>Font size ({massageLabMatrixRainFontSize}px)</span>
            <input
              type="range"
              min="8"
              max="28"
              step="1"
              value={massageLabMatrixRainFontSize}
              onChange={(event) =>
                handleSettingsChange({
                  massageLabMatrixRainFontSize: Number(event.target.value),
                })
              }
              aria-label="Matrix Rain font size"
            />
          </label>
        </>
      )}

      {option.id === "massage-lab-novatrix" && (
        <>
          <label className={styles.rangeRow}>
            <span>Animation speed ({novatrixSpeed}%)</span>
            <input
              type="range"
              min={MASSAGE_LAB_NOVATRIX_DISPLAY_SPEED_MIN}
              max={MASSAGE_LAB_NOVATRIX_DISPLAY_SPEED_MAX}
              step={MASSAGE_LAB_NOVATRIX_DISPLAY_SPEED_STEP}
              value={novatrixSpeed}
              onChange={(event) =>
                handleSettingsChange({
                  massageLabNovatrixSpeed: getMassageLabNovatrixSourceSpeed(Number(event.target.value)),
                })
              }
              aria-label="Novatrix animation speed"
            />
          </label>

          <label className={styles.rangeRow}>
            <span>Amplitude ({novatrixAmplitude}%)</span>
            <input
              type="range"
              min={MASSAGE_LAB_NOVATRIX_DISPLAY_AMPLITUDE_MIN}
              max={MASSAGE_LAB_NOVATRIX_DISPLAY_AMPLITUDE_MAX}
              step={MASSAGE_LAB_NOVATRIX_DISPLAY_AMPLITUDE_STEP}
              value={novatrixAmplitude}
              onChange={(event) =>
                handleSettingsChange({
                  massageLabNovatrixAmplitude: getMassageLabNovatrixSourceAmplitude(Number(event.target.value)),
                })
              }
              aria-label="Novatrix amplitude"
            />
          </label>
        </>
      )}

      {option.id === "massage-lab-synthesis" && (
        <>
          <label className={styles.rangeRow}>
            <span>Animation speed ({synthesisDisplaySpeed.toFixed(2)}x)</span>
            <input
              type="range"
              min={MASSAGE_LAB_SYNTHESIS_DISPLAY_SPEED_MIN}
              max={MASSAGE_LAB_SYNTHESIS_DISPLAY_SPEED_MAX}
              step={MASSAGE_LAB_SYNTHESIS_DISPLAY_SPEED_STEP}
              value={synthesisDisplaySpeed}
              onChange={(event) =>
                handleSettingsChange({
                  massageLabSynthesisSpeed: getMassageLabSynthesisSourceSpeed(Number(event.target.value)),
                })
              }
              aria-label="Synthesis animation speed"
            />
          </label>

          <label className={styles.rangeRow}>
            <span>Complexity ({massageLabSynthesisComplexity})</span>
            <input
              type="range"
              min="1"
              max="20"
              step="1"
              value={massageLabSynthesisComplexity}
              onChange={(event) =>
                handleSettingsChange({
                  massageLabSynthesisComplexity: Number(event.target.value),
                })
              }
              aria-label="Synthesis complexity"
            />
          </label>

          <label className={styles.rangeRow}>
            <span>Zoom scale ({massageLabSynthesisScale.toFixed(1)}x)</span>
            <input
              type="range"
              min="0.1"
              max="5"
              step="0.1"
              value={massageLabSynthesisScale}
              onChange={(event) =>
                handleSettingsChange({
                  massageLabSynthesisScale: Number(event.target.value),
                })
              }
              aria-label="Synthesis zoom scale"
            />
          </label>

          <label className={styles.rangeRow}>
            <span>Distortion ({massageLabSynthesisDistortion.toFixed(1)}x)</span>
            <input
              type="range"
              min="0"
              max="2"
              step="0.1"
              value={massageLabSynthesisDistortion}
              onChange={(event) =>
                handleSettingsChange({
                  massageLabSynthesisDistortion: Number(event.target.value),
                })
              }
              aria-label="Synthesis distortion"
            />
          </label>

          <label className={styles.rangeRow}>
            <span>Glow intensity ({massageLabSynthesisGlowIntensity.toFixed(1)}x)</span>
            <input
              type="range"
              min="0"
              max="2"
              step="0.1"
              value={massageLabSynthesisGlowIntensity}
              onChange={(event) =>
                handleSettingsChange({
                  massageLabSynthesisGlowIntensity: Number(event.target.value),
                })
              }
              aria-label="Synthesis glow intensity"
            />
          </label>

          <label className={styles.rangeRow}>
            <span>Flow frequency ({massageLabSynthesisFlowFrequency.toFixed(1)})</span>
            <input
              type="range"
              min="0.5"
              max="10"
              step="0.5"
              value={massageLabSynthesisFlowFrequency}
              onChange={(event) =>
                handleSettingsChange({
                  massageLabSynthesisFlowFrequency: Number(event.target.value),
                })
              }
              aria-label="Synthesis flow frequency"
            />
          </label>
        </>
      )}

      {option.id === "massage-lab-aurora" && (
        <>
          <label className={styles.rangeRow}>
            <span>Motion speed ({massageLabAuroraSpeed.toFixed(2)}x)</span>
            <input type="range" min="0.25" max="2" step="0.05" value={massageLabAuroraSpeed} onChange={(event) => handleSettingsChange({ massageLabAuroraSpeed: Number(event.target.value) })} aria-label="Aurora Field motion speed" />
          </label>
          <label className={styles.rangeRow}>
            <span>Intensity ({Math.round(massageLabAuroraIntensity * 100)}%)</span>
            <input type="range" min="0.1" max="1" step="0.05" value={massageLabAuroraIntensity} onChange={(event) => handleSettingsChange({ massageLabAuroraIntensity: Number(event.target.value) })} aria-label="Aurora Field intensity" />
          </label>
          <label className={styles.rangeRow}>
            <span>Blur ({massageLabAuroraBlur}px)</span>
            <input type="range" min="0" max="30" step="1" value={massageLabAuroraBlur} onChange={(event) => handleSettingsChange({ massageLabAuroraBlur: Number(event.target.value) })} aria-label="Aurora Field blur" />
          </label>
          <label className={styles.rangeRow}>
            <span>Field reach ({massageLabAuroraReach}%)</span>
            <input type="range" min="30" max="100" step="1" value={massageLabAuroraReach} onChange={(event) => handleSettingsChange({ massageLabAuroraReach: Number(event.target.value) })} aria-label="Aurora Field reach" />
          </label>
        </>
      )}

      {option.id === "massage-lab-dotted-glow" && (
        <>
          <label className={styles.rangeRow}>
            <span>Motion speed ({massageLabDottedGlowSpeed.toFixed(2)}x)</span>
            <input type="range" min="0.25" max="2" step="0.05" value={massageLabDottedGlowSpeed} onChange={(event) => handleSettingsChange({ massageLabDottedGlowSpeed: Number(event.target.value) })} aria-label="Dotted Glow motion speed" />
          </label>
          <label className={styles.rangeRow}>
            <span>Dot size ({massageLabDottedGlowDotSize.toFixed(1)}px)</span>
            <input type="range" min="0.5" max="4" step="0.1" value={massageLabDottedGlowDotSize} onChange={(event) => handleSettingsChange({ massageLabDottedGlowDotSize: Number(event.target.value) })} aria-label="Dotted Glow dot size" />
          </label>
          <label className={styles.rangeRow}>
            <span>Dot spacing ({massageLabDottedGlowDotSpacing}px)</span>
            <input type="range" min="8" max="28" step="1" value={massageLabDottedGlowDotSpacing} onChange={(event) => handleSettingsChange({ massageLabDottedGlowDotSpacing: Number(event.target.value) })} aria-label="Dotted Glow dot spacing" />
          </label>
          <label className={styles.rangeRow}>
            <span>Dot opacity ({Math.round(massageLabDottedGlowOpacity * 100)}%)</span>
            <input type="range" min="0.1" max="1" step="0.05" value={massageLabDottedGlowOpacity} onChange={(event) => handleSettingsChange({ massageLabDottedGlowOpacity: Number(event.target.value) })} aria-label="Dotted Glow dot opacity" />
          </label>
          <label className={styles.rangeRow}>
            <span>Glow strength ({massageLabDottedGlowGlowStrength}px)</span>
            <input type="range" min="0" max="12" step="0.5" value={massageLabDottedGlowGlowStrength} onChange={(event) => handleSettingsChange({ massageLabDottedGlowGlowStrength: Number(event.target.value) })} aria-label="Dotted Glow glow strength" />
          </label>
        </>
      )}

      {option.id === "massage-lab-bubble" && (
        <>
          <label className={styles.rangeRow}>
            <span>Motion speed ({massageLabBubbleSpeed.toFixed(2)}x)</span>
            <input type="range" min="0.25" max="2" step="0.05" value={massageLabBubbleSpeed} onChange={(event) => handleSettingsChange({ massageLabBubbleSpeed: Number(event.target.value) })} aria-label="Bubble Field motion speed" />
          </label>
          <label className={styles.rangeRow}>
            <span>Intensity ({Math.round(massageLabBubbleIntensity * 100)}%)</span>
            <input type="range" min="0.1" max="1" step="0.05" value={massageLabBubbleIntensity} onChange={(event) => handleSettingsChange({ massageLabBubbleIntensity: Number(event.target.value) })} aria-label="Bubble Field intensity" />
          </label>
          <label className={styles.rangeRow}>
            <span>Bubble size ({Math.round(massageLabBubbleSize * 100)}%)</span>
            <input type="range" min="0.5" max="2" step="0.05" value={massageLabBubbleSize} onChange={(event) => handleSettingsChange({ massageLabBubbleSize: Number(event.target.value) })} aria-label="Bubble Field bubble size" />
          </label>
          <label className={styles.rangeRow}>
            <span>Blur ({Math.round(massageLabBubbleBlur)}px)</span>
            <input type="range" min="0" max="80" step="1" value={massageLabBubbleBlur} onChange={(event) => handleSettingsChange({ massageLabBubbleBlur: Number(event.target.value) })} aria-label="Bubble Field blur" />
          </label>
          <label className={styles.rangeRow}>
            <span>Blend strength ({Math.round(massageLabBubbleBlendStrength)})</span>
            <input type="range" min="10" max="30" step="1" value={massageLabBubbleBlendStrength} onChange={(event) => handleSettingsChange({ massageLabBubbleBlendStrength: Number(event.target.value) })} aria-label="Bubble Field blend strength" />
          </label>
        </>
      )}

      {option.id === "massage-lab-background-beams" && (
        <>
          <label className={styles.rangeRow}>
            <span>Motion speed ({massageLabBackgroundBeamsSpeed.toFixed(2)}x)</span>
            <input type="range" min="0.25" max="2" step="0.05" value={massageLabBackgroundBeamsSpeed} onChange={(event) => handleSettingsChange({ massageLabBackgroundBeamsSpeed: Number(event.target.value) })} aria-label="Beam Field motion speed" />
          </label>
          <label className={styles.rangeRow}>
            <span>Intensity ({Math.round(massageLabBackgroundBeamsIntensity * 100)}%)</span>
            <input type="range" min="0.1" max="1" step="0.05" value={massageLabBackgroundBeamsIntensity} onChange={(event) => handleSettingsChange({ massageLabBackgroundBeamsIntensity: Number(event.target.value) })} aria-label="Beam Field intensity" />
          </label>
          <label className={styles.rangeRow}>
            <span>Beam width ({massageLabBackgroundBeamsBeamWidth.toFixed(1)})</span>
            <input type="range" min="0.2" max="2" step="0.1" value={massageLabBackgroundBeamsBeamWidth} onChange={(event) => handleSettingsChange({ massageLabBackgroundBeamsBeamWidth: Number(event.target.value) })} aria-label="Beam Field beam width" />
          </label>
          <label className={styles.rangeRow}>
            <span>Glow strength ({massageLabBackgroundBeamsGlowStrength}px)</span>
            <input type="range" min="0" max="20" step="0.5" value={massageLabBackgroundBeamsGlowStrength} onChange={(event) => handleSettingsChange({ massageLabBackgroundBeamsGlowStrength: Number(event.target.value) })} aria-label="Beam Field glow strength" />
          </label>
        </>
      )}

      {option.id === "massage-lab-collision-beams" && (
        <>
          <label className={styles.rangeRow}>
            <span>Motion speed ({massageLabCollisionBeamsSpeed.toFixed(2)}x)</span>
            <input type="range" min="0.25" max="2" step="0.05" value={massageLabCollisionBeamsSpeed} onChange={(event) => handleSettingsChange({ massageLabCollisionBeamsSpeed: Number(event.target.value) })} aria-label="Collision Beams motion speed" />
          </label>
          <label className={styles.rangeRow}>
            <span>Intensity ({Math.round(massageLabCollisionBeamsIntensity * 100)}%)</span>
            <input type="range" min="0.1" max="1" step="0.05" value={massageLabCollisionBeamsIntensity} onChange={(event) => handleSettingsChange({ massageLabCollisionBeamsIntensity: Number(event.target.value) })} aria-label="Collision Beams intensity" />
          </label>
          <label className={styles.rangeRow}>
            <span>Beam width ({massageLabCollisionBeamsBeamWidth.toFixed(1)}px)</span>
            <input type="range" min="0.5" max="4" step="0.1" value={massageLabCollisionBeamsBeamWidth} onChange={(event) => handleSettingsChange({ massageLabCollisionBeamsBeamWidth: Number(event.target.value) })} aria-label="Collision Beams beam width" />
          </label>
          <label className={styles.rangeRow}>
            <span>Burst size ({Math.round(massageLabCollisionBeamsBurstSize * 100)}%)</span>
            <input type="range" min="0.5" max="2" step="0.05" value={massageLabCollisionBeamsBurstSize} onChange={(event) => handleSettingsChange({ massageLabCollisionBeamsBurstSize: Number(event.target.value) })} aria-label="Collision Beams burst size" />
          </label>
        </>
      )}

      {option.id === "massage-lab-glowing-stars" && (
        <>
          <label className={styles.rangeRow}>
            <span>Motion speed ({massageLabGlowingStarsSpeed.toFixed(2)}x)</span>
            <input type="range" min="0.25" max="2" step="0.05" value={massageLabGlowingStarsSpeed} onChange={(event) => handleSettingsChange({ massageLabGlowingStarsSpeed: Number(event.target.value) })} aria-label="Glowing Stars motion speed" />
          </label>
          <label className={styles.rangeRow}>
            <span>Intensity ({Math.round(massageLabGlowingStarsIntensity * 100)}%)</span>
            <input type="range" min="0.1" max="1" step="0.05" value={massageLabGlowingStarsIntensity} onChange={(event) => handleSettingsChange({ massageLabGlowingStarsIntensity: Number(event.target.value) })} aria-label="Glowing Stars intensity" />
          </label>
          <label className={styles.rangeRow}>
            <span>Active stars ({massageLabGlowingStarsActiveStars})</span>
            <input type="range" min="1" max="18" step="1" value={massageLabGlowingStarsActiveStars} onChange={(event) => handleSettingsChange({ massageLabGlowingStarsActiveStars: Number(event.target.value) })} aria-label="Glowing Stars active stars" />
          </label>
          <label className={styles.rangeRow}>
            <span>Star size ({massageLabGlowingStarsStarSize.toFixed(1)}px)</span>
            <input type="range" min="0.5" max="3" step="0.1" value={massageLabGlowingStarsStarSize} onChange={(event) => handleSettingsChange({ massageLabGlowingStarsStarSize: Number(event.target.value) })} aria-label="Glowing Stars star size" />
          </label>
          <label className={styles.rangeRow}>
            <span>Glow strength ({Math.round(massageLabGlowingStarsGlowStrength * 100)}%)</span>
            <input type="range" min="0" max="2" step="0.05" value={massageLabGlowingStarsGlowStrength} onChange={(event) => handleSettingsChange({ massageLabGlowingStarsGlowStrength: Number(event.target.value) })} aria-label="Glowing Stars glow strength" />
          </label>
        </>
      )}

      {option.id === "massage-lab-meteors" && (
        <>
          <label className={styles.rangeRow}>
            <span>Motion speed ({massageLabMeteorsSpeed.toFixed(2)}x)</span>
            <input type="range" min="0.25" max="2" step="0.05" value={massageLabMeteorsSpeed} onChange={(event) => handleSettingsChange({ massageLabMeteorsSpeed: Number(event.target.value) })} aria-label="Meteors motion speed" />
          </label>
          <label className={styles.rangeRow}>
            <span>Intensity ({Math.round(massageLabMeteorsIntensity * 100)}%)</span>
            <input type="range" min="0.1" max="1" step="0.05" value={massageLabMeteorsIntensity} onChange={(event) => handleSettingsChange({ massageLabMeteorsIntensity: Number(event.target.value) })} aria-label="Meteors intensity" />
          </label>
          <label className={styles.rangeRow}>
            <span>Meteor count ({massageLabMeteorsCount})</span>
            <input type="range" min="4" max="48" step="1" value={massageLabMeteorsCount} onChange={(event) => handleSettingsChange({ massageLabMeteorsCount: Number(event.target.value) })} aria-label="Meteors count" />
          </label>
          <label className={styles.rangeRow}>
            <span>Meteor size ({massageLabMeteorsSize.toFixed(1)}px)</span>
            <input type="range" min="0.5" max="5" step="0.1" value={massageLabMeteorsSize} onChange={(event) => handleSettingsChange({ massageLabMeteorsSize: Number(event.target.value) })} aria-label="Meteors size" />
          </label>
          <label className={styles.rangeRow}>
            <span>Tail length ({Math.round(massageLabMeteorsTailLength)}px)</span>
            <input type="range" min="15" max="140" step="1" value={massageLabMeteorsTailLength} onChange={(event) => handleSettingsChange({ massageLabMeteorsTailLength: Number(event.target.value) })} aria-label="Meteors tail length" />
          </label>
        </>
      )}

      {option.id === "massage-lab-background-lines" && (
        <>
          <label className={styles.rangeRow}>
            <span>Line duration ({Math.round(backgroundLinesDuration)}s)</span>
            <input type="range" min="4" max="18" step="1" value={backgroundLinesDuration} onChange={(event) => handleSettingsChange({ backgroundLinesDuration: Number(event.target.value) })} aria-label="Light lines animation duration" />
          </label>
          <label className={styles.rangeRow}>
            <span>Intensity ({Math.round(backgroundLinesIntensity * 100)}%)</span>
            <input type="range" min="0.1" max="1" step="0.05" value={backgroundLinesIntensity} onChange={(event) => handleSettingsChange({ backgroundLinesIntensity: Number(event.target.value) })} aria-label="Light Lines intensity" />
          </label>
          <label className={styles.rangeRow}>
            <span>Line count ({backgroundLinesCount})</span>
            <input type="range" min="6" max="26" step="1" value={backgroundLinesCount} onChange={(event) => handleSettingsChange({ backgroundLinesCount: Number(event.target.value) })} aria-label="Light Lines count" />
          </label>
          <label className={styles.rangeRow}>
            <span>Line width ({backgroundLinesWidth.toFixed(1)})</span>
            <input type="range" min="0.5" max="6" step="0.1" value={backgroundLinesWidth} onChange={(event) => handleSettingsChange({ backgroundLinesWidth: Number(event.target.value) })} aria-label="Light Lines width" />
          </label>
          <label className={styles.rangeRow}>
            <span>Glow strength ({Math.round(backgroundLinesGlowStrength)}px)</span>
            <input type="range" min="0" max="24" step="1" value={backgroundLinesGlowStrength} onChange={(event) => handleSettingsChange({ backgroundLinesGlowStrength: Number(event.target.value) })} aria-label="Light Lines glow strength" />
          </label>
        </>
      )}

      {option.id === "massage-lab-shooting-stars" && (
        <>
          <label className={styles.rangeRow}>
            <span>Star density</span>
            <input
              type="range"
              min="0.00005"
              max="0.00035"
              step="0.00001"
              value={shootingStarsDensity}
              onChange={(event) =>
                handleSettingsChange({
                  shootingStarsDensity: Number(event.target.value),
                })
              }
              aria-label="Shooting stars background star density"
            />
          </label>

          <label className={styles.switchRow}>
            <span>Twinkle stars</span>
            <input
              type="checkbox"
              checked={shootingStarsTwinkle}
              onChange={(event) =>
                handleSettingsChange({
                  shootingStarsTwinkle: event.target.checked,
                })
              }
            />
          </label>

          <label className={styles.rangeRow}>
            <span>Twinkle speed</span>
            <input
              type="range"
              min="0.4"
              max="2.5"
              step="0.1"
              value={shootingStarsTwinkleSpeed}
              onChange={(event) =>
                handleSettingsChange({
                  shootingStarsTwinkleSpeed: Number(event.target.value),
                })
              }
              aria-label="Shooting stars twinkle speed"
            />
          </label>

          <label className={styles.rangeRow}>
            <span>Shooting speed</span>
            <input
              type="range"
              min="0.5"
              max="2"
              step="0.1"
              value={shootingStarsShootingSpeed}
              onChange={(event) =>
                handleSettingsChange({
                  shootingStarsShootingSpeed: Number(event.target.value),
                })
              }
              aria-label="Shooting star speed"
            />
          </label>

          <label className={styles.rangeRow}>
            <span>Frequency</span>
            <input
              type="range"
              min="0.4"
              max="2"
              step="0.1"
              value={shootingStarsFrequency}
              onChange={(event) =>
                handleSettingsChange({
                  shootingStarsFrequency: Number(event.target.value),
                })
              }
              aria-label="Shooting star frequency"
            />
          </label>
        </>
      )}

      {option.id === "massage-lab-reveal-dots" && (
        <>
          <label className={styles.rangeRow}>
            <span>Dot size</span>
            <input
              type="range"
              min="1"
              max="5"
              step="0.2"
              value={canvasRevealDotsDotSize}
              onChange={(event) =>
                handleSettingsChange({
                  canvasRevealDotsDotSize: Number(event.target.value),
                })
              }
              aria-label="Reveal dots dot size"
            />
          </label>

          <label className={styles.rangeRow}>
            <span>Spacing</span>
            <input
              type="range"
              min="4"
              max="24"
              step="1"
              value={canvasRevealDotsDotSpacing}
              onChange={(event) =>
                handleSettingsChange({
                  canvasRevealDotsDotSpacing: Number(event.target.value),
                })
              }
              aria-label="Reveal dots spacing"
            />
          </label>

          <label className={styles.rangeRow}>
            <span>Opacity</span>
            <input
              type="range"
              min="0.08"
              max="1"
              step="0.02"
              value={canvasRevealDotsOpacity}
              onChange={(event) =>
                handleSettingsChange({
                  canvasRevealDotsOpacity: Number(event.target.value),
                })
              }
              aria-label="Reveal dots opacity"
            />
          </label>

          <label className={styles.rangeRow}>
            <span>Motion speed</span>
            <input
              type="range"
              min="0.1"
              max="1"
              step="0.1"
              value={canvasRevealDotsAnimationSpeed}
              onChange={(event) =>
                handleSettingsChange({
                  canvasRevealDotsAnimationSpeed: Number(event.target.value),
                })
              }
              aria-label="Reveal dots motion speed"
            />
          </label>

          <label className={styles.switchRow}>
            <span>Gradient overlay</span>
            <input
              type="checkbox"
              checked={canvasRevealDotsShowGradient}
              onChange={(event) =>
                handleSettingsChange({
                  canvasRevealDotsShowGradient: event.target.checked,
                })
              }
            />
          </label>
        </>
      )}

      {option.id === "massage-lab-spotlight" && (
        <>
          <label className={styles.rangeRow}>
            <span>Intensity</span>
            <input
              type="range"
              min="0.25"
              max="1.5"
              step="0.05"
              value={spotlightOpacity}
              onChange={(event) =>
                handleSettingsChange({
                  spotlightOpacity: Number(event.target.value),
                })
              }
              aria-label="Spotlight intensity"
            />
          </label>

          <label className={styles.rangeRow}>
            <span>Beam width</span>
            <input
              type="range"
              min="240"
              max="900"
              step="20"
              value={spotlightWidth}
              onChange={(event) =>
                handleSettingsChange({
                  spotlightWidth: Number(event.target.value),
                })
              }
              aria-label="Spotlight beam width"
            />
          </label>

          <label className={styles.rangeRow}>
            <span>Beam height</span>
            <input
              type="range"
              min="600"
              max="1800"
              step="20"
              value={spotlightHeight}
              onChange={(event) =>
                handleSettingsChange({
                  spotlightHeight: Number(event.target.value),
                })
              }
              aria-label="Spotlight beam height"
            />
          </label>

          <label className={styles.rangeRow}>
            <span>Small beams</span>
            <input
              type="range"
              min="120"
              max="420"
              step="10"
              value={spotlightSmallWidth}
              onChange={(event) =>
                handleSettingsChange({
                  spotlightSmallWidth: Number(event.target.value),
                })
              }
              aria-label="Spotlight small beam width"
            />
          </label>

          <label className={styles.rangeRow}>
            <span>Vertical offset</span>
            <input
              type="range"
              min="-650"
              max="120"
              step="10"
              value={spotlightTranslateY}
              onChange={(event) =>
                handleSettingsChange({
                  spotlightTranslateY: Number(event.target.value),
                })
              }
              aria-label="Spotlight vertical offset"
            />
          </label>

          <label className={styles.rangeRow}>
            <span>Sweep</span>
            <input
              type="range"
              min="0"
              max="220"
              step="10"
              value={spotlightXOffset}
              onChange={(event) =>
                handleSettingsChange({
                  spotlightXOffset: Number(event.target.value),
                })
              }
              aria-label="Spotlight sweep distance"
            />
          </label>

          <label className={styles.rangeRow}>
            <span>Duration</span>
            <input
              type="range"
              min="3"
              max="16"
              step="0.5"
              value={spotlightDuration}
              onChange={(event) =>
                handleSettingsChange({
                  spotlightDuration: Number(event.target.value),
                })
              }
              aria-label="Spotlight animation duration"
            />
          </label>
        </>
      )}

      {option.id === "massage-lab-lamp-effect" && (
        <>
          <label className={styles.rangeRow}>
            <span>Glow intensity</span>
            <input
              type="range"
              min="0.18"
              max="0.95"
              step="0.05"
              value={lampGlowOpacity}
              onChange={(event) =>
                handleSettingsChange({
                  lampGlowOpacity: Number(event.target.value),
                })
              }
              aria-label="Lamp glow intensity"
            />
          </label>

          <label className={styles.rangeRow}>
            <span>Beam width</span>
            <input
              type="range"
              min="240"
              max="900"
              step="20"
              value={lampBeamWidth}
              onChange={(event) =>
                handleSettingsChange({
                  lampBeamWidth: Number(event.target.value),
                })
              }
              aria-label="Lamp beam width"
            />
          </label>

          <label className={styles.rangeRow}>
            <span>Glow width</span>
            <input
              type="range"
              min="180"
              max="900"
              step="20"
              value={lampGlowWidth}
              onChange={(event) =>
                handleSettingsChange({
                  lampGlowWidth: Number(event.target.value),
                })
              }
              aria-label="Lamp glow width"
            />
          </label>

          <label className={styles.rangeRow}>
            <span>Vertical offset</span>
            <input
              type="range"
              min="-320"
              max="160"
              step="8"
              value={lampVerticalOffset}
              onChange={(event) =>
                handleSettingsChange({
                  lampVerticalOffset: Number(event.target.value),
                })
              }
              aria-label="Lamp vertical offset"
            />
          </label>

          <label className={styles.rangeRow}>
            <span>Pulse speed</span>
            <input
              type="range"
              min="4"
              max="18"
              step="0.5"
              value={lampPulseSpeed}
              onChange={(event) =>
                handleSettingsChange({
                  lampPulseSpeed: Number(event.target.value),
                })
              }
              aria-label="Lamp pulse speed"
            />
          </label>
        </>
      )}

      {option.id === "massage-lab-vortex" && (
        <>
          <label className={styles.rangeRow}>
            <span>Particles</span>
            <input
              type="range"
              min="120"
              max="700"
              step="20"
              value={vortexParticleCount}
              onChange={(event) =>
                handleSettingsChange({
                  vortexParticleCount: Number(event.target.value),
                })
              }
              aria-label="Vortex particle count"
            />
          </label>

          <label className={styles.rangeRow}>
            <span>Vertical spread</span>
            <input
              type="range"
              min="40"
              max="220"
              step="10"
              value={vortexRangeY}
              onChange={(event) =>
                handleSettingsChange({
                  vortexRangeY: Number(event.target.value),
                })
              }
              aria-label="Vortex vertical spread"
            />
          </label>

          <label className={styles.rangeRow}>
            <span>Base speed</span>
            <input
              type="range"
              min="0"
              max="1"
              step="0.05"
              value={vortexBaseSpeed}
              onChange={(event) =>
                handleSettingsChange({
                  vortexBaseSpeed: Number(event.target.value),
                })
              }
              aria-label="Vortex base speed"
            />
          </label>

          <label className={styles.rangeRow}>
            <span>Speed range</span>
            <input
              type="range"
              min="0.2"
              max="2"
              step="0.1"
              value={vortexRangeSpeed}
              onChange={(event) =>
                handleSettingsChange({
                  vortexRangeSpeed: Number(event.target.value),
                })
              }
              aria-label="Vortex speed range"
            />
          </label>

          <label className={styles.rangeRow}>
            <span>Base size</span>
            <input
              type="range"
              min="0.5"
              max="2.5"
              step="0.1"
              value={vortexBaseRadius}
              onChange={(event) =>
                handleSettingsChange({
                  vortexBaseRadius: Number(event.target.value),
                })
              }
              aria-label="Vortex base particle size"
            />
          </label>

          <label className={styles.rangeRow}>
            <span>Size range</span>
            <input
              type="range"
              min="0.5"
              max="4"
              step="0.1"
              value={vortexRangeRadius}
              onChange={(event) =>
                handleSettingsChange({
                  vortexRangeRadius: Number(event.target.value),
                })
              }
              aria-label="Vortex particle size range"
            />
          </label>
        </>
      )}

      {option.id === "massage-lab-wavy-background" && (
        <>
          <label className={styles.rangeRow}>
            <span>Wave width</span>
            <input
              type="range"
              min="10"
              max="90"
              step="5"
              value={wavyWaveWidth}
              onChange={(event) =>
                handleSettingsChange({
                  wavyWaveWidth: Number(event.target.value),
                })
              }
              aria-label="Wavy wave width"
            />
          </label>

          <label className={styles.rangeRow}>
            <span>Blur</span>
            <input type="range" min="0" max="20" step="1" value={wavyBlur} onChange={(event) => handleSettingsChange({ wavyBlur: Number(event.target.value) })} aria-label="Wavy blur" />
          </label>

          <label className={styles.rangeRow}>
            <span>Opacity</span>
            <input
              type="range"
              min="0.15"
              max="0.85"
              step="0.05"
              value={wavyWaveOpacity}
              onChange={(event) =>
                handleSettingsChange({
                  wavyWaveOpacity: Number(event.target.value),
                })
              }
              aria-label="Wavy wave opacity"
            />
          </label>

          <label className={styles.selectRow}>
            <span>Speed</span>
            <select
              value={wavySpeed}
              onChange={(event) =>
                handleSettingsChange({
                  wavySpeed: event.target.value as ChimerSettings["wavySpeed"],
                })
              }
              aria-label="Wavy animation speed"
            >
              <option value="slow">Slow</option>
              <option value="fast">Fast</option>
            </select>
          </label>
        </>
      )}

      {option.id === "massage-lab-aurora-bars" && (
        <>
          <label className={styles.rangeRow}>
            <span>Bars ({auroraBarsBarCount})</span>
            <input
              type="range"
              min="8"
              max="80"
              step="1"
              value={auroraBarsBarCount}
              onChange={(event) =>
                handleSettingsChange({
                  auroraBarsBarCount: Number(event.target.value),
                })
              }
              aria-label="Aurora bars bar count"
            />
          </label>

          <label className={styles.rangeRow}>
            <span>Speed ({auroraBarsSpeed.toFixed(2)}x)</span>
            <input
              type="range"
              min="0.08"
              max="2"
              step="0.04"
              value={auroraBarsSpeed}
              onChange={(event) =>
                handleSettingsChange({
                  auroraBarsSpeed: Number(event.target.value),
                })
              }
              aria-label="Aurora bars speed"
            />
          </label>

          <label className={styles.rangeRow}>
            <span>Blur ({auroraBarsBlur}px)</span>
            <input
              type="range"
              min="0"
              max="18"
              step="1"
              value={auroraBarsBlur}
              onChange={(event) =>
                handleSettingsChange({
                  auroraBarsBlur: Number(event.target.value),
                })
              }
              aria-label="Aurora bars blur"
            />
          </label>

          <label className={styles.rangeRow}>
            <span>Gap ({auroraBarsGap}px)</span>
            <input
              type="range"
              min="0"
              max="16"
              step="1"
              value={auroraBarsGap}
              onChange={(event) =>
                handleSettingsChange({
                  auroraBarsGap: Number(event.target.value),
                })
              }
              aria-label="Aurora bars gap"
            />
          </label>

          <label className={styles.rangeRow}>
            <span>Max height ({Math.round(auroraBarsMaxHeightRatio * 100)}%)</span>
            <input
              type="range"
              min="0.1"
              max="1"
              step="0.01"
              value={auroraBarsMaxHeightRatio}
              onChange={(event) =>
                handleSettingsChange({
                  auroraBarsMaxHeightRatio: Number(event.target.value),
                })
              }
              aria-label="Aurora bars maximum height"
            />
          </label>

          <label className={styles.rangeRow}>
            <span>Min height ({Math.round(auroraBarsMinHeightRatio * 100)}%)</span>
            <input
              type="range"
              min="0.04"
              max="0.78"
              step="0.01"
              value={auroraBarsMinHeightRatio}
              onChange={(event) =>
                handleSettingsChange({
                  auroraBarsMinHeightRatio: Number(event.target.value),
                })
              }
              aria-label="Aurora bars minimum height"
            />
          </label>
        </>
      )}

      {option.id === "massage-lab-pixel-liquid" && (
        <>
          <label className={styles.selectRow}>
            <span>Detail</span>
            <select
              value={pixelLiquidDetail}
              onChange={(event) =>
                handleSettingsChange({
                  pixelLiquidDetail: event.target.value as ChimerSettings["pixelLiquidDetail"],
                })
              }
              aria-label="Pixel liquid detail"
            >
              <option value="low">Low</option>
              <option value="medium">Medium</option>
              <option value="high">High</option>
            </select>
          </label>

          <label className={styles.rangeRow}>
            <span>Pixel size</span>
            <input
              type="range"
              min="4"
              max="18"
              step="1"
              value={pixelLiquidPixelSize}
              onChange={(event) =>
                handleSettingsChange({
                  pixelLiquidPixelSize: Number(event.target.value),
                })
              }
              aria-label="Pixel liquid pixel size"
            />
          </label>

          <label className={styles.rangeRow}>
            <span>Motion speed</span>
            <input
              type="range"
              min="0.2"
              max="1.4"
              step="0.05"
              value={pixelLiquidMotionSpeed}
              onChange={(event) =>
                handleSettingsChange({
                  pixelLiquidMotionSpeed: Number(event.target.value),
                })
              }
              aria-label="Pixel liquid motion speed"
            />
          </label>
        </>
      )}

      {option.id === "massage-lab-tile-grid" && (
        <>
          <label className={styles.rangeRow}>
            <span>Tile size ({tileGridTileSize}px)</span>
            <input
              type="range"
              min="18"
              max="120"
              step="2"
              value={tileGridTileSize}
              onChange={(event) =>
                handleSettingsChange({
                  tileGridTileSize: Number(event.target.value),
                })
              }
              aria-label="Tile grid tile size"
            />
          </label>

          <label className={styles.rangeRow}>
            <span>Joint size ({tileGridJointSize}px)</span>
            <input
              type="range"
              min="1"
              max="10"
              step="1"
              value={tileGridJointSize}
              onChange={(event) =>
                handleSettingsChange({
                  tileGridJointSize: Number(event.target.value),
                })
              }
              aria-label="Tile grid joint size"
            />
          </label>

          <TileGridFadeTimeControl fadeSeconds={tileGridChangeFrequency} onFadeSecondsChange={(tileGridChangeFrequency) => handleSettingsChange({ tileGridChangeFrequency })} />

          <label className={styles.rangeRow}>
            <span>Active tiles ({tileGridActivePercent}%)</span>
            <input
              type="range"
              min="1"
              max="60"
              step="1"
              value={tileGridActivePercent}
              onChange={(event) =>
                handleSettingsChange({
                  tileGridActivePercent: Number(event.target.value),
                })
              }
              aria-label="Tile grid active tile percentage"
            />
          </label>

          <label className={styles.rangeRow}>
            <span>Tile opacity ({Math.round(tileGridOpacity * 100)}%)</span>
            <input
              type="range"
              min="0.15"
              max="1"
              step="0.01"
              value={tileGridOpacity}
              onChange={(event) =>
                handleSettingsChange({
                  tileGridOpacity: Number(event.target.value),
                })
              }
              aria-label="Tile grid tile opacity"
            />
          </label>
        </>
      )}

      {option.id === "massage-lab-hex-grid" && (
        <>
          <label className={styles.rangeRow}>
            <span>Hex size ({hexGridHexSize}px)</span>
            <input
              type="range"
              min="18"
              max="120"
              step="2"
              value={hexGridHexSize}
              onChange={(event) =>
                handleSettingsChange({
                  hexGridHexSize: Number(event.target.value),
                })
              }
              aria-label="Hex grid hex size"
            />
          </label>

          <label className={styles.rangeRow}>
            <span>Joint size ({hexGridJointSize}px)</span>
            <input
              type="range"
              min="1"
              max="10"
              step="1"
              value={hexGridJointSize}
              onChange={(event) =>
                handleSettingsChange({
                  hexGridJointSize: Number(event.target.value),
                })
              }
              aria-label="Hex grid joint size"
            />
          </label>

          <TileGridFadeTimeControl fadeSeconds={hexGridChangeFrequency} onFadeSecondsChange={(hexGridChangeFrequency) => handleSettingsChange({ hexGridChangeFrequency })} />

          <label className={styles.rangeRow}>
            <span>Active hexes ({hexGridActivePercent}%)</span>
            <input
              type="range"
              min="1"
              max="60"
              step="1"
              value={hexGridActivePercent}
              onChange={(event) =>
                handleSettingsChange({
                  hexGridActivePercent: Number(event.target.value),
                })
              }
              aria-label="Hex grid active hex percentage"
            />
          </label>

          <label className={styles.rangeRow}>
            <span>Hex opacity ({Math.round(hexGridOpacity * 100)}%)</span>
            <input
              type="range"
              min="0.15"
              max="1"
              step="0.01"
              value={hexGridOpacity}
              onChange={(event) =>
                handleSettingsChange({
                  hexGridOpacity: Number(event.target.value),
                })
              }
              aria-label="Hex grid hex opacity"
            />
          </label>
        </>
      )}
    </fieldset>
  )

  const renderTimerUnitLabel = (label: "h" | "m" | "s") => (
    <span className={styles.timerUnitLabel} aria-hidden="true">
      {label}
    </span>
  )

  const renderTimerDisplay = () => {
    const hasHours = timeDisplay.hours !== "00"
    const hasSeconds = Boolean(timeDisplay.seconds)

    return (
      <>
        {hasHours && (
          <>
            <span className={styles.timeUnit}>{timeDisplay.hours}</span>
            {renderTimerUnitLabel("h")}
            <span className={styles.colon}>:</span>
          </>
        )}
        <span className={styles.timeUnit}>{timeDisplay.minutes}</span>
        {renderTimerUnitLabel("m")}
        {hasSeconds && (
          <>
            <span className={styles.colon}>:</span>
            <span className={styles.timeUnit}>{timeDisplay.seconds}</span>
            {renderTimerUnitLabel("s")}
          </>
        )}
      </>
    )
  }

  const [prepareNote8ClockGlyphs, setPrepareNote8ClockGlyphs] = useState(false)
  const [note8ClockGlyphsReady, setNote8ClockGlyphsReady] = useState(false)
  const note8PrismaticReadout = isClockMode && mode.showClock && isCurrentTimePrimary
    && timeFormat === "12h" && !showCurrentTimeSeconds && canPrepareClockGlyphs(currentTime, clockFontFamily)
    && !clockRotationEnabled && !clockForwardGlowEnabled
  const renderCurrentTimeDisplay = (isPrimary: boolean) => (
    <CurrentTimeDisplay
      currentTime={currentTime}
      isPrimary={isPrimary}
      fontFamily={clockFontFamily}
      prepareClockGlyphs={isPrimary && note8PrismaticReadout && prepareNote8ClockGlyphs}
      onClockGlyphsReady={setNote8ClockGlyphsReady}
    />
  )

  /**
   * Keeps the safe-stage measurement wrapper stable while applying optional
   * effects only to the centered display. The local perspective drives the
   * yaw, while two inert duplicate layers form the clipped floor projection.
   */
  const renderDisplayEffectLayers = (display: PrimaryDisplay, isCentered: boolean) => {
    const displayContent = display === "timer" ? renderTimerDisplay() : renderCurrentTimeDisplay(isCentered)
    const displayColor = display === "timer" ? resolvedTimerDisplayColor : resolvedCurrentTimeDisplayColor
    const rotationStyle = {
      "--immersive-display-yaw-min": `${-clockRotationRange}deg`,
      "--immersive-display-yaw-max": `${clockRotationRange}deg`,
      "--immersive-display-yaw-duration": `${clockRotationDuration}s`,
    } as CSSProperties
    /*
     * Human vision does not perceive opacity linearly. A square-root curve keeps
     * low slider values useful while still allowing 0% to fully remove the
     * projection. The small halo floor makes 0px blur crisp rather than invisible.
     */
    const perceivedForwardGlowStrength = Math.sqrt(clockForwardGlowStrength)
    const forwardGlowNearHalo = Math.max(1, clockForwardGlowBlur * 0.14)
    const forwardGlowFarHalo = Math.max(3, clockForwardGlowBlur * 0.32)
    const forwardGlowStyle = {
      "--immersive-forward-glow-color": displayColor,
      "--immersive-forward-glow-bloom-opacity": 0.55 * perceivedForwardGlowStrength,
      "--immersive-forward-glow-reflection-opacity": 0.38 * perceivedForwardGlowStrength,
      "--immersive-forward-glow-length": clockForwardGlowLength,
      "--immersive-forward-glow-blur": `${clockForwardGlowBlur}px`,
      "--immersive-forward-glow-reflection-blur": `${clockForwardGlowBlur * 0.08}px`,
      "--immersive-forward-glow-near-halo": `${forwardGlowNearHalo}px`,
      "--immersive-forward-glow-far-halo": `${forwardGlowFarHalo}px`,
    } as CSSProperties
    const contentLayers = (
      <>
        <span ref={isCentered ? primaryContentRef : undefined} className={styles.displayContent} data-display-content={isCentered ? "true" : undefined}>
          {displayContent}
        </span>
        {clockForwardGlowEnabled && isCentered ? (
          <span className={styles.forwardGlowProjection} aria-hidden="true" data-forward-projection="true" style={forwardGlowStyle}>
            <span className={`${styles.forwardGlowLayer} ${styles.forwardGlowBloom}`}>{displayContent}</span>
            <span className={`${styles.forwardGlowLayer} ${styles.forwardGlowReflection}`}>{displayContent}</span>
          </span>
        ) : null}
      </>
    )

    return (
      <span className={styles.displayEffectBounds} data-display-effect-bounds="true">
        {clockRotationEnabled && isCentered ? (
          <span className={[styles.displayRotationLayer, styles.displayRotationEnabled].join(" ")} data-display-rotation-layer="true" style={rotationStyle}>
            {contentLayers}
          </span>
        ) : (
          contentLayers
        )}
      </span>
    )
  }

  const chromeClassName = [styles.chrome, controlState === "faded" ? styles.chromeFaded : "", controlState === "hidden" ? styles.chromeHidden : ""].filter(Boolean).join(" ")
  const containerStyle = useMemo(() => ({
    ...getChimerClockFontMetrics(clockFontFamily),
    "--chimer-timer-color": resolvedTimerDisplayColor,
    "--chimer-clock-color": resolvedCurrentTimeDisplayColor,
    "--chimer-display-font-family": getClockFontStack(clockFontFamily),
    "--chimer-digit-stroke-width": clockStrokeEnabled ? `${clockStrokeWidth}px` : "0px",
    "--chimer-digit-stroke-color": resolvedClockStrokeColor,
    "--chimer-digit-glow": resolvedClockTextShadow,
    "--brand-orange": getCssHsl("#FF7A1A", "#FF7A1A"),
    "--brand-orange-soft": getCssHsl("#FFB074", "#FFB074"),
    "--brand-orange-glow": getCssHsl("#FF7A1A", "#FF7A1A"),
  } as CSSProperties), [
    clockFontFamily,
    clockStrokeEnabled,
    clockStrokeWidth,
    resolvedClockStrokeColor,
    resolvedClockTextShadow,
    resolvedCurrentTimeDisplayColor,
    resolvedTimerDisplayColor,
  ])
  const primaryDisplayStyle = {
    "--chimer-primary-font-size": `${fontSize}vw`,
    ...(fitFontSize ? { "--chimer-fit-font-size": `${fitFontSize}px` } : {}),
    /*
     * Include the projection runway in the stable display measurement so the
     * dock leaves room for the glow without translating the digits off-screen.
     */
    "--immersive-forward-glow-dock-runway": `${2.5 + Math.max(0, clockForwardGlowLength - 0.5)}rem`,
  } as CSSProperties
  const timerSwapClass = swapAnimationTarget ? (swapAnimationTarget === "timer" ? styles.swapToPrimary : styles.swapToSecondary) : ""
  const currentTimeSwapClass = swapAnimationTarget ? (swapAnimationTarget === "currentTime" ? styles.swapToPrimary : styles.swapToSecondary) : ""
  const premiumBackgroundClassName = [styles.runningBackground, isFullscreen && backgroundId === "massage-lab-lamp-effect" ? styles.runningLampFullscreenBackground : ""].filter(Boolean).join(" ")
  const fullscreenLampBeamScale = Math.min(4.2, Math.max(2.75, 2.25 + fontSize * 0.03))
  const fullscreenLampGlowScale = Math.min(3.65, Math.max(2.35, 1.95 + fontSize * 0.026))
  const fullscreenLampLineWidth = Math.min(78, Math.max(62, 48 + fontSize * 0.42))
  const fullscreenLampGlowWidth = Math.min(68, Math.max(52, 42 + fontSize * 0.36))
  const fullscreenLampCoreGlowWidth = Math.min(42, Math.max(30, 24 + fontSize * 0.2))
  const premiumBackgroundStyle =
    isFullscreen && backgroundId === "massage-lab-lamp-effect"
      ? ({
          "--ml-lamp-beam-scale": fullscreenLampBeamScale,
          "--ml-lamp-glow-scale": fullscreenLampGlowScale,
          "--ml-lamp-min-render-width": `${fullscreenLampLineWidth}vw`,
          "--ml-lamp-min-glow-width": `${fullscreenLampGlowWidth}vw`,
          "--ml-lamp-min-core-glow-width": `${fullscreenLampCoreGlowWidth}vw`,
        } as CSSProperties)
      : undefined
  const selectedPaletteAdapter = backgroundPaletteRegistry[visualEditorBackgroundId]
  const committedPaletteMapping = useMemo(
    () => (backgroundVisualPreferences.mappingsByBackground as Record<string, Record<string, number>>)[visualBackgroundId] ?? {},
    [backgroundVisualPreferences.mappingsByBackground, visualBackgroundId],
  )
  const effectivePaletteMapping = currentVisualSnapshot?.mapping ?? committedPaletteMapping
  const effectiveBackgroundPalette = useMemo(
    () => ({
      palette: effectivePaletteState,
      mapping: effectivePaletteMapping,
    }),
    [effectivePaletteMapping, effectivePaletteState],
  )
  const selectedRoleLabels = useMemo(() => (selectedPaletteAdapter?.status === "supported" ? Object.fromEntries(selectedPaletteAdapter.roles.map((role) => [role.id, role.label])) : {}), [selectedPaletteAdapter])

  const { time: trialTime, meridiem: trialMeridiem } = currentTime
  const trialFace = useMemo(() => isClockMode && mode.context === "clock" ? {
    currentTime: { time: trialTime, meridiem: trialMeridiem },
    fontFamily: clockFontFamily,
    onTrialVisibilityChange: setClockTrialVisible,
    style: {
      ...containerStyle,
      fontFamily: getClockFontStack(clockFontFamily),
      color: resolvedCurrentTimeDisplayColor,
    },
  } : null, [clockFontFamily, containerStyle, isClockMode, mode.context, resolvedCurrentTimeDisplayColor, trialMeridiem, trialTime])
  usePublishClockBackgroundTrialFace(trialFace)

  return (
    <ClockBackgroundTrialFaceContext.Provider value={trialFace}>
    <section className={`${styles.container} ${isClockMode ? styles.clockMode : ""} ${isAlerting ? styles.alerting : ""}`} aria-label={mode.context === "musicVisualizer" ? "Music visualizer" : isClockMode ? "Chimer clock" : "Running Chimer timer"} style={containerStyle} data-immersive-stage>
      {shouldRenderLiveBackground && !shouldSuspendCoveredLiveBackground && (
        <BackgroundHost
          key={`${mode.context}:${backgroundId}`}
          className={premiumBackgroundClassName}
          style={premiumBackgroundStyle}
          selectedId={backgroundId}
          motionEnabled={movingBackgroundEnabled}
          access={effectiveBackgroundAccess}
          category={backgroundCategory}
          websiteClockWebGL={isClockMode && websiteClockWebGL}
          note8PrismaticScreenReadout={note8PrismaticReadout}
          note8ClockGlyphsReady={note8ClockGlyphsReady}
          onNote8ClockGlyphPreparation={setPrepareNote8ClockGlyphs}
          backgroundPalette={effectiveBackgroundPalette}
          staticGradient={effectiveStaticGradientOptions}
          {...effectiveDnaTwistedCubesHostProps}
          sparkles={{
            maxSize: sparklesMaxSize,
            minSize: sparklesMinSize,
            particleDensity: sparklesParticleDensity,
            speed: sparklesSpeed,
          }}
          gradientAnimation={{
            speed: gradientAnimationSpeed,
            size: gradientAnimationSize,
          }}
          massageLabGradient={{
            opacity: massageLabGradientOpacity,
          }}
          massageLabStars={{
            speed: massageLabStarsSpeed,
            density: massageLabStarsDensity,
            factor: massageLabStarsParallax,
          }}
          massageLabHole={{
            numberOfLines: massageLabHoleLineCount,
            numberOfDiscs: massageLabHoleDiscCount,
          }}
          massageLabLightSpeed={{
            warpSpeed: massageLabLightSpeedWarpSpeed,
            particleCount: massageLabLightSpeedParticleCount,
            intensity: massageLabLightSpeedIntensity,
            radius: massageLabLightSpeedRadius,
            cylinderLength: massageLabLightSpeedCylinderLength,
          }}
          massageLabElectricMist={{
            speed: massageLabElectricMistSpeed,
            detail: massageLabElectricMistDetail,
            distortion: massageLabElectricMistDistortion,
            brightness: massageLabElectricMistBrightness,
          }}
          massageLabAstralFlow={{
            speed: massageLabAstralFlowSpeed,
            flowMin: massageLabAstralFlowFlowMin,
            flowMax: massageLabAstralFlowFlowMax,
          }}
          massageLabDeepSpaceNebula={{
            speed: massageLabDeepSpaceNebulaSpeed,
          }}
          massageLabGridBloom={{
            speed: massageLabGridBloomSpeed,
            gridScale: massageLabGridBloomGridScale,
            rotationSpeed: massageLabGridBloomRotationSpeed,
            fadeFalloff: massageLabGridBloomFadeFalloff,
            distortionAmount: massageLabGridBloomDistortionAmount,
            flowSpeedX: massageLabGridBloomFlowSpeedX,
            flowSpeedY: massageLabGridBloomFlowSpeedY,
          }}
          massageLabChromeFlow={{
            speed: massageLabChromeFlowFlowSpeed,
            timeScale: massageLabChromeFlowTimeScale,
          }}
          massageLabWaveCurrent={{
            waveSpeedX: massageLabWaveCurrentSpeedX,
            waveSpeedY: massageLabWaveCurrentSpeedY,
            waveAmpX: massageLabWaveCurrentAmplitude,
          }}
          massageLabFerrofluid={{
            speed: massageLabFerrofluidSpeed,
            scale: massageLabFerrofluidScale,
            turbulence: massageLabFerrofluidTurbulence,
            fluidity: massageLabFerrofluidFluidity,
            rimWidth: massageLabFerrofluidRimWidth,
            sharpness: massageLabFerrofluidSharpness,
            shimmer: massageLabFerrofluidShimmer,
            glow: massageLabFerrofluidGlow,
            flowDirection: massageLabFerrofluidFlowDirection,
            opacity: massageLabFerrofluidOpacity,
          }}
          massageLabLightfall={{
            speed: massageLabLightfallSpeed,
            streakCount: massageLabLightfallStreakCount,
            streakWidth: massageLabLightfallStreakWidth,
            streakLength: massageLabLightfallStreakLength,
            glow: massageLabLightfallGlow,
            density: massageLabLightfallDensity,
            twinkle: massageLabLightfallTwinkle,
            zoom: massageLabLightfallZoom,
            backgroundGlow: massageLabLightfallBackgroundGlow,
            opacity: massageLabLightfallOpacity,
            mouseInteraction: massageLabLightfallCursorEnabled,
            mouseStrength: massageLabLightfallCursorStrength,
            mouseRadius: massageLabLightfallCursorRadius,
            mouseDampening: massageLabLightfallCursorDampening,
          }}
          massageLabLiquidEther={{
            mouseInteraction: massageLabLiquidEtherCursorEnabled,
            mouseForce: massageLabLiquidEtherMouseForce,
            cursorSize: massageLabLiquidEtherCursorSize,
            isViscous: massageLabLiquidEtherIsViscous,
            viscous: massageLabLiquidEtherViscous,
            iterationsViscous: massageLabLiquidEtherIterationsViscous,
            iterationsPoisson: massageLabLiquidEtherIterationsPoisson,
            dt: massageLabLiquidEtherDt,
            bfecc: massageLabLiquidEtherBfecc,
            resolution: massageLabLiquidEtherResolution,
            isBounce: massageLabLiquidEtherIsBounce,
            autoDemo: massageLabLiquidEtherAutoDemo,
            autoSpeed: massageLabLiquidEtherAutoSpeed,
            autoIntensity: massageLabLiquidEtherAutoIntensity,
            autoResumeDelay: massageLabLiquidEtherAutoResumeDelay,
            autoRampDuration: massageLabLiquidEtherAutoRampDuration,
            opacity: massageLabLiquidEtherOpacity,
          }}
          massageLabPrism={{
            height: massageLabPrismHeight,
            baseWidth: massageLabPrismBaseWidth,
            animationType: massageLabPrismAnimationType,
            glow: massageLabPrismGlow,
            offsetX: massageLabPrismOffsetX,
            offsetY: massageLabPrismOffsetY,
            noise: massageLabPrismNoise,
            transparent: massageLabPrismTransparent,
            scale: massageLabPrismScale,
            hueShift: massageLabPrismHueShift,
            colorFrequency: massageLabPrismColorFrequency,
            hoverStrength: massageLabPrismHoverStrength,
            inertia: massageLabPrismInertia,
            bloom: massageLabPrismBloom,
            timeScale: massageLabPrismTimeScale,
          }}
          massageLabDarkVeil={{
            hueShift: massageLabDarkVeilHueShift,
            noiseIntensity: massageLabDarkVeilNoiseIntensity,
            scanlineIntensity: massageLabDarkVeilScanlineIntensity,
            speed: massageLabDarkVeilSpeed,
            scanlineFrequency: massageLabDarkVeilScanlineFrequency,
            warpAmount: massageLabDarkVeilWarpAmount,
            resolutionScale: massageLabDarkVeilResolutionScale,
          }}
          massageLabLightPillar={{
            intensity: massageLabLightPillarIntensity,
            rotationSpeed: massageLabLightPillarRotationSpeed,
            interactive: massageLabLightPillarInteractive,
            glowAmount: massageLabLightPillarGlowAmount,
            pillarWidth: massageLabLightPillarWidth,
            pillarHeight: massageLabLightPillarHeight,
            noiseIntensity: massageLabLightPillarNoiseIntensity,
            mixBlendMode: massageLabLightPillarBlendMode,
            pillarRotation: massageLabLightPillarRotation,
            quality: massageLabLightPillarQuality,
          }}
          massageLabSilk={{
            speed: massageLabSilkSpeed,
            scale: massageLabSilkScale,
            noiseIntensity: massageLabSilkNoiseIntensity,
            rotation: massageLabSilkRotation,
          }}
          massageLabFloatingLines={{
            enableTop: massageLabFloatingLinesEnableTop,
            enableMiddle: massageLabFloatingLinesEnableMiddle,
            enableBottom: massageLabFloatingLinesEnableBottom,
            topLineCount: massageLabFloatingLinesTopLineCount,
            middleLineCount: massageLabFloatingLinesMiddleLineCount,
            bottomLineCount: massageLabFloatingLinesBottomLineCount,
            topLineDistance: massageLabFloatingLinesTopLineDistance,
            middleLineDistance: massageLabFloatingLinesMiddleLineDistance,
            bottomLineDistance: massageLabFloatingLinesBottomLineDistance,
            topWaveX: massageLabFloatingLinesTopWaveX,
            topWaveY: massageLabFloatingLinesTopWaveY,
            topWaveRotate: massageLabFloatingLinesTopWaveRotate,
            middleWaveX: massageLabFloatingLinesMiddleWaveX,
            middleWaveY: massageLabFloatingLinesMiddleWaveY,
            middleWaveRotate: massageLabFloatingLinesMiddleWaveRotate,
            bottomWaveX: massageLabFloatingLinesBottomWaveX,
            bottomWaveY: massageLabFloatingLinesBottomWaveY,
            bottomWaveRotate: massageLabFloatingLinesBottomWaveRotate,
            animationSpeed: massageLabFloatingLinesAnimationSpeed,
            interactive: massageLabFloatingLinesInteractive,
            bendRadius: massageLabFloatingLinesBendRadius,
            bendStrength: massageLabFloatingLinesBendStrength,
            mouseDamping: massageLabFloatingLinesMouseDamping,
            parallax: massageLabFloatingLinesParallax,
            parallaxStrength: massageLabFloatingLinesParallaxStrength,
            mixBlendMode: massageLabFloatingLinesBlendMode,
          }}
          massageLabSideRays={{
            speed: massageLabSideRaysSpeed,
            intensity: massageLabSideRaysIntensity,
            spread: massageLabSideRaysSpread,
            origin: massageLabSideRaysOrigin,
            tilt: massageLabSideRaysTilt,
            saturation: massageLabSideRaysSaturation,
            blend: massageLabSideRaysBlend,
            falloff: massageLabSideRaysFalloff,
            opacity: massageLabSideRaysOpacity,
          }}
          massageLabLightRays={{
            raysOrigin: massageLabLightRaysOrigin,
            raysSpeed: massageLabLightRaysSpeed,
            lightSpread: massageLabLightRaysSpread,
            rayLength: massageLabLightRaysLength,
            pulsating: massageLabLightRaysPulsating,
            fadeDistance: massageLabLightRaysFadeDistance,
            saturation: massageLabLightRaysSaturation,
            followMouse: massageLabLightRaysFollowMouse,
            mouseInfluence: massageLabLightRaysMouseInfluence,
            noiseAmount: massageLabLightRaysNoiseAmount,
            distortion: massageLabLightRaysDistortion,
          }}
          massageLabPixelBlast={{
            variant: massageLabPixelBlastVariant,
            pixelSize: massageLabPixelBlastPixelSize,
            antialias: massageLabPixelBlastAntialias,
            patternScale: massageLabPixelBlastPatternScale,
            patternDensity: massageLabPixelBlastPatternDensity,
            liquid: massageLabPixelBlastLiquid,
            liquidStrength: massageLabPixelBlastLiquidStrength,
            liquidRadius: massageLabPixelBlastLiquidRadius,
            pixelSizeJitter: massageLabPixelBlastPixelSizeJitter,
            enableRipples: massageLabPixelBlastEnableRipples,
            rippleIntensityScale: massageLabPixelBlastRippleIntensityScale,
            rippleThickness: massageLabPixelBlastRippleThickness,
            rippleSpeed: massageLabPixelBlastRippleSpeed,
            liquidWobbleSpeed: massageLabPixelBlastLiquidWobbleSpeed,
            autoPauseOffscreen: massageLabPixelBlastAutoPauseOffscreen,
            speed: massageLabPixelBlastSpeed,
            transparent: massageLabPixelBlastTransparent,
            edgeFade: massageLabPixelBlastEdgeFade,
            noiseAmount: massageLabPixelBlastNoiseAmount,
          }}
          massageLabColorBends={{
            rotation: massageLabColorBendsRotation,
            speed: massageLabColorBendsSpeed,
            transparent: massageLabColorBendsTransparent,
            autoRotate: massageLabColorBendsAutoRotate,
            scale: massageLabColorBendsScale,
            frequency: massageLabColorBendsFrequency,
            warpStrength: massageLabColorBendsWarpStrength,
            interactive: massageLabColorBendsInteractive,
            mouseInfluence: massageLabColorBendsMouseInfluence,
            parallax: massageLabColorBendsParallax,
            noise: massageLabColorBendsNoise,
            iterations: massageLabColorBendsIterations,
            intensity: massageLabColorBendsIntensity,
            bandWidth: massageLabColorBendsBandWidth,
          }}
          massageLabEvilEye={{
            intensity: massageLabEvilEyeIntensity,
            pupilSize: massageLabEvilEyePupilSize,
            irisWidth: massageLabEvilEyeIrisWidth,
            glowIntensity: massageLabEvilEyeGlowIntensity,
            scale: massageLabEvilEyeScale,
            noiseScale: massageLabEvilEyeNoiseScale,
            pupilFollow: massageLabEvilEyePupilFollow,
            flameSpeed: massageLabEvilEyeFlameSpeed,
            interactive: massageLabEvilEyeInteractive,
          }}
          massageLabLineWaves={{
            speed: massageLabLineWavesSpeed,
            innerLineCount: massageLabLineWavesInnerLineCount,
            outerLineCount: massageLabLineWavesOuterLineCount,
            warpIntensity: massageLabLineWavesWarpIntensity,
            rotation: massageLabLineWavesRotation,
            edgeFadeWidth: massageLabLineWavesEdgeFadeWidth,
            colorCycleSpeed: massageLabLineWavesColorCycleSpeed,
            brightness: massageLabLineWavesBrightness,
            enableMouseInteraction: massageLabLineWavesEnableMouseInteraction,
            mouseInfluence: massageLabLineWavesMouseInfluence,
          }}
          massageLabRadar={{
            speed: massageLabRadarSpeed,
            scale: massageLabRadarScale,
            ringCount: massageLabRadarRingCount,
            spokeCount: massageLabRadarSpokeCount,
            ringThickness: massageLabRadarRingThickness,
            spokeThickness: massageLabRadarSpokeThickness,
            sweepSpeed: massageLabRadarSweepSpeed,
            sweepWidth: massageLabRadarSweepWidth,
            sweepLobes: massageLabRadarSweepLobes,
            falloff: massageLabRadarFalloff,
            brightness: massageLabRadarBrightness,
            enableMouseInteraction: massageLabRadarEnableMouseInteraction,
            mouseInfluence: massageLabRadarMouseInfluence,
          }}
          massageLabSoftAurora={{
            speed: massageLabSoftAuroraSpeed,
            scale: massageLabSoftAuroraScale,
            brightness: massageLabSoftAuroraBrightness,
            noiseFrequency: massageLabSoftAuroraNoiseFrequency,
            noiseAmplitude: massageLabSoftAuroraNoiseAmplitude,
            bandHeight: massageLabSoftAuroraBandHeight,
            bandSpread: massageLabSoftAuroraBandSpread,
            octaveDecay: massageLabSoftAuroraOctaveDecay,
            layerOffset: massageLabSoftAuroraLayerOffset,
            colorSpeed: massageLabSoftAuroraColorSpeed,
            enableMouseInteraction: massageLabSoftAuroraEnableMouseInteraction,
            mouseInfluence: massageLabSoftAuroraMouseInfluence,
          }}
          massageLabPlasma={{
            speed: massageLabPlasmaSpeed,
            direction: massageLabPlasmaDirection,
            scale: massageLabPlasmaScale,
            opacity: massageLabPlasmaOpacity,
            mouseInteractive: massageLabPlasmaMouseInteractive,
          }}
          massageLabPlasmaWave={{
            xOffset: massageLabPlasmaWaveXOffset,
            yOffset: massageLabPlasmaWaveYOffset,
            rotationDeg: massageLabPlasmaWaveRotationDeg,
            focalLength: massageLabPlasmaWaveFocalLength,
            speed1: massageLabPlasmaWaveSpeedOne,
            speed2: massageLabPlasmaWaveSpeedTwo,
            dir2: massageLabPlasmaWaveDirectionTwo,
            bend1: massageLabPlasmaWaveBendOne,
            bend2: massageLabPlasmaWaveBendTwo,
          }}
          massageLabParticles={{
            particleCount: massageLabParticlesCount,
            particleSpread: massageLabParticlesSpread,
            speed: massageLabParticlesSpeed,
            moveParticlesOnHover: massageLabParticlesMoveOnHover,
            particleHoverFactor: massageLabParticlesHoverFactor,
            alphaParticles: massageLabParticlesAlpha,
            particleBaseSize: massageLabParticlesBaseSize,
            sizeRandomness: massageLabParticlesSizeRandomness,
            cameraDistance: massageLabParticlesCameraDistance,
            disableRotation: massageLabParticlesDisableRotation,
            pixelRatio: massageLabParticlesPixelRatio,
          }}
          massageLabGradientBlinds={{
            dpr: massageLabGradientBlindsDpr,
            angle: massageLabGradientBlindsAngle,
            noise: massageLabGradientBlindsNoise,
            blindCount: massageLabGradientBlindsBlindCount,
            blindMinWidth: massageLabGradientBlindsBlindMinWidth,
            mouseDampening: massageLabGradientBlindsMouseDampening,
            mirrorGradient: massageLabGradientBlindsMirror,
            spotlightRadius: massageLabGradientBlindsSpotlightRadius,
            spotlightSoftness: massageLabGradientBlindsSpotlightSoftness,
            spotlightOpacity: massageLabGradientBlindsSpotlightOpacity,
            distortAmount: massageLabGradientBlindsDistort,
            shineDirection: massageLabGradientBlindsShineDirection,
            mixBlendMode: massageLabGradientBlindsBlendMode,
            enableMouseInteraction: massageLabGradientBlindsEnableMouseInteraction,
          }}
          massageLabGrainient={{
            timeSpeed: massageLabGrainientTimeSpeed,
            colorBalance: massageLabGrainientColorBalance,
            warpStrength: massageLabGrainientWarpStrength,
            warpFrequency: massageLabGrainientWarpFrequency,
            warpSpeed: massageLabGrainientWarpSpeed,
            warpAmplitude: massageLabGrainientWarpAmplitude,
            blendAngle: massageLabGrainientBlendAngle,
            blendSoftness: massageLabGrainientBlendSoftness,
            rotationAmount: massageLabGrainientRotationAmount,
            noiseScale: massageLabGrainientNoiseScale,
            grainAmount: massageLabGrainientGrainAmount,
            grainScale: massageLabGrainientGrainScale,
            grainAnimated: massageLabGrainientGrainAnimated,
            contrast: massageLabGrainientContrast,
            gamma: massageLabGrainientGamma,
            saturation: massageLabGrainientSaturation,
            centerX: massageLabGrainientCenterX,
            centerY: massageLabGrainientCenterY,
            zoom: massageLabGrainientZoom,
          }}
          massageLabGridScan={{
            sensitivity: massageLabGridScanSensitivity,
            lineThickness: massageLabGridScanLineThickness,
            scanOpacity: massageLabGridScanScanOpacity,
            gridScale: massageLabGridScanGridScale,
            lineStyle: massageLabGridScanLineStyle,
            lineJitter: massageLabGridScanLineJitter,
            scanDirection: massageLabGridScanDirection,
            noiseIntensity: massageLabGridScanNoiseIntensity,
            bloomOpacity: massageLabGridScanBloomOpacity,
            scanGlow: massageLabGridScanScanGlow,
            scanSoftness: massageLabGridScanScanSoftness,
            scanPhaseTaper: massageLabGridScanPhaseTaper,
            scanDuration: massageLabGridScanScanDuration,
            scanDelay: massageLabGridScanScanDelay,
            enablePointerInteraction: massageLabGridScanEnablePointerInteraction,
            scanOnClick: massageLabGridScanScanOnClick,
          }}
          massageLabBeams={{
            beamWidth: massageLabBeamsBeamWidth,
            beamHeight: massageLabBeamsBeamHeight,
            beamNumber: massageLabBeamsBeamNumber,
            speed: massageLabBeamsSpeed,
            noiseIntensity: massageLabBeamsNoiseIntensity,
            scale: massageLabBeamsScale,
            rotation: massageLabBeamsRotation,
          }}
          massageLabPixelSnow={{
            flakeSize: massageLabPixelSnowFlakeSize,
            minFlakeSize: massageLabPixelSnowMinFlakeSize,
            pixelResolution: massageLabPixelSnowPixelResolution,
            speed: massageLabPixelSnowSpeed,
            depthFade: massageLabPixelSnowDepthFade,
            farPlane: massageLabPixelSnowFarPlane,
            brightness: massageLabPixelSnowBrightness,
            gamma: massageLabPixelSnowGamma,
            density: massageLabPixelSnowDensity,
            variant: massageLabPixelSnowVariant,
            direction: massageLabPixelSnowDirection,
          }}
          massageLabLightning={{
            xOffset: massageLabLightningXOffset,
            speed: massageLabLightningSpeed,
            intensity: massageLabLightningIntensity,
            size: massageLabLightningSize,
          }}
          massageLabPrismaticBurst={{
            intensity: massageLabPrismaticBurstIntensity,
            speed: massageLabPrismaticBurstSpeed,
            animationType: massageLabPrismaticBurstAnimationType,
            distort: massageLabPrismaticBurstDistort,
            offsetX: massageLabPrismaticBurstOffsetX,
            offsetY: massageLabPrismaticBurstOffsetY,
            hoverDampness: massageLabPrismaticBurstHoverDampness,
            rayCount: massageLabPrismaticBurstRayCount,
            mixBlendMode: massageLabPrismaticBurstMixBlendMode,
          }}
          massageLabGalaxy={{
            focalX: massageLabGalaxyFocalX,
            focalY: massageLabGalaxyFocalY,
            rotationDeg: massageLabGalaxyRotationDeg,
            starSpeed: massageLabGalaxyStarSpeed,
            density: massageLabGalaxyDensity,
            hueShift: massageLabGalaxyHueShift,
            speed: massageLabGalaxySpeed,
            mouseInteraction: massageLabGalaxyMouseInteraction,
            glowIntensity: massageLabGalaxyGlowIntensity,
            saturation: massageLabGalaxySaturation,
            mouseRepulsion: massageLabGalaxyMouseRepulsion,
            repulsionStrength: massageLabGalaxyRepulsionStrength,
            twinkleIntensity: massageLabGalaxyTwinkleIntensity,
            rotationSpeed: massageLabGalaxyRotationSpeed,
            autoCenterRepulsion: massageLabGalaxyAutoCenterRepulsion,
            transparent: massageLabGalaxyTransparent,
          }}
          massageLabDither={{
            waveSpeed: massageLabDitherWaveSpeed,
            waveFrequency: massageLabDitherWaveFrequency,
            waveAmplitude: massageLabDitherWaveAmplitude,
            colorNum: massageLabDitherColorNum,
            pixelSize: massageLabDitherPixelSize,
            mouseInteraction: massageLabDitherMouseInteraction,
            mouseRadius: massageLabDitherMouseRadius,
          }}
          massageLabFaultyTerminal={{
            scale: massageLabFaultyTerminalScale,
            gridMulX: massageLabFaultyTerminalGridMulX,
            gridMulY: massageLabFaultyTerminalGridMulY,
            digitSize: massageLabFaultyTerminalDigitSize,
            timeScale: massageLabFaultyTerminalTimeScale,
            scanlineIntensity: massageLabFaultyTerminalScanlineIntensity,
            glitchAmount: massageLabFaultyTerminalGlitchAmount,
            flickerAmount: massageLabFaultyTerminalFlickerAmount,
            noiseAmp: massageLabFaultyTerminalNoiseAmp,
            chromaticAberration: massageLabFaultyTerminalChromaticAberration,
            dither: massageLabFaultyTerminalDither,
            curvature: massageLabFaultyTerminalCurvature,
            mouseReact: massageLabFaultyTerminalMouseReact,
            mouseStrength: massageLabFaultyTerminalMouseStrength,
            pageLoadAnimation: massageLabFaultyTerminalPageLoadAnimation,
            brightness: massageLabFaultyTerminalBrightness,
          }}
          massageLabRippleGrid={{
            rippleIntensity: massageLabRippleGridRippleIntensity,
            gridSize: massageLabRippleGridGridSize,
            gridThickness: massageLabRippleGridGridThickness,
            fadeDistance: massageLabRippleGridFadeDistance,
            vignetteStrength: massageLabRippleGridVignetteStrength,
            glowIntensity: massageLabRippleGridGlowIntensity,
            opacity: massageLabRippleGridOpacity,
            gridRotation: massageLabRippleGridGridRotation,
            mouseInteraction: massageLabRippleGridMouseInteraction,
            mouseInteractionRadius: massageLabRippleGridMouseInteractionRadius,
          }}
          massageLabDotField={{
            dotRadius: massageLabDotFieldDotRadius,
            dotSpacing: massageLabDotFieldDotSpacing,
            cursorRadius: massageLabDotFieldCursorRadius,
            cursorForce: massageLabDotFieldCursorForce,
            bulgeOnly: massageLabDotFieldBulgeOnly,
            bulgeStrength: massageLabDotFieldBulgeStrength,
            glowRadius: massageLabDotFieldGlowRadius,
            sparkle: massageLabDotFieldSparkle,
            waveAmplitude: massageLabDotFieldWaveAmplitude,
            cursorInteraction: massageLabDotFieldCursorInteraction,
          }}
          massageLabDotGrid={{
            dotSize: massageLabDotGridDotSize,
            gap: massageLabDotGridGap,
            proximity: massageLabDotGridProximity,
            speedTrigger: massageLabDotGridSpeedTrigger,
            shockRadius: massageLabDotGridShockRadius,
            shockStrength: massageLabDotGridShockStrength,
            maxSpeed: massageLabDotGridMaxSpeed,
            resistance: massageLabDotGridResistance,
            returnDuration: massageLabDotGridReturnDuration,
            cursorInteraction: massageLabDotGridCursorInteraction,
            simulateCursorInteraction: massageLabDotGridSimulateCursorInteraction,
            simulationSpeed: massageLabDotGridSimulationSpeed,
            clickShock: massageLabDotGridClickShock,
          }}
          massageLabThreads={{
            amplitude: massageLabThreadsAmplitude,
            distance: massageLabThreadsDistance,
            enableMouseInteraction: massageLabThreadsEnableMouseInteraction,
          }}
          massageLabIridescence={{
            speed: massageLabIridescenceSpeed,
            amplitude: massageLabIridescenceAmplitude,
            mouseReact: massageLabIridescenceMouseReact,
          }}
          massageLabWaves={{
            transparentBackground: massageLabWavesTransparentBackground,
            waveSpeedX: massageLabWavesSpeedX,
            waveSpeedY: massageLabWavesSpeedY,
            waveAmpX: massageLabWavesAmplitudeX,
            waveAmpY: massageLabWavesAmplitudeY,
            xGap: massageLabWavesGapX,
            yGap: massageLabWavesGapY,
            friction: massageLabWavesFriction,
            tension: massageLabWavesTension,
            maxCursorMove: massageLabWavesMaxCursorMove,
            cursorInteraction: massageLabWavesCursorInteraction,
          }}
          massageLabGridDistortion={{
            grid: massageLabGridDistortionGrid,
            mouse: massageLabGridDistortionMouse,
            strength: massageLabGridDistortionStrength,
            relaxation: massageLabGridDistortionRelaxation,
            cursorInteraction: massageLabGridDistortionCursorInteraction,
            simulateCursorInteraction: massageLabGridDistortionSimulateCursorInteraction,
            simulationSpeed: massageLabGridDistortionSimulationSpeed,
          }}
          massageLabOrb={{
            hoverIntensity: massageLabOrbHoverIntensity,
            rotateOnHover: massageLabOrbRotateOnHover,
            forceHoverState: massageLabOrbForceHoverState,
            cursorInteraction: massageLabOrbCursorInteraction,
          }}
          massageLabLetterGlitch={{
            glitchSpeed: massageLabLetterGlitchGlitchSpeed,
            centerVignette: massageLabLetterGlitchCenterVignette,
            outerVignette: massageLabLetterGlitchOuterVignette,
            smooth: massageLabLetterGlitchSmooth,
            characters: massageLabLetterGlitchCharacters,
          }}
          massageLabGridMotion={{
            maxMoveAmount: massageLabGridMotionMaxMoveAmount,
            baseDuration: massageLabGridMotionBaseDuration,
            cursorInteraction: massageLabGridMotionCursorInteraction,
            mantras: massageLabGridMotionMantras,
          }}
          massageLabShapeGrid={{
            direction: massageLabShapeGridDirection,
            speed: massageLabShapeGridSpeed,
            squareSize: massageLabShapeGridSquareSize,
            shape: massageLabShapeGridShape,
            hoverTrailAmount: massageLabShapeGridHoverTrailAmount,
            cursorInteraction: massageLabShapeGridCursorInteraction,
          }}
          massageLabLiquidChrome={{
            speed: massageLabLiquidChromeSpeed,
            amplitude: massageLabLiquidChromeAmplitude,
            frequencyX: massageLabLiquidChromeFrequencyX,
            frequencyY: massageLabLiquidChromeFrequencyY,
            interactive: massageLabLiquidChromeInteractive,
          }}
          massageLabBalatro={{
            spinRotation: massageLabBalatroSpinRotation,
            spinSpeed: massageLabBalatroSpinSpeed,
            offsetX: massageLabBalatroOffsetX,
            offsetY: massageLabBalatroOffsetY,
            contrast: massageLabBalatroContrast,
            lighting: massageLabBalatroLighting,
            spinAmount: massageLabBalatroSpinAmount,
            pixelFilter: massageLabBalatroPixelFilter,
            spinEase: massageLabBalatroSpinEase,
            isRotate: massageLabBalatroIsRotate,
            mouseInteraction: massageLabBalatroMouseInteraction,
          }}
          massageLabNovatrix={{
            speed: massageLabNovatrixSpeed,
            amplitude: massageLabNovatrixAmplitude,
          }}
          massageLabMatrixRain={{
            speed: massageLabMatrixRainSpeed,
            fontSize: massageLabMatrixRainFontSize,
          }}
          massageLabPhotonBeam={{
            lineCount: massageLabPhotonBeamLineCount,
            spreadHeight: massageLabPhotonBeamSpreadHeight,
            spreadDepth: massageLabPhotonBeamSpreadDepth,
            curveLength: massageLabPhotonBeamCurveLength,
            straightLength: massageLabPhotonBeamStraightLength,
            curvePower: massageLabPhotonBeamCurvePower,
            waveSpeed: massageLabPhotonBeamWaveSpeed,
            waveHeight: massageLabPhotonBeamWaveHeight,
            lineOpacity: massageLabPhotonBeamLineOpacity,
            signalCount: massageLabPhotonBeamSignalCount,
            speedGlobal: massageLabPhotonBeamSpeedGlobal,
            trailLength: massageLabPhotonBeamTrailLength,
            bloomStrength: massageLabPhotonBeamBloomStrength,
            bloomRadius: massageLabPhotonBeamBloomRadius,
          }}
          massageLab3DGlobe={{
            viewStyle: massageLab3DGlobeViewStyle,
            graphicMapSamples: massageLab3DGlobeGraphicMapSamples,
            autoRotateSpeed: massageLab3DGlobeAutoRotateSpeed,
            reverseSpin: massageLab3DGlobeReverseSpin,
            globeScale: massageLab3DGlobeScale,
            bumpScale: massageLab3DGlobeBumpScale,
            ambientIntensity: massageLab3DGlobeAmbientIntensity,
            pointLightIntensity: massageLab3DGlobePointLightIntensity,
            lightingMode: massageLab3DGlobeLightingMode,
            enablePan: massageLab3DGlobeEnablePan,
            panX: massageLab3DGlobePanX,
            panY: massageLab3DGlobePanY,
            showTilt: massageLab3DGlobeShowTilt,
            showAtmosphere: massageLab3DGlobeShowAtmosphere,
            atmosphereIntensity: massageLab3DGlobeAtmosphereIntensity,
            atmosphereBlur: massageLab3DGlobeAtmosphereBlur,
            showWireframe: massageLab3DGlobeShowWireframe,
            markerEnabled: massageLab3DGlobeMarkerEnabled,
            markerLat: massageLab3DGlobeMarkerLat,
            markerLng: massageLab3DGlobeMarkerLng,
            markerLabel: massageLab3DGlobeMarkerLabel,
            markerIcon: massageLab3DGlobeMarkerIcon,
            markerSize: massageLab3DGlobeMarkerSize,
          }}
          massageLabRetroGrid={{
            angle: massageLabRetroGridAngle,
            cellSize: massageLabRetroGridCellSize,
            opacity: massageLabRetroGridOpacity,
          }}
          massageLabAerialRays={{
            count: massageLabAerialRaysCount,
            blur: massageLabAerialRaysBlur,
            speed: massageLabAerialRaysSpeed,
            length: massageLabAerialRaysLength,
            opacity: massageLabAerialRaysOpacity,
          }}
          massageLabSynthesis={{
            speed: massageLabSynthesisSpeed,
            complexity: massageLabSynthesisComplexity,
            scale: massageLabSynthesisScale,
            distortion: massageLabSynthesisDistortion,
            glowIntensity: massageLabSynthesisGlowIntensity,
            flowFrequency: massageLabSynthesisFlowFrequency,
          }}
          massageLabAurora={{
            speed: massageLabAuroraSpeed,
            intensity: massageLabAuroraIntensity,
            blur: massageLabAuroraBlur,
            reach: massageLabAuroraReach,
          }}
          massageLabDottedGlow={{
            speed: massageLabDottedGlowSpeed,
            dotSize: massageLabDottedGlowDotSize,
            dotSpacing: massageLabDottedGlowDotSpacing,
            opacity: massageLabDottedGlowOpacity,
            glowStrength: massageLabDottedGlowGlowStrength,
          }}
          massageLabBubble={{
            speed: massageLabBubbleSpeed,
            intensity: massageLabBubbleIntensity,
            size: massageLabBubbleSize,
            blur: massageLabBubbleBlur,
            blendStrength: massageLabBubbleBlendStrength,
          }}
          massageLabBackgroundBeams={{
            speed: massageLabBackgroundBeamsSpeed,
            intensity: massageLabBackgroundBeamsIntensity,
            beamWidth: massageLabBackgroundBeamsBeamWidth,
            glowStrength: massageLabBackgroundBeamsGlowStrength,
          }}
          massageLabCollisionBeams={{
            speed: massageLabCollisionBeamsSpeed,
            intensity: massageLabCollisionBeamsIntensity,
            beamWidth: massageLabCollisionBeamsBeamWidth,
            burstSize: massageLabCollisionBeamsBurstSize,
          }}
          massageLabGlowingStars={{
            speed: massageLabGlowingStarsSpeed,
            intensity: massageLabGlowingStarsIntensity,
            activeStars: massageLabGlowingStarsActiveStars,
            starSize: massageLabGlowingStarsStarSize,
            glowStrength: massageLabGlowingStarsGlowStrength,
          }}
          massageLabMeteors={{
            speed: massageLabMeteorsSpeed,
            intensity: massageLabMeteorsIntensity,
            count: massageLabMeteorsCount,
            size: massageLabMeteorsSize,
            tailLength: massageLabMeteorsTailLength,
          }}
          backgroundLines={{
            duration: backgroundLinesDuration,
            intensity: backgroundLinesIntensity,
            count: backgroundLinesCount,
            lineWidth: backgroundLinesWidth,
            glowStrength: backgroundLinesGlowStrength,
          }}
          shootingStars={{
            starDensity: shootingStarsDensity,
            twinkle: shootingStarsTwinkle,
            twinkleSpeed: shootingStarsTwinkleSpeed,
            shootingStarSpeed: shootingStarsShootingSpeed,
            shootingStarFrequency: shootingStarsFrequency,
          }}
          canvasRevealDots={{
            dotSize: canvasRevealDotsDotSize,
            dotSpacing: canvasRevealDotsDotSpacing,
            opacity: canvasRevealDotsOpacity,
            animationSpeed: canvasRevealDotsAnimationSpeed,
            showGradient: canvasRevealDotsShowGradient,
          }}
          spotlight={{
            opacity: spotlightOpacity,
            width: spotlightWidth,
            height: spotlightHeight,
            smallWidth: spotlightSmallWidth,
            translateY: spotlightTranslateY,
            duration: spotlightDuration,
            xOffset: spotlightXOffset,
          }}
          lamp={{
            glowOpacity: lampGlowOpacity,
            beamWidth: lampBeamWidth,
            glowWidth: lampGlowWidth,
            verticalOffset: lampVerticalOffset,
            pulseSpeed: lampPulseSpeed,
          }}
          vortex={{
            baseHue: vortexBaseHue,
            particleCount: vortexParticleCount,
            rangeY: vortexRangeY,
            baseSpeed: vortexBaseSpeed,
            rangeSpeed: vortexRangeSpeed,
            baseRadius: vortexBaseRadius,
            rangeRadius: vortexRangeRadius,
          }}
          wavy={{
            waveWidth: wavyWaveWidth,
            blur: wavyBlur,
            speed: wavySpeed,
            waveOpacity: wavyWaveOpacity,
          }}
          auroraBars={{
            barCount: auroraBarsBarCount,
            speed: auroraBarsSpeed,
            blur: auroraBarsBlur,
            gap: auroraBarsGap,
            maxHeightRatio: auroraBarsMaxHeightRatio,
            minHeightRatio: auroraBarsMinHeightRatio,
          }}
          pixelLiquid={{
            pixelSize: pixelLiquidPixelSize,
            detail: pixelLiquidDetail,
            motionSpeed: pixelLiquidMotionSpeed,
          }}
          tileGrid={{
            tileSize: tileGridTileSize,
            jointSize: tileGridJointSize,
            changeFrequency: tileGridChangeFrequency,
            activePercent: tileGridActivePercent,
            opacity: tileGridOpacity,
          }}
          hexGrid={{
            hexSize: hexGridHexSize,
            jointSize: hexGridJointSize,
            changeFrequency: hexGridChangeFrequency,
            activePercent: hexGridActivePercent,
            opacity: hexGridOpacity,
          }}
          testId="chimer-premium-background"
        />
      )}

      {shouldRenderTimerDisplay && (
        <button
          type="button"
          className={`${styles.displayButton} ${isTimerPrimary ? styles.primaryDisplay : styles.secondaryDisplay} ${isTimerPrimary && !hasTimerSeconds ? styles.timerModeCompactTimer : ""} ${isTimerPrimary && clockForwardGlowEnabled ? styles.primaryDisplayForwardGlowEnabled : ""} ${isTimerPrimary && clockForwardGlowEnabled && activePanel === "clock" ? styles.primaryDisplayForwardGlowDockOpen : ""} ${styles.timerDisplay} ${timerSwapClass}`}
          onClick={() => {
            triggerHapticFeedback(hapticsEnabled)
            ;(isTimerPrimary ? handlePauseControl : () => handlePrimarySwitch("timer"))()
          }}
          disabled={isTimerPrimary && isComplete}
          ref={isTimerPrimary ? primaryDisplayRef : undefined}
          style={isTimerPrimary ? primaryDisplayStyle : undefined}
          aria-label={isTimerPrimary ? (isComplete ? "Session complete" : `${primaryActionLabel} from center display`) : "Show timer in center"}
          aria-live={isTimerPrimary ? "polite" : undefined}
          data-testid="running-timer-clock"
          data-immersive-primary-display={isTimerPrimary ? "true" : undefined}
          data-immersive-secondary-display={!isTimerPrimary ? "true" : undefined}
        >
          <span ref={isTimerPrimary ? protectedDisplayRef : undefined} className={styles.protectedDisplay} data-protected-display={isTimerPrimary ? "true" : undefined}>
            {renderDisplayEffectLayers("timer", isTimerPrimary)}
          </span>
        </button>
      )}

      {mode.showClock ? (
        <button
          type="button"
          className={`${styles.displayButton} ${isCurrentTimePrimary ? styles.primaryDisplay : styles.secondaryDisplay} ${isCurrentTimePrimary && !isClockMode ? styles.timerModeClockPrimary : ""} ${isCurrentTimePrimary && clockForwardGlowEnabled ? styles.primaryDisplayForwardGlowEnabled : ""} ${isCurrentTimePrimary && clockForwardGlowEnabled && activePanel === "clock" ? styles.primaryDisplayForwardGlowDockOpen : ""} ${styles.currentTimeDisplay} ${currentTimeSwapClass}`}
          onClick={() => {
            triggerHapticFeedback(hapticsEnabled)
            ;(isCurrentTimePrimary ? (isClockMode ? revealControls : handlePauseControl) : () => handlePrimarySwitch("currentTime"))()
          }}
          disabled={isCurrentTimePrimary && isComplete}
          ref={isCurrentTimePrimary ? primaryDisplayRef : undefined}
          data-testid="running-current-time"
          data-immersive-primary-display={isCurrentTimePrimary ? "true" : undefined}
          data-immersive-secondary-display={!isCurrentTimePrimary ? "true" : undefined}
          aria-label={isCurrentTimePrimary ? (isClockMode ? "Reveal clock controls" : isComplete ? "Session complete" : `${primaryActionLabel} from center display`) : "Show current time in center"}
          style={isCurrentTimePrimary ? primaryDisplayStyle : undefined}
        >
          <span ref={isCurrentTimePrimary ? protectedDisplayRef : undefined} className={styles.protectedDisplay} data-protected-display={isCurrentTimePrimary ? "true" : undefined}>
            {renderDisplayEffectLayers("currentTime", isCurrentTimePrimary)}
          </span>
        </button>
      ) : null}

      <div className={chromeClassName}>
        <button
          className={`${styles.control} ${styles.closeButton} ${styles.tactileButton}`}
          onClick={() => {
            triggerHapticFeedback(hapticsEnabled)
            if (visualDraft?.dirty) {
              setPendingVisualIntent({
                type: "navigate",
                href: null,
                historyDelta: null,
                replace: false,
                restoreFocusTarget: getConnectedVisualFocusTarget(document.activeElement) as HTMLElement | null,
              })
            } else {
              mode.onClose()
            }
          }}
          aria-label={mode.context === "musicVisualizer" ? "Minimize visualizer" : isClockMode ? "Close clock" : "End timer"}
          data-chimer-control="true"
        >
          <X className="h-5 w-5" />
        </button>

        <button
          className={`${styles.control} ${styles.fullscreenButton} ${styles.tactileButton}`}
          onClick={() => {
            triggerHapticFeedback(hapticsEnabled)
            handleFullscreenControl()
          }}
          aria-label="Toggle fullscreen"
          data-chimer-control="true"
        >
          {isFullscreen ? <Minimize2 className="h-5 w-5" /> : <Maximize2 className="h-5 w-5" />}
        </button>

        <ImmersivePanelShell
          activePanel={activePanel}
          onActivePanelChange={handleActivePanelChange}
          onRequestActivePanelChange={handlePanelChangeRequest}
          modalInterlockActive={Boolean(pendingVisualIntent)}
          protectedDisplayRef={protectedDisplayRef}
          hapticsEnabled={hapticsEnabled}
          chromeVisibility={controlState}
          toolbarButtonClassName={`${styles.control} ${styles.tactileButton} ${styles.immersiveToolbarControl}`}
          toolbarButtonActiveClassName={styles.immersiveToolbarControlActive}
          visualHintMessage={visualHintMessage}
          backgroundUnavailableMessage={mode.unavailableBackgroundMessage}
          backgroundCompatibility={mode.context === "clock" && isClockMode ? <ClockAndroidCompatibilityGuide /> : null}
          backgroundHeaderContent={
            <div className={styles.backgroundCategoryRow} role="group" aria-label="Background visual filters">
              {creditStatus ? (
                <span className={styles.settingsPill} role="status" aria-live="polite">
                  {creditStatus}
                </span>
              ) : null}
              {BACKGROUND_VISUAL_FILTERS.map((category) => (
                <button
                  key={category.value}
                  type="button"
                  className={`${styles.backgroundCategoryButton} ${styles.tactileButton} ${backgroundCategoryFilter === category.value ? styles.backgroundCategoryButtonActive : ""}`}
                  onClick={() => {
                    triggerHapticFeedback(hapticsEnabled)
                    handleBackgroundFilterChange(category.value)
                  }}
                  aria-pressed={backgroundCategoryFilter === category.value}
                >
                  {category.label}
                </button>
              ))}
            </div>
          }
          clockHeaderAction={mode.canToggleClock ? <Switch className={styles.immersiveHeaderSwitch} checked={mode.showClock} size="compact" aria-label={`Show clock: ${mode.showClock ? "On" : "Off"}`} hapticsEnabled={hapticsEnabled} onCheckedChange={(value) => mode.onShowClockChange?.(value)} /> : null}
          clockHeaderCenterAction={
            <div className={styles.immersiveClockHeaderControls}>
              <div className={styles.immersiveHeaderColorControl}>
                <span>Color</span>
                <ColorPickerSwatch label="Clock color" value={resolvedClockModeFontColor} fallback={DEFAULT_CLOCK_MODE_FONT_COLOR} onChange={(nextColor) => handleSettingsChange({ clockModeFontColor: nextColor })} className={styles.colorSwatchPicker} buttonClassName={styles.immersiveHeaderColorSwatchButton} />
              </div>
              <div className={styles.immersiveClockHeaderToggle}>
                <span>Show seconds</span>
                <Switch checked={showCurrentTimeSeconds} size="compact" aria-label={`Show seconds: ${showCurrentTimeSeconds ? "On" : "Off"}`} hapticsEnabled={hapticsEnabled} onCheckedChange={(value) => handleSettingsChange({ showCurrentTimeSeconds: value })} />
              </div>
            </div>
          }
          visualHeaderTitle="Visual background"
          visualHeaderAction={<Switch className={styles.immersiveHeaderSwitch} checked={movingBackgroundEnabled} size="compact" aria-label={`Background animation: ${movingBackgroundEnabled ? "On" : "Off"}`} title={movingBackgroundEnabled ? "Pause background animation" : "Resume background animation"} hapticsEnabled={hapticsEnabled} onCheckedChange={(value) => handleSettingsChange({ movingBackgroundEnabled: value })} />}
          visualHeaderCenterAction={
            <div className={styles.immersiveVisualHeaderControls}>
              {isClockMode ? (
                <div className={`${styles.immersiveHeaderColorControl} ${styles.immersiveVisualHeaderColorControl}`}>
                  <span>Clock color</span>
                  <ColorPickerSwatch label="Clock color" value={resolvedClockModeFontColor} fallback={DEFAULT_CLOCK_MODE_FONT_COLOR} onChange={(nextColor) => handleSettingsChange({ clockModeFontColor: nextColor })} className={styles.colorSwatchPicker} buttonClassName={styles.immersiveHeaderColorSwatchButton} />
                </div>
              ) : null}
              <div className={styles.visualHeaderDraftActions} role="group" aria-label="Visual draft actions">
                <Button type="button" size="compact" variant="ghost" aria-label="Undo" title="Undo" data-chimer-control="true" disabled={!visualDraft?.undoStack.length} hapticsEnabled={hapticsEnabled} onClick={() => dispatchVisualDraft({ type: "undo" })}>
                  <Undo2 aria-hidden="true" />
                  <span className={styles.visualHeaderDraftButtonLabel}>Undo</span>
                </Button>
                <Button type="button" size="compact" variant="ghost" aria-label="Redo" title="Redo" data-chimer-control="true" disabled={!visualDraft?.redoStack.length} hapticsEnabled={hapticsEnabled} onClick={() => dispatchVisualDraft({ type: "redo" })}>
                  <Redo2 aria-hidden="true" />
                  <span className={styles.visualHeaderDraftButtonLabel}>Redo</span>
                </Button>
                <Button type="button" size="compact" variant="destructive" aria-label="Cancel" title="Cancel changes" data-chimer-control="true" disabled={!visualDraft?.dirty} hapticsEnabled={hapticsEnabled} onClick={() => dispatchVisualDraft({ type: "cancel" })}>
                  <X aria-hidden="true" />
                  <span className={styles.visualHeaderDraftButtonLabel}>Cancel</span>
                </Button>
                <Button type="button" size="compact" variant="success" aria-label="Apply" title="Apply changes" data-chimer-control="true" disabled={!visualDraft?.dirty} hapticsEnabled={hapticsEnabled} onClick={commitVisualDraft}>
                  <Check aria-hidden="true" />
                  <span className={styles.visualHeaderDraftButtonLabel}>Apply</span>
                </Button>
              </div>
            </div>
          }
          clockContent={
            <div className={`${styles.settingsTabContent} ${styles.immersiveSettingsTabContent}`}>
              {mode.canToggleClock && !mode.showClock ? (
                <div className={styles.settingsNotice} role="status">
                  Clock is hidden. The selected background continues without a time display.
                </div>
              ) : null}
              <div className={styles.clockCompactRow}>
                <label className={styles.clockCompactField}>
                  <span>Font</span>
                  <select
                    value={clockFontFamily}
                    onChange={(event) =>
                      handleSettingsChange({
                        clockFontFamily: event.target.value as ChimerSettings["clockFontFamily"],
                      })
                    }
                    aria-label="Font"
                  >
                    <option value="digital">Digital</option>
                    <option value="mono">Mono</option>
                    <option value="sans">Sans</option>
                    <option value="serif">Serif</option>
                  </select>
                </label>

                <div className={styles.clockCompactField}>
                  <span>Time format</span>
                  <div className={`${styles.formatToggle} ml-time-format-choice`} aria-label="Time format" data-active-format={timeFormat}>
                    <button
                      type="button"
                      className={`${styles.formatOption} ${styles.tactileButton} ml-time-format-option ${timeFormat === "12h" ? styles.formatOptionActive : ""}`}
                      aria-pressed={timeFormat === "12h"}
                      onClick={() => {
                        triggerHapticFeedback(hapticsEnabled)
                        handleSettingsChange({ timeFormat: "12h" })
                      }}
                    >
                      12h
                    </button>
                    <button
                      type="button"
                      className={`${styles.formatOption} ${styles.tactileButton} ml-time-format-option ${timeFormat === "24h" ? styles.formatOptionActive : ""}`}
                      aria-pressed={timeFormat === "24h"}
                      onClick={() => {
                        triggerHapticFeedback(hapticsEnabled)
                        handleSettingsChange({ timeFormat: "24h" })
                      }}
                    >
                      24h
                    </button>
                  </div>
                </div>
              </div>

              <div className={styles.settingsSection}>
                <div className={styles.settingsSectionHeader}>
                  <span>Clock text</span>
                  <span className={styles.settingsPill}>Display tuning</span>
                </div>

                {!isClockMode && <StyledToggleControl label="Show timer seconds" checked={resolvedShowTimerSeconds} valueLabel={resolvedShowTimerSeconds ? "On" : "Off"} hapticsEnabled={hapticsEnabled} onCheckedChange={(value) => handleSettingsChange({ showTimerSeconds: value })} />}

                {!isClockMode ? <StyledRangeControl label="Font size" value={effectiveFontSize} min={MIN_FONT_SIZE} max={effectiveMaxFontSize} step={FONT_SIZE_STEP} displayValue={`${Math.round(effectiveFontSize)}vw`} hapticsEnabled={hapticsEnabled} onChange={handleFontSizeRangeChange} /> : null}

                {!isClockMode ? (
                  <div className={styles.clockControlGrid}>
                    <div className={styles.colorRow}>
                      <span>Timer color</span>
                      <ColorPickerInput value={primaryFontColor} onValueChange={(nextColor) => handleSettingsChange({ primaryFontColor: nextColor })} label="Timer color" />
                    </div>
                    <div className={styles.colorRow}>
                      <span>Secondary color</span>
                      <ColorPickerInput
                        value={secondaryFontColor}
                        onValueChange={(nextColor) =>
                          handleSettingsChange({
                            secondaryFontColor: nextColor,
                          })
                        }
                        label="Secondary display color"
                      />
                    </div>
                  </div>
                ) : null}

                <div className={styles.controlGroup}>
                  <StyledToggleControl label="Clock stroke" checked={clockStrokeEnabled} valueLabel={clockStrokeEnabled ? "On" : "Off"} hapticsEnabled={hapticsEnabled} className={styles.controlGroupToggle} onCheckedChange={(value) => handleSettingsChange({ clockStrokeEnabled: value })} />
                  {clockStrokeEnabled ? (
                    <div className={styles.controlGroupBody}>
                      <div className={styles.clockControlGrid}>
                        <div className={styles.colorRow}>
                          <span>Stroke color</span>
                          <ColorPickerInput
                            value={clockStrokeColor}
                            onValueChange={(nextColor) =>
                              handleSettingsChange({
                                clockStrokeColor: nextColor,
                              })
                            }
                            label="Clock stroke color"
                          />
                        </div>
                        <StyledRangeControl label="Stroke width" value={clockStrokeWidth} min={0} max={3} step={0.25} displayValue={`${clockStrokeWidth.toFixed(2)}px`} hapticsEnabled={hapticsEnabled} onChange={(value) => handleSettingsChange({ clockStrokeWidth: value })} />
                      </div>
                    </div>
                  ) : null}
                </div>

                <div className={styles.controlGroup}>
                  <StyledToggleControl label="Clock drop shadow" checked={clockShadowEnabled} valueLabel={clockShadowEnabled ? "On" : "Off"} hapticsEnabled={hapticsEnabled} className={styles.controlGroupToggle} onCheckedChange={(value) => handleSettingsChange({ clockShadowEnabled: value })} />
                  {clockShadowEnabled ? (
                    <div className={styles.controlGroupBody}>
                      <div className={styles.clockControlGrid}>
                        <div className={styles.colorRow}>
                          <span>Shadow color</span>
                          <ColorPickerInput
                            value={clockShadowColor}
                            onValueChange={(nextColor) =>
                              handleSettingsChange({
                                clockShadowColor: nextColor,
                              })
                            }
                            label="Clock shadow color"
                          />
                        </div>
                        <StyledRangeControl label="Shadow strength" value={clockShadowStrength} min={0} max={1} step={0.05} displayValue={`${Math.round(clockShadowStrength * 100)}%`} hapticsEnabled={hapticsEnabled} onChange={(value) => handleSettingsChange({ clockShadowStrength: value })} />
                        <StyledRangeControl
                          label="Shadow direction"
                          value={clockShadowDirection}
                          min={0}
                          max={360}
                          step={1}
                          displayValue={`${Math.round(clockShadowDirection)}°`}
                          hapticsEnabled={hapticsEnabled}
                          onChange={(value) =>
                            handleSettingsChange({
                              clockShadowDirection: value,
                            })
                          }
                        />
                        <StyledRangeControl label="Shadow distance" value={clockShadowDistance} min={0} max={32} step={1} displayValue={`${Math.round(clockShadowDistance)}px`} hapticsEnabled={hapticsEnabled} onChange={(value) => handleSettingsChange({ clockShadowDistance: value })} />
                        <StyledRangeControl label="Shadow feather" value={clockShadowFeather} min={0} max={32} step={1} displayValue={`${Math.round(clockShadowFeather)}px`} hapticsEnabled={hapticsEnabled} onChange={(value) => handleSettingsChange({ clockShadowFeather: value })} />
                      </div>
                    </div>
                  ) : null}
                </div>

                <div className={styles.controlGroup}>
                  <StyledToggleControl label="Clock outer glow" checked={clockGlowEnabled} valueLabel={clockGlowEnabled ? "On" : "Off"} hapticsEnabled={hapticsEnabled} className={styles.controlGroupToggle} onCheckedChange={(value) => handleSettingsChange({ clockGlowEnabled: value })} />
                  {clockGlowEnabled ? (
                    <div className={styles.controlGroupBody}>
                      <div className={styles.clockControlGrid}>
                        <div className={styles.colorRow}>
                          <span>Glow color</span>
                          <ColorPickerInput
                            value={clockGlowColor}
                            onValueChange={(nextColor) =>
                              handleSettingsChange({
                                clockGlowColor: nextColor,
                              })
                            }
                            label="Clock outer glow color"
                          />
                        </div>
                        <StyledRangeControl label="Glow strength" value={clockGlowStrength} min={0} max={1} step={0.05} displayValue={`${Math.round(clockGlowStrength * 100)}%`} hapticsEnabled={hapticsEnabled} onChange={(value) => handleSettingsChange({ clockGlowStrength: value })} />
                      </div>
                    </div>
                  ) : null}
                </div>
              </div>

              <div className={styles.settingsSection}>
                <div className={styles.controlGroup}>
                  <StyledToggleControl label="Display rotation" checked={clockRotationEnabled} valueLabel={clockRotationEnabled ? "On" : "Off"} hapticsEnabled={hapticsEnabled} className={styles.controlGroupToggle} disabled={mode.canToggleClock && !mode.showClock} onCheckedChange={(value) => handleSettingsChange({ clockRotationEnabled: value })} />
                  {clockRotationEnabled ? (
                    <div className={styles.controlGroupBody}>
                      <div className={styles.clockControlGrid}>
                        <StyledRangeControl label="Rotation range" value={clockRotationRange} min={2} max={20} step={1} displayValue={`±${Math.round(clockRotationRange)}°`} disabled={mode.canToggleClock && !mode.showClock} hapticsEnabled={hapticsEnabled} onChange={(value) => handleSettingsChange({ clockRotationRange: value })} />
                        <StyledRangeControl
                          label="Rotation cycle"
                          value={clockRotationDuration}
                          min={10}
                          max={120}
                          step={5}
                          displayValue={`${Math.round(clockRotationDuration)}s`}
                          disabled={mode.canToggleClock && !mode.showClock}
                          hapticsEnabled={hapticsEnabled}
                          onChange={(value) =>
                            handleSettingsChange({
                              clockRotationDuration: value,
                            })
                          }
                        />
                      </div>
                    </div>
                  ) : null}
                </div>
                <div className={styles.controlGroup}>
                  <StyledToggleControl label="Forward glow" checked={clockForwardGlowEnabled} valueLabel={clockForwardGlowEnabled ? "On" : "Off"} hapticsEnabled={hapticsEnabled} className={styles.controlGroupToggle} disabled={mode.canToggleClock && !mode.showClock} onCheckedChange={(value) => handleSettingsChange({ clockForwardGlowEnabled: value })} />
                  {clockForwardGlowEnabled ? (
                    <div className={styles.controlGroupBody}>
                      <div className={styles.clockControlGrid}>
                        {/* Keep renderer-scale settings intact while presenting each slider as a normalized percentage. */}
                        <StyledRangeControl
                          label="Glow intensity"
                          value={clockForwardGlowStrength}
                          min={0}
                          max={1}
                          step={0.05}
                          displayValue={`${Math.round(clockForwardGlowStrength * 100)}%`}
                          disabled={mode.canToggleClock && !mode.showClock}
                          hapticsEnabled={hapticsEnabled}
                          onChange={(value) =>
                            handleSettingsChange({
                              clockForwardGlowStrength: value,
                            })
                          }
                        />
                        <StyledRangeControl
                          label="Projection length"
                          value={clockForwardGlowLength}
                          min={0.5}
                          max={4}
                          step={0.05}
                          displayValue={`${Math.round((clockForwardGlowLength / 4) * 100)}%`}
                          disabled={mode.canToggleClock && !mode.showClock}
                          hapticsEnabled={hapticsEnabled}
                          onChange={(value) =>
                            handleSettingsChange({
                              clockForwardGlowLength: value,
                            })
                          }
                        />
                        <StyledRangeControl
                          label="Glow blur"
                          value={clockForwardGlowBlur}
                          min={0}
                          max={64}
                          step={2}
                          displayValue={`${Math.round((clockForwardGlowBlur / 64) * 100)}%`}
                          disabled={mode.canToggleClock && !mode.showClock}
                          hapticsEnabled={hapticsEnabled}
                          onChange={(value) =>
                            handleSettingsChange({
                              clockForwardGlowBlur: value,
                            })
                          }
                        />
                      </div>
                    </div>
                  ) : null}
                </div>
              </div>

              {!isClockMode && (
                <div className={styles.settingsSection}>
                  <div className={styles.settingsSectionHeader}>
                    <span>Timer tools</span>
                  </div>
                  {canEditActiveTimer ? (
                    <>
                      <div className={styles.settingsSection}>
                        <div className={styles.settingsSectionHeader}>
                          <span>Remaining time</span>
                          <span className={styles.settingsPill}>Active only</span>
                        </div>
                        <div className={styles.quickAdjustGrid} aria-label="Adjust remaining time">
                          <button
                            type="button"
                            className={styles.tactileButton}
                            onClick={() => {
                              triggerHapticFeedback(hapticsEnabled)
                              handleActiveRemainingStep(-5)
                            }}
                          >
                            -5m
                          </button>
                          <button
                            type="button"
                            className={styles.tactileButton}
                            onClick={() => {
                              triggerHapticFeedback(hapticsEnabled)
                              handleActiveRemainingStep(-1)
                            }}
                          >
                            -1m
                          </button>
                          <button
                            type="button"
                            className={styles.tactileButton}
                            onClick={() => {
                              triggerHapticFeedback(hapticsEnabled)
                              handleActiveRemainingStep(1)
                            }}
                          >
                            +1m
                          </button>
                          <button
                            type="button"
                            className={styles.tactileButton}
                            onClick={() => {
                              triggerHapticFeedback(hapticsEnabled)
                              handleActiveRemainingStep(5)
                            }}
                          >
                            +5m
                          </button>
                        </div>
                        <div className={styles.exactTimeGrid}>
                          <label className={styles.numberField}>
                            <span>Hours</span>
                            <input type="text" inputMode="numeric" pattern="[0-9]*" value={activeRemainingHours} onChange={(event) => handleActiveRemainingHoursChange(event.target.value)} aria-label="Exact remaining hours" />
                          </label>
                          <label className={styles.numberField}>
                            <span>Minutes</span>
                            <input type="text" inputMode="numeric" pattern="[0-9]*" value={activeRemainingMinutes} onChange={(event) => handleActiveRemainingMinutesChange(event.target.value)} aria-label="Exact remaining minutes" />
                          </label>
                        </div>
                      </div>

                      <div className={styles.settingsSection}>
                        <div className={styles.settingsSectionHeader}>
                          <span>Chime interval</span>
                          <span className={styles.settingsPill}>Active only</span>
                        </div>
                        <label className={styles.numberField}>
                          <span>Minutes between chimes</span>
                          <input type="text" inputMode="numeric" pattern="[0-9]*" value={activeIntervalMinutes ?? ""} onChange={(event) => handleActiveIntervalChange(event.target.value)} aria-label="Active chime interval minutes" />
                        </label>
                      </div>
                    </>
                  ) : (
                    <div className={styles.settingsEmptyState}>{isComplete ? "Session complete. Active timer changes are disabled." : "Start or pause a timer to adjust it here."}</div>
                  )}
                </div>
              )}
            </div>
          }
          visualContent={
            <div className={`${styles.settingsTabContent} ${styles.immersiveSettingsTabContent}`}>
              {mode.wakeLockMessage ? (
                <div className={styles.settingsNotice} role="status">
                  {mode.wakeLockMessage}
                </div>
              ) : null}

              {mode.storageStatus !== "available" ? (
                <div className={styles.settingsNotice} role="status">
                  {mode.storageError ?? (mode.storageStatus === "loading" ? "Loading device visualizer preferences…" : mode.storageStatus === "unsupported-version" ? "This device has visualizer preferences from a newer app version. Your saved value was left unchanged." : "Device visualizer preferences are unavailable. Changes remain active for this visit.")}
                </div>
              ) : null}

              {!isClockMode && mode.context === "chimer" ? (
                <div className={styles.switchRow}>
                  <StyledToggleControl label="Keep timer screen awake" checked={keepTimerScreenAwake} valueLabel={keepTimerScreenAwake ? "On" : "Off"} hapticsEnabled={hapticsEnabled} onCheckedChange={(value) => handleSettingsChange({ keepTimerScreenAwake: value })} />
                </div>
              ) : null}

              {mode.context === "musicVisualizer" && mode.musicDefaultActions?.signedIn ? (
                <div className={styles.settingsSection}>
                  <div className={styles.settingsSectionHeader}>
                    <span>Visualizer default</span>
                    <span className={styles.settingsPill}>{mode.musicDefaultActions.currentIsDefault ? "Current default" : "Device choice"}</span>
                  </div>
                  <div className={styles.musicDefaultActions}>
                    {!mode.musicDefaultActions.currentIsDefault ? (
                      <Button type="button" variant="secondary" onClick={() => void mode.musicDefaultActions?.onSetDefault()} disabled={mode.musicDefaultActions.accountStatus === "saving" || mode.selectedBackgroundId === null}>
                        Set as visualizer default
                      </Button>
                    ) : null}
                    <Button type="button" variant="ghost" onClick={mode.musicDefaultActions.onRestoreDefault} disabled={mode.musicDefaultActions.accountStatus === "saving"}>
                      Restore account default
                    </Button>
                  </div>
                  {mode.musicDefaultActions.accountStatus === "saving" ? (
                    <div className={styles.settingsNotice} role="status">
                      Saving visualizer default…
                    </div>
                  ) : null}
                  {mode.musicDefaultActions.accountStatus === "error" ? (
                    <div className={styles.settingsNotice} role="status">
                      <span>{mode.musicDefaultActions.accountError ?? "Visualizer account sync failed."}</span>
                      <Button type="button" variant="ghost" onClick={() => void mode.musicDefaultActions?.onRetry()}>
                        Retry
                      </Button>
                    </div>
                  ) : null}
                </div>
              ) : null}

              {currentVisualEditorSnapshot && selectedPaletteAdapter ? (
                <>
                  <BackgroundPaletteEditor
                    palette={currentVisualEditorSnapshot.palette}
                    adapter={selectedPaletteAdapter}
                    mapping={currentVisualEditorSnapshot.mapping}
                    canCustomize={canCustomizeSelectedBackground}
                    backgroundName={visualEditorBackgroundDefinition.label}
                    onPaletteChange={(palette) =>
                      dispatchVisualDraft({
                        type: "replace",
                        snapshot: { ...currentVisualEditorSnapshot, palette },
                      })
                    }
                    onMappingChange={(mapping) =>
                      dispatchVisualDraft({
                        type: "replace",
                        snapshot: { ...currentVisualEditorSnapshot, mapping },
                      })
                    }
                    customControlsAfterSwatches={
                      visualEditorBackgroundId === "massage-lab-dark-veil" ? (
                        <DarkVeilHueShiftControl
                          value={Number(
                            currentVisualEditorSnapshot.properties.massageLabDarkVeilHueShift
                              ?? massageLabDarkVeilHueShift,
                          )}
                          disabled={!canCustomizeSelectedBackground}
                          onChange={(value) => handleSettingsChange({ massageLabDarkVeilHueShift: value })}
                        />
                      ) : visualEditorBackgroundId === "massage-lab-vortex" ? (
                        <VortexParticleHueControl
                          value={Number(
                            currentVisualEditorSnapshot.properties.vortexBaseHue
                              ?? vortexBaseHue,
                          )}
                          disabled={!canCustomizeSelectedBackground}
                          onChange={(value) => handleSettingsChange({ vortexBaseHue: value })}
                        />
                      ) : null
                    }
                  />
                  <div className={styles.visualDraftSecondaryAction}>
                    <Button
                      type="button"
                      variant="ghost"
                      data-chimer-control="true"
                      disabled={!canCustomizeSelectedBackground || currentVisualEditorSnapshot.palette.mode === "source"}
                      onClick={() =>
                        dispatchVisualDraft({
                          type: "reset-colors",
                          palette: {
                            ...currentVisualEditorSnapshot.palette,
                            mode: "source",
                          },
                        })
                      }
                    >
                      Use source colors
                    </Button>
                  </div>
                  <BackgroundColorPresetManager presets={currentVisualEditorSnapshot.colorPresets} currentPalette={currentVisualEditorSnapshot.palette as never} disabled={!canCustomizeSelectedBackground} saveDisabled={currentVisualEditorSnapshot.palette.mode === "source"} onDraftAction={(action: BackgroundPresetDraftAction) => dispatchVisualDraft(action)} />

                  <div className={styles.settingsSection}>
                    <div className={styles.settingsSectionHeader}>
                      <span>Selected Background Properties</span>
                      <span className={styles.settingsPill}>Visual tuning</span>
                    </div>
                    {/* The open Visual draft intentionally hides the legacy display-color
                        rows for every background; these editors own the visible Track 4B
                        properties and receive the same access disable decision directly. */}
                    {visualEditorBackgroundId === "static-gradient" ? (
                      <StaticGradientControls
                        value={visualEditorStaticGradientOptions}
                        disabled={!canCustomizeSelectedBackground}
                        onChange={(patch) => handleSettingsChange(
                          toStaticGradientChimerSettingsPatch(patch),
                        )}
                      />
                    ) : visualEditorBackgroundId === "massage-lab-dna" ? (
                      <DnaBackgroundControls
                        value={visualEditorDnaOptions}
                        disabled={!canCustomizeSelectedBackground}
                        onChange={(patch) => handleSettingsChange(toDnaChimerSettingsPatch(patch))}
                      />
                    ) : visualEditorBackgroundId === "massage-lab-twisted-cubes" ? (
                      <TwistedCubesBackgroundControls
                        value={visualEditorTwistedCubesOptions}
                        disabled={!canCustomizeSelectedBackground}
                        onChange={(patch) => handleSettingsChange(toTwistedCubesChimerSettingsPatch(patch))}
                      />
                    ) : renderBackgroundControls(visualEditorBackgroundDefinition)}
                    <div className={styles.visualDraftSecondaryAction}>
                      <Button
                        type="button"
                        variant="ghost"
                        data-chimer-control="true"
                        disabled={!canCustomizeSelectedBackground}
                        onClick={() =>
                          dispatchVisualDraft({
                            type: "reset-properties",
                            properties: selectedPaletteAdapter.sourceVisualProperties,
                            mapping: normalizeBackgroundColorMapping({}, selectedPaletteAdapter),
                          })
                        }
                      >
                        Reset visual properties
                      </Button>
                    </div>
                  </div>
                  <BackgroundVisualPresetManager presets={currentVisualEditorSnapshot.visualPresets as never} currentProperties={currentVisualEditorSnapshot.properties} currentMapping={currentVisualEditorSnapshot.mapping} backgroundName={visualEditorBackgroundDefinition.label} defaultPresetId={currentVisualEditorSnapshot.defaultVisualPresetId} roleLabels={selectedRoleLabels} disabled={!canCustomizeSelectedBackground} onDraftAction={(action: BackgroundPresetDraftAction) => dispatchVisualDraft(action)} />

                  <div className={styles.visualDraftStatusRow}>
                    <span className={styles.visualDraftStatus} role="status" aria-live="polite" aria-atomic="true">
                      {getVisualDraftStatusText({
                        dirty: Boolean(visualDraft?.dirty),
                        storageStatus: mode.storageStatus,
                        syncStatus: backgroundPreferenceSyncStatus,
                      })}
                    </span>
                    {!visualDraft?.dirty
                      && mode.storageStatus === "available"
                      && backgroundPreferenceSyncStatus === "stale" ? (
                      <Button type="button" size="compact" variant="cta" data-chimer-control="true" onClick={onRetryBackgroundVisualPreferences}>
                        Retry sync
                      </Button>
                    ) : null}
                  </div>

                </>
              ) : null}
            </div>
          }
          backgroundContent={
            <div className={`${styles.settingsTabContent} ${styles.backgroundSettingsTabContent}`}>
              {hasVisibleBackgrounds ? (
                <BackgroundCarousel
                  key={`${mode.context}:${backgroundCategoryFilter}`}
                  options={visibleBackgroundOptions}
                  selectedId={movingBackgroundEnabled ? backgroundId : null}
                  access={effectiveBackgroundAccess}
                  savedIds={savedBackgroundIds}
                  active={activePanel === "background" && !clockTrialVisible}
                  compareLiveClockPicker={compareLiveClockPicker && mode.context === "clock" && isClockMode}
                  respectSystemReducedMotion={mode.context === "clock" && isClockMode}
                  livePreviewCovered={Boolean(acquisition)}
                  onNavigate={() => triggerHapticFeedback(hapticsEnabled)}
                  onSelect={(nextBackgroundId) => {
                    triggerHapticFeedback(hapticsEnabled)
                    handleBackgroundSelection(nextBackgroundId)
                  }}
                  onLockedSelect={(background) => {
                    triggerHapticFeedback(hapticsEnabled)
                    setAcquisition({ background, mode: "locked" })
                  }}
                  onKeepPermanently={(background) => {
                    triggerHapticFeedback(hapticsEnabled)
                    setAcquisition({ background, mode: "keep-permanently" })
                  }}
                  onToggleSaved={(nextBackgroundId) => {
                    triggerHapticFeedback(hapticsEnabled)
                    handleBackgroundSavedToggle(nextBackgroundId)
                  }}
                />
              ) : (
                <div className={styles.settingsEmptyState}>No backgrounds match this filter.</div>
              )}
            </div>
          }
        />
        <BackgroundAcquisitionDialog
          background={acquisition?.background ?? null}
          mode={acquisition?.mode ?? "locked"}
          open={Boolean(acquisition)}
          onClockTrialEnd={mode.context === "clock" && isClockMode ? endClockTrial : undefined}
          clockTrialEligible={mode.context === "clock" && isClockMode && acquisition?.mode === "locked"
            && !userCanUseBackground(acquisition.background, effectiveBackgroundAccess)}
          onOpenChange={(open) => {
            if (!open) setAcquisition(null)
          }}
          onAcquired={(background) => {
            setAcquisition(null)
            handleBackgroundSelection(background.id, [background.id])
          }}
        />
        <VisualDraftNavigationGuard dirty={Boolean(visualDraft?.dirty)} blocked={pendingVisualIntent?.type === "navigate"} onNavigateAttempt={handleVisualNavigationAttempt} />
        <UnsavedVisualChangesDialog open={Boolean(pendingVisualIntent)} backgroundName={visualEditorBackgroundDefinition.label} restoreFocusTarget={pendingVisualIntent?.restoreFocusTarget ?? null} onApply={() => resolvePendingVisualIntent("apply")} onDiscard={() => resolvePendingVisualIntent("discard")} onKeepEditing={() => resolvePendingVisualIntent("keep")} />

        <div className={styles.bottomControls}>
          <div className={styles.bottomButtonRow}>
            <button
              className={`${styles.fontButton} ${styles.decreaseFontButton}`}
              onClick={() => {
                triggerHapticFeedback(hapticsEnabled)
                handleFontSizeChange("decrease")
              }}
              disabled={!canDecreaseFontSize}
              aria-label="Decrease timer size"
              data-chimer-control="true"
            >
              <Minus className="h-5 w-5" />
            </button>
            {!isComplete && !isClockMode && (
              <button
                className={`${styles.control} ${styles.pauseButton}`}
                onClick={() => {
                  triggerHapticFeedback(hapticsEnabled)
                  handlePauseControl()
                }}
                aria-label={isPaused ? "Resume timer" : "Pause timer"}
                data-chimer-control="true"
              >
                {isPaused ? <Play className="h-5 w-5" /> : <Pause className="h-5 w-5" />}
              </button>
            )}
            <button
              className={`${styles.fontButton} ${styles.increaseFontButton}`}
              onClick={() => {
                triggerHapticFeedback(hapticsEnabled)
                handleFontSizeChange("increase")
              }}
              disabled={!canIncreaseFontSize}
              aria-label="Increase timer size"
              data-chimer-control="true"
            >
              <Plus className="h-5 w-5" />
            </button>
          </div>
          {!isClockMode && <div className={styles.status}>{statusText}</div>}
        </div>
      </div>
    </section>
    </ClockBackgroundTrialFaceContext.Provider>
  )
}
