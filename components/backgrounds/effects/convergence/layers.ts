type Layer = {
  canvas: HTMLCanvasElement
  context: CanvasRenderingContext2D
}

/**
 * Keeps the last complete image in front while the next one is painted on
 * another opaque surface. Switching stacking order avoids a full-size blit
 * in the presentation callback.
 */
export function createConvergenceLayers(primary: Layer) {
  const canvas = primary.canvas
  const parent = canvas.parentElement
  if (!parent) return
  const second = canvas.ownerDocument.createElement("canvas")
  second.setAttribute("aria-hidden", "true")
  second.className = canvas.className
  second.style.cssText = "position:absolute;inset:0;pointer-events:none;will-change:opacity"
  second.width = canvas.width
  second.height = canvas.height
  second.style.width = canvas.style.width
  second.style.height = canvas.style.height
  const context = second.getContext("2d", { alpha: false })
  if (!context) return
  const alternate = { canvas: second, context }
  const originalZIndex = canvas.style.zIndex
  const originalWillChange = canvas.style.willChange
  canvas.style.willChange = "opacity"
  canvas.style.zIndex = "1"
  second.style.zIndex = "0"
  parent.insertBefore(second, canvas.nextSibling)
  let visible = primary
  let prepared: Layer | undefined
  let alternatePainted = false

  // A restored Canvas context is usable again, but its retained pixels are gone.
  function invalidateAlternate() {
    alternatePainted = false
    if (prepared === alternate) prepared = undefined
  }
  second.addEventListener("contextlost", invalidateAlternate)
  second.addEventListener("contextrestored", invalidateAlternate)

  return {
    /** Start painting a new frame without modifying the visible backing. */
    prepare(paint: (context: CanvasRenderingContext2D) => boolean) {
      const target = visible === primary ? alternate : primary
      const complete = paint(target.context)
      if (target === alternate) alternatePainted = complete
      prepared = complete ? target : undefined
      return complete
    },
    /** Publish the most recent complete preparation, if there is one. */
    present() {
      if (!prepared || !second.isConnected) return false
      // Preparation and presentation run in separate callbacks. The pending
      // context may be lost in between while the last painted layer survives.
      if (prepared.context.isContextLost?.()) {
        prepared = undefined
        return false
      }
      prepared.canvas.style.zIndex = "1"
      visible.canvas.style.zIndex = "0"
      visible = prepared
      prepared = undefined
      return true
    },
    /** Preserve the last displayed phase on pause. Resize and unmount can discard it. */
    dispose(retainFrame: boolean) {
      prepared = undefined
      let result: "copied" | "released" | "repaint" = "released"
      if (retainFrame && visible === alternate) {
        // The primary holds an older frame when the visible backing has lost its pixels.
        result = "repaint"
        if (alternatePainted && !alternate.context.isContextLost?.()
          && canvas.width === second.width && canvas.height === second.height) {
          // Leave the last painted image in front while the primary backing recovers.
          if (primary.context.isContextLost?.()) return "retained"
          primary.context.drawImage(second, 0, 0)
          result = "copied"
        }
      }
      visible = primary
      canvas.style.zIndex = originalZIndex
      canvas.style.willChange = originalWillChange
      second.removeEventListener("contextlost", invalidateAlternate)
      second.removeEventListener("contextrestored", invalidateAlternate)
      second.remove()
      second.width = 1
      second.height = 1
      return result
    },
  }
}
