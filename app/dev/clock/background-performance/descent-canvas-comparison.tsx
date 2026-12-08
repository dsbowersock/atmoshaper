"use client"

import { useCallback, useRef } from "react"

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
      />
    </div>
  )
}
