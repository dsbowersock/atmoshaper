export type CellCoverage = "minimum" | "product"

const side = 7
const marker = {
  black: [0, 0], white: [2, 2], corner: [4, 4],
  edgeX: [5, 4], edgeY: [4, 5], center: [5, 5],
} as const

/** Read the sentinel's backing-pixel values through a detached WebGL texture.
 * Canvas2D getImageData is deliberately absent because it can change the
 * visible canvas backend that this one-time measurement is meant to observe. */
async function snapshotCoverage(source: HTMLCanvasElement): Promise<CellCoverage | undefined> {
  // Request the source snapshot before creating the probe WebGL context.
  // The caller repaints Canvas before the snapshot promise resolves.
  const image = await createImageBitmap(source, 0, 0, side, side, {
    imageOrientation: "from-image", premultiplyAlpha: "none", colorSpaceConversion: "none",
  })
  let scratch: HTMLCanvasElement | undefined
  let gl: WebGLRenderingContext | null = null
  let texture: WebGLTexture | null = null
  let framebuffer: WebGLFramebuffer | null = null
  try {
    scratch = document.createElement("canvas")
    scratch.width = scratch.height = side
    gl = scratch.getContext("webgl", { alpha: false, antialias: false, depth: false, stencil: false })
    if (!gl) return
    texture = gl.createTexture()
    framebuffer = gl.createFramebuffer()
    if (!texture || !framebuffer) return
    if (gl.isContextLost() || image.width !== side || image.height !== side) return
    gl.bindTexture(gl.TEXTURE_2D, texture)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE)
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, image)
    gl.bindFramebuffer(gl.FRAMEBUFFER, framebuffer)
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, texture, 0)
    if (gl.checkFramebufferStatus(gl.FRAMEBUFFER) !== gl.FRAMEBUFFER_COMPLETE) return
    const pixels = new Uint8Array(side * side * 4)
    gl.readPixels(0, 0, side, side, gl.RGBA, gl.UNSIGNED_BYTE, pixels)
    if (gl.getError() !== gl.NO_ERROR || gl.isContextLost()) return

    const values = Object.fromEntries(Object.entries(marker).map(([name, [x, y]]) => {
      const offset = (y * side + x) * 4
      const [red, green, blue, alpha] = pixels.subarray(offset, offset + 4)
      return [name, alpha === 255 && red === green && red === blue ? red : NaN]
    }))
    if (Object.values(values).some(value => !Number.isFinite(value))) return
    const range = values.white - values.black
    if (range < 120) return
    const normalize = (value: number) => (value - values.black) / range
    if (Math.abs(normalize(values.center) - .5) > .065
      || Math.abs(normalize(values.edgeX) - .25) > .05
      || Math.abs(normalize(values.edgeY) - .25) > .05) return
    const corner = normalize(values.corner)
    if (Math.abs(corner - .25) <= .04) return "minimum"
    if (Math.abs(corner - .125) <= .04) return "product"
  } finally {
    image.close()
    if (texture) gl?.deleteTexture(texture)
    if (framebuffer) gl?.deleteFramebuffer(framebuffer)
    if (scratch) scratch.width = scratch.height = 1
  }
}

/** Verify the actual Canvas during an already scheduled authored frame. The
 * original frame restores the small sentinel in the same task, before we wait
 * for the snapshot. Callers discard results after backing or context changes. */
export function measureCellCoverage(
  context: CanvasRenderingContext2D,
  pixelWidth: number,
  pixelHeight: number,
  paintAuthored: () => void,
): Promise<CellCoverage | undefined> {
  const source = context.canvas
  if (typeof createImageBitmap !== "function" || source.width < side || source.height < side) {
    paintAuthored()
    return Promise.resolve(undefined)
  }

  let measurement = Promise.resolve<CellCoverage | undefined>(undefined)
  context.save()
  try {
    context.setTransform(1, 0, 0, 1, 0, 0)
    const crop = new Path2D()
    crop.rect(0, 0, side, side)
    context.clip(crop)
    context.setTransform(1.5, 0, 0, 1.5, 0, 0)
    context.fillStyle = "#000"
    context.fillRect(0, 0, side, side)
    context.fillStyle = "#fff"
    context.fillRect(1, 1, 1, 1)
    context.fillStyle = "rgba(255,255,255,.5)"
    context.fillRect(3, 3, pixelWidth, pixelHeight)
    measurement = snapshotCoverage(source).catch(() => undefined)
  } catch {
    // An unexpected canvas implementation stays on the authored path.
  } finally {
    context.restore()
    paintAuthored()
  }
  return measurement
}
