"use client"

import { useCallback, useRef } from "react"

import styles from "@/components/backgrounds/BackgroundHost.module.css"
import type { MassageLabLightSpeedOptions } from "@/components/backgrounds/effects/css-backgrounds"
import MassageLabLightSpeedBackground, {
  type StarlightRayShadowFactory,
} from "@/components/backgrounds/effects/massage-lab-light-speed-background"
import { createStarlightShadows } from "./starlight-shadows"

export function StarlightShadowComparison({ options }: { options?: MassageLabLightSpeedOptions }) {
  const root = useRef<HTMLDivElement>(null)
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
        wrapper.dataset.activeRenderer = "canvas-2d"
      },
    }
  }, [])
  return (
    <div className={styles.effectLayer} data-active-renderer="canvas-2d" ref={root}>
      <MassageLabLightSpeedBackground massageLabLightSpeed={options} createRayShadows={createRayShadows} />
    </div>
  )
}
