import { stockFirefliesFpsLimit } from "./fireflies-clock-cap"
import {
  defaultZoom,
  getStyleFromHsl,
  minimumSize,
  minStrokeWidth,
  zIndexFactorOffset,
  type Container,
  type IDelta,
  type Particle,
} from "@tsparticles/engine"

type CircleParticle = Particle & { circleRange?: { min: number; max: number } }

/** These plugin-owned option slots are deliberately opaque on the engine type. */
function stockAnimation(size: unknown, opacity: unknown): boolean {
  if (!size || typeof size !== "object" || !("value" in size) || !("animation" in size)
    || !opacity || typeof opacity !== "object" || !("animation" in opacity)) return false
  const sizeRange = size.value
  const sizeAnimation = size.animation
  const opacityAnimation = opacity.animation
  return !!sizeRange && typeof sizeRange === "object" && "min" in sizeRange && "max" in sizeRange
    && sizeRange.min === 1 && sizeRange.max === 2.8
    && !!sizeAnimation && typeof sizeAnimation === "object" && "enable" in sizeAnimation
    && sizeAnimation.enable === false
    && !!opacityAnimation && typeof opacityAnimation === "object" && "enable" in opacityAnimation
    && "speed" in opacityAnimation && opacityAnimation.enable === true && opacityAnimation.speed === 2.2
}

/**
 * Apply the proven stock-circle paint sequence to one installed Clock
 * container. The pinned engine still owns update order and the one backing.
 * Check the active page and geometry on each frame, including after a resize.
 */
export function attachStockFirefliesPainter(container: Container): () => void {
  const render = container.canvas.render
  const authoredFrame = render.drawParticles
  const authoredParticle = render.drawParticle
  const color = { h: 0, s: 0, l: 100 }
  const opaque = getStyleFromHsl(color, true, 1)
  let activeContext: OffscreenCanvasRenderingContext2D | undefined
  let lastParticle: Particle | undefined
  let framePainted = false
  let frameUsesFallback = false
  let raisedCap = false
  const measuredNote8Cap = 60

  function updateCap(eligibleFrame: boolean) {
    if (eligibleFrame && container.fpsLimit === stockFirefliesFpsLimit) {
      container.fpsLimit = measuredNote8Cap
      raisedCap = true
    } else if (!eligibleFrame) {
      if (raisedCap && container.fpsLimit === measuredNote8Cap) {
        container.fpsLimit = stockFirefliesFpsLimit
      }
      raisedCap = false
    }
  }
  const restoreCap = () => updateCap(false)

  function eligible(context: OffscreenCanvasRenderingContext2D) {
    const { domElement, renderCanvas } = container.canvas
    const host = domElement?.closest('[data-offline-background="massage-lab-sparkles"]')
    const options = container.actualOptions
    const settings = options.particles
    const drawer = container.shapeDrawers.get("circle")
    if (!host || !domElement?.isConnected || host.querySelectorAll("canvas").length !== 1
      || window.innerWidth !== 846 || window.innerHeight !== 412 || window.devicePixelRatio !== 3.5
      || domElement.offsetWidth !== 846 || domElement.offsetHeight !== 412
      || context.canvas !== renderCanvas || renderCanvas.width !== 2961 || renderCanvas.height !== 1442
      || !container.hdr || !CSS.supports("color", opaque) || context.isContextLost?.()
      || document.hidden || document.documentElement.hasAttribute("data-packaged-clock-motion-off")
      || !options.autoPlay || !options.clear || !options.detectRetina
      || !(container.fpsLimit === stockFirefliesFpsLimit || (raisedCap && container.fpsLimit === measuredNote8Cap))
      || settings.number.value !== 84 || !stockAnimation(settings.size, settings.opacity) || !settings.move.enable
      || typeof settings.move.speed === "number" || settings.move.speed.min !== 0.1 || settings.move.speed.max !== 2.2
      || !drawer || drawer.beforeDraw || drawer.afterDraw
      || container.plugins.some(plugin => plugin.particleFillColor || plugin.particleStrokeColor
        || plugin.drawParticleTransform || plugin.drawParticleSetup || plugin.drawParticleCleanup)
      || container.particleUpdaters.some(updater => updater.beforeDraw || updater.afterDraw
        || updater.getColorStyles || updater.getTransformValues)
      || context.globalAlpha !== 1 || context.globalCompositeOperation !== "source-over"
      || context.shadowBlur !== 0 || context.filter !== "none") return false

    return context.getTransform().isIdentity
  }

  function paintParticle(particle: CircleParticle, delta: IDelta) {
    const context = activeContext
    // A fallback at the end of a frame already leaves the authored style.
    lastParticle = undefined
    if (particle.spawning || particle.destroyed) {
      authoredParticle.call(render, particle, delta)
      return
    }
    if (!context || particle.effect
      || particle.shape !== "circle" || !particle.shapeClose || !particle.fillEnabled
      || (particle.strokeWidth ?? minStrokeWidth) !== minStrokeWidth
      || particle.circleRange?.min !== 0 || particle.circleRange.max !== Math.PI * 2) {
      frameUsesFallback = true
      authoredParticle.call(render, particle, delta)
      return
    }

    const fill = particle.getFillColor()
    const radius = particle.getRadius()
    const { x, y } = particle.getPosition()
    const transform = particle.getTransformData({})
    if (!fill || fill.h !== 0 || fill.s !== 0 || fill.l !== 100 || radius <= minimumSize
      || !Number.isFinite(x) || !Number.isFinite(y)
      || transform.a !== 1 || transform.b !== 0 || transform.c !== 0 || transform.d !== 1) {
      frameUsesFallback = true
      authoredParticle.call(render, particle, delta)
      return
    }

    const drawRadius = radius
      * (zIndexFactorOffset - particle.zIndexFactor) ** particle.options.zIndex.sizeRate
      * defaultZoom
    const { fillOpacity, opacity } = particle.getOpacity()
    const alpha = fillOpacity * opacity
    if (!(drawRadius > 0) || !Number.isFinite(drawRadius) || !Number.isFinite(alpha) || alpha < 0 || alpha > 1) {
      frameUsesFallback = true
      authoredParticle.call(render, particle, delta)
      return
    }

    context.setTransform(1, 0, 0, 1, x, y)
    try {
      context.fillStyle = opaque
      context.globalAlpha = alpha
      context.beginPath()
      context.arc(0, 0, drawRadius, 0, Math.PI * 2, false)
      context.closePath()
      context.fill()
      lastParticle = particle
      framePainted = true
    } finally {
      context.globalAlpha = 1
      context.resetTransform()
    }
  }

  function paintFrame(delta: IDelta) {
    framePainted = false
    frameUsesFallback = false
    activeContext = render.draw(context => eligible(context) ? context : undefined)
    try {
      authoredFrame.call(render, delta)
    } finally {
      // Preserve the original context styles for the next frame or a later
      // authored painter. The stock opt-in rejects draw plugins and updaters.
      if (activeContext && lastParticle) {
        const { fillOpacity, opacity, strokeOpacity } = lastParticle.getOpacity()
        const stroke = lastParticle.getStrokeColor()
        const fillStyle = getStyleFromHsl(color, true, fillOpacity * opacity)
        activeContext.fillStyle = fillStyle
        activeContext.strokeStyle = stroke ? getStyleFromHsl(stroke, true, strokeOpacity * opacity) : fillStyle
      }
      updateCap(framePainted && !frameUsesFallback)
      activeContext = undefined
      lastParticle = undefined
    }
  }

  render.drawParticle = paintParticle
  render.drawParticles = paintFrame
  window.addEventListener("resize", restoreCap)
  document.addEventListener("visibilitychange", restoreCap)
  return () => {
    window.removeEventListener("resize", restoreCap)
    document.removeEventListener("visibilitychange", restoreCap)
    restoreCap()
    if (render.drawParticle === paintParticle) render.drawParticle = authoredParticle
    if (render.drawParticles === paintFrame) render.drawParticles = authoredFrame
  }
}
