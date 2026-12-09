interface DottedGlowBatchDot {
  x: number
  y: number
  phase: number
  speed: number
}

interface DottedGlowBatchOptions {
  ratio: number
  radius: number
  baseColor: string
  glowColor: string
  glowStrength: number
  opacity: number
  speed: number
}

interface AtlasTile {
  left: number
  top: number
  size: number
  crop: number
}

export interface DottedGlowClockBatch {
  paint: (now: number) => boolean
  dispose: () => void
}

const alphaBins = 128
const columns = 17

const vertexSource = `
  attribute vec2 corner;
  attribute vec4 origin;
  attribute vec2 shape;
  uniform vec2 view;
  uniform vec2 textureSize;
  varying highp vec2 uv;
  varying highp float alpha;
  void main(){
    vec2 pixel=origin.xy+corner*shape.x;
    gl_Position=vec4(pixel/view*vec2(2.,-2.)+vec2(-1.,1.),0.,1.);
    uv=(origin.zw+corner*shape.x)/textureSize;
    alpha=shape.y;
  }
`

const fragmentSource = `
  precision mediump float;
  uniform sampler2D atlas;
  varying highp vec2 uv;
  varying highp float alpha;
  void main(){
    gl_FragColor=texture2D(atlas,uv)*alpha;
  }
`

/** Bake the Canvas core and its own shadow together. Separate alpha bands keep
 * the authored transition into glow even at neighboring discretized values. */
async function makeAtlas({ ratio, radius, baseColor, glowColor, glowStrength, opacity }: DottedGlowBatchOptions) {
  const maxBlur = glowStrength * (0.8 - 0.58) / 0.42
  const pad = Math.ceil(radius * ratio + 3 * maxBlur + 4)
  const cell = 2 * pad
  const count = 2 * alphaBins + 1
  const width = columns * cell
  const height = Math.ceil(count / columns) * cell
  if (typeof createImageBitmap !== "function" || width > 1024 || height > 1024) return

  const surface = document.createElement("canvas")
  surface.width = width
  surface.height = height
  // Match the visible Canvas backend so low-radius shadows keep their coverage.
  const context = surface.getContext("2d")
  if (!context) return
  context.fillStyle = baseColor
  const tiles: AtlasTile[] = []
  for (let index = 0; index < count; index++) {
    const glowing = index > alphaBins
    const alpha = glowing ? 0.58 + 0.22 * (index - alphaBins) / alphaBins : 0.18 + 0.40 * index / alphaBins
    const blur = glowing ? glowStrength * ((alpha - 0.58) / 0.42) : 0
    const centerX = (index % columns) * cell + pad
    const centerY = Math.floor(index / columns) * cell + pad
    const crop = Math.ceil(radius * ratio + 3 * blur + 2)
    tiles.push({ left: centerX - crop, top: centerY - crop, size: crop * 2, crop })
    context.globalAlpha = alpha * opacity
    context.shadowColor = glowing ? glowColor : "transparent"
    context.shadowBlur = blur
    context.beginPath()
    context.arc(centerX, centerY, radius * ratio, 0, Math.PI * 2)
    context.fill()
  }
  const bitmap = await createImageBitmap(surface, { premultiplyAlpha: "premultiply", colorSpaceConversion: "none" })
  return { bitmap, tiles }
}

function getAtlasIndex(alpha: number) {
  if (alpha > 0.58) return alphaBins + Math.min(alphaBins, Math.max(1, Math.round((alpha - 0.58) / 0.22 * alphaBins)))
  return Math.max(0, Math.round((alpha - 0.18) / 0.40 * alphaBins))
}

/** Set up a single ordered, premultiplied draw per frame. The caller owns the
 * mounted surface and the authored Canvas fallback if the batch is unavailable. */
export async function createDottedGlowClockBatch(
  surface: HTMLCanvasElement,
  dots: readonly DottedGlowBatchDot[],
  options: DottedGlowBatchOptions,
): Promise<DottedGlowClockBatch | undefined> {
  const atlas = await makeAtlas(options).catch(() => undefined)
  if (!atlas) return

  const resources: Array<() => void> = []
  const dispose = () => {
    for (const release of resources.splice(0).reverse()) release()
    surface.width = surface.height = 1
  }

  try {
    const gl = surface.getContext("webgl", {
      alpha: true, antialias: false, premultipliedAlpha: true, depth: false, stencil: false,
    })
    const instanced = gl?.getExtension("ANGLE_instanced_arrays")
    if (!gl || !instanced || gl.isContextLost() ||
      gl.getParameter(gl.MAX_TEXTURE_SIZE) < Math.max(atlas.bitmap.width, atlas.bitmap.height)) return

    const program = gl.createProgram()
    if (!program) return
    resources.push(() => gl.deleteProgram(program))
    for (const [type, source] of [[gl.VERTEX_SHADER, vertexSource], [gl.FRAGMENT_SHADER, fragmentSource]] as const) {
      const shader = gl.createShader(type)
      if (!shader) throw Error("Shimmer shader allocation failed")
      resources.push(() => gl.deleteShader(shader))
      gl.shaderSource(shader, source)
      gl.compileShader(shader)
      if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) throw Error("Shimmer shader compilation failed")
      gl.attachShader(program, shader)
    }
    gl.linkProgram(program)
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) throw Error("Shimmer program link failed")
    gl.useProgram(program)

    const texture = gl.createTexture()
    if (!texture) throw Error("Shimmer atlas allocation failed")
    resources.push(() => gl.deleteTexture(texture))
    gl.activeTexture(gl.TEXTURE0)
    gl.bindTexture(gl.TEXTURE_2D, texture)
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true)
    gl.pixelStorei(gl.UNPACK_COLORSPACE_CONVERSION_WEBGL, gl.NONE)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE)
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, atlas.bitmap)

    const quad = gl.createBuffer()
    if (!quad) throw Error("Shimmer quad allocation failed")
    resources.push(() => gl.deleteBuffer(quad))
    gl.bindBuffer(gl.ARRAY_BUFFER, quad)
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([0, 0, 1, 0, 0, 1, 1, 1]), gl.STATIC_DRAW)
    const corner = gl.getAttribLocation(program, "corner")
    gl.enableVertexAttribArray(corner)
    gl.vertexAttribPointer(corner, 2, gl.FLOAT, false, 0, 0)

    const instances = gl.createBuffer()
    if (!instances) throw Error("Shimmer instance allocation failed")
    resources.push(() => gl.deleteBuffer(instances))
    const data = new Float32Array(dots.length * 6)
    gl.bindBuffer(gl.ARRAY_BUFFER, instances)
    gl.bufferData(gl.ARRAY_BUFFER, data.byteLength, gl.DYNAMIC_DRAW)
    for (const [name, components, offset] of [["origin", 4, 0], ["shape", 2, 16]] as const) {
      const location = gl.getAttribLocation(program, name)
      gl.enableVertexAttribArray(location)
      gl.vertexAttribPointer(location, components, gl.FLOAT, false, 24, offset)
      instanced.vertexAttribDivisorANGLE(location, 1)
    }
    gl.uniform1i(gl.getUniformLocation(program, "atlas"), 0)
    gl.uniform2f(gl.getUniformLocation(program, "view"), surface.width, surface.height)
    gl.uniform2f(gl.getUniformLocation(program, "textureSize"), atlas.bitmap.width, atlas.bitmap.height)
    gl.viewport(0, 0, surface.width, surface.height)
    gl.enable(gl.BLEND)
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA)
    gl.clearColor(0, 0, 0, 0)
    if (gl.getError() !== gl.NO_ERROR) throw Error("Shimmer batch configuration failed")

    let firstDraw = true
    return {
      paint(now) {
        if (gl.isContextLost()) return false
        const time = now * 0.001 * options.speed
        let index = 0
        // Keep the same row/column order and individual alpha pulse as the Canvas.
        for (const dot of dots) {
          const phase = (time * dot.speed + dot.phase) % 2
          const alpha = 0.18 + 0.62 * (phase < 1 ? phase : 2 - phase)
          const tile = atlas.tiles[getAtlasIndex(alpha)]
          data[index++] = dot.x * options.ratio - tile.crop
          data[index++] = dot.y * options.ratio - tile.crop
          data[index++] = tile.left
          data[index++] = tile.top
          data[index++] = tile.size
          data[index++] = 1
        }
        gl.clear(gl.COLOR_BUFFER_BIT)
        gl.bufferSubData(gl.ARRAY_BUFFER, 0, data)
        instanced.drawArraysInstancedANGLE(gl.TRIANGLE_STRIP, 0, 4, dots.length)
        if (!firstDraw) return true
        firstDraw = false
        return gl.getError() === gl.NO_ERROR
      },
      dispose,
    }
  } catch {
    dispose()
  } finally {
    atlas.bitmap.close()
  }
}
