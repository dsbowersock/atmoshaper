"use client"

import { useEffect, useLayoutEffect, useMemo, useRef } from "react"
import { shouldAnimateAmbientBackground } from "@/lib/motion-preferences"
import { cn } from "@/lib/utils"
import styles from "@/components/backgrounds/BackgroundHost.module.css"
import { observeCanvasFirstFrame } from "./observe-canvas-first-frame"
import { createConvergenceFrameClock } from "./convergence/deadline-clock"
import { createConvergenceHeadStamps } from "./convergence/head-stamps"
import { createConvergenceLayers } from "./convergence/layers"
import { createOpaqueConvergenceLaneTail } from "./convergence/opaque-lanes"
import { createConvergencePublishedState } from "./convergence/published-state"
import { convergenceFrameSlot, copyConvergenceScene, createConvergenceTimeline, type ConvergencePoint, type ConvergenceScene, type ConvergenceSignal } from "./convergence/timeline"
import { createConvergenceTrailAtlas, type ConvergenceTrailSegment } from "./convergence/trail-atlas"
import { convergenceDisplayChange, createS22ConvergencePacer, matchesS22ConvergenceFullscreen, resolveS22ConvergenceLimits } from "./convergence/s22-fullscreen"
import { isMeasuredS22PreviousToolsHost } from "./s22-ultra-clock-profile"
import type { BackgroundEffectProps, MassageLabPhotonBeamOptions } from "./css-backgrounds"

type RgbColor = [number, number, number]

type BeamPoint = ConvergencePoint
type PhotonSignal = ConvergenceSignal

type ResolvedPhotonBeamOptions = Required<MassageLabPhotonBeamOptions>

const DEFAULT_MASSAGE_LAB_PHOTON_BEAM: ResolvedPhotonBeamOptions = {
  colorBg: "#080808",
  colorLine: "#005F6F",
  colorSignal: "#00D9FF",
  useColor2: false,
  colorSignal2: "#00FFFF",
  useColor3: false,
  colorSignal3: "#00B8D4",
  lineCount: 12,
  spreadHeight: 30.33,
  spreadDepth: 0,
  curveLength: 50,
  straightLength: 100,
  curvePower: 0.8265,
  waveSpeed: 2.48,
  waveHeight: 0.145,
  lineOpacity: 0.557,
  signalCount: 12,
  speedGlobal: 0.345,
  trailLength: 3,
  bloomStrength: 3,
  bloomRadius: 0.5,
}

const SEGMENT_COUNT = 150
const TARGET_FRAME_MS = 1000 / 30
const installedConvergenceStockGeometry = [
  "lineCount", "spreadHeight", "spreadDepth", "curveLength", "straightLength", "curvePower",
  "waveSpeed", "waveHeight", "lineOpacity", "bloomRadius", "bloomStrength", "signalCount",
  "trailLength", "speedGlobal",
] as const


// AtmoShaper's source renders a Three.js line field with bloom. AtmoShaper keeps
// the path, lane, signal, wave, and bloom controls in a dependency-free canvas
// renderer so this remains an internal app background instead of a bundled copy.
export default function MassageLabPhotonBeamBackground({
  className,
  massageLabPhotonBeam,
  onRenderReadyChange,
  reduceMotion = false,
  installedConvergenceFullscreen = false,
}: BackgroundEffectProps) {
  const containerRef = useRef<HTMLDivElement | null>(null)
  const canvasRef = useRef<HTMLCanvasElement | null>(null)
  const motionPaused = useRef(reduceMotion)
  const allowInstalledRenderer = useRef(installedConvergenceFullscreen)
  const reconcileMotion = useRef<(() => void) | null>(null)
  useLayoutEffect(() => {
    motionPaused.current = reduceMotion
    allowInstalledRenderer.current = installedConvergenceFullscreen
    reconcileMotion.current?.()
  }, [installedConvergenceFullscreen, reduceMotion])
  const {
    colorBg,
    colorLine,
    colorSignal,
    useColor2,
    colorSignal2,
    useColor3,
    colorSignal3,
    lineCount,
    spreadHeight,
    spreadDepth,
    curveLength,
    straightLength,
    curvePower,
    waveSpeed,
    waveHeight,
    lineOpacity,
    signalCount,
    speedGlobal,
    trailLength,
    bloomStrength,
    bloomRadius,
  } = massageLabPhotonBeam ?? {}
  const authoredOptions = useMemo(
    () => resolvePhotonBeamOptions({
      colorBg,
      colorLine,
      colorSignal,
      useColor2,
      colorSignal2,
      useColor3,
      colorSignal3,
      lineCount,
      spreadHeight,
      spreadDepth,
      curveLength,
      straightLength,
      curvePower,
      waveSpeed,
      waveHeight,
      lineOpacity,
      signalCount,
      speedGlobal,
      trailLength,
      bloomStrength,
      bloomRadius,
    }),
    [
      bloomRadius,
      bloomStrength,
      colorBg,
      colorLine,
      colorSignal,
      colorSignal2,
      colorSignal3,
      curveLength,
      curvePower,
      lineCount,
      lineOpacity,
      signalCount,
      speedGlobal,
      spreadDepth,
      spreadHeight,
      straightLength,
      trailLength,
      useColor2,
      useColor3,
      waveHeight,
      waveSpeed,
    ],
  )
  const lineRgb = useMemo(() => parseHexColorToRgb(authoredOptions.colorLine), [authoredOptions.colorLine])

  useEffect(() => {
    const container = containerRef.current
    const canvas = canvasRef.current
    const mainContext = canvas?.getContext("2d", { alpha: false })

    if (!container || !canvas || !mainContext) {
      return undefined
    }

    const previousToolsLimits = isMeasuredS22PreviousToolsHost(location, navigator.userAgent)
      ? resolveS22ConvergenceLimits(authoredOptions)
      : undefined
    const previousToolsPacer = previousToolsLimits ? createS22ConvergencePacer() : undefined
    let options = authoredOptions
    let limited = false

    const primary = mainContext
    let context = primary
    const firstFrame = observeCanvasFirstFrame(mainContext, onRenderReadyChange)
    let accelerated: ReturnType<typeof startPreparedFrames>
    let retainedLayers: ReturnType<typeof createConvergenceLayers>
    let preparedSurfacesUnavailable = false
    let animationFrame = 0
    let resizeRetryFrame = 0
    let shouldRun = false
    let viewportWidth = 1
    let viewportHeight = 1
    let pixelRatio = 1
    let lastDrawTimestamp = 0
    let paintedPhase = 0
    let hasPainted = false
    let startTimestamp = performance.now()
    const random = createSeededRandom(0x9c01f0)
    let signals = buildSignals(options, random)
    const reducedMotionQuery = window.matchMedia("(prefers-reduced-motion: reduce)")
    const compactViewportQuery = window.matchMedia("(max-width: 640px)")

    const getPathPoint = (t: number, lineIndex: number, time: number): BeamPoint => {
      const totalLength = options.curveLength + options.straightLength
      const currentX = -options.curveLength + t * totalLength
      const spreadFactor = (lineIndex / Math.max(1, options.lineCount) - 0.5) * 2
      let y = 0
      let z = 0

      if (currentX < 0) {
        const ratio = (currentX + options.curveLength) / Math.max(1, options.curveLength)
        const shapeBase = (Math.cos(ratio * Math.PI) + 1) / 2
        const shapeFactor = Math.pow(shapeBase, options.curvePower)
        const wave =
          Math.sin(time * options.waveSpeed + currentX * 0.1 + lineIndex)
          * options.waveHeight
          * shapeFactor

        y = spreadFactor * options.spreadHeight * shapeFactor + wave
        z = spreadFactor * options.spreadDepth * shapeFactor
      }

      return { x: currentX, y, z }
    }

    const projectPoint = (point: BeamPoint) => {
      const totalLength = options.curveLength + options.straightLength
      const normalX = (point.x + options.curveLength) / Math.max(1, totalLength)
      const scaleX = viewportWidth / Math.max(1, totalLength)
      const scaleY = Math.min(
        viewportHeight / Math.max(1, options.spreadHeight * 2.5),
        scaleX * 1.08,
      )
      const depthShift = options.spreadDepth > 0 ? point.z * scaleY * 0.18 : 0

      return {
        x: normalX * viewportWidth,
        y: viewportHeight * 0.5 + point.y * scaleY + depthShift,
        depth: point.z,
      }
    }

    const drawLane = (lineIndex: number, time: number) => {
      context.beginPath()

      for (let segment = 0; segment < SEGMENT_COUNT; segment += 1) {
        const t = segment / (SEGMENT_COUNT - 1)
        const point = projectPoint(getPathPoint(t, lineIndex, time))

        if (segment === 0) {
          context.moveTo(point.x, point.y)
        } else {
          context.lineTo(point.x, point.y)
        }
      }

      context.stroke()
    }

    const drawLanes = (phase: number) => {
      context.strokeStyle = `rgba(${lineRgb[0]}, ${lineRgb[1]}, ${lineRgb[2]}, ${options.lineOpacity})`
      context.lineWidth = 0.7
      context.lineCap = "round"
      context.lineJoin = "round"
      context.shadowColor = options.colorLine
      context.shadowBlur = Math.max(0, options.bloomRadius * 8)
      for (let index = 0; index < options.lineCount; index += 1) drawLane(index, phase)
    }

    const drawSignal = (signal: PhotonSignal, headStamps?: ReturnType<typeof createConvergenceHeadStamps>) => {
      if (signal.history.length <= 0) {
        return
      }

      const trailSteps = Math.max(1, Math.min(signal.history.length, Math.round(options.trailLength) + 1))
      const glowAlpha = Math.min(1, 0.18 + options.bloomStrength * 0.16)

      context.lineCap = "round"
      context.lineJoin = "round"
      context.shadowColor = signal.color
      context.shadowBlur = Math.max(0, options.bloomRadius * 36 + options.bloomStrength * 4)
      context.globalCompositeOperation = "lighter"

      for (let index = headStamps ? 0 : trailSteps - 1; index > 0; index -= 1) {
        const current = signal.history[signal.history.length - index]
        const next = signal.history[signal.history.length - index - 1]

        if (!current || !next) {
          continue
        }

        const currentPoint = projectPoint(current)
        const nextPoint = projectPoint(next)
        const alpha = Math.max(0.05, (trailSteps - index) / trailSteps)

        context.beginPath()
        context.strokeStyle = signal.color
        context.globalAlpha = glowAlpha * alpha
        context.lineWidth = 1.2 + options.bloomStrength * 0.28
        context.moveTo(nextPoint.x, nextPoint.y)
        context.lineTo(currentPoint.x, currentPoint.y)
        context.stroke()
      }

      const head = projectPoint(signal.history[signal.history.length - 1])
      const headBlur = Math.max(8, options.bloomRadius * 48 + options.bloomStrength * 5)
      const alpha = Math.min(1, 0.42 + options.bloomStrength * 0.14)
      const radius = 1.4 + options.bloomStrength * 0.35
      const stamped = headStamps?.paint(context, head.x, head.y, signal.color, headBlur, radius, alpha)
      context.shadowBlur = stamped ? 0 : headBlur
      context.fillStyle = signal.color
      context.globalAlpha = alpha
      context.beginPath()
      context.arc(head.x, head.y, radius, 0, Math.PI * 2)
      context.fill()
      context.globalAlpha = 1
      context.shadowBlur = 0
      context.globalCompositeOperation = "source-over"
    }

    const drawFrame = (
      timestamp: number,
      animate: boolean,
      prepared?: {
        signals: PhotonSignal[]
        phase: number
        shadowAtlas: ReturnType<typeof createConvergenceTrailAtlas>
        laneTail: ReturnType<typeof createOpaqueConvergenceLaneTail>
        headStamps: ReturnType<typeof createConvergenceHeadStamps>
      },
    ) => {
      if (canvas.width <= 1 || canvas.height <= 1) {
        return
      }

      // Keep stationary signal history on the lanes it was painted with.
      const elapsedSeconds = prepared?.phase
        ?? (animate ? Math.max(0, (timestamp - startTimestamp) / 1000) : paintedPhase)

      context.save()
      context.setTransform(pixelRatio, 0, 0, pixelRatio, 0, 0)
      context.fillStyle = options.colorBg
      context.fillRect(0, 0, viewportWidth, viewportHeight)

      const backgroundGlow = context.createRadialGradient(
        viewportWidth * 0.58,
        viewportHeight * 0.5,
        0,
        viewportWidth * 0.58,
        viewportHeight * 0.5,
        Math.max(viewportWidth, viewportHeight) * 0.74,
      )
      backgroundGlow.addColorStop(0, `rgba(${lineRgb[0]}, ${lineRgb[1]}, ${lineRgb[2]}, 0.2)`)
      backgroundGlow.addColorStop(0.45, `rgba(${lineRgb[0]}, ${lineRgb[1]}, ${lineRgb[2]}, 0.08)`)
      backgroundGlow.addColorStop(1, "rgba(0, 0, 0, 0)")
      context.fillStyle = backgroundGlow
      context.fillRect(0, 0, viewportWidth, viewportHeight)

      if (!prepared?.laneTail?.paint(context, () => drawLanes(elapsedSeconds))) drawLanes(elapsedSeconds)

      context.shadowBlur = 0

      if (animate && !prepared) {
        const frameScale = Math.max(0.2, Math.min(2, (timestamp - lastDrawTimestamp) / 16.67 || 1))
        signals.forEach((signal) => {
          signal.progress += signal.speed * 0.005 * options.speedGlobal * frameScale

          if (signal.progress > 1) {
            signal.progress = 0
            signal.laneIndex = Math.floor(random() * options.lineCount)
            signal.history = []
            signal.color = pickSignalColor(options, random)
          }

          signal.history.push(getPathPoint(signal.progress, signal.laneIndex, elapsedSeconds))

          while (signal.history.length > Math.round(options.trailLength) + 1) {
            signal.history.shift()
          }
        })
      } else if (!prepared && signals.every((signal) => signal.history.length === 0)) {
        signals.forEach((signal) => {
          signal.history.push(getPathPoint(signal.progress, signal.laneIndex, elapsedSeconds))
        })
      }

      const visibleSignals = prepared?.signals ?? signals
      const trailSegments: ConvergenceTrailSegment[] = []
      if (prepared?.shadowAtlas) {
        for (const signal of visibleSignals) {
          const { history, color } = signal
          const count = Math.min(history.length, options.trailLength + 1)
          const intensity = Math.min(1, 0.18 + options.bloomStrength * 0.16)
          for (let index = count - 1; index > 0; index--) {
            trailSegments.push({
              start: projectPoint(history[history.length - index - 1]),
              end: projectPoint(history[history.length - index]),
              color,
              alpha: intensity * Math.max(0.05, (count - index) / count),
            })
          }
        }
      }
      const stamped = prepared?.shadowAtlas?.paint(context, trailSegments) ? prepared.headStamps : undefined
      for (const signal of visibleSignals) drawSignal(signal, stamped)
      context.restore()
      if (prepared) return
      paintedPhase = elapsedSeconds
      hasPainted = true
      if (animate || motionPaused.current) firstFrame?.painted()
    }

    const resizeCanvas = () => {
      const bounds = container.getBoundingClientRect()
      const width = Math.floor(bounds.width)
      const height = Math.floor(bounds.height)

      if (width <= 0 || height <= 0) {
        return false
      }

      const nextRatio = Math.min(2, Math.max(1, window.devicePixelRatio || 1))
      const backingWidth = Math.floor(width * nextRatio)
      const backingHeight = Math.floor(height * nextRatio)
      const limitedOptions = previousToolsLimits && /^#\/?clock(?:[?]|$)/.test(location.hash)
        && matchesS22ConvergenceFullscreen(canvas, bounds, backingWidth, backingHeight)
        ? previousToolsLimits
        : undefined
      const sameBacking = hasPainted && viewportWidth === width && viewportHeight === height
        && pixelRatio === nextRatio && canvas.width === backingWidth && canvas.height === backingHeight
      if (sameBacking && (!shouldRun || limited === Boolean(limitedOptions))) return true

      stopPreparedFrames(false)
      const previousLineCount = options.lineCount
      options = limitedOptions ?? authoredOptions
      limited = Boolean(limitedOptions)
      previousToolsPacer?.reset()

      if (sameBacking) {
        // Display mode can change without resizing. Keep the current wave phase and
        // surviving signal progress. Resume a paused canvas before switching its painter.
        signals.length = Math.min(signals.length, options.signalCount)
        if (previousLineCount !== options.lineCount) {
          for (const signal of signals) {
            signal.laneIndex %= options.lineCount
            signal.history.length = 0
          }
        }
        if (signals.length < options.signalCount) {
          signals.push(...buildSignals({ ...options, signalCount: options.signalCount - signals.length }, random))
        }
        return true
      }

      preparedSurfacesUnavailable = false
      viewportWidth = width
      viewportHeight = height
      pixelRatio = nextRatio
      canvas.width = backingWidth
      canvas.height = backingHeight
      canvas.style.width = `${width}px`
      canvas.style.height = `${height}px`
      signals = buildSignals(options, random)
      startTimestamp = performance.now()
      lastDrawTimestamp = 0
      paintedPhase = 0
      drawFrame(performance.now(), shouldRun)

      return true
    }

    const requestResizeRetry = () => {
      if (resizeRetryFrame) {
        return
      }

      resizeRetryFrame = window.requestAnimationFrame(() => {
        resizeRetryFrame = 0
        if (!resizeCanvas() && shouldRun) {
          requestResizeRetry()
        }
      })
    }

    function startPreparedFrames() {
      // Both the clipped lane cache and shadow atlas implement the measured
      // default lane, signal and bloom geometry at exactly 2 backing pixels
      // per CSS pixel. Other settings keep their authored painter.
      const matches = !preparedSurfacesUnavailable && allowInstalledRenderer.current && canvas && canvas.width === 1692 && canvas.height === 824
        && pixelRatio === 2 && options.colorBg === "#F083B7" && options.colorLine === "#79E5FA"
        && installedConvergenceStockGeometry.every(key => options[key] === DEFAULT_MASSAGE_LAB_PHOTON_BEAM[key])
      if (!matches || !canvas) return
      const shadowAtlas = createConvergenceTrailAtlas(canvas)
      if (!shadowAtlas) {
        preparedSurfacesUnavailable = true
        return
      }
      const layers = createConvergenceLayers({ canvas, context: primary })
      if (!layers) {
        shadowAtlas.release()
        preparedSurfacesUnavailable = true
        return
      }
      const laneTail = createOpaqueConvergenceLaneTail(canvas, options.curveLength / (options.curveLength + options.straightLength))
      const headStamps = createConvergenceHeadStamps(canvas.ownerDocument)
      const prepareScene = (): ConvergenceScene => ({
        phase: paintedPhase,
        slot: convergenceFrameSlot(paintedPhase * 1000, TARGET_FRAME_MS),
        seed: random.read(),
        signals: signals.map(signal => ({ ...signal, history: signal.history.slice() })),
      })
      const timeline = createConvergenceTimeline({
        frameDurationMs: TARGET_FRAME_MS,
        progressScale: 0.005 * options.speedGlobal,
        pathPoint: getPathPoint,
        advanceSignals(scene, time, scale) {
          const before = random.read()
          random.resume(scene.seed)
          for (const signal of scene.signals) {
            signal.progress += signal.speed * 0.005 * options.speedGlobal * scale
            if (signal.progress > 1) {
              signal.progress = 0
              signal.laneIndex = Math.floor(random() * options.lineCount)
              signal.history.length = 0
              signal.color = pickSignalColor(options, random)
            }
            signal.history.push(getPathPoint(signal.progress, signal.laneIndex, time))
            if (signal.history.length > options.trailLength + 1) signal.history.shift()
          }
          scene.seed = random.read()
          random.resume(before)
        },
      })
      const state = createConvergencePublishedState({
        initial: prepareScene(),
        spare: prepareScene(),
        copy: copyConvergenceScene,
        paint(scene, deadline) {
          const frames = timeline(scene, deadline - startTimestamp)
          return layers.prepare(target => {
            if (target.isContextLost?.()) {
              preparedSurfacesUnavailable = true
              return false
            }
            context = target
            try {
              drawFrame(deadline, true, { signals: frames, phase: scene.phase, shadowAtlas, laneTail, headStamps })
              return true
            } finally {
              context = primary
            }
          })
        },
        show: layers.present,
      })
      const clock = createConvergenceFrameClock({
        prepare(deadline) {
          if (!shouldRun || document.hidden) return false
          const ready = state.prepare(deadline)
          if (preparedSurfacesUnavailable) {
            stopPreparedFrames(true)
            scheduleDraw()
          }
          return ready
        },
        present() {
          if (state.publish()) {
            paintedPhase = state.current().phase
            hasPainted = true
            firstFrame?.painted()
          }
        },
      })
      clock.start()
      return (retain: boolean) => {
        clock.stop()
        state.discard()
        signals = state.current().signals
        random.resume(state.current().seed)
        lastDrawTimestamp = startTimestamp + paintedPhase * 1000
        const result = layers.dispose(retain)
        if (result === "retained") retainedLayers = layers
        shadowAtlas.release()
        laneTail?.release()
        headStamps.release()
        return result
      }
    }

    function stopPreparedFrames(retain: boolean) {
      const result = accelerated?.(retain)
      accelerated = undefined
      if ((result ?? releaseRetainedLayers(retain)) === "repaint" && !primary.isContextLost?.()) {
        drawFrame(performance.now(), false)
      }
    }

    function releaseRetainedLayers(retain: boolean) {
      const result = retainedLayers?.dispose(retain)
      if (result !== "retained") retainedLayers = undefined
      return result
    }

    function recoverPrimaryCanvas() {
      previousToolsPacer?.reset()
      const restoredImage = releaseRetainedLayers(true) === "copied"
      // The browser can clear the primary backing while the background is paused.
      // Repaint its stored phase if no alternate survived to supply the image.
      if (!shouldRun && !restoredImage && !retainedLayers && !primary.isContextLost?.()) {
        drawFrame(performance.now(), false)
      }
      scheduleDraw()
    }

    function scheduleDraw() {
      if (!shouldRun || animationFrame || accelerated || retainedLayers) return
      accelerated = startPreparedFrames()
      if (!accelerated) animationFrame = window.requestAnimationFrame(draw)
    }

    const draw = (timestamp: number) => {
      animationFrame = 0
      if (!shouldRun) {
        return
      }

      const due = limited && previousToolsPacer
        ? previousToolsPacer.shouldDraw(timestamp, lastDrawTimestamp)
        : timestamp - lastDrawTimestamp >= TARGET_FRAME_MS
      if (due) {
        drawFrame(timestamp, true)
        lastDrawTimestamp = timestamp
      }

      scheduleDraw()
    }

    const stopAnimation = () => {
      shouldRun = false
      previousToolsPacer?.reset()
      stopPreparedFrames(true)
      if (animationFrame) {
        window.cancelAnimationFrame(animationFrame)
        animationFrame = 0
      }
      if (resizeRetryFrame) {
        window.cancelAnimationFrame(resizeRetryFrame)
        resizeRetryFrame = 0
      }
    }

    const startAnimation = () => {
      if (shouldRun) {
        return
      }

      shouldRun = true
      // Resume the painted wave phase without counting time spent paused.
      const now = performance.now()
      startTimestamp = now - paintedPhase * 1000
      lastDrawTimestamp = now
      if (!resizeCanvas()) requestResizeRetry()
      scheduleDraw()
    }

    const updateAnimationState = () => {
      const shouldAnimate = shouldAnimateAmbientBackground({
        prefersReducedMotion: reducedMotionQuery.matches,
        ambientMotionMode: motionPaused.current ? "reduced" : "system",
        compactViewport: Math.min(viewportWidth, viewportHeight) < 360 || compactViewportQuery.matches,
        allowCompactViewport: true,
        documentHidden: document.hidden,
      })

      if (shouldAnimate) {
        if (!allowInstalledRenderer.current) stopPreparedFrames(true)
        startAnimation()
        scheduleDraw()
      } else {
        stopAnimation()
        if (!document.hidden && !hasPainted) handleResize()
      }
    }

    const handleResize = () => {
      if (!resizeCanvas()) requestResizeRetry()
      scheduleDraw()
    }

    const resizeObserver = new ResizeObserver(handleResize)
    resizeObserver.observe(container)
    window.addEventListener("resize", handleResize)
    if (previousToolsLimits) {
      window.addEventListener(convergenceDisplayChange, handleResize)
      window.addEventListener("hashchange", handleResize)
      document.addEventListener("fullscreenchange", handleResize)
    }
    reducedMotionQuery.addEventListener("change", updateAnimationState)
    compactViewportQuery.addEventListener("change", updateAnimationState)
    document.addEventListener("visibilitychange", updateAnimationState)
    canvas.addEventListener("contextrestored", recoverPrimaryCanvas)
    reconcileMotion.current = updateAnimationState
    updateAnimationState()

    return () => {
      reconcileMotion.current = null
      stopAnimation()
      releaseRetainedLayers(false)
      firstFrame?.reset()
      resizeObserver.disconnect()
      window.removeEventListener("resize", handleResize)
      window.removeEventListener(convergenceDisplayChange, handleResize)
      window.removeEventListener("hashchange", handleResize)
      document.removeEventListener("fullscreenchange", handleResize)
      reducedMotionQuery.removeEventListener("change", updateAnimationState)
      compactViewportQuery.removeEventListener("change", updateAnimationState)
      document.removeEventListener("visibilitychange", updateAnimationState)
      canvas.removeEventListener("contextrestored", recoverPrimaryCanvas)
      context.clearRect(0, 0, viewportWidth, viewportHeight)
      canvas.width = 1
      canvas.height = 1
    }
  }, [authoredOptions, lineRgb, onRenderReadyChange])

  return (
    <div
      ref={containerRef}
      className={cn(styles.effectLayer, styles.massageLabPhotonBeamBackground, className)}
      aria-hidden="true"
    >
      <canvas ref={canvasRef} className={styles.massageLabPhotonBeamCanvas} />
    </div>
  )
}

function resolvePhotonBeamOptions(options: MassageLabPhotonBeamOptions): ResolvedPhotonBeamOptions {
  return {
    colorBg: normalizeHexColor(options.colorBg, DEFAULT_MASSAGE_LAB_PHOTON_BEAM.colorBg),
    colorLine: normalizeHexColor(options.colorLine, DEFAULT_MASSAGE_LAB_PHOTON_BEAM.colorLine),
    colorSignal: normalizeHexColor(options.colorSignal, DEFAULT_MASSAGE_LAB_PHOTON_BEAM.colorSignal),
    useColor2: typeof options.useColor2 === "boolean" ? options.useColor2 : DEFAULT_MASSAGE_LAB_PHOTON_BEAM.useColor2,
    colorSignal2: normalizeHexColor(options.colorSignal2, DEFAULT_MASSAGE_LAB_PHOTON_BEAM.colorSignal2),
    useColor3: typeof options.useColor3 === "boolean" ? options.useColor3 : DEFAULT_MASSAGE_LAB_PHOTON_BEAM.useColor3,
    colorSignal3: normalizeHexColor(options.colorSignal3, DEFAULT_MASSAGE_LAB_PHOTON_BEAM.colorSignal3),
    lineCount: Math.round(clampNumber(options.lineCount, DEFAULT_MASSAGE_LAB_PHOTON_BEAM.lineCount, 12, 160)),
    spreadHeight: clampNumber(options.spreadHeight, DEFAULT_MASSAGE_LAB_PHOTON_BEAM.spreadHeight, 5, 90),
    spreadDepth: clampNumber(options.spreadDepth, DEFAULT_MASSAGE_LAB_PHOTON_BEAM.spreadDepth, 0, 60),
    curveLength: clampNumber(options.curveLength, DEFAULT_MASSAGE_LAB_PHOTON_BEAM.curveLength, 16, 120),
    straightLength: clampNumber(options.straightLength, DEFAULT_MASSAGE_LAB_PHOTON_BEAM.straightLength, 40, 220),
    curvePower: clampNumber(options.curvePower, DEFAULT_MASSAGE_LAB_PHOTON_BEAM.curvePower, 0.2, 2),
    waveSpeed: clampNumber(options.waveSpeed, DEFAULT_MASSAGE_LAB_PHOTON_BEAM.waveSpeed, 0, 8),
    waveHeight: clampNumber(options.waveHeight, DEFAULT_MASSAGE_LAB_PHOTON_BEAM.waveHeight, 0, 1),
    lineOpacity: clampNumber(options.lineOpacity, DEFAULT_MASSAGE_LAB_PHOTON_BEAM.lineOpacity, 0.05, 1),
    signalCount: Math.round(clampNumber(options.signalCount, DEFAULT_MASSAGE_LAB_PHOTON_BEAM.signalCount, 0, 220)),
    speedGlobal: clampNumber(options.speedGlobal, DEFAULT_MASSAGE_LAB_PHOTON_BEAM.speedGlobal, 0.02, 2),
    trailLength: Math.round(clampNumber(options.trailLength, DEFAULT_MASSAGE_LAB_PHOTON_BEAM.trailLength, 1, 16)),
    bloomStrength: clampNumber(options.bloomStrength, DEFAULT_MASSAGE_LAB_PHOTON_BEAM.bloomStrength, 0, 6),
    bloomRadius: clampNumber(options.bloomRadius, DEFAULT_MASSAGE_LAB_PHOTON_BEAM.bloomRadius, 0, 1.5),
  }
}

function buildSignals(options: ResolvedPhotonBeamOptions, random: () => number): PhotonSignal[] {
  return Array.from({ length: options.signalCount }, () => ({
    laneIndex: Math.floor(random() * options.lineCount),
    speed: 0.2 + random() * 0.5,
    progress: random(),
    history: [],
    color: pickSignalColor(options, random),
  }))
}

function pickSignalColor(options: ResolvedPhotonBeamOptions, random: () => number) {
  const colors = [options.colorSignal]

  if (options.useColor2) {
    colors.push(options.colorSignal2)
  }
  if (options.useColor3) {
    colors.push(options.colorSignal3)
  }

  return colors[Math.floor(random() * colors.length)] ?? options.colorSignal
}

function normalizeHexColor(value: string | undefined, fallback: string) {
  return typeof value === "string" && /^#[0-9a-fA-F]{6}$/.test(value) ? value.toUpperCase() : fallback
}

function clampNumber(value: unknown, fallback: number, min: number, max: number) {
  const number = Number(value)
  return Number.isFinite(number) ? Math.min(max, Math.max(min, number)) : fallback
}

function parseHexColorToRgb(value: string): RgbColor {
  const hex = normalizeHexColor(value, "#FFFFFF").slice(1)
  return [
    Number.parseInt(hex.slice(0, 2), 16),
    Number.parseInt(hex.slice(2, 4), 16),
    Number.parseInt(hex.slice(4, 6), 16),
  ]
}

function createSeededRandom(seed: number) {
  let state = seed >>> 0

  return Object.assign(() => {
    state = (state * 1664525 + 1013904223) >>> 0
    return state / 0x100000000
  }, {
    read: () => state,
    resume: (seed: number) => { state = seed },
  })
}
