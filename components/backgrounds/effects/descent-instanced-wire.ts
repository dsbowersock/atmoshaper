type WireDisc = { x: number; y: number; w: number; h: number }
type WireParticle = {
  x: number
  sx: number
  dx: number
  y: number
  vy: number
  radius: number
  alpha: number
}

export interface DescentWireScene {
  canvasRatio: number
  start: WireDisc
  discs: readonly WireDisc[]
  clip: WireDisc
  lines: HTMLCanvasElement
  particles: readonly WireParticle[]
  particleFraction: number
  particleHeight: number
  stroke: readonly number[]
  particleColor: readonly number[]
}

interface DescentWireRenderer {
  draw: (scene: DescentWireScene) => void
  dispose: () => void
}

/** Owns the transparent wire target, preserving Canvas paint order around the cached lines. */
export function createDescentGpuWire(
  gl: WebGLRenderingContext,
  wireTexture: WebGLTexture,
  width: number,
  height: number,
  scene: DescentWireScene,
): DescentWireRenderer {
  const instanced = gl.getExtension("ANGLE_instanced_arrays")
  if (!instanced || gl.getParameter(gl.MAX_TEXTURE_IMAGE_UNITS) < 3) throw Error("Descent instancing unavailable")
  const instancing = instanced
  const ratio = scene.canvasRatio
  const targetWidth = width / ratio
  const targetHeight = height / ratio
  const framebuffer = gl.createFramebuffer()
  if (!framebuffer) throw Error("Could not allocate the Descent wire target")
  gl.bindFramebuffer(gl.FRAMEBUFFER, framebuffer)
  gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, wireTexture, 0)
  if (gl.checkFramebufferStatus(gl.FRAMEBUFFER) !== gl.FRAMEBUFFER_COMPLETE) {
    gl.bindFramebuffer(gl.FRAMEBUFFER, null)
    gl.deleteFramebuffer(framebuffer)
    throw Error("Descent wire target incomplete")
  }
  gl.bindFramebuffer(gl.FRAMEBUFFER, null)

  // Approximate Skia's area coverage with exact coverage of the local tangent in one backing pixel.
  const clipSource = `
    uniform vec4 u_clip;
    uniform float u_ratio;
    float area(float d, vec2 unit) {
      vec2 n = abs(unit);
      float a = max(n.x,n.y);
      float b = min(n.x,n.y);
      float m = abs(d);
      float end = 0.5 * (a + b);
      float level = m >= end ? 1.0 :
        (m <= 0.5 * (a - b) ? 0.5 + m / a : 1.0 - pow(end - m, 2.0) / (2.0 * a * max(b, 0.00001)));
      return d >= 0.0 ? level : 1.0 - level;
    }
    float clipCoverage(vec2 p) {
      vec2 q = p - u_clip.xy;
      vec2 radii = u_clip.zw;
      vec2 uv = q / radii;
      float lengthUv = length(uv);
      vec2 grad = uv / radii;
      float lenGrad = length(grad);
      float ellipse = lenGrad > 0.00001 ? area((1.0 - lengthUv) * u_ratio / lenGrad, grad / lenGrad) : 1.0;
      vec2 pixelFrom = p - vec2(0.5 / u_ratio);
      vec2 pixelTo = p + vec2(0.5 / u_ratio);
      vec2 lo = vec2(u_clip.x - radii.x, 0.0);
      vec2 hi = vec2(u_clip.x + radii.x, u_clip.y);
      vec2 rect = clamp((min(pixelTo, hi) - max(pixelFrom, lo)) * u_ratio, 0.0, 1.0);
      return max(ellipse, rect.x * rect.y);
    }
  `

  const ringVertex = `
    attribute vec3 a_vertex;
    attribute vec4 a_bounds;
    attribute float a_clip;
    uniform vec2 u_size;
    uniform float u_ratio;
    varying vec2 v_direction;
    varying float v_distance;
    varying float v_clip;
    void main() {
      vec2 radii = max(a_bounds.zw, 0.00001);
      vec2 direction = normalize(a_vertex.xy / radii);
      float edge = a_vertex.z * (1.0 + 0.72 / u_ratio);
      vec2 base = a_vertex.xy * radii;
      vec2 p = a_bounds.xy + base + direction * edge;
      if (edge < 0.0) p = a_bounds.xy + sign(base) * max(abs(base) - abs(direction * edge), vec2(0.0));
      v_direction = direction;
      v_distance = edge;
      v_clip = a_clip;
      gl_Position = vec4(p * 2.0 / u_size - 1.0, 0.0, 1.0);
    }
  `
  const ringFragment = `
    precision highp float;
    uniform vec3 u_color;
    varying vec2 v_direction;
    varying float v_distance;
    varying float v_clip;
    ${clipSource}
    void main() {
      vec2 direction = normalize(v_direction);
      float aboveInner = area((1.0 + v_distance) * u_ratio, direction);
      float belowOuter = area((1.0 - v_distance) * u_ratio, direction);
      float coverage = max(0.0, aboveInner + belowOuter - 1.0);
      if (v_clip > 0.5) coverage *= clipCoverage(gl_FragCoord.xy / u_ratio);
      gl_FragColor = vec4(u_color * coverage, coverage);
    }
  `
  const lineVertex = `
    attribute vec2 a_position;
    uniform vec2 u_textureScale;
    varying vec2 v_uv;
    void main() {
      v_uv = (a_position + 1.0) * 0.5 * u_textureScale;
      gl_Position = vec4(a_position,0.0,1.0);
    }
  `
  const lineFragment = `
    precision highp float;
    uniform sampler2D u_lines;
    varying vec2 v_uv;
    void main() { gl_FragColor = texture2D(u_lines, v_uv); }
  `
  const particleVertex = `
    attribute vec2 a_corner;
    attribute vec4 a_particle;
    uniform vec2 u_size;
    uniform float u_ratio;
    varying vec4 v_particle;
    void main() {
      vec2 lower = a_particle.xy - vec2(0.5 / u_ratio);
      vec2 size = vec2(a_particle.z + 1.0 / u_ratio);
      vec2 p = lower + a_corner * size;
      v_particle = a_particle;
      gl_Position = vec4(p * 2.0 / u_size - 1.0,0.0,1.0);
    }
  `
  const particleFragment = `
    precision highp float;
    uniform vec3 u_color;
    varying vec4 v_particle;
    ${clipSource}
    void main() {
      vec2 p = gl_FragCoord.xy / u_ratio;
      vec2 cell = vec2(0.5 / u_ratio);
      vec2 overlap = max(vec2(0.0), min(p + cell, v_particle.xy + v_particle.z) - max(p - cell, v_particle.xy)) * u_ratio;
      float coverage = overlap.x * overlap.y * v_particle.w * clipCoverage(p);
      gl_FragColor = vec4(u_color * coverage, coverage);
    }
  `

  const programs: WebGLProgram[] = []
  const shaders: WebGLShader[] = []
  const buffers: WebGLBuffer[] = []
  let linesTexture: WebGLTexture | null = null

  const dispose = () => {
    gl.deleteFramebuffer(framebuffer)
    gl.deleteTexture(linesTexture)
    for (const buffer of buffers) gl.deleteBuffer(buffer)
    for (const program of programs) gl.deleteProgram(program)
    for (const shader of shaders) gl.deleteShader(shader)
  }

  function compile(kind: number, source: string) {
    const shader = gl.createShader(kind)
    if (!shader) throw Error("Could not allocate a Descent wire shader")
    shaders.push(shader)
    gl.shaderSource(shader, source)
    gl.compileShader(shader)
    if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) throw Error(gl.getShaderInfoLog(shader) ?? "Could not compile a Descent wire shader")
    return shader
  }
  function program(v: string, f: string) {
    const prog = gl.createProgram()
    if (!prog) throw Error("Could not allocate a Descent wire program")
    programs.push(prog)
    gl.attachShader(prog, compile(gl.VERTEX_SHADER, v))
    gl.attachShader(prog, compile(gl.FRAGMENT_SHADER, f))
    gl.linkProgram(prog)
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) throw Error(gl.getProgramInfoLog(prog) ?? "Could not link a Descent wire program")
    return prog
  }
  function buffer(data: Float32Array<ArrayBuffer> | number, access: number) {
    const buf = gl.createBuffer()
    if (!buf) throw Error("Could not allocate a Descent wire buffer")
    buffers.push(buf)
    gl.bindBuffer(gl.ARRAY_BUFFER, buf)
    if (typeof data === "number") gl.bufferData(gl.ARRAY_BUFFER, data, access)
    else gl.bufferData(gl.ARRAY_BUFFER, data, access)
    return buf
  }
  function geometryUniforms(prog: WebGLProgram, color: readonly number[]) {
    gl.useProgram(prog)
    gl.uniform2f(gl.getUniformLocation(prog, "u_size"), targetWidth, targetHeight)
    gl.uniform1f(gl.getUniformLocation(prog, "u_ratio"), ratio)
    gl.uniform3f(gl.getUniformLocation(prog, "u_color"), color[0], color[1], color[2])
    const { x, y, w, h } = scene.clip
    gl.uniform4f(gl.getUniformLocation(prog, "u_clip"), x, y, w, h)
  }
  function attributeLocation(program: WebGLProgram, name: string) {
    const location = gl.getAttribLocation(program, name)
    if (location < 0) throw Error("Descent wire attribute unavailable")
    return location
  }

  function enableAttribute(location: number, size: number, stride: number, offset: number, divisor: number) {
    gl.enableVertexAttribArray(location)
    gl.vertexAttribPointer(location, size, gl.FLOAT, false, stride, offset)
    instancing.vertexAttribDivisorANGLE(location, divisor)
  }
  function reset(...locations: number[]) {
    for (const location of locations) {
      instancing.vertexAttribDivisorANGLE(location, 0)
      gl.disableVertexAttribArray(location)
    }
  }

  try {
    const ring = program(ringVertex, ringFragment)
    geometryUniforms(ring, scene.stroke)
    const segments = 256
    const ringMesh = new Float32Array((segments + 1) * 6)
    for (let index = 0; index <= segments; index++) {
      const a = Math.PI * 2 * index / segments
      ringMesh.set([Math.cos(a), Math.sin(a), -1, Math.cos(a), Math.sin(a), 1], index * 6)
    }
    const ringVertices = buffer(ringMesh, gl.STATIC_DRAW)
    const ringInterval = 5
    const ringFields = 5
    const ringStride = ringFields * Float32Array.BYTES_PER_ELEMENT
    const ringData = new Float32Array((1 + Math.ceil(scene.discs.length / ringInterval)) * ringFields)
    const ringAttributes = buffer(ringData.byteLength, gl.DYNAMIC_DRAW)
    const lines = program(lineVertex, lineFragment)
    gl.useProgram(lines)
    gl.uniform1i(gl.getUniformLocation(lines, "u_lines"), 2)
    gl.uniform2f(gl.getUniformLocation(lines, "u_textureScale"), targetWidth / scene.lines.width, targetHeight / scene.lines.height)
    const lineVertices = buffer(new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW)
    linesTexture = gl.createTexture()
    if (!linesTexture) throw Error("Could not allocate the Descent lines texture")
    gl.activeTexture(gl.TEXTURE2)
    gl.bindTexture(gl.TEXTURE_2D, linesTexture)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE)
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, scene.lines)
    const particle = program(particleVertex, particleFragment)
    geometryUniforms(particle, scene.particleColor)
    const particleVertices = buffer(new Float32Array([0, 0, 1, 0, 0, 1, 1, 1]), gl.STATIC_DRAW)
    const particleFields = 4
    const particleStride = particleFields * Float32Array.BYTES_PER_ELEMENT
    const particleData = new Float32Array(scene.particles.length * particleFields)
    const particleAttributes = buffer(particleData.byteLength, gl.DYNAMIC_DRAW)

    const ringVertexSlot = attributeLocation(ring, "a_vertex")
    const ringBoundsSlot = attributeLocation(ring, "a_bounds")
    const ringClipSlot = attributeLocation(ring, "a_clip")
    const lineSlot = attributeLocation(lines, "a_position")
    const cornerSlot = attributeLocation(particle, "a_corner")
    const particleSlot = attributeLocation(particle, "a_particle")

    return {
      draw(current: DescentWireScene) {
        gl.bindFramebuffer(gl.FRAMEBUFFER, framebuffer)
        gl.viewport(0, 0, width, height)
        gl.clearColor(0, 0, 0, 0)
        gl.clear(gl.COLOR_BUFFER_BIT)
        gl.enable(gl.BLEND)
        gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA)

        // The base ellipse and every fifth moving ellipse are painted first, in Canvas order.
        const { start, discs, clip } = current
        ringData.set([start.x, start.y, start.w, start.h, 0])
        let instance = 1
        for (let index = 0; index < discs.length; index += ringInterval) {
          const disc = discs[index]
          ringData.set([disc.x, disc.y, disc.w, disc.h, Number(disc.w < clip.w - 5)], instance * ringFields)
          instance++
        }
        gl.useProgram(ring)
        gl.bindBuffer(gl.ARRAY_BUFFER, ringVertices)
        enableAttribute(ringVertexSlot, 3, 0, 0, 0)
        gl.bindBuffer(gl.ARRAY_BUFFER, ringAttributes)
        gl.bufferSubData(gl.ARRAY_BUFFER, 0, ringData.subarray(0, instance * ringFields))
        enableAttribute(ringBoundsSlot, 4, ringStride, 0, 1)
        enableAttribute(ringClipSlot, 1, ringStride, 4 * Float32Array.BYTES_PER_ELEMENT, 1)
        instancing.drawArraysInstancedANGLE(gl.TRIANGLE_STRIP, 0, (segments + 1) * 2, instance)
        reset(ringVertexSlot, ringBoundsSlot, ringClipSlot)

        // The authored static Canvas lines retain their original source pixels and intermediate sampling.
        gl.useProgram(lines)
        gl.bindBuffer(gl.ARRAY_BUFFER, lineVertices)
        enableAttribute(lineSlot, 2, 0, 0, 0)
        gl.drawArrays(gl.TRIANGLES, 0, 3)
        reset(lineSlot)

        for (let index = 0; index < current.particles.length; index++) {
          const value = current.particles[index]
          const fraction = value.y < value.vy ? 0 : current.particleFraction
          const nextX = value.sx + value.dx * (1 - value.y / current.particleHeight)
          const x = value.x + (nextX - value.x) * fraction
          particleData.set([x, value.y - fraction * value.vy, value.radius, value.alpha], index * particleFields)
        }
        gl.useProgram(particle)
        gl.bindBuffer(gl.ARRAY_BUFFER, particleVertices)
        enableAttribute(cornerSlot, 2, 0, 0, 0)
        gl.bindBuffer(gl.ARRAY_BUFFER, particleAttributes)
        gl.bufferSubData(gl.ARRAY_BUFFER, 0, particleData)
        enableAttribute(particleSlot, 4, particleStride, 0, 1)
        instancing.drawArraysInstancedANGLE(gl.TRIANGLE_STRIP, 0, 4, current.particles.length)
        reset(cornerSlot, particleSlot)
        gl.disable(gl.BLEND)
        gl.bindFramebuffer(gl.FRAMEBUFFER, null)
      },
      dispose,
    }
  } catch (error) {
    dispose()
    throw error
  }
}
