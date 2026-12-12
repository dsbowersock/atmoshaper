export type StarlightTint = readonly [number, number, number]

export type StarlightRayRenderer = {
  drawsCores: boolean
  resize: (width: number, height: number, pixelRatio: number) => void
  addRay: (tailX: number, tailY: number, headX: number, headY: number, width: number, glow: number, alpha: number) => void
  paint: (verifyFrame?: boolean) => boolean
  dispose: () => void
}

const SHADOW_SCALE = 0.55
// These values match the warmed device diagnostic. The gradient ray remains on Canvas.
const HYBRID_BLUR_SCALE = 1.15
const HYBRID_SHADOW_GAIN = 0.75
// Read GL errors after allocation and occasionally during animation, outside the ordinary frame path.
const GPU_ERROR_SAMPLE_FRAMES = 120
const MAX_RAYS = 200
const SHADOW_COMPONENTS = 9
const FULL_RAY_COMPONENTS = 10
const CORNERS = [[0, 0], [1, 0], [0, 1], [1, 0], [1, 1], [0, 1]]

const vertexShader = `
attribute vec2 corner;
attribute vec4 ray;
attribute vec3 shade;
uniform vec2 display;
varying vec2 distanceAlong;
varying vec4 style;
void main(){
  vec2 travel = ray.zw - ray.xy;
  float lengthOfRay = max(0.002, length(travel));
  vec2 unit = travel / lengthOfRay;
  vec2 side = vec2(-unit.y, unit.x);
  float pad = shade.y + 3.5 * shade.x;
  float x = mix(-pad, lengthOfRay + pad, corner.x);
  float y = mix(-pad, pad, corner.y);
  vec2 scene = ray.xy + unit * x + side * y;
  gl_Position = vec4(2.0 * scene.x / display.x - 1.0, 1.0 - 2.0 * scene.y / display.y, 0.0, 1.0);
  distanceAlong = vec2(x, y);
  style = vec4(shade, lengthOfRay);
}
`
const fragmentShader = `
precision highp float;
uniform vec3 tint;
uniform float gain;
uniform float sigmaScale;
varying vec2 distanceAlong;
varying vec4 style;
float normalDensity(float z) {
  return 0.39894228 * exp(-0.5 * z * z);
}
float normalCdf(float z) {
  float x = abs(z) * 0.70710678;
  float t = 1.0 / (1.0 + 0.3275911 * x);
  float polynomial = ((((1.06140543 * t - 1.45315203) * t + 1.42141374) * t - 0.284496736) * t + 0.254829592) * t;
  return 0.5 + 0.5 * sign(z) * (1.0 - polynomial * exp(-x * x));
}

// Integrate a linear gradient segment against a Gaussian centered on the fragment.
float integrateLine(float x, float sigma, float start, float end, float slope, float offset) {
  float low = (start - x) / sigma;
  float high = (end - x) / sigma;
  return (slope * x + offset) * (normalCdf(high) - normalCdf(low))
    + slope * sigma * (normalDensity(low) - normalDensity(high));
}

void main() {
  float sigma = style.x * sigmaScale;
  float radius = style.y;
  float weight = style.z;
  float rayLength = style.w;
  vec2 at = distanceAlong;
  float cut = rayLength * 0.35;
  float firstSegment = integrateLine(at.x, sigma, 0.0, cut, 0.48 / max(0.001, cut), 0.0);
  float slope = 0.52 / max(0.001, rayLength - cut);
  float lastSegment = integrateLine(at.x, sigma, cut, rayLength, slope, 0.48 - slope * cut);
  float across = normalCdf((radius - at.y) / sigma) - normalCdf((-radius - at.y) / sigma);
  vec2 capDistance = (at - vec2(rayLength + radius * 0.424413, 0.0)) / sigma;
  float head = 0.25 * radius * radius / (sigma * sigma) * exp(-0.5 * dot(capDistance, capDistance));
  float halo = max(0.0, weight * gain * ((firstSegment + lastSegment) * across + head));
  gl_FragColor = vec4(tint * halo, halo);
}
`

function attachShader(gl: WebGLRenderingContext, program: WebGLProgram, kind: number, source: string) {
  const shader = gl.createShader(kind)
  if (!shader) return false
  gl.shaderSource(shader, source)
  gl.compileShader(shader)
  const compiled = gl.getShaderParameter(shader, gl.COMPILE_STATUS)
  if (compiled) gl.attachShader(program, shader)
  gl.deleteShader(shader)
  return compiled
}

/** Renders Clock rays, with the earlier shadow-only batch available to the dev comparison. */
export function createStarlightWebGLRenderer(
  source: HTMLCanvasElement,
  tint: StarlightTint,
  onContextLost: () => void,
  drawsCores = true,
): StarlightRayRenderer | undefined {
  if (!drawsCores && !CSS.supports("mix-blend-mode", "plus-lighter")) return undefined

  const canvas = document.createElement("canvas")
  let context: WebGLRenderingContext | null
  try {
    context = canvas.getContext("webgl", { alpha: true, premultipliedAlpha: true, antialias: false })
  } catch {
    return undefined
  }
  if (!context) return undefined
  const gl = context
  // Each instance owns its WebGL context. Release it before another settings
  // change can consume the device's active-context budget.
  const releaseContext = () => {
    if (!gl.isContextLost()) gl.getExtension("WEBGL_lose_context")?.loseContext()
  }
  const viewportLimits = gl.getParameter(gl.MAX_VIEWPORT_DIMS) as Int32Array | null
  if (!viewportLimits?.[0] || !viewportLimits[1]) {
    releaseContext()
    return undefined
  }
  const [maxWidth, maxHeight] = viewportLimits

  const components = drawsCores ? FULL_RAY_COMPONENTS : SHADOW_COMPONENTS
  const program = gl.createProgram()
  const buffer = gl.createBuffer()
  let coreTarget: ReturnType<typeof createCoreTarget>
  const dispose = () => {
    canvas.removeEventListener("webglcontextlost", onContextLost)
    canvas.remove()
    gl.deleteBuffer(buffer)
    gl.deleteProgram(program)
    coreTarget?.dispose()
    releaseContext()
  }

  if (!program || !buffer
    || !attachShader(gl, program, gl.VERTEX_SHADER, vertexShader)
    || !attachShader(gl, program, gl.FRAGMENT_SHADER, fragmentShader)) {
    dispose()
    return undefined
  }
  gl.linkProgram(program)
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
    dispose()
    return undefined
  }

  const attributes = getRayAttributes(gl, program)
  if (!attributes) {
    dispose()
    return undefined
  }
  if (drawsCores) {
    coreTarget = createCoreTarget(gl, source, tint, buffer)
    if (!coreTarget) {
      dispose()
      return undefined
    }
  }

  const bindShadows = () => {
    gl.useProgram(program)
    gl.bindBuffer(gl.ARRAY_BUFFER, buffer)
    bindRayAttributes(gl, attributes, components, 3)
  }
  bindShadows()

  const display = gl.getUniformLocation(program, "display")
  gl.uniform3f(gl.getUniformLocation(program, "tint"), tint[0] / 255, tint[1] / 255, tint[2] / 255)
  gl.uniform1f(gl.getUniformLocation(program, "gain"), drawsCores ? 1.05 : HYBRID_SHADOW_GAIN)
  gl.uniform1f(gl.getUniformLocation(program, "sigmaScale"), drawsCores ? 1 : HYBRID_BLUR_SCALE)
  gl.enable(gl.BLEND)
  gl.blendFunc(gl.ONE, gl.ONE)
  gl.clearColor(0, 0, 0, 0)

  const vertices = new Float32Array(MAX_RAYS * CORNERS.length * components)
  let offset = 0
  let pixelRatio = 1
  let framesUntilCheck = 0
  let sizeAccepted = true
  canvas.dataset.starlightShadows = ""
  canvas.dataset.webglContextFallback = "canvas-2d"
  canvas.style.cssText = "position:absolute;inset:0;width:100%;height:100%;pointer-events:none"
  if (!coreTarget) canvas.style.mixBlendMode = "plus-lighter"
  canvas.addEventListener("webglcontextlost", onContextLost)
  source.after(canvas)

  return {
    drawsCores,
    resize(width, height, sourcePixelRatio) {
      pixelRatio = sourcePixelRatio
      const scale = Math.min(SHADOW_SCALE, maxWidth / width, maxHeight / height)
      const backingWidth = Math.max(1, Math.round(width * scale))
      const backingHeight = Math.max(1, Math.round(height * scale))
      if (coreTarget) {
        sizeAccepted = source.width <= maxWidth && source.height <= maxHeight
          && coreTarget.resize(canvas, backingWidth, backingHeight, width, height, sourcePixelRatio)
        bindShadows()
      } else {
        if (canvas.width !== backingWidth) canvas.width = backingWidth
        if (canvas.height !== backingHeight) canvas.height = backingHeight
        gl.viewport(0, 0, gl.drawingBufferWidth, gl.drawingBufferHeight)
      }
      gl.uniform2f(display, width, height)
      framesUntilCheck = 0
    },
    addRay(tailX, tailY, headX, headY, lineWidth, glow, alpha) {
      if (offset >= vertices.length) return
      // Canvas shadowBlur ignores its transform. Convert the measured blur to CSS pixels.
      const sigma = Math.max(0.8, glow / (2 * pixelRatio))
      const strength = alpha * Math.min(0.82, alpha)
      for (const [cornerX, cornerY] of CORNERS) {
        vertices[offset++] = cornerX
        vertices[offset++] = cornerY
        vertices[offset++] = tailX
        vertices[offset++] = tailY
        vertices[offset++] = headX
        vertices[offset++] = headY
        vertices[offset++] = sigma
        vertices[offset++] = lineWidth / 2
        vertices[offset++] = strength
        if (drawsCores) vertices[offset++] = alpha
      }
    },
    paint(verifyFrame = false) {
      if (!sizeAccepted) return false
      if (coreTarget) {
        coreTarget.beginShadows()
        bindShadows()
      }
      gl.clear(gl.COLOR_BUFFER_BIT)
      gl.bufferData(gl.ARRAY_BUFFER, vertices.subarray(0, offset), gl.DYNAMIC_DRAW)
      const count = offset / components
      gl.drawArrays(gl.TRIANGLES, 0, count)
      coreTarget?.paint(count)
      offset = 0
      if (!verifyFrame && framesUntilCheck > 0) {
        framesUntilCheck -= 1
        return true
      }
      framesUntilCheck = GPU_ERROR_SAMPLE_FRAMES - 1
      return gl.drawingBufferWidth > 0 && gl.drawingBufferHeight > 0
        && !gl.isContextLost() && gl.getError() === gl.NO_ERROR
    },
    dispose,
  }
}

const coreVertexShader = `
attribute vec2 corner;
attribute vec4 ray;
attribute vec4 shade;
uniform vec2 display;
varying vec2 distanceAlong;
varying vec3 style;
void main() {
  vec2 travel = ray.zw - ray.xy;
  float rayLength = length(travel);
  vec2 unit = rayLength > 0.000001 ? travel / rayLength : vec2(1.0, 0.0);
  vec2 side = vec2(-unit.y, unit.x);
  float pad = shade.y + 1.0;
  float x = mix(-pad, rayLength + pad, corner.x);
  float y = mix(-pad, pad, corner.y);
  vec2 scene = ray.xy + unit * x + side * y;
  gl_Position = vec4(2.0 * scene.x / display.x - 1.0, 1.0 - 2.0 * scene.y / display.y, 0.0, 1.0);
  distanceAlong = vec2(x, y);
  style = vec3(shade.y, shade.w, rayLength);
}
`

const coreFragmentShader = `
precision highp float;
uniform vec3 tint;
uniform float pixelRatio;
varying vec2 distanceAlong;
varying vec3 style;
void main() {
  float rayLength = style.z;
  float along = clamp(distanceAlong.x, 0.0, rayLength);
  float progress = along / max(0.000001, rayLength);
  float weight = progress < 0.35
    ? progress * (0.48 / 0.35)
    : 0.48 + (progress - 0.35) * (0.52 / 0.65);
  vec2 distanceFromSegment = vec2(distanceAlong.x - along, distanceAlong.y);
  float coverage = clamp((style.x - length(distanceFromSegment)) * pixelRatio + 0.5, 0.0, 1.0);
  float alpha = weight * style.y * coverage;
  gl_FragColor = vec4(tint * alpha, alpha);
}
`

const compositeVertexShader = `
attribute vec2 corner;
varying vec2 textureCoordinates;
void main() {
  textureCoordinates = corner * 0.5 + 0.5;
  gl_Position = vec4(corner, 0.0, 1.0);
}
`

const compositeFragmentShader = `
precision mediump float;
varying vec2 textureCoordinates;
uniform sampler2D shadows;
uniform sampler2D backdrop;
void main() {
  vec3 base = texture2D(backdrop, textureCoordinates).rgb;
  vec3 halo = texture2D(shadows, textureCoordinates).rgb;
  gl_FragColor = vec4(base + halo, 1.0);
}
`

function getRayAttributes(gl: WebGLRenderingContext, program: WebGLProgram) {
  const corner = gl.getAttribLocation(program, "corner")
  const ray = gl.getAttribLocation(program, "ray")
  const shade = gl.getAttribLocation(program, "shade")
  return corner < 0 || ray < 0 || shade < 0 ? undefined : { corner, ray, shade }
}

function bindRayAttributes(
  gl: WebGLRenderingContext,
  attributes: NonNullable<ReturnType<typeof getRayAttributes>>,
  components: number,
  shadeSize: number,
) {
  const bytes = Float32Array.BYTES_PER_ELEMENT
  const stride = components * bytes
  for (const [index, size, offset] of [
    [attributes.corner, 2, 0], [attributes.ray, 4, 2], [attributes.shade, shadeSize, 6],
  ]) {
    gl.enableVertexAttribArray(index)
    gl.vertexAttribPointer(index, size, gl.FLOAT, false, stride, offset * bytes)
  }
}

function makeProgram(gl: WebGLRenderingContext, vertex: string, fragment: string) {
  const program = gl.createProgram()
  if (!program) return undefined
  if (attachShader(gl, program, gl.VERTEX_SHADER, vertex)
    && attachShader(gl, program, gl.FRAGMENT_SHADER, fragment)) {
    gl.linkProgram(program)
    if (gl.getProgramParameter(program, gl.LINK_STATUS)) return program
  }
  gl.deleteProgram(program)
  return undefined
}

function setSampling(gl: WebGLRenderingContext) {
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR)
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR)
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE)
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE)
}

/** Keeps the halos in a smaller framebuffer and uploads the reference backdrop only after resize. */
function createCoreTarget(
  gl: WebGLRenderingContext,
  source: HTMLCanvasElement,
  tint: StarlightTint,
  rayBuffer: WebGLBuffer,
) {
  const core = makeProgram(gl, coreVertexShader, coreFragmentShader)
  const composite = makeProgram(gl, compositeVertexShader, compositeFragmentShader)
  const corners = gl.createBuffer()
  const shadows = gl.createTexture()
  const backdrop = gl.createTexture()
  const framebuffer = gl.createFramebuffer()
  const dispose = () => {
    gl.deleteBuffer(corners)
    gl.deleteTexture(shadows)
    gl.deleteTexture(backdrop)
    gl.deleteFramebuffer(framebuffer)
    if (core) gl.deleteProgram(core)
    if (composite) gl.deleteProgram(composite)
  }

  if (!core || !composite || !corners || !shadows || !backdrop || !framebuffer) {
    dispose()
    return undefined
  }
  const rayAttributes = getRayAttributes(gl, core)
  const compositeCorner = gl.getAttribLocation(composite, "corner")
  if (!rayAttributes || compositeCorner < 0) {
    dispose()
    return undefined
  }
  gl.bindBuffer(gl.ARRAY_BUFFER, corners)
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW)
  gl.bindTexture(gl.TEXTURE_2D, shadows)
  setSampling(gl)
  gl.activeTexture(gl.TEXTURE1)
  gl.bindTexture(gl.TEXTURE_2D, backdrop)
  setSampling(gl)
  gl.activeTexture(gl.TEXTURE0)

  gl.useProgram(composite)
  gl.uniform1i(gl.getUniformLocation(composite, "backdrop"), 1)
  gl.useProgram(core)
  gl.uniform3f(gl.getUniformLocation(core, "tint"), tint[0] / 255, tint[1] / 255, tint[2] / 255)
  const display = gl.getUniformLocation(core, "display")
  const antialiasScale = gl.getUniformLocation(core, "pixelRatio")
  const maxTextureSize = gl.getParameter(gl.MAX_TEXTURE_SIZE) as number
  let haloWidth = 1
  let haloHeight = 1
  let uploadBackdrop = true

  return {
    resize(canvas: HTMLCanvasElement, width: number, height: number, cssWidth: number, cssHeight: number, ratio: number) {
      if (source.width > maxTextureSize || source.height > maxTextureSize) return false
      if (canvas.width !== source.width) canvas.width = source.width
      if (canvas.height !== source.height) canvas.height = source.height
      if (gl.drawingBufferWidth !== source.width || gl.drawingBufferHeight !== source.height) return false

      haloWidth = width
      haloHeight = height
      uploadBackdrop = true
      gl.bindTexture(gl.TEXTURE_2D, shadows)
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, width, height, 0, gl.RGBA, gl.UNSIGNED_BYTE, null)
      // Attach the allocated halo storage after the canvas and texture are sized.
      // Some Android WebViews leave an earlier attachment missing.
      gl.bindFramebuffer(gl.FRAMEBUFFER, framebuffer)
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, shadows, 0)
      const complete = gl.checkFramebufferStatus(gl.FRAMEBUFFER) === gl.FRAMEBUFFER_COMPLETE
      gl.bindFramebuffer(gl.FRAMEBUFFER, null)
      gl.useProgram(core)
      gl.uniform2f(display, cssWidth, cssHeight)
      gl.uniform1f(antialiasScale, ratio)
      return complete
    },
    beginShadows() {
      gl.bindFramebuffer(gl.FRAMEBUFFER, framebuffer)
      gl.viewport(0, 0, haloWidth, haloHeight)
    },
    paint(count: number) {
      if (uploadBackdrop) {
        // Canvas pixels start at the top while the halo texture is rendered in WebGL coordinates.
        gl.activeTexture(gl.TEXTURE1)
        gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true)
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, source)
        gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false)
        gl.activeTexture(gl.TEXTURE0)
        uploadBackdrop = false
      }
      gl.bindFramebuffer(gl.FRAMEBUFFER, null)
      gl.viewport(0, 0, gl.drawingBufferWidth, gl.drawingBufferHeight)
      gl.disable(gl.BLEND)
      gl.useProgram(composite)
      gl.bindBuffer(gl.ARRAY_BUFFER, corners)
      gl.enableVertexAttribArray(compositeCorner)
      gl.vertexAttribPointer(compositeCorner, 2, gl.FLOAT, false, 0, 0)
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4)

      gl.enable(gl.BLEND)
      gl.useProgram(core)
      gl.bindBuffer(gl.ARRAY_BUFFER, rayBuffer)
      bindRayAttributes(gl, rayAttributes, FULL_RAY_COMPONENTS, 4)
      gl.drawArrays(gl.TRIANGLES, 0, count)
    },
    dispose,
  }
}
