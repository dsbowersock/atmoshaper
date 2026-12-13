"use client"

import { Component, useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react"
import { BackgroundHost, type ClockTrialPresentation } from "@/components/backgrounds/BackgroundHost"
import type { BackgroundDefinition, BackgroundAccessSnapshot } from "@/components/backgrounds/backgroundRegistry"
import { ClockBackgroundTrialFace } from "@/components/backgrounds/ClockBackgroundTrialFace"
import { clockTrialOptions } from "@/components/backgrounds/clock-background-trial-options"
import { DEFAULT_BACKGROUND_PALETTE_STATE } from "@/lib/background-palette.js"
import { DEFAULT_CHIMER_SETTINGS } from "@/lib/chimer-timer.js"
import { useNativeAppMode } from "@/components/native/native-app-navigation"
import { ColorPickerInput } from "@/components/chimer-controls/GlobalColorPicker"
import { RangeControl } from "@/components/ui/range-control"
import { Button } from "@/components/ui/button"
import { DialogDescription, DialogTitle } from "@/components/ui/dialog"

// Signed-in duration remains a product decision. Both paths currently have
// the same temporary window without consulting account or purchase state.
const TRIAL_DURATION_MS = 30_000
const TRIAL_LOAD_TIMEOUT_MS = 15_000
const TRIAL_RENDER_ACCESS: BackgroundAccessSnapshot = { featureKeys: [], ownedBackgroundIds: [] }

// Match the actual Clock setting where Convergence's component fallback differs.
const CONVERGENCE_CLOCK_DEFAULTS = { spreadHeight: DEFAULT_CHIMER_SETTINGS.massageLabPhotonBeamSpreadHeight }

class TrialRendererBoundary extends Component<{ children: ReactNode; onFailure: () => void }, { failed: boolean }> {
  state = { failed: false }

  static getDerivedStateFromError() {
    return { failed: true }
  }

  componentDidCatch() {
    this.props.onFailure()
  }

  render() {
    return this.state.failed ? null : this.props.children
  }
}

/** Owns all preview settings in this scene. Closing it disposes the transient
 * renderer and restores source defaults for the next trial. */
export function ClockBackgroundTrialScene({
  background,
  onEnd,
}: {
  background: BackgroundDefinition
  onEnd: () => void
}) {
  const [{ presentation, deadline }, setTrial] = useState<{
    presentation: ClockTrialPresentation
    deadline: number | null
  }>({ presentation: "loading", deadline: null })
  const nativeAppMode = useNativeAppMode()
  // Arc Currant handles its own handoff. Constellations must choose the
  // eligible context before its first draw so the trial keeps one canvas.
  const websiteClockWebGL = !nativeAppMode && (
    background.id === "massage-lab-floating-lines"
    || background.id === "massage-lab-galaxy"
    || (presentation === "playing"
      && (background.id === "massage-lab-bubble" || background.id === "massage-lab-hole"))
  )
  const endButton = useRef<HTMLButtonElement>(null)
  const [colorPickerPortal, setColorPickerPortal] = useState<HTMLDivElement | null>(null)
  const options = clockTrialOptions[background.id]
  const [first, setFirst] = useState(options?.first.defaultValue ?? 0)
  const [second, setSecond] = useState(options?.second.defaultValue ?? 0)
  const [primaryColor, setPrimaryColor] = useState<string | null>(null)
  const paletteAdapter = background.paletteAdapter
  const canTryColor = paletteAdapter?.status === "supported" && paletteAdapter.supportsHarmony
  // Clock ticks and readiness changes must not rebuild a preview whose tint is unchanged.
  const backgroundPalette = useMemo(() => (
    canTryColor && primaryColor
      ? { palette: { ...DEFAULT_BACKGROUND_PALETTE_STATE, mode: "harmony", primaryColor }, mapping: {} }
      : null
  ), [canTryColor, primaryColor])
  const controls = options
    ? [
        { ...options.first, value: first, setValue: setFirst },
        { ...options.second, value: second, setValue: setSecond },
      ]
    : []

  const reset = () => {
    setFirst(options?.first.defaultValue ?? 0)
    setSecond(options?.second.defaultValue ?? 0)
    setPrimaryColor(null)
  }

  const handlePresentation = useCallback((next: ClockTrialPresentation) => {
    const nextPresentation = next === "open" ? "unavailable" : next
    const readyDeadline = next === "playing" || next === "still" ? Date.now() + TRIAL_DURATION_MS : null
    // Once the first frame starts the trial, edits and fallback share that
    // original deadline. A stale readiness report cannot reopen a failed trial.
    setTrial((current) => {
      if (current.presentation === "unavailable" || current.presentation === nextPresentation) return current
      return { presentation: nextPresentation, deadline: current.deadline ?? readyDeadline }
    })
  }, [])

  useEffect(() => {
    endButton.current?.focus()
  }, [])

  useEffect(() => {
    // Once the trial has started, an unverified edit remains resettable until
    // its existing deadline. Explicit renderer failures are still terminal.
    if (presentation !== "loading" || deadline !== null) return
    const timeout = window.setTimeout(() => handlePresentation("unavailable"), TRIAL_LOAD_TIMEOUT_MS)
    return () => window.clearTimeout(timeout)
  }, [deadline, handlePresentation, presentation])

  useEffect(() => {
    if (deadline === null) return
    const timeout = window.setTimeout(onEnd, Math.max(0, deadline - Date.now()))
    return () => window.clearTimeout(timeout)
  }, [deadline, onEnd])

  const status = {
    loading: deadline === null ? "Loading preview…" : "Recovering preview…",
    playing: "Preview playing",
    open: "Preview open",
    still: "Still preview",
    unavailable: "Live preview unavailable",
  }[presentation]

  return (
    <div className="relative isolate h-full min-h-0 w-full overflow-hidden bg-black text-white">
      {presentation === "unavailable" ? (
        <div aria-hidden="true" className="absolute inset-0" style={background.fallbackStyle} />
      ) : (
        <TrialRendererBoundary onFailure={() => handlePresentation("unavailable")}>
          <BackgroundHost
            selectedId={background.id}
            access={TRIAL_RENDER_ACCESS}
            category="clock"
            websiteClockWebGL={websiteClockWebGL}
            className="absolute inset-0"
            testId="clock-trial-background"
            onClockTrialPresentation={handlePresentation}
            backgroundPalette={backgroundPalette}
            massageLabPhotonBeam={background.id === "massage-lab-photon-beam" ? CONVERGENCE_CLOCK_DEFAULTS : undefined}
            {...options?.rendererProps(first, second)}
          />
        </TrialRendererBoundary>
      )}
      <ClockBackgroundTrialFace />
      <div className="absolute inset-x-0 bottom-0 grid max-h-[62dvh] gap-3 overflow-y-auto bg-black/80 p-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <DialogTitle>Preview {background.label}</DialogTitle>
            <DialogDescription className="sr-only">
              Fullscreen Clock background preview. Settings are temporary. The trial lasts up to 30 seconds once it opens.
            </DialogDescription>
            <p role="status" className="mt-1 text-sm">{status}</p>
          </div>
          <Button ref={endButton} type="button" variant="secondary" onClick={onEnd}>
            End preview
          </Button>
        </div>
        {deadline !== null && presentation !== "unavailable" && (controls.length > 0 || canTryColor) && (
          <fieldset className="flex flex-wrap items-center gap-x-5 gap-y-2 border-t border-white/25 pt-2">
            <legend className="sr-only">Temporary preview settings</legend>
            {controls.map(({ label, value, min, max, step, setValue }) => (
              <RangeControl
                key={label}
                className="min-w-40 flex-1 sm:max-w-56"
                label={label}
                value={value}
                min={min}
                max={max}
                step={step}
                onValueChange={setValue}
              />
            ))}
            {canTryColor && colorPickerPortal && (
              <div className="flex items-center gap-2 text-sm">
                <span>Theme color</span>
                <ColorPickerInput
                  label="Theme color"
                  value={primaryColor ?? DEFAULT_BACKGROUND_PALETTE_STATE.primaryColor}
                  onValueChange={setPrimaryColor}
                  portalContainer={colorPickerPortal}
                />
              </div>
            )}
            {options && (
              <Button type="button" size="sm" variant="secondary" onClick={() => {
                setFirst(options.first.exampleValue)
                setSecond(options.second.exampleValue)
              }}>{options.example}</Button>
            )}
            <Button type="button" size="sm" variant="secondary" onClick={reset}>Reset to defaults</Button>
          </fieldset>
        )}
      </div>
      {/* Keep the color popover inside the fullscreen dialog and outside the scrolling controls. */}
      <div ref={setColorPickerPortal} />
    </div>
  )
}
