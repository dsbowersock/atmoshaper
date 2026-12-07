"use client"

import {
  createContext, useContext, useEffect, useLayoutEffect, useState, useSyncExternalStore,
  type CSSProperties, type ReactNode,
} from "react"
import { CurrentTimeDisplay } from "@/app/chimer/current-time-display"

type Face = {
  currentTime: { time: string; meridiem: string }
  fontFamily: "digital" | "mono" | "sans" | "serif"
  style: CSSProperties
  onTrialVisibilityChange: (visible: boolean) => void
}

export const ClockBackgroundTrialFaceContext = createContext<Face | null>(null)
function createClockBackgroundTrialFaceRelay() {
  let face: Face | null = null
  const listeners = new Set<() => void>()
  return {
    getFace: () => face,
    hasFace: () => face !== null,
    subscribe(listener: () => void) {
      listeners.add(listener)
      return () => { listeners.delete(listener) }
    },
    publish(next: Face | null) {
      if (face === next) return
      face = next
      for (const listener of listeners) listener()
    },
  }
}

const ClockBackgroundTrialFaceRelayContext = createContext<ReturnType<typeof createClockBackgroundTrialFaceRelay> | null>(null)
const subscribeToEmptyFace = () => () => {}
const getEmptyFace = () => null
const hasEmptyFace = () => false

/** Shares the active Clock with the shell cart without scheduling layout renders on each tick. */
export function ClockBackgroundTrialFaceProvider({ enabled, children }: { enabled: boolean; children: ReactNode }) {
  const [relay] = useState(createClockBackgroundTrialFaceRelay)
  return (
    <ClockBackgroundTrialFaceRelayContext.Provider value={enabled ? relay : null}>
      {children}
    </ClockBackgroundTrialFaceRelayContext.Provider>
  )
}

/** Checkout needs only the owner's presence. The open scene reads the live digits. */
export function useClockBackgroundTrialFaceAvailable(open: boolean) {
  const localFace = useContext(ClockBackgroundTrialFaceContext)
  const relay = useContext(ClockBackgroundTrialFaceRelayContext)
  const shellRelay = open && !localFace ? relay : null
  const hasShellFace = useSyncExternalStore(
    shellRelay?.subscribe ?? subscribeToEmptyFace,
    shellRelay?.hasFace ?? hasEmptyFace,
    hasEmptyFace,
  )
  return Boolean(localFace) || hasShellFace
}

function useClockBackgroundTrialFace() {
  const localFace = useContext(ClockBackgroundTrialFaceContext)
  const relay = useContext(ClockBackgroundTrialFaceRelayContext)
  const shellRelay = localFace ? null : relay
  const shellFace = useSyncExternalStore(
    shellRelay?.subscribe ?? subscribeToEmptyFace,
    shellRelay?.getFace ?? getEmptyFace,
    getEmptyFace,
  )
  return localFace ?? shellFace
}

/** The mounted Clock is the sole shell publisher. Clear it when its view leaves. */
export function usePublishClockBackgroundTrialFace(face: Face | null) {
  const relay = useContext(ClockBackgroundTrialFaceRelayContext)
  const hasFace = face !== null
  useLayoutEffect(() => {
    if (hasFace && relay) return () => relay.publish(null)
  }, [hasFace, relay])
  useLayoutEffect(() => {
    if (face) relay?.publish(face)
  }, [face, relay])
}

/** Reuses the live Clock digits and its checked appearance, without starting a second timer. */
export function ClockBackgroundTrialFace() {
  const face = useClockBackgroundTrialFace()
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
