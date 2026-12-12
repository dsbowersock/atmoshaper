"use client"

import { Component, type ReactNode, useCallback, useEffect, useRef, useState } from "react"
import { BackgroundHost, type ClockTrialPresentation } from "@/components/backgrounds/BackgroundHost"
import type { BackgroundAccessSnapshot, BackgroundId } from "@/components/backgrounds/backgroundRegistry"

const LIVE_PREVIEW_TIMEOUT_MS = 1600
const candidates: ReadonlySet<BackgroundId> = new Set([
  "massage-lab-bubble",
  "massage-lab-dot-grid",
  "massage-lab-shape-grid",
  "massage-lab-ripple-grid",
])

export function isClockPickerLivePreviewCandidate(id: BackgroundId) {
  return process.env.NODE_ENV === "development" && candidates.has(id)
}

class LivePreviewErrorBoundary extends Component<{
  onUnavailable: () => void
  children: ReactNode
}, { failed: boolean }> {
  state = { failed: false }

  static getDerivedStateFromError() {
    return { failed: true }
  }

  componentDidCatch() {
    this.props.onUnavailable()
  }

  render() {
    return this.state.failed ? null : this.props.children
  }
}

/** Runs one temporary, source-default renderer over the approved still poster. */
export function ClockPickerLivePreview({ backgroundId, access }: {
  backgroundId: BackgroundId
  access: BackgroundAccessSnapshot
}) {
  const [phase, setPhase] = useState<"loading" | "live" | "poster">("loading")
  const layerRef = useRef<HTMLDivElement>(null)
  const showPoster = useCallback(() => setPhase("poster"), [])
  const onPresentation = useCallback((presentation: ClockTrialPresentation) => {
    if (presentation === "playing") {
      setPhase((current) => current === "loading" ? "live" : current)
    } else {
      showPoster()
    }
  }, [showPoster])

  useEffect(() => {
    if (phase !== "loading") return
    const timeout = window.setTimeout(showPoster, LIVE_PREVIEW_TIMEOUT_MS)
    return () => window.clearTimeout(timeout)
  }, [phase, showPoster])

  useEffect(() => {
    const layer = layerRef.current
    if (!layer) return
    layer.addEventListener("webglcontextlost", showPoster, true)
    layer.addEventListener("contextlost", showPoster, true)
    return () => {
      layer.removeEventListener("webglcontextlost", showPoster, true)
      layer.removeEventListener("contextlost", showPoster, true)
    }
  }, [showPoster])

  return (
    <div
      ref={layerRef}
      aria-hidden="true"
      data-clock-picker-preview={phase}
      className={`pointer-events-none absolute inset-0 isolate ${phase === "live" ? "" : "opacity-0"}`}
    >
      {phase !== "poster" && (
        <LivePreviewErrorBoundary onUnavailable={showPoster}>
          <BackgroundHost
            selectedId={backgroundId}
            access={access}
            category="clock"
            className="absolute inset-0"
            testId="clock-picker-live-background"
            onDevelopmentPreviewPresentation={onPresentation}
          />
        </LivePreviewErrorBoundary>
      )}
    </div>
  )
}
