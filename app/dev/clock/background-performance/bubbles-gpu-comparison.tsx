"use client"

import { useEffect, useRef } from "react"

import styles from "@/components/backgrounds/BackgroundHost.module.css"
import {
  MassageLabBubbleBackground,
  type MassageLabBubbleOptions,
} from "@/components/backgrounds/effects/css-backgrounds"

import { observeBubblesGpu } from "@/components/backgrounds/effects/bubbles-gpu"

const defaultColors = ["#1271FF", "#DD4AFF", "#00DCFF", "#C83232", "#B4B432"]

/** Keeps the live CSS orbs as the motion source and restores them on failure. */
export function BubblesGpuComparison({
  options,
  downsampleWideBlur = false,
}: {
  options?: MassageLabBubbleOptions
  downsampleWideBlur?: boolean
}) {
  const root = useRef<HTMLDivElement>(null)

  useEffect(() => {
    const wrapper = root.current
    const effect = wrapper?.firstElementChild
    if (!wrapper || !(effect instanceof HTMLElement)) return

    return observeBubblesGpu(effect, {
      colors: options?.colors ?? defaultColors,
      blur: options?.blur ?? 40,
      blendStrength: options?.blendStrength ?? 18,
      intensity: options?.intensity ?? 1,
      downsampleWideBlur,
    }, renderer => { wrapper.dataset.activeRenderer = renderer })
  }, [options, downsampleWideBlur])

  return (
    <div className={styles.effectLayer} data-active-renderer="css" ref={root}>
      <MassageLabBubbleBackground massageLabBubble={options} />
    </div>
  )
}
