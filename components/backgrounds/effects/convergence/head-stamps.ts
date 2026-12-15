const ratio = 2
const subpixels = 4
const bloomLimit = 5 * 1024 * 1024

/** Cache the shadow alone at the measured subpixel phases. The authored
 * signal core is drawn separately at its original position and alpha. */
export function createConvergenceHeadStamps(document: Document) {
  const images = new Map<string, HTMLCanvasElement>()
  let bytes = 0
  return {
    paint(context: CanvasRenderingContext2D, x: number, y: number, color: string, blur: number, radius: number, alpha: number) {
      const px = Math.round(x * ratio * subpixels) / subpixels
      const py = Math.round(y * ratio * subpixels) / subpixels
      const left = Math.floor(px)
      const top = Math.floor(py)
      const dx = px - left
      const dy = py - top
      const radiusInPixels = radius * ratio
      const pad = Math.ceil(blur * 1.65 + radiusInPixels + 4)
      const width = pad * 2 + 2
      const key = [color, dx, dy, blur, radiusInPixels, alpha].join("|")
      let bitmap = images.get(key)
      if (!bitmap) {
        const allocation = width * width * 4
        if (bytes + allocation > bloomLimit) return false
        const next = document.createElement("canvas")
        next.width = next.height = width
        const stamp = next.getContext("2d")
        if (!stamp) return false
        // Offset the fill beyond the tile so only its native shadow lands here.
        const outside = width + 16
        stamp.shadowOffsetX = outside
        stamp.shadowColor = stamp.fillStyle = color
        stamp.shadowBlur = blur
        stamp.globalAlpha = alpha
        stamp.globalCompositeOperation = "lighter"
        stamp.beginPath()
        stamp.arc(pad + dx - outside, pad + dy, radiusInPixels, 0, Math.PI * 2)
        stamp.fill()
        bitmap = next
        images.set(key, bitmap)
        bytes += allocation
      }
      context.shadowBlur = 0
      context.globalAlpha = 1
      context.drawImage(bitmap, (left - pad) / ratio, (top - pad) / ratio, width / ratio, width / ratio)
      return true
    },
    release() {
      for (const bitmap of images.values()) bitmap.width = bitmap.height = 1
      images.clear()
      bytes = 0
    },
  }
}
