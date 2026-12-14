import type { MassageLabGalaxyOptions } from "./css-backgrounds"

type SharedGalaxyGeometry = {
  vertexShader: WebGLShader
  vertexBuffer: WebGLBuffer
  attributePosition: number
}

type PackedProgram = {
  program: WebGLProgram
  uniforms: Record<string, WebGLUniformLocation | null>
}

type PackedResources = {
  bake?: PackedProgram
  visible?: PackedProgram
  framebuffer?: WebGLFramebuffer | null
  texture?: WebGLTexture | null
}

const measuredOptions: Required<MassageLabGalaxyOptions> = {
  focalX: 0.5, focalY: 0.5, rotationDeg: 0, starSpeed: 0.5, density: 1, hueShift: 140, speed: 1,
  mouseInteraction: true, glowIntensity: 0.3, saturation: 0, mouseRepulsion: true, repulsionStrength: 2,
  twinkleIntensity: 0.3, rotationSpeed: 0.1, autoCenterRepulsion: 0, transparent: true,
}

/** Packing and atlas coverage apply only to the measured grayscale stock scene. */
export function isMeasuredGalaxyOptions(options: Required<MassageLabGalaxyOptions>) {
  return (Object.keys(measuredOptions) as Array<keyof MassageLabGalaxyOptions>)
    .every(key => options[key] === measuredOptions[key])
}

// Four 52x52 tiles cover the measured rotating viewport plus neighbor cells.
// Bottom rows store high pad, size and flare. Top rows store grayscale,
// low pad and twinkle. Splitting the pad preserves localized star cores.
const bakeFragmentSource = `
  precision highp float;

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
    float upper = floor(p.y / 52.0);
    vec2 cell = p - vec2(layerIndex * 52.0, upper * 52.0) - 26.0;
    vec2 si = cell + floor(layerIndex * 0.25 * 453.32);

    float seed = Hash21(si);
    vec2 pad = vec2(
      tris(seed * 34.0 + uTime * uSpeed / 10.0),
      tris(seed * 38.0 + uTime * uSpeed / 30.0)
    ) - 0.5;
    // The dyadic high part survives an ESSL100 mediump color output.
    vec2 padInt = floor(pad * 2048.0);
    vec2 padHigh = padInt / 2048.0;
    vec2 padLow = pad * 2048.0 - padInt;
    if (upper == 0.0) {
      float size = fract(seed * 345.32);
      float glossLocal = tri(uStarSpeed / (PERIOD * seed + 1.0));
      float flareSize = smoothstep(0.9, 1.0, size) * glossLocal;

      gl_FragColor = vec4(padHigh, size, flareSize);
    } else {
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

      gl_FragColor = vec4(base.r, padLow, twinkle);
    }
  }
`
const displayFragmentSource = `
  precision highp float;

  uniform float uTime;
  uniform vec3 uResolution;
  uniform vec2 uFocal;
  uniform vec2 uRotation;
  uniform float uStarSpeed;
  uniform float uDensity;
  uniform float uSpeed;
  uniform vec2 uMouse;
  uniform float uGlowIntensity;
  uniform bool uMouseRepulsion;
  uniform float uRotationSpeed;
  uniform float uRepulsionStrength;
  uniform float uMouseActiveFactor;
  uniform float uAutoCenterRepulsion;
  uniform bool uTransparent;

  varying vec2 vUv;
  uniform highp sampler2D uStarMetadata;

  #define NUM_LAYER 4.0
  #define MAT45 mat2(0.7071, -0.7071, 0.7071, 0.7071)

  float Star(vec2 uv, float flare) {
    float d = max(length(uv), 0.0001);
    float m = (0.05 * uGlowIntensity) / d;
    float rays = smoothstep(0.0, 1.0, 1.0 - abs(uv.x * uv.y * 1000.0));
    m += rays * flare * uGlowIntensity;
    uv *= MAT45;
    rays = smoothstep(0.0, 1.0, 1.0 - abs(uv.x * uv.y * 1000.0));
    m += rays * 0.3 * flare * uGlowIntensity;
    m *= smoothstep(0.0, 1.0, (1.0 - d) / (1.0 - 0.2));
    return m;
  }

  vec3 StarLayer(vec2 uv, float layerIndex) {
    vec3 col = vec3(0.0);
    vec2 gv = fract(uv) - 0.5;
    vec2 id = floor(uv);
    float base = floor(layerIndex * 0.25 * 453.32);

    for (int y = -1; y <= 1; y++) {
      for (int x = -1; x <= 1; x++) {
        vec2 offset = vec2(float(x), float(y));
        vec2 si = id + offset;
        vec2 index = si - base + vec2(layerIndex * 52.0, 0.0) + 26.5;
        vec4 shape = texture2D(uStarMetadata, index / vec2(208.0, 104.0));
        vec4 color = texture2D(uStarMetadata, (index + vec2(0.0, 52.0)) / vec2(208.0, 104.0));
        vec2 pad = shape.xy + color.gb / 2048.0;
        vec2 starUV = gv - offset - pad;
        float star = Star(starUV, shape.a);
        star *= color.a;
        col += star * shape.z * vec3(color.r);
      }
    }
    return col;
  }
  void main() {
    vec2 focalPx = uFocal * uResolution.xy;
    vec2 uv = (vUv * uResolution.xy - focalPx) / uResolution.y;
    vec2 mouseNorm = uMouse - vec2(0.5);

    if (uAutoCenterRepulsion > 0.0) {
      float centerDist = length(uv);
      vec2 centerDir = centerDist > 0.0001 ? uv / centerDist : vec2(0.0);
      vec2 repulsion = centerDir * (uAutoCenterRepulsion / (centerDist + 0.1));
      uv += repulsion * 0.05;
    } else if (uMouseRepulsion) {
      vec2 mousePosUV = (uMouse * uResolution.xy - focalPx) / uResolution.y;
      vec2 mouseDelta = uv - mousePosUV;
      float mouseDist = length(mouseDelta);
      vec2 mouseDir = mouseDist > 0.0001 ? mouseDelta / mouseDist : vec2(0.0);
      vec2 repulsion = mouseDir * (uRepulsionStrength / (mouseDist + 0.1));
      uv += repulsion * 0.05 * uMouseActiveFactor;
    } else {
      vec2 mouseOffset = mouseNorm * 0.1 * uMouseActiveFactor;
      uv += mouseOffset;
    }

    float autoRotAngle = uTime * uRotationSpeed;
    mat2 autoRot = mat2(cos(autoRotAngle), -sin(autoRotAngle), sin(autoRotAngle), cos(autoRotAngle));
    uv = autoRot * uv;
    uv = mat2(uRotation.x, -uRotation.y, uRotation.y, uRotation.x) * uv;

    vec3 col = vec3(0.0);

    for (float i = 0.0; i < 1.0; i += 1.0 / NUM_LAYER) {
      float depth = fract(i + uStarSpeed * uSpeed);
      float scale = mix(20.0 * uDensity, 0.5 * uDensity, depth);
      float fade = depth * smoothstep(0.0, 1.0, (1.0 - depth) / (1.0 - 0.9));
      col += StarLayer(uv * scale + i * 453.32, i * 4.0) * fade;
    }

    if (uTransparent) {
      float alpha = length(col);
      alpha = smoothstep(0.0, 0.3, alpha);
      alpha = min(alpha, 1.0);
      gl_FragColor = vec4(col, alpha);
    } else {
      gl_FragColor = vec4(col, 1.0);
    }
  }
`

const widthOfAtlas = 208
const heightOfAtlas = 104

function program(gl: WebGLRenderingContext, original: SharedGalaxyGeometry, fragment: string) {
  const shader = gl.createShader(gl.FRAGMENT_SHADER)
  if (!shader) throw Error("Atlas fragment allocation failed")
  let result: WebGLProgram | null = null
  try {
    gl.shaderSource(shader, fragment)
    gl.compileShader(shader)
    if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) throw Error("Atlas shader compile failed: " + gl.getShaderInfoLog(shader))
    const linked = gl.createProgram()
    if (!linked) throw Error("Atlas program allocation failed")
    result = linked
    gl.attachShader(linked, original.vertexShader)
    gl.attachShader(linked, shader)
    gl.bindAttribLocation(linked, original.attributePosition, "position")
    gl.linkProgram(linked)
    if (!gl.getProgramParameter(linked, gl.LINK_STATUS)) throw Error("Atlas link failed: " + gl.getProgramInfoLog(linked))
    const names = ["Time","Resolution","Focal","Rotation","StarSpeed","Density","HueShift","Speed","Mouse",
      "GlowIntensity","Saturation","MouseRepulsion","TwinkleIntensity","RotationSpeed","RepulsionStrength",
      "MouseActiveFactor","AutoCenterRepulsion","Transparent","StarMetadata"]
    const uniforms = Object.fromEntries(names.map(key => [key, gl.getUniformLocation(linked,"u"+key)]))
    return {program:linked, uniforms}
  } catch (error) {
    if (result) gl.deleteProgram(result)
    throw error
  } finally {
    gl.deleteShader(shader)
  }
}

function release(gl: WebGLRenderingContext, atlas: PackedResources) {
  if (atlas.bake) gl.deleteProgram(atlas.bake.program)
  if (atlas.visible) gl.deleteProgram(atlas.visible.program)
  if (atlas.framebuffer) gl.deleteFramebuffer(atlas.framebuffer)
  if (atlas.texture) gl.deleteTexture(atlas.texture)
}

function initialize(gl: WebGLRenderingContext, original: SharedGalaxyGeometry) {
  const atlas: PackedResources = {}
  try {
    if (!gl.getExtension("OES_texture_float") || !gl.getExtension("WEBGL_color_buffer_float"))
      throw Error("Atlas float capabilities unavailable")
    atlas.texture = gl.createTexture()
    atlas.framebuffer = gl.createFramebuffer()
    if (!atlas.texture || !atlas.framebuffer) throw Error("Atlas framebuffer allocation failed")
    gl.activeTexture(gl.TEXTURE0)
    gl.bindTexture(gl.TEXTURE_2D, atlas.texture)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE)
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, widthOfAtlas, heightOfAtlas, 0, gl.RGBA, gl.FLOAT, null)
    gl.bindFramebuffer(gl.FRAMEBUFFER, atlas.framebuffer)
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, atlas.texture, 0)
    // Keep an optional target allocation error out of the authored fallback draw.
    const allocationError = gl.getError()
    if (gl.checkFramebufferStatus(gl.FRAMEBUFFER) !== gl.FRAMEBUFFER_COMPLETE || allocationError !== gl.NO_ERROR)
      throw Error("Atlas float framebuffer incomplete")
    atlas.bake = program(gl, original, bakeFragmentSource)
    atlas.visible = program(gl, original, displayFragmentSource)
    // Other authored controls may be optimized out of the atlas bake.
    if (!atlas.bake.uniforms.Time || !atlas.bake.uniforms.StarSpeed || !atlas.visible.uniforms.Time
      || !atlas.visible.uniforms.StarSpeed || !atlas.visible.uniforms.Resolution || !atlas.visible.uniforms.StarMetadata)
      throw new Error("Atlas required uniforms unavailable")
  } catch {
    release(gl, atlas)
    return null
  } finally {
    gl.bindFramebuffer(gl.FRAMEBUFFER, null)
    gl.bindTexture(gl.TEXTURE_2D, null)
  }
  return atlas
}

function render(
  gl: WebGLRenderingContext,
  handle: PackedProgram,
  width: number,
  height: number,
  time: number,
  starPhase: number,
  options: Required<MassageLabGalaxyOptions>,
  mouse: readonly [number, number],
) {
  const u = handle.uniforms
  gl.useProgram(handle.program)
  gl.uniform1f(u.Time, time)
  gl.uniform3f(u.Resolution, width, height, width / height)
  gl.uniform2f(u.Focal, options.focalX, options.focalY)
  gl.uniform2f(u.Rotation, 1, 0)
  gl.uniform1f(u.StarSpeed, starPhase)
  gl.uniform1f(u.Density, options.density)
  gl.uniform1f(u.HueShift, options.hueShift)
  gl.uniform1f(u.Speed, options.speed)
  gl.uniform2f(u.Mouse, mouse[0], mouse[1])
  gl.uniform1f(u.GlowIntensity, options.glowIntensity)
  gl.uniform1f(u.Saturation, options.saturation)
  gl.uniform1i(u.MouseRepulsion, 1)
  gl.uniform1f(u.TwinkleIntensity, options.twinkleIntensity)
  gl.uniform1f(u.RotationSpeed, options.rotationSpeed)
  gl.uniform1f(u.RepulsionStrength, options.repulsionStrength)
  gl.uniform1f(u.MouseActiveFactor, 0)
  gl.uniform1f(u.AutoCenterRepulsion, options.autoCenterRepulsion)
  gl.uniform1i(u.Transparent, 1)
  gl.uniform1i(u.StarMetadata, 0)
  gl.clear(gl.COLOR_BUFFER_BIT)
  gl.drawArrays(gl.TRIANGLES, 0, 6)
}

/** Owns two passes on the existing Galaxy context and borrows its vertex data. */
export function createGalaxyPackedAtlas(gl: WebGLRenderingContext, original: SharedGalaxyGeometry) {
  if (original.attributePosition < 0) return null
  const atlas = initialize(gl, original)
  if (!atlas?.bake || !atlas.visible || !atlas.framebuffer || !atlas.texture) return null
  const { bake, visible, framebuffer, texture } = atlas
  let firstDraw = true
  function restoreDefaultState(width: number, height: number) {
    gl.bindFramebuffer(gl.FRAMEBUFFER, null)
    gl.viewport(0, 0, width, height)
    gl.bindTexture(gl.TEXTURE_2D, null)
    gl.enable(gl.BLEND)
  }

  return {
    draw(width: number, height: number, time: number, starPhase: number, options: Required<MassageLabGalaxyOptions>, mouse: readonly [number, number]) {
      if (gl.isContextLost()) return false
      try {
        gl.bindBuffer(gl.ARRAY_BUFFER, original.vertexBuffer)
        gl.enableVertexAttribArray(original.attributePosition)
        gl.vertexAttribPointer(original.attributePosition, 2, gl.FLOAT, false, 0, 0)
        gl.disable(gl.DEPTH_TEST)
        gl.disable(gl.CULL_FACE)
        gl.activeTexture(gl.TEXTURE0)
        gl.bindTexture(gl.TEXTURE_2D, null)
        gl.bindFramebuffer(gl.FRAMEBUFFER, framebuffer)
        gl.viewport(0, 0, widthOfAtlas, heightOfAtlas)
        // The metadata is raw data. Apply the authored source-alpha blend
        // only after restoring the default framebuffer for display.
        gl.disable(gl.BLEND)
        render(gl, bake, width, height, time, starPhase, options, mouse)
        gl.bindFramebuffer(gl.FRAMEBUFFER, null)
        gl.viewport(0, 0, width, height)
        gl.bindTexture(gl.TEXTURE_2D, texture)
        gl.enable(gl.BLEND)
        render(gl, visible, width, height, time, starPhase, options, mouse)
        gl.bindTexture(gl.TEXTURE_2D, null)
        if (firstDraw && gl.getError() !== gl.NO_ERROR) return false
        firstDraw = false
        return true
      } catch {
        restoreDefaultState(width, height)
        return false
      }
    },
    dispose() { release(gl, atlas) },
  }
}
