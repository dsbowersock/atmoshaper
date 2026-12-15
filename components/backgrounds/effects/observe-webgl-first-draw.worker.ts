// Keep GPU synchronization for the reduced bitmap off the UI thread.
globalThis.addEventListener("message", (event: MessageEvent<{ bitmap: ImageBitmap; minimumChannel: number; minimumAlpha: number; minimumPixels: number }>) => {
  const { bitmap, minimumChannel, minimumAlpha, minimumPixels } = event.data
  let visible = false
  try {
    const canvas = new OffscreenCanvas(bitmap.width, bitmap.height)
    const reader = canvas.getContext("2d", { willReadFrequently: true })
    // A missing reader must trigger the worker error handler and renderer fallback.
    if (!reader) throw new Error("Bitmap reader is unavailable")
    reader.drawImage(bitmap, 0, 0)
    visible = hasVisibleFrame(reader.getImageData(0, 0, bitmap.width, bitmap.height).data, minimumChannel, minimumAlpha, minimumPixels)
  } finally {
    bitmap.close()
  }
  globalThis.postMessage(visible)
})

/** Clears with no variation or visible color cannot confirm the visual. */
function hasVisibleFrame(pixels: Uint8ClampedArray, minimumChannel: number, minimumAlpha: number, minimumPixels: number) {
  let visible = 0
  let varied = false
  for (let index = 0; index < pixels.length; index += 4) {
    const red = pixels[index]
    const green = pixels[index + 1]
    const blue = pixels[index + 2]
    const alpha = pixels[index + 3]
    if (alpha >= minimumAlpha && Math.max(red, green, blue) * alpha >= minimumChannel * 255) visible++
    varied ||= red !== pixels[0] || green !== pixels[1] || blue !== pixels[2] || alpha !== pixels[3]
    if (visible >= minimumPixels && varied) return true
  }
  return false
}
