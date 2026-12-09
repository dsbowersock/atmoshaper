import type { DescentWireScene } from "./descent-instanced-wire"

export type DescentCompositorMode = "canvas-upload" | "instanced"

type DescentCompositorSource =
  | { mode: "canvas-upload" }
  | { mode: "instanced"; readWire: () => DescentWireScene }

const GLOW_SCALE = 0.35
const GLOW_STEPS = 28
const GLOW_BLUR = 64
const GLOW_DURATION_MS = 5600
// Bound allocation to the measured mobile display sizes before creating GPU resources.
const MAX_OUTPUT_PIXELS = 4_500_000
const MAX_ATLAS_PIXELS = 2_000_000
// The optional Canvas composition can retain four full-frame RGBA surfaces.
const MAX_CANVAS_FALLBACK_PIXELS = 8_000_000

type Rgb = readonly [number, number, number]

export interface DescentCompositor {
  canvas: HTMLCanvasElement
  draw: (animationTime: number) => void
  dispose: () => void
}

interface GlowAtlas {
  bitmap: ImageBitmap
  columns: number
  strideX: number
  strideY: number
  width: number
  height: number
  x: number
  y: number
}

/** Yields between atlas batches and releases a pending callback if the host stops. */
function yieldToFrame(signal: AbortSignal) {
  return new Promise<void>((resolve) => {
    const finish = () => {
      signal.removeEventListener("abort", finish)
      cancelAnimationFrame(frame)
      resolve()
    }
    const frame = requestAnimationFrame(finish)
    signal.addEventListener("abort", finish, { once: true })
  })
}

/** Samples the CSS glow’s premultiplied gradient and visible blur area over one loop. */
async function buildGlowAtlas(
  root: DOMRect,
  glow: DOMRect,
  particleColor: Rgb,
  maxTextureSize: number,
  signal: AbortSignal,
): Promise<GlowAtlas | "unsupported-size" | null> {
  const pad = GLOW_BLUR * 3
  const top = glow.top - root.top
  const paddedWidth = glow.width + pad * 2
  const paddedHeight = glow.height + pad * 2
  const visibleTop = Math.floor((-top + pad) * GLOW_SCALE) - 1
  const width = Math.ceil(paddedWidth * GLOW_SCALE)
  const height = Math.ceil(Math.min(root.height - top + pad, paddedHeight) * GLOW_SCALE) - visibleTop + 1
  const columns = Math.ceil(Math.sqrt(GLOW_STEPS + 1))
  const strideX = width + 2
  const strideY = height + 2
  const atlasWidth = strideX * columns
  const atlasHeight = strideY * Math.ceil((GLOW_STEPS + 1) / columns)

  if (width <= 0 || height <= 0 || atlasWidth > maxTextureSize || atlasHeight > maxTextureSize
    || atlasWidth * atlasHeight > MAX_ATLAS_PIXELS) return "unsupported-size"

  const scratch = document.createElement("canvas")
  const blurred = document.createElement("canvas")
  const atlas = document.createElement("canvas")
  scratch.width = blurred.width = width
  scratch.height = Math.ceil(paddedHeight * GLOW_SCALE)
  blurred.height = height
  atlas.width = atlasWidth
  atlas.height = atlasHeight
  try {
    const source = scratch.getContext("2d")
    const filter = blurred.getContext("2d")
    const samples = atlas.getContext("2d")
    if (!source || !filter || !samples || !("filter" in filter)) return null
    filter.filter = `blur(${GLOW_BLUR * GLOW_SCALE}px)`
    if (filter.filter === "none") return null

    const shape = new Path2D()
    const corner = Math.min(glow.width / 2, glow.height)
    shape.roundRect(pad, pad, glow.width, glow.height, [0, 0, corner, corner])
    const anchors: ReadonlyArray<readonly [number, Rgb, number]> = [
      [0, [0, 248, 241], .92], [.165, particleColor, .28], [.33, [254, 132, 143], .86],
      [.495, particleColor, .22], [.66, [0, 248, 241], .78], [.855, [0, 248, 241], .28],
      [1, [255, 189, 30], .78],
    ]
    const stops: [number, string][] = []
    for (let index = 1; index < anchors.length; index++) {
      const [start, first, alphaA] = anchors[index - 1]
      const [end, last, alphaB] = anchors[index]
      // Dense stops preserve the CSS interpolation between colors with unequal alpha.
      for (let step = 0; step < 16; step++) {
        const fraction = step / 16
        const a = alphaA * (1 - fraction)
        const b = alphaB * fraction
        const rgb = first.map((value, channel) => (value * a + last[channel] * b) / (a + b))
        stops.push([start + (end - start) * fraction, `rgba(${rgb.join(",")},${a + b})`])
      }
    }
    stops.push([1, "rgba(255,189,30,.78)"])

    // The CSS gradient tiles at 220% height and moves linearly from 100% to 320%.
    const tile = glow.height * 2.2
    const horizontal = Math.sin(Math.PI / 9)
    const vertical = Math.cos(Math.PI / 9)
    const distance = glow.width * horizontal + tile * vertical
    const centerX = pad + glow.width / 2
    for (let index = 0; index <= GLOW_STEPS; index++) {
      if (signal.aborted) return null
      const shift = -1.2 * glow.height * (1 + index / GLOW_STEPS * 2.2)
      source.clearRect(0, 0, scratch.width, scratch.height)
      source.save()
      source.scale(GLOW_SCALE, GLOW_SCALE)
      source.clip(shape)
      for (let copy = 0; copy < 2; copy++) {
        const y = pad + shift % tile + copy * tile
        const centerY = y + tile / 2
        const gradient = source.createLinearGradient(
          centerX - horizontal * distance / 2, centerY + vertical * distance / 2,
          centerX + horizontal * distance / 2, centerY - vertical * distance / 2,
        )
        for (const [stop, color] of stops) gradient.addColorStop(stop, color)
        source.fillStyle = gradient
        source.fillRect(pad, y, glow.width, tile)
      }
      source.restore()
      filter.clearRect(0, 0, width, height)
      filter.drawImage(scratch, 0, -visibleTop)
      samples.drawImage(blurred, index % columns * strideX + 1, Math.floor(index / columns) * strideY + 1)
      if (index % 7 === 6) await yieldToFrame(signal)
    }
    const bitmap = await createImageBitmap(atlas, { premultiplyAlpha: "premultiply" })
    if (signal.aborted) {
      bitmap.close()
      return null
    }
    return { bitmap, columns, strideX, strideY, width, height, x: glow.left - root.left - pad, y: top - pad + visibleTop / GLOW_SCALE }
  } finally {
    scratch.width = blurred.width = atlas.width = 0
  }
}

export interface DescentCanvasGlow {
  canvas: HTMLCanvasElement
  draw: (animationTime: number) => boolean
  dispose: () => void
}

/** Shares the prefiltered glow atlas with the Canvas fallback. The caller keeps
 * the CSS glow visible until the first frame, and still owns its animation clock. */
export async function createDescentCanvasGlow(
  root: DOMRect,
  glow: DOMRect,
  particleColor: Rgb,
  signal: AbortSignal,
  wire: HTMLCanvasElement,
  bakeOverlays: boolean,
): Promise<DescentCanvasGlow | null> {
  if (signal.aborted || !root.width || !root.height || !glow.width || !glow.height) return null
  const { width, height } = wire
  // Count the existing wire, new output, and both overlays when the host
  // flattens them. The cropped glow atlas has its own independent limit.
  const fullFrameSurfaces = bakeOverlays ? 4 : 2
  if (!width || !height || width * height * fullFrameSurfaces > MAX_CANVAS_FALLBACK_PIXELS) return null

  const atlas = await buildGlowAtlas(root, glow, particleColor, 4096, signal)
  if (!atlas || atlas === "unsupported-size") return null
  if (signal.aborted || wire.width !== width || wire.height !== height) {
    atlas.bitmap.close()
    return null
  }

  const glowCanvas = document.createElement("canvas")
  glowCanvas.width = atlas.width
  glowCanvas.height = atlas.height
  const context = glowCanvas.getContext("2d")
  const canvas = document.createElement("canvas")
  canvas.width = width
  canvas.height = height
  const output = canvas.getContext("2d", { alpha: false })
  if (!context || !output || !canvas.width || !canvas.height || signal.aborted) {
    atlas.bitmap.close()
    return null
  }

  // Match the authored one-pixel scanlines and farthest-corner purple
  // ellipse once per size. Drawing them into the visible fallback avoids
  // compositor blend passes while the wire and particle atlas animate.
  let scanlines: HTMLCanvasElement | undefined
  let tint: HTMLCanvasElement | undefined
  if (bakeOverlays) {
    scanlines = document.createElement("canvas")
    tint = document.createElement("canvas")
    scanlines.width = tint.width = canvas.width
    scanlines.height = tint.height = canvas.height
    const scan = scanlines.getContext("2d")
    const purple = tint.getContext("2d")
    if (!scan || !purple) {
      atlas.bitmap.close()
      return null
    }
    const pixelsPerCssRow = canvas.height / root.height
    scan.fillStyle = "rgba(255, 255, 255, 0.16)"
    for (let y = 0; y < canvas.height; y++) {
      if (((y + 0.5) / pixelsPerCssRow) % 2 >= 1) scan.fillRect(0, y, canvas.width, 1)
    }
    purple.translate(canvas.width * 0.5, canvas.height * 0.75)
    purple.scale(canvas.width * Math.SQRT1_2, canvas.height * 0.75 * Math.SQRT2)
    const gradient = purple.createRadialGradient(0, 0, 0, 0, 0, 1)
    gradient.addColorStop(0, "rgba(169, 0, 255, 0.5)")
    gradient.addColorStop(0.2, "rgba(169, 0, 255, 0.5)")
    gradient.addColorStop(0.75, "rgba(169, 0, 255, 0)")
    purple.fillStyle = gradient
    purple.fillRect(-2, -2, 4, 4)
  }

  const scaleX = canvas.width / root.width
  const scaleY = canvas.height / root.height
  const blit = (index: number, weight: number) => {
    const sourceX = index % atlas.columns * atlas.strideX + 1
    const sourceY = Math.floor(index / atlas.columns) * atlas.strideY + 1
    context.globalAlpha = weight
    context.drawImage(atlas.bitmap, sourceX, sourceY, atlas.width, atlas.height, 0, 0, atlas.width, atlas.height)
  }
  return {
    canvas,
    draw(animationTime) {
      if (context.isContextLost?.() || output.isContextLost?.()
        || wire.width !== canvas.width || wire.height !== canvas.height) return false
      const time = (animationTime % GLOW_DURATION_MS + GLOW_DURATION_MS) % GLOW_DURATION_MS
      const sample = time * GLOW_STEPS / GLOW_DURATION_MS
      const index = Math.floor(sample)
      const fraction = sample - index
      context.clearRect(0, 0, canvas.width, canvas.height)
      context.globalCompositeOperation = "source-over"
      blit(index, 1 - fraction)
      if (fraction) {
        // Add premultiplied atlas samples so two overlapping glows interpolate
        // like the shader's mix, without drawing a second CSS screen layer.
        context.globalCompositeOperation = "lighter"
        blit(Math.min(index + 1, GLOW_STEPS), fraction)
      }
      if (context.isContextLost?.()) return false

      // Use the same black backdrop, 20% wire opacity, and 75% screen
      // glow as the CSS layers, followed by the two authored overlays.
      output.globalAlpha = 1
      output.globalCompositeOperation = "source-over"
      output.fillStyle = "#000"
      output.fillRect(0, 0, canvas.width, canvas.height)
      output.globalAlpha = 0.2
      output.drawImage(wire, 0, 0)
      output.globalCompositeOperation = "screen"
      output.globalAlpha = 0.75
      output.drawImage(glowCanvas, atlas.x * scaleX, atlas.y * scaleY,
        atlas.width / GLOW_SCALE * scaleX, atlas.height / GLOW_SCALE * scaleY)
      if (scanlines && tint) {
        output.globalAlpha = 1
        output.globalCompositeOperation = "overlay"
        output.drawImage(scanlines, 0, 0)
        output.drawImage(tint, 0, 0)
      }
      return !output.isContextLost?.()
    },
    dispose() {
      canvas.remove()
      atlas.bitmap.close()
      canvas.width = canvas.height = glowCanvas.width = glowCanvas.height = 0
      if (scanlines) scanlines.width = scanlines.height = 0
      if (tint) tint.width = tint.height = 0
    },
  }
}

const vertexSource = `
  attribute vec2 a_position;
  varying vec2 v_uv;
  void main() {
    v_uv = vec2((a_position.x + 1.0) * 0.5, (1.0 - a_position.y) * 0.5);
    gl_Position = vec4(a_position, 0.0, 1.0);
  }
`

const fragmentSource = `
  precision highp float;
  varying vec2 v_uv;
  uniform sampler2D u_wire;
  uniform sampler2D u_glow;
  uniform vec2 u_size;
  uniform vec2 u_glowOrigin;
  uniform vec2 u_atlasSize;
  uniform vec2 u_glowSize;
  uniform vec2 u_offsetA;
  uniform vec2 u_offsetB;
  uniform float u_phase;
  uniform float u_glowScale;
  uniform float u_invScale;
  uniform float u_outputHeight;

  vec3 overlay(vec3 base, vec3 blend) {
    return mix(2.0 * base * blend, 1.0 - 2.0 * (1.0 - base) * (1.0 - blend), step(0.5, base));
  }

  void main() {
    vec2 point = v_uv * u_size;
    vec3 base = texture2D(u_wire, v_uv).rgb * 0.2;
    vec2 glowPoint = (point - u_glowOrigin) * u_glowScale;
    vec3 light = vec3(0.0);
    if (all(greaterThanEqual(glowPoint, vec2(0.0))) && all(lessThan(glowPoint, u_glowSize))) {
      vec3 first = texture2D(u_glow, (u_offsetA + glowPoint) / u_atlasSize).rgb;
      vec3 next = texture2D(u_glow, (u_offsetB + glowPoint) / u_atlasSize).rgb;
      light = mix(first, next, u_phase) * 0.75;
    }
    base += (1.0 - base) * light;
    float y = (u_outputHeight - gl_FragCoord.y) * u_invScale;
    // At fractional DPR, an exact CSS hard stop belongs to the lit row.
    float scanline = step(1.0, mod(y + 0.0001, 2.0));
    base = mix(base, overlay(base, vec3(1.0)), scanline * 0.16);
    vec2 ellipse = (v_uv - vec2(0.5, 0.75)) / vec2(0.70710678118, 1.06066017178);
    float purple = 0.5 * (1.0 - clamp((length(ellipse) - 0.2) / 0.55, 0.0, 1.0));
    base = mix(base, overlay(base, vec3(0.66274509804, 0.0, 1.0)), purple);
    gl_FragColor = vec4(base, 1.0);
  }
`

/** Builds a detached surface. The caller keeps the authored layers visible through its first draw. */
export async function createDescentCompositor(
  main: HTMLCanvasElement,
  root: DOMRect,
  glow: DOMRect,
  particleColor: Rgb,
  signal: AbortSignal,
  onContextLost: () => void,
  source: DescentCompositorSource = { mode: "canvas-upload" },
): Promise<DescentCompositor | "unsupported-size" | null> {
  const width = Math.round(root.width * window.devicePixelRatio)
  const height = Math.round(root.height * window.devicePixelRatio)
  if (signal.aborted) return null
  if (!width || !height || !glow.width || !glow.height || width * height > MAX_OUTPUT_PIXELS) return "unsupported-size"

  const canvas = document.createElement("canvas")
  canvas.width = width
  canvas.height = height
  canvas.dataset.descentCompositeSurface = source.mode
  const gl = canvas.getContext("webgl", { alpha: false, antialias: false, depth: false, stencil: false })
  if (!gl) return null
  const textures: WebGLTexture[] = []
  const shaders: WebGLShader[] = []
  let program: WebGLProgram | null = null
  let buffer: WebGLBuffer | null = null
  let geometry: ReturnType<typeof import("./descent-instanced-wire").createDescentGpuWire> | null = null
  let disposed = false
  const dispose = () => {
    if (disposed) return
    disposed = true
    canvas.removeEventListener("webglcontextlost", onContextLost)
    // Remove the surface before releasing its context so teardown cannot signal loss to a host.
    canvas.remove()
    geometry?.dispose()
    for (const texture of textures) gl.deleteTexture(texture)
    for (const shader of shaders) gl.deleteShader(shader)
    gl.deleteBuffer(buffer)
    gl.deleteProgram(program)
    gl.getExtension("WEBGL_lose_context")?.loseContext()
    canvas.width = canvas.height = 0
  }
  const compile = (type: number, source: string) => {
    const shader = gl.createShader(type)
    if (!shader) throw new Error("Could not allocate a Descent shader")
    shaders.push(shader)
    gl.shaderSource(shader, source)
    gl.compileShader(shader)
    if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) throw new Error("Could not compile a Descent shader")
    return shader
  }
  const bindTexture = (unit: number) => {
    const texture = gl.createTexture()
    if (!texture) throw new Error("Could not allocate a Descent texture")
    textures.push(texture)
    gl.activeTexture(gl.TEXTURE0 + unit)
    gl.bindTexture(gl.TEXTURE_2D, texture)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE)
    return texture
  }

  try {
    canvas.addEventListener("webglcontextlost", onContextLost)
    const maxTextureSize: number = gl.getParameter(gl.MAX_TEXTURE_SIZE)
    if (gl.drawingBufferWidth !== width || gl.drawingBufferHeight !== height
      || Math.max(width, height, main.width, main.height) > maxTextureSize) {
      const lost = gl.isContextLost()
      dispose()
      return lost ? null : "unsupported-size"
    }
    const instancing = source.mode === "instanced" ? gl.getExtension("ANGLE_instanced_arrays") : null
    // Skip the atlas allocation when this context cannot draw instanced wire geometry.
    if (source.mode === "instanced" && (!instancing || gl.getParameter(gl.MAX_TEXTURE_IMAGE_UNITS) < 3)) {
      dispose()
      return null
    }
    const atlas = await buildGlowAtlas(root, glow, particleColor, maxTextureSize, signal)
    if (!atlas || atlas === "unsupported-size") {
      dispose()
      return atlas
    }
    try {
      if (signal.aborted || gl.isContextLost()) {
        dispose()
        return null
      }
      program = gl.createProgram()
      buffer = gl.createBuffer()
      if (!program || !buffer) throw new Error("Could not allocate a Descent program")
      gl.attachShader(program, compile(gl.VERTEX_SHADER, vertexSource))
      gl.attachShader(program, compile(gl.FRAGMENT_SHADER, fragmentSource))
      gl.linkProgram(program)
      if (!gl.getProgramParameter(program, gl.LINK_STATUS)) throw new Error("Could not link the Descent program")
      gl.useProgram(program)
      gl.bindBuffer(gl.ARRAY_BUFFER, buffer)
      gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW)
      const position = gl.getAttribLocation(program, "a_position")
      gl.enableVertexAttribArray(position)
      gl.vertexAttribPointer(position, 2, gl.FLOAT, false, 0, 0)
      const linkedProgram = program
      const uniform = (name: string) => gl.getUniformLocation(linkedProgram, `u_${name}`)
      const offsetA = uniform("offsetA")
      const offsetB = uniform("offsetB")
      const phase = uniform("phase")
      gl.uniform1i(uniform("wire"), 0)
      gl.uniform1i(uniform("glow"), 1)
      gl.uniform2f(uniform("size"), root.width, root.height)
      gl.uniform2f(uniform("glowOrigin"), atlas.x, atlas.y)
      gl.uniform2f(uniform("atlasSize"), atlas.bitmap.width, atlas.bitmap.height)
      gl.uniform2f(uniform("glowSize"), atlas.width, atlas.height)
      gl.uniform1f(uniform("glowScale"), GLOW_SCALE)
      gl.uniform1f(uniform("invScale"), root.height / height)
      gl.uniform1f(uniform("outputHeight"), height)
      gl.disable(gl.DITHER)
      gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true)
      bindTexture(1)
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, atlas.bitmap)
      const wire = bindTexture(0)
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, main.width, main.height, 0, gl.RGBA, gl.UNSIGNED_BYTE, null)
      if (source.mode === "instanced" && instancing) {
        const { createDescentGpuWire } = await import("./descent-instanced-wire")
        if (signal.aborted || gl.isContextLost()) {
          dispose()
          return null
        }
        geometry = createDescentGpuWire(gl, instancing, wire, main.width, main.height, source.readWire())
      }
      gl.viewport(0, 0, width, height)

      let firstDraw = true
      return {
        canvas,
        draw(animationTime) {
          if (geometry && source.mode === "instanced") {
            geometry.draw(source.readWire())
            gl.useProgram(linkedProgram)
            gl.bindBuffer(gl.ARRAY_BUFFER, buffer)
            gl.enableVertexAttribArray(position)
            gl.vertexAttribPointer(position, 2, gl.FLOAT, false, 0, 0)
            gl.viewport(0, 0, width, height)
          } else {
            gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, gl.RGBA, gl.UNSIGNED_BYTE, main)
          }
          const time = (animationTime % GLOW_DURATION_MS + GLOW_DURATION_MS) % GLOW_DURATION_MS
          const sample = time * GLOW_STEPS / GLOW_DURATION_MS
          const index = Math.floor(sample)
          gl.uniform2f(offsetA, index % atlas.columns * atlas.strideX + 1, Math.floor(index / atlas.columns) * atlas.strideY + 1)
          gl.uniform2f(offsetB, (index + 1) % atlas.columns * atlas.strideX + 1, Math.floor((index + 1) / atlas.columns) * atlas.strideY + 1)
          gl.uniform1f(phase, sample - index)
          gl.drawArrays(gl.TRIANGLES, 0, 3)
          if (firstDraw && gl.getError() !== gl.NO_ERROR) throw new Error("The first Descent composite failed")
          firstDraw = false
        },
        dispose,
      }
    } finally {
      atlas.bitmap.close()
    }
  } catch {
    dispose()
    return null
  }
}
