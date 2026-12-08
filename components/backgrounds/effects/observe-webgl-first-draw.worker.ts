// Keep GPU synchronization for the reduced bitmap off the UI thread.
globalThis.addEventListener("message", (event: MessageEvent<ImageBitmap>) => {
  const bitmap = event.data
  let visible = false
  try {
    const canvas = new OffscreenCanvas(bitmap.width, bitmap.height)
    const reader = canvas.getContext("2d", { willReadFrequently: true })
    if (reader) {
      reader.drawImage(bitmap, 0, 0)
      visible = hasVisibleFrame(reader.getImageData(0, 0, bitmap.width, bitmap.height).data)
    }
  } finally {
    bitmap.close()
  }
  globalThis.postMessage(visible)
})

/** Clears with no variation or visible color cannot confirm the visual. */
function hasVisibleFrame(pixels: Uint8ClampedArray) {
  let visible = false
  let varied = false
  for (let index = 0; index < pixels.length; index += 4) {
    const red = pixels[index]
    const green = pixels[index + 1]
    const blue = pixels[index + 2]
    const alpha = pixels[index + 3]
    visible ||= Math.max(red, green, blue) * alpha >= 255
    varied ||= red !== pixels[0] || green !== pixels[1] || blue !== pixels[2] || alpha !== pixels[3]
    if (visible && varied) return true
  }
  return false
}
