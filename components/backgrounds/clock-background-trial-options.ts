import type { BackgroundId } from "@/components/backgrounds/backgroundRegistry"
import type { BackgroundEffectProps } from "@/components/backgrounds/effects/css-backgrounds"
import { DEFAULT_CHIMER_SETTINGS } from "@/lib/chimer-timer.js"

type Control = {
  label: string
  min: number
  max: number
  step: number
  defaultValue: number
  exampleValue: number
}

type TrialOptions = {
  example: string
  first: Control
  second: Control
  rendererProps: (first: number, second: number) => BackgroundEffectProps
}

const speed = (defaultValue: number, exampleValue: number): Control => ({
  label: "Motion speed", min: 0.25, max: 2, step: 0.05, defaultValue, exampleValue,
})

/** Illustrative values stay within the Clock editor's existing ranges and map
 * directly to the same renderer props. Every other property keeps its source default. */
export const clockTrialOptions: Partial<Record<BackgroundId, TrialOptions>> = {
  "massage-lab-aurora": {
    example: "Soft glow",
    first: speed(DEFAULT_CHIMER_SETTINGS.massageLabAuroraSpeed, 0.5),
    second: {
      label: "Intensity", min: 0.1, max: 1, step: 0.05,
      defaultValue: DEFAULT_CHIMER_SETTINGS.massageLabAuroraIntensity, exampleValue: 0.25,
    },
    rendererProps: (speed, intensity) => ({ massageLabAurora: { speed, intensity } }),
  },
  "massage-lab-dotted-glow": {
    example: "Sparse dots",
    first: speed(DEFAULT_CHIMER_SETTINGS.massageLabDottedGlowSpeed, 0.6),
    second: {
      label: "Dot spacing", min: 8, max: 28, step: 1,
      defaultValue: DEFAULT_CHIMER_SETTINGS.massageLabDottedGlowDotSpacing, exampleValue: 24,
    },
    rendererProps: (speed, dotSpacing) => ({ massageLabDottedGlow: { speed, dotSpacing } }),
  },
  "massage-lab-bubble": {
    example: "Gentle motion",
    first: speed(DEFAULT_CHIMER_SETTINGS.massageLabBubbleSpeed, 0.5),
    second: {
      label: "Intensity", min: 0.1, max: 1, step: 0.05,
      defaultValue: DEFAULT_CHIMER_SETTINGS.massageLabBubbleIntensity, exampleValue: 0.4,
    },
    rendererProps: (speed, intensity) => ({ massageLabBubble: { speed, intensity } }),
  },
}
