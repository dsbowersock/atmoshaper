import type { StarlightRayShadowFactory } from "@/components/backgrounds/effects/massage-lab-light-speed-background"

const SHADOW_SCALE = 0.55
// These values match the warmed device diagnostic. The gradient ray remains on Canvas.
const BLUR_SCALE = 1.15
const SHADOW_GAIN = 0.75
const MAX_RAYS = 200
const COMPONENTS = 9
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

/** Draws one bounded batch of analytical shadows over the existing Canvas ray gradients. */
export const createStarlightShadows = ((source, tint, onContextLost) => {
  if (!CSS.supports("mix-blend-mode", "plus-lighter")) return undefined

  const canvas = document.createElement("canvas")
  const gl = canvas.getContext("webgl", { alpha: true, premultipliedAlpha: true, antialias: false })
  if (!gl) return undefined
  const viewportLimits = gl.getParameter(gl.MAX_VIEWPORT_DIMS) as Int32Array | null
  if (!viewportLimits?.[0] || !viewportLimits[1]) return undefined
  const [maxWidth, maxHeight] = viewportLimits

  const program = gl.createProgram()
  const buffer = gl.createBuffer()
  const dispose = () => {
    canvas.removeEventListener("webglcontextlost", onContextLost)
    canvas.remove()
    gl.deleteBuffer(buffer)
    gl.deleteProgram(program)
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

  gl.useProgram(program)
  gl.bindBuffer(gl.ARRAY_BUFFER, buffer)
  for (const [name, size, offset] of [["corner", 2, 0], ["ray", 4, 2], ["shade", 3, 6]] as const) {
    const index = gl.getAttribLocation(program, name)
    if (index < 0) {
      dispose()
      return undefined
    }
    gl.enableVertexAttribArray(index)
    gl.vertexAttribPointer(index, size, gl.FLOAT, false, COMPONENTS * 4, offset * 4)
  }

  const display = gl.getUniformLocation(program, "display")
  gl.uniform3f(gl.getUniformLocation(program, "tint"), tint[0] / 255, tint[1] / 255, tint[2] / 255)
  gl.uniform1f(gl.getUniformLocation(program, "gain"), SHADOW_GAIN)
  gl.uniform1f(gl.getUniformLocation(program, "sigmaScale"), BLUR_SCALE)
  gl.enable(gl.BLEND)
  gl.blendFunc(gl.ONE, gl.ONE)
  gl.clearColor(0, 0, 0, 0)

  const vertices = new Float32Array(MAX_RAYS * CORNERS.length * COMPONENTS)
  let offset = 0
  let pixelRatio = 1
  let needsFirstPaint = true
  canvas.dataset.starlightShadows = ""
  canvas.style.cssText = "position:absolute;inset:0;width:100%;height:100%;pointer-events:none;mix-blend-mode:plus-lighter"
  canvas.addEventListener("webglcontextlost", onContextLost)
  source.after(canvas)

  return {
    resize(width, height, sourcePixelRatio) {
      pixelRatio = sourcePixelRatio
      const scale = Math.min(SHADOW_SCALE, maxWidth / width, maxHeight / height)
      const backingWidth = Math.max(1, Math.round(width * scale))
      const backingHeight = Math.max(1, Math.round(height * scale))
      if (canvas.width !== backingWidth) canvas.width = backingWidth
      if (canvas.height !== backingHeight) canvas.height = backingHeight
      gl.viewport(0, 0, gl.drawingBufferWidth, gl.drawingBufferHeight)
      gl.uniform2f(display, width, height)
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
      }
    },
    paint() {
      gl.clear(gl.COLOR_BUFFER_BIT)
      gl.bufferData(gl.ARRAY_BUFFER, vertices.subarray(0, offset), gl.DYNAMIC_DRAW)
      gl.drawArrays(gl.TRIANGLES, 0, offset / COMPONENTS)
      offset = 0
      if (!needsFirstPaint) return true
      needsFirstPaint = false
      return gl.drawingBufferWidth > 0 && gl.drawingBufferHeight > 0
        && !gl.isContextLost() && gl.getError() === gl.NO_ERROR
    },
    dispose,
  }
}) satisfies StarlightRayShadowFactory
