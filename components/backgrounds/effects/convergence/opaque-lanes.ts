/** Optional cache for the measured 1692 × 824 stock geometry. */
export function createOpaqueConvergenceLaneTail(canvas: HTMLCanvasElement, curveFraction: number) {
  const cssRatio = 2
  const split = Math.ceil(canvas.width * curveFraction) + 32
  const top = canvas.height / 2 - 48
  const height = 96
  const width = canvas.width - split
  const tail = canvas.ownerDocument.createElement("canvas")
  tail.width = width
  tail.height = height
  const stored = tail.getContext("2d", { alpha: false, colorSpace: "srgb" })
  if (!stored || stored.isContextLost?.()) return
  let primed = false
  let unavailable = false

  return {
    /**
     * Capture the phase-invariant tail from the real renderer on its first
     * frame. In later frames, draw the moving lanes within a clip and restore
     * the cached rectangle. The caller has already painted the opaque base.
     */
    paint(target: CanvasRenderingContext2D, draw: () => void) {
      if (unavailable || stored.isContextLost?.() || target.isContextLost?.()) return false
      if (!primed) {
        draw()
        try {
          stored.drawImage(target.canvas, split, top, width, height, 0, 0, width, height)
          primed = true
        } catch {
          unavailable = true
        }
        return true
      }
      target.save()
      try {
        target.beginPath()
        target.rect(0, 0, split / cssRatio, target.canvas.height / cssRatio)
        target.clip()
        draw()
      } finally {
        target.restore()
      }
      target.drawImage(tail, 0, 0, width, height,
        split / cssRatio, top / cssRatio, width / cssRatio, height / cssRatio)
      return true
    },
    release() {
      unavailable = true
      tail.width = 1
      tail.height = 1
    },
  }
}
