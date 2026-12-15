// Shader sources calibrated together on the measured, stock Note 8 Clock profile.
const vertexSource = `#version 300 es
  in vec2 position;

  void main() {
    gl_Position = vec4(position, 0.0, 1.0);
  }
`

const bakeSource = `#version 300 es
precision highp float;
uniform highp vec2 uResolution;
uniform highp float uTime;
uniform highp float uSpeed;
uniform highp int uFace;
layout(location=0) out highp vec4 first;
layout(location=1) out highp vec4 second;
layout(location=2) out highp vec4 third;

vec2 signFixed(vec2 x) { return mix(vec2(-1.0),vec2(1.0),greaterThanEqual(x,vec2(0.0))); }
vec4 shadeDirection(int face) {
    vec2 uv=(gl_FragCoord.xy/uResolution)*2.0-1.0;
    vec3 normal;
    if(face==0)normal=vec3( 1.0, -uv.y, -uv.x);
    else if(face==1)normal=vec3(-1.0, -uv.y, uv.x);
    else if(face==2)normal=vec3(uv.x, 1.0, uv.y);
    else if(face==3)normal=vec3(uv.x,-1.0,-uv.y);
    else if(face==4)normal=vec3(uv.x,-uv.y,1.0);
    else normal=vec3(-uv.x,-uv.y,-1.0);
    vec3 Pb=normalize(normal)*10.0;
    float t=uTime*uSpeed;
    float rayPattern=smoothstep(0.5,0.7,
        sin(Pb.x + cos(Pb.y) * cos(Pb.z)) * sin(Pb.z + sin(Pb.y) * cos(Pb.x + t)));
    return vec4(rayPattern,0.0,0.0,1.0);
}

void main() {
  first=shadeDirection(uFace);
  second=shadeDirection(uFace+1);
  third=shadeDirection(uFace+2);
}
`

const raySource = `#version 300 es
  precision highp float;
  precision highp int;

  out vec4 fragColor;
  uniform highp samplerCube uOctahedralRays;

  uniform vec2 uResolution;
  uniform float uTime;
  uniform float uIntensity;
  uniform float uSpeed;
  uniform int uAnimType;
  const int profile_uAnimType = 1;
  uniform vec2 uMouse;
  uniform int uColorCount;
  const int profile_uColorCount = 4;
  uniform float uDistort;
  const float profile_uDistort = 0.0;
  uniform vec2 uOffset;
  uniform sampler2D uGradient;
  uniform float uNoiseAmount;
  uniform int uRayCount;
  const int profile_uRayCount = 0;

  float hash21(vec2 p) {
    p = floor(p);
    float f = 52.9829189 * fract(dot(p, vec2(0.065, 0.005)));
    return fract(f);
  }

  mat2 rot30() {
    return mat2(0.8, -0.5, 0.5, 0.8);
  }

  float layeredNoise(vec2 fragPx) {
    vec2 p = mod(fragPx + vec2(uTime * 30.0, -uTime * 21.0), 1024.0);
    vec2 q = rot30() * p;
    float n = 0.0;
    n += 0.40 * hash21(q);
    n += 0.25 * hash21(q * 2.0 + 17.0);
    n += 0.20 * hash21(q * 4.0 + 47.0);
    n += 0.10 * hash21(q * 8.0 + 113.0);
    n += 0.05 * hash21(q * 16.0 + 191.0);
    return n;
  }

  vec3 rayDir(vec2 frag, vec2 res, vec2 offset, float dist) {
    float focal = res.y * max(dist, 1e-3);
    return normalize(vec3(2.0 * (frag - offset) - res, focal));
  }

  float edgeFade(vec2 frag, vec2 res, vec2 offset) {
    vec2 toC = frag - 0.5 * res - offset;
    float r = length(toC) / (0.5 * min(res.x, res.y));
    float x = clamp(r, 0.0, 1.0);
    float q = x * x * x * (x * (x * 6.0 - 15.0) + 10.0);
    float s = q * 0.5;
    s = pow(s, 1.5);
    float tail = 1.0 - pow(1.0 - s, 2.0);
    s = mix(s, tail, 0.2);
    float dn = (layeredNoise(frag * 0.15) - 0.5) * 0.0015 * s;
    return clamp(s + dn, 0.0, 1.0);
  }

  mat3 rotX(float a) {
    float c = cos(a), s = sin(a);
    return mat3(1.0,0.0,0.0, 0.0,c,-s, 0.0,s,c);
  }

  mat3 rotY(float a) {
    float c = cos(a), s = sin(a);
    return mat3(c,0.0,s, 0.0,1.0,0.0, -s,0.0,c);
  }

  mat3 rotZ(float a) {
    float c = cos(a), s = sin(a);
    return mat3(c,-s,0.0, s,c,0.0, 0.0,0.0,1.0);
  }

  vec3 sampleGradient(float t) {
    t = clamp(t, 0.0, 1.0);
    return texture(uGradient, vec2(t, 0.5)).rgb;
  }

  vec2 rot2(vec2 v, float a) {
    float s = sin(a), c = cos(a);
    return mat2(c, -s, s, c) * v;
  }

  float bendAngle(vec3 q, float t) {
    float a = 0.8 * sin(q.x * 0.55 + t * 0.6)
      + 0.7 * sin(q.y * 0.50 - t * 0.5)
      + 0.6 * sin(q.z * 0.60 + t * 0.7);
    return a;
  }

  void main() {
    if (uAnimType != profile_uAnimType || uColorCount != profile_uColorCount ||
        uDistort != profile_uDistort || uRayCount != profile_uRayCount ||
        any(notEqual(uMouse, vec2(0.5)))) discard;
    vec2 frag = gl_FragCoord.xy;
    float t = uTime * uSpeed;
    float jitterAmp = 0.1 * clamp(uNoiseAmount, 0.0, 1.0);
    vec3 dir = rayDir(frag, uResolution, uOffset, 1.0);
    float marchT = 0.0;
    vec4 accumulated = vec4(0.0);
    float n = layeredNoise(frag);
    vec4 c = cos(t * 0.2 + vec4(0.0, 33.0, 11.0, 0.0));
    mat2 M2 = mat2(c.x, c.y, c.z, c.w);
    mat3 rot3dMat = mat3(1.0);
    if (profile_uAnimType == 1) {
      vec3 ang = vec3(t * 0.31, t * 0.21, t * 0.17);
      rot3dMat = rotZ(ang.z) * rotY(ang.y) * rotX(ang.x);
    }
    mat3 hoverMat = mat3(1.0);
    if (profile_uAnimType == 2) {
      vec2 m = uMouse * 2.0 - 1.0;
      vec3 ang = vec3(m.y * 0.6, m.x * 0.6, 0.0);
      hoverMat = rotY(ang.y) * rotX(ang.x);
    }

    vec3 rotatedDir = rot3dMat * dir;
    vec3 rotatedOrigin = rot3dMat * vec3(0.0, 0.0, -2.0);
    float regularStep = n * jitterAmp;
    // For normalized directions this records whether the ray can cross r=.381.
    bool mayNear = dir.z > 0.981;
    for (int i = 0; i < 44; ++i) {
      vec3 P = marchT * dir;
      P.z -= 2.0;
      float rad2 = dot(P, P);
      vec3 Pb = (rotatedDir * marchT + rotatedOrigin) * (10.0 * inversesqrt(max(rad2, 1e-12)));
      float stepLen = regularStep + 0.1;
      if (mayNear && rad2 < 0.145161) {
        stepLen = min(sqrt(rad2) - 0.3, regularStep) + 0.1;
      }
      vec3 ray = rotatedDir * marchT + rotatedOrigin;
      float rayPattern = rad2 > 1e-12 ? texture(uOctahedralRays, ray).r : 0.0;
      if (rayPattern > 0.0) {
        float saw = fract(marchT * 0.25);
        float paletteIndex = 4.0 * (saw * saw * (3.0 - 2.0 * saw)) - 0.5;
        vec3 ramps = clamp(vec3(paletteIndex) - vec3(0.0, 1.0, 2.0), 0.0, 1.0);
        float weight = (0.1 / (0.4 + stepLen)) * smoothstep(5.0, 0.0, sqrt(rad2)) * rayPattern;
        accumulated += weight * vec4(1.0, ramps);
      }
      marchT += stepLen;
    }

    vec3 a = texelFetch(uGradient, ivec2(0,0), 0).rgb;
    vec3 b = texelFetch(uGradient, ivec2(1,0), 0).rgb;
    vec3 c2 = texelFetch(uGradient, ivec2(2,0), 0).rgb;
    vec3 d = texelFetch(uGradient, ivec2(3,0), 0).rgb;
    vec3 col = a * accumulated.x + (b-a) * accumulated.y +
        (c2-b) * accumulated.z + (d-c2) * accumulated.w;
    col *= edgeFade(frag, uResolution, uOffset);
    col *= uIntensity;
    fragColor = vec4(clamp(col, 0.0, 1.0), 1.0);
  }
`

const faceSize = 448
const width = 1692
const height = 824
// Four exact packaged stock gradient texels, in shader sample order.
const gradient = new Uint8Array([138, 92, 246, 255, 236, 72, 153, 255, 251, 113, 133, 255, 15, 23, 42, 255])

type Program = {
  program: WebGLProgram
  uniforms: Record<string, WebGLUniformLocation | null>
}

export type Note8PrismaticBurstRenderer = {
  draw(time: number): void
  dispose(): void
}

/** Open two three-face render targets on the effect's existing WebGL2 context. */
export function createNote8PrismaticBurstRenderer(gl: WebGL2RenderingContext): Note8PrismaticBurstRenderer | null {
  if (gl.isContextLost() || gl.drawingBufferWidth !== width || gl.drawingBufferHeight !== height
    || gl.getParameter(gl.MAX_DRAW_BUFFERS) < 3 || gl.getParameter(gl.MAX_COLOR_ATTACHMENTS) < 3
    || gl.getParameter(gl.MAX_CUBE_MAP_TEXTURE_SIZE) < faceSize) return null

  const release: Array<() => void> = []
  const own = <T>(handle: T | null, remove: (handle: T) => void): T => {
    if (handle === null) throw new Error("Could not allocate the Prismatic Burst WebGL resource")
    release.push(() => remove(handle))
    return handle
  }
  const dispose = () => {
    while (release.length) release.pop()?.()
  }

  function resetBindings() {
    // Authored rendering uses the default VAO; readiness samples the default framebuffer.
    gl.bindFramebuffer(gl.FRAMEBUFFER, null)
    gl.bindVertexArray(null)
    gl.activeTexture(gl.TEXTURE0)
    gl.viewport(0, 0, gl.drawingBufferWidth, gl.drawingBufferHeight)
  }

  function program(fragment: string): Program {
    const shaders: WebGLShader[] = []
    const program = own(gl.createProgram(), handle => gl.deleteProgram(handle))
    try {
      for (const [kind, source] of [[gl.VERTEX_SHADER, vertexSource], [gl.FRAGMENT_SHADER, fragment]] as const) {
        const shader = gl.createShader(kind)
        if (!shader) throw new Error("Could not allocate the Prismatic Burst shader")
        shaders.push(shader)
        gl.shaderSource(shader, source)
        gl.compileShader(shader)
        if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) throw new Error("Could not compile the Prismatic Burst shader")
        gl.attachShader(program, shader)
      }
      gl.bindAttribLocation(program, 0, "position")
      gl.linkProgram(program)
      if (!gl.getProgramParameter(program, gl.LINK_STATUS)) throw new Error("Could not link the Prismatic Burst program")
      const uniforms = Object.fromEntries(
        ["Resolution", "Offset", "Mouse", "Time", "Intensity", "Speed", "NoiseAmount", "Distort", "AnimType",
          "ColorCount", "RayCount", "Gradient", "OctahedralRays", "Face"].map(name => [name, gl.getUniformLocation(program, "u" + name)]),
      )
      return { program, uniforms }
    } finally {
      for (const shader of shaders) gl.deleteShader(shader)
    }
  }

  function setupUniforms({ program, uniforms: u }: Program, width: number, height: number) {
    gl.useProgram(program)
    gl.uniform2f(u.Resolution, width, height)
    gl.uniform2f(u.Offset, 0, 0)
    gl.uniform2f(u.Mouse, .5, .5)
    gl.uniform1f(u.Intensity, 2)
    gl.uniform1f(u.Speed, .5)
    gl.uniform1f(u.NoiseAmount, .8)
    gl.uniform1f(u.Distort, 0)
    gl.uniform1i(u.AnimType, 1)
    gl.uniform1i(u.ColorCount, 4)
    gl.uniform1i(u.RayCount, 0)
    gl.uniform1i(u.Gradient, 0)
    gl.uniform1i(u.OctahedralRays, 1)
  }

  function setLinearSampling(target: number) {
    gl.texParameteri(target, gl.TEXTURE_MAG_FILTER, gl.LINEAR)
    gl.texParameteri(target, gl.TEXTURE_MIN_FILTER, gl.LINEAR)
    gl.texParameteri(target, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE)
    gl.texParameteri(target, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE)
    if (target === gl.TEXTURE_CUBE_MAP) gl.texParameteri(target, gl.TEXTURE_WRAP_R, gl.CLAMP_TO_EDGE)
  }

  try {
    const vao = own(gl.createVertexArray(), handle => gl.deleteVertexArray(handle))
    const vertices = own(gl.createBuffer(), handle => gl.deleteBuffer(handle))
    gl.bindVertexArray(vao)
    gl.bindBuffer(gl.ARRAY_BUFFER, vertices)
    const quad = new Float32Array([-1, -1, 1, -1, -1, 1, -1, 1, 1, -1, 1, 1])
    gl.bufferData(gl.ARRAY_BUFFER, quad, gl.STATIC_DRAW)
    if (gl.getBufferParameter(gl.ARRAY_BUFFER, gl.BUFFER_SIZE) !== quad.byteLength) throw new Error("Incomplete Prismatic Burst quad")
    gl.enableVertexAttribArray(0)
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0)

    const palette = own(gl.createTexture(), handle => gl.deleteTexture(handle))
    gl.activeTexture(gl.TEXTURE0)
    gl.bindTexture(gl.TEXTURE_2D, palette)
    setLinearSampling(gl.TEXTURE_2D)
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, 4, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, gradient)

    const cube = own(gl.createTexture(), handle => gl.deleteTexture(handle))
    gl.activeTexture(gl.TEXTURE1)
    gl.bindTexture(gl.TEXTURE_CUBE_MAP, cube)
    gl.texStorage2D(gl.TEXTURE_CUBE_MAP, 1, gl.R8, faceSize, faceSize)
    setLinearSampling(gl.TEXTURE_CUBE_MAP)
    const attachments = [gl.COLOR_ATTACHMENT0, gl.COLOR_ATTACHMENT1, gl.COLOR_ATTACHMENT2]
    const targets = [0, 3].map(firstFace => {
      const framebuffer = own(gl.createFramebuffer(), handle => gl.deleteFramebuffer(handle))
      gl.bindFramebuffer(gl.FRAMEBUFFER, framebuffer)
      attachments.forEach((attachment, offset) => {
        gl.framebufferTexture2D(gl.FRAMEBUFFER, attachment, gl.TEXTURE_CUBE_MAP_POSITIVE_X + firstFace + offset, cube, 0)
      })
      gl.drawBuffers(attachments)
      if (gl.checkFramebufferStatus(gl.FRAMEBUFFER) !== gl.FRAMEBUFFER_COMPLETE) throw new Error("Incomplete Prismatic Burst cube faces")
      return { firstFace, framebuffer }
    })
    const bake = program(bakeSource)
    const rays = program(raySource)
    setupUniforms(bake, faceSize, faceSize)
    setupUniforms(rays, width, height)
    if (gl.getError() !== gl.NO_ERROR) throw new Error("Could not initialize the Prismatic Burst cube")

    let firstDraw = true
    return {
      draw(time) {
        if (gl.drawingBufferWidth !== width || gl.drawingBufferHeight !== height || gl.isContextLost()) {
          throw new Error("Prismatic Burst backing is no longer eligible")
        }
        try {
          gl.disable(gl.DEPTH_TEST)
          gl.disable(gl.CULL_FACE)
          gl.activeTexture(gl.TEXTURE0)
          gl.bindTexture(gl.TEXTURE_2D, palette)
          gl.activeTexture(gl.TEXTURE1)
          gl.bindTexture(gl.TEXTURE_CUBE_MAP, cube)
          gl.bindVertexArray(vao)
          gl.viewport(0, 0, faceSize, faceSize)
          for (const { firstFace, framebuffer } of targets) {
            gl.bindFramebuffer(gl.FRAMEBUFFER, framebuffer)
            gl.useProgram(bake.program)
            gl.uniform1f(bake.uniforms.Time, time)
            gl.uniform1i(bake.uniforms.Face, firstFace)
            gl.drawArrays(gl.TRIANGLES, 0, 6)
          }
          gl.bindFramebuffer(gl.FRAMEBUFFER, null)
          gl.viewport(0, 0, width, height)
          gl.useProgram(rays.program)
          gl.uniform1f(rays.uniforms.Time, time)
          gl.drawArrays(gl.TRIANGLES, 0, 6)
          if (firstDraw && gl.getError() !== gl.NO_ERROR) throw new Error("Prismatic Burst cube did not draw")
          firstDraw = false
        } finally {
          resetBindings()
        }
      },
      dispose,
    }
  } catch {
    dispose()
    return null
  } finally {
    resetBindings()
  }
}
