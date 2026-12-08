"use client"

import { useCallback, useRef } from "react"

import styles from "@/components/backgrounds/BackgroundHost.module.css"
import { MassageLabHoleBackground, type MassageLabHoleOptions } from "@/components/backgrounds/effects/css-backgrounds"

/** Only attribute captures to Canvas after Descent reports its first draw. */
export function DescentCanvasComparison({ options, legacyTiming }: {
  options?: MassageLabHoleOptions
  legacyTiming: boolean
}) {
  const root = useRef<HTMLDivElement>(null)
  const reportReady = useCallback((ready: boolean) => {
    if (root.current) root.current.dataset.activeRenderer = ready ? "canvas-2d" : "unavailable"
  }, [])
  return (
    <div className={styles.effectLayer} data-active-renderer="unavailable" ref={root}>
      <MassageLabHoleBackground
        legacyTimingForComparison={legacyTiming}
        massageLabHole={options}
        onRenderReadyChange={reportReady}
      />
    </div>
  )
}
