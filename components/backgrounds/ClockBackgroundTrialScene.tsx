"use client"

import { useCallback, useEffect, useRef, useState } from "react"
import { BackgroundHost, type ClockTrialPresentation } from "@/components/backgrounds/BackgroundHost"
import type { BackgroundDefinition, BackgroundAccessSnapshot } from "@/components/backgrounds/backgroundRegistry"
import { Button } from "@/components/ui/button"
import { DialogDescription, DialogTitle } from "@/components/ui/dialog"

// Signed-in duration remains a product decision. Both paths currently have
// the same temporary window without consulting account or purchase state.
const TRIAL_DURATION_MS = 30_000
const TRIAL_LOAD_TIMEOUT_MS = 15_000
const TRIAL_RENDER_ACCESS: BackgroundAccessSnapshot = { featureKeys: [], ownedBackgroundIds: [] }

/** Shows one renderer with its source defaults and expires from its first presentation. */
export function ClockBackgroundTrialScene({
  background,
  onEnd,
}: {
  background: BackgroundDefinition
  onEnd: () => void
}) {
  const [presentation, setPresentation] = useState<ClockTrialPresentation | "loading">("loading")
  const [deadline, setDeadline] = useState<number | null>(null)
  const endButton = useRef<HTMLButtonElement>(null)

  const handlePresentation = useCallback((next: ClockTrialPresentation) => {
    setPresentation(next)
    if (next !== "unavailable") {
      const readyDeadline = Date.now() + TRIAL_DURATION_MS
      setDeadline((current) => current ?? readyDeadline)
    }
  }, [])

  useEffect(() => {
    endButton.current?.focus()
  }, [])

  useEffect(() => {
    if (presentation !== "loading") return
    const timeout = window.setTimeout(() => setPresentation("unavailable"), TRIAL_LOAD_TIMEOUT_MS)
    return () => window.clearTimeout(timeout)
  }, [presentation])

  useEffect(() => {
    if (deadline === null) return
    const timeout = window.setTimeout(onEnd, Math.max(0, deadline - Date.now()))
    return () => window.clearTimeout(timeout)
  }, [deadline, onEnd])

  const status = {
    loading: "Loading preview…",
    playing: "Preview playing",
    still: "Still preview",
    unavailable: "Live preview unavailable",
  }[presentation]

  return (
    <div className="relative isolate h-full min-h-0 w-full overflow-hidden bg-black text-white">
      {presentation !== "unavailable" && (
        <BackgroundHost
          selectedId={background.id}
          access={TRIAL_RENDER_ACCESS}
          category="clock"
          className="absolute inset-0"
          testId="clock-trial-background"
          onClockTrialPresentation={handlePresentation}
        />
      )}
      <div className="absolute inset-x-0 bottom-0 flex flex-wrap items-end justify-between gap-3 bg-black/75 p-4">
        <div>
          <DialogTitle>Preview {background.label}</DialogTitle>
          <DialogDescription className="sr-only">
            Fullscreen Clock background preview. The preview ends after 30 seconds of playback.
          </DialogDescription>
          <p role="status" className="mt-1 text-sm">{status}</p>
        </div>
        <Button ref={endButton} type="button" variant="secondary" onClick={onEnd}>
          End preview
        </Button>
      </div>
    </div>
  )
}
