"use client"

import { useEffect, useState } from "react"

export const BACKGROUND_COMPACT_VIEWPORT_QUERY = "(max-width: 479px), (max-height: 479px)"
export const DITHER_STILL_VIEWPORT_QUERY = "(max-width: 640px)"
export const SMALL_CANVAS_STILL_VIEWPORT_QUERY = "(max-width: 360px), (max-height: 360px)"
export const AMBIENT_REDUCED_MOTION_QUERY = "(prefers-reduced-motion: reduce)"

/** Tracks a browser media query, or skips the subscription when the query is null. */
export function useMediaQuery(query: string | null, initialMatches?: boolean): boolean
export function useMediaQuery(query: string | null, initialMatches: boolean | null): boolean | null
export function useMediaQuery(query: string | null, initialMatches: boolean | null = false) {
  const [matches, setMatches] = useState(initialMatches)

  useEffect(() => {
    if (query === null) return

    const mediaQuery = window.matchMedia(query)
    const handleChange = () => setMatches(mediaQuery.matches)

    handleChange()
    mediaQuery.addEventListener("change", handleChange)
    return () => mediaQuery.removeEventListener("change", handleChange)
  }, [query])

  return matches
}
