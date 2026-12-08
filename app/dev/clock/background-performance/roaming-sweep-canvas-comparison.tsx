"use client"

import { useEffect, useRef } from "react"

import styles from "@/components/backgrounds/BackgroundHost.module.css"
import {
  MassageLabBackgroundBeams,
  type MassageLabBackgroundBeamsOptions,
} from "@/components/backgrounds/effects/css-backgrounds"
import { shouldAnimateAmbientBackground } from "@/lib/motion-preferences"

const RENDER_SCALE = 1.5

type GradientTrack = { base: number; start: number; middle: number; end: number }
type Gradient = {
  period: number
  delay: number
  x1: GradientTrack
  y1: GradientTrack
  x2: GradientTrack
  y2: GradientTrack
  stops: Array<{ offset: number; color: string }>
}

function percentage(value: string | null | undefined) {
  const result = value?.endsWith("%") ? Number(value.slice(0, -1)) : NaN
  return Number.isFinite(result) ? result / 100 : null
}

/** Reuse the SVG's authored delayed gradient tracks and color stops. */
function readGradient(node: SVGLinearGradientElement): Gradient | null {
  const animation = node.querySelector("animate")
  const duration = animation?.getAttribute("dur")
  const begin = animation?.getAttribute("begin")
  const period = Number.parseFloat(duration ?? "")
  const delay = Number.parseFloat(begin ?? "")
  if (!duration?.endsWith("s") || !begin?.endsWith("s") || !Number.isFinite(period) || period <= 0
    || !Number.isFinite(delay) || delay < 0) return null

  function readTrack(name: string): GradientTrack | null {
    const track = node.querySelector(`animate[attributeName="${name}"]`)
    if (!track) return null
    const base = percentage(node.getAttribute(name))
    const values = track.getAttribute("values")?.split(";").map(percentage)
    if (base === null || !values || values.length !== 3
      || track.getAttribute("dur") !== duration || track.getAttribute("begin") !== begin
      || track.getAttribute("repeatCount") !== "indefinite") return null
    const [start, middle, end] = values
    return start !== null && middle !== null && end !== null ? { base, start, middle, end } : null
  }

  const x1 = readTrack("x1")
  const y1 = readTrack("y1")
  const x2 = readTrack("x2")
  const y2 = readTrack("y2")
  if (!x1 || !y1 || !x2 || !y2 || node.getAttribute("gradientUnits") !== "userSpaceOnUse") return null

  const stops = Array.from(node.querySelectorAll("stop"), (stop) => {
    const { stopColor, stopOpacity } = getComputedStyle(stop)
    const rgb = stopColor.match(/^rgb\((\d+),\s*(\d+),\s*(\d+)\)$/)
    return rgb
      ? { offset: stop.offset.baseVal, color: `rgba(${rgb[1]}, ${rgb[2]}, ${rgb[3]}, ${stopOpacity})` }
      : null
  })
  if (!stops.length || stops.some((stop) => stop === null)) return null
  return { period, delay, x1, y1, x2, y2, stops: stops.filter((stop) => stop !== null) }
}

function positionAt(track: GradientTrack, phase: number) {
  if (phase < 0) return track.base
  return phase < 0.5
    ? track.start + (track.middle - track.start) * phase * 2
    : track.middle + (track.end - track.middle) * (phase * 2 - 1)
}

/** Replays the composed SVG on a bounded bitmap and keeps the live SVG available as fallback. */
function mountCanvas(
  svg: SVGSVGElement,
  motion: MediaQueryList,
  reportRenderer: (renderer: "svg" | "canvas-2d") => void,
) {
  const glow = svg.querySelector("g")
  const paths = Array.from(svg.querySelectorAll("path"))
  const gradients = new Map(Array.from(svg.querySelectorAll("linearGradient"), (node) => [node.id, readGradient(node)]))
  const viewBox = svg.viewBox.baseVal
  if (!glow || !paths.length || !viewBox.width || !viewBox.height || typeof Path2D !== "function") return
  const canvas = document.createElement("canvas")
  const ctx = canvas.getContext("2d")
  if (!ctx) return

  const beams = paths.map((node) => {
    const d = node.getAttribute("d")
    const id = node.getAttribute("stroke")?.match(/^url\(#([^()]+)\)$/)?.[1]
    const gradient = id && gradients.get(id)
    const style = getComputedStyle(node)
    const width = Number.parseFloat(style.strokeWidth)
    const opacity = Number.parseFloat(style.strokeOpacity)
    return d && gradient && Number.isFinite(width) && width > 0 && Number.isFinite(opacity)
      ? { path: new Path2D(d), gradient, width, opacity }
      : null
  })
  if (beams.some((beam) => beam === null)) return
  const drawable = beams.filter((beam) => beam !== null)
  const savedOpacity = svg.style.opacity
  let frame = 0
  let lost = false
  let transform: [number, number, number, number, number, number] | null = null
  canvas.hidden = true
  canvas.setAttribute("data-roaming-sweep-canvas", "")
  canvas.className = svg.getAttribute("class") ?? ""
  const glowFilter = getComputedStyle(glow).filter
  canvas.style.pointerEvents = "none"
  svg.after(canvas)

  function showSvg() {
    window.cancelAnimationFrame(frame)
    frame = 0
    svg.style.opacity = savedOpacity
    canvas.hidden = true
    reportRenderer("svg")
  }

  function draw() {
    if (!ctx || !transform || lost) return false
    try {
      ctx.setTransform(1, 0, 0, 1, 0, 0)
      ctx.clearRect(0, 0, canvas.width, canvas.height)
      ctx.setTransform(...transform)
      // Use the SVG document clock so comparison seeks, delays and recovery all share its phase.
      const time = svg.getCurrentTime()
      for (const { path, gradient, width, opacity } of drawable) {
        const { period, delay, x1, y1, x2, y2, stops } = gradient
        const phase = time >= delay ? ((time - delay) % period) / period : -1
        const paint = ctx.createLinearGradient(
          viewBox.x + positionAt(x1, phase) * viewBox.width,
          viewBox.y + positionAt(y1, phase) * viewBox.height,
          viewBox.x + positionAt(x2, phase) * viewBox.width,
          viewBox.y + positionAt(y2, phase) * viewBox.height,
        )
        for (const { offset, color } of stops) paint.addColorStop(offset, color)
        ctx.lineWidth = width
        ctx.globalAlpha = opacity
        ctx.strokeStyle = paint
        ctx.stroke(path)
      }
      if (canvas.hidden) {
        canvas.hidden = false
        svg.style.opacity = "0"
        reportRenderer("canvas-2d")
      }
      return true
    } catch {
      showSvg()
      return false
    }
  }

  function tick() {
    frame = 0
    if (document.hidden || !draw()) return
    if (shouldAnimateAmbientBackground({
      prefersReducedMotion: motion.matches,
      compactViewport: false,
      documentHidden: document.hidden,
    })) frame = window.requestAnimationFrame(tick)
  }

  function refresh() {
    window.cancelAnimationFrame(frame)
    frame = 0
    tick()
  }

  function resize() {
    const rect = svg.getBoundingClientRect()
    const ctm = svg.getScreenCTM()
    if (!ctm || !rect.width || !rect.height) {
      transform = null
      showSvg()
      return
    }
    // The grouped SVG shadow's lengths are in viewBox coordinates. Apply the
    // same uniform slice scale in CSS pixels to the HTML canvas shadow.
    const glowScale = Math.hypot(ctm.a, ctm.b)
    canvas.style.filter = glowFilter.replace(/(-?\d*\.?\d+)px\b/g, (_match, length) => `${Number(length) * glowScale}px`)
    const width = Math.round(rect.width * RENDER_SCALE)
    const height = Math.round(rect.height * RENDER_SCALE)
    if (canvas.width !== width || canvas.height !== height) {
      canvas.width = width
      canvas.height = height
    }
    // The SVG matrix already includes its centered slice and the CSS overscan.
    const scaleX = width / rect.width
    const scaleY = height / rect.height
    transform = [
      ctm.a * scaleX, ctm.b * scaleY, ctm.c * scaleX, ctm.d * scaleY,
      (ctm.e - rect.left) * scaleX, (ctm.f - rect.top) * scaleY,
    ]
    refresh()
  }

  function contextLost() {
    lost = true
    showSvg()
  }

  function contextRestored() {
    lost = false
    resize()
  }

  const observer = new ResizeObserver(resize)
  observer.observe(svg)
  canvas.addEventListener("contextlost", contextLost)
  canvas.addEventListener("contextrestored", contextRestored)
  document.addEventListener("visibilitychange", refresh)
  resize()

  return {
    refresh,
    dispose() {
      showSvg()
      observer.disconnect()
      canvas.removeEventListener("contextlost", contextLost)
      canvas.removeEventListener("contextrestored", contextRestored)
      document.removeEventListener("visibilitychange", refresh)
      canvas.remove()
    },
  }
}

export function RoamingSweepCanvasComparison({ options }: { options?: MassageLabBackgroundBeamsOptions }) {
  const root = useRef<HTMLDivElement>(null)

  useEffect(() => {
    const wrapper = root.current
    const svg = wrapper?.querySelector("svg")
    if (!wrapper || !svg) return
    const motion = window.matchMedia("(prefers-reduced-motion: reduce)")
    const canvas = mountCanvas(svg, motion, renderer => {
      wrapper.dataset.activeRenderer = renderer
    })
    let pausedForPreference = false

    function syncMotion() {
      if (!svg) return
      if (motion.matches && !svg.animationsPaused()) {
        svg.pauseAnimations()
        pausedForPreference = true
      } else if (!motion.matches && pausedForPreference) {
        svg.unpauseAnimations()
        pausedForPreference = false
      }
      canvas?.refresh()
    }

    syncMotion()
    motion.addEventListener("change", syncMotion)
    return () => {
      motion.removeEventListener("change", syncMotion)
      canvas?.dispose()
      if (pausedForPreference) svg.unpauseAnimations()
    }
  }, [options])

  return (
    <div className={styles.effectLayer} data-active-renderer="svg" ref={root}>
      <MassageLabBackgroundBeams groupGlowForComparison massageLabBackgroundBeams={options} />
    </div>
  )
}
