/** CSS pixels measured in the same local coordinates as the untransformed scene. */
type Point = readonly [x: number, y: number]

export interface DnaSurfaceTiming {
  readonly delay: number
  readonly duration: number
  readonly direction: "normal" | "reverse"
}

interface DnaSurfaceBox {
  readonly x: number
  readonly y: number
  readonly width: number
  readonly height: number
}

interface DnaSurfaceItem {
  readonly box: DnaSurfaceBox
  readonly strandOffset: number
  readonly timing: DnaSurfaceTiming
}

export type DnaSurfaceNode = DnaSurfaceItem & (
  | { readonly kind: "connector"; readonly side: null }
  | { readonly kind: "node"; readonly side: "start" | "end" }
)

export interface DnaSurfaceLayout {
  readonly angle: number
  readonly perspective: { readonly distance: number; readonly origin: Point }
  readonly composition: { readonly origin: Point; readonly timing: DnaSurfaceTiming }
  readonly scene: {
    readonly width: number
    readonly scaleX: number
    readonly scaleY: number
    readonly translateX: number
    readonly translateY: number
    readonly transformOrigin: Point
  }
  /** In CSS paint order, with one matching paint entry per item. */
  readonly nodes: readonly DnaSurfaceNode[]
}

export interface DnaSurfacePaint {
  readonly fill: string
  readonly border: string
  /** Outline width in untransformed CSS pixels. */
  readonly stroke: number
}

export interface DnaSurfaceViewport {
  readonly width: number
  readonly height: number
}

export interface DnaSurfacePainter {
  /** Draw the authored clock phase. A false result leaves the CSS scene available to the owner. */
  paint(elapsedMs: number): boolean
  /** Discard cached sprites and clear the dedicated drawing surface. */
  release(): void
}

interface Sprite {
  readonly image: HTMLCanvasElement
  readonly width: number
  readonly height: number
  readonly padding: number
}

interface PaintRow {
  readonly node: DnaSurfaceNode
  readonly paint: DnaSurfacePaint
  readonly index: number
  left: number
  top: number
  depth: number
  collapse: number
  sprite: Sprite | undefined
}

const turn = 2 * Math.PI
const easeSteps = 1024
const spritePadding = 2
const cullMargin = 220
const minConnectorScale = 0.00001

// Invert the authored CSS ease-in-out curve once and interpolate between the sampled values.
const crossoverEase = Float64Array.from({ length: easeSteps + 1 }, (_, index) => {
  const position = index / easeSteps
  let left = 0
  let right = 1
  for (let step = 0; step < 24; step++) {
    const midpoint = (left + right) / 2
    const opposite = 1 - midpoint
    const x = 3 * opposite * opposite * midpoint * 0.42
      + 3 * opposite * midpoint * midpoint * 0.58
      + midpoint * midpoint * midpoint
    if (x < position) left = midpoint
    else right = midpoint
  }
  const midpoint = (left + right) / 2
  return midpoint * midpoint * (3 - 2 * midpoint)
})

function ease(position: number): number {
  const index = Math.floor(position * easeSteps)
  const weight = position * easeSteps - index
  return crossoverEase[index]! * (1 - weight)
    + crossoverEase[Math.min(index + 1, easeSteps)]! * weight
}

function progress(elapsedMs: number, timing: DnaSurfaceTiming): number {
  const cycle = (Math.max(0, elapsedMs - timing.delay) / timing.duration) % 1
  return timing.direction === "reverse" ? 1 - cycle : cycle
}

function nodeDepth(motion: number): number {
  if (motion <= 0.25) return ease(motion * 4)
  if (motion <= 0.75) return 1 - 2 * ease((motion - 0.25) * 2)
  return ease((motion - 0.75) * 4) - 1
}

/**
 * Paint the device-aligned stock, no-letter DNA scene into an owned Canvas 2D layer.
 * The caller supplies a scene layout and a matching backing and owns both visibility
 * and the CSS fallback. Recreate the painter after a resize or an input change.
 */
export function createDnaSurfacePainter(
  canvas: HTMLCanvasElement,
  layout: DnaSurfaceLayout,
  paints: readonly DnaSurfacePaint[],
  viewport: DnaSurfaceViewport,
  dpr: number,
): DnaSurfacePainter | null {
  const backingWidth = canvas.width
  const backingHeight = canvas.height
  if (paints.length !== layout.nodes.length
    || backingWidth !== Math.round(viewport.width * dpr)
    || backingHeight !== Math.round(viewport.height * dpr)
    || backingWidth <= 0 || backingHeight <= 0) return null

  const context = canvas.getContext("2d", { alpha: true })
  if (!context || typeof context.roundRect !== "function") return null
  const ctx = context

  const { composition, nodes, perspective, scene } = layout
  const [rotationX, rotationY] = composition.origin
  const [transformX, transformY] = scene.transformOrigin
  const [perspectiveX, perspectiveY] = perspective.origin
  const sourceScale = dpr * scene.scaleY
  if (!Number.isFinite(sourceScale) || sourceScale <= 0) return null

  const sprites = new Map<string, Sprite>()
  const rows: PaintRow[] = []
  for (const [index, node] of nodes.entries()) {
    const paint = paints[index]
    if (!paint) return null
    rows.push({ node, paint, index, left: 0, top: 0, depth: 0, collapse: 1, sprite: undefined })
  }
  let released = false
  let spriteContextLost = false
  const onSpriteContextLost = () => {
    // The backing stays blank after restoration until we rasterize it again.
    spriteContextLost = true
  }

  function release(): void {
    if (released) return
    released = true
    rows.length = 0
    for (const { image } of sprites.values()) {
      image.removeEventListener("contextlost", onSpriteContextLost)
      image.width = 0
    }
    sprites.clear()
    ctx.resetTransform()
    ctx.clearRect(0, 0, canvas.width, canvas.height)
  }

  function makeSprite(row: PaintRow): Sprite | null {
    const { node: { box, kind }, paint } = row
    // Snap the paint box to the device grid without moving its CSS layout center.
    const width = Math.round(box.width * dpr) / dpr
    const height = Math.round(box.height * dpr) / dpr
    const key = JSON.stringify([kind, paint.fill, paint.border, paint.stroke, width, height])
    const cached = sprites.get(key)
    if (cached) return cached

    const image = canvas.ownerDocument.createElement("canvas")
    image.width = Math.ceil(width * sourceScale) + 2 * spritePadding
    image.height = Math.ceil(height * sourceScale) + 2 * spritePadding
    const sourceContext = image.getContext("2d")
    if (!sourceContext) return null

    sourceContext.setTransform(sourceScale, 0, 0, sourceScale, spritePadding, spritePadding)
    sourceContext.fillStyle = paint.fill
    sourceContext.strokeStyle = paint.border
    const inset = paint.stroke / 2
    sourceContext.beginPath()
    sourceContext.roundRect(inset, inset, width - paint.stroke, height - paint.stroke,
      Math.max(0, (height - paint.stroke) / 2))
    sourceContext.fill()
    if (paint.stroke > 0) {
      sourceContext.lineWidth = paint.stroke
      sourceContext.stroke()
    }

    const sprite = {
      image,
      width: image.width / sourceScale,
      height: image.height / sourceScale,
      padding: spritePadding / sourceScale,
    }
    if (sourceContext.isContextLost?.()) return null
    image.addEventListener("contextlost", onSpriteContextLost)
    sprites.set(key, sprite)
    return sprite
  }

  function render(elapsedMs: number): boolean {
    const angle = layout.angle / 360 * turn + progress(elapsedMs, composition.timing) * turn
    const cosine = Math.cos(angle)
    const sine = Math.sin(angle)

    // Update the same rows every frame. Ties keep the original CSS strand and role order.
    for (const row of rows) {
      const { box, kind, side, strandOffset, timing } = row.node
      const motion = progress(elapsedMs, timing)
      let crossover = 0
      if (kind === "connector") {
        row.depth = -2
        row.collapse = Math.abs(2 * (motion * 2 % 1) - 1)
      } else {
        crossover = (scene.width - box.width) * (side === "start" ? 1 : -1)
          * ease(motion < 0.5 ? motion * 2 : (1 - motion) * 2)
        row.depth = nodeDepth(motion)
        row.collapse = 1
      }
      const centerX = box.x + box.width / 2
      const centerY = box.y + box.height / 2
      row.left = centerX - box.width * row.collapse / 2 + crossover
      row.top = centerY - box.height / 2 + strandOffset
    }
    rows.sort((first, second) => first.depth - second.depth || first.index - second.index)

    ctx.resetTransform()
    ctx.clearRect(0, 0, backingWidth, backingHeight)
    for (const row of rows) {
      const { collapse, depth, left, top } = row
      if (collapse < minConnectorScale) continue

      // The CSS scene rotates around its own origin before scaling and perspective projection.
      const rotatedX = rotationX + cosine * (left - rotationX) - sine * (top - rotationY)
      const rotatedY = rotationY + sine * (left - rotationX) + cosine * (top - rotationY)
      const sceneX = (rotatedX - transformX) * scene.scaleX + scene.translateX + transformX
      const sceneY = (rotatedY - transformY) * scene.scaleY + scene.translateY + transformY
      const projection = perspective.distance / (perspective.distance - depth)
      const deviceX = (perspectiveX + (sceneX - perspectiveX) * projection) * dpr
      const deviceY = (perspectiveY + (sceneY - perspectiveY) * projection) * dpr
      if (deviceX < -cullMargin || deviceY < -cullMargin
        || deviceX > viewport.width * dpr + cullMargin
        || deviceY > viewport.height * dpr + cullMargin) continue

      const sprite = row.sprite ?? makeSprite(row)
      if (!sprite) return false
      row.sprite = sprite
      const scaleX = scene.scaleX * projection * dpr
      const scaleY = scene.scaleY * projection * dpr
      ctx.setTransform(cosine * scaleX * collapse, sine * scaleY * collapse,
        -sine * scaleX, cosine * scaleY, deviceX, deviceY)
      ctx.drawImage(sprite.image, -sprite.padding, -sprite.padding, sprite.width, sprite.height)
    }
    return true
  }

  return {
    paint(elapsedMs) {
      if (released || !Number.isFinite(elapsedMs)) return false
      if (!spriteContextLost && canvas.width === backingWidth && canvas.height === backingHeight
        && !ctx.isContextLost?.()) {
        try {
          if (render(elapsedMs)) return true
        } catch {
          // A rejected allocation or draw leaves the caller's authored CSS fallback available.
        }
      }
      release()
      return false
    },
    release,
  }
}
