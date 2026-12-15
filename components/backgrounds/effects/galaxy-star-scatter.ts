const fullscreenVertex = `
#version 300 es

  in vec2 position;

  out vec2 vUv;

  void main() {
    vUv = position * 0.5 + 0.5;
    gl_Position = vec4(position, 0.0, 1.0);
  }
`
const metadataFragment = `
#version 300 es

  precision highp float;
  layout(location=0) out highp vec4 outColor;

  uniform float uTime;
  uniform float uStarSpeed;
  uniform float uHueShift;
  uniform float uSpeed;
  uniform float uSaturation;
  uniform float uTwinkleIntensity;

  #define STAR_COLOR_CUTOFF 0.2
  #define PERIOD 3.0

  float Hash21(vec2 p) {
    p = fract(p * vec2(123.34, 456.21));
    p += dot(p, p + 45.32);
    return fract(p.x * p.y);
  }

  float tri(float x) {
    return abs(fract(x) * 2.0 - 1.0);
  }

  float tris(float x) {
    float t = fract(x);
    return 1.0 - smoothstep(0.0, 1.0, abs(2.0 * t - 1.0));
  }

  float trisn(float x) {
    float t = fract(x);
    return 2.0 * (1.0 - smoothstep(0.0, 1.0, abs(2.0 * t - 1.0))) - 1.0;
  }

  vec3 hsv2rgb(vec3 c) {
    vec4 K = vec4(1.0, 2.0 / 3.0, 1.0 / 3.0, 3.0);
    vec3 p = abs(fract(c.xxx + K.xyz) * 6.0 - K.www);
    return c.z * mix(K.xxx, clamp(p - K.xxx, 0.0, 1.0), c.y);
  }

  void main() {
    vec2 p = floor(gl_FragCoord.xy);
    float layerIndex = floor(p.x / 52.0);
    vec2 cell = p - vec2(layerIndex * 52.0, 0.0) - 26.0;
    vec2 si = cell + floor(layerIndex * 0.25 * 453.32);

    float seed = Hash21(si);
    vec2 pad = vec2(
    tris(seed * 34.0 + uTime * uSpeed / 10.0),
    tris(seed * 38.0 + uTime * uSpeed / 30.0)
    ) - 0.5;
    float size = fract(seed * 345.32);
    float glossLocal = tri(uStarSpeed / (PERIOD * seed + 1.0));
    float flareSize = smoothstep(0.9, 1.0, size) * glossLocal;
    float red = smoothstep(STAR_COLOR_CUTOFF, 1.0, Hash21(si + 1.0)) + STAR_COLOR_CUTOFF;
    float blu = smoothstep(STAR_COLOR_CUTOFF, 1.0, Hash21(si + 3.0)) + STAR_COLOR_CUTOFF;
    float grn = min(red, blu) * seed;
    vec3 base = vec3(red, grn, blu);

    float hue = atan(base.g - base.r, base.b - base.r) / (2.0 * 3.14159) + 0.5;
    hue = fract(hue + uHueShift / 360.0);
    float sat = length(base - vec3(dot(base, vec3(0.299, 0.587, 0.114)))) * uSaturation;
    float val = max(max(base.r, base.g), base.b);
    base = hsv2rgb(vec3(hue, sat, val));

    float twinkle = trisn(uTime * uSpeed + seed * 6.2831) * 0.5 + 1.0;
    twinkle = mix(1.0, twinkle, uTwinkleIntensity);

    // Stock Constellations has a grayscale palette. The display applies the
    // shape and fourth component exactly where each authored star contributed.
    float amplitude = twinkle * size * base.r;
    outColor = vec4(pad, amplitude, flareSize);
  }
`
// The stock Note 8 seed, size, intensity and flare threshold are time-independent.
const seedFragment = `
#version 300 es
precision highp float;
out highp vec4 pixel;
float Hash21(vec2 p) {
  p = fract(p * vec2(123.34, 456.21));
  p += dot(p, p + 45.32);
  return fract(p.x * p.y);
}
void main() {
  vec2 p=floor(gl_FragCoord.xy);
  float layer=floor(p.x/52.0);
  vec2 id=p-vec2(layer*52.0,0.0)-26.0+floor(layer*0.25*453.32);
  float seed=Hash21(id);
  float size=fract(seed*345.32);
  float red=smoothstep(0.2,1.0,Hash21(id+1.0))+0.2;
  float blue=smoothstep(0.2,1.0,Hash21(id+3.0))+0.2;
  float green=min(red,blue)*seed;
  float value=max(max(red,green),blue);
  pixel=vec4(seed,size,value,smoothstep(0.9,1.0,size));
}
`
const cachedSeedMetadataFragment = `
#version 300 es
precision highp float;
uniform highp sampler2D uStarMetadata;
uniform highp float uTime, uStarSpeed, uSpeed, uTwinkleIntensity;
out highp vec4 pixel;
float tri(float x) { return abs(fract(x)*2.0-1.0); }
float tris(float x) { return 1.0-smoothstep(0.0,1.0,abs(2.0*fract(x)-1.0)); }
float trisn(float x) { return 2.0*(1.0-smoothstep(0.0,1.0,abs(2.0*fract(x)-1.0)))-1.0; }
void main() {
  vec4 data=texelFetch(uStarMetadata,ivec2(gl_FragCoord.xy),0);
  float seed=data.x;
  vec2 pad=vec2(tris(seed*34.0+uTime*uSpeed/10.0),tris(seed*38.0+uTime*uSpeed/30.0))-0.5;
  float gloss=tri(uStarSpeed/(3.0*seed+1.0));
  float twinkle=mix(1.0,trisn(uTime*uSpeed+seed*6.2831)*0.5+1.0,uTwinkleIntensity);
  pixel=vec4(pad,twinkle*data.y*data.z,data.w*gloss);
}
`

const scatterVertex = `
#version 300 es
precision highp float;
precision highp int;
in vec2 position;
uniform highp sampler2D uStarMetadata;
uniform vec3 uResolution;
uniform float uTime;
uniform float uStarSpeed;
uniform float uDensity;
uniform float uSpeed;
uniform float uRotationSpeed;
uniform ivec4 uTileSpan;  // x, y, width, or zero width for the stock full atlas.
uniform int uTileLayer;
flat out vec4 cell;
flat out float layerIndex;
flat out highp vec2 rotationPair;
flat out vec4 mapping;
out highp vec2 starUV;
void main() {
  int layer=uTileLayer;
  ivec2 atlasPoint=uTileSpan.xy+ivec2(gl_InstanceID%uTileSpan.z,gl_InstanceID/uTileSpan.z);
  float i=float(layer)*0.25;
  layerIndex=i;
  float depth=fract(i+uStarSpeed*uSpeed);
  float scale=mix(20.0*uDensity,0.5*uDensity,depth);
  // Normalize the descending input before applying the Hermite curve.
  float fade=depth*smoothstep(0.0, 1.0, (1.0 - depth) / (1.0 - 0.9));
  cell=texelFetch(uStarMetadata,atlasPoint+ivec2(layer*52,0),0);
  vec2 center=vec2(atlasPoint) + floor(i*453.32) - 25.5;
  // Each pad stays inside its cell. A radius-one footprint cannot reach
  // beyond that cell or the authored immediate neighbors.
  mapping=vec4(center,scale,fade);
  vec2 footprint=position*1.002;
  starUV=footprint;
  vec2 point=(center+cell.xy-i*453.32+footprint)/scale;
  float angle=uTime*uRotationSpeed;
  rotationPair=vec2(cos(angle),sin(angle));
  mat2 reverseRotation=mat2(rotationPair.x,rotationPair.y,-rotationPair.y,rotationPair.x);
  gl_Position=vec4((reverseRotation*point)*2.0/vec2(uResolution.z,1.0),0.0,1.0);
}
`
const scatterFragment = `
#version 300 es
precision highp float;
uniform vec3 uResolution;
uniform float uTime;
uniform float uRotationSpeed;
uniform float uGlowIntensity;
flat in float layerIndex;
flat in highp vec2 rotationPair;
flat in vec4 cell;
in highp vec2 starUV;
flat in vec4 mapping;
layout(location=0) out highp vec4 outColor;
void main() {
  vec2 delta=starUV;
  // Reconstruct the authored coordinate for flares and inside the bright
  // core. The interpolated offset is equivalent at the dim periphery
  // at this calibrated backing, so avoid that work in its fragments.
  if (cell.a != 0.0 || dot(starUV, starUV) < 0.1225) {
    vec2 uv=(gl_FragCoord.xy-0.5*uResolution.xy)/uResolution.y;
    mat2 forwardRotation=mat2(rotationPair.x,-rotationPair.y,rotationPair.y,rotationPair.x);
    delta=(forwardRotation*uv)*mapping.z+layerIndex*453.32-mapping.xy-cell.xy;
  }
  float d=max(length(delta),0.0001);
  float m=(0.05*uGlowIntensity)/d;
  if (cell.a != 0.0) {
    float rays=smoothstep(0.0,1.0,1.0-abs(delta.x*delta.y*1000.0));
    m+=rays*cell.a*uGlowIntensity;
    delta*=mat2(0.7071,-0.7071,0.7071,0.7071);
    rays=smoothstep(0.0,1.0,1.0-abs(delta.x*delta.y*1000.0));
    m+=rays*0.3*cell.a*uGlowIntensity;
  }
  m*=smoothstep(0.0, 1.0, (1.0 - d) / (1.0 - 0.2));
  outColor=vec4(m*cell.z*mapping.w,0.0,0.0,0.0);
}
`
const resolveFragment = `
#version 300 es
precision highp float;
uniform highp sampler2D uStarMetadata;
layout(location=0) out highp vec4 outColor;
void main() {
  float gray=texelFetch(uStarMetadata,ivec2(gl_FragCoord.xy),0).r;
  vec3 col=vec3(gray);
  float alpha=min(smoothstep(0.0,0.3,length(col)),1.0);
  outColor=vec4(col,alpha);
}
`

const atlasWidth = 208
const atlasHeight = 52
const measuredHeight = 824
const quadVertices = 6

type Geometry = {
  vertexBuffer: WebGLBuffer
  attributePosition: number
}

type FrameTarget = {
  texture: WebGLTexture
  framebuffer: WebGLFramebuffer
}

const names = [
  "uTime", "uStarSpeed", "uDensity", "uSpeed", "uResolution", "uTwinkleIntensity",
  "uGlowIntensity", "uRotationSpeed", "uStarMetadata", "uTileSpan", "uTileLayer",
] as const

type UniformName = typeof names[number]
type Program = {
  handle: WebGLProgram
  uniform: Record<UniformName, WebGLUniformLocation | null>
}

function linkedProgram(gl: WebGL2RenderingContext, position: number, vertexSource: string, fragmentSource: string) {
  const handle = gl.createProgram()
  if (!handle) return null

  const attach = (kind: number, source: string) => {
    const shader = gl.createShader(kind)
    if (!shader) throw Error("Constellations shader allocation failed")
    try {
      gl.shaderSource(shader, source.trimStart())
      gl.compileShader(shader)
      if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) throw Error("Constellations shader could not compile: " + gl.getShaderInfoLog(shader))
      gl.attachShader(handle, shader)
    } finally {
      // Once attached, WebGL retains the shader until the program is released.
      gl.deleteShader(shader)
    }
  }

  try {
    attach(gl.VERTEX_SHADER, vertexSource)
    attach(gl.FRAGMENT_SHADER, fragmentSource)
    gl.bindAttribLocation(handle, position, "position")
    gl.linkProgram(handle)
    if (!gl.getProgramParameter(handle, gl.LINK_STATUS)) throw Error("Constellations shader could not link: " + gl.getProgramInfoLog(handle))
    const uniform = Object.fromEntries(
      names.map(name => [name, gl.getUniformLocation(handle, name)]),
    ) as Program["uniform"]
    return { handle, uniform }
  } catch (error) {
    gl.deleteProgram(handle)
    throw error
  }
}

function frameTarget(gl: WebGL2RenderingContext, width: number, height: number, plane: "metadata" | "light") {
  const texture = gl.createTexture()
  const framebuffer = gl.createFramebuffer()
  try {
    if (!texture || !framebuffer) throw Error("Constellations texture target allocation failed")
    gl.bindTexture(gl.TEXTURE_2D, texture)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE)
    gl.texImage2D(gl.TEXTURE_2D, 0, plane === "light" ? gl.R16F : gl.RGBA32F, width, height, 0,
      plane === "light" ? gl.RED : gl.RGBA, gl.FLOAT, null)
    gl.bindFramebuffer(gl.FRAMEBUFFER, framebuffer)
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, texture, 0)
    // Keep an optional target allocation error out of the authored fallback draw.
    const allocationError = gl.getError()
    if (gl.checkFramebufferStatus(gl.FRAMEBUFFER) !== gl.FRAMEBUFFER_COMPLETE || allocationError !== gl.NO_ERROR) {
      throw Error("Constellations texture target unavailable")
    }
    return { texture, framebuffer }
  } catch (error) {
    if (texture) gl.deleteTexture(texture)
    if (framebuffer) gl.deleteFramebuffer(framebuffer)
    throw error
  }
}

/**
 * Draw the measured, noninteractive stock profile on the shared Clock canvas.
 * Each star contributes only inside its authored radius. The scene's final
 * alpha still comes from total accumulated light, after blending all layers.
 */
export function createMeasuredConstellationsScatter(
  gl: WebGL2RenderingContext,
  geometry: Geometry,
  profile: "moto-browser" | "note8-webview" = "moto-browser",
) {
  const cacheSeeds = profile === "note8-webview"
  const measuredWidth = cacheSeeds ? 1692 : 1464
  if (geometry.attributePosition < 0 || !gl.getExtension("EXT_color_buffer_float")
    || gl.getShaderPrecisionFormat(gl.FRAGMENT_SHADER, gl.HIGH_FLOAT)?.precision !== 23) return null

  const programs: Program[] = []
  const targets: FrameTarget[] = []
  const addProgram = (vertexSource: string, fragmentSource: string) => {
    const program = linkedProgram(gl, geometry.attributePosition, vertexSource, fragmentSource)
    if (!program) throw Error("Constellations program allocation failed")
    programs.push(program)
    return program
  }
  const addTarget = (width: number, height: number, plane: "metadata" | "light") => {
    const target = frameTarget(gl, width, height, plane)
    targets.push(target)
    return target
  }
  const dispose = () => {
    for (const { handle } of programs) gl.deleteProgram(handle)
    for (const { framebuffer, texture } of targets) {
      gl.deleteFramebuffer(framebuffer)
      gl.deleteTexture(texture)
    }
  }

  gl.activeTexture(gl.TEXTURE0)
  let bake: Program, scatter: Program, resolve: Program
  let metadata: FrameTarget, light: FrameTarget
  let seed: FrameTarget | undefined
  let authoredViewport: Int32Array | undefined
  try {
    bake = addProgram(fullscreenVertex, cacheSeeds ? cachedSeedMetadataFragment : metadataFragment)
    scatter = addProgram(scatterVertex, scatterFragment)
    resolve = addProgram(fullscreenVertex, resolveFragment)
    metadata = addTarget(atlasWidth, atlasHeight, "metadata")
    light = addTarget(measuredWidth, measuredHeight, "light")
    if (cacheSeeds) {
      seed = addTarget(atlasWidth, atlasHeight, "metadata")
      const seedProgram = addProgram(fullscreenVertex, seedFragment)
      gl.bindBuffer(gl.ARRAY_BUFFER, geometry.vertexBuffer)
      gl.enableVertexAttribArray(geometry.attributePosition)
      gl.vertexAttribPointer(geometry.attributePosition, 2, gl.FLOAT, false, 0, 0)
      gl.bindFramebuffer(gl.FRAMEBUFFER, seed.framebuffer)
      authoredViewport = gl.getParameter(gl.VIEWPORT) as Int32Array
      gl.viewport(0, 0, atlasWidth, atlasHeight)
      gl.disable(gl.BLEND)
      gl.useProgram(seedProgram.handle)
      gl.drawArrays(gl.TRIANGLES, 0, quadVertices)
      gl.enable(gl.BLEND)
      if (gl.getError() !== gl.NO_ERROR) throw Error("Constellations static seed unavailable")
    }
  } catch {
    dispose()
    return null
  } finally {
    gl.bindFramebuffer(gl.FRAMEBUFFER, null)
    gl.bindTexture(gl.TEXTURE_2D, null)
    // A failed seed pass can return directly to the authored draw.
    if (authoredViewport) gl.viewport(authoredViewport[0], authoredViewport[1], authoredViewport[2], authoredViewport[3])
  }

  let firstDraw = true
  const restoreAuthoredBlend = () => gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA)

  // The scope gate admits only the measured viewport and stock options.
  // These values can stay resident in each program for its lifetime.
  for (const program of [bake, scatter, resolve]) {
    const u = program.uniform
    gl.useProgram(program.handle)
    gl.uniform1f(u.uDensity, 1)
    gl.uniform1f(u.uSpeed, 1)
    gl.uniform3f(u.uResolution, measuredWidth, measuredHeight, measuredWidth / measuredHeight)
    gl.uniform1f(u.uTwinkleIntensity, .3)
    gl.uniform1f(u.uGlowIntensity, .3)
    gl.uniform1f(u.uRotationSpeed, .1)
    gl.uniform1i(u.uStarMetadata, 0)
  }

  function setPhase(program: Program, time: number, starPhase: number) {
    gl.useProgram(program.handle)
    gl.uniform1f(program.uniform.uTime, time)
    gl.uniform1f(program.uniform.uStarSpeed, starPhase)
  }

  function drawStars(time: number, starPhase: number) {
    const angle = time * .1
    const sine = Math.abs(Math.sin(angle)), cosine = Math.abs(Math.cos(angle))
    const halfX = cosine * measuredWidth / (2 * measuredHeight) + sine * .5
    const halfY = sine * measuredWidth / (2 * measuredHeight) + cosine * .5
    const u = scatter.uniform
    for (let layer = 0; layer < 4; layer++) {
      const fraction = layer * .25
      const depth = (fraction + starPhase) % 1
      const scale = 20 + (.5 - 20) * depth
      const origin = (fraction * 453.32) % 1 + 25.5
      // The brightest point can move by half a cell and the curve ends
      // at radius one. Keep a conservative extra margin at the viewport.
      const left = Math.max(0, Math.floor(origin - scale * halfX - 1.51))
      const top = Math.max(0, Math.floor(origin - scale * halfY - 1.51))
      const right = Math.min(52, Math.ceil(origin + scale * halfX + 1.51))
      const bottom = Math.min(52, Math.ceil(origin + scale * halfY + 1.51))
      gl.uniform4i(u.uTileSpan, left, top, right - left, 0)
      gl.uniform1i(u.uTileLayer, layer)
      gl.drawArraysInstanced(gl.TRIANGLES, 0, quadVertices, (right - left) * (bottom - top))
    }
  }

  return {
    draw(width: number, height: number, time: number, starPhase: number) {
      if (width !== measuredWidth || height !== measuredHeight || gl.isContextLost()) return false
      try {
        gl.bindBuffer(gl.ARRAY_BUFFER, geometry.vertexBuffer)
        gl.enableVertexAttribArray(geometry.attributePosition)
        gl.vertexAttribPointer(geometry.attributePosition, 2, gl.FLOAT, false, 0, 0)
        gl.activeTexture(gl.TEXTURE0)
        gl.bindTexture(gl.TEXTURE_2D, seed?.texture ?? null)
        gl.bindFramebuffer(gl.FRAMEBUFFER, metadata.framebuffer)
        gl.viewport(0, 0, atlasWidth, atlasHeight)
        gl.disable(gl.BLEND)
        setPhase(bake, time, starPhase)
        gl.drawArrays(gl.TRIANGLES, 0, quadVertices)

        gl.bindTexture(gl.TEXTURE_2D, metadata.texture)
        gl.bindFramebuffer(gl.FRAMEBUFFER, light.framebuffer)
        gl.viewport(0, 0, width, height)
        gl.clear(gl.COLOR_BUFFER_BIT)
        gl.enable(gl.BLEND)
        gl.blendFunc(gl.ONE, gl.ONE)
        setPhase(scatter, time, starPhase)
        drawStars(time, starPhase)

        gl.bindFramebuffer(gl.FRAMEBUFFER, null)
        gl.bindTexture(gl.TEXTURE_2D, light.texture)
        restoreAuthoredBlend()
        gl.useProgram(resolve.handle)
        gl.clear(gl.COLOR_BUFFER_BIT)
        gl.drawArrays(gl.TRIANGLES, 0, quadVertices)

        if (firstDraw && gl.getError() !== gl.NO_ERROR) return false
        firstDraw = false
        return true
      } catch {
        return false
      } finally {
        gl.bindFramebuffer(gl.FRAMEBUFFER, null)
        gl.viewport(0, 0, width, height)
        gl.bindTexture(gl.TEXTURE_2D, null)
        gl.enable(gl.BLEND)
        restoreAuthoredBlend()
      }
    },
    dispose,
  }
}
