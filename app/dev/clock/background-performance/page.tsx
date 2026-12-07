import { notFound } from "next/navigation"

import styles from "@/components/backgrounds/BackgroundHost.module.css"
import {
  MassageLabBackgroundBeams,
  MassageLabBubbleBackground,
  type MassageLabBackgroundBeamsOptions,
  type MassageLabBubbleOptions,
} from "@/components/backgrounds/effects/css-backgrounds"
import { cn } from "@/lib/utils"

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
  const bubbles = effect === "massage-lab-bubble"
  if (!bubbles && effect !== "massage-lab-background-beams") notFound()
  if (settings !== "default" && settings !== "custom" && settings !== "zero") notFound()
  if (variant !== "baseline" && (variant !== "candidate" || bubbles)) notFound()

  const bubbleOptions = settings === "custom" ? customizedBubbles : undefined
  const sweepOptions = settings === "custom" ? customizedSweep : undefined
  const label = `${bubbles ? "Bubbles" : "Roaming Sweep"} ${variant}`

  return (
    <section aria-label={label} className={cn(styles.host, "fixed inset-0 z-50")}>
      {bubbles ? (
        <MassageLabBubbleBackground
          massageLabBubble={settings === "zero" ? { blur: 0 } : bubbleOptions}
        />
      ) : (
        <MassageLabBackgroundBeams
          groupGlowForComparison={variant === "candidate"}
          massageLabBackgroundBeams={settings === "zero" ? { glowStrength: 0 } : sweepOptions}
        />
      )}
    </section>
  )
}
