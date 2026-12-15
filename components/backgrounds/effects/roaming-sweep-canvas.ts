import styles from "@/components/backgrounds/BackgroundHost.module.css"

const SHARP_SCALE = 0.8
const GLOW_SCALE = 0.35
export const ROAMING_SWEEP_STROKE_OPACITY = 0.42

/** SVG percentage coordinates, including the stationary values before each track starts. */
export const ROAMING_SWEEP_TRACKS = [
  ["x1", 0, -20, 100],
  ["y1", 0, 0, 100],
  ["x2", 100, 20, 120],
  ["y2", 100, 20, 120],
] as const

export const ROAMING_SWEEP_BASE_ATTRIBUTES = Object.fromEntries(
  ROAMING_SWEEP_TRACKS.map(([name, base]) => [name, `${base}%`]),
)

export const ROAMING_SWEEP_STOPS = [[0, 0], [14, 0.78], [32.5, 0.72], [100, 0]] as const

/** Each arc keeps its authored period and stagger under the same speed multiplier. */
export function getRoamingSweepTiming(index: number, speed: number) {
  return { period: (11 + index % 8) / speed, delay: ((index % 10) * 0.45) / speed }
}

/** Sample the SVG's delayed, linear out-and-back gradient at elapsed seconds. */
function positionAt([, base, start, middle]: typeof ROAMING_SWEEP_TRACKS[number], phase: number) {
  const percent = phase < 0 ? base : start + (middle - start) * (1 - Math.abs(2 * phase - 1))
  return percent / 100
}

function createGlow(radius: number, color: string) {
  const mask = document.createElement("canvas")
  const output = document.createElement("canvas")
  const maskContext = mask.getContext("2d")
  const outputContext = output.getContext("2d")
  if (!maskContext || !outputContext || !("filter" in outputContext)) return null

  // The measured blur uses CSS pixels at the glow backing scale, independent of the SVG slice.
  const filter = `blur(${radius * GLOW_SCALE}px)`
  outputContext.filter = filter
  if (outputContext.filter === "none") return null
  output.className = styles.roamingSweepCanvasSurface

  return {
    output,
    resize(width: number, height: number) {
      const bufferWidth = Math.max(1, Math.round(width * GLOW_SCALE))
      const bufferHeight = Math.max(1, Math.round(height * GLOW_SCALE))
      if (output.width !== bufferWidth || output.height !== bufferHeight) {
        mask.width = output.width = bufferWidth
        mask.height = output.height = bufferHeight
      }
      // A resized or restored context starts with the default filter.
      outputContext.filter = filter
    },
    draw(sharp: HTMLCanvasElement) {
      if (maskContext.isContextLost?.() || outputContext.isContextLost?.() || outputContext.filter === "none") return false
      maskContext.clearRect(0, 0, mask.width, mask.height)
      maskContext.globalCompositeOperation = "source-over"
      maskContext.drawImage(sharp, 0, 0, mask.width, mask.height)
      maskContext.globalCompositeOperation = "source-in"
      maskContext.fillStyle = color
      maskContext.fillRect(0, 0, mask.width, mask.height)
      outputContext.clearRect(0, 0, output.width, output.height)
      outputContext.drawImage(mask, 0, 0)
      return true
    },
    canvases: [mask, output],
  }
}

/** Replays the authored paths on bounded bitmaps and returns their timeline to SVG on fallback. */
export function mountRoamingSweepCanvas(svg: SVGSVGElement, host: HTMLDivElement, settings: {
  paths: readonly string[]
  speed: number
  strokeWidth: number
  stopColors: readonly string[]
  glowRadius: number
  glowColor: string
}) {
  if (typeof Path2D !== "function" || typeof ResizeObserver !== "function") return

  const sharp = document.createElement("canvas")
  const context = sharp.getContext("2d")
  const glow = settings.glowRadius > 0 ? createGlow(settings.glowRadius, settings.glowColor) : null
  if (!context || (settings.glowRadius > 0 && !glow)) return

  const beams = settings.paths.map((path, index) => ({
    path: new Path2D(path),
    ...getRoamingSweepTiming(index, settings.speed),
  }))
  const viewBox = svg.viewBox.baseVal
  const layer = document.createElement("div")
  const surfaces = [sharp, ...(glow?.canvases ?? [])]
  const lostContexts = new Set<EventTarget>()
  const opacity = svg.style.opacity
  const running = !svg.animationsPaused()
  let frame = 0
  let startedAt: number | null = null
  let transform: [number, number, number, number, number, number] | null = null

  layer.hidden = true
  layer.className = styles.backgroundBeamsSvg
  sharp.className = styles.roamingSweepCanvasSurface
  sharp.setAttribute("data-roaming-sweep-canvas", "")
  if (glow) layer.append(glow.output)
  layer.append(sharp)
  svg.after(layer)

  function elapsedTime(now: number) {
    return svg.getCurrentTime() + (startedAt === null || !running ? 0 : Math.max(0, now - startedAt) / 1000)
  }

  function showSvg() {
    window.cancelAnimationFrame(frame)
    frame = 0
    if (startedAt !== null && running) {
      svg.setCurrentTime(elapsedTime(performance.now()))
      svg.unpauseAnimations()
    }
    startedAt = null
    svg.style.opacity = opacity
    layer.hidden = true
    host.dataset.activeRenderer = "svg"
  }

  function draw(now: number) {
    if (!context || !transform || lostContexts.size || context.isContextLost?.()) return false
    context.setTransform(1, 0, 0, 1, 0, 0)
    context.clearRect(0, 0, sharp.width, sharp.height)
    context.setTransform(...transform)
    context.lineWidth = settings.strokeWidth
    context.globalAlpha = ROAMING_SWEEP_STROKE_OPACITY

    const time = elapsedTime(now)
    const [x1, y1, x2, y2] = ROAMING_SWEEP_TRACKS
    for (const { path, period, delay } of beams) {
      const phase = time < delay ? -1 : ((time - delay) % period) / period
      const paint = context.createLinearGradient(
        viewBox.x + positionAt(x1, phase) * viewBox.width,
        viewBox.y + positionAt(y1, phase) * viewBox.height,
        viewBox.x + positionAt(x2, phase) * viewBox.width,
        viewBox.y + positionAt(y2, phase) * viewBox.height,
      )
      ROAMING_SWEEP_STOPS.forEach(([offset], index) => paint.addColorStop(offset / 100, settings.stopColors[index]))
      context.strokeStyle = paint
      context.stroke(path)
    }

    if (glow && !glow.draw(sharp)) return false
    if (startedAt === null) {
      // Transfer the sampled SVG phase only after both layers have painted.
      // A paused SVG can still be sought for matched-phase comparisons.
      if (running) {
        svg.pauseAnimations()
        svg.setCurrentTime(time)
      }
      startedAt = now
      layer.hidden = false
      svg.style.opacity = "0"
      host.dataset.activeRenderer = "canvas-2d"
    }
    return true
  }

  function tick(now: number) {
    frame = 0
    if (document.hidden) return
    try {
      if (draw(now)) {
        if (running) frame = window.requestAnimationFrame(tick)
        return
      }
    } catch {
      // Failed drawing leaves the fully authored SVG visible at the same phase.
    }
    showSvg()
  }

  function refresh() {
    window.cancelAnimationFrame(frame)
    tick(performance.now())
  }

  function resize() {
    const rect = svg.getBoundingClientRect()
    const ctm = svg.getScreenCTM()
    if (!ctm || !rect.width || !rect.height) {
      transform = null
      showSvg()
      return
    }

    const width = Math.max(1, Math.round(rect.width * SHARP_SCALE))
    const height = Math.max(1, Math.round(rect.height * SHARP_SCALE))
    if (sharp.width !== width || sharp.height !== height) {
      sharp.width = width
      sharp.height = height
    }
    glow?.resize(rect.width, rect.height)
    // The SVG matrix already includes its centered slice and the CSS overscan.
    const scaleX = width / rect.width
    const scaleY = height / rect.height
    transform = [
      ctm.a * scaleX, ctm.b * scaleY, ctm.c * scaleX, ctm.d * scaleY,
      (ctm.e - rect.left) * scaleX, (ctm.f - rect.top) * scaleY,
    ]
    refresh()
  }

  function contextLost(event: Event) {
    if (event.target) lostContexts.add(event.target)
    showSvg()
  }

  function contextRestored(event: Event) {
    if (event.target) lostContexts.delete(event.target)
    resize()
  }

  const observer = new ResizeObserver(resize)
  observer.observe(svg)
  for (const canvas of surfaces) {
    canvas.addEventListener("contextlost", contextLost)
    canvas.addEventListener("contextrestored", contextRestored)
  }
  document.addEventListener("visibilitychange", refresh)
  resize()

  return () => {
    showSvg()
    observer.disconnect()
    for (const canvas of surfaces) {
      canvas.removeEventListener("contextlost", contextLost)
      canvas.removeEventListener("contextrestored", contextRestored)
    }
    document.removeEventListener("visibilitychange", refresh)
    layer.remove()
  }
}
