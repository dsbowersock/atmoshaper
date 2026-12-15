import {
  compactTrailTileSize,
  createConvergenceTrailStencil,
  trailShadowInset,
  trailTileHeight,
  trailTileWidth,
} from "./stencil"

export type ConvergenceTrailSegment = {
  start: { x: number; y: number }
  end: { x: number; y: number }
  color: string
  alpha: number
}

const backingScale = 2
const columns = 8
const rows = 5
const limit = 36
const rgbaLittleEndian = new Uint8Array(new Uint32Array([1]).buffer)[0] === 1

/**
 * The measured alternate palette uses 12 signals and three trail segments
 * each. Validate every segment before compositing to the Clock canvas so an
 * unusual shape or unavailable atlas can use the authored strokes safely.
 */
export function createConvergenceTrailAtlas(canvas: HTMLCanvasElement) {
  if (!rgbaLittleEndian || canvas.width !== 1692 || canvas.height !== 824) return
  const canvases: HTMLCanvasElement[] = []
  const allocate = (width: number, height: number, willReadFrequently = false) => {
    const layer = canvas.ownerDocument.createElement("canvas")
    canvases.push(layer)
    layer.width = width
    layer.height = height
    return layer.getContext("2d", { alpha: true, willReadFrequently })
  }
  function releaseCanvases() {
    for (const layer of canvases) {
      layer.width = 1
      layer.height = 1
    }
  }

  const core = allocate(canvas.width, canvas.height)
  const source = allocate(trailTileWidth * columns, trailTileHeight * rows, true)
  const shadow = allocate(compactTrailTileSize * columns, compactTrailTileSize * rows, true)
  if (!core || !source || !shadow) {
    releaseCanvases()
    return
  }

  const layers = [core, source, shadow]
  let image: ImageData
  try {
    image = shadow.createImageData(shadow.canvas.width, shadow.canvas.height)
  } catch {
    releaseCanvases()
    return
  }
  const packed = new Uint32Array(image.data.buffer, image.data.byteOffset, image.data.byteLength / 4)
  const filter = createConvergenceTrailStencil()
  const colors = new Map<string, number>()

  function clear(context: CanvasRenderingContext2D) {
    context.clearRect(0, 0, context.canvas.width, context.canvas.height)
  }

  function stroke(context: CanvasRenderingContext2D, segment: ConvergenceTrailSegment, x: number, y: number) {
    context.globalCompositeOperation = "lighter"
    context.lineWidth = 4.08
    context.lineCap = "round"
    context.lineJoin = "round"
    context.strokeStyle = segment.color
    context.globalAlpha = segment.alpha
    context.beginPath()
    context.moveTo(segment.start.x * backingScale + x, segment.start.y * backingScale + y)
    context.lineTo(segment.end.x * backingScale + x, segment.end.y * backingScale + y)
    context.stroke()
  }

  function plan(segment: ConvergenceTrailSegment, index: number) {
    const { start, end, color, alpha } = segment
    if (![start.x, start.y, end.x, end.y, alpha].every(Number.isFinite) || !/^#[0-9a-f]{6}$/i.test(color)) return
    const left = Math.floor(Math.min(start.x, end.x) * backingScale) - 7
    const top = Math.floor(Math.min(start.y, end.y) * backingScale) - 7
    if (left + trailTileWidth < Math.max(start.x, end.x) * backingScale + 3
      || top + trailTileHeight < Math.max(start.y, end.y) * backingScale + 3) return

    let rgb = colors.get(color)
    if (rgb === undefined) {
      const raw = Number.parseInt(color.slice(1), 16)
      rgb = ((raw & 255) << 16) | (raw & 0xff00) | (raw >>> 16)
      colors.set(color, rgb)
    }
    const column = index % columns
    const row = Math.floor(index / columns)
    return {
      segment, left, top, color: rgb,
      sourceLeft: column * trailTileWidth, sourceTop: row * trailTileHeight,
      atlasLeft: column * compactTrailTileSize, atlasTop: row * compactTrailTileSize,
    }
  }

  return {
    paint(target: CanvasRenderingContext2D, segments: ConvergenceTrailSegment[]) {
      if (!segments.length || segments.length > limit || layers.some(layer => layer.isContextLost?.())) return false
      const work = []
      for (const [index, item] of segments.entries()) {
        const entry = plan(item, index)
        if (!entry) return false
        work.push(entry)
      }
      clear(core)
      clear(source)
      for (const entry of work) {
        stroke(core, entry.segment, 0, 0)
        stroke(source, entry.segment, entry.sourceLeft - entry.left, entry.sourceTop - entry.top)
      }
      let sourceAlpha: ImageData
      try {
        sourceAlpha = source.getImageData(0, 0, source.canvas.width, source.canvas.height)
      } catch {
        // Nothing has touched the destination. The caller can draw the authored trails.
        return false
      }
      packed.fill(0)
      const bodies = []
      for (const entry of work) {
        const body = filter(
          { rgba: sourceAlpha.data, stride: sourceAlpha.width, left: entry.sourceLeft, top: entry.sourceTop },
          { rgba: packed, stride: image.width, left: entry.atlasLeft, top: entry.atlasTop, color: entry.color },
        )
        if (!body) return false
        bodies.push(body)
      }
      shadow.putImageData(image, 0, 0)
      target.save()
      try {
        target.setTransform(1, 0, 0, 1, 0, 0)
        target.globalAlpha = 1
        target.shadowBlur = 0
        target.globalCompositeOperation = "lighter"
        target.drawImage(core.canvas, 0, 0)
        for (const [index, entry] of work.entries()) {
          const { x, y, width, height } = bodies[index]
          if (!width) continue
          target.drawImage(shadow.canvas, entry.atlasLeft, entry.atlasTop, width, height,
            entry.left - trailShadowInset + x, entry.top - trailShadowInset + y, width, height)
        }
      } finally {
        target.restore()
      }
      return true
    },
    release() {
      releaseCanvases()
      colors.clear()
    },
  }
}
