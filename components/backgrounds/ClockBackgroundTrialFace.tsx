"use client"

import { createContext, useContext, useEffect, type CSSProperties } from "react"
import { CurrentTimeDisplay } from "@/app/chimer/current-time-display"

type Face = {
  currentTime: { time: string; meridiem: string }
  fontFamily: "digital" | "mono" | "sans" | "serif"
  style: CSSProperties
  onTrialVisibilityChange: (visible: boolean) => void
}

export const ClockBackgroundTrialFaceContext = createContext<Face | null>(null)

/** Reuses the live Clock digits and its checked appearance, without starting a second timer. */
export function ClockBackgroundTrialFace() {
  const face = useContext(ClockBackgroundTrialFaceContext)
  const onTrialVisibilityChange = face?.onTrialVisibilityChange
  useEffect(() => {
    // Suspend covered Clock and carousel work for the lifetime of this scene.
    onTrialVisibilityChange?.(true)
    return () => onTrialVisibilityChange?.(false)
  }, [onTrialVisibilityChange])

  if (!face) return null
  return (
    <div
      className="pointer-events-none absolute inset-x-0 top-1/2 mx-auto w-fit max-w-full -translate-y-1/2 text-[min(18vw,26dvh)] leading-none"
      aria-label="Current time"
      role="timer"
      style={{
        ...face.style,
        fontWeight: "var(--chimer-clock-font-weight)",
        textShadow: "var(--chimer-digit-glow)",
        WebkitTextStroke: "var(--chimer-digit-stroke-width) var(--chimer-digit-stroke-color)",
      }}
    >
      <CurrentTimeDisplay currentTime={face.currentTime} isPrimary fontFamily={face.fontFamily} />
    </div>
  )
}
