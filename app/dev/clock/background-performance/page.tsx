import { notFound } from "next/navigation"

import styles from "@/components/backgrounds/BackgroundHost.module.css"
import {
  MassageLabBackgroundBeams,
  MassageLabBubbleBackground,
  type MassageLabBackgroundBeamsOptions,
  type MassageLabBubbleOptions,
  type MassageLabHoleOptions,
  type MassageLabLightSpeedOptions,
} from "@/components/backgrounds/effects/css-backgrounds"
import MassageLabAuroraBarsBackground from "@/components/backgrounds/effects/massage-lab-aurora-bars-background"
import { cn } from "@/lib/utils"

import { BubblesGpuComparison } from "./bubbles-gpu-comparison"
import { DescentCanvasComparison } from "./descent-canvas-comparison"
import { RoamingSweepCanvasComparison } from "./roaming-sweep-canvas-comparison"
import { StarlightShadowComparison } from "./starlight-shadow-comparison"

export const metadata = {
  title: "Clock Background Performance",
  robots: { index: false, follow: false },
}

const customizedBubbles = {
  backgroundColor: "#122343",
  blendStrength: 10,
  blur: 80,
  colors: ["#ffaaaa", "#aaffaa", "#aaaaff", "#ffffaa", "#aaffff"],
  intensity: 0.6,
  paletteMode: "resolved",
  size: 1.8,
  speed: 1.8,
} satisfies MassageLabBubbleOptions

const customizedSweep = {
  backgroundColor: "#292620",
  beamWidth: 2,
  colors: ["#fff18d", "#ff9415", "#cd8b48"],
  glowStrength: 20,
  intensity: 1,
  paletteMode: "resolved",
  speed: 1.8,
} satisfies MassageLabBackgroundBeamsOptions

const customizedDescent = {
  strokeColor: "#f083b7",
  particleColor: "#79e5fa",
  numberOfLines: 96,
  numberOfDiscs: 96,
} satisfies MassageLabHoleOptions

const customizedStarlight = {
  particleCount: 200,
  warpSpeed: 8,
  lightColor: "#42d0ff",
  intensity: 6,
  radius: 35,
  cylinderLength: 220,
} satisfies MassageLabLightSpeedOptions

const labels = {
  "massage-lab-aurora-bars": "Equalizer",
  "massage-lab-bubble": "Bubbles",
  "massage-lab-background-beams": "Roaming Sweep",
  "massage-lab-hole": "Descent",
  "massage-lab-light-speed": "Starlight",
} as const

/** Isolates the actual renderers for matched captures without involving account or Clock settings. */
export default async function ClockBackgroundPerformancePage({
  searchParams,
}: {
  searchParams: Promise<{
    effect?: string | string[]
    settings?: string | string[]
    variant?: string | string[]
  }>
}) {
  if (process.env.NODE_ENV === "production") notFound()

  const {
    effect = "massage-lab-bubble",
    settings = "default",
    variant = "baseline",
  } = await searchParams
  if (settings !== "default" && settings !== "custom" && settings !== "zero") notFound()
  if (
    variant !== "baseline" && variant !== "candidate" && variant !== "shadow-control"
    && variant !== "canvas" && variant !== "gpu-shadows" && variant !== "gpu-rays" && variant !== "gpu-bubbles" && variant !== "wide-gaussian"
    && variant !== "gpu-composite" && variant !== "gpu-instanced"
  ) notFound()
  if ((variant === "gpu-bubbles" || variant === "wide-gaussian") && effect !== "massage-lab-bubble") notFound()
  if ((variant === "gpu-composite" || variant === "gpu-instanced") && effect !== "massage-lab-hole") notFound()
  if (variant === "canvas" && effect !== "massage-lab-background-beams") notFound()
  if (
    (variant === "shadow-control" || variant === "gpu-shadows" || variant === "gpu-rays")
    && effect !== "massage-lab-light-speed"
  ) notFound()

  const custom = settings === "custom"
  const candidate = variant === "candidate"
  let renderer
  let activeRenderer: "css" | "svg" | undefined

  switch (effect) {
    case "massage-lab-aurora-bars":
      if (settings === "zero") notFound()
      renderer = <MassageLabAuroraBarsBackground
        equalizerClockCanvas={candidate}
        auroraBars={custom ? { barCount: 8, blur: 18 } : undefined}
      />
      break
    case "massage-lab-bubble": {
      const options = settings === "zero" ? { blur: 0 } : custom ? customizedBubbles : undefined
      const wide = variant === "wide-gaussian"
      activeRenderer = candidate || wide || variant === "gpu-bubbles" ? undefined : "css"
      renderer = candidate || wide
        ? <BubblesGpuComparison options={options} downsampleWideBlur={wide} />
        : <MassageLabBubbleBackground
          massageLabBubble={options}
          bubblesClockWebGL={variant === "gpu-bubbles"}
        />
      break
    }
    case "massage-lab-background-beams": {
      const options = settings === "zero" ? { glowStrength: 0 } : custom ? customizedSweep : undefined
      activeRenderer = variant === "canvas" ? undefined : "svg"
      renderer = variant === "canvas"
        ? <RoamingSweepCanvasComparison options={options} />
        : <MassageLabBackgroundBeams groupGlowForComparison={candidate} massageLabBackgroundBeams={options} />
      break
    }
    case "massage-lab-hole":
      if (settings === "zero") notFound()
      renderer = <DescentCanvasComparison
        compositor={variant === "gpu-composite" ? "canvas-upload" : variant === "gpu-instanced" ? "instanced" : undefined}
        legacyTiming={variant === "baseline"}
        options={custom ? customizedDescent : undefined}
      />
      break
    case "massage-lab-light-speed":
      if (settings === "zero") notFound()
      renderer = <StarlightShadowComparison
        comparison={candidate ? "cached-backdrop" : variant === "shadow-control" ? "no-ray-shadow"
          : variant === "gpu-shadows" ? "gpu-shadows" : undefined}
        options={custom ? customizedStarlight : undefined}
        useClockRenderer={variant === "gpu-rays"}
      />
      break
    default:
      notFound()
  }

  return (
    <section
      aria-label={`${labels[effect]} ${variant}`}
      className={cn(styles.host, "fixed inset-0 z-50")}
      data-requested-variant={variant}
      data-active-renderer={activeRenderer}
    >
      {renderer}
    </section>
  )
}
