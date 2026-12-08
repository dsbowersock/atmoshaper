"use client"

import { useCallback, useRef } from "react"

import styles from "@/components/backgrounds/BackgroundHost.module.css"
import type { MassageLabLightSpeedOptions } from "@/components/backgrounds/effects/css-backgrounds"
import MassageLabLightSpeedBackground, {
  type StarlightRayShadowFactory,
} from "@/components/backgrounds/effects/massage-lab-light-speed-background"
import { createStarlightShadows } from "./starlight-shadows"

export function StarlightShadowComparison({ options, comparison, useGpuShadows }: {
  options?: MassageLabLightSpeedOptions
  comparison?: "cached-backdrop" | "no-ray-shadow"
  useGpuShadows: boolean
}) {
  const root = useRef<HTMLDivElement>(null)
  const canvasReady = useRef(false)
  const reportCanvasReady = useCallback((ready: boolean) => {
    canvasReady.current = ready
    const wrapper = root.current
    if (wrapper && (!ready || wrapper.dataset.activeRenderer !== "canvas-2d-webgl-shadows")) {
      wrapper.dataset.activeRenderer = ready ? "canvas-2d" : "unavailable"
    }
  }, [])
  const createRayShadows = useCallback<StarlightRayShadowFactory>((source, tint, onFallback) => {
    const wrapper = root.current
    if (!wrapper) return
    const shadows = createStarlightShadows(source, tint, onFallback)
    if (!shadows) return
    let reported = false
    return {
      ...shadows,
      paint() {
        // Report the hybrid renderer only after its first successful output.
        if (!shadows.paint()) {
          onFallback()
        } else if (!reported) {
          reported = true
          wrapper.dataset.activeRenderer = "canvas-2d-webgl-shadows"
        }
      },
      dispose() {
        shadows.dispose()
        wrapper.dataset.activeRenderer = canvasReady.current ? "canvas-2d" : "unavailable"
      },
    }
  }, [])
  return (
    <div className={styles.effectLayer} data-active-renderer="unavailable" ref={root}>
      <MassageLabLightSpeedBackground
        comparison={comparison}
        massageLabLightSpeed={options}
        onRenderReadyChange={reportCanvasReady}
        createRayShadows={useGpuShadows ? createRayShadows : undefined}
      />
    </div>
  )
}
