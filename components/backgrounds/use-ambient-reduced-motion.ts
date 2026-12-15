"use client"

import type { AmbientMotionMode } from "@/components/providers/settings-provider"
import {
  AMBIENT_REDUCED_MOTION_QUERY,
  useMediaQuery,
} from "@/components/backgrounds/use-media-query"
import { shouldReduceAmbientMotion } from "@/lib/motion-preferences"

/** Exposes the motion policy and whether its inputs are ready for a trial decision. */
export function useAmbientMotionPreference(
  ambientMotionMode: AmbientMotionMode,
  { respectSystemReducedMotion = false, waitForSystemPreference = false } = {},
) {
  const systemReducedMotion = useMediaQuery(AMBIENT_REDUCED_MOTION_QUERY, waitForSystemPreference ? null : true)
  return {
    // Preserve the conservative first paint while the browser query resolves.
    reducedMotion: shouldReduceAmbientMotion({
      prefersReducedMotion: systemReducedMotion ?? true,
      ambientMotionMode,
      respectSystemReducedMotion,
    }),
    systemReducedMotion,
    isResolved: ambientMotionMode === "reduced" || systemReducedMotion !== null,
  }
}

/** Combines the OS media query with AtmoShaper's ambient-motion preference. */
export function useAmbientReducedMotion(
  ambientMotionMode: AmbientMotionMode,
  { respectSystemReducedMotion = false } = {},
) {
  return useAmbientMotionPreference(ambientMotionMode, { respectSystemReducedMotion }).reducedMotion
}
