import type { CellCoverage } from "./pixel-liquid-cell-coverage"

const vertexSource = `
  attribute vec2 point;
  void main() { gl_Position = vec4(point, 0., 1.); }
`

const fragmentSource = (coverage: CellCoverage) => `
  precision highp float;
  uniform sampler2D cells, xCoverage, yCoverage;
  uniform vec2 size, grid;
  uniform vec3 background;

  float edgeCoverage(float x, float y) {
    return ${coverage === "minimum" ? "min(x, y)" : "x * y"};
  }

  vec3 over(vec3 below, float xCell, float yCell, float coverage) {
    if (coverage == 0.) return below;
    vec4 cell = texture2D(cells, (vec2(xCell, yCell) * 255. + .5) / grid);
    return mix(below, cell.rgb, cell.a * coverage);
  }

  void main() {
    vec4 x = texture2D(xCoverage, vec2(gl_FragCoord.x / size.x, .5));
    vec4 y = texture2D(yCoverage, vec2((size.y - gl_FragCoord.y) / size.y, .5));
    vec3 color = over(background, x.r, y.r, edgeCoverage(x.g, y.g));
    color = over(color, x.b, y.r, edgeCoverage(x.a, y.g));
    color = over(color, x.r, y.b, edgeCoverage(x.g, y.a));
    color = over(color, x.b, y.b, edgeCoverage(x.a, y.a));
    gl_FragColor = vec4(color, 1.);
  }
`


/** Stores up to two Canvas rectangles per backed pixel in original fill order.
 * Each interval uses the authored CSS integer rectangle and original DPR. */
function axisCoverage(length: number, count: number, pitch: number, span: number, ratio: number) {
  const bytes = new Uint8Array(length * 4)
  const occupied = new Uint8Array(length)
  for (let index = 0; index < count; index++) {
    const cssStart = Math.floor(index * pitch)
    const start = cssStart * ratio
    const end = (cssStart + span) * ratio
    for (let pixel = Math.floor(start); pixel < Math.min(length, Math.ceil(end)); pixel++) {
      const amount = Math.min(pixel + 1, end) - Math.max(pixel, start)
      if (amount <= 0) continue
      const occurrence = occupied[pixel]++
      if (occurrence >= 2) throw new Error("Unsupported overlapping Simulation cell geometry")
      const offset = pixel * 4 + occurrence * 2
      bytes[offset] = index
      bytes[offset + 1] = Math.round(amount * 255)
    }
  }
  return bytes
}

/** Uses an optional WebGL 1 surface while leaving the authored Canvas glow
 * and fallback available on the existing visible Canvas. */
export function createCellPass(coverage: CellCoverage) {
  const surface = document.createElement("canvas")
  const gl = surface.getContext("webgl", {
    alpha: false, antialias: false, depth: false, stencil: false,
    premultipliedAlpha: false, preserveDrawingBuffer: false,
  })
  if (!gl || !gl.getShaderPrecisionFormat(gl.FRAGMENT_SHADER, gl.HIGH_FLOAT)?.precision) return
  const shaders: WebGLShader[] = []
  const textures: WebGLTexture[] = []
  const program = gl.createProgram()
  const buffer = gl.createBuffer()
  const dispose = () => {
    for (const texture of textures) gl.deleteTexture(texture)
    for (const shader of shaders) gl.deleteShader(shader)
    if (program) gl.deleteProgram(program)
    if (buffer) gl.deleteBuffer(buffer)
    surface.width = surface.height = 1
  }
  try {
    if (!program || !buffer) throw new Error("Simulation GPU allocation failed")
    for (const [kind, source] of [[gl.VERTEX_SHADER, vertexSource], [gl.FRAGMENT_SHADER, fragmentSource(coverage)]] as const) {
      const shader = gl.createShader(kind)
      if (!shader) throw new Error("Simulation shader allocation failed")
      shaders.push(shader)
      gl.shaderSource(shader, source)
      gl.compileShader(shader)
      if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(shader) || "Shader failed")
      gl.attachShader(program, shader)
    }
    gl.bindAttribLocation(program, 0, "point")
    gl.linkProgram(program)
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(program) || "Link failed")
    gl.useProgram(program)
    gl.disable(gl.DITHER)
    gl.bindBuffer(gl.ARRAY_BUFFER, buffer)
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW)
    gl.enableVertexAttribArray(0)
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0)
    const uniforms = Object.fromEntries(["cells", "xCoverage", "yCoverage", "size", "grid", "background"].map(name =>
      [name, gl.getUniformLocation(program, name)]
    ))
    const bindCellTexture = (index: number) => {
      gl.activeTexture(gl.TEXTURE0 + index)
      gl.bindTexture(gl.TEXTURE_2D, textures[index])
    }
    for (const [index, name] of ["cells", "xCoverage", "yCoverage"].entries()) {
      const texture = gl.createTexture()
      if (!texture) throw new Error("Simulation texture allocation failed")
      textures.push(texture)
      bindCellTexture(index)
      gl.uniform1i(uniforms[name], index)
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST)
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST)
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE)
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE)
    }
    const maxTexture = gl.getParameter(gl.MAX_TEXTURE_SIZE)
    let sizeKey = ""
    let colors = new Uint8Array(0)
    let checkDraw = false
    return {
      surface,
      dispose,
      prepare(width: number, height: number, cols: number, rows: number, cellWidth: number, cellHeight: number,
        pixelWidth: number, pixelHeight: number, ratio: number, bg: [number, number, number]) {
        if ((ratio !== 1 && ratio !== 1.5) || gl.isContextLost() || width > maxTexture || height > maxTexture || cellWidth < 2 || cellHeight < 2) return
        const nextKey = [width, height, cols, rows, cellWidth, cellHeight, pixelWidth, pixelHeight, ratio].join(":")
        if (nextKey === sizeKey) return colors
        surface.width = width
        surface.height = height
        if (gl.drawingBufferWidth !== width || gl.drawingBufferHeight !== height) return
        gl.viewport(0, 0, width, height)
        gl.uniform2f(uniforms.size, width, height)
        gl.uniform2f(uniforms.grid, cols, rows)
        gl.uniform3f(uniforms.background, bg[0] / 255, bg[1] / 255, bg[2] / 255)
        colors = new Uint8Array(cols * rows * 4)
        bindCellTexture(0)
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, cols, rows, 0, gl.RGBA, gl.UNSIGNED_BYTE, null)
        bindCellTexture(1)
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, width, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE,
          axisCoverage(width, cols, cellWidth, pixelWidth, ratio))
        bindCellTexture(2)
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, height, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE,
          axisCoverage(height, rows, cellHeight, pixelHeight, ratio))
        if (gl.getError() !== gl.NO_ERROR) return
        sizeKey = nextKey
        checkDraw = true
        return colors
      },
      present(cols: number, rows: number) {
        if (gl.isContextLost()) return false
        bindCellTexture(0)
        gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, cols, rows, gl.RGBA, gl.UNSIGNED_BYTE, colors)
        gl.drawArrays(gl.TRIANGLES, 0, 3)
        if (!checkDraw) return true
        checkDraw = false
        return gl.getError() === gl.NO_ERROR
      },
    }
  } catch {
    dispose()
  }
}
