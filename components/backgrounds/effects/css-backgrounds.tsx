"use client"

import type { SignalCometsClockProfile } from "./signal-comets-webgl"
import { type CSSProperties, useEffect, useId, useLayoutEffect, useMemo, useRef, useState } from "react"
import { MovingBackground } from "@/components/moving-background"
import { shouldAnimateAmbientBackground } from "@/lib/motion-preferences"
import {
  buildStaticGradientCss,
  getStaticGradientBackgroundOptionsFromChimerSettings,
  STATIC_GRADIENT_SOURCE_COLORS,
} from "@/lib/static-gradient-background"
import { cn } from "@/lib/utils"
import styles from "@/components/backgrounds/BackgroundHost.module.css"
import type { DescentCanvasGlow, DescentCompositor, DescentCompositorMode } from "./descent-compositor"
import type { DescentWireScene } from "./descent-instanced-wire"
import type { DottedGlowClockBatch } from "./dotted-glow-clock-batch"
import { resolveCanvasRevealDotTwinkle } from "./canvas-reveal-dots-motion"
import { observeCanvasFirstFrame } from "./observe-canvas-first-frame"
import {
  ROAMING_SWEEP_BASE_ATTRIBUTES,
  ROAMING_SWEEP_STOPS,
  ROAMING_SWEEP_STROKE_OPACITY,
  ROAMING_SWEEP_TRACKS,
  getRoamingSweepTiming,
  mountRoamingSweepCanvas,
} from "./roaming-sweep-canvas"

export interface StaticGradientOptions {
  type?: "linear" | "radial"
  colorCount?: number
  angle?: number
  centerX?: number
  centerY?: number
  radialShape?: "circle" | "ellipse"
  radialSize?: "closest-side" | "farthest-side" | "closest-corner" | "farthest-corner"
  stopPositions?: readonly number[]
  /** Palette-resolved colors ordered from the first through seventh stop. */
  colors?: readonly string[]
}

export interface MassageLabDnaOptions {
  /** Integer strand count, 7-81. */
  strandCount: number
  /** Presentation-only base-letter visibility. */
  showBaseLetters: boolean
  /** Persisted node-cycle source speed, 0.006-0.12 (shown as 0.1x-2x). */
  nodeMotionSpeed: number
  /** Whether the whole strand composition rotates. */
  strandRotationEnabled: boolean
  /** Persisted rotation source speed, 0.002-0.04 (shown as 0.1x-2x). */
  strandRotationSpeed: number
  /** Direction of whole-strand rotation. */
  strandRotationDirection: "clockwise" | "counterclockwise"
  /** Composition angle in degrees, -180 to 180. */
  strandAngle: number
  /** Render scale factor, 0.005-0.5 (shown as 1%-100%). */
  scale: number
  /** Horizontal position offset percent, -35 to 35. */
  positionX: number
  /** Vertical position offset percent, -35 to 35. */
  positionY: number
  /** Additional centered distance between strands in vmin, 0-2. */
  strandSpacing: number
  /** Node diameter relative to the authored size, 25%-200%. */
  nodeSize: number
  /** Connector width percent, 60-100. */
  connectorWidth: number
  /** Connector thickness percent, 10-60. */
  connectorThickness: number
  /** Outline thickness in vmin, 0-1.5. */
  outlineThickness: number
  backgroundColor: string
  /** Resolved nucleotide-role colors in Adenine, Thymine, Guanine, Cytosine order. */
  nodeRoleColors: readonly [string, string, string, string]
  connectorColor: string
  outlineColor: string
}

export interface MassageLabTwistedCubesOptions {
  /** Integer wireframe-layer count, 6-30. */
  layerCount: number
  /** Cube-cycle speed multiplier, 0.01-3. */
  rotationSpeed: number
  /** Per-layer animation stagger in seconds, 0-0.3. */
  layerStagger: number
  /** X-axis view angle in degrees, -80 to 80. */
  viewAngleX: number
  /** Y-axis view angle in degrees, -80 to 80. */
  viewAngleY: number
  /** Render scale factor, 0.1-1.2. */
  scale: number
  /** Horizontal position offset percent, -35 to 35. */
  positionX: number
  /** Vertical position offset percent, -35 to 35. */
  positionY: number
  /** Distance between adjacent layers in vmin, 10-70. */
  layerDepthSpacing: number
  /** Count-relative opacity falloff ratio, 0-0.95. */
  opacityFalloff: number
  /** Edge thickness factor multiplied by 50vmin, 0.0025-0.02. */
  outlineThickness: number
  /** Source HSL interpolation or palette-resolved six-anchor interpolation. */
  paletteMode: "source" | "resolved"
  backgroundColor: string
  /** Wireframe outline anchors ordered by source hue from 180deg through 340deg. */
  outlineAnchors: readonly [string, string, string, string, string, string]
}

/** Host-supplied options before the adapter completes palette-resolved fields. */
export type MassageLabDnaHostOptions = Omit<
  MassageLabDnaOptions,
  "backgroundColor" | "nodeRoleColors" | "connectorColor" | "outlineColor"
> & Partial<Pick<
  MassageLabDnaOptions,
  "backgroundColor" | "nodeRoleColors" | "connectorColor" | "outlineColor"
>>

export type MassageLabTwistedCubesHostOptions = Omit<
  MassageLabTwistedCubesOptions,
  "paletteMode" | "backgroundColor" | "outlineAnchors"
> & Partial<Pick<
  MassageLabTwistedCubesOptions,
  "paletteMode" | "backgroundColor" | "outlineAnchors"
>>

/**
 * Host-owned renderer lifecycle seam for duplicate-underlay suppression.
 * `true` is reported only after a completed frame; initialization failure,
 * teardown, and context loss report `false` so the Host restores its fallback.
 */
export interface BackgroundRendererLifecycleProps {
  onRenderReadyChange?: (ready: boolean) => void
  /** A fullscreen trial follows OS reduced motion even when the Clock owns ambient motion. */
  respectSystemReducedMotionInTrial?: boolean
  /** Narrow development-only failure seam supplied by guarded review fixtures. */
  forceContextFailureForReview?: boolean
  /** Clock hosts opt the shared Roaming Sweep effect into the measured Canvas renderer. */
  enableRoamingSweepCanvas?: boolean
}

export interface BackgroundEffectProps extends BackgroundRendererLifecycleProps {
  /** Clock opts into Canvas for Equalizer after resolving the selected effect’s access. */
  equalizerClockCanvas?: boolean
  /** Clock opts into WebGL rays after resolving Starlight access. */
  starlightClockWebGL?: boolean
  /** Reports terminal failure when installed Starlight loses both renderers. */
  onStarlightClockFailure?: () => void
  /** Allows installed Home Clock to batch Shimmer at the measured stock landscape profile. */
  dottedGlowClockWebGL?: boolean
  /** Reports an installed Shimmer GPU failure when its visible Canvas fallback is also lost. */
  onDottedGlowClockFailure?: () => void
  /** Clock can opt into the authored-default Bubbles GPU comparison. */
  bubblesClockWebGL?: boolean
  /** Allows the calibrated demanding profile in the ordinary website fullscreen Clock. */
  bubblesClockViewportTile?: boolean
  /** Allows the measured split Hex Grid cache in ordinary website fullscreen Clock. */
  hexGridClockRaster?: boolean
  /** Allows the measured stock DNA Canvas in the ordinary website fullscreen Clock. */
  dnaClockCanvas?: boolean
  /** Allows the measured stock Constellations atlas in the ordinary website Clock. */
  constellationClockPackedAtlas?: boolean
  /** Native Home Clock passes its saved Motion Off preference to Constellations. */
  installedConstellationsClock?: boolean
  onInstalledConstellationsFailure?: () => void
  /** Native bridge eligibility for the measured stock Constellations profile. */
  installedConstellationsFullscreen?: boolean
  /** Allows the measured Note 8 WebView to use bounded star geometry on its shared Clock canvas. */
  installedConstellationsScatter?: boolean
  /** Allows the measured stock Kaleidoscope Rays shader in ordinary website fullscreen Clock. */
  prismaticBurstClockStockShader?: boolean
  /** The ordinary Clock may pace the measured demanding Previous Tools WebView profile. */
  prismaticBurstClockDemandingShader?: boolean
  prismaticBurstNote8Screen?: boolean
  note8ClockGlyphsReady?: boolean
  onNote8ClockGlyphPreparation?: (prepare: boolean) => void
  /** Present only for the measured installed host and saved palette, including its windowed state. */
  installedPrismaticBurstFullscreen?: boolean
  /** Reports terminal setup failure for installed Kaleidoscope Rays. */
  onInstalledPrismaticBurstFailure?: () => void
  /** Cadence for stock 24-hour Seconds Off in the measured installed Note 8 Clock. */
  note8TwentyFourHourPacing?: boolean
  /** Exact Note 8 native fullscreen profile verified by the Android Clock bridge. */
  installedConvergenceFullscreen?: boolean
  /** Optional Clock-only Descent composition after normal rendering is available. */
  descentClockCompositor?: DescentCompositorMode
  /** Lets the packaged Clock fall back when neither Descent renderer can paint. */
  onDescentClockFailure?: () => void
  /** Installed Descent must still match these dimensions when it acquires WebGL. */
  descentClockCompositorViewport?: { width: number; height: number; dpr: number; query: string }
  /** Allows the online Clock to use the measured authored Arc Currant band atlas. */
  floatingLinesClockAtlas?: "fullscreen" | "trial"
  /** An owned Clock host may opt into one measured Signal Comets profile. */
  signalCometsClockWebGL?: SignalCometsClockProfile
  /** Allows the ray cache only in the calibrated installed fullscreen Clock. */
  skybreakClockRaster?: boolean
  reduceMotion?: boolean
  compactViewport?: boolean
  /** Full-canvas color supplied by the Solid Color palette adapter. */
  solidColor?: string
  /** Host geometry is completed with the selected adapter's resolved stop colors. */
  staticGradient?: StaticGradientOptions
  /** Host input is completed with the selected adapter's resolved role colors. */
  massageLabDna?: MassageLabDnaHostOptions
  /** Host input is completed with the selected adapter's resolved role colors. */
  massageLabTwistedCubes?: MassageLabTwistedCubesHostOptions
  className?: string
  mainColor?: string
  orbColor?: string
  /** Only the measured packaged decorative Clock can enable the stock Fireflies cap. */
  installedFirefliesFullRefresh?: boolean
  installedFirefliesNote8Stock?: boolean
  sparkles?: SparklesBackgroundOptions
  gradientAnimation?: GradientAnimationOptions
  massageLabGradient?: MassageLabGradientOptions
  massageLabHole?: MassageLabHoleOptions
  massageLabStars?: MassageLabStarsOptions
  massageLabLightSpeed?: MassageLabLightSpeedOptions
  massageLabElectricMist?: MassageLabElectricMistOptions
  massageLabAstralFlow?: MassageLabAstralFlowOptions
  massageLabDeepSpaceNebula?: MassageLabDeepSpaceNebulaOptions
  massageLabGridBloom?: MassageLabGridBloomOptions
  massageLabChromeFlow?: MassageLabChromeFlowOptions
  massageLabWaveCurrent?: MassageLabWaveCurrentOptions
  massageLabSynthesis?: MassageLabSynthesisOptions
  massageLabFerrofluid?: MassageLabFerrofluidOptions
  massageLabLightfall?: MassageLabLightfallOptions
  massageLabLiquidEther?: MassageLabLiquidEtherOptions
  massageLabPrism?: MassageLabPrismOptions
  massageLabDarkVeil?: MassageLabDarkVeilOptions
  massageLabLightPillar?: MassageLabLightPillarOptions
  massageLabSilk?: MassageLabSilkOptions
  massageLabFloatingLines?: MassageLabFloatingLinesOptions
  massageLabSideRays?: MassageLabSideRaysOptions
  massageLabLightRays?: MassageLabLightRaysOptions
  massageLabPixelBlast?: MassageLabPixelBlastOptions
  massageLabColorBends?: MassageLabColorBendsOptions
  massageLabEvilEye?: MassageLabEvilEyeOptions
  massageLabLineWaves?: MassageLabLineWavesOptions
  massageLabRadar?: MassageLabRadarOptions
  massageLabSoftAurora?: MassageLabSoftAuroraOptions
  massageLabPlasma?: MassageLabPlasmaOptions
  massageLabPlasmaWave?: MassageLabPlasmaWaveOptions
  massageLabParticles?: MassageLabParticlesOptions
  massageLabGradientBlinds?: MassageLabGradientBlindsOptions
  massageLabGrainient?: MassageLabGrainientOptions
  massageLabGridScan?: MassageLabGridScanOptions
  massageLabBeams?: MassageLabBeamsOptions
  massageLabPixelSnow?: MassageLabPixelSnowOptions
  massageLabLightning?: MassageLabLightningOptions
  massageLabPrismaticBurst?: MassageLabPrismaticBurstOptions
  massageLabGalaxy?: MassageLabGalaxyOptions
  massageLabDither?: MassageLabDitherOptions
  massageLabFaultyTerminal?: MassageLabFaultyTerminalOptions
  massageLabRippleGrid?: MassageLabRippleGridOptions
  massageLabDotField?: MassageLabDotFieldOptions
  massageLabDotGrid?: MassageLabDotGridOptions
  massageLabThreads?: MassageLabThreadsOptions
  massageLabIridescence?: MassageLabIridescenceOptions
  massageLabWaves?: MassageLabWavesOptions
  massageLabGridDistortion?: MassageLabGridDistortionOptions
  massageLabOrb?: MassageLabOrbOptions
  massageLabLetterGlitch?: MassageLabLetterGlitchOptions
  massageLabGridMotion?: MassageLabGridMotionOptions
  massageLabShapeGrid?: MassageLabShapeGridOptions
  massageLabLiquidChrome?: MassageLabLiquidChromeOptions
  massageLabBalatro?: MassageLabBalatroOptions
  massageLabNovatrix?: MassageLabNovatrixOptions
  massageLabMatrixRain?: MassageLabMatrixRainOptions
  massageLabPhotonBeam?: MassageLabPhotonBeamOptions
  massageLabRetroGrid?: MassageLabRetroGridOptions
  massageLabAerialRays?: MassageLabAerialRaysOptions
  massageLabAurora?: MassageLabAuroraOptions
  massageLabDottedGlow?: MassageLabDottedGlowOptions
  massageLabBubble?: MassageLabBubbleOptions
  massageLabBackgroundBeams?: MassageLabBackgroundBeamsOptions
  massageLabCollisionBeams?: MassageLabCollisionBeamsOptions
  massageLabGlowingStars?: MassageLabGlowingStarsOptions
  massageLabMeteors?: MassageLabMeteorsOptions
  massageLab3DGlobe?: MassageLab3DGlobeOptions
  backgroundLines?: BackgroundLinesOptions
  shootingStars?: ShootingStarsBackgroundOptions
  canvasRevealDots?: CanvasRevealDotsOptions
  spotlight?: SpotlightNewOptions
  lamp?: LampSectionOptions
  vortex?: VortexBackgroundOptions
  wavy?: WavyBackgroundOptions
  /** Allows a packaged Clock profile to test the actual Canvas coverage before optional GPU drawing. */
  simulationClockCellPass?: boolean
  pixelLiquid?: PixelLiquidOptions
  tileGrid?: TileGridOptions
  hexGrid?: HexGridOptions
  auroraBars?: AuroraBarsOptions
}

/**
 * Compile-time ledger for the CSS/DOM adapter family. Palette application is
 * kept outside React, while this map makes every named renderer destination
 * resolve to the same prop contract consumed by the actual effect component.
 */
export interface CssDomPaletteEffectPropsById {
  "solid-color": Pick<BackgroundEffectProps, "solidColor">
  "static-gradient": Pick<BackgroundEffectProps, "staticGradient">
  "massage-lab-moving-gradient": Pick<BackgroundEffectProps, "className" | "mainColor" | "orbColor">
  "massage-lab-aerial-rays": Pick<BackgroundEffectProps, "massageLabAerialRays">
  "massage-lab-aurora": Pick<BackgroundEffectProps, "massageLabAurora">
  "massage-lab-bubble": Pick<BackgroundEffectProps, "massageLabBubble">
  "massage-lab-background-beams": Pick<BackgroundEffectProps, "massageLabBackgroundBeams">
  "massage-lab-background-lines": Pick<BackgroundEffectProps, "backgroundLines">
  "massage-lab-collision-beams": Pick<BackgroundEffectProps, "massageLabCollisionBeams">
  "massage-lab-glowing-stars": Pick<BackgroundEffectProps, "massageLabGlowingStars">
  "massage-lab-meteors": Pick<BackgroundEffectProps, "massageLabMeteors">
  "massage-lab-grid-motion": Pick<BackgroundEffectProps, "massageLabGridMotion">
  "massage-lab-gradient-animation": Pick<BackgroundEffectProps, "gradientAnimation">
  "massage-lab-shooting-stars": Pick<BackgroundEffectProps, "shootingStars">
  "massage-lab-spotlight": Pick<BackgroundEffectProps, "spotlight">
  "massage-lab-lamp-effect": Pick<BackgroundEffectProps, "lamp">
  "massage-lab-aurora-bars": Pick<BackgroundEffectProps, "auroraBars">
  "massage-lab-gradient": Pick<BackgroundEffectProps, "massageLabGradient">
  "massage-lab-stars": Pick<BackgroundEffectProps, "massageLabStars">
  "massage-lab-dna": Pick<BackgroundEffectProps, "massageLabDna">
  "massage-lab-twisted-cubes": Pick<BackgroundEffectProps, "massageLabTwistedCubes">
}

export type CssDomPaletteBackgroundId = keyof CssDomPaletteEffectPropsById

export interface SparklesBackgroundOptions {
  particleColor?: string
  particleDensity?: number
  speed?: number
  minSize?: number
  maxSize?: number
}

export interface GradientAnimationOptions {
  backgroundStartColor?: string
  backgroundEndColor?: string
  firstColor?: string
  secondColor?: string
  thirdColor?: string
  fourthColor?: string
  fifthColor?: string
  speed?: number
  size?: number
}

export interface MassageLabGradientOptions {
  primaryColor?: string
  harmony?: ColorHarmony
  opacity?: number
}

export interface MassageLabHoleOptions {
  strokeColor?: string
  numberOfLines?: number
  numberOfDiscs?: number
  particleColor?: string
}

export interface MassageLabStarsOptions {
  starColor?: string
  speed?: number
  density?: number
  factor?: number
}

export interface MassageLabLightSpeedOptions {
  particleCount?: number
  warpSpeed?: number
  lightColor?: string
  intensity?: number
  radius?: number
  cylinderLength?: number
}

export interface MassageLabElectricMistOptions {
  color?: string
  speed?: number
  detail?: number
  distortion?: number
  brightness?: number
}

export interface MassageLabAstralFlowOptions {
  color1?: string
  color2?: string
  color3?: string
  speed?: number
  flowMin?: number
  flowMax?: number
}

export interface MassageLabDeepSpaceNebulaOptions {
  color1?: string
  color2?: string
  color3?: string
  speed?: number
}

export interface MassageLabGridBloomOptions {
  color?: string
  speed?: number
  gridScale?: number
  rotationSpeed?: number
  fadeFalloff?: number
  distortionAmount?: number
  flowSpeedX?: number
  flowSpeedY?: number
}

export interface MassageLabChromeFlowOptions {
  speed?: number
  timeScale?: number
  color?: string
  color2?: string
}

export interface MassageLabWaveCurrentOptions {
  backgroundColor?: string
  waveColor1?: string
  waveColor2?: string
  waveColor3?: string
  waveSpeedX?: number
  waveSpeedY?: number
  waveAmpX?: number
}

export interface MassageLabSynthesisOptions {
  color1?: string
  color2?: string
  color3?: string
  speed?: number
  complexity?: number
  scale?: number
  distortion?: number
  glowIntensity?: number
  flowFrequency?: number
  contrast?: number
}

export interface MassageLabFerrofluidOptions {
  colors?: string[]
  speed?: number
  scale?: number
  turbulence?: number
  fluidity?: number
  rimWidth?: number
  sharpness?: number
  shimmer?: number
  glow?: number
  flowDirection?: "up" | "down" | "left" | "right"
  opacity?: number
}

export interface MassageLabLightfallOptions {
  colors?: string[]
  backgroundColor?: string
  speed?: number
  streakCount?: number
  streakWidth?: number
  streakLength?: number
  glow?: number
  density?: number
  twinkle?: number
  zoom?: number
  backgroundGlow?: number
  opacity?: number
  mouseInteraction?: boolean
  mouseStrength?: number
  mouseRadius?: number
  mouseDampening?: number
}

export interface MassageLabLiquidEtherOptions {
  colors?: string[]
  mouseInteraction?: boolean
  mouseForce?: number
  cursorSize?: number
  isViscous?: boolean
  viscous?: number
  iterationsViscous?: number
  iterationsPoisson?: number
  dt?: number
  bfecc?: boolean
  resolution?: number
  isBounce?: boolean
  autoDemo?: boolean
  autoSpeed?: number
  autoIntensity?: number
  autoResumeDelay?: number
  autoRampDuration?: number
  opacity?: number
}

export interface MassageLabPrismOptions {
  height?: number
  baseWidth?: number
  animationType?: "rotate" | "3drotate" | "hover"
  glow?: number
  offsetX?: number
  offsetY?: number
  noise?: number
  transparent?: boolean
  scale?: number
  hueShift?: number
  colorFrequency?: number
  hoverStrength?: number
  inertia?: number
  bloom?: number
  timeScale?: number
}

export interface MassageLabDarkVeilOptions {
  hueShift?: number
  noiseIntensity?: number
  scanlineIntensity?: number
  speed?: number
  scanlineFrequency?: number
  warpAmount?: number
  resolutionScale?: number
}

export interface MassageLabLightPillarOptions {
  topColor?: string
  bottomColor?: string
  intensity?: number
  rotationSpeed?: number
  interactive?: boolean
  glowAmount?: number
  pillarWidth?: number
  pillarHeight?: number
  noiseIntensity?: number
  mixBlendMode?: "screen" | "normal" | "lighten" | "plus-lighter"
  pillarRotation?: number
  quality?: "low" | "medium" | "high"
}

export interface MassageLabSilkOptions {
  color?: string
  speed?: number
  scale?: number
  noiseIntensity?: number
  rotation?: number
}

export interface MassageLabFloatingLinesOptions {
  linesGradient?: string[]
  enableTop?: boolean
  enableMiddle?: boolean
  enableBottom?: boolean
  topLineCount?: number
  middleLineCount?: number
  bottomLineCount?: number
  topLineDistance?: number
  middleLineDistance?: number
  bottomLineDistance?: number
  topWaveX?: number
  topWaveY?: number
  topWaveRotate?: number
  middleWaveX?: number
  middleWaveY?: number
  middleWaveRotate?: number
  bottomWaveX?: number
  bottomWaveY?: number
  bottomWaveRotate?: number
  animationSpeed?: number
  interactive?: boolean
  bendRadius?: number
  bendStrength?: number
  mouseDamping?: number
  parallax?: boolean
  parallaxStrength?: number
  mixBlendMode?: "screen" | "normal" | "lighten" | "plus-lighter"
}

export interface MassageLabSideRaysOptions {
  speed?: number
  rayColor1?: string
  rayColor2?: string
  intensity?: number
  spread?: number
  origin?: "top-right" | "top-left" | "bottom-right" | "bottom-left"
  tilt?: number
  saturation?: number
  blend?: number
  falloff?: number
  opacity?: number
}

export interface MassageLabLightRaysOptions {
  raysOrigin?: "top-left" | "top-center" | "top-right" | "left" | "right" | "bottom-left" | "bottom-center" | "bottom-right"
  raysColor?: string
  raysSpeed?: number
  lightSpread?: number
  rayLength?: number
  pulsating?: boolean
  fadeDistance?: number
  saturation?: number
  followMouse?: boolean
  mouseInfluence?: number
  noiseAmount?: number
  distortion?: number
}

export interface MassageLabPixelBlastOptions {
  variant?: "square" | "circle" | "triangle" | "diamond"
  pixelSize?: number
  color?: string
  antialias?: boolean
  patternScale?: number
  patternDensity?: number
  liquid?: boolean
  liquidStrength?: number
  liquidRadius?: number
  pixelSizeJitter?: number
  enableRipples?: boolean
  rippleIntensityScale?: number
  rippleThickness?: number
  rippleSpeed?: number
  liquidWobbleSpeed?: number
  autoPauseOffscreen?: boolean
  speed?: number
  transparent?: boolean
  edgeFade?: number
  noiseAmount?: number
}

export interface MassageLabColorBendsOptions {
  rotation?: number
  speed?: number
  colors?: string[]
  transparent?: boolean
  autoRotate?: number
  scale?: number
  frequency?: number
  warpStrength?: number
  mouseInfluence?: number
  parallax?: number
  noise?: number
  iterations?: number
  intensity?: number
  bandWidth?: number
  interactive?: boolean
}

export interface MassageLabEvilEyeOptions {
  eyeColor?: string
  intensity?: number
  pupilSize?: number
  irisWidth?: number
  glowIntensity?: number
  scale?: number
  noiseScale?: number
  pupilFollow?: number
  flameSpeed?: number
  backgroundColor?: string
  interactive?: boolean
}

export interface MassageLabLineWavesOptions {
  speed?: number
  innerLineCount?: number
  outerLineCount?: number
  warpIntensity?: number
  rotation?: number
  edgeFadeWidth?: number
  colorCycleSpeed?: number
  brightness?: number
  color1?: string
  color2?: string
  color3?: string
  enableMouseInteraction?: boolean
  mouseInfluence?: number
}

export interface MassageLabRadarOptions {
  speed?: number
  scale?: number
  ringCount?: number
  spokeCount?: number
  ringThickness?: number
  spokeThickness?: number
  sweepSpeed?: number
  sweepWidth?: number
  sweepLobes?: number
  color?: string
  backgroundColor?: string
  falloff?: number
  brightness?: number
  enableMouseInteraction?: boolean
  mouseInfluence?: number
}

export interface MassageLabSoftAuroraOptions {
  speed?: number
  scale?: number
  brightness?: number
  color1?: string
  color2?: string
  noiseFrequency?: number
  noiseAmplitude?: number
  bandHeight?: number
  bandSpread?: number
  octaveDecay?: number
  layerOffset?: number
  colorSpeed?: number
  enableMouseInteraction?: boolean
  mouseInfluence?: number
}

export interface MassageLabPlasmaOptions {
  color?: string
  speed?: number
  direction?: "forward" | "reverse" | "pingpong"
  scale?: number
  opacity?: number
  mouseInteractive?: boolean
}

export interface MassageLabPlasmaWaveOptions {
  xOffset?: number
  yOffset?: number
  rotationDeg?: number
  focalLength?: number
  speed1?: number
  speed2?: number
  dir2?: 1 | -1
  bend1?: number
  bend2?: number
  colors?: string[]
}

export interface MassageLabParticlesOptions {
  particleCount?: number
  particleSpread?: number
  speed?: number
  colors?: string[]
  moveParticlesOnHover?: boolean
  particleHoverFactor?: number
  alphaParticles?: boolean
  particleBaseSize?: number
  sizeRandomness?: number
  cameraDistance?: number
  disableRotation?: boolean
  pixelRatio?: number
}

export interface MassageLabGradientBlindsOptions {
  dpr?: number
  gradientColors?: string[]
  angle?: number
  noise?: number
  blindCount?: number
  blindMinWidth?: number
  mouseDampening?: number
  mirrorGradient?: boolean
  spotlightRadius?: number
  spotlightSoftness?: number
  spotlightOpacity?: number
  distortAmount?: number
  shineDirection?: "left" | "right"
  mixBlendMode?: "normal" | "screen" | "lighten" | "plus-lighter"
  enableMouseInteraction?: boolean
}

export interface MassageLabGrainientOptions {
  timeSpeed?: number
  colorBalance?: number
  warpStrength?: number
  warpFrequency?: number
  warpSpeed?: number
  warpAmplitude?: number
  blendAngle?: number
  blendSoftness?: number
  rotationAmount?: number
  noiseScale?: number
  grainAmount?: number
  grainScale?: number
  grainAnimated?: boolean
  contrast?: number
  gamma?: number
  saturation?: number
  centerX?: number
  centerY?: number
  zoom?: number
  color1?: string
  color2?: string
  color3?: string
}

export interface MassageLabGridScanOptions {
  sensitivity?: number
  lineThickness?: number
  linesColor?: string
  scanColor?: string
  scanOpacity?: number
  gridScale?: number
  lineStyle?: "solid" | "dashed" | "dotted"
  lineJitter?: number
  scanDirection?: "forward" | "backward" | "pingpong"
  noiseIntensity?: number
  bloomOpacity?: number
  scanGlow?: number
  scanSoftness?: number
  scanPhaseTaper?: number
  scanDuration?: number
  scanDelay?: number
  enablePointerInteraction?: boolean
  scanOnClick?: boolean
}

export interface MassageLabBeamsOptions {
  beamWidth?: number
  beamHeight?: number
  beamNumber?: number
  lightColor?: string
  speed?: number
  noiseIntensity?: number
  scale?: number
  rotation?: number
}

export interface MassageLabPixelSnowOptions {
  color?: string
  flakeSize?: number
  minFlakeSize?: number
  pixelResolution?: number
  speed?: number
  depthFade?: number
  farPlane?: number
  brightness?: number
  gamma?: number
  density?: number
  variant?: "square" | "round" | "snowflake"
  direction?: number
}

export interface MassageLabLightningOptions {
  hue?: number
  xOffset?: number
  speed?: number
  intensity?: number
  size?: number
}

export interface MassageLabPrismaticBurstOptions {
  intensity?: number
  speed?: number
  animationType?: "rotate" | "rotate3d" | "hover"
  colors?: string[]
  distort?: number
  offsetX?: number
  offsetY?: number
  hoverDampness?: number
  rayCount?: number
  mixBlendMode?: "lighten" | "screen" | "none"
}

export interface MassageLabGalaxyOptions {
  focalX?: number
  focalY?: number
  rotationDeg?: number
  starSpeed?: number
  density?: number
  hueShift?: number
  speed?: number
  mouseInteraction?: boolean
  glowIntensity?: number
  saturation?: number
  mouseRepulsion?: boolean
  repulsionStrength?: number
  twinkleIntensity?: number
  rotationSpeed?: number
  autoCenterRepulsion?: number
  transparent?: boolean
}

export interface MassageLabDitherOptions {
  color?: string
  waveSpeed?: number
  waveFrequency?: number
  waveAmplitude?: number
  colorNum?: number
  pixelSize?: number
  mouseInteraction?: boolean
  mouseRadius?: number
}

export interface MassageLabFaultyTerminalOptions {
  scale?: number
  gridMulX?: number
  gridMulY?: number
  digitSize?: number
  timeScale?: number
  scanlineIntensity?: number
  glitchAmount?: number
  flickerAmount?: number
  noiseAmp?: number
  chromaticAberration?: number
  dither?: number
  curvature?: number
  tint?: string
  mouseReact?: boolean
  mouseStrength?: number
  pageLoadAnimation?: boolean
  brightness?: number
}

export interface MassageLabRippleGridOptions {
  enableRainbow?: boolean
  gridColor?: string
  rippleIntensity?: number
  gridSize?: number
  gridThickness?: number
  fadeDistance?: number
  vignetteStrength?: number
  glowIntensity?: number
  opacity?: number
  gridRotation?: number
  mouseInteraction?: boolean
  mouseInteractionRadius?: number
}

export interface MassageLabDotFieldOptions {
  dotRadius?: number
  dotSpacing?: number
  cursorRadius?: number
  cursorForce?: number
  bulgeOnly?: boolean
  bulgeStrength?: number
  glowRadius?: number
  sparkle?: boolean
  waveAmplitude?: number
  gradientFrom?: string
  gradientTo?: string
  glowColor?: string
  cursorInteraction?: boolean
}

export interface MassageLabDotGridOptions {
  dotSize?: number
  gap?: number
  baseColor?: string
  activeColor?: string
  proximity?: number
  speedTrigger?: number
  shockRadius?: number
  shockStrength?: number
  maxSpeed?: number
  resistance?: number
  returnDuration?: number
  cursorInteraction?: boolean
  simulateCursorInteraction?: boolean
  simulationSpeed?: number
  clickShock?: boolean
}

export interface MassageLabThreadsOptions {
  color?: string
  amplitude?: number
  distance?: number
  enableMouseInteraction?: boolean
}

export interface MassageLabIridescenceOptions {
  color?: string
  speed?: number
  amplitude?: number
  mouseReact?: boolean
}

export interface MassageLabWavesOptions {
  lineColor?: string
  backgroundColor?: string
  transparentBackground?: boolean
  waveSpeedX?: number
  waveSpeedY?: number
  waveAmpX?: number
  waveAmpY?: number
  xGap?: number
  yGap?: number
  friction?: number
  tension?: number
  maxCursorMove?: number
  cursorInteraction?: boolean
}

export interface MassageLabGridDistortionOptions {
  grid?: number
  mouse?: number
  strength?: number
  relaxation?: number
  colorOne?: string
  colorTwo?: string
  colorThree?: string
  cursorInteraction?: boolean
  simulateCursorInteraction?: boolean
  simulationSpeed?: number
}

export interface MassageLabOrbOptions {
  hue?: number
  hoverIntensity?: number
  rotateOnHover?: boolean
  forceHoverState?: boolean
  backgroundColor?: string
  cursorInteraction?: boolean
}

export interface MassageLabLetterGlitchOptions {
  colorOne?: string
  colorTwo?: string
  colorThree?: string
  glitchSpeed?: number
  centerVignette?: boolean
  outerVignette?: boolean
  smooth?: boolean
  characters?: string
}

export interface MassageLabGridMotionOptions {
  gradientColor?: string
  tileColor?: string
  textColor?: string
  maxMoveAmount?: number
  baseDuration?: number
  cursorInteraction?: boolean
  mantras?: string[]
}

export interface MassageLabShapeGridOptions {
  direction?: string
  speed?: number
  borderColor?: string
  squareSize?: number
  hoverFillColor?: string
  shape?: string
  hoverTrailAmount?: number
  cursorInteraction?: boolean
}

export interface MassageLabLiquidChromeOptions {
  baseColor?: string
  speed?: number
  amplitude?: number
  frequencyX?: number
  frequencyY?: number
  interactive?: boolean
}

export interface MassageLabBalatroOptions {
  spinRotation?: number
  spinSpeed?: number
  offsetX?: number
  offsetY?: number
  color1?: string
  color2?: string
  color3?: string
  contrast?: number
  lighting?: number
  spinAmount?: number
  pixelFilter?: number
  spinEase?: number
  isRotate?: boolean
  mouseInteraction?: boolean
}

export interface MassageLabNovatrixOptions {
  color?: string
  speed?: number
  amplitude?: number
}

export interface MassageLabMatrixRainOptions {
  color?: string
  fontSize?: number
  speed?: number
}

export interface MassageLabPhotonBeamOptions {
  colorBg?: string
  colorLine?: string
  colorSignal?: string
  useColor2?: boolean
  colorSignal2?: string
  useColor3?: boolean
  colorSignal3?: string
  lineCount?: number
  spreadHeight?: number
  spreadDepth?: number
  curveLength?: number
  straightLength?: number
  curvePower?: number
  waveSpeed?: number
  waveHeight?: number
  lineOpacity?: number
  signalCount?: number
  speedGlobal?: number
  trailLength?: number
  bloomStrength?: number
  bloomRadius?: number
}

export interface MassageLabRetroGridOptions {
  angle?: number
  cellSize?: number
  opacity?: number
  lightLineColor?: string
  darkLineColor?: string
  backgroundColor?: string
}

export interface MassageLabAerialRaysOptions {
  backgroundColor?: string
  color?: string
  count?: number
  blur?: number
  speed?: number
  length?: number
  opacity?: number
}

export interface MassageLab3DGlobeOptions {
  viewStyle?: "realistic" | "graphic"
  backgroundColor?: string
  globeColor?: string
  graphicMapColor?: string
  graphicGlowColor?: string
  graphicMarkerColor?: string
  graphicMapSamples?: number
  autoRotateSpeed?: number
  reverseSpin?: boolean
  globeScale?: number
  bumpScale?: number
  ambientIntensity?: number
  pointLightIntensity?: number
  lightingMode?: "manual" | "sun"
  enablePan?: boolean
  panX?: number
  panY?: number
  showTilt?: boolean
  showAtmosphere?: boolean
  atmosphereColor?: string
  atmosphereIntensity?: number
  atmosphereBlur?: number
  showWireframe?: boolean
  wireframeColor?: string
  markerEnabled?: boolean
  markerLat?: number
  markerLng?: number
  markerLabel?: string
  markerIcon?: "pin" | "person" | "heart" | "star" | "home"
  markerSize?: number
}

export type ColorHarmony =
  | "analogous"
  | "complementary"
  | "split-complementary"
  | "triad"
  | "square"
  | "compound"
  | "shades"
  | "monochromatic"

export type MassageLabGradientHarmony = ColorHarmony

export interface BackgroundLinesOptions {
  /** Source retains the authored compound backdrop and all authored line colors. */
  paletteMode?: "source" | "resolved"
  /** Home Clock's two-color projection can edit Line 1 over the authored backdrop and cycle. */
  sourceBackdrop?: boolean
  backgroundColor?: string
  /** Six colors repeated across the SVG path field in Custom and Harmony modes. */
  colors?: readonly string[]
  /** Base sweep duration in seconds before each path's authored repeat delay. */
  duration?: number
  /** Opacity applied to the complete SVG line field. */
  intensity?: number
  /** Number of visible paths across the two authored passes. */
  count?: number
  /** Path stroke width in SVG units. */
  lineWidth?: number
  /** Path drop-shadow blur radius in CSS pixels. */
  glowStrength?: number
}

export interface MassageLabAuroraOptions {
  backgroundColor?: string
  /** Palette-resolved aurora bands ordered across the authored five stops. */
  colors?: readonly string[]
  /** Motion multiplier; 1 preserves the authored 60-second cycle. */
  speed?: number
  /** Field opacity from 0.1 through 1. */
  intensity?: number
  /** Field blur radius in CSS pixels. */
  blur?: number
  /** Radial-mask fade endpoint as a viewport percentage. */
  reach?: number
}

export interface MassageLabDottedGlowOptions {
  backgroundColor?: string
  dotColor?: string
  glowColor?: string
  /** Multiplies the authored per-dot pulse speed. */
  speed?: number
  /** Dot radius in CSS pixels. */
  dotSize?: number
  /** Distance between dot centers in CSS pixels. */
  dotSpacing?: number
  /** Overall dot opacity from 0.1 through 1. */
  opacity?: number
  /** Maximum per-dot shadow blur in CSS pixels. */
  glowStrength?: number
}

export interface MassageLabBubbleOptions {
  /** Source retains the authored gradient; resolved uses the saved background swatch. */
  paletteMode?: "source" | "resolved"
  backgroundColor?: string
  /** Five ordered colors assigned to the authored bubble layers. */
  colors?: readonly string[]
  /** Multiplies the authored 20-40 second bubble cycles. */
  speed?: number
  /** Opacity applied to the complete blended bubble field. */
  intensity?: number
  /** Multiplier applied to every authored bubble diameter. */
  size?: number
  /** Final field blur radius in CSS pixels. */
  blur?: number
  /** SVG alpha contrast that controls how strongly neighboring bubbles merge. */
  blendStrength?: number
}

export interface MassageLabBackgroundBeamsOptions {
  /** Source retains the authored compound backdrop; resolved uses the saved background swatch. */
  paletteMode?: "source" | "resolved"
  backgroundColor?: string
  /** Three ordered colors used by the traveling SVG beam gradients. */
  colors?: readonly string[]
  /** Multiplies the authored 11-18 second gradient cycles. */
  speed?: number
  /** Overall SVG field opacity from 0.1 through 1. */
  intensity?: number
  /** Beam path stroke width in SVG units. */
  beamWidth?: number
  /** Beam drop-shadow blur radius in CSS pixels. */
  glowStrength?: number
}

export interface MassageLabCollisionBeamsOptions {
  /** Source retains the authored compound backdrop; resolved uses the saved background swatch. */
  paletteMode?: "source" | "resolved"
  backgroundColor?: string
  beamColor?: string
  accentColor?: string
  particleColor?: string
  surfaceColor?: string
  /** Multiplies the authored falling-beam and burst cycles. */
  speed?: number
  /** Opacity applied to the complete beam, impact, and particle layer. */
  intensity?: number
  /** Falling-beam width in CSS pixels. */
  beamWidth?: number
  /** Multiplier for the impact glow and particle footprint. */
  burstSize?: number
}

export interface MassageLabGlowingStarsOptions {
  /** Source retains the authored compound backdrop; resolved uses the saved background swatch. */
  paletteMode?: "source" | "resolved"
  backgroundColor?: string
  starColor?: string
  peakColor?: string
  afterglowColor?: string
  glowCoreColor?: string
  glowAuraColor?: string
  /** Multiplies the authored three-second star selection and two-second pulse cycles. */
  speed?: number
  /** Opacity applied to the complete star grid. */
  intensity?: number
  /** Number of stars selected for each pulse cycle. */
  activeStars?: number
  /** Diameter of each resting star in CSS pixels. */
  starSize?: number
  /** Multiplier for the authored glow footprint. */
  glowStrength?: number
}

export interface MassageLabMeteorsOptions {
  /** Source retains the authored compound backdrop; resolved uses the saved background swatch. */
  paletteMode?: "source" | "resolved"
  backgroundColor?: string
  meteorColor?: string
  tailColor?: string
  glowColor?: string
  edgeColor?: string
  /** Multiplies each authored nine-to-fourteen-second meteor cycle. */
  speed?: number
  /** Opacity applied to the complete meteor layer. */
  intensity?: number
  /** Number of evenly distributed meteor streaks. */
  count?: number
  /** Diameter of each meteor head in CSS pixels. */
  size?: number
  /** Length of each meteor tail in CSS pixels. */
  tailLength?: number
}

export interface ShootingStarsBackgroundOptions {
  starColor?: string
  trailColor?: string
  shootingStarColor?: string
  starDensity?: number
  twinkle?: boolean
  twinkleSpeed?: number
  shootingStarSpeed?: number
  shootingStarFrequency?: number
}

export interface CanvasRevealDotsOptions {
  backgroundColor?: string
  dotColor?: string
  accentColor?: string
  dotSize?: number
  dotSpacing?: number
  opacity?: number
  animationSpeed?: number
  showGradient?: boolean
}

export interface SpotlightNewOptions {
  color?: string
  opacity?: number
  width?: number
  height?: number
  smallWidth?: number
  translateY?: number
  duration?: number
  xOffset?: number
}

export interface LampSectionOptions {
  backgroundColor?: string
  color?: string
  glowOpacity?: number
  beamWidth?: number
  glowWidth?: number
  verticalOffset?: number
  pulseSpeed?: number
}

export interface VortexBackgroundOptions {
  particleCount?: number
  rangeY?: number
  baseHue?: number
  baseSpeed?: number
  rangeSpeed?: number
  baseRadius?: number
  rangeRadius?: number
  backgroundColor?: string
}

export interface WavyBackgroundOptions {
  colors?: string[]
  waveWidth?: number
  backgroundFill?: string
  blur?: number
  speed?: "slow" | "fast"
  waveOpacity?: number
}

export interface PixelLiquidOptions {
  backgroundColor?: string
  baseColor?: string
  accentColor?: string
  highlightColor?: string
  pixelSize?: number
  detail?: "low" | "medium" | "high"
  motionSpeed?: number
}

export interface TileGridOptions {
  paletteMode?: "auto" | "custom"
  primaryColor?: string
  colors?: string[]
  tileSize?: number
  jointSize?: number
  changeFrequency?: number
  activePercent?: number
  opacity?: number
}

export interface HexGridOptions {
  primaryColor?: string
  harmony?: ColorHarmony
  hexSize?: number
  jointSize?: number
  changeFrequency?: number
  activePercent?: number
  opacity?: number
}

export interface AuroraBarsOptions {
  paletteMode?: "auto" | "custom"
  primaryColor?: string
  barCount?: number
  colors?: string[]
  maxHeightRatio?: number
  minHeightRatio?: number
  speed?: number
  gap?: number
  blur?: number
  background?: string
  visualizerActive?: boolean
  audioLevel?: number
}

type Particle = {
  x: number
  y: number
  vx: number
  vy: number
  size: number
  alpha: number
}

type DottedGlowDot = {
  x: number
  y: number
  phase: number
  speed: number
}

type RgbColor = [number, number, number]

type CanvasRevealDot = {
  x: number
  y: number
  opacity: number
  colorIndex: number
  phase: number
  speed: number
  sizeFactor: number
}

type MassageLabHoleParticle = {
  x: number
  sx: number
  dx: number
  y: number
  vy: number
  progress: number
  radius: number
  alpha: number
  color: string
}

type MassageLabHoleDisc = {
  p: number
  x: number
  y: number
  w: number
  h: number
}

type MassageLabHolePoint = {
  x: number
  y: number
}

const highlightedGridSquares = new Set([3, 8, 17, 24, 35, 48, 59, 66, 81, 90])
const sparkles = [
  ["12%", "22%", "3px", "-0.3s"],
  ["21%", "68%", "2px", "-1.2s"],
  ["33%", "38%", "4px", "-2.1s"],
  ["48%", "16%", "2px", "-3.4s"],
  ["58%", "74%", "3px", "-1.8s"],
  ["69%", "31%", "2px", "-0.7s"],
  ["78%", "58%", "4px", "-2.8s"],
  ["88%", "24%", "2px", "-4.1s"],
] as const

const DEFAULT_GRADIENT_ANIMATION: Required<GradientAnimationOptions> = {
  backgroundStartColor: "#2A063F",
  backgroundEndColor: "#000D52",
  firstColor: "#1271FF",
  secondColor: "#DD4AFF",
  thirdColor: "#64DCFF",
  fourthColor: "#C83232",
  fifthColor: "#B4B432",
  speed: 1,
  size: 80,
}

const DEFAULT_MASSAGE_LAB_GRADIENT: Required<MassageLabGradientOptions> = {
  primaryColor: "#3B82F6",
  harmony: "analogous",
  opacity: 1,
}

const DEFAULT_MASSAGE_LAB_HOLE: Required<MassageLabHoleOptions> = {
  strokeColor: "#737373",
  numberOfLines: 50,
  numberOfDiscs: 50,
  particleColor: "#FFFFFF",
}

const DEFAULT_MASSAGE_LAB_STARS: Required<MassageLabStarsOptions> = {
  starColor: "#FFFFFF",
  speed: 50,
  density: 1,
  factor: 0.05,
}

const massageLabGradientHarmonies = new Set<MassageLabGradientHarmony>([
  "analogous",
  "complementary",
  "split-complementary",
  "triad",
  "square",
  "compound",
  "shades",
  "monochromatic",
])

const BACKGROUND_LINES_SOURCE_COLORS = Object.freeze([
  "#46A5CA", "#8C2F2F", "#4FAE4D", "#D6590C", "#811010", "#247AFB",
] as const)

const MASSAGE_LAB_BACKGROUND_LINES_SOURCE_BACKGROUND =
  "radial-gradient(circle at 52% 45%, rgba(36, 122, 251, 0.12), transparent 36%), radial-gradient(circle at 25% 78%, rgba(214, 89, 12, 0.1), transparent 32%), linear-gradient(145deg, #050505, #080b12 60%, #050505)"

const DEFAULT_BACKGROUND_LINES = Object.freeze({
  paletteMode: "source" as const,
  backgroundColor: "#050505",
  colors: BACKGROUND_LINES_SOURCE_COLORS,
  duration: 10,
  intensity: 0.68,
  count: 26,
  lineWidth: 2.3,
  glowStrength: 10,
})

const DEFAULT_CANVAS_REVEAL_DOTS: Required<CanvasRevealDotsOptions> = {
  backgroundColor: "#020617",
  dotColor: "#00FFFF",
  accentColor: "#22D3EE",
  dotSize: 3,
  dotSpacing: 6,
  opacity: 0.72,
  animationSpeed: 0.4,
  showGradient: false,
}

const DEFAULT_SPOTLIGHT_NEW: Required<SpotlightNewOptions> = {
  color: "#D5ECFF",
  opacity: 1,
  width: 560,
  height: 1380,
  smallWidth: 240,
  translateY: -350,
  duration: 7,
  xOffset: 100,
}

const DEFAULT_LAMP_SECTION: Required<LampSectionOptions> = {
  backgroundColor: "#020617",
  color: "#06B6D4",
  glowOpacity: 0.5,
  beamWidth: 480,
  glowWidth: 448,
  verticalOffset: -112,
  pulseSpeed: 9,
}

const LEGACY_CANVAS_REVEAL_DOTS: Required<CanvasRevealDotsOptions> = {
  backgroundColor: "#000000",
  dotColor: "#00FFFF",
  accentColor: "#FF7A1A",
  dotSize: 1.6,
  dotSpacing: 8,
  opacity: 0.34,
  animationSpeed: 0.4,
  showGradient: true,
}

const canvasRevealDotOpacities = [0.12, 0.16, 0.2, 0.28, 0.38, 0.5, 0.62, 0.74, 0.88, 1] as const

const glowingStarsCount = 216
const glowingStarsColumns = 18
const glowingStarsRows = 12
const glowingStarIndexes = Array.from({ length: glowingStarsCount }, (_, index) => index)

const massageLabBeamPaths = [
  "M-380 -189C-380 -189 -312 216 152 343C616 470 684 875 684 875",
  "M-373 -197C-373 -197 -305 208 159 335C623 462 691 867 691 867",
  "M-366 -205C-366 -205 -298 200 166 327C630 454 698 859 698 859",
  "M-359 -213C-359 -213 -291 192 173 319C637 446 705 851 705 851",
  "M-352 -221C-352 -221 -284 184 180 311C644 438 712 843 712 843",
  "M-345 -229C-345 -229 -277 176 187 303C651 430 719 835 719 835",
  "M-338 -237C-338 -237 -270 168 194 295C658 422 726 827 726 827",
  "M-331 -245C-331 -245 -263 160 201 287C665 414 733 819 733 819",
  "M-324 -253C-324 -253 -256 152 208 279C672 406 740 811 740 811",
  "M-317 -261C-317 -261 -249 144 215 271C679 398 747 803 747 803",
  "M-310 -269C-310 -269 -242 136 222 263C686 390 754 795 754 795",
  "M-303 -277C-303 -277 -235 128 229 255C693 382 761 787 761 787",
  "M-296 -285C-296 -285 -228 120 236 247C700 374 768 779 768 779",
  "M-289 -293C-289 -293 -221 112 243 239C707 366 775 771 775 771",
  "M-282 -301C-282 -301 -214 104 250 231C714 358 782 763 782 763",
  "M-275 -309C-275 -309 -207 96 257 223C721 350 789 755 789 755",
  "M-268 -317C-268 -317 -200 88 264 215C728 342 796 747 796 747",
  "M-261 -325C-261 -325 -193 80 271 207C735 334 803 739 803 739",
  "M-254 -333C-254 -333 -186 72 278 199C742 326 810 731 810 731",
  "M-247 -341C-247 -341 -179 64 285 191C749 318 817 723 817 723",
  "M-240 -349C-240 -349 -172 56 292 183C756 310 824 715 824 715",
  "M-233 -357C-233 -357 -165 48 299 175C763 302 831 707 831 707",
  "M-226 -365C-226 -365 -158 40 306 167C770 294 838 699 838 699",
  "M-219 -373C-219 -373 -151 32 313 159C777 286 845 691 845 691",
  "M-212 -381C-212 -381 -144 24 320 151C784 278 852 683 852 683",
  "M-205 -389C-205 -389 -137 16 327 143C791 270 859 675 859 675",
  "M-198 -397C-198 -397 -130 8 334 135C798 262 866 667 866 667",
  "M-191 -405C-191 -405 -123 0 341 127C805 254 873 659 873 659",
  "M-184 -413C-184 -413 -116 -8 348 119C812 246 880 651 880 651",
  "M-177 -421C-177 -421 -109 -16 355 111C819 238 887 643 887 643",
  "M-170 -429C-170 -429 -102 -24 362 103C826 230 894 635 894 635",
  "M-163 -437C-163 -437 -95 -32 369 95C833 222 901 627 901 627",
  "M-156 -445C-156 -445 -88 -40 376 87C840 214 908 619 908 619",
  "M-149 -453C-149 -453 -81 -48 383 79C847 206 915 611 915 611",
  "M-142 -461C-142 -461 -74 -56 390 71C854 198 922 603 922 603",
  "M-135 -469C-135 -469 -67 -64 397 63C861 190 929 595 929 595",
  "M-128 -477C-128 -477 -60 -72 404 55C868 182 936 587 936 587",
  "M-121 -485C-121 -485 -53 -80 411 47C875 174 943 579 943 579",
  "M-114 -493C-114 -493 -46 -88 418 39C882 166 950 571 950 571",
  "M-107 -501C-107 -501 -39 -96 425 31C889 158 957 563 957 563",
  "M-100 -509C-100 -509 -32 -104 432 23C896 150 964 555 964 555",
  "M-93 -517C-93 -517 -25 -112 439 15C903 142 971 547 971 547",
  "M-86 -525C-86 -525 -18 -120 446 7C910 134 978 539 978 539",
  "M-79 -533C-79 -533 -11 -128 453 -1C917 126 985 531 985 531",
  "M-72 -541C-72 -541 -4 -136 460 -9C924 118 992 523 992 523",
  "M-65 -549C-65 -549 3 -144 467 -17C931 110 999 515 999 515",
  "M-58 -557C-58 -557 10 -152 474 -25C938 102 1006 507 1006 507",
  "M-51 -565C-51 -565 17 -160 481 -33C945 94 1013 499 1013 499",
  "M-44 -573C-44 -573 24 -168 488 -41C952 86 1020 491 1020 491",
  "M-37 -581C-37 -581 31 -176 495 -49C959 78 1027 483 1027 483",
] as const

const massageLabBackgroundLinePaths = [
  "M720 450C720 450 742.459 440.315 755.249 425.626C768.039 410.937 778.88 418.741 789.478 401.499C800.076 384.258 817.06 389.269 826.741 380.436C836.423 371.603 851.957 364.826 863.182 356.242C874.408 347.657 877.993 342.678 898.867 333.214C919.741 323.75 923.618 319.88 934.875 310.177C946.133 300.474 960.784 300.837 970.584 287.701C980.384 274.564 993.538 273.334 1004.85 263.087C1016.15 252.84 1026.42 250.801 1038.22 242.1C1050.02 233.399 1065.19 230.418 1074.63 215.721C1084.07 201.024 1085.49 209.128 1112.65 194.884C1139.8 180.64 1132.49 178.205 1146.43 170.636C1160.37 163.066 1168.97 158.613 1181.46 147.982C1193.95 137.35 1191.16 131.382 1217.55 125.645C1243.93 119.907 1234.19 118.899 1254.53 100.846C1274.86 82.7922 1275.12 92.8914 1290.37 76.09C1305.62 59.2886 1313.91 62.1868 1323.19 56.7536C1332.48 51.3204 1347.93 42.8082 1361.95 32.1468C1375.96 21.4855 1374.06 25.168 1397.08 10.1863C1420.09 -4.79534 1421.41 -3.16992 1431.52 -15.0078",
  "M720 450C720 450 741.044 435.759 753.062 410.636C765.079 385.514 770.541 386.148 782.73 370.489C794.918 354.83 799.378 353.188 811.338 332.597C823.298 312.005 825.578 306.419 843.707 295.493C861.837 284.568 856.194 273.248 877.376 256.48C898.558 239.713 887.536 227.843 909.648 214.958C931.759 202.073 925.133 188.092 941.063 177.621C956.994 167.151 952.171 154.663 971.197 135.041C990.222 115.418 990.785 109.375 999.488 96.1291C1008.19 82.8827 1011.4 82.2181 1032.65 61.8861C1053.9 41.5541 1045.74 48.0281 1064.01 19.5798C1082.29 -8.86844 1077.21 -3.89415 1093.7 -19.66C1110.18 -35.4258 1105.91 -46.1146 1127.68 -60.2834C1149.46 -74.4523 1144.37 -72.1024 1154.18 -97.6802C1163.99 -123.258 1165.6 -111.332 1186.21 -135.809C1206.81 -160.285 1203.29 -160.861 1220.31 -177.633C1237.33 -194.406 1236.97 -204.408 1250.42 -214.196",
  "M720 450C720 450 712.336 437.768 690.248 407.156C668.161 376.544 672.543 394.253 665.951 365.784C659.358 337.316 647.903 347.461 636.929 323.197C625.956 298.933 626.831 303.639 609.939 281.01C593.048 258.381 598.7 255.282 582.342 242.504C565.985 229.726 566.053 217.66 559.169 197.116C552.284 176.572 549.348 171.846 529.347 156.529C509.345 141.211 522.053 134.054 505.192 115.653C488.33 97.2527 482.671 82.5627 473.599 70.7833C464.527 59.0039 464.784 50.2169 447 32.0721C429.215 13.9272 436.29 0.858563 423.534 -12.6868C410.777 -26.2322 407.424 -44.0808 394.364 -56.4916C381.303 -68.9024 373.709 -72.6804 365.591 -96.1992C357.473 -119.718 358.364 -111.509 338.222 -136.495C318.08 -161.481 322.797 -149.499 315.32 -181.761C307.843 -214.023 294.563 -202.561 285.795 -223.25C277.026 -243.94 275.199 -244.055 258.602 -263.871",
  "M720 450C720 450 738.983 448.651 790.209 446.852C841.436 445.052 816.31 441.421 861.866 437.296C907.422 433.172 886.273 437.037 930.656 436.651C975.04 436.264 951.399 432.343 1001.57 425.74C1051.73 419.138 1020.72 425.208 1072.85 424.127C1124.97 423.047 1114.39 420.097 1140.02 414.426C1165.65 408.754 1173.1 412.143 1214.55 411.063C1256.01 409.983 1242.78 406.182 1285.56 401.536C1328.35 396.889 1304.66 400.796 1354.41 399.573C1404.16 398.35 1381.34 394.315 1428.34 389.376C1475.35 384.438 1445.96 386.509 1497.93 385.313C1549.9 384.117 1534.63 382.499 1567.23 381.48",
  "M720 450C720 450 696.366 458.841 682.407 472.967C668.448 487.093 673.23 487.471 647.919 492.882C622.608 498.293 636.85 499.899 609.016 512.944C581.182 525.989 596.778 528.494 571.937 533.778C547.095 539.062 551.762 548.656 536.862 556.816C521.962 564.975 515.626 563.279 497.589 575.159C479.552 587.04 484.343 590.435 461.111 598.728C437.879 607.021 442.512 605.226 423.603 618.397C404.694 631.569 402.411 629.541 390.805 641.555C379.2 653.568 369.754 658.175 353.238 663.929C336.722 669.683 330.161 674.689 312.831 684.116C295.5 693.543 288.711 698.815 278.229 704.041C267.747 709.267 258.395 712.506 240.378 726.65C222.361 740.795 230.097 738.379 203.447 745.613C176.797 752.847 193.747 752.523 166.401 767.148C139.056 781.774 151.342 783.641 130.156 791.074C108.97 798.507 116.461 802.688 96.0974 808.817C75.7334 814.946 83.8553 819.505 59.4513 830.576C35.0473 841.648 48.2548 847.874 21.8337 853.886C-4.58739 859.898 10.5966 869.102 -16.396 874.524",
  "M720 450C720 450 695.644 482.465 682.699 506.197C669.755 529.929 671.059 521.996 643.673 556.974C616.286 591.951 625.698 590.8 606.938 615.255C588.178 639.71 592.715 642.351 569.76 665.92C546.805 689.49 557.014 687.498 538.136 722.318C519.258 757.137 520.671 760.818 503.256 774.428C485.841 788.038 491.288 790.063 463.484 831.358C435.681 872.653 437.554 867.001 425.147 885.248C412.74 903.495 411.451 911.175 389.505 934.331C367.559 957.486 375.779 966.276 352.213 990.918C328.647 1015.56 341.908 1008.07 316.804 1047.24C291.699 1086.42 301.938 1060.92 276.644 1100.23C251.349 1139.54 259.792 1138.78 243.151 1153.64",
  "M719.974 450C719.974 450 765.293 459.346 789.305 476.402C813.318 493.459 825.526 487.104 865.093 495.586C904.659 504.068 908.361 510.231 943.918 523.51C979.475 536.789 963.13 535.277 1009.79 547.428C1056.45 559.579 1062.34 555.797 1089.82 568.96C1117.31 582.124 1133.96 582.816 1159.12 592.861C1184.28 602.906 1182.84 603.359 1233.48 614.514C1284.12 625.67 1254.63 632.207 1306.33 644.465C1358.04 656.723 1359.27 656.568 1378.67 670.21C1398.07 683.852 1406.16 676.466 1456.34 692.827C1506.51 709.188 1497.73 708.471 1527.54 715.212",
  "M720 450C720 450 727.941 430.821 734.406 379.251C740.87 327.681 742.857 359.402 757.864 309.798C772.871 260.194 761.947 271.093 772.992 244.308C784.036 217.524 777.105 200.533 786.808 175.699C796.511 150.864 797.141 144.333 808.694 107.307C820.247 70.2821 812.404 88.4169 819.202 37.1016C826 -14.2137 829.525 -0.990829 839.341 -30.3874C849.157 -59.784 844.404 -61.5924 855.042 -98.7516C865.68 -135.911 862.018 -144.559 876.924 -167.488C891.83 -190.418 886.075 -213.535 892.87 -237.945C899.664 -262.355 903.01 -255.031 909.701 -305.588C916.393 -356.144 917.232 -330.612 925.531 -374.777",
  "M720 450C720 450 722.468 499.363 726.104 520.449C729.739 541.535 730.644 550.025 738.836 589.07C747.028 628.115 743.766 639.319 746.146 659.812C748.526 680.306 754.006 693.598 757.006 732.469C760.007 771.34 760.322 765.244 763.893 805.195C767.465 845.146 769.92 822.227 773.398 868.469C776.875 914.71 776.207 901.365 778.233 940.19C780.259 979.015 782.53 990.477 787.977 1010.39C793.424 1030.3 791.788 1060.01 797.243 1082.24C802.698 1104.47 801.758 1130.29 808.181 1149.64C814.604 1168.99 813.135 1171.5 818.026 1225.28C822.918 1279.06 820.269 1267.92 822.905 1293.75",
  "M720 450C720 450 737.033 492.46 757.251 515.772C777.468 539.084 768.146 548.687 785.517 570.846C802.887 593.005 814.782 609.698 824.589 634.112C834.395 658.525 838.791 656.702 855.55 695.611C872.31 734.519 875.197 724.854 890.204 764.253C905.21 803.653 899.844 790.872 919.927 820.763C940.01 850.654 939.071 862.583 954.382 886.946C969.693 911.309 968.683 909.254 993.997 945.221C1019.31 981.187 1006.67 964.436 1023.49 1007.61C1040.32 1050.79 1046.15 1038.25 1059.01 1073.05C1071.88 1107.86 1081.39 1096.19 1089.45 1131.96C1097.51 1167.73 1106.52 1162.12 1125.77 1196.89",
  "M720 450C720 450 687.302 455.326 670.489 467.898C653.676 480.47 653.159 476.959 626.58 485.127C600.002 493.295 599.626 495.362 577.94 503.841C556.254 512.319 556.35 507.426 533.958 517.44C511.566 527.454 505.82 526.441 486.464 539.172C467.108 551.904 461.312 546.36 439.357 553.508C417.402 560.657 406.993 567.736 389.393 572.603C371.794 577.47 371.139 583.76 344.54 587.931C317.941 592.102 327.375 593.682 299.411 607.275C271.447 620.868 283.617 615.022 249.868 622.622C216.119 630.223 227.07 630.86 203.77 638.635C180.47 646.41 168.948 652.487 156.407 657.28C143.866 662.073 132.426 669.534 110.894 675.555C89.3615 681.575 90.3234 680.232 61.1669 689.897C32.0105 699.562 34.3696 702.021 15.9011 709.789C-2.56738 717.558 2.38861 719.841 -29.9494 729.462C-62.2873 739.083 -52.5552 738.225 -77.4307 744.286",
  "M720 450C720 450 743.97 465.061 754.884 490.648C765.798 516.235 781.032 501.34 791.376 525.115C801.72 548.889 808.417 538.333 829.306 564.807C850.195 591.281 852.336 582.531 865.086 601.843C877.835 621.155 874.512 621.773 902.383 643.857C930.255 665.94 921.885 655.976 938.025 681.74C954.164 707.505 959.384 709.719 977.273 720.525C995.162 731.33 994.233 731.096 1015.92 757.676C1037.61 784.257 1025.74 768.848 1047.82 795.343C1069.91 821.837 1065.95 815.45 1085.93 834.73C1105.91 854.009 1110.53 848.089 1124.97 869.759C1139.4 891.428 1140.57 881.585 1158.53 911.499C1176.5 941.414 1184.96 933.829 1194.53 948.792C1204.09 963.755 1221.35 973.711 1232.08 986.224C1242.8 998.738 1257.34 1015.61 1269.99 1026.53C1282.63 1037.45 1293.81 1040.91 1307.21 1064.56",
  "M720 450C720 450 718.24 412.717 716.359 397.31C714.478 381.902 713.988 362.237 710.785 344.829C707.582 327.42 708.407 322.274 701.686 292.106C694.965 261.937 699.926 270.857 694.84 240.765C689.753 210.674 693.055 217.076 689.674 184.902C686.293 152.728 686.041 149.091 682.676 133.657C679.311 118.223 682.23 106.005 681.826 80.8297C681.423 55.6545 677.891 60.196 675.66 30.0226C673.429 -0.150848 672.665 -7.94842 668.592 -26.771C664.52 -45.5935 664.724 -43.0755 661.034 -78.7766C657.343 -114.478 658.509 -103.181 653.867 -133.45C649.226 -163.719 650.748 -150.38 647.052 -182.682C643.357 -214.984 646.125 -214.921 645.216 -238.402C644.307 -261.883 640.872 -253.4 637.237 -291.706C633.602 -330.012 634.146 -309.868 630.717 -343.769C627.288 -377.669 628.008 -370.682 626.514 -394.844",
  "M720 450C720 450 730.384 481.55 739.215 507.557C748.047 533.564 751.618 537.619 766.222 562.033C780.825 586.447 774.187 582.307 787.606 618.195C801.025 654.082 793.116 653.536 809.138 678.315C825.16 703.095 815.485 717.073 829.898 735.518C844.311 753.964 845.351 773.196 852.197 786.599C859.042 800.001 862.876 805.65 872.809 845.974C882.742 886.297 885.179 874.677 894.963 903.246C904.747 931.816 911.787 924.243 921.827 961.809C931.867 999.374 927.557 998.784 940.377 1013.59C953.197 1028.4 948.555 1055.77 966.147 1070.54C983.739 1085.31 975.539 1105.69 988.65 1125.69C1001.76 1145.69 1001.82 1141.59 1007.54 1184.37C1013.27 1227.15 1018.98 1198.8 1029.67 1241.58",
  "M720 450C720 450 684.591 447.135 657.288 439.014C629.985 430.894 618.318 435.733 600.698 431.723C583.077 427.714 566.975 425.639 537.839 423.315C508.704 420.991 501.987 418.958 476.29 413.658C450.592 408.359 460.205 410.268 416.97 408.927C373.736 407.586 396.443 401.379 359.262 396.612C322.081 391.844 327.081 393.286 300.224 391.917C273.368 390.547 264.902 385.49 241.279 382.114C217.655 378.739 205.497 378.95 181.98 377.253C158.464 375.556 150.084 369.938 117.474 366.078C84.8644 362.218 81.5401 361.501 58.8734 358.545C36.2067 355.59 33.6442 351.938 -3.92281 346.728C-41.4898 341.519 -18.6466 345.082 -61.4654 341.179C-104.284 337.275 -102.32 338.048 -121.821 332.369",
  "M720 450C720 450 714.384 428.193 708.622 410.693C702.86 393.193 705.531 397.066 703.397 372.66C701.264 348.254 697.8 345.181 691.079 330.466C684.357 315.751 686.929 312.356 683.352 292.664C679.776 272.973 679.079 273.949 674.646 255.07C670.213 236.192 670.622 244.371 665.271 214.561C659.921 184.751 659.864 200.13 653.352 172.377C646.841 144.623 647.767 151.954 644.123 136.021C640.48 120.088 638.183 107.491 636.127 96.8178C634.072 86.1443 632.548 77.5871 626.743 54.0492C620.938 30.5112 622.818 28.9757 618.613 16.577C614.407 4.17831 615.555 -13.1527 608.752 -24.5691C601.95 -35.9855 603.375 -51.0511 599.526 -60.1492C595.678 -69.2472 593.676 -79.3623 587.865 -100.431C582.053 -121.5 584.628 -117.913 578.882 -139.408C573.137 -160.903 576.516 -161.693 571.966 -182.241C567.416 -202.789 567.42 -198.681 562.834 -218.28C558.248 -237.879 555.335 -240.47 552.072 -260.968C548.808 -281.466 547.605 -280.956 541.772 -296.427C535.94 -311.898 537.352 -315.211 535.128 -336.018C532.905 -356.826 531.15 -360.702 524.129 -377.124",
  "M720 450C720 450 711.433 430.82 707.745 409.428C704.056 388.035 704.937 381.711 697.503 370.916C690.069 360.121 691.274 359.999 685.371 334.109C679.469 308.22 677.496 323.883 671.24 294.303C664.984 264.724 667.608 284.849 662.065 258.116C656.522 231.383 656.357 229.024 647.442 216.172C638.527 203.319 640.134 192.925 635.555 178.727C630.976 164.529 630.575 150.179 624.994 139.987C619.413 129.794 615.849 112.779 612.251 103.074C608.654 93.3696 606.942 85.6729 603.041 63.0758C599.14 40.4787 595.242 36.9267 589.533 23.8967C583.823 10.8666 581.18 -2.12401 576.96 -14.8333C572.739 -27.5425 572.696 -37.7703 568.334 -51.3441C563.972 -64.9179 562.14 -67.2124 556.992 -93.299C551.844 -119.386 550.685 -109.743 544.056 -129.801C537.428 -149.859 534.97 -151.977 531.034 -170.076C527.099 -188.175 522.979 -185.119 519.996 -207.061C517.012 -229.004 511.045 -224.126 507.478 -247.077C503.912 -270.029 501.417 -271.033 495.534 -287C489.651 -302.968 491.488 -300.977 484.68 -326.317C477.872 -351.657 476.704 -348.494 472.792 -363.258",
  "M720 450C720 450 723.524 466.673 728.513 497.319C733.503 527.964 731.894 519.823 740.001 542.706C748.108 565.589 744.225 560.598 748.996 588.365C753.766 616.131 756.585 602.096 761.881 636.194C767.178 670.293 768.155 649.089 771.853 679.845C775.551 710.6 775.965 703.738 781.753 724.555C787.54 745.372 787.248 758.418 791.422 773.79C795.596 789.162 798.173 807.631 804.056 819.914C809.938 832.197 806.864 843.07 811.518 865.275C816.171 887.48 816.551 892.1 822.737 912.643C828.922 933.185 830.255 942.089 833.153 956.603C836.052 971.117 839.475 969.242 846.83 1003.98C854.185 1038.71 850.193 1028.86 854.119 1048.67C858.045 1068.48 857.963 1074.39 863.202 1094.94C868.44 1115.49 867.891 1108.03 874.497 1138.67C881.102 1169.31 880.502 1170.72 887.307 1186.56C894.111 1202.4 890.388 1209.75 896.507 1231.25C902.627 1252.76 902.54 1245.39 906.742 1279.23",
  "M720 450C720 450 698.654 436.893 669.785 424.902C640.916 412.91 634.741 410.601 615.568 402.586C596.396 394.571 594.829 395.346 568.66 378.206C542.492 361.067 547.454 359.714 514.087 348.978C480.721 338.242 479.79 334.731 467.646 329.846C455.502 324.96 448.63 312.156 416.039 303.755C383.448 295.354 391.682 293.73 365.021 280.975C338.36 268.219 328.715 267.114 309.809 252.575C290.903 238.036 277.185 246.984 259.529 230.958C241.873 214.931 240.502 224.403 211.912 206.241C183.323 188.078 193.288 190.89 157.03 181.714C120.772 172.538 127.621 170.109 108.253 154.714C88.8857 139.319 75.4927 138.974 56.9647 132.314C38.4366 125.654 33.8997 118.704 4.77584 106.7C-24.348 94.6959 -19.1326 90.266 -46.165 81.9082",
  "M720 450C720 450 711.596 475.85 701.025 516.114C690.455 556.378 697.124 559.466 689.441 579.079C681.758 598.693 679.099 597.524 675.382 642.732C671.665 687.94 663.4 677.024 657.844 700.179C652.288 723.333 651.086 724.914 636.904 764.536C622.723 804.158 631.218 802.853 625.414 827.056C619.611 851.259 613.734 856.28 605.94 892.262C598.146 928.244 595.403 924.314 588.884 957.785C582.364 991.255 583.079 991.176 575.561 1022.63C568.044 1054.08 566.807 1058.45 558.142 1084.32C549.476 1110.2 553.961 1129.13 542.367 1149.25C530.772 1169.37 538.268 1180.37 530.338 1207.27C522.407 1234.17 520.826 1245.53 512.156 1274.2",
  "M720 450C720 450 730.571 424.312 761.424 411.44C792.277 398.569 772.385 393.283 804.069 377.232C835.752 361.182 829.975 361.373 848.987 342.782C867.999 324.192 877.583 330.096 890.892 303.897C904.201 277.698 910.277 282.253 937.396 264.293C964.514 246.333 949.357 246.834 978.7 230.438C1008.04 214.042 990.424 217.952 1021.51 193.853C1052.6 169.753 1054.28 184.725 1065.97 158.075C1077.65 131.425 1087.76 139.068 1111.12 120.345C1134.49 101.622 1124.9 104.858 1151.67 86.3162C1178.43 67.7741 1167.09 66.2676 1197.53 47.2606C1227.96 28.2536 1225.78 23.2186 1239.27 12.9649C1252.76 2.7112 1269.32 -9.47929 1282.88 -28.5587C1296.44 -47.6381 1305.81 -41.3853 1323.82 -62.7027C1341.83 -84.0202 1340.32 -82.3794 1368.98 -98.9326",
] as const

const massageLabBackgroundLineColors = [
  "#46A5CA",
  "#8C2F2F",
  "#4FAE4D",
  "#D6590C",
  "#811010",
  "#247AFB",
  "#A534A0",
  "#A8A438",
  "#D6590C",
  "#46A29C",
  "#670F6D",
  "#D7C200",
  "#59BBEB",
  "#504F1C",
  "#55BC54",
  "#4D3568",
  "#9F39A5",
  "#363636",
  "#860909",
  "#6A286F",
  "#604483",
] as const

const massageLabCollisionBeams = [
  { x: 10, duration: 7, repeatDelay: 3, delay: 2, height: 56, rotate: 0 },
  { x: 600, duration: 3, repeatDelay: 3, delay: 4, height: 56, rotate: 0 },
  { x: 100, duration: 7, repeatDelay: 7, delay: 0, height: 24, rotate: 0 },
  { x: 400, duration: 5, repeatDelay: 14, delay: 4, height: 56, rotate: 0 },
  { x: 800, duration: 11, repeatDelay: 2, delay: 0, height: 80, rotate: 0 },
  { x: 1000, duration: 4, repeatDelay: 2, delay: 0, height: 48, rotate: 0 },
  { x: 1200, duration: 6, repeatDelay: 4, delay: 2, height: 24, rotate: 0 },
] as const

const massageLabCollisionParticles = [
  [-36, -44],
  [-28, -24],
  [-22, -58],
  [-16, -34],
  [-10, -50],
  [-4, -18],
  [6, -42],
  [12, -62],
  [18, -28],
  [24, -52],
  [32, -36],
  [38, -18],
] as const

export function MassageLabMovingGradientBackground({
  className,
  mainColor,
  orbColor,
}: BackgroundEffectProps) {
  return (
    <MovingBackground
      className={cn(styles.effectLayer, className)}
      mainColor={mainColor}
      orbColor={orbColor}
      testId="background-host-moving-gradient"
    />
  )
}

export function StaticGradientBackground({ className, staticGradient }: BackgroundEffectProps) {
  const geometry = getStaticGradientBackgroundOptionsFromChimerSettings({
    staticGradientType: staticGradient?.type,
    staticGradientColorCount: staticGradient?.colorCount,
    staticGradientAngle: staticGradient?.angle,
    staticGradientCenterX: staticGradient?.centerX,
    staticGradientCenterY: staticGradient?.centerY,
    staticGradientRadialShape: staticGradient?.radialShape,
    staticGradientRadialSize: staticGradient?.radialSize,
    staticGradientStopPositions: staticGradient?.stopPositions,
  })
  const background = buildStaticGradientCss({
    ...geometry,
    colors: staticGradient?.colors ?? STATIC_GRADIENT_SOURCE_COLORS,
  })

  return (
    <div
      className={cn(styles.effectLayer, className)}
      style={{ background }}
      data-static-gradient-type={geometry.type}
      data-static-gradient-color-count={geometry.colorCount}
      aria-hidden="true"
    />
  )
}

export function SolidColorBackground({ className, solidColor = "#FF7A1A" }: BackgroundEffectProps) {
  return (
    <div
      className={cn(styles.effectLayer, className)}
      style={{ background: solidColor }}
      data-solid-color={solidColor}
      aria-hidden="true"
    />
  )
}

export function MassageLabParticlesDraftBackground({ className }: BackgroundEffectProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null)

  useEffect(() => {
    const canvas = canvasRef.current
    const context = canvas?.getContext("2d")
    if (!canvas || !context) {
      return undefined
    }

    const reducedMotionQuery = window.matchMedia("(prefers-reduced-motion: reduce)")
    const compactViewportQuery = window.matchMedia("(max-width: 767px)")
    const particles: Particle[] = []
    let animationFrame = 0
    let initialized = false
    let pixelRatio = 1

    const resizeCanvas = () => {
      pixelRatio = Math.min(window.devicePixelRatio || 1, 1.5)
      canvas.width = Math.max(1, Math.floor(window.innerWidth * pixelRatio))
      canvas.height = Math.max(1, Math.floor(window.innerHeight * pixelRatio))
      canvas.style.width = `${window.innerWidth}px`
      canvas.style.height = `${window.innerHeight}px`
      context.setTransform(pixelRatio, 0, 0, pixelRatio, 0, 0)
    }

    const initializeParticles = () => {
      if (initialized) {
        return
      }

      initialized = true
      const count = Math.min(96, Math.max(42, Math.floor(window.innerWidth / 18)))

      for (let index = 0; index < count; index += 1) {
        particles.push({
          x: Math.random() * window.innerWidth,
          y: Math.random() * window.innerHeight,
          vx: (Math.random() - 0.5) * 0.18,
          vy: -0.08 - Math.random() * 0.18,
          size: 0.7 + Math.random() * 1.9,
          alpha: 0.18 + Math.random() * 0.58,
        })
      }
    }

    const draw = () => {
      context.clearRect(0, 0, window.innerWidth, window.innerHeight)
      context.fillStyle = "rgba(255, 255, 255, 0.74)"

      particles.forEach((particle) => {
        particle.x += particle.vx
        particle.y += particle.vy

        if (particle.y < -12) {
          particle.y = window.innerHeight + 12
          particle.x = Math.random() * window.innerWidth
        }

        if (particle.x < -12) {
          particle.x = window.innerWidth + 12
        } else if (particle.x > window.innerWidth + 12) {
          particle.x = -12
        }

        context.globalAlpha = particle.alpha
        context.beginPath()
        context.arc(particle.x, particle.y, particle.size, 0, Math.PI * 2)
        context.fill()
      })

      context.globalAlpha = 1
      animationFrame = window.requestAnimationFrame(draw)
    }

    const stopAnimation = () => {
      if (animationFrame) {
        window.cancelAnimationFrame(animationFrame)
        animationFrame = 0
      }

      canvas.hidden = true
      context.clearRect(0, 0, window.innerWidth, window.innerHeight)
    }

    const startAnimation = () => {
      if (animationFrame) {
        return
      }

      canvas.hidden = false
      resizeCanvas()
      initializeParticles()
      draw()
    }

    const updateAnimationState = () => {
      const shouldAnimate = shouldAnimateAmbientBackground({
        prefersReducedMotion: reducedMotionQuery.matches,
        compactViewport: compactViewportQuery.matches,
        documentHidden: document.hidden,
      })

      if (shouldAnimate) {
        startAnimation()
      } else {
        stopAnimation()
      }
    }

    window.addEventListener("resize", resizeCanvas)
    reducedMotionQuery.addEventListener("change", updateAnimationState)
    compactViewportQuery.addEventListener("change", updateAnimationState)
    document.addEventListener("visibilitychange", updateAnimationState)
    updateAnimationState()

    return () => {
      stopAnimation()
      window.removeEventListener("resize", resizeCanvas)
      reducedMotionQuery.removeEventListener("change", updateAnimationState)
      compactViewportQuery.removeEventListener("change", updateAnimationState)
      document.removeEventListener("visibilitychange", updateAnimationState)
    }
  }, [])

  return <canvas ref={canvasRef} className={cn(styles.effectLayer, styles.particlesCanvas, className)} />
}

export function MassageLabNoiseTextureDraftBackground({ className }: BackgroundEffectProps) {
  const id = useId()

  return (
    <svg className={cn(styles.effectLayer, styles.noiseTexture, className)} aria-hidden="true">
      <filter id={`${id}-noise`}>
        <feTurbulence baseFrequency="0.72" numOctaves="3" seed="8" type="fractalNoise" />
        <feColorMatrix type="saturate" values="0" />
        <feComponentTransfer>
          <feFuncA type="table" tableValues="0 0.46" />
        </feComponentTransfer>
      </filter>
      <rect width="100%" height="100%" filter={`url(#${id}-noise)`} />
    </svg>
  )
}

export function MassageLabGridPatternDraftBackground({ className }: BackgroundEffectProps) {
  const id = useId()
  const squares = [[4, 3], [6, 6], [9, 4], [12, 8], [15, 5], [18, 11]]

  return (
    <svg className={cn(styles.effectLayer, styles.gridPattern, className)} aria-hidden="true">
      <defs>
        <pattern id={`${id}-grid`} width="44" height="44" patternUnits="userSpaceOnUse">
          <path d="M44 0H0V44" fill="none" stroke="currentColor" strokeWidth="1" />
        </pattern>
      </defs>
      <rect width="100%" height="100%" fill={`url(#${id}-grid)`} />
      {squares.map(([x, y]) => (
        <rect key={`${x}-${y}`} x={x * 44} y={y * 44} width="43" height="43" fill="rgba(255,255,255,0.09)" />
      ))}
    </svg>
  )
}

export function MassageLabAnimatedGridDraftBackground({ className }: BackgroundEffectProps) {
  return (
    <div className={cn(styles.effectLayer, styles.animatedGrid, className)} aria-hidden="true">
      {Array.from({ length: 96 }).map((_, index) => (
        <span
          key={index}
          className={cn(
            styles.animatedGridSquare,
            highlightedGridSquares.has(index) && styles.animatedGridSquareHighlight,
          )}
          style={{ "--delay": `${(index % 12) * -0.22}s` } as CSSProperties}
        />
      ))}
    </div>
  )
}

export function MassageLabWaveCurrentBackground({ className }: BackgroundEffectProps) {
  return (
    <svg className={cn(styles.effectLayer, styles.waves, className)} viewBox="0 0 1440 900" preserveAspectRatio="none" aria-hidden="true">
      <path className={styles.wavePath} d="M-120 620C140 470 350 760 620 590C880 426 1030 514 1210 420C1360 342 1490 386 1580 316" fill="none" stroke="rgba(113, 168, 255, 0.48)" strokeWidth="38" />
      <path className={styles.wavePath} d="M-80 468C220 300 360 555 600 430C800 326 1010 288 1185 360C1350 428 1468 332 1550 250" fill="none" stroke="rgba(255, 122, 26, 0.24)" strokeWidth="30" />
      <path className={styles.wavePath} d="M-120 748C180 625 370 770 620 700C870 630 1040 728 1250 590C1390 500 1495 548 1580 470" fill="none" stroke="rgba(255, 255, 255, 0.15)" strokeWidth="24" />
    </svg>
  )
}

export function MassageLabElectricMistBackground({ className }: BackgroundEffectProps) {
  return <div className={cn(styles.effectLayer, styles.electricMist, className)} aria-hidden="true" />
}

const DEFAULT_MASSAGE_LAB_AURORA = Object.freeze({
  backgroundColor: "#09090B",
  colors: Object.freeze(["#3B82F6", "#A5B4FC", "#93C5FD", "#DDD6FE", "#60A5FA"]),
  speed: 1,
  intensity: 0.5,
  blur: 10,
  reach: 70,
})

const DEFAULT_MASSAGE_LAB_DOTTED_GLOW = Object.freeze({
  backgroundColor: "#050505",
  dotColor: "#E6EEFF",
  glowColor: "#00AAFF",
  speed: 1,
  dotSize: 1.7,
  dotSpacing: 14,
  opacity: 0.58,
  glowStrength: 6,
})

const MASSAGE_LAB_BUBBLE_SOURCE_BACKGROUND =
  "linear-gradient(135deg, #2e1065 0%, #1e3a8a 100%)"

const DEFAULT_MASSAGE_LAB_BUBBLE = Object.freeze({
  paletteMode: "source" as const,
  backgroundColor: "#2E1065",
  colors: Object.freeze(["#1271FF", "#DD4AFF", "#00DCFF", "#C83232", "#B4B432"]),
  speed: 1,
  intensity: 1,
  size: 1,
  blur: 40,
  blendStrength: 18,
})

const MASSAGE_LAB_BACKGROUND_BEAMS_SOURCE_BACKGROUND =
  "radial-gradient(circle at 52% 46%, rgba(24, 204, 252, 0.12), transparent 34%), radial-gradient(circle at 70% 22%, rgba(174, 72, 255, 0.12), transparent 30%), linear-gradient(145deg, #050505, #0a0e18)"

const DEFAULT_MASSAGE_LAB_BACKGROUND_BEAMS = Object.freeze({
  paletteMode: "source" as const,
  backgroundColor: "#050505",
  colors: Object.freeze(["#18CCFC", "#6344F5", "#AE48FF"]),
  speed: 1,
  intensity: 0.82,
  beamWidth: 0.6,
  glowStrength: 10,
})

const MASSAGE_LAB_COLLISION_BEAMS_SOURCE_BACKGROUND =
  "radial-gradient(circle at 52% 46%, rgba(99, 102, 241, 0.14), transparent 34%), radial-gradient(circle at 70% 22%, rgba(168, 85, 247, 0.12), transparent 30%), linear-gradient(180deg, #050505 0%, #080b13 56%, #111827 100%)"

const DEFAULT_MASSAGE_LAB_COLLISION_BEAMS = Object.freeze({
  paletteMode: "source" as const,
  backgroundColor: "#050505",
  beamColor: "#6366F1",
  accentColor: "#A855F7",
  particleColor: "#818CF8",
  surfaceColor: "#E2E8F0",
  speed: 1,
  intensity: 1,
  beamWidth: 1,
  burstSize: 1,
})

const MASSAGE_LAB_GLOWING_STARS_SOURCE_BACKGROUND =
  "radial-gradient(circle at 52% 42%, rgba(59, 130, 246, 0.11), transparent 34%), radial-gradient(circle at 24% 82%, rgba(255, 122, 26, 0.07), transparent 30%), linear-gradient(110deg, #141414 0.6%, #050505 100%)"

const DEFAULT_MASSAGE_LAB_GLOWING_STARS = Object.freeze({
  paletteMode: "source" as const,
  backgroundColor: "#050505",
  starColor: "#666666",
  peakColor: "#FFFFFF",
  afterglowColor: "#EAF6FF",
  glowCoreColor: "#3B82F6",
  glowAuraColor: "#60A5FA",
  speed: 1,
  intensity: 0.94,
  activeStars: 5,
  starSize: 1,
  glowStrength: 1,
})

const MASSAGE_LAB_METEORS_SOURCE_BACKGROUND =
  "radial-gradient(circle at 50% 38%, rgba(100, 116, 139, 0.14), transparent 34%), radial-gradient(circle at 22% 78%, rgba(255, 122, 26, 0.08), transparent 30%), linear-gradient(145deg, #050505, #081018 62%, #050505)"

const DEFAULT_MASSAGE_LAB_METEORS = Object.freeze({
  paletteMode: "source" as const,
  backgroundColor: "#050505",
  meteorColor: "#64748B",
  tailColor: "#64748B",
  glowColor: "#94A3B8",
  edgeColor: "#FFFFFF",
  speed: 1,
  intensity: 0.82,
  count: 28,
  size: 2,
  tailLength: 50,
})

// AtmoShaper Aurora Field by Manu Arora, adapted as an internal AtmoShaper premium visual effect.
export function MassageLabAuroraBackground({
  className,
  massageLabAurora,
}: BackgroundEffectProps) {
  const resolved = resolveMassageLabAuroraOptions(massageLabAurora)
  const [colorOne, colorTwo, colorThree, colorFour, colorFive] = resolved.colors
  const style = {
    "--ml-aurora-background": resolved.backgroundColor,
    "--massage-lab-aurora": `repeating-linear-gradient(100deg, ${colorOne} 10%, ${colorTwo} 15%, ${colorThree} 20%, ${colorFour} 25%, ${colorFive} 30%)`,
    "--ml-aurora-animation-duration": `${60 / resolved.speed}s`,
    "--ml-aurora-opacity": resolved.intensity,
    "--ml-aurora-blur": `${resolved.blur}px`,
    "--ml-aurora-reach": `${resolved.reach}%`,
  } as CSSProperties

  return (
    <div
      className={cn(styles.effectLayer, styles.massageLabAurora, className)}
      style={style}
      aria-hidden="true"
    >
      <div className={styles.massageLabAuroraField} />
    </div>
  )
}

// AtmoShaper Dotted Glow by Manu Arora, adapted as an internal AtmoShaper premium visual effect.
export function MassageLabDottedGlowBackground({
  className,
  massageLabDottedGlow,
  onRenderReadyChange,
  reduceMotion = false,
  dottedGlowClockWebGL = false,
  onDottedGlowClockFailure,
}: BackgroundEffectProps) {
  const containerRef = useRef<HTMLDivElement | null>(null)
  const canvasRef = useRef<HTMLCanvasElement | null>(null)

  const motionPaused = useRef(reduceMotion)
  const reconcileMotion = useRef<(() => void) | null>(null)

  useEffect(() => {
    motionPaused.current = reduceMotion
    reconcileMotion.current?.()
  }, [reduceMotion])
  const resolved = resolveMassageLabDottedGlowOptions(massageLabDottedGlow)

  useEffect(() => {
    const container = containerRef.current
    const canvas = canvasRef.current
    const context = canvas?.getContext("2d")
    if (!container || !canvas || !context) {
      return undefined
    }

    const reducedMotionQuery = window.matchMedia("(prefers-reduced-motion: reduce)")
    const compactViewportQuery = window.matchMedia("(max-width: 767px)")
    const gap = resolved.dotSpacing
    const radius = resolved.dotSize
    const opacity = resolved.opacity
    // Keep the source renderer's internal color alpha while allowing the
    // shared palette to replace each concrete RGB role.
    const baseColor = hexColorWithAlpha(resolved.dotColor, 0.74)
    const glowColor = hexColorWithAlpha(resolved.glowColor, 0.86)
    let animationFrame = 0
    let resizeRetryFrame = 0
    let dots: DottedGlowDot[] = []
    let shouldRun = false
    let pixelRatio = 1
    let canvasWidth = 0
    let canvasHeight = 0
    let reportedReady = false
    let hasFrame = false
    let lastPaintTime: number | undefined

    let clockBatchAttempt: { dots: DottedGlowDot[] } | undefined
    let clockBatchRecoveryPending = false
    let authoredContextRecovery: "bridge" | "renderer" | undefined
    let authoredRecoveryDeadline: number | undefined
    let clockBatch: DottedGlowClockBatch | undefined
    let batchSurface: HTMLCanvasElement | undefined
    const clockBatchControls = dottedGlowClockWebGL && gap === 14 && radius === 1.7
      && opacity === 0.58 && resolved.glowStrength === 6 && resolved.speed === 1
    const clockBatchResolution = clockBatchControls ? window.matchMedia("(resolution: 3.5dppx)") : undefined
    const canUseClockBatch = () => clockBatchControls && canvasWidth === 846 && canvasHeight === 412
      && window.devicePixelRatio === 3.5 && pixelRatio === 2

    const detachBatchSurface = () => {
      if (!batchSurface?.isConnected) return
      batchSurface.remove()
      canvas.style.removeProperty("display")
    }

    const releaseClockBatch = () => {
      detachBatchSurface()
      batchSurface?.removeEventListener("webglcontextlost", handleBatchContextLoss)
      clockBatch?.dispose()
      clockBatch = undefined
      batchSurface = undefined
    }

    // A new eligible visit needs a fresh attempt even when DPR left the Canvas
    // backing unchanged. Allocation and paint failures keep the current attempt.
    const leaveClockBatchProfile = () => {
      clockBatchAttempt = undefined
      if (clockBatch) hasFrame = false
      // Leaving the GPU profile still requires a painted Canvas handoff.
      if (batchSurface?.isConnected) clockBatchRecoveryPending = true
      releaseClockBatch()
    }

    const handleBatchContextLoss = () => {
      clockBatchRecoveryPending = true
      releaseClockBatch()
      // The bridge waits for the authored Canvas frame if visibility wins.
      container.dataset.activeRenderer = "canvas-2d-pending"
      if (canvas.hidden || document.hidden) {
        hideCanvas()
        return
      }
      paintFrame(lastPaintTime ?? performance.now())
    }

    const prepareClockBatch = () => {
      if (clockBatchAttempt || !canUseClockBatch()) return
      const attempt = { dots }
      clockBatchAttempt = attempt
      void import("./dotted-glow-clock-batch").then(async ({ createDottedGlowClockBatch }) => {
        if (clockBatchAttempt !== attempt || !canUseClockBatch()) return
        const surface = document.createElement("canvas")
        surface.className = canvas.className
        surface.dataset.dottedGlowClockWebgl = ""
        surface.dataset.webglContextFallback = "canvas-2d"
        surface.width = canvas.width
        surface.height = canvas.height
        const batch = await createDottedGlowClockBatch(surface, attempt.dots, {
          ratio: pixelRatio, radius, baseColor, glowColor, glowStrength: resolved.glowStrength, opacity, speed: resolved.speed,
        })
        if (!batch) return
        // A resize or unmount can win while the optional bitmap is being prepared.
        if (clockBatchAttempt !== attempt || !canUseClockBatch()) {
          batch.dispose()
          return
        }
        batchSurface = surface
        clockBatch = batch
        surface.addEventListener("webglcontextlost", handleBatchContextLoss)
        if (canvas.hidden || document.hidden) return
        if (motionPaused.current) {
          paintFrame(lastPaintTime ?? performance.now())
        } else if (!shouldRun) {
          // The Canvas may have stopped the loop while the GPU atlas was pending.
          updateAnimationState()
        }
      }).catch(() => undefined)
    }

    const paintClockBatch = (now: number) => {
      if (!clockBatch || !batchSurface) return false
      if (!canUseClockBatch()) {
        leaveClockBatchProfile()
        return false
      }
      let painted = false
      try { painted = clockBatch.paint(now) } catch { /* Canvas can still recover an optional GPU failure. */ }
      if (!painted) {
        clockBatchRecoveryPending = true
        releaseClockBatch()
        return false
      }
      if (!batchSurface.isConnected) {
        canvas.style.display = "none"
        canvas.after(batchSurface)
      }
      return true
    }

    const regenerateDots = (width: number, height: number) => {
      dots = []
      const columns = Math.ceil(width / gap) + 2
      const rows = Math.ceil(height / gap) + 2

      for (let column = -1; column < columns; column += 1) {
        for (let row = -1; row < rows; row += 1) {
          dots.push({
            x: column * gap + (row % 2 === 0 ? 0 : gap * 0.5),
            y: row * gap,
            phase: Math.random() * Math.PI * 2,
            speed: 0.42 + Math.random() * 0.88,
          })
        }
      }
    }

    const measureCanvasArea = () => {
      const containerRect = container.getBoundingClientRect()
      const parentRect = container.parentElement?.getBoundingClientRect()
      const viewportWidth = window.visualViewport?.width ?? window.innerWidth
      const viewportHeight = window.visualViewport?.height ?? window.innerHeight
      const measuredWidth =
        containerRect.width >= 32 ? containerRect.width : parentRect && parentRect.width >= 32 ? parentRect.width : viewportWidth
      const measuredHeight =
        containerRect.height >= 32 ? containerRect.height : parentRect && parentRect.height >= 32 ? parentRect.height : viewportHeight

      return {
        width: Math.max(1, Math.floor(measuredWidth)),
        height: Math.max(1, Math.floor(measuredHeight)),
      }
    }

    const resizeCanvas = () => {
      const { width, height } = measureCanvasArea()
      if (width < 32 || height < 32) {
        leaveClockBatchProfile()
        return false
      }

      const nextPixelRatio = Math.min(Math.max(window.devicePixelRatio || 1, 1), 2)
      if (canvasWidth === width && canvasHeight === height && pixelRatio === nextPixelRatio) {
        if (canUseClockBatch()) {
          prepareClockBatch()
        } else {
          leaveClockBatchProfile()
        }
        return true
      }

      leaveClockBatchProfile()
      canvasWidth = width
      canvasHeight = height
      pixelRatio = nextPixelRatio
      canvas.width = Math.floor(width * pixelRatio)
      canvas.height = Math.floor(height * pixelRatio)
      context.setTransform(pixelRatio, 0, 0, pixelRatio, 0, 0)
      regenerateDots(width, height)
      hasFrame = false
      prepareClockBatch()

      return true
    }

    const requestResizeRetry = () => {
      if (resizeRetryFrame) {
        return
      }

      resizeRetryFrame = window.requestAnimationFrame(() => {
        resizeRetryFrame = 0
        if (!shouldRun) {
          return
        }

        if (!resizeCanvas()) {
          requestResizeRetry()
          return
        }

        if (!animationFrame) {
          animationFrame = window.requestAnimationFrame(draw)
        }
      })
    }

    const paintAuthoredFrame = (now: number) => {
      const width = canvasWidth || canvas.width / pixelRatio
      const height = canvasHeight || canvas.height / pixelRatio
      context.clearRect(0, 0, width, height)

      context.fillStyle = baseColor
      const time = (now / 1000) * resolved.speed

      dots.forEach((dot) => {
        const phase = (time * dot.speed + dot.phase) % 2
        const linearPulse = phase < 1 ? phase : 2 - phase
        const alpha = 0.18 + 0.62 * linearPulse

        context.globalAlpha = alpha * opacity
        if (alpha > 0.58) {
          context.shadowColor = glowColor
          context.shadowBlur = resolved.glowStrength * ((alpha - 0.58) / 0.42)
        } else {
          context.shadowColor = "transparent"
          context.shadowBlur = 0
        }

        context.beginPath()
        context.arc(dot.x, dot.y, radius, 0, Math.PI * 2)
        context.fill()
      })

      context.globalAlpha = 1
      context.shadowColor = "transparent"
      context.shadowBlur = 0
    }

    const cancelAuthoredRecoveryDeadline = () => {
      if (authoredRecoveryDeadline === undefined) return
      window.clearTimeout(authoredRecoveryDeadline)
      authoredRecoveryDeadline = undefined
    }

    const waitForVisibleAuthoredRecovery = () => {
      if (authoredRecoveryDeadline !== undefined) return
      container.dataset.activeRenderer = "canvas-2d-pending"
      authoredRecoveryDeadline = window.setTimeout(() => {
        authoredRecoveryDeadline = undefined
        if (document.hidden || canvas.hidden) return
        authoredContextRecovery = undefined
        container.dataset.activeRenderer = "unavailable"
        onDottedGlowClockFailure?.()
      }, 750)
    }

    const paintFrame = (now: number) => {
      const paintedOnGpu = paintClockBatch(now)
      if (!paintedOnGpu) {
        if (context.isContextLost?.()) {
          if (dottedGlowClockWebGL && !authoredContextRecovery) {
            container.dataset.activeRenderer = "unavailable"
          }
          invalidateFrame()
          cancelAnimation()
          if (!document.hidden && !canvas.hidden) {
            if (authoredContextRecovery === "renderer") {
              waitForVisibleAuthoredRecovery()
            } else if (clockBatchRecoveryPending && !authoredContextRecovery) {
              // A detached surface's loss event cannot reach the native bridge.
              onDottedGlowClockFailure?.()
            }
          }
          return
        }
        paintAuthoredFrame(now)
      }
      clockBatchRecoveryPending = false
      authoredContextRecovery = undefined
      cancelAuthoredRecoveryDeadline()
      if (dottedGlowClockWebGL) container.dataset.activeRenderer = paintedOnGpu ? "webgl" : "canvas-2d"
      hasFrame = true
      lastPaintTime = now
      // Wait for a sized canvas and the first complete dot field.
      if (onRenderReadyChange && !reportedReady) {
        reportedReady = true
        onRenderReadyChange(true)
      }
    }

    const draw = (now: number) => {
      if (!shouldRun) return
      paintFrame(now)
      if (shouldRun) animationFrame = window.requestAnimationFrame(draw)
    }

    const paintPausedFrame = () => {
      // Preserve the last visible phase, including when a new backing is
      // needed after a real resize. Duplicate size observations do no work.
      if (!hasFrame) paintFrame(lastPaintTime ?? performance.now())
    }

    const cancelAnimation = () => {
      shouldRun = false
      if (animationFrame) {
        window.cancelAnimationFrame(animationFrame)
        animationFrame = 0
      }

      if (resizeRetryFrame) {
        window.cancelAnimationFrame(resizeRetryFrame)
        resizeRetryFrame = 0
      }
    }

    const invalidateFrame = () => {
      hasFrame = false
      if (reportedReady) {
        reportedReady = false
        onRenderReadyChange?.(false)
      }
    }

    const hideCanvas = () => {
      cancelAnimation()
      cancelAuthoredRecoveryDeadline()
      // A Canvas loss was harmless while the GPU painted. If it is still lost
      // when the GPU detaches, Shimmer must own a later visible handoff.
      if (batchSurface?.isConnected && context.isContextLost?.()) authoredContextRecovery ??= "renderer"
      detachBatchSurface()
      invalidateFrame()
      canvas.hidden = true
      context.clearRect(0, 0, canvas.width / pixelRatio, canvas.height / pixelRatio)
    }

    const startAnimation = () => {
      if (shouldRun) {
        return
      }

      shouldRun = true
      canvas.hidden = false
      if (!resizeCanvas()) {
        requestResizeRetry()
        return
      }

      animationFrame = window.requestAnimationFrame(draw)
    }

    const updateAnimationState = () => {
      const shouldAnimate = shouldAnimateAmbientBackground({
        prefersReducedMotion: reducedMotionQuery.matches,
        compactViewport: compactViewportQuery.matches,
        // This canvas scales dot count with viewport size, so compact windows should not drop to a blank background.
        allowCompactViewport: true,
        documentHidden: document.hidden,
      })

      if (!document.hidden && motionPaused.current) {
        cancelAnimation()
        canvas.hidden = false
        if (resizeCanvas()) paintPausedFrame()
      } else if (shouldAnimate) {
        startAnimation()
      } else {
        hideCanvas()
      }
    }

    const handleResize = () => {
      if (canvas.hidden) {
        if (clockBatchAttempt && !canUseClockBatch()) leaveClockBatchProfile()
        return
      }

      if (resizeCanvas()) {
        if (motionPaused.current) paintPausedFrame()
      } else if (shouldRun) {
        requestResizeRetry()
      }
    }

    const resizeObserver = new ResizeObserver(() => {
      handleResize()
    })

    const handleContextLost = () => {
      // A visible GPU batch still owns the frame when its hidden fallback is lost.
      if (batchSurface?.isConnected) return
      if (dottedGlowClockWebGL) {
        // Hiding detaches the GPU surface without changing its marker. The bridge
        // ignores Canvas loss in that state, so Shimmer owns that recovery window.
        authoredContextRecovery ??= container.dataset.activeRenderer === "webgl" ? "renderer" : "bridge"
        container.dataset.activeRenderer = "canvas-2d-pending"
      }
      invalidateFrame()
      cancelAnimation()
    }

    const handleContextRestored = () => {
      // Restored contexts start with default drawing state and a blank backing.
      context.setTransform(pixelRatio, 0, 0, pixelRatio, 0, 0)
      hasFrame = false
      updateAnimationState()
    }

    resizeObserver.observe(container)
    canvas.addEventListener("contextlost", handleContextLost)
    canvas.addEventListener("contextrestored", handleContextRestored)
    window.addEventListener("resize", handleResize)
    clockBatchResolution?.addEventListener("change", handleResize)
    reducedMotionQuery.addEventListener("change", updateAnimationState)
    compactViewportQuery.addEventListener("change", updateAnimationState)
    document.addEventListener("visibilitychange", updateAnimationState)
    reconcileMotion.current = updateAnimationState
    updateAnimationState()

    return () => {
      clockBatchAttempt = undefined
      releaseClockBatch()
      reconcileMotion.current = null
      hideCanvas()
      if (dottedGlowClockWebGL) delete container.dataset.activeRenderer
      canvas.removeEventListener("contextlost", handleContextLost)
      canvas.removeEventListener("contextrestored", handleContextRestored)
      resizeObserver.disconnect()
      window.removeEventListener("resize", handleResize)
      clockBatchResolution?.removeEventListener("change", handleResize)
      reducedMotionQuery.removeEventListener("change", updateAnimationState)
      compactViewportQuery.removeEventListener("change", updateAnimationState)
      document.removeEventListener("visibilitychange", updateAnimationState)
    }
  }, [dottedGlowClockWebGL, onDottedGlowClockFailure, onRenderReadyChange, resolved.dotColor, resolved.dotSize, resolved.dotSpacing, resolved.glowColor, resolved.glowStrength, resolved.opacity, resolved.speed])

  return (
    <div
      ref={containerRef}
      className={cn(styles.effectLayer, styles.dottedGlowLayer, className)}
      style={{ backgroundColor: resolved.backgroundColor }}
      aria-hidden="true"
    >
      <canvas ref={canvasRef} className={styles.dottedGlowCanvas}
        data-dotted-glow-clock-canvas={dottedGlowClockWebGL ? "" : undefined} />
    </div>
  )
}

// AtmoShaper Background Animated Gradient by Manu Arora, adapted as an internal AtmoShaper premium visual effect.
export function MassageLabGradientAnimationBackground({
  className,
  gradientAnimation,
}: BackgroundEffectProps) {
  const generatedId = useId()
  const filterId = `ml-gradient-goo-${generatedId.replace(/[^a-zA-Z0-9_-]/g, "")}`
  const [isSafari, setIsSafari] = useState(false)
  const resolved = resolveGradientAnimationOptions(gradientAnimation)
  const style = {
    "--ml-gradient-background-start": resolved.backgroundStartColor,
    "--ml-gradient-background-end": resolved.backgroundEndColor,
    "--ml-gradient-first-color": hexToRgbTriplet(resolved.firstColor),
    "--ml-gradient-second-color": hexToRgbTriplet(resolved.secondColor),
    "--ml-gradient-third-color": hexToRgbTriplet(resolved.thirdColor),
    "--ml-gradient-fourth-color": hexToRgbTriplet(resolved.fourthColor),
    "--ml-gradient-fifth-color": hexToRgbTriplet(resolved.fifthColor),
    "--ml-gradient-size": `${resolved.size}%`,
    "--ml-gradient-offset": `${resolved.size / -2}%`,
    "--ml-gradient-size-small": `${resolved.size * 0.72}%`,
    "--ml-gradient-offset-small": `${resolved.size * -0.36}%`,
    "--ml-gradient-size-medium": `${resolved.size * 0.8}%`,
    "--ml-gradient-offset-medium": `${resolved.size * -0.4}%`,
    "--ml-gradient-first-duration": `${30 / resolved.speed}s`,
    "--ml-gradient-second-duration": `${20 / resolved.speed}s`,
    "--ml-gradient-third-duration": `${40 / resolved.speed}s`,
    "--ml-gradient-fourth-duration": `${40 / resolved.speed}s`,
    "--ml-gradient-fifth-duration": `${20 / resolved.speed}s`,
    "--ml-gradient-filter": isSafari ? "blur(40px)" : `url(#${filterId}) blur(40px)`,
  } as CSSProperties

  useEffect(() => {
    setIsSafari(/^((?!chrome|android).)*safari/i.test(navigator.userAgent))
  }, [])

  return (
    <div className={cn(styles.effectLayer, styles.massageLabGradientAnimation, className)} style={style} aria-hidden="true">
      <svg className={styles.gradientAnimationFilterSvg} focusable="false" aria-hidden="true">
        <filter id={filterId}>
          <feGaussianBlur in="SourceGraphic" stdDeviation="10" result="blur" />
          <feColorMatrix
            in="blur"
            mode="matrix"
            values="1 0 0 0 0  0 1 0 0 0  0 0 1 0 0  0 0 0 18 -8"
            result="goo"
          />
          <feBlend in="SourceGraphic" in2="goo" />
        </filter>
      </svg>
      <div className={styles.gradientAnimationField}>
        <span className={cn(styles.gradientAnimationBlob, styles.gradientAnimationBlobFirst)} />
        <span className={cn(styles.gradientAnimationBlob, styles.gradientAnimationBlobSecond)} />
        <span className={cn(styles.gradientAnimationBlob, styles.gradientAnimationBlobThird)} />
        <span className={cn(styles.gradientAnimationBlob, styles.gradientAnimationBlobFourth)} />
        <span className={cn(styles.gradientAnimationBlob, styles.gradientAnimationBlobFifth)} />
      </div>
    </div>
  )
}

// AtmoShaper Beam Field by Manu Arora, adapted as an internal AtmoShaper premium visual effect.
export function MassageLabBackgroundBeams({
  className,
  massageLabBackgroundBeams,
  enableRoamingSweepCanvas = false,
  reduceMotion = false,
  groupGlowForComparison = false,
}: BackgroundEffectProps & {
  /** Applies glow to the composed arcs for the development performance comparison. */
  groupGlowForComparison?: boolean
}) {
  const hostRef = useRef<HTMLDivElement>(null)
  const svgRef = useRef<SVGSVGElement>(null)
  const generatedId = useId()
  const gradientIdPrefix = `ml-background-beams-${generatedId.replace(/[^a-zA-Z0-9_-]/g, "")}`
  const resolved = resolveMassageLabBackgroundBeamsOptions(massageLabBackgroundBeams)
  const [colorOne, colorTwo, colorThree] = resolved.colors
  const { beamWidth, glowStrength, speed } = resolved
  const glowColor = hexColorWithAlpha(colorOne, 0.12)
  const stopColorValues = [colorOne, colorOne, colorTwo, colorThree]

  useEffect(() => {
    const host = hostRef.current
    const svg = svgRef.current
    if (!enableRoamingSweepCanvas || !host || !svg) return
    const pauseForMotion = reduceMotion && !svg.animationsPaused()
    if (pauseForMotion) svg.pauseAnimations()
    const stopColors = [colorOne, colorOne, colorTwo, colorThree].map(
      (color, index) => hexColorWithAlpha(color, ROAMING_SWEEP_STOPS[index][1]),
    )
    const dispose = mountRoamingSweepCanvas(svg, host, {
      paths: massageLabBeamPaths, speed, strokeWidth: beamWidth,
      stopColors, glowRadius: glowStrength, glowColor,
    })
    return () => {
      dispose?.()
      if (pauseForMotion) svg.unpauseAnimations()
    }
  }, [beamWidth, colorOne, colorTwo, colorThree, enableRoamingSweepCanvas, glowColor, glowStrength, reduceMotion, speed])

  const style = {
    "--ml-background-beams-background": resolved.paletteMode === "source"
      ? MASSAGE_LAB_BACKGROUND_BEAMS_SOURCE_BACKGROUND
      : resolved.backgroundColor,
    "--ml-background-beams-opacity": resolved.intensity,
    "--ml-background-beams-stroke-width": resolved.beamWidth,
    "--ml-background-beams-glow-strength": `${resolved.glowStrength}px`,
    "--ml-background-beams-glow-color": glowColor,
  } as CSSProperties

  const paths = massageLabBeamPaths.map((path, index) => (
    <path
      key={`${path}-${index}`}
      d={path}
      className={styles.backgroundBeamPath}
      strokeOpacity={ROAMING_SWEEP_STROKE_OPACITY}
      stroke={`url(#${gradientIdPrefix}-${index})`}
    />
  ))

  return (
    <div
      className={cn(styles.effectLayer, styles.massageLabBackgroundBeams, className)}
      style={style}
      aria-hidden="true"
      ref={hostRef}
      data-active-renderer={enableRoamingSweepCanvas ? "svg" : undefined}
    >
      <svg
        className={styles.backgroundBeamsSvg}
        viewBox="0 0 696 316"
        preserveAspectRatio="xMidYMid slice"
        focusable="false"
        ref={svgRef}
      >
        <defs>
          {massageLabBeamPaths.map((_, index) => {
            const { period, delay } = getRoamingSweepTiming(index, speed)
            const gradientId = `${gradientIdPrefix}-${index}`

            return (
              <linearGradient
                key={gradientId}
                id={gradientId}
                {...ROAMING_SWEEP_BASE_ATTRIBUTES}
                gradientUnits="userSpaceOnUse"
              >
                {ROAMING_SWEEP_STOPS.map(([offset, opacity], stopIndex) => (
                  <stop
                    key={offset}
                    offset={`${offset}%`}
                    stopColor={stopColorValues[stopIndex]}
                    stopOpacity={opacity}
                  />
                ))}
                {ROAMING_SWEEP_TRACKS.map(([name, , start, middle]) => (
                  <animate
                    key={name}
                    attributeName={name}
                    values={`${start}%;${middle}%;${start}%`}
                    dur={`${period}s`}
                    begin={`${delay}s`}
                    repeatCount="indefinite"
                  />
                ))}
              </linearGradient>
            )
          })}
        </defs>
        {groupGlowForComparison
          ? <g className={styles.backgroundBeamsGroupedGlow}>{paths}</g>
          : paths}
      </svg>
    </div>
  )
}

// AtmoShaper Collision Beams by Manu Arora, adapted as an internal AtmoShaper premium visual effect.
export function MassageLabBackgroundBeamsWithCollision({
  className,
  massageLabCollisionBeams: collisionBeamOptions,
}: BackgroundEffectProps) {
  const resolved = resolveMassageLabCollisionBeamsOptions(collisionBeamOptions)
  const rootStyle = {
    "--ml-collision-background": resolved.paletteMode === "source"
      ? MASSAGE_LAB_COLLISION_BEAMS_SOURCE_BACKGROUND
      : resolved.backgroundColor,
    "--ml-collision-beam-color": resolved.beamColor,
    "--ml-collision-accent-color": resolved.accentColor,
    "--ml-collision-particle-color": resolved.particleColor,
    "--ml-collision-surface-color": resolved.surfaceColor,
    "--ml-collision-beam-glow": hexColorWithAlpha(resolved.beamColor, 0.42),
    "--ml-collision-beam-glow-soft": hexColorWithAlpha(resolved.beamColor, 0.22),
    "--ml-collision-accent-glow": hexColorWithAlpha(resolved.accentColor, 0.22),
    "--ml-collision-accent-glow-soft": hexColorWithAlpha(resolved.accentColor, 0.12),
    "--ml-collision-particle-glow": hexColorWithAlpha(resolved.particleColor, 0.42),
    "--ml-collision-surface-line": hexColorWithAlpha(resolved.surfaceColor, 0.66),
    "--ml-collision-surface-inset": hexColorWithAlpha(resolved.surfaceColor, 0.08),
    "--ml-collision-intensity": resolved.intensity,
    "--ml-collision-beam-width": `${resolved.beamWidth}px`,
    "--ml-collision-burst-scale": resolved.burstSize,
    "--ml-collision-still-time": `${8 / resolved.speed}s`,
  } as CSSProperties

  return (
    <div
      className={cn(styles.effectLayer, styles.massageLabBackgroundBeamsCollision, className)}
      style={rootStyle}
      aria-hidden="true"
    >
      <div className={styles.collisionEffects}>
        <div className={styles.collisionBeamsLayer}>
          {massageLabCollisionBeams.map((beam, beamIndex) => {
            const cycle = (beam.duration + beam.repeatDelay) / resolved.speed
            const beamX = `${Math.min(98, Math.max(2, (beam.x / 1200) * 100))}%`
            const style = {
              "--ml-collision-beam-x": beamX,
              "--ml-collision-beam-height": `${beam.height}px`,
              "--ml-collision-beam-cycle": `${cycle}s`,
              "--ml-collision-beam-delay": `${beam.delay / resolved.speed}s`,
              "--ml-collision-beam-rotate": `${beam.rotate}deg`,
            } as CSSProperties

            return (
              <span key={`beam-${beamIndex}`} className={styles.collisionBeam} style={style} />
            )
          })}
        </div>

        {massageLabCollisionBeams.map((beam, beamIndex) => {
          const cycle = (beam.duration + beam.repeatDelay) / resolved.speed
          const beamX = `${Math.min(98, Math.max(2, (beam.x / 1200) * 100))}%`
          const style = {
            "--ml-collision-beam-x": beamX,
            "--ml-collision-beam-cycle": `${cycle}s`,
            "--ml-collision-beam-delay": `${beam.delay / resolved.speed}s`,
          } as CSSProperties

          return (
            <span key={`collision-${beamIndex}`} className={styles.collisionExplosion} style={style}>
              <span className={styles.collisionExplosionGlow} />
              {massageLabCollisionParticles.map(([x, y], particleIndex) => (
                <span
                  key={`${beamIndex}-${particleIndex}`}
                  className={styles.collisionParticle}
                  style={{
                    "--ml-collision-particle-x": `${x}px`,
                    "--ml-collision-particle-y": `${y}px`,
                  } as CSSProperties}
                />
              ))}
            </span>
          )
        })}

        <div className={styles.collisionSurface} />
      </div>
    </div>
  )
}

// AtmoShaper Light Lines by Manu Arora, adapted as an internal AtmoShaper premium visual effect.
export function MassageLabBackgroundLines({
  className,
  backgroundLines,
  signalCometsClockWebGL,
  reduceMotion = false,
}: BackgroundEffectProps) {
  const rootRef = useRef<HTMLDivElement | null>(null)
  const svgRef = useRef<SVGSVGElement | null>(null)
  const resolved = resolveBackgroundLinesOptions(backgroundLines)
  // Home Clock saves one foreground role. Keep the complete authored cycle
  // when that role is edited over Source, including the cycle's later repeat.
  const lineColors = resolved.paletteMode === "source"
    ? massageLabBackgroundLineColors
    : resolved.sourceBackdrop
      ? [resolved.colors[0], ...massageLabBackgroundLineColors.slice(1)]
      : resolved.colors
  const defaultControls = resolved.count === DEFAULT_BACKGROUND_LINES.count
    && resolved.duration === DEFAULT_BACKGROUND_LINES.duration
    && resolved.intensity === DEFAULT_BACKGROUND_LINES.intensity
    && resolved.lineWidth === DEFAULT_BACKGROUND_LINES.lineWidth
    && resolved.glowStrength === DEFAULT_BACKGROUND_LINES.glowStrength
  // The packaged role adapter changes the backdrop and first path color on
  // the measured preset. The other five roles must still use their source colors.
  const installedPalette = resolved.paletteMode === "resolved" && !resolved.sourceBackdrop
    && resolved.backgroundColor.toLowerCase() === "#f083b7"
    && resolved.colors.every((color, index) => color.toLowerCase()
      === (index === 0 ? "#79e5fa" : BACKGROUND_LINES_SOURCE_COLORS[index]?.toLowerCase()))
  const eligiblePalette = resolved.paletteMode === "source"
    || (signalCometsClockWebGL === "installed-s22" && installedPalette)

  useLayoutEffect(() => {
    const root = rootRef.current
    const svg = svgRef.current
    if (!signalCometsClockWebGL || !defaultControls || !eligiblePalette || reduceMotion || !root || !svg) return
    let current = true
    let stop: (() => void) | undefined
    void import("./signal-comets-webgl").then(({ observeSignalComets }) => {
      if (current) stop = observeSignalComets(root, svg, signalCometsClockWebGL)
    }).catch(() => {
      // The authored SVG remains visible if the optional renderer cannot load.
    })
    return () => {
      current = false
      stop?.()
    }
  }, [signalCometsClockWebGL, defaultControls, eligiblePalette, reduceMotion])

  const rootStyle = {
    "--ml-background-lines-background": resolved.paletteMode === "source" || resolved.sourceBackdrop
      ? MASSAGE_LAB_BACKGROUND_LINES_SOURCE_BACKGROUND
      : resolved.backgroundColor,
    "--ml-background-lines-intensity": resolved.intensity,
    "--ml-background-line-width": resolved.lineWidth,
    "--ml-background-line-glow": `${resolved.glowStrength}px`,
  } as CSSProperties

  const renderPaths = (pass: 0 | 1) => (
    massageLabBackgroundLinePaths.map((path, index) => {
      const ordinal = pass * massageLabBackgroundLinePaths.length + index
      if (ordinal >= resolved.count) return null
      const repeatDelay = 2 + ((index * 5 + pass * 3) % 10)
      const delay = (index * 3 + pass * 5) % 10
      const style = {
        "--ml-background-line-color": lineColors[ordinal % lineColors.length],
        "--ml-background-line-cycle": `${resolved.duration + repeatDelay}s`,
        "--ml-background-line-delay": `${delay}s`,
      } as CSSProperties

      return (
        <path
          key={`${pass}-${index}`}
          className={styles.backgroundLinePath}
          d={path}
          style={style}
        />
      )
    })
  )

  return (
    <div
      ref={rootRef}
      className={cn(styles.effectLayer, styles.massageLabBackgroundLines, className)}
      style={rootStyle}
      data-background-motion={reduceMotion ? "paused" : undefined}
      aria-hidden="true"
    >
      <svg
        ref={svgRef}
        className={styles.backgroundLinesSvg}
        viewBox="0 0 1440 900"
        preserveAspectRatio="xMidYMid slice"
        focusable="false"
      >
        {renderPaths(0)}
        {renderPaths(1)}
      </svg>
    </div>
  )
}

// AtmoShaper Glowing Stars by Manu Arora, adapted as an internal AtmoShaper premium visual effect.
export function MassageLabGlowingStarsBackground({
  className,
  massageLabGlowingStars,
}: BackgroundEffectProps) {
  const resolved = resolveMassageLabGlowingStarsOptions(massageLabGlowingStars)
  const [glowingStars, setGlowingStars] = useState<ReadonlySet<number>>(() => new Set())

  useEffect(() => {
    const selectGlowingStars = () => {
      const selected = new Set<number>()

      while (selected.size < resolved.activeStars) {
        selected.add(Math.floor(Math.random() * glowingStarsCount))
      }

      setGlowingStars(selected)
    }

    selectGlowingStars()
    // The dedicated Clock remounts its document when saved motion changes.
    if (document.documentElement.hasAttribute("data-packaged-clock-motion-off")) return
    const interval = window.setInterval(selectGlowingStars, 3000 / resolved.speed)
    return () => window.clearInterval(interval)
  }, [resolved.activeStars, resolved.speed])

  const rootStyle = {
    "--ml-glowing-stars-background": resolved.paletteMode === "source"
      ? MASSAGE_LAB_GLOWING_STARS_SOURCE_BACKGROUND
      : resolved.backgroundColor,
    "--ml-glowing-stars-star-color": resolved.starColor,
    "--ml-glowing-stars-peak-color": resolved.peakColor,
    "--ml-glowing-stars-afterglow-color": resolved.afterglowColor,
    "--ml-glowing-stars-glow-core": resolved.glowCoreColor,
    "--ml-glowing-stars-glow-aura-near": hexColorWithAlpha(resolved.glowAuraColor, 0.8),
    "--ml-glowing-stars-glow-aura-far": hexColorWithAlpha(resolved.glowAuraColor, 0.35),
    "--ml-glowing-stars-intensity": resolved.intensity,
    "--ml-glowing-stars-star-size": `${resolved.starSize}px`,
    "--ml-glowing-stars-cycle": `${2 / resolved.speed}s`,
    "--ml-glowing-stars-glow-size": `${4 * resolved.glowStrength}px`,
    "--ml-glowing-stars-glow-near": `${18 * resolved.glowStrength}px`,
    "--ml-glowing-stars-glow-far": `${42 * resolved.glowStrength}px`,
  } as CSSProperties

  return (
    <div
      className={cn(styles.effectLayer, styles.massageLabGlowingStars, className)}
      style={rootStyle}
      aria-hidden="true"
    >
      <div
        className={styles.glowingStarsGrid}
        style={{
          "--ml-glowing-stars-columns": glowingStarsColumns,
          "--ml-glowing-stars-rows": glowingStarsRows,
        } as CSSProperties}
      >
        {glowingStarIndexes.map((index) => {
          const isGlowing = glowingStars.has(index)
          const delay = ((index % 10) * 0.1) / resolved.speed

          return (
            <span key={index} className={styles.glowingStarsCell}>
              <span
                className={cn(styles.glowingStarsStar, isGlowing && styles.glowingStarsStarActive)}
                style={{ "--ml-glowing-star-delay": `${delay}s` } as CSSProperties}
              />
              {isGlowing ? (
                <span
                  className={styles.glowingStarsGlow}
                  style={{ "--ml-glowing-star-delay": `${delay}s` } as CSSProperties}
                />
              ) : null}
            </span>
          )
        })}
      </div>
    </div>
  )
}

// AtmoShaper Meteors by Manu Arora, adapted as an internal AtmoShaper premium visual effect.
export function MassageLabMeteorsBackground({ className, massageLabMeteors, reduceMotion }: BackgroundEffectProps) {
  const resolved = resolveMassageLabMeteorsOptions(massageLabMeteors)
  const meteors = Array.from({ length: resolved.count }, (_, index) => ({
    left: `${((index + 0.5) / resolved.count) * 100}%`,
    delay: `-${(((index * 0.73) % 12) / resolved.speed).toFixed(2)}s`,
    duration: `${(9 + ((index * 7) % 6)) / resolved.speed}s`,
  }))
  const rootStyle = {
    "--ml-meteors-background": resolved.paletteMode === "source"
      ? MASSAGE_LAB_METEORS_SOURCE_BACKGROUND
      : resolved.backgroundColor,
    "--ml-meteor-color": resolved.meteorColor,
    "--ml-meteor-tail-color": resolved.tailColor,
    "--ml-meteor-glow": hexColorWithAlpha(resolved.glowColor, 0.34),
    "--ml-meteor-edge": hexColorWithAlpha(resolved.edgeColor, 0.06),
    "--ml-meteors-intensity": resolved.intensity,
    "--ml-meteor-size": `${resolved.size}px`,
    "--ml-meteor-tail-length": `${resolved.tailLength}px`,
  } as CSSProperties

  return (
    <div
      className={cn(styles.effectLayer, styles.massageLabMeteors, className)}
      data-background-motion={reduceMotion ? "paused" : undefined}
      style={rootStyle}
      aria-hidden="true"
    >
      <div className={styles.meteorsLayer}>
        {meteors.map((meteor, index) => (
          <span
            key={`meteor-${index}`}
            className={styles.meteor}
            style={
              {
                "--ml-meteor-left": meteor.left,
                "--ml-meteor-still-top": `${20 + (index * 23) % 60}%`,
                "--ml-meteor-delay": meteor.delay,
                "--ml-meteor-duration": meteor.duration,
              } as CSSProperties
            }
          />
        ))}
      </div>
    </div>
  )
}

// AtmoShaper Bubble Field adapted as an internal AtmoShaper premium effect.
// Cursor interaction from the source component is intentionally omitted.
export function MassageLabBubbleBackground({
  className,
  massageLabBubble,
  bubblesClockWebGL = false,
  bubblesClockViewportTile = false,
  reduceMotion = false,
}: BackgroundEffectProps) {
  const filterId = `ml-bubble-goo-${useId().replace(/[^a-zA-Z0-9_-]/g, "")}`
  const resolved = resolveMassageLabBubbleOptions(massageLabBubble)
  const [colorOne, colorTwo, colorThree, colorFour, colorFive] = resolved.colors
  const effectRef = useRef<HTMLDivElement>(null)
  const { blur, blendStrength, intensity } = resolved
  const viewportTile = bubblesClockViewportTile && isBubblesViewportTilePreset(resolved)
  const acceptsGpu = !reduceMotion && (viewportTile || (bubblesClockWebGL && isAuthoredBubblesDefault(resolved)))
  // Tear down the GPU frame before the next paint when a customization wins.
  useLayoutEffect(() => {
    const effect = effectRef.current
    if (!effect || !acceptsGpu) return
    let current = true
    let stop: (() => void) | undefined
    // Leave the authored layer visible while the optional module loads.
    void import("./bubbles-gpu").then(({ observeBubblesGpu }) => {
      if (!current || !effect.isConnected) return
      stop = observeBubblesGpu(effect, {
        colors: [colorOne, colorTwo, colorThree, colorFour, colorFive],
        blur,
        blendStrength,
        intensity,
        viewportTile,
      }, renderer => { effect.dataset.activeRenderer = renderer })
    }).catch(() => {
      if (current) effect.dataset.activeRenderer = "css"
    })
    return () => {
      current = false
      stop?.()
    }
  }, [
    acceptsGpu, viewportTile, blur, blendStrength, intensity, colorOne, colorTwo, colorThree, colorFour, colorFive,
  ])
  // The compositor magnifies the smaller filtered surface back to its original size.
  // Scale both blur stages and pixel offsets so the visible scene keeps its geometry.
  const renderScale = 0.5
  const rootStyle = {
    "--ml-bubble-render-scale": renderScale,
    "--ml-bubble-display-scale": 1 / renderScale,
    "--ml-bubble-background": resolved.paletteMode === "source"
      ? MASSAGE_LAB_BUBBLE_SOURCE_BACKGROUND
      : resolved.backgroundColor,
    "--ml-bubble-color-one": hexColorWithAlpha(colorOne, 0.8),
    "--ml-bubble-color-two": hexColorWithAlpha(colorTwo, 0.8),
    "--ml-bubble-color-three": hexColorWithAlpha(colorThree, 0.8),
    "--ml-bubble-color-four": hexColorWithAlpha(colorFour, 0.8),
    "--ml-bubble-color-five": hexColorWithAlpha(colorFive, 0.8),
    "--ml-bubble-float-y-duration": `${30 / resolved.speed}s`,
    "--ml-bubble-rotate-fast-duration": `${20 / resolved.speed}s`,
    "--ml-bubble-rotate-slow-duration": `${40 / resolved.speed}s`,
    "--ml-bubble-float-x-duration": `${40 / resolved.speed}s`,
    "--ml-bubble-intensity": resolved.intensity,
    "--ml-bubble-size": `${80 * resolved.size}%`,
    "--ml-bubble-filter": `url(#${filterId}) blur(${resolved.blur * renderScale}px)`,
  } as CSSProperties

  return (
    <div
      ref={effectRef}
      className={cn(styles.effectLayer, styles.massageLabBubble, className)}
      data-background-motion={reduceMotion ? "paused" : undefined}
      data-active-renderer={bubblesClockWebGL ? "css" : undefined}
      style={rootStyle}
      aria-hidden="true"
    >
      <svg className={styles.bubbleFilterSvg} xmlns="http://www.w3.org/2000/svg">
        <defs>
          <filter id={filterId}>
            <feGaussianBlur in="SourceGraphic" stdDeviation={16 * renderScale} result="blur" />
            <feColorMatrix
              in="blur"
              mode="matrix"
              values={`1 0 0 0 0  0 1 0 0 0  0 0 1 0 0  0 0 0 ${resolved.blendStrength} ${10 - resolved.blendStrength}`}
              result="goo"
            />
            <feBlend in="SourceGraphic" in2="goo" />
          </filter>
        </defs>
      </svg>
      <div className={styles.bubbleGooLayer}>
        <span className={cn(styles.bubbleOrb, styles.bubbleOrbOne)} />
        <span className={cn(styles.bubbleOrb, styles.bubbleOrbTwo)} />
        <span className={cn(styles.bubbleOrb, styles.bubbleOrbThree)} />
        <span className={cn(styles.bubbleOrb, styles.bubbleOrbFour)} />
        <span className={cn(styles.bubbleOrb, styles.bubbleOrbFive)} />
      </div>
      <span className={styles.bubbleVignette} />
    </div>
  )
}

// AtmoShaper Gradient Field adapted as an internal AtmoShaper premium effect.
// The source Motion background-position loop is reproduced with CSS keyframes to avoid adding motion.
export function MassageLabGradientBackground({
  className,
  massageLabGradient,
}: BackgroundEffectProps) {
  const resolved = resolveMassageLabGradientOptions(massageLabGradient)
  const [fromColor, viaColor, toColor] = createMassageLabGradientPalette(
    resolved.primaryColor,
    resolved.harmony,
  )
  const style = {
    "--ml-animate-gradient-from": fromColor,
    "--ml-animate-gradient-via": viaColor,
    "--ml-animate-gradient-to": toColor,
    "--ml-animate-gradient-opacity": resolved.opacity,
  } as CSSProperties

  return (
    <div
      className={cn(styles.effectLayer, styles.massageLabGradient, className)}
      style={style}
      aria-hidden="true"
    />
  )
}

// AtmoShaper Star Field adapted as an internal AtmoShaper premium effect.
// The source Motion layers are reproduced with CSS keyframes, while parallax listens at window level to avoid pointer capture.
export function MassageLabStarsBackground({
  className,
  massageLabStars,
  reduceMotion,
}: BackgroundEffectProps) {
  const resolved = resolveMassageLabStarsOptions(massageLabStars)
  const [offset, setOffset] = useState({ x: 0, y: 0 })
  const smallCount = Math.round(clampNumber(1000 * resolved.density, 1000, 250, 1500))
  const mediumCount = Math.round(clampNumber(400 * resolved.density, 400, 100, 700))
  const largeCount = Math.round(clampNumber(200 * resolved.density, 200, 50, 360))
  const smallShadow = useMemo(
    () => buildMassageLabStarsShadow(smallCount, resolved.starColor, 17),
    [smallCount, resolved.starColor],
  )
  const mediumShadow = useMemo(
    () => buildMassageLabStarsShadow(mediumCount, resolved.starColor, 113),
    [mediumCount, resolved.starColor],
  )
  const largeShadow = useMemo(
    () => buildMassageLabStarsShadow(largeCount, resolved.starColor, 233),
    [largeCount, resolved.starColor],
  )
  const style = {
    "--ml-stars-small-shadow": smallShadow,
    "--ml-stars-medium-shadow": mediumShadow,
    "--ml-stars-large-shadow": largeShadow,
    "--ml-stars-speed-small": `${resolved.speed}s`,
    "--ml-stars-speed-medium": `${resolved.speed * 2}s`,
    "--ml-stars-speed-large": `${resolved.speed * 3}s`,
    "--ml-stars-offset-x": `${offset.x}px`,
    "--ml-stars-offset-y": `${offset.y}px`,
  } as CSSProperties

  useEffect(() => {
    const reducedMotionQuery = window.matchMedia("(prefers-reduced-motion: reduce)")

    if (reduceMotion || reducedMotionQuery.matches || resolved.factor <= 0) {
      setOffset({ x: 0, y: 0 })
      return
    }

    let animationFrame: number | null = null
    let nextOffset = { x: 0, y: 0 }

    const syncOffset = () => {
      animationFrame = null
      setOffset(nextOffset)
    }

    const handlePointerMove = (event: PointerEvent) => {
      const centerX = window.innerWidth / 2
      const centerY = window.innerHeight / 2
      nextOffset = {
        x: -(event.clientX - centerX) * resolved.factor,
        y: -(event.clientY - centerY) * resolved.factor,
      }

      if (animationFrame === null) {
        animationFrame = window.requestAnimationFrame(syncOffset)
      }
    }

    window.addEventListener("pointermove", handlePointerMove, { passive: true })

    return () => {
      window.removeEventListener("pointermove", handlePointerMove)
      if (animationFrame !== null) {
        window.cancelAnimationFrame(animationFrame)
      }
    }
  }, [reduceMotion, resolved.factor])

  return (
    <div
      className={cn(styles.effectLayer, styles.massageLabStars, className)}
      style={style}
      aria-hidden="true"
    >
      <div className={styles.starsParallaxLayer}>
        <div className={cn(styles.starsLayer, styles.starsLayerSmall)}>
          <span className={styles.starsField} />
          <span className={styles.starsFieldRepeat} />
        </div>
        <div className={cn(styles.starsLayer, styles.starsLayerMedium)}>
          <span className={styles.starsField} />
          <span className={styles.starsFieldRepeat} />
        </div>
        <div className={cn(styles.starsLayer, styles.starsLayerLarge)}>
          <span className={styles.starsField} />
          <span className={styles.starsFieldRepeat} />
        </div>
      </div>
    </div>
  )
}

const DESCENT_REFERENCE_FRAME_MS = 1000 / 60

// AtmoShaper Depth Well adapted as an internal AtmoShaper premium effect.
// Mirrors the source disc tween, clip path, and square-particle canvas loop while replacing Motion with CSS.
export function MassageLabHoleBackground({
  className,
  massageLabHole,
  onRenderReadyChange,
  legacyTimingForComparison = false,
  descentClockCompositor,
  descentClockCompositorViewport,
  onDescentClockFailure,
  reduceMotion,
}: BackgroundEffectProps & { legacyTimingForComparison?: boolean }) {
  const containerRef = useRef<HTMLDivElement | null>(null)
  const canvasRef = useRef<HTMLCanvasElement | null>(null)
  const glowRef = useRef<HTMLSpanElement | null>(null)
  const compositorEnabled = useRef<DescentCompositorMode | undefined>(undefined)
  const compositorFailed = useRef<DescentCompositorMode | undefined>(undefined)
  const explicitMotionPaused = useRef(false)
  const reconcileMotion = useRef<(() => void) | null>(null)
  // Update the scheduler and opt-in without rebuilding the saved simulation.
  useEffect(() => {
    compositorEnabled.current = descentClockCompositor
    const paused = Boolean(reduceMotion)
    if (explicitMotionPaused.current !== paused) {
      explicitMotionPaused.current = paused
      reconcileMotion.current?.()
    }
  }, [descentClockCompositor, reduceMotion])
  const resolved = resolveMassageLabHoleOptions(massageLabHole)
  const particleColorTriplet = hexToRgbTriplet(resolved.particleColor)
  const style = {
    "--ml-hole-stroke": resolved.strokeColor,
    "--ml-hole-particle-color": particleColorTriplet,
  } as CSSProperties

  useEffect(() => {
    const container = containerRef.current
    const canvas = canvasRef.current
    // Observed scenes report unavailable until the first Canvas frame is painted.
    if (container && onRenderReadyChange) container.dataset.activeRenderer = "unavailable"
    const context = canvas?.getContext("2d")

    if (!container || !canvas || !context) {
      return undefined
    }

    const particleColor = parseHexColorToRgb(resolved.particleColor)
    const wireStroke = parseHexColorToRgb(resolved.strokeColor).map((value) => value / 255)
    const wireParticle = particleColor.map((value) => value / 255)
    const lineCount = resolved.numberOfLines
    const discCount = resolved.numberOfDiscs
    const reducedMotionQuery = window.matchMedia("(prefers-reduced-motion: reduce)")
    const compactViewportQuery = window.matchMedia("(max-width: 640px)")
    const linear = (progress: number) => progress
    const easeInExpo = (progress: number) => (
      progress === 0 ? 0 : 2 ** (10 * (progress - 1))
    )
    let pixelRatio = 1
    let canvasWidth = 0
    let canvasHeight = 0
    let reportedReady = false
    let hasCompleteCanvasFrame = false
    let shouldRun = false
    let animationFrame = 0
    let lastFrameTime: number | undefined
    let particleFrameFraction = 0
    let resizeRetryFrame = 0
    let lineRetryFrame = 0
    let lineRetriesRemaining = 2
    let sceneLineSets: MassageLabHolePoint[][] | undefined
    let fallbackGlow: DescentCanvasGlow | null = null
    let fallbackGlowRequest: AbortController | null = null
    let failedGlowGeometry: string | undefined
    let compositor: DescentCompositor | null = null
    let compositorRequest: AbortController | null = null
    let compositorAnimation: Animation | undefined
    let compositorMode: DescentCompositorMode | undefined
    let compositorGeometry = ""
    let rejectedGeometry: string | undefined
    let canvasHandoffPending = false
    let canvasHandoffTimer = 0
    let startDisc: MassageLabHoleDisc = { p: 0, x: 0, y: 0, w: 0, h: 0 }
    let endDisc: MassageLabHoleDisc = { p: 1, x: 0, y: 0, w: 0, h: 0 }
    let clipDisc: MassageLabHoleDisc = { p: 0, x: 0, y: 0, w: 0, h: 0 }
    let clipPath = new Path2D()
    let linesCanvas: HTMLCanvasElement | null = null
    let lineRasterReady = false
    let particleArea = {
      sx: 0,
      sw: 0,
      ex: 0,
      ew: 0,
      h: 1,
    }
    let discs: MassageLabHoleDisc[] = []
    let particles: MassageLabHoleParticle[] = []

    const tweenValue = (
      start: number,
      end: number,
      progress: number,
      ease: ((value: number) => number) = linear,
    ) => start + (end - start) * ease(progress)

    const tweenDisc = (progress: number): MassageLabHoleDisc => ({
      p: progress,
      x: tweenValue(startDisc.x, endDisc.x, progress),
      y: tweenValue(startDisc.y, endDisc.y, progress, easeInExpo),
      w: tweenValue(startDisc.w, endDisc.w, progress),
      h: tweenValue(startDisc.h, endDisc.h, progress),
    })

    const createParticle = (startInside = false): MassageLabHoleParticle => {
      const startX = particleArea.sx + particleArea.sw * Math.random()
      const endX = particleArea.ex + particleArea.ew * Math.random()
      const y = startInside ? particleArea.h * Math.random() : particleArea.h
      const radius = 0.5 + Math.random() * 4
      const alpha = Math.min(1, Math.max(0.12, Math.random()))

      return {
        x: startX,
        sx: startX,
        dx: endX - startX,
        y,
        vy: 0.5 + Math.random(),
        progress: 0,
        radius,
        alpha,
        color: `rgba(${particleColor[0]}, ${particleColor[1]}, ${particleColor[2]}, ${alpha})`,
      }
    }

    const setDiscs = () => {
      startDisc = {
        p: 0,
        x: canvasWidth * 0.5,
        y: canvasHeight * 0.45,
        w: canvasWidth * 0.75,
        h: canvasHeight * 0.7,
      }
      endDisc = {
        p: 1,
        x: canvasWidth * 0.5,
        y: canvasHeight * 0.95,
        w: 0,
        h: 0,
      }
      discs = []

      let prevBottom = canvasHeight
      let nextClipDisc: MassageLabHoleDisc | null = null

      for (let index = 0; index < discCount; index += 1) {
        const disc = tweenDisc(index / discCount)
        const bottom = disc.y + disc.h

        if (bottom <= prevBottom) {
          nextClipDisc = { ...disc }
        }

        prevBottom = bottom
        discs.push(disc)
      }

      clipDisc = nextClipDisc ?? discs[Math.max(0, Math.floor(discs.length * 0.5))] ?? startDisc
      clipPath = new Path2D()
      clipPath.ellipse(clipDisc.x, clipDisc.y, clipDisc.w, clipDisc.h, 0, 0, Math.PI * 2)
      clipPath.rect(clipDisc.x - clipDisc.w, 0, clipDisc.w * 2, clipDisc.y)
    }

    const getLineSets = () => {
      const lineSets: MassageLabHolePoint[][] = Array.from({ length: lineCount }, () => [])
      const linesAngle = (Math.PI * 2) / lineCount

      for (const disc of discs) {
        for (let index = 0; index < lineCount; index += 1) {
          const angle = index * linesAngle
          lineSets[index]?.push({
            x: disc.x + Math.cos(angle) * disc.w,
            y: disc.y + Math.sin(angle) * disc.h,
          })
        }
      }

      return lineSets
    }

    const releaseLineRaster = () => {
      linesCanvas?.removeEventListener("contextlost", handleLineContextChange)
      linesCanvas?.removeEventListener("contextrestored", handleLineContextChange)
      linesCanvas = null
      lineRasterReady = false
    }

    const paintLines = (lineSets: MassageLabHolePoint[][]) => {
      // Keep a previous same-size raster if its replacement cannot be painted.
      if (linesCanvas && (linesCanvas.width !== canvasWidth || linesCanvas.height !== canvasHeight)) {
        releaseLineRaster()
      }
      const offscreenCanvas = document.createElement("canvas")
      offscreenCanvas.width = canvasWidth
      offscreenCanvas.height = canvasHeight
      const offscreenContext = offscreenCanvas.getContext("2d")
      if (!offscreenContext || offscreenContext.isContextLost?.()) return false

      offscreenContext.strokeStyle = resolved.strokeColor
      offscreenContext.lineWidth = 2

      for (const line of lineSets) {
        offscreenContext.save()
        let lineIsIn = false

        for (let index = 1; index < line.length; index += 1) {
          const point = line[index]
          const previousPoint = line[index - 1]

          if (!point || !previousPoint) {
            continue
          }

          if (
            !lineIsIn &&
            (offscreenContext.isPointInPath(clipPath, point.x, point.y) ||
              offscreenContext.isPointInStroke(clipPath, point.x, point.y))
          ) {
            lineIsIn = true
          } else if (lineIsIn) {
            offscreenContext.clip(clipPath)
          }

          offscreenContext.beginPath()
          offscreenContext.moveTo(previousPoint.x, previousPoint.y)
          offscreenContext.lineTo(point.x, point.y)
          offscreenContext.stroke()
        }

        offscreenContext.restore()
      }

      if (offscreenContext.isContextLost?.()) return false
      releaseLineRaster()
      linesCanvas = offscreenCanvas
      lineRasterReady = true
      offscreenCanvas.addEventListener("contextlost", handleLineContextChange)
      offscreenCanvas.addEventListener("contextrestored", handleLineContextChange)
      return true
    }

    const setParticles = () => {
      particleArea = {
        sw: clipDisc.w * 0.5,
        ew: clipDisc.w * 2,
        h: Math.max(1, canvasHeight * 0.85),
        sx: 0,
        ex: 0,
      }
      particleArea.sx = (canvasWidth - particleArea.sw) / 2
      particleArea.ex = (canvasWidth - particleArea.ew) / 2
      particles = Array.from({ length: 100 }, () => createParticle(true))
    }

    const rebuildScene = () => {
      setDiscs()
      // Keep the wire's original geometry for backing-store recovery while
      // the displayed discs and particles continue on their own timeline.
      sceneLineSets = getLineSets()
      paintLines(sceneLineSets)
      setParticles()
    }

    const drawDiscs = () => {
      context.strokeStyle = resolved.strokeColor
      context.lineWidth = 2

      context.beginPath()
      context.ellipse(startDisc.x, startDisc.y, startDisc.w, startDisc.h, 0, 0, Math.PI * 2)
      context.stroke()

      for (let index = 0; index < discs.length; index += 1) {
        if (index % 5 !== 0) {
          continue
        }

        const disc = discs[index]

        if (!disc) {
          continue
        }

        const shouldClip = disc.w < clipDisc.w - 5

        if (shouldClip) {
          context.save()
          context.clip(clipPath)
        }

        context.beginPath()
        context.ellipse(disc.x, disc.y, disc.w, disc.h, 0, 0, Math.PI * 2)
        context.stroke()

        if (shouldClip) {
          context.restore()
        }
      }
    }

    const drawLines = () => {
      if (linesCanvas && lineRasterReady) {
        context.drawImage(linesCanvas, 0, 0)
      }
    }

    type ParticleLayer = {
      canvas: HTMLCanvasElement
      context: CanvasRenderingContext2D
      image: ImageData
      pixels: Uint32Array
    }
    let particleLayer: ParticleLayer | undefined
    let rejectedParticleSize: string | undefined
    // RGBA bytes are packed as one 32-bit word per pixel on little-endian browsers.
    const littleEndianPixels = new Uint8Array(Uint32Array.of(1).buffer)[0] === 1
    const particleRgb = particleColor[0] | (particleColor[1] << 8) | (particleColor[2] << 16)

    const disposeParticleLayer = () => {
      if (!particleLayer) return
      particleLayer.canvas.width = particleLayer.canvas.height = 0
      particleLayer = undefined
    }

    const getParticleLayer = (width: number, height: number) => {
      // Bound the backing canvas and its equally sized RGBA upload together.
      const maxParticlePixels = 1_000_000
      if (width <= 0 || height <= 0 || width * height > maxParticlePixels) {
        disposeParticleLayer()
        return
      }
      const size = `${width}:${height}`
      if (rejectedParticleSize === size) return
      if (particleLayer?.image.width === width && particleLayer.image.height === height) return particleLayer
      disposeParticleLayer()
      rejectedParticleSize = undefined
      const surface = document.createElement("canvas")
      try {
        surface.width = width
        surface.height = height
        const painter = surface.getContext("2d")
        if (!painter) throw new Error("Descent particle layer unavailable")
        const image = painter.createImageData(width, height)
        particleLayer = { canvas: surface, context: painter, image, pixels: new Uint32Array(image.data.buffer) }
        return particleLayer
      } catch {
        rejectedParticleSize = size
        surface.width = surface.height = 0
      }
    }

    const paintParticles = (cropLeft: number, layer?: ParticleLayer) => {
      for (const particle of particles) {
        // Interpolate within the reference tick for high-refresh displays.
        const fraction = particle.y < particle.vy ? 0 : particleFrameFraction
        const distance = fraction * particle.vy
        const nextX = particle.sx + particle.dx * (1 - particle.y / particleArea.h)
        const x = tweenValue(particle.x, nextX, fraction)
        const y = particle.y - distance
        if (!layer) {
          context.fillStyle = particle.color
          context.beginPath()
          context.rect(x, y, particle.radius, particle.radius)
          context.fill()
          continue
        }

        const x0 = x * pixelRatio - cropLeft
        const y0 = y * pixelRatio
        const x1 = x0 + particle.radius * pixelRatio
        const y1 = y0 + particle.radius * pixelRatio
        const { width, height } = layer.image
        const right = Math.min(width, Math.ceil(x1))
        const bottom = Math.min(height, Math.ceil(y1))
        // Each rectangle's fractional pixel coverage supplies the antialiasing.
        // All particles share the same RGB, so overlaps only compose the alpha.
        for (let row = Math.max(0, Math.floor(y0)); row < bottom; row++) {
          const yCoverage = Math.min(y1, row + 1) - Math.max(y0, row)
          for (let col = Math.max(0, Math.floor(x0)); col < right; col++) {
            const xCoverage = Math.min(x1, col + 1) - Math.max(x0, col)
            const offset = row * width + col
            const previousAlpha = layer.pixels[offset] >>> 24
            const alpha = Math.round(previousAlpha + (255 - previousAlpha) * xCoverage * yCoverage * particle.alpha)
            layer.pixels[offset] = particleRgb | (alpha << 24)
          }
        }
      }

    }

    const drawParticles = () => {
      const mode = compositorEnabled.current
      const usesCanvasFallback = mode &&
        (compositorFailed.current === mode || rejectedGeometry === compositorGeometry)
      let cropLeft = 0
      let layer: ParticleLayer | undefined
      if (shouldRun && usesCanvasFallback && littleEndianPixels) {
        cropLeft = Math.max(0, Math.floor((clipDisc.x - clipDisc.w) * pixelRatio) - 1)
        const cropRight = Math.min(canvas.width, Math.ceil((clipDisc.x + clipDisc.w) * pixelRatio) + 1)
        const cropBottom = Math.min(canvas.height, Math.ceil((clipDisc.y + clipDisc.h) * pixelRatio) + 1)
        layer = getParticleLayer(cropRight - cropLeft, cropBottom)
      } else {
        disposeParticleLayer()
      }

      const paintClipped = (active?: ParticleLayer) => {
        context.save()
        try {
          context.clip(clipPath)
          active?.pixels.fill(0)
          paintParticles(cropLeft, active)
          if (!active) return
          if (active.context.isContextLost?.()) throw new Error("Descent particle context lost")
          active.context.putImageData(active.image, 0, 0)
          if (active.context.isContextLost?.()) throw new Error("Descent particle upload unavailable")
          context.resetTransform()
          context.drawImage(active.canvas, cropLeft, 0)
        } finally {
          context.restore()
        }
      }

      try {
        paintClipped(layer)
      } catch (error) {
        if (!layer) throw error
        rejectedParticleSize = `${layer.image.width}:${layer.image.height}`
        disposeParticleLayer()
        // A lost secondary layer must leave the current frame's particles visible.
        paintClipped()
      }
    }

    const moveDiscs = (elapsedFrames: number) => {
      for (const disc of discs) {
        const nextDisc = tweenDisc((disc.p + elapsedFrames * 0.001) % 1)
        disc.p = nextDisc.p
        disc.x = nextDisc.x
        disc.y = nextDisc.y
        disc.w = nextDisc.w
        disc.h = nextDisc.h
      }
    }

    const moveParticles = () => {
      for (let index = 0; index < particles.length; index += 1) {
        const particle = particles[index]

        if (!particle) {
          continue
        }

        particle.progress = 1 - particle.y / particleArea.h
        particle.x = particle.sx + particle.dx * particle.progress
        particle.y -= particle.vy

        if (particle.y < 0) {
          particles[index] = createParticle(false)
        }
      }
    }

    const advanceParticles = (elapsedFrames: number) => {
      // Keep the approved 60 Hz particle ticks, including respawn order, while
      // drawing only the final state when presentation missed several ticks.
      const totalFrames = particleFrameFraction + elapsedFrames
      const steps = Math.floor(totalFrames + 1e-8)
      particleFrameFraction = Math.max(0, totalFrames - steps)
      if (steps > 2 * particleArea.h + 1) {
        // Even the slowest original particle would have left the scene.
        setParticles()
        return
      }
      for (let step = 0; step < steps; step += 1) {
        moveParticles()
      }
    }

    const drawFrame = (elapsedFrames: number, drawAuthored = true) => {
      if (canvasWidth <= 0 || canvasHeight <= 0) {
        return false
      }

      if (elapsedFrames > 0) {
        moveDiscs(elapsedFrames)
        advanceParticles(elapsedFrames)
      }
      if (!drawAuthored || context.isContextLost?.()) return false

      context.setTransform(1, 0, 0, 1, 0, 0)
      context.clearRect(0, 0, canvas.width, canvas.height)
      context.save()
      context.scale(pixelRatio, pixelRatio)
      drawDiscs()
      drawLines()
      drawParticles()
      context.restore()
      if (context.isContextLost?.()) return false
      // The host can continue a trial only after the same scene draws a Canvas fallback.
      if (lineRasterReady && !compositor?.canvas.isConnected
        && (onRenderReadyChange || compositorEnabled.current || container.dataset.activeRenderer)
        && container.dataset.activeRenderer !== "canvas-2d") {
        container.dataset.activeRenderer = "canvas-2d"
      }
      return true
    }

    const readWire = (): DescentWireScene => {
      if (!linesCanvas) throw new Error("Descent lines unavailable")
      return {
        canvasRatio: pixelRatio, start: startDisc, discs, clip: clipDisc, lines: linesCanvas, particles,
        particleFraction: particleFrameFraction, particleHeight: particleArea.h,
        stroke: wireStroke, particleColor: wireParticle,
      }
    }

    const stopFallbackGlow = () => {
      delete container.dataset.descentFallbackOverlays
      delete container.dataset.descentFallbackGlow
      fallbackGlowRequest?.abort()
      fallbackGlowRequest = null
      fallbackGlow?.dispose()
      fallbackGlow = null
    }

    // Keep the live CSS glow until a 2D atlas frame is ready. The original CSS
    // animation advances even while hidden so both renderer paths share a phase.
    const composeFallbackGlow = (mode: DescentCompositorMode | undefined) => {
      if (!mode || !lineRasterReady || (compositorFailed.current !== mode && rejectedGeometry !== compositorGeometry)) {
        if (fallbackGlow || fallbackGlowRequest) stopFallbackGlow()
        return
      }
      const glow = glowRef.current
      const parent = container.parentElement
      const host = parent?.dataset.backgroundId === "massage-lab-hole" ? parent : null
      const time = glow?.getAnimations?.()[0]?.currentTime
      if (!glow || typeof time !== "number" || !Number.isFinite(time)) {
        if (fallbackGlow || fallbackGlowRequest) stopFallbackGlow()
        return
      }
      const geometry = compositorGeometry
      if (fallbackGlow) {
        try {
          if (!fallbackGlow.draw(time)) throw new Error("Descent fallback glow lost its Canvas context")
          if (!fallbackGlow.canvas.isConnected) {
            const surface = fallbackGlow.canvas
            surface.className = styles.holeFallbackComposite
            surface.dataset.descentFallbackSurface = ""
            surface.addEventListener("contextlost", () => {
              if (fallbackGlow?.canvas !== surface) return
              // Drop the optional composition. The original wire and glow
              // stay ready underneath, even when the new surface is lost.
              failedGlowGeometry = geometry
              stopFallbackGlow()
            }, { once: true })
            // Present the composed Clock frame at the host boundary to
            // bypass the inner CSS layer's blend passes.
            const target = host ?? container
            target.append(surface)
            if (host) container.dataset.descentFallbackOverlays = ""
            container.dataset.descentFallbackGlow = ""
          }
        } catch {
          failedGlowGeometry = geometry
          stopFallbackGlow()
        }
        return
      }
      if (fallbackGlowRequest || failedGlowGeometry === geometry) return
      const request = new AbortController()
      fallbackGlowRequest = request
      const rootBounds = container.getBoundingClientRect()
      const glowBounds = glow.getBoundingClientRect()
      void import("./descent-compositor").then(({ createDescentCanvasGlow }) =>
        createDescentCanvasGlow(rootBounds, glowBounds, particleColor, request.signal, canvas, Boolean(host)),
      ).then((created) => {
        if (request.signal.aborted) {
          created?.dispose()
          return
        }
        if (created) fallbackGlow = created
        else failedGlowGeometry = geometry
      }).catch(() => {
        if (!request.signal.aborted) failedGlowGeometry = geometry
      }).finally(() => {
        if (fallbackGlowRequest === request) fallbackGlowRequest = null
      })
    }

    const stopCompositor = () => {
      if (compositor?.canvas.isConnected) container.dataset.activeRenderer = "unavailable"
      delete container.dataset.descentCompositeActive
      compositorRequest?.abort()
      compositorRequest = null
      compositor?.dispose()
      compositor = null
      compositorAnimation = undefined
      compositorMode = undefined
    }

    const instancedOwnsWire = () => compositorMode === "instanced" && compositor?.canvas.isConnected

    const clearCanvasHandoff = () => {
      canvasHandoffPending = false
      window.clearTimeout(canvasHandoffTimer)
      canvasHandoffTimer = 0
    }

    const waitForCanvasHandoff = () => {
      if (!canvasHandoffPending || !onDescentClockFailure || canvasHandoffTimer || document.hidden) return
      // Match the packaged bridge's visible Canvas recovery window. A screen
      // transition can temporarily lose 2D, so allow its restoration to paint.
      canvasHandoffTimer = window.setTimeout(() => {
        canvasHandoffTimer = 0
        if (document.hidden) return
        canvasHandoffPending = false
        onDescentClockFailure()
      }, 750)
    }

    const restoreAuthoredCanvas = (paintStill = false) => {
      const replacingCompositor = compositor?.canvas.isConnected
      stopCompositor()
      if (!replacingCompositor && !paintStill) return

      let painted = false
      try {
        painted = drawFrame(0)
      } catch {
        // The previous complete frame no longer covers the authored surface.
      }
      if (!replacingCompositor && !canvasHandoffPending) return
      reportCanvasReady(painted)
      if (replacingCompositor && !hasCompleteCanvasFrame && onDescentClockFailure) {
        container.dataset.activeRenderer = "canvas-2d-pending"
        canvasHandoffPending = true
        waitForCanvasHandoff()
      }
    }

    const failCompositor = () => {
      compositorFailed.current = compositorMode
      restoreAuthoredCanvas()
    }

    const compositorViewportMatches = (bounds: DOMRect) => {
      if (!descentClockCompositorViewport) return true
      const { width, height, dpr, query } = descentClockCompositorViewport
      // Fractional CSS bounds are allowed only when they produce the measured backing.
      return window.innerWidth === width && window.innerHeight === height && window.devicePixelRatio === dpr
        && Math.round(bounds.width * dpr) === Math.round(width * dpr)
        && Math.round(bounds.height * dpr) === Math.round(height * dpr)
        && window.matchMedia(query).matches
    }

    const composeFrame = (mode: DescentCompositorMode | undefined) => {
      if (!mode || compositorFailed.current === mode || rejectedGeometry === compositorGeometry || !linesCanvas) return
      if (compositor) {
        const time = compositorAnimation?.currentTime
        if (typeof time !== "number" || !Number.isFinite(time)) {
          // A CSS motion preference can remove the current glow timeline while
          // route-owned motion continues. Resume Canvas without blacklisting WebGL.
          restoreAuthoredCanvas()
          return
        }
        try {
          compositor.draw(time)
          if (!compositor.canvas.isConnected) {
            compositor.canvas.className = styles.holeComposite
            compositor.canvas.dataset.webglContextFallback = "canvas-2d"
            container.append(compositor.canvas)
            clearCanvasHandoff()
            container.dataset.activeRenderer = mode === "instanced" ? "canvas-2d-webgl-instanced" : "canvas-2d-webgl-composite"
            container.dataset.descentCompositeActive = ""
          }
        } catch {
          failCompositor()
        }
        return
      }
      if (compositorRequest || !lineRasterReady) return
      const glow = glowRef.current
      const animation = glow?.getAnimations?.()[0]
      if (!glow || !animation) return
      const time = animation.currentTime
      if (typeof time !== "number" || !Number.isFinite(time)) return

      const rootBounds = container.getBoundingClientRect()
      if (!compositorViewportMatches(rootBounds)) return
      // Keep Canvas on screen while the atlas is built. A canceled request
      // can never replace the surface after a resize, pause, or unmount.
      const request = new AbortController()
      compositorRequest = request
      compositorMode = mode
      const glowBounds = glow.getBoundingClientRect()
      void import("./descent-compositor").then(({ createDescentCompositor }) => {
        if (request.signal.aborted) return null
        // Layout can change before React updates the mode or while the module loads.
        if (descentClockCompositorViewport && !compositorViewportMatches(container.getBoundingClientRect())) {
          stopCompositor()
          return null
        }
        return createDescentCompositor(canvas, rootBounds, glowBounds, particleColor, request.signal, () => {
          if (!request.signal.aborted) failCompositor()
        }, mode === "instanced" ? { mode, readWire } : { mode })
      }).then((created) => {
        if (request.signal.aborted) {
          if (created && created !== "unsupported-size") created.dispose()
        } else if (created === "unsupported-size") {
          // The renderer can retry after a change to the viewport or backing scale.
          rejectedGeometry = compositorGeometry
          container.dataset.descentCompositeLimit = "geometry"
          stopCompositor()
        } else if (created) {
          compositor = created
          compositorAnimation = animation
        } else {
          failCompositor()
        }
      }).catch(() => {
        if (!request.signal.aborted) failCompositor()
      })
    }

    const reportCanvasReady = (paintedCanvas: boolean) => {
      // Rings and particles alone cannot replace a missing wire raster.
      const ready = lineRasterReady && paintedCanvas
      hasCompleteCanvasFrame = ready
      if (ready) clearCanvasHandoff()
      if (onRenderReadyChange && reportedReady !== ready) {
        reportedReady = ready
        onRenderReadyChange(ready)
      }
    }

    const cancelLineRetry = () => {
      if (!lineRetryFrame) return
      window.cancelAnimationFrame(lineRetryFrame)
      lineRetryFrame = 0
    }

    const requestLineRetry = () => {
      if (lineRetryFrame || !sceneLineSets || lineRasterReady || !lineRetriesRemaining || document.hidden) return
      lineRetryFrame = window.requestAnimationFrame(() => {
        lineRetryFrame = 0
        if (!sceneLineSets || lineRasterReady || document.hidden) return
        lineRetriesRemaining--
        if (paintLines(sceneLineSets)) {
          if (!instancedOwnsWire()) reportCanvasReady(drawFrame(0))
        } else {
          requestLineRetry()
        }
      })
    }

    const handleLineContextChange = () => {
      lineRasterReady = false
      lineRetriesRemaining = 2
      if (!instancedOwnsWire()) {
        if (compositorRequest && !compositor) stopCompositor()
        if (container.dataset.activeRenderer === "canvas-2d") container.dataset.activeRenderer = "unavailable"
        reportCanvasReady(false)
      }
      requestLineRetry()
    }

    const resizeCanvas = () => {
      const bounds = container.getBoundingClientRect()
      const width = Math.floor(bounds.width)
      const height = Math.floor(bounds.height)

      const nextGeometry = `${bounds.width}:${bounds.height}:${window.devicePixelRatio}`
      // An incomplete authored backing does not invalidate initialized geometry.
      // A running renderer keeps its state through redundant window resizes.
      if (width > 0 && height > 0 && nextGeometry === compositorGeometry) {
        if (lineRasterReady && linesCanvas?.getContext("2d")?.isContextLost?.()) handleLineContextChange()
        if (!hasCompleteCanvasFrame && !shouldRun && lineRasterReady) reportCanvasReady(drawFrame(0))
        requestLineRetry()
        return true
      }
      if (nextGeometry !== compositorGeometry) {
        cancelLineRetry()
        sceneLineSets = undefined
        lineRetriesRemaining = 2
        stopFallbackGlow()
        disposeParticleLayer()
        rejectedParticleSize = undefined
        failedGlowGeometry = undefined
        if (!compositor?.canvas.isConnected && (compositorRequest || compositor)) stopCompositor()
        rejectedGeometry = undefined
        delete container.dataset.descentCompositeLimit
        compositorGeometry = nextGeometry
      }
      if (width <= 0 || height <= 0) {
        return false
      }

      pixelRatio = Math.min(window.devicePixelRatio || 1, 1.5)
      canvasWidth = width
      canvasHeight = height
      canvas.width = Math.ceil(width * pixelRatio)
      canvas.height = Math.ceil(height * pixelRatio)
      rebuildScene()
      lastFrameTime = undefined
      particleFrameFraction = 0
      if (compositor?.canvas.isConnected) restoreAuthoredCanvas()
      else reportCanvasReady(drawFrame(0))
      requestLineRetry()

      return true
    }

    const requestResizeRetry = () => {
      if (resizeRetryFrame) {
        return
      }

      resizeRetryFrame = window.requestAnimationFrame(() => {
        resizeRetryFrame = 0
        if (resizeCanvas()) {
          if (shouldRun && !animationFrame) animationFrame = window.requestAnimationFrame(draw)
        } else if (shouldRun) {
          requestResizeRetry()
        }
      })
    }

    const draw = (time: number) => {
      if (!shouldRun) {
        return
      }

      // Resize and visibility restarts begin a new display timeline.
      const elapsedFrames = legacyTimingForComparison || lastFrameTime === undefined
        ? 1
        : Math.max(0, (time - lastFrameTime) / DESCENT_REFERENCE_FRAME_MS)
      lastFrameTime = time
      const mode = compositorEnabled.current
      if ((compositor || compositorRequest) && mode !== compositorMode) restoreAuthoredCanvas()
      const paintedCanvas = drawFrame(elapsedFrames, !instancedOwnsWire())
      if (!hasCompleteCanvasFrame && paintedCanvas && lineRasterReady) reportCanvasReady(paintedCanvas)
      composeFrame(mode)
      composeFallbackGlow(mode)
      animationFrame = window.requestAnimationFrame(draw)
    }

    const stopAnimation = () => {
      shouldRun = false
      cancelLineRetry()
      lastFrameTime = undefined
      stopFallbackGlow()
      disposeParticleLayer()
      if (animationFrame) {
        window.cancelAnimationFrame(animationFrame)
        animationFrame = 0
      }

      if (resizeRetryFrame) {
        window.cancelAnimationFrame(resizeRetryFrame)
        resizeRetryFrame = 0
      }

      restoreAuthoredCanvas(true)
    }

    const startAnimation = () => {
      if (shouldRun) {
        return
      }

      shouldRun = true
      if ((canvasWidth <= 0 || canvasHeight <= 0) && !resizeCanvas()) {
        requestResizeRetry()
        return
      }

      animationFrame = window.requestAnimationFrame(draw)
    }

    const updateAnimationState = () => {
      const shouldAnimate = shouldAnimateAmbientBackground({
        prefersReducedMotion: reducedMotionQuery.matches,
        ambientMotionMode: explicitMotionPaused.current ? "reduced" : "system",
        compactViewport: compactViewportQuery.matches,
        allowCompactViewport: true,
        documentHidden: document.hidden,
      })

      if (shouldAnimate) {
        startAnimation()
      } else {
        stopAnimation()
      }
      requestLineRetry()
      if (document.hidden) {
        window.clearTimeout(canvasHandoffTimer)
        canvasHandoffTimer = 0
      } else {
        waitForCanvasHandoff()
      }
    }

    const handleResize = () => {
      if (!resizeCanvas()) {
        requestResizeRetry()
      }
    }

    const handleContextRestored = () => {
      // The restored backing is empty. Repaint the frozen scene without
      // advancing it; the existing frame loop handles recovery during motion.
      hasCompleteCanvasFrame = false
      if (!shouldRun) reportCanvasReady(drawFrame(0))
    }

    const resizeObserver = new ResizeObserver(handleResize)
    resizeObserver.observe(container)
    canvas.addEventListener("contextrestored", handleContextRestored)
    window.addEventListener("resize", handleResize)
    reducedMotionQuery.addEventListener("change", updateAnimationState)
    compactViewportQuery.addEventListener("change", updateAnimationState)
    document.addEventListener("visibilitychange", updateAnimationState)
    reconcileMotion.current = updateAnimationState
    updateAnimationState()

    return () => {
      reconcileMotion.current = null
      stopAnimation()
      clearCanvasHandoff()
      releaseLineRaster()
      delete container.dataset.activeRenderer
      delete container.dataset.descentCompositeLimit
      if (reportedReady) onRenderReadyChange?.(false)
      resizeObserver.disconnect()
      canvas.removeEventListener("contextrestored", handleContextRestored)
      window.removeEventListener("resize", handleResize)
      reducedMotionQuery.removeEventListener("change", updateAnimationState)
      compactViewportQuery.removeEventListener("change", updateAnimationState)
      document.removeEventListener("visibilitychange", updateAnimationState)
      canvas.width = 0
      canvas.height = 0
    }
  }, [
    descentClockCompositorViewport,
    legacyTimingForComparison,
    onDescentClockFailure,
    onRenderReadyChange,
    resolved.numberOfDiscs,
    resolved.numberOfLines,
    resolved.particleColor,
    resolved.strokeColor,
  ])

  return (
    <div
      ref={containerRef}
      className={cn(styles.effectLayer, styles.massageLabHole, className)}
      style={style}
      data-descent-motion-paused={reduceMotion ? "" : undefined}
      aria-hidden="true"
    >
      <canvas ref={canvasRef} className={styles.massageLabHoleCanvas} data-descent-authored-surface />
      <span ref={glowRef} className={styles.holeGlow} />
      <span className={styles.holeScanlines} />
    </div>
  )
}

// AtmoShaper Canvas Reveal Effect dot matrix, adapted as a passive internal AtmoShaper premium background.
export function MassageLabCanvasRevealDotsBackground({
  className,
  canvasRevealDots,
  onRenderReadyChange,
  respectSystemReducedMotionInTrial,
}: BackgroundEffectProps) {
  const containerRef = useRef<HTMLDivElement | null>(null)
  const canvasRef = useRef<HTMLCanvasElement | null>(null)
  const resolved = resolveCanvasRevealDotsOptions(canvasRevealDots)
  const {
    backgroundColor,
    dotColor,
    accentColor,
    dotSize,
    dotSpacing,
    opacity,
    animationSpeed,
    showGradient,
  } = resolved
  const style = {
    "--ml-canvas-reveal-background": backgroundColor,
    "--ml-canvas-reveal-dot-color": hexToRgbTriplet(dotColor),
    "--ml-canvas-reveal-accent-color": hexToRgbTriplet(accentColor),
    "--ml-canvas-reveal-gradient-opacity": showGradient ? 1 : 0,
  } as CSSProperties

  useEffect(() => {
    const canvas = canvasRef.current
    const container = containerRef.current
    const context = canvas?.getContext("2d", { alpha: false })

    if (!canvas || !container || !context) {
      return
    }

    const firstFrame = observeCanvasFirstFrame(context, onRenderReadyChange)
    const reducedMotionQuery = window.matchMedia("(prefers-reduced-motion: reduce)")
    const presentsTrialStill = () =>
      respectSystemReducedMotionInTrial && reducedMotionQuery.matches && !document.hidden
    const compactViewportQuery = window.matchMedia("(max-width: 640px), (max-height: 480px)")
    const dotRgb = parseHexColorToRgb(dotColor)
    const accentRgb = parseHexColorToRgb(accentColor)
    const palette = [
      dotRgb,
      accentRgb,
      mixRgb(dotRgb, accentRgb, 0.44),
      mixRgb(dotRgb, [255, 255, 255], 0.38),
      mixRgb(accentRgb, [255, 255, 255], 0.46),
    ]

    let animationFrame = 0
    let resizeRetryFrame = 0
    let lastPaint = 0
    let shouldRun = false
    let pixelRatio = 1
    let canvasWidth = 0
    let canvasHeight = 0
    let dots: CanvasRevealDot[] = []

    const buildDots = (width: number, height: number) => {
      const spacing = Math.max(dotSpacing, dotSize + 2)
      const columns = Math.ceil(width / spacing) + 6
      const rows = Math.ceil(height / spacing) + 6
      const nextDots: CanvasRevealDot[] = []

      for (let row = -3; row < rows; row += 1) {
        for (let column = -3; column < columns; column += 1) {
          const seed = row * 4001 + column * 9176 + 97
          const opacityIndex = Math.floor(seededFraction(seed + 11) * canvasRevealDotOpacities.length)
          const colorIndex = Math.floor(seededFraction(seed + 23) * palette.length)
          const x = column * spacing + spacing / 2
          const y = row * spacing + spacing / 2

          nextDots.push({
            x,
            y,
            opacity: canvasRevealDotOpacities[opacityIndex] ?? canvasRevealDotOpacities[0],
            colorIndex,
            phase: seededFraction(seed + 71) * Math.PI * 2,
            speed: 0.55 + seededFraction(seed + 89) * 0.9,
            sizeFactor: 1,
          })
        }
      }

      return nextDots
    }

    const paintFrame = (timestamp: number, animate: boolean) => {
      if (canvasWidth <= 0 || canvasHeight <= 0) {
        return
      }

      context.setTransform(pixelRatio, 0, 0, pixelRatio, 0, 0)
      context.fillStyle = backgroundColor
      context.fillRect(0, 0, canvasWidth, canvasHeight)

      const time = (timestamp / 1000) * animationSpeed
      const dotPixelSize = Math.max(1, dotSize)

      for (const dot of dots) {
        const motion = resolveCanvasRevealDotTwinkle({
          phase: dot.phase,
          speed: dot.speed,
          timeSeconds: time,
          animate,
        })
        const alpha = Math.min(1, Math.max(0.02, dot.opacity * opacity * motion.alphaMultiplier))
        const color = palette[dot.colorIndex] ?? palette[0]
        const size = dotPixelSize * dot.sizeFactor

        context.globalAlpha = alpha
        context.fillStyle = `rgb(${color[0]}, ${color[1]}, ${color[2]})`
        context.fillRect(Math.round(dot.x - size / 2), Math.round(dot.y - size / 2), size, size)
      }

      context.globalAlpha = 1
      // The trial countdown starts only after the still or animated field has painted.
      if (animate || presentsTrialStill()) firstFrame?.painted()
    }

    const resizeCanvas = () => {
      const bounds = container.getBoundingClientRect()
      const width = Math.floor(bounds.width)
      const height = Math.floor(bounds.height)

      if (width <= 0 || height <= 0) {
        return false
      }

      pixelRatio = Math.min(window.devicePixelRatio || 1, 1.5)
      canvasWidth = width
      canvasHeight = height
      canvas.width = Math.ceil(width * pixelRatio)
      canvas.height = Math.ceil(height * pixelRatio)
      dots = buildDots(width, height)
      paintFrame(performance.now(), shouldRun)

      return true
    }

    const requestResizeRetry = () => {
      if (resizeRetryFrame) {
        return
      }

      resizeRetryFrame = window.requestAnimationFrame(() => {
        resizeRetryFrame = 0
        startSizedAnimation()
      })
    }

    const draw = (timestamp: number) => {
      if (!shouldRun) {
        return
      }

      if (timestamp - lastPaint >= 1000 / 30) {
        lastPaint = timestamp
        paintFrame(timestamp, true)
      }

      animationFrame = window.requestAnimationFrame(draw)
    }

    const stopAnimation = () => {
      shouldRun = false
      if (animationFrame) {
        window.cancelAnimationFrame(animationFrame)
        animationFrame = 0
      }

      if (resizeRetryFrame) {
        window.cancelAnimationFrame(resizeRetryFrame)
        resizeRetryFrame = 0
      }

      paintFrame(performance.now(), false)
    }

    // Retry and initial layout both need to start the loop after the first paint.
    const startSizedAnimation = () => {
      if (!resizeCanvas()) {
        if (shouldRun) requestResizeRetry()
        return
      }
      if (shouldRun && !animationFrame) animationFrame = window.requestAnimationFrame(draw)
    }

    const startAnimation = () => {
      if (shouldRun) return
      shouldRun = true
      lastPaint = 0
      startSizedAnimation()
    }

    const updateAnimationState = () => {
      const shouldAnimate = shouldAnimateAmbientBackground({
        prefersReducedMotion: reducedMotionQuery.matches,
        compactViewport: compactViewportQuery.matches,
        allowCompactViewport: true,
        documentHidden: document.hidden,
        respectSystemReducedMotion: respectSystemReducedMotionInTrial,
      })

      if (shouldAnimate) {
        startAnimation()
      } else {
        stopAnimation()
        if (presentsTrialStill() && !canvasWidth) startSizedAnimation()
      }
    }

    const handleResize = () => {
      if (!resizeCanvas()) {
        requestResizeRetry()
      }
    }

    const resizeObserver = new ResizeObserver(handleResize)
    resizeObserver.observe(container)
    window.addEventListener("resize", handleResize)
    reducedMotionQuery.addEventListener("change", updateAnimationState)
    compactViewportQuery.addEventListener("change", updateAnimationState)
    document.addEventListener("visibilitychange", updateAnimationState)
    updateAnimationState()

    return () => {
      stopAnimation()
      firstFrame?.reset()
      resizeObserver.disconnect()
      window.removeEventListener("resize", handleResize)
      reducedMotionQuery.removeEventListener("change", updateAnimationState)
      compactViewportQuery.removeEventListener("change", updateAnimationState)
      document.removeEventListener("visibilitychange", updateAnimationState)
    }
  }, [accentColor, animationSpeed, backgroundColor, dotColor, dotSize, dotSpacing, onRenderReadyChange, opacity, respectSystemReducedMotionInTrial])

  return (
    <div
      ref={containerRef}
      className={cn(styles.effectLayer, styles.massageLabCanvasRevealDots, className)}
      style={style}
      aria-hidden="true"
    >
      <canvas ref={canvasRef} className={styles.canvasRevealDotsCanvas} />
      <span className={styles.canvasRevealDotsOverlay} />
    </div>
  )
}

// AtmoShaper Spotlight by Manu Arora, adapted with CSS keyframes so no Motion runtime is added.
export function MassageLabSpotlightNewBackground({
  className,
  spotlight,
}: BackgroundEffectProps) {
  const resolved = resolveSpotlightNewOptions(spotlight)
  const colorTriplet = hexToRgbTriplet(resolved.color)
  const style = {
    "--ml-spotlight-color": colorTriplet,
    "--ml-spotlight-opacity": resolved.opacity,
    "--ml-spotlight-width": `${resolved.width}px`,
    "--ml-spotlight-height": `${resolved.height}px`,
    "--ml-spotlight-small-width": `${resolved.smallWidth}px`,
    "--ml-spotlight-translate-y": `${resolved.translateY}px`,
    "--ml-spotlight-duration": `${resolved.duration}s`,
    "--ml-spotlight-x-offset": `${resolved.xOffset}px`,
  } as CSSProperties

  const renderBeams = () => (
    <>
      <span className={cn(styles.spotlightNewBeam, styles.spotlightNewBeamPrimary)} />
      <span className={cn(styles.spotlightNewBeam, styles.spotlightNewBeamSecondary)} />
      <span className={cn(styles.spotlightNewBeam, styles.spotlightNewBeamTertiary)} />
    </>
  )

  return (
    <div
      className={cn(styles.effectLayer, styles.massageLabSpotlightNew, className)}
      style={style}
      aria-hidden="true"
    >
      <div className={cn(styles.spotlightNewGroup, styles.spotlightNewGroupLeft)}>
        {renderBeams()}
      </div>
      <div className={cn(styles.spotlightNewGroup, styles.spotlightNewGroupRight)}>
        {renderBeams()}
      </div>
    </div>
  )
}

// AtmoShaper Lamp Glow by Manu Arora, adapted as an internal passive background.
export function MassageLabLampEffectBackground({
  className,
  lamp,
}: BackgroundEffectProps) {
  const resolved = resolveLampSectionOptions(lamp)
  const lampColorTriplet = hexToRgbTriplet(resolved.color)
  const coreGlowWidth = Math.round(Math.max(144, resolved.glowWidth * 0.58))
  const style = {
    "--ml-lamp-background": resolved.backgroundColor,
    "--ml-lamp-color": lampColorTriplet,
    "--ml-lamp-glow-opacity": resolved.glowOpacity,
    "--ml-lamp-beam-width": `${resolved.beamWidth}px`,
    "--ml-lamp-glow-width": `${resolved.glowWidth}px`,
    "--ml-lamp-core-glow-width": `${coreGlowWidth}px`,
    "--ml-lamp-vertical-offset": `${resolved.verticalOffset}px`,
    "--ml-lamp-pulse-speed": `${resolved.pulseSpeed}s`,
  } as CSSProperties

  return (
    <div
      className={cn(styles.effectLayer, styles.massageLabLampEffect, className)}
      style={style}
      aria-hidden="true"
    >
      <div className={styles.lampRig}>
        <span className={cn(styles.lampBeam, styles.lampBeamLeft)} />
        <span className={cn(styles.lampBeam, styles.lampBeamRight)} />
        <span className={styles.lampWideGlow} />
        <span className={styles.lampCoreGlow} />
        <span className={styles.lampLine} />
      </div>
    </div>
  )
}

export function MassageLabSparklesBackground({ className }: BackgroundEffectProps) {
  return (
    <div className={cn(styles.effectLayer, styles.sparkles, className)} aria-hidden="true">
      {sparkles.map(([x, y, size, delay]) => (
        <span
          key={`${x}-${y}`}
          className={styles.sparkle}
          style={{
            "--x": x,
            "--y": y,
            "--size": size,
            "--delay": delay,
          } as CSSProperties}
        />
      ))}
    </div>
  )
}

function resolveGradientAnimationOptions(
  gradientAnimation: GradientAnimationOptions | undefined,
): Required<GradientAnimationOptions> {
  return {
    backgroundStartColor: normalizeHexColor(gradientAnimation?.backgroundStartColor, DEFAULT_GRADIENT_ANIMATION.backgroundStartColor),
    backgroundEndColor: normalizeHexColor(gradientAnimation?.backgroundEndColor, DEFAULT_GRADIENT_ANIMATION.backgroundEndColor),
    firstColor: normalizeHexColor(gradientAnimation?.firstColor, DEFAULT_GRADIENT_ANIMATION.firstColor),
    secondColor: normalizeHexColor(gradientAnimation?.secondColor, DEFAULT_GRADIENT_ANIMATION.secondColor),
    thirdColor: normalizeHexColor(gradientAnimation?.thirdColor, DEFAULT_GRADIENT_ANIMATION.thirdColor),
    fourthColor: normalizeHexColor(gradientAnimation?.fourthColor, DEFAULT_GRADIENT_ANIMATION.fourthColor),
    fifthColor: normalizeHexColor(gradientAnimation?.fifthColor, DEFAULT_GRADIENT_ANIMATION.fifthColor),
    speed: clampNumber(gradientAnimation?.speed, DEFAULT_GRADIENT_ANIMATION.speed, 0.25, 2.5),
    size: clampNumber(gradientAnimation?.size, DEFAULT_GRADIENT_ANIMATION.size, 45, 120),
  }
}

function resolveMassageLabGradientOptions(
  massageLabGradient: MassageLabGradientOptions | undefined,
): Required<MassageLabGradientOptions> {
  const requestedHarmony = massageLabGradient?.harmony

  return {
    primaryColor: normalizeHexColor(massageLabGradient?.primaryColor, DEFAULT_MASSAGE_LAB_GRADIENT.primaryColor),
    harmony: requestedHarmony && massageLabGradientHarmonies.has(requestedHarmony)
      ? requestedHarmony
      : DEFAULT_MASSAGE_LAB_GRADIENT.harmony,
    opacity: clampNumber(massageLabGradient?.opacity, DEFAULT_MASSAGE_LAB_GRADIENT.opacity, 0.15, 1),
  }
}

function resolveMassageLabHoleOptions(
  massageLabHole: MassageLabHoleOptions | undefined,
): Required<MassageLabHoleOptions> {
  return {
    strokeColor: normalizeHexColor(massageLabHole?.strokeColor, DEFAULT_MASSAGE_LAB_HOLE.strokeColor),
    numberOfLines: Math.trunc(clampNumber(massageLabHole?.numberOfLines, DEFAULT_MASSAGE_LAB_HOLE.numberOfLines, 12, 96)),
    numberOfDiscs: Math.trunc(clampNumber(massageLabHole?.numberOfDiscs, DEFAULT_MASSAGE_LAB_HOLE.numberOfDiscs, 12, 96)),
    particleColor: normalizeHexColor(massageLabHole?.particleColor, DEFAULT_MASSAGE_LAB_HOLE.particleColor),
  }
}

function resolveMassageLabStarsOptions(
  massageLabStars: MassageLabStarsOptions | undefined,
): Required<MassageLabStarsOptions> {
  return {
    starColor: normalizeHexColor(massageLabStars?.starColor, DEFAULT_MASSAGE_LAB_STARS.starColor),
    speed: clampNumber(massageLabStars?.speed, DEFAULT_MASSAGE_LAB_STARS.speed, 18, 120),
    density: clampNumber(massageLabStars?.density, DEFAULT_MASSAGE_LAB_STARS.density, 0.25, 1.5),
    factor: clampNumber(massageLabStars?.factor, DEFAULT_MASSAGE_LAB_STARS.factor, 0, 0.12),
  }
}

function createMassageLabGradientPalette(
  primaryColor: string,
  harmony: MassageLabGradientHarmony,
): [string, string, string] {
  const [hue, saturation, lightness] = rgbToHsl(parseHexColorToRgb(primaryColor))
  const richSaturation = Math.min(0.92, Math.max(0.34, saturation))
  const balancedLightness = Math.min(0.72, Math.max(0.24, lightness))

  switch (harmony) {
    case "complementary":
      return [
        hslToHex(hue - 8, richSaturation, balancedLightness),
        hslToHex(hue + 180, Math.min(0.9, richSaturation * 0.9), Math.min(0.68, balancedLightness + 0.04)),
        hslToHex(hue + 8, richSaturation, Math.max(0.22, balancedLightness - 0.03)),
      ]
    case "split-complementary":
      return [
        hslToHex(hue, richSaturation, balancedLightness),
        hslToHex(hue + 150, Math.min(0.88, richSaturation * 0.9), Math.min(0.7, balancedLightness + 0.03)),
        hslToHex(hue + 210, Math.min(0.9, richSaturation * 0.95), Math.max(0.24, balancedLightness - 0.04)),
      ]
    case "triad":
      return [
        hslToHex(hue, richSaturation, balancedLightness),
        hslToHex(hue + 120, Math.min(0.9, richSaturation * 0.92), Math.min(0.7, balancedLightness + 0.02)),
        hslToHex(hue + 240, Math.min(0.9, richSaturation * 0.96), Math.max(0.24, balancedLightness - 0.03)),
      ]
    case "square":
      return [
        hslToHex(hue, richSaturation, balancedLightness),
        hslToHex(hue + 90, Math.min(0.86, richSaturation * 0.9), Math.min(0.68, balancedLightness + 0.04)),
        hslToHex(hue + 180, Math.min(0.9, richSaturation * 0.94), Math.max(0.24, balancedLightness - 0.04)),
      ]
    case "compound":
      return [
        hslToHex(hue - 24, Math.min(0.92, richSaturation * 0.94), Math.min(0.68, balancedLightness + 0.02)),
        hslToHex(hue, richSaturation, balancedLightness),
        hslToHex(hue + 180, Math.min(0.88, richSaturation * 0.86), Math.max(0.26, balancedLightness - 0.05)),
      ]
    case "shades":
      return [
        hslToHex(hue, richSaturation, Math.min(0.82, balancedLightness + 0.22)),
        hslToHex(hue, richSaturation, balancedLightness),
        hslToHex(hue, richSaturation, Math.max(0.16, balancedLightness - 0.24)),
      ]
    case "monochromatic":
      return [
        hslToHex(hue, Math.min(0.7, richSaturation * 0.64), Math.min(0.78, balancedLightness + 0.18)),
        hslToHex(hue, richSaturation, balancedLightness),
        hslToHex(hue, Math.min(0.98, richSaturation * 1.08), Math.max(0.2, balancedLightness - 0.18)),
      ]
    case "analogous":
    default:
      return [
        hslToHex(hue - 32, Math.min(0.9, richSaturation * 0.9), Math.max(0.26, balancedLightness - 0.02)),
        hslToHex(hue, richSaturation, balancedLightness),
        hslToHex(hue + 32, Math.min(0.92, richSaturation * 0.98), Math.min(0.72, balancedLightness + 0.04)),
      ]
  }
}

function resolveCanvasRevealDotsOptions(
  canvasRevealDots: CanvasRevealDotsOptions | undefined,
): Required<CanvasRevealDotsOptions> {
  const resolved = {
    backgroundColor: normalizeHexColor(canvasRevealDots?.backgroundColor, DEFAULT_CANVAS_REVEAL_DOTS.backgroundColor),
    dotColor: normalizeHexColor(canvasRevealDots?.dotColor, DEFAULT_CANVAS_REVEAL_DOTS.dotColor),
    accentColor: normalizeHexColor(canvasRevealDots?.accentColor, DEFAULT_CANVAS_REVEAL_DOTS.accentColor),
    dotSize: clampNumber(canvasRevealDots?.dotSize, DEFAULT_CANVAS_REVEAL_DOTS.dotSize, 1, 5),
    dotSpacing: clampNumber(canvasRevealDots?.dotSpacing, DEFAULT_CANVAS_REVEAL_DOTS.dotSpacing, 4, 24),
    opacity: clampNumber(canvasRevealDots?.opacity, DEFAULT_CANVAS_REVEAL_DOTS.opacity, 0.08, 1),
    animationSpeed: clampNumber(canvasRevealDots?.animationSpeed, DEFAULT_CANVAS_REVEAL_DOTS.animationSpeed, 0.1, 1),
    showGradient:
      typeof canvasRevealDots?.showGradient === "boolean"
        ? canvasRevealDots.showGradient
        : DEFAULT_CANVAS_REVEAL_DOTS.showGradient,
  }

  return isLegacyCanvasRevealDotsDefault(resolved) ? DEFAULT_CANVAS_REVEAL_DOTS : resolved
}

function resolveBackgroundLinesOptions(
  backgroundLines: BackgroundLinesOptions | undefined,
): Required<BackgroundLinesOptions> {
  const colors = DEFAULT_BACKGROUND_LINES.colors.map((fallback, index) => (
    normalizeHexColor(backgroundLines?.colors?.[index], fallback)
  ))

  return {
    paletteMode: backgroundLines?.paletteMode === "resolved" ? "resolved" : "source",
    sourceBackdrop: backgroundLines?.sourceBackdrop === true,
    backgroundColor: normalizeHexColor(backgroundLines?.backgroundColor, DEFAULT_BACKGROUND_LINES.backgroundColor),
    colors,
    duration: clampNumber(backgroundLines?.duration, DEFAULT_BACKGROUND_LINES.duration, 4, 18),
    intensity: clampNumber(backgroundLines?.intensity, DEFAULT_BACKGROUND_LINES.intensity, 0.1, 1),
    count: Math.round(clampNumber(backgroundLines?.count, DEFAULT_BACKGROUND_LINES.count, 6, 26)),
    lineWidth: clampNumber(backgroundLines?.lineWidth, DEFAULT_BACKGROUND_LINES.lineWidth, 0.5, 6),
    glowStrength: clampNumber(backgroundLines?.glowStrength, DEFAULT_BACKGROUND_LINES.glowStrength, 0, 24),
  }
}

function resolveSpotlightNewOptions(spotlight: SpotlightNewOptions | undefined): Required<SpotlightNewOptions> {
  return {
    color: normalizeHexColor(spotlight?.color, DEFAULT_SPOTLIGHT_NEW.color),
    opacity: clampNumber(spotlight?.opacity, DEFAULT_SPOTLIGHT_NEW.opacity, 0.25, 1.5),
    width: clampNumber(spotlight?.width, DEFAULT_SPOTLIGHT_NEW.width, 240, 900),
    height: clampNumber(spotlight?.height, DEFAULT_SPOTLIGHT_NEW.height, 600, 1800),
    smallWidth: clampNumber(spotlight?.smallWidth, DEFAULT_SPOTLIGHT_NEW.smallWidth, 120, 420),
    translateY: clampNumber(spotlight?.translateY, DEFAULT_SPOTLIGHT_NEW.translateY, -650, 120),
    duration: clampNumber(spotlight?.duration, DEFAULT_SPOTLIGHT_NEW.duration, 3, 16),
    xOffset: clampNumber(spotlight?.xOffset, DEFAULT_SPOTLIGHT_NEW.xOffset, 0, 220),
  }
}

function resolveLampSectionOptions(lamp: LampSectionOptions | undefined): Required<LampSectionOptions> {
  return {
    backgroundColor: normalizeHexColor(lamp?.backgroundColor, DEFAULT_LAMP_SECTION.backgroundColor),
    color: normalizeHexColor(lamp?.color, DEFAULT_LAMP_SECTION.color),
    glowOpacity: clampNumber(lamp?.glowOpacity, DEFAULT_LAMP_SECTION.glowOpacity, 0.18, 0.95),
    beamWidth: clampNumber(lamp?.beamWidth, DEFAULT_LAMP_SECTION.beamWidth, 240, 900),
    glowWidth: clampNumber(lamp?.glowWidth, DEFAULT_LAMP_SECTION.glowWidth, 180, 900),
    verticalOffset: clampNumber(lamp?.verticalOffset, DEFAULT_LAMP_SECTION.verticalOffset, -320, 160),
    pulseSpeed: clampNumber(lamp?.pulseSpeed, DEFAULT_LAMP_SECTION.pulseSpeed, 4, 18),
  }
}

function resolveMassageLabAuroraOptions(
  aurora: MassageLabAuroraOptions | undefined,
): Required<MassageLabAuroraOptions> {
  const colors = DEFAULT_MASSAGE_LAB_AURORA.colors.map((fallback, index) => (
    normalizeHexColor(aurora?.colors?.[index], fallback)
  ))

  return {
    backgroundColor: normalizeHexColor(
      aurora?.backgroundColor,
      DEFAULT_MASSAGE_LAB_AURORA.backgroundColor,
    ),
    colors,
    speed: clampNumber(aurora?.speed, DEFAULT_MASSAGE_LAB_AURORA.speed, 0.25, 2),
    intensity: clampNumber(aurora?.intensity, DEFAULT_MASSAGE_LAB_AURORA.intensity, 0.1, 1),
    blur: clampNumber(aurora?.blur, DEFAULT_MASSAGE_LAB_AURORA.blur, 0, 30),
    reach: clampNumber(aurora?.reach, DEFAULT_MASSAGE_LAB_AURORA.reach, 30, 100),
  }
}

function resolveMassageLabDottedGlowOptions(
  dottedGlow: MassageLabDottedGlowOptions | undefined,
): Required<MassageLabDottedGlowOptions> {
  return {
    backgroundColor: normalizeHexColor(dottedGlow?.backgroundColor, DEFAULT_MASSAGE_LAB_DOTTED_GLOW.backgroundColor),
    dotColor: normalizeHexColor(dottedGlow?.dotColor, DEFAULT_MASSAGE_LAB_DOTTED_GLOW.dotColor),
    glowColor: normalizeHexColor(dottedGlow?.glowColor, DEFAULT_MASSAGE_LAB_DOTTED_GLOW.glowColor),
    speed: clampNumber(dottedGlow?.speed, DEFAULT_MASSAGE_LAB_DOTTED_GLOW.speed, 0.25, 2),
    dotSize: clampNumber(dottedGlow?.dotSize, DEFAULT_MASSAGE_LAB_DOTTED_GLOW.dotSize, 0.5, 4),
    dotSpacing: clampNumber(dottedGlow?.dotSpacing, DEFAULT_MASSAGE_LAB_DOTTED_GLOW.dotSpacing, 8, 28),
    opacity: clampNumber(dottedGlow?.opacity, DEFAULT_MASSAGE_LAB_DOTTED_GLOW.opacity, 0.1, 1),
    glowStrength: clampNumber(dottedGlow?.glowStrength, DEFAULT_MASSAGE_LAB_DOTTED_GLOW.glowStrength, 0, 12),
  }
}

/** Checks resolved scene values so saved and newly selected defaults behave alike. */
function isAuthoredBubblesDefault(options: Required<MassageLabBubbleOptions>) {
  const source = DEFAULT_MASSAGE_LAB_BUBBLE
  return options.paletteMode === source.paletteMode
    && options.speed === source.speed && options.intensity === source.intensity && options.size === source.size
    && options.blur === source.blur && options.blendStrength === source.blendStrength
    && source.colors.every((color, index) => options.colors[index] === color)
}

/** Limits the legacy backing emulation to the physically registered authored preset. */
function isBubblesViewportTilePreset(options: Required<MassageLabBubbleOptions>) {
  return options.paletteMode === "source" && options.speed === 1.8 && options.intensity === 0.6
    && options.size === 1.8 && options.blur === 80 && options.blendStrength === 10
    && DEFAULT_MASSAGE_LAB_BUBBLE.colors.every((color, index) => options.colors[index] === color)
}

function resolveMassageLabBubbleOptions(
  bubble: MassageLabBubbleOptions | undefined,
): Required<MassageLabBubbleOptions> {
  const colors = DEFAULT_MASSAGE_LAB_BUBBLE.colors.map((fallback, index) => (
    normalizeHexColor(bubble?.colors?.[index], fallback)
  ))

  return {
    paletteMode: bubble?.paletteMode === "resolved" ? "resolved" : "source",
    backgroundColor: normalizeHexColor(bubble?.backgroundColor, DEFAULT_MASSAGE_LAB_BUBBLE.backgroundColor),
    colors,
    speed: clampNumber(bubble?.speed, DEFAULT_MASSAGE_LAB_BUBBLE.speed, 0.25, 2),
    intensity: clampNumber(bubble?.intensity, DEFAULT_MASSAGE_LAB_BUBBLE.intensity, 0.1, 1),
    size: clampNumber(bubble?.size, DEFAULT_MASSAGE_LAB_BUBBLE.size, 0.5, 2),
    blur: clampNumber(bubble?.blur, DEFAULT_MASSAGE_LAB_BUBBLE.blur, 0, 80),
    blendStrength: clampNumber(bubble?.blendStrength, DEFAULT_MASSAGE_LAB_BUBBLE.blendStrength, 10, 30),
  }
}

function resolveMassageLabBackgroundBeamsOptions(
  beams: MassageLabBackgroundBeamsOptions | undefined,
): Required<MassageLabBackgroundBeamsOptions> {
  const colors = DEFAULT_MASSAGE_LAB_BACKGROUND_BEAMS.colors.map((fallback, index) => (
    normalizeHexColor(beams?.colors?.[index], fallback)
  ))

  return {
    paletteMode: beams?.paletteMode === "resolved" ? "resolved" : "source",
    backgroundColor: normalizeHexColor(
      beams?.backgroundColor,
      DEFAULT_MASSAGE_LAB_BACKGROUND_BEAMS.backgroundColor,
    ),
    colors,
    speed: clampNumber(beams?.speed, DEFAULT_MASSAGE_LAB_BACKGROUND_BEAMS.speed, 0.25, 2),
    intensity: clampNumber(beams?.intensity, DEFAULT_MASSAGE_LAB_BACKGROUND_BEAMS.intensity, 0.1, 1),
    beamWidth: clampNumber(beams?.beamWidth, DEFAULT_MASSAGE_LAB_BACKGROUND_BEAMS.beamWidth, 0.2, 2),
    glowStrength: clampNumber(beams?.glowStrength, DEFAULT_MASSAGE_LAB_BACKGROUND_BEAMS.glowStrength, 0, 20),
  }
}

function resolveMassageLabCollisionBeamsOptions(
  beams: MassageLabCollisionBeamsOptions | undefined,
): Required<MassageLabCollisionBeamsOptions> {
  return {
    paletteMode: beams?.paletteMode === "resolved" ? "resolved" : "source",
    backgroundColor: normalizeHexColor(beams?.backgroundColor, DEFAULT_MASSAGE_LAB_COLLISION_BEAMS.backgroundColor),
    beamColor: normalizeHexColor(beams?.beamColor, DEFAULT_MASSAGE_LAB_COLLISION_BEAMS.beamColor),
    accentColor: normalizeHexColor(beams?.accentColor, DEFAULT_MASSAGE_LAB_COLLISION_BEAMS.accentColor),
    particleColor: normalizeHexColor(beams?.particleColor, DEFAULT_MASSAGE_LAB_COLLISION_BEAMS.particleColor),
    surfaceColor: normalizeHexColor(beams?.surfaceColor, DEFAULT_MASSAGE_LAB_COLLISION_BEAMS.surfaceColor),
    speed: clampNumber(beams?.speed, DEFAULT_MASSAGE_LAB_COLLISION_BEAMS.speed, 0.25, 2),
    intensity: clampNumber(beams?.intensity, DEFAULT_MASSAGE_LAB_COLLISION_BEAMS.intensity, 0.1, 1),
    beamWidth: clampNumber(beams?.beamWidth, DEFAULT_MASSAGE_LAB_COLLISION_BEAMS.beamWidth, 0.5, 4),
    burstSize: clampNumber(beams?.burstSize, DEFAULT_MASSAGE_LAB_COLLISION_BEAMS.burstSize, 0.5, 2),
  }
}

function resolveMassageLabGlowingStarsOptions(
  stars: MassageLabGlowingStarsOptions | undefined,
): Required<MassageLabGlowingStarsOptions> {
  return {
    paletteMode: stars?.paletteMode === "resolved" ? "resolved" : "source",
    backgroundColor: normalizeHexColor(stars?.backgroundColor, DEFAULT_MASSAGE_LAB_GLOWING_STARS.backgroundColor),
    starColor: normalizeHexColor(stars?.starColor, DEFAULT_MASSAGE_LAB_GLOWING_STARS.starColor),
    peakColor: normalizeHexColor(stars?.peakColor, DEFAULT_MASSAGE_LAB_GLOWING_STARS.peakColor),
    afterglowColor: normalizeHexColor(stars?.afterglowColor, DEFAULT_MASSAGE_LAB_GLOWING_STARS.afterglowColor),
    glowCoreColor: normalizeHexColor(stars?.glowCoreColor, DEFAULT_MASSAGE_LAB_GLOWING_STARS.glowCoreColor),
    glowAuraColor: normalizeHexColor(stars?.glowAuraColor, DEFAULT_MASSAGE_LAB_GLOWING_STARS.glowAuraColor),
    speed: clampNumber(stars?.speed, DEFAULT_MASSAGE_LAB_GLOWING_STARS.speed, 0.25, 2),
    intensity: clampNumber(stars?.intensity, DEFAULT_MASSAGE_LAB_GLOWING_STARS.intensity, 0.1, 1),
    activeStars: Math.round(clampNumber(stars?.activeStars, DEFAULT_MASSAGE_LAB_GLOWING_STARS.activeStars, 1, 18)),
    starSize: clampNumber(stars?.starSize, DEFAULT_MASSAGE_LAB_GLOWING_STARS.starSize, 0.5, 3),
    glowStrength: clampNumber(stars?.glowStrength, DEFAULT_MASSAGE_LAB_GLOWING_STARS.glowStrength, 0, 2),
  }
}

function resolveMassageLabMeteorsOptions(
  meteors: MassageLabMeteorsOptions | undefined,
): Required<MassageLabMeteorsOptions> {
  return {
    paletteMode: meteors?.paletteMode === "resolved" ? "resolved" : "source",
    backgroundColor: normalizeHexColor(meteors?.backgroundColor, DEFAULT_MASSAGE_LAB_METEORS.backgroundColor),
    meteorColor: normalizeHexColor(meteors?.meteorColor, DEFAULT_MASSAGE_LAB_METEORS.meteorColor),
    tailColor: normalizeHexColor(meteors?.tailColor, DEFAULT_MASSAGE_LAB_METEORS.tailColor),
    glowColor: normalizeHexColor(meteors?.glowColor, DEFAULT_MASSAGE_LAB_METEORS.glowColor),
    edgeColor: normalizeHexColor(meteors?.edgeColor, DEFAULT_MASSAGE_LAB_METEORS.edgeColor),
    speed: clampNumber(meteors?.speed, DEFAULT_MASSAGE_LAB_METEORS.speed, 0.25, 2),
    intensity: clampNumber(meteors?.intensity, DEFAULT_MASSAGE_LAB_METEORS.intensity, 0.1, 1),
    count: Math.round(clampNumber(meteors?.count, DEFAULT_MASSAGE_LAB_METEORS.count, 4, 48)),
    size: clampNumber(meteors?.size, DEFAULT_MASSAGE_LAB_METEORS.size, 0.5, 5),
    tailLength: clampNumber(meteors?.tailLength, DEFAULT_MASSAGE_LAB_METEORS.tailLength, 15, 140),
  }
}

/** Accepts six-digit hex only and returns the renderer-safe fallback for every other format. */
function normalizeHexColor(value: string | undefined, fallback: string) {
  return typeof value === "string" && /^#[0-9a-fA-F]{6}$/.test(value) ? value.toUpperCase() : fallback
}

/** Converts an already-normalized six-digit hex value to rgba with the requested alpha. */
function hexColorWithAlpha(value: string, alpha: number) {
  const red = Number.parseInt(value.slice(1, 3), 16)
  const green = Number.parseInt(value.slice(3, 5), 16)
  const blue = Number.parseInt(value.slice(5, 7), 16)
  return `rgba(${red}, ${green}, ${blue}, ${alpha})`
}

function clampNumber(value: unknown, fallback: number, min: number, max: number) {
  const number = Number(value)
  return Number.isFinite(number) ? Math.min(max, Math.max(min, number)) : fallback
}

function isLegacyCanvasRevealDotsDefault(resolved: Required<CanvasRevealDotsOptions>) {
  // Keep existing saved settings from the first teal CSS-grid pass from forcing the wrong demo look.
  return Object.entries(LEGACY_CANVAS_REVEAL_DOTS).every(([key, value]) => (
    resolved[key as keyof CanvasRevealDotsOptions] === value
  ))
}

function seededFraction(seed: number) {
  const value = Math.sin(seed * 12.9898) * 43758.5453
  return value - Math.floor(value)
}

function buildMassageLabStarsShadow(count: number, color: string, seedBase: number) {
  return Array.from({ length: count }, (_, index) => {
    const seed = seedBase + index * 97
    const x = Math.floor(seededFraction(seed + 11) * 4000) - 2000
    const y = Math.floor(seededFraction(seed + 29) * 4000) - 2000
    return `${x}px ${y}px ${color}`
  }).join(", ")
}

function parseHexColorToRgb(value: string): RgbColor {
  const hex = normalizeHexColor(value, "#FFFFFF").slice(1)
  return [
    Number.parseInt(hex.slice(0, 2), 16),
    Number.parseInt(hex.slice(2, 4), 16),
    Number.parseInt(hex.slice(4, 6), 16),
  ]
}

function mixRgb(first: RgbColor, second: RgbColor, amount: number): RgbColor {
  return [
    Math.round(first[0] + (second[0] - first[0]) * amount),
    Math.round(first[1] + (second[1] - first[1]) * amount),
    Math.round(first[2] + (second[2] - first[2]) * amount),
  ]
}

function rgbToHsl([red, green, blue]: RgbColor): RgbColor {
  const r = red / 255
  const g = green / 255
  const b = blue / 255
  const max = Math.max(r, g, b)
  const min = Math.min(r, g, b)
  const lightness = (max + min) / 2

  if (max === min) {
    return [0, 0, lightness]
  }

  const delta = max - min
  const saturation = lightness > 0.5
    ? delta / (2 - max - min)
    : delta / (max + min)
  let hue = 0

  if (max === r) {
    hue = ((g - b) / delta + (g < b ? 6 : 0)) * 60
  } else if (max === g) {
    hue = ((b - r) / delta + 2) * 60
  } else {
    hue = ((r - g) / delta + 4) * 60
  }

  return [hue, saturation, lightness]
}

function hslToHex(rawHue: number, saturation: number, lightness: number) {
  const hue = ((rawHue % 360) + 360) % 360
  const s = Math.min(1, Math.max(0, saturation))
  const l = Math.min(1, Math.max(0, lightness))
  const chroma = (1 - Math.abs(2 * l - 1)) * s
  const x = chroma * (1 - Math.abs(((hue / 60) % 2) - 1))
  const match = l - chroma / 2
  let r = 0
  let g = 0
  let b = 0

  if (hue < 60) {
    r = chroma
    g = x
  } else if (hue < 120) {
    r = x
    g = chroma
  } else if (hue < 180) {
    g = chroma
    b = x
  } else if (hue < 240) {
    g = x
    b = chroma
  } else if (hue < 300) {
    r = x
    b = chroma
  } else {
    r = chroma
    b = x
  }

  const toHex = (channel: number) => Math.round((channel + match) * 255)
    .toString(16)
    .padStart(2, "0")
    .toUpperCase()

  return `#${toHex(r)}${toHex(g)}${toHex(b)}`
}

function hexToRgbTriplet(value: string) {
  const hex = normalizeHexColor(value, "#FFFFFF").slice(1)
  const red = Number.parseInt(hex.slice(0, 2), 16)
  const green = Number.parseInt(hex.slice(2, 4), 16)
  const blue = Number.parseInt(hex.slice(4, 6), 16)

  return `${red}, ${green}, ${blue}`
}
