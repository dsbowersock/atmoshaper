/** One raster tile per height bucket keeps rounded edges, gradients and both
 * shadows out of the frame loop once those heights have been used. */
const TILE_BUDGET_BYTES = 24 * 1024 * 1024
const OUTER_SHADOW_SIGMA = 14
const INNER_SHADOW_SIGMA = 7
const BAR_OPACITY = 0.86

interface EqualizerCanvasOptions {
  colors: string[]
  gap: number
  blur: number
  minHeightRatio: number
  maxHeightRatio: number
}

type EqualizerFrameResult = "painted" | "use-dom" | "failed"

interface BarTile {
  canvas: HTMLCanvasElement
  context: CanvasRenderingContext2D
  height: number
}

/** Creates a Clock Canvas renderer if the engine can paint the authored bars.
 * The host can keep its DOM renderer when initialization or drawing fails. */
export function createEqualizerCanvasRenderer(canvas: HTMLCanvasElement) {
  const context = canvas.getContext("2d")
  const scratch = document.createElement("canvas")
  const paint = scratch.getContext("2d")
  if (!context || !paint || !("filter" in paint) || typeof Path2D === "undefined" || !("roundRect" in Path2D.prototype)) return null

  const display = context
  const scratchContext = paint
  const tiles = new Map<number, BarTile>()
  let width = 0
  let height = 0
  let layoutKey = ""

  return {
    resize(nextWidth: number, nextHeight: number) {
      if (nextWidth === width && nextHeight === height) return false
      width = nextWidth
      height = nextHeight
      canvas.width = Math.ceil(width)
      canvas.height = Math.ceil(height)
      tiles.clear()
      return true
    },
    release() {
      tiles.clear()
      scratch.width = scratch.height = 0
      canvas.width = canvas.height = 0
      width = height = 0
    },
    draw(heights: Float64Array, options: EqualizerCanvasOptions): EqualizerFrameResult {
      // An engine can lose the display, scratch or a tile backing store while painting.
      // Surface that as a failed frame so Clock can restore the authored DOM bars.
      try {
        return drawFrame(heights, options)
      } catch {
        return "failed"
      }
    },
  }

  function drawFrame(heights: Float64Array, { colors, gap, blur, minHeightRatio, maxHeightRatio }: EqualizerCanvasOptions): EqualizerFrameResult {
    if (!width || !height || display.isContextLost?.() || scratchContext.isContextLost?.()) return "failed"

    const padding = Math.min(48, Math.max(16, window.innerWidth * 0.03))
    const barWidth = Math.max(2, (width - 2 * padding - gap * (heights.length - 1)) / heights.length)
    const margin = Math.ceil(3 * Math.hypot(OUTER_SHADOW_SIGMA, blur))
    const tileWidth = Math.ceil(barWidth + margin * 2)
    const maxTileHeight = Math.ceil(height + margin * 2)
    const maxTiles = Math.max(1, Math.floor(TILE_BUDGET_BYTES / (4 * tileWidth * maxTileHeight)))
    const heightStep = Math.max(2, Math.ceil((height * (maxHeightRatio - minHeightRatio)) / Math.max(1, maxTiles - 2)))
    // Very wide bars can leave too few cache buckets to preserve short bars'
    // cap and glow dimensions. Keep the authored DOM when that budget is coarse.
    if (heightStep > Math.max(2, height * minHeightRatio / 5)) return "use-dom"
    const nextLayoutKey = JSON.stringify([barWidth, blur, colors, heightStep])
    if (layoutKey !== nextLayoutKey) {
      layoutKey = nextLayoutKey
      tiles.clear()
    }

    display.clearRect(0, 0, canvas.width, canvas.height)
    display.globalAlpha = BAR_OPACITY
    for (let index = 0; index < heights.length; index++) {
      const barHeight = heights[index] * height
      const rasterHeight = Math.max(1, Math.round(barHeight / heightStep) * heightStep)
      let tile = tiles.get(rasterHeight)
      // The display context can remain healthy when a cached tile loses its backing store.
      if (tile?.context.isContextLost?.()) {
        tiles.delete(rasterHeight)
        tile = undefined
      }
      if (!tile) {
        const oldest = tiles.keys().next()
        if (tiles.size >= maxTiles && !oldest.done) tiles.delete(oldest.value)
        const paintedTile = paintBar(scratchContext, tileWidth, barWidth, rasterHeight, margin, colors, blur)
        if (!paintedTile) return "failed"
        // Restoring a context can leave the old bitmap blank before the next draw.
        // Ignore a late loss event from a tile this cache has already replaced.
        paintedTile.canvas.addEventListener("contextlost", () => {
          if (tiles.get(rasterHeight) === paintedTile) tiles.delete(rasterHeight)
        }, { once: true })
        tiles.set(rasterHeight, paintedTile)
        tile = paintedTile
      }

      // Stretch the cached height by at most half a bucket so the approved
      // motion stays continuous even when different bars share the same tile.
      const scale = barHeight / tile.height
      const x = padding + index * (barWidth + gap) - margin
      display.drawImage(tile.canvas, x, height - (tile.height + margin) * scale, tileWidth, tile.canvas.height * scale)
    }
    return display.isContextLost?.() ? "failed" : "painted"
  }
}

function paintBar(
  context: CanvasRenderingContext2D,
  tileWidth: number,
  width: number,
  height: number,
  margin: number,
  colors: string[],
  blur: number,
): BarTile | undefined {
  const scratch = context.canvas
  const tileHeight = height + margin * 2
  scratch.width = tileWidth
  scratch.height = tileHeight
  const cap = Math.min(width / 2, height)
  const bar = new Path2D()
  bar.roundRect(margin, margin, width, height, [cap, cap, 0, 0])

  // CSS draws the outer shadow behind the border box, even when a gradient
  // stop inside the box is transparent.
  context.filter = `blur(${OUTER_SHADOW_SIGMA}px)`
  context.fillStyle = "rgba(255, 90, 166, 0.18)"
  context.fill(bar)
  context.filter = "none"
  context.globalCompositeOperation = "destination-out"
  context.fillStyle = "#000"
  context.fill(bar)
  context.globalCompositeOperation = "source-over"

  const gradient = context.createLinearGradient(0, margin + height, 0, margin)
  addGradientStops(gradient, colors)
  context.fillStyle = gradient
  context.fill(bar)

  const outside = new Path2D(bar)
  outside.rect(-margin, -margin, tileWidth + 2 * margin, tileHeight + 2 * margin)
  context.save()
  context.clip(bar)
  context.filter = `blur(${INNER_SHADOW_SIGMA}px)`
  context.fillStyle = "rgba(255, 255, 255, 0.1)"
  context.fill(outside, "evenodd")
  context.restore()

  // A CSS blur applies to the assembled bar, including its two shadows,
  // before the final .86 opacity blends it with neighbouring bars.
  const tile = document.createElement("canvas")
  tile.width = tileWidth
  tile.height = tileHeight
  const tileContext = tile.getContext("2d")
  if (!tileContext) return undefined
  tileContext.filter = blur ? `blur(${blur}px)` : "none"
  tileContext.drawImage(scratch, 0, 0)
  return tileContext.isContextLost?.() || context.isContextLost?.() ? undefined : { canvas: tile, context: tileContext, height }
}

// CSS interpolates these legacy hex colors with premultiplied alpha. Canvas
// interpolates each color channel independently, so compensate on segments
// whose endpoints have different alpha to preserve custom transparent fades.
function addGradientStops(gradient: CanvasGradient, colors: string[]) {
  const segments = colors.length - 1
  const alpha = (hex: string) => hex.length === 9 ? Number.parseInt(hex.slice(7), 16) / 255 : 1
  for (let index = 0; index < segments; index++) {
    const left = colors[index]
    const right = colors[index + 1]
    const leftAlpha = alpha(left)
    const rightAlpha = alpha(right)
    if (leftAlpha === rightAlpha) {
      gradient.addColorStop(index / segments, left)
      gradient.addColorStop((index + 1) / segments, right)
      continue
    }
    if (!leftAlpha || !rightAlpha) {
      const visible = leftAlpha ? left : right
      const transparent = `${visible.slice(0, 7)}00`
      gradient.addColorStop(index / segments, leftAlpha ? left : transparent)
      gradient.addColorStop((index + 1) / segments, rightAlpha ? right : transparent)
      continue
    }

    const leftChannels = [1, 3, 5].map(offset => Number.parseInt(left.slice(offset, offset + 2), 16))
    const rightChannels = [1, 3, 5].map(offset => Number.parseInt(right.slice(offset, offset + 2), 16))
    for (let step = 0; step <= 16; step++) {
      const amount = step / 16
      const leftWeight = leftAlpha * (1 - amount)
      const rightWeight = rightAlpha * amount
      const opacity = leftWeight + rightWeight
      const channels = leftChannels.map((channel, channelIndex) =>
        (channel * leftWeight + rightChannels[channelIndex] * rightWeight) / opacity,
      )
      gradient.addColorStop((index + amount) / segments, `rgba(${channels.join(",")},${opacity})`)
    }
  }
}
