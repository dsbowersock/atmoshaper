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

    const reportCss = () => { wrapper.dataset.activeRenderer = "css" }
    let dispose: (() => void) | null = null
    let width = 0
    let height = 0
    // Hidden changes can wait. Measure the latest size on visibility restore
    // before the current canvas has a chance to draw at its previous size.
    const syncSize = () => {
      if (document.hidden) return
      const next = wrapper.getBoundingClientRect()
      if (next.width === width && next.height === height) return
      width = next.width
      height = next.height
      dispose?.()
      dispose = width && height ? mountBubblesGpu(effect, {
        colors: options?.colors ?? defaultColors,
        blur: options?.blur ?? 40,
        blendStrength: options?.blendStrength ?? 18,
        intensity: options?.intensity ?? 1,
      }, reportCss) : null
      wrapper.dataset.activeRenderer = dispose ? "webgl" : "css"
    }
    const resize = new ResizeObserver(syncSize)
    resize.observe(wrapper)
    document.addEventListener("visibilitychange", syncSize)

    return () => {
      resize.disconnect()
      document.removeEventListener("visibilitychange", syncSize)
      dispose?.()
    }
  }, [options])

  return (
    <div className={styles.effectLayer} data-active-renderer="css" ref={root}>
      <MassageLabBubbleBackground massageLabBubble={options} />
    </div>
  )
}
