"use client"

import {
  MassageLabBackgroundBeams,
  type MassageLabBackgroundBeamsOptions,
} from "@/components/backgrounds/effects/css-backgrounds"
import { useMediaQuery } from "@/components/backgrounds/use-media-query"

/** Exercises the same split-glow renderer as Clock with an authored SVG fallback. */
export function RoamingSweepCanvasComparison({ options }: { options?: MassageLabBackgroundBeamsOptions }) {
  const reduceMotion = useMediaQuery("(prefers-reduced-motion: reduce)")
  return <MassageLabBackgroundBeams
    massageLabBackgroundBeams={options}
    enableRoamingSweepCanvas
    reduceMotion={reduceMotion}
  />
}
