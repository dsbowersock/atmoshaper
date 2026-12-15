"use client"

import { useCallback, useEffect, useLayoutEffect, useRef, useState, type MouseEvent } from "react"
import type { BackgroundDefinition } from "@/components/backgrounds/backgroundRegistry"

export const CLOCK_TRIAL_DIALOG_CLASS = "inset-0 z-[10041] h-dvh max-w-none translate-x-0 translate-y-0 border-0 p-0 sm:rounded-none data-[state=open]:animate-none data-[state=closed]:animate-none [&>button:last-child]:hidden"

/** Temporarily transforms the acquisition dialog itself, including when a
 * native fullscreen request is declined. It preserves earlier fullscreen owners. */
export function useClockBackgroundTrial(open: boolean, onEnd?: () => void) {
  const [selected, setSelected] = useState<BackgroundDefinition | null>(null)
  const dialogRef = useRef<HTMLDivElement>(null)
  const attachDialog = useCallback((element: HTMLDivElement | null) => {
    dialogRef.current = element
  }, [])
  const triggerRef = useRef<HTMLButtonElement | null>(null)
  const attemptRef = useRef<{ element: HTMLDivElement; entered: boolean; stopObserving: () => void } | null>(null)
  const onEndRef = useRef(onEnd)

  useLayoutEffect(() => {
    onEndRef.current = onEnd
  }, [onEnd])

  const releaseFullscreen = useCallback(() => {
    const attempt = attemptRef.current
    attemptRef.current = null
    attempt?.stopObserving()
    if (attempt && document.fullscreenElement === attempt.element) {
      void document.exitFullscreen().catch(() => {})
    }
  }, [])

  const end = useCallback(() => {
    releaseFullscreen()
    setSelected(null)
    onEndRef.current?.()
  }, [releaseFullscreen])

  useEffect(() => {
    if (!open) {
      setSelected(null)
      triggerRef.current = null
      releaseFullscreen()
    }
  }, [open, releaseFullscreen])

  useEffect(() => releaseFullscreen, [releaseFullscreen])

  useEffect(() => {
    if (selected || !open) return
    const trigger = triggerRef.current
    triggerRef.current = null
    if (!trigger) return
    // The review contents remount after replacing the fullscreen scene. The
    // original button may be detached, so recover by its ID in this dialog.
    const dialog = dialogRef.current
    const replacement = Array.from(dialog?.querySelectorAll<HTMLButtonElement>("button[data-clock-trial-start]") ?? [])
      .find((button) => !button.disabled
        && button.getAttribute("data-clock-trial-start") === trigger.getAttribute("data-clock-trial-start"))
    // An account refresh may remove the previewed item before the review returns.
    const focusTarget = replacement ?? dialog?.querySelector<HTMLElement>("[data-clock-trial-return]")
    focusTarget?.focus()
  }, [open, selected])

  const start = (background: BackgroundDefinition, event: MouseEvent<HTMLButtonElement>) => {
    triggerRef.current = event.currentTarget
    setSelected(background)
    const element = dialogRef.current
    if (!element?.requestFullscreen) return

    // Observe the same attempt before requesting fullscreen. React can move
    // the trial scene into the dialog while native entry and exit are in flight.
    const observe = () => {
      if (attemptRef.current !== attempt) return
      if (document.fullscreenElement === element) attempt.entered = true
      else if (attempt.entered) end()
    }
    const attempt = {
      element,
      entered: false,
      stopObserving: () => document.removeEventListener("fullscreenchange", observe),
    }
    attemptRef.current?.stopObserving()
    attemptRef.current = attempt
    document.addEventListener("fullscreenchange", observe)
    // Call within the user's click activation. A late success releases only
    // fullscreen entered by this request.
    void element.requestFullscreen().then(() => {
      if (document.fullscreenElement !== element) return
      if (attemptRef.current === attempt) {
        // The operation can resolve before its native change event arrives.
        attempt.entered = true
      } else if (attemptRef.current === null) {
        void document.exitFullscreen().catch(() => {})
      }
    }).catch(() => {})
  }

  return { background: open ? selected : null, attachDialog, end, start }
}
