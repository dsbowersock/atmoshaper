const compactWidth = 1015
const compactHeight = 494

/** Keep the full-resolution particle strokes and composite only their two compact glow passes. */
export function createNote8OrbitsGlow(canvas: HTMLCanvasElement, destination: CanvasRenderingContext2D) {
  const surface = () => {
    const layer = canvas.ownerDocument.createElement("canvas")
    layer.width = compactWidth
    layer.height = compactHeight
    return layer.getContext("2d", { alpha: true, colorSpace: "srgb" })
  }
  const samples = surface()
  const halo = surface()
  const combined = surface()
  if (!samples || !halo || !combined) return null

  function replacePixels(target: CanvasRenderingContext2D, source: HTMLCanvasElement) {
    target.save()
    target.globalCompositeOperation = "copy"
    target.drawImage(source, 0, 0, compactWidth, compactHeight)
    target.restore()
  }

  function addGlow(target: CanvasRenderingContext2D, source: HTMLCanvasElement, filter: string) {
    target.save()
    target.globalCompositeOperation = "lighter"
    target.filter = filter
    target.drawImage(source, 0, 0)
    target.restore()
  }

  return () => {
    if (samples.isContextLost?.() || halo.isContextLost?.() || combined.isContextLost?.()) return false
    replacePixels(samples, canvas)
    halo.clearRect(0, 0, compactWidth, compactHeight)
    addGlow(halo, samples.canvas, "blur(6.4px) brightness(190%)")
    replacePixels(combined, samples.canvas)
    addGlow(combined, halo.canvas, "none")
    addGlow(halo, combined.canvas, "blur(3.2px) brightness(180%)")
    destination.save()
    destination.globalCompositeOperation = "lighter"
    destination.drawImage(halo.canvas, 0, 0, canvas.width, canvas.height)
    destination.restore()
    return true
  }
}
