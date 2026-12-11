"use client"

import { type RefObject, useLayoutEffect } from "react"
import {
  createDnaSurfacePainter,
  type DnaSurfaceLayout,
  type DnaSurfaceNode,
  type DnaSurfacePaint,
  type DnaSurfaceTiming,
} from "./dna-surface-painter"

const measuredProfiles = [
  { model: "XT1575", version: "119.0.6045.193", width: 732 },
  { model: "SM-N950U1", version: "119.0.6045.67", width: 846 },
] as const
const height = 412
const dpr = 3.5
const strandsExpected = 70
const rotationDuration = 700_000
const nodeDuration = 100_000 / 3
const boundsTolerance = 0.1

type DeviceHints = {
  mobile: boolean
  platform: string
  getHighEntropyValues(keys: string[]): Promise<{
    model?: string
    fullVersionList?: readonly { brand: string; version: string }[]
  }>
}

/** Pair each verified browser identity with only its measured Clock width. */
async function getMeasuredViewportWidth(): Promise<number | null> {
  const hints = (navigator as Navigator & { userAgentData?: DeviceHints }).userAgentData
  if (!hints?.mobile || hints.platform !== "Android") return null
  try {
    const { model, fullVersionList } = await hints.getHighEntropyValues(["model", "fullVersionList"])
    return measuredProfiles.find(profile => profile.model === model && fullVersionList?.some(
      ({ brand, version }) => brand === "Google Chrome" && version === profile.version,
    ))?.width ?? null
  } catch {
    return null
  }
}

function matchesMeasuredViewport(root: HTMLElement, width: number): boolean {
  const viewport = window.visualViewport
  return root.isConnected && !document.hidden && document.fullscreenElement?.contains(root) === true
    && !root.hasAttribute("data-reduce-motion") && !root.hasAttribute("data-strand-rotation-disabled")
    && window.innerWidth === width && window.innerHeight === height && window.devicePixelRatio === dpr
    && viewport?.scale === 1 && viewport.offsetLeft === 0 && viewport.offsetTop === 0
    && viewport.width === width && viewport.height === height
}

function matchesMeasuredBounds(bounds: DOMRectReadOnly, width: number): boolean {
  return Math.abs(bounds.left) < boundsTolerance && Math.abs(bounds.top) < boundsTolerance
    && Math.abs(bounds.width - width) < boundsTolerance && Math.abs(bounds.height - height) < boundsTolerance
}

function sameBounds(a: DOMRectReadOnly, b: DOMRectReadOnly): boolean {
  return a.x === b.x && a.y === b.y && a.width === b.width && a.height === b.height
}

type AxisPair = [x: number, y: number]

function cssPair(value: string): AxisPair {
  const [x, y] = value.trim().split(/ +/).map(part => parseFloat(part))
  if (x === undefined || y === undefined || !Number.isFinite(x) || !Number.isFinite(y)) {
    throw new Error("Unsupported DNA coordinates")
  }
  return [x, y]
}

function overrideStyle(element: HTMLElement, property: string, value: string): () => void {
  const previous = element.style.getPropertyValue(property)
  const priority = element.style.getPropertyPriority(property)
  element.style.setProperty(property, value, "important")
  return () => {
    // A newer owner can replace the declaration before the Canvas hands back to CSS.
    if (element.style.getPropertyValue(property) !== value
      || element.style.getPropertyPriority(property) !== "important") return
    if (previous) element.style.setProperty(property, previous, priority)
    else element.style.removeProperty(property)
  }
}

type AnimationSnapshot = {
  target: HTMLElement
  animation: CSSAnimation
  time: number
  timing: DnaSurfaceTiming
}

/** Index the subtree in one style flush before writing any animation time. */
function indexAnimations(composition: HTMLElement) {
  const byTarget = new Map<Element, Animation[]>()
  for (const animation of composition.getAnimations({ subtree: true })) {
    const effect = animation.effect
    if (!(effect instanceof KeyframeEffect) || !(effect.target instanceof Element)) continue
    const existing = byTarget.get(effect.target)
    if (existing) existing.push(animation)
    else byTarget.set(effect.target, [animation])
  }
  return byTarget
}

/** Snapshot only the authored, running CSS animation that controls this element. */
function readAnimation(
  target: HTMLElement,
  expectedDuration: number,
  direction: DnaSurfaceTiming["direction"],
  animations: readonly Animation[] = [],
): AnimationSnapshot | null {
  const [animation] = animations
  if (animations.length !== 1 || !(animation instanceof CSSAnimation)
    || animation.playState !== "running" || animation.playbackRate !== 1) return null

  const time = animation.currentTime
  const timing = animation.effect?.getTiming()
  if (!timing || typeof time !== "number" || !Number.isFinite(time)
    || typeof timing.duration !== "number" || !Number.isFinite(timing.duration)
    || Math.abs(timing.duration - expectedDuration) > 0.01 || timing.direction !== direction
    || timing.iterations !== Infinity || timing.iterationStart !== 0
    || typeof timing.delay !== "number" || !Number.isFinite(timing.delay)) return null

  return { target, animation, time, timing: { duration: timing.duration, direction, delay: timing.delay } }
}

type SceneSnapshot = {
  layout: DnaSurfaceLayout
  paints: DnaSurfacePaint[]
  animations: AnimationSnapshot[]
}

function captureScene(
  root: HTMLElement,
  scene: HTMLElement,
  composition: HTMLElement,
  bounds: DOMRectReadOnly,
): SceneSnapshot | null {
  const strands = [...composition.children]
  if (strands.length !== strandsExpected || typeof CSSAnimation !== "function"
    || getComputedStyle(scene).visibility !== "visible") return null

  const start = performance.now()
  const indexed = indexAnimations(composition)
  const rotation = readAnimation(composition, rotationDuration, "normal", indexed.get(composition))
  if (!rotation) return null

  const animations = [rotation]
  const paints: DnaSurfacePaint[] = []
  const elements: {
    element: HTMLElement
    side: "start" | "end" | null
    strandOffset: number
    timing: DnaSurfaceTiming
  }[] = []
  for (const strand of strands) {
    if (!(strand instanceof HTMLElement) || strand.childElementCount !== 3) return null
    const translate = getComputedStyle(strand).translate
    const strandOffset = translate === "none" ? 0 : cssPair(translate)[1]
    const sides = [null, "start", "end"] as const
    for (const [index, side] of sides.entries()) {
      const element = strand.children.item(index)
      if (!(element instanceof HTMLElement) || element.textContent?.trim()
        || element.hasAttribute("data-base") !== (side !== null)
        || element.getAttribute("data-side") !== side) return null
      const clock = readAnimation(element, nodeDuration, side === "end" ? "reverse" : "normal", indexed.get(element))
      if (!clock) return null
      const style = getComputedStyle(element)
      const stroke = parseFloat(style.borderTopWidth)
      if (!Number.isFinite(stroke) || stroke < 0 || stroke > 2) return null
      animations.push(clock)
      paints.push({ fill: style.backgroundColor, border: style.borderTopColor, stroke })
      elements.push({ element, side, strandOffset, timing: clock.timing })
    }
  }

  const rootStyle = getComputedStyle(root)
  const sceneStyle = getComputedStyle(scene)
  const [sceneOriginX, sceneOriginY] = cssPair(sceneStyle.transformOrigin)
  const [rotationOriginX, rotationOriginY] = cssPair(getComputedStyle(composition).transformOrigin)
  const matrix = new DOMMatrix(sceneStyle.transform)
  const perspective = {
    distance: parseFloat(rootStyle.perspective),
    origin: cssPair(rootStyle.perspectiveOrigin),
  }
  const angle = parseFloat(rootStyle.getPropertyValue("--ml-dna-strand-angle"))
  if (!matrix.is2D || matrix.b !== 0 || matrix.c !== 0
    || matrix.a <= 0 || matrix.d <= 0 || !Number.isFinite(angle)
    || !Number.isFinite(perspective.distance) || perspective.distance <= 1) return null

  const restoreStyles: (() => void)[] = []
  const liveAnimations: AnimationSnapshot[] = []
  const force = (element: HTMLElement, property: string, value: string) => {
    restoreStyles.push(overrideStyle(element, property, value))
  }
  const position = (element: HTMLElement) => {
    const rect = element.getBoundingClientRect()
    return { x: rect.x - bounds.x, y: rect.y - bounds.y, width: rect.width, height: rect.height }
  }

  let layout: DnaSurfaceLayout
  try {
    // Flatten only the authored transform and animation declarations during this synchronous read.
    force(root, "perspective", "none")
    force(scene, "transform", "none")
    force(composition, "rotate", "none")
    force(composition, "animation-name", "none")
    for (const strand of strands) force(strand as HTMLElement, "translate", "none")
    for (const { element, side } of elements) {
      force(element, "animation-name", "none")
      force(element, "transform", side === null ? "translate(-50%, -50%)" : "none")
      if (side !== null) force(element, "translate", "none")
    }

    const sceneBox = position(scene)
    const rotationBox = position(composition)
    const nodes = elements.map(({ element, side, strandOffset, timing }): DnaSurfaceNode => {
      const box = position(element)
      return side === null
        ? { kind: "connector", box, strandOffset, timing, side }
        : { kind: "node", box, strandOffset, timing, side }
    })
    layout = {
      angle,
      perspective,
      scene: {
        width: sceneBox.width,
        scaleX: matrix.a,
        scaleY: matrix.d,
        translateX: matrix.e,
        translateY: matrix.f,
        transformOrigin: [sceneBox.x + sceneOriginX, sceneBox.y + sceneOriginY],
      },
      composition: {
        origin: [rotationBox.x + rotationOriginX, rotationBox.y + rotationOriginY],
        timing: rotation.timing,
      },
      nodes,
    }
  } finally {
    for (const restore of restoreStyles.reverse()) restore()
    // Removing animation names may create new CSSAnimation objects. Keep each original time,
    // including the independently phased nodes, even when this measurement fails.
    const restored = indexAnimations(composition)
    const reads = animations.map(before => ({
      before,
      after: readAnimation(before.target, before.timing.duration, before.timing.direction, restored.get(before.target)),
    }))
    const elapsed = performance.now() - start
    for (const { before, after } of reads) {
      if (!after || after.animation.animationName !== before.animation.animationName) continue
      try {
        const time = before.time + elapsed
        after.animation.currentTime = time
        liveAnimations.push({ ...before, animation: after.animation, time })
      } catch {
        // The element can have stopped animating. Do not restart its CSS effect.
      }
    }
  }

  if (liveAnimations.length !== animations.length || !layout.scene.width
    || layout.nodes.some(({ box }) => box.width <= 0 || box.height <= 0)) return null

  return { layout, paints, animations: liveAnimations }
}

type ActiveSurface = {
  bounds: DOMRectReadOnly
  stop(afterReactCommit?: boolean): void
}

function startSurface(root: HTMLElement, scene: HTMLElement, composition: HTMLElement,
  bounds: DOMRectReadOnly, viewportWidth: number, onStop: () => void,
): ActiveSurface | null {
  const snapshot = captureScene(root, scene, composition, bounds)
  if (!snapshot) return null

  const canvas = document.createElement("canvas")
  canvas.width = Math.round(bounds.width * dpr)
  canvas.height = Math.round(bounds.height * dpr)
  canvas.style.cssText = "position:absolute;inset:0;width:100%;height:100%;pointer-events:none;visibility:hidden"
  canvas.setAttribute("aria-hidden", "true")
  const [rotationClock, ...nodeClocks] = snapshot.animations
  if (!rotationClock) return null
  // The painter uses the rotation's elapsed clock. Translate any independent CSS clock
  // phase into the corresponding node's delay before handing the layer over.
  const nodes = snapshot.layout.nodes.map((node, index): DnaSurfaceNode => {
    const clock = nodeClocks[index]
    const offset = clock ? clock.time - rotationClock.time : 0
    return offset === 0 ? node : { ...node, timing: { ...node.timing, delay: node.timing.delay - offset } }
  })
  const layout = { ...snapshot.layout, nodes }
  const createdPainter = createDnaSurfacePainter(canvas, layout, snapshot.paints, bounds, dpr)
  if (!createdPainter) return null
  const painter = createdPainter

  const start = performance.now()
  const frozen: { animation: CSSAnimation; time: number }[] = []
  let restoreVisibility: (() => void) | undefined
  let frameId = 0
  let stopped = false
  const elapsedAt = (timestamp: number) => Math.max(0, timestamp - start)

  function restoreCssAnimations(): void {
    const motionAllowed = root.isConnected && root.contains(composition) && !root.hasAttribute("data-reduce-motion")
    const rotationDisabled = root.hasAttribute("data-strand-rotation-disabled")
    const elapsed = elapsedAt(performance.now())
    for (const { animation, time } of frozen) {
      try {
        if (animation.playState !== "paused") continue
        if (!motionAllowed || (rotationDisabled && animation === rotationClock.animation)) {
          animation.cancel()
        } else {
          animation.currentTime = time + elapsed
          animation.play()
        }
      } catch {
        // A superseded CSS track can disappear during handback.
      }
    }
  }

  function stop(afterReactCommit = false): void {
    if (stopped) return
    stopped = true
    cancelAnimationFrame(frameId)
    canvas.remove()
    try {
      painter.release()
    } finally {
      restoreVisibility?.()
      // React cleanup can precede the final DOM mutation. In Chrome 119, playing
      // these old tracks before Motion Off's CSS takes effect keeps them running.
      if (afterReactCommit) queueMicrotask(restoreCssAnimations)
      else restoreCssAnimations()
      onStop()
    }
  }

  try {
    const clocks = snapshot.animations.map(({ animation }) => ({
      animation, time: animation.currentTime, running: animation.playState === "running",
    }))
    for (const { animation, time, running } of clocks) {
      if (typeof time !== "number" || !Number.isFinite(time) || !running) {
        stop()
        return null
      }
      animation.pause()
      frozen.push({ animation, time })
    }
    for (const { animation, time } of frozen) animation.currentTime = time
    const rotation = frozen[0]
    if (!rotation || !painter.paint(rotation.time)) {
      stop()
      return null
    }
    root.prepend(canvas)
    restoreVisibility = overrideStyle(scene, "visibility", "hidden")
    canvas.style.visibility = "visible"

    const initialPhase = rotation.time
    function frame(timestamp: number): void {
      if (!matchesMeasuredViewport(root, viewportWidth) || !painter.paint(initialPhase + elapsedAt(timestamp))) {
        stop()
        return
      }
      frameId = requestAnimationFrame(frame)
    }
    frameId = requestAnimationFrame(frame)
  } catch {
    stop()
    return null
  }

  return { bounds, stop }
}

/**
 * Use the Clock's stock no-letter Canvas layer for the measured Moto X and Note 8 browsers.
 * The caller supplies eligibility from the canonical ordinary Clock host and stock DNA options.
 * A settings edit, Motion Off, unsupported viewport, or failed draw exposes authored CSS again.
 */
export function useStockDnaSurface(compositionRef: RefObject<HTMLElement | null>, enabled: boolean): void {
  useLayoutEffect(() => {
    if (!enabled || window.top !== window || window.location.pathname !== "/clock"
      || typeof ResizeObserver !== "function") return
    const composition = compositionRef.current
    const scene = composition?.parentElement
    const root = scene?.parentElement
    if (!composition || !scene || !root) return

    let active: ActiveSurface | null = null
    let viewportWidth: number | null = null
    let attempted = false
    let disposed = false

    function reconcile(): void {
      if (disposed || viewportWidth === null || !root || !composition || !scene) return
      if (!matchesMeasuredViewport(root, viewportWidth)) {
        active?.stop()
        attempted = false
        return
      }
      const bounds = root.getBoundingClientRect()
      if (active && !sameBounds(bounds, active.bounds)) {
        active.stop()
        return
      }
      if (attempted || !matchesMeasuredBounds(bounds, viewportWidth)) return

      attempted = true
      try {
        active = startSurface(root, scene, composition, bounds, viewportWidth, () => { active = null })
      } catch {
        // Keep CSS for this visit if geometry could not be reproduced safely.
      }
    }

    function clearVisit(): void {
      active?.stop()
      attempted = false
    }

    const viewport = window.visualViewport
    const observer = new ResizeObserver(reconcile)
    observer.observe(root)
    document.addEventListener("fullscreenchange", reconcile)
    document.addEventListener("visibilitychange", reconcile)
    window.addEventListener("resize", reconcile)
    window.addEventListener("pagehide", clearVisit)
    window.addEventListener("pageshow", reconcile)
    viewport?.addEventListener("resize", reconcile)
    viewport?.addEventListener("scroll", reconcile)
    void getMeasuredViewportWidth().then(width => {
      viewportWidth = width
      reconcile()
    })

    return () => {
      disposed = true
      observer.disconnect()
      document.removeEventListener("fullscreenchange", reconcile)
      document.removeEventListener("visibilitychange", reconcile)
      window.removeEventListener("resize", reconcile)
      window.removeEventListener("pagehide", clearVisit)
      window.removeEventListener("pageshow", reconcile)
      viewport?.removeEventListener("resize", reconcile)
      viewport?.removeEventListener("scroll", reconcile)
      active?.stop(true)
    }
  }, [compositionRef, enabled])
}
