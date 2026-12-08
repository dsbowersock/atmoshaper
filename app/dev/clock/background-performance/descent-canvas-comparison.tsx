"use client"

import { useCallback, useEffect, useRef, useState } from "react"

import styles from "@/components/backgrounds/BackgroundHost.module.css"
import type { DescentCompositorMode } from "@/components/backgrounds/effects/descent-compositor"
import { MassageLabHoleBackground, type MassageLabHoleOptions } from "@/components/backgrounds/effects/css-backgrounds"

/** Reports readiness of the authored Canvas even when it feeds the opt-in compositor. */
export function DescentCanvasComparison({ options, legacyTiming, compositor }: {
  options?: MassageLabHoleOptions
  legacyTiming: boolean
  compositor?: DescentCompositorMode
}) {
  const root = useRef<HTMLDivElement>(null)
  const [motionPaused, setMotionPaused] = useState(false)
  useEffect(() => {
    const element = root.current
    if (!element) return
    const sync = () => setMotionPaused(element.dataset.backgroundMotion === "paused")
    const observer = new MutationObserver(sync)
    observer.observe(element, { attributes: true, attributeFilter: ["data-background-motion"] })
    sync()
    return () => observer.disconnect()
  }, [])
  const reportReady = useCallback((ready: boolean) => {
    if (root.current) root.current.dataset.activeRenderer = ready ? "canvas-2d" : "unavailable"
  }, [])
  return (
    <div className={styles.effectLayer} data-active-renderer="unavailable" ref={root}>
      <MassageLabHoleBackground
        descentClockCompositor={compositor}
        legacyTimingForComparison={legacyTiming}
        massageLabHole={options}
        onRenderReadyChange={reportReady}
        reduceMotion={motionPaused}
      />
    </div>
  )
}
