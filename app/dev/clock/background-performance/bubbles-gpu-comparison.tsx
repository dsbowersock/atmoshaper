"use client"

import { useEffect, useRef } from "react"

import styles from "@/components/backgrounds/BackgroundHost.module.css"
import {
  MassageLabBubbleBackground,
  type MassageLabBubbleOptions,
} from "@/components/backgrounds/effects/css-backgrounds"

import { mountBubblesGpu } from "./bubbles-gpu"

const defaultColors = ["#1271FF", "#DD4AFF", "#00DCFF", "#C83232", "#B4B432"]

/** Keeps the live CSS orbs as the motion source and restores them on failure. */
export function BubblesGpuComparison({ options }: { options?: MassageLabBubbleOptions }) {
  const root = useRef<HTMLDivElement>(null)

  useEffect(() => {
    const wrapper = root.current
    const effect = wrapper?.firstElementChild
    if (!wrapper || !(effect instanceof HTMLElement)) return

    let dispose: (() => void) | null = null
    let width = 0
    let height = 0
    const resize = new ResizeObserver(([entry]) => {
      const next = entry.contentRect
      if (next.width === width && next.height === height) return
      width = next.width
      height = next.height
      dispose?.()
      dispose = width && height ? mountBubblesGpu(effect, {
        colors: options?.colors ?? defaultColors,
        blur: options?.blur ?? 40,
        blendStrength: options?.blendStrength ?? 18,
        intensity: options?.intensity ?? 1,
      }) : null
    })
    resize.observe(wrapper)

    return () => {
      resize.disconnect()
      dispose?.()
    }
  }, [options])

  return (
    <div className={styles.effectLayer} ref={root}>
      <MassageLabBubbleBackground massageLabBubble={options} />
    </div>
  )
}
