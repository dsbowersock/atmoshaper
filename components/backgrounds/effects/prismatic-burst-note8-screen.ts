// Dimensions from the installed Previous Tools Screen trial. CSS size is unchanged.
export const note8ScreenWidth = 560
export const note8ScreenHeight = 273

// Keep the ray march compact while resolving its fine texture at a separate size.
export const note8ScreenOutputWidth = 1120
export const note8ScreenOutputHeight = 546

const resolveFragment = `#version 300 es
precision highp float;
precision highp int;
uniform sampler2D uInput;
uniform vec2 uFull;
uniform vec2 uOutput;
uniform float uTime;
out vec4 fragColor;

// Use the authored texture's drift with a fine pixel grid. The ray shader
// still controls particle paths, geometry, color and elapsed playback time.
float fineGrain(vec2 pixel) {
  // Mix the integer pixel coordinates so the grain has no diagonal grid.
  uvec2 cell = uvec2(ivec2(floor(pixel)));
  uint hash = (cell.x * 1597334677u) ^ (cell.y * 3812015801u);
  hash ^= hash >> 16u;
  hash *= 2246822519u;
  hash ^= hash >> 13u;
  return float(hash & 65535u) / 65535.0;
}

void main() {
  vec2 uv = gl_FragCoord.xy / uOutput;
  vec2 offset = (uv - 0.5) * uFull;
  vec2 direction = offset * inversesqrt(max(dot(offset, offset), 1.0));
  vec2 alongTap = 9.0 * direction / uFull;
  vec2 crossTap = 2.4 * vec2(-direction.y, direction.x) / uFull;
  vec3 central = texture(uInput, uv).rgb;
  vec3 along = 0.24 * central +
    0.18 * (texture(uInput, uv + alongTap).rgb + texture(uInput, uv - alongTap).rgb) +
    0.10 * (texture(uInput, uv + 2.0 * alongTap).rgb + texture(uInput, uv - 2.0 * alongTap).rgb) +
    0.10 * (texture(uInput, uv + crossTap).rgb + texture(uInput, uv - crossTap).rgb);
  // Leave the ray envelope intact. Reintroduce fine variation without
  // multiplying the larger bright spots from the low-resolution material.
  vec2 pixel = uv * uFull + vec2(30.0, -21.0) * uTime;
  float grain = fineGrain(pixel);
  float gain = 1.0 + 1.05 * (grain - 0.5);
  vec3 rgb = along * gain;
  fragColor = vec4(min(rgb, vec3(1.0)), 1.0);
}`

/** Own the optional RGBA8 resolve pass without borrowing the material's gradient unit. */
export function createNote8ScreenResolve(
  gl: WebGL2RenderingContext, vertexShader: WebGLShader, position: number,
  fullWidth: number, fullHeight: number,
) {
  const program = gl.createProgram()
  const fragment = gl.createShader(gl.FRAGMENT_SHADER)
  const framebuffer = gl.createFramebuffer()
  const texture = gl.createTexture()
  const dispose = () => {
    if (gl.isContextLost()) return
    gl.bindFramebuffer(gl.FRAMEBUFFER, null)
    gl.activeTexture(gl.TEXTURE1)
    gl.bindTexture(gl.TEXTURE_2D, null)
    gl.activeTexture(gl.TEXTURE0)
    gl.useProgram(null)
    gl.deleteFramebuffer(framebuffer)
    gl.deleteTexture(texture)
    gl.deleteProgram(program)
    gl.deleteShader(fragment)
  }
  try {
    if (!program || !fragment || !framebuffer || !texture) throw Error("Incomplete compact resolve allocation")
    gl.shaderSource(fragment, resolveFragment)
    gl.compileShader(fragment)
    if (!gl.getShaderParameter(fragment, gl.COMPILE_STATUS)) throw Error("Compact resolve did not compile")
    gl.attachShader(program, vertexShader)
    gl.attachShader(program, fragment)
    gl.bindAttribLocation(program, position, "position")
    gl.linkProgram(program)
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) throw Error("Compact resolve did not link")

    gl.activeTexture(gl.TEXTURE1)
    gl.bindTexture(gl.TEXTURE_2D, texture)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE)
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, note8ScreenWidth, note8ScreenHeight, 0, gl.RGBA, gl.UNSIGNED_BYTE, null)
    gl.activeTexture(gl.TEXTURE0)

    gl.bindFramebuffer(gl.FRAMEBUFFER, framebuffer)
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, texture, 0)
    const complete = gl.checkFramebufferStatus(gl.FRAMEBUFFER) === gl.FRAMEBUFFER_COMPLETE
    gl.bindFramebuffer(gl.FRAMEBUFFER, null)
    // Consume the candidate error even when the framebuffer also reports incomplete.
    const allocationError = gl.getError()
    if (!complete || allocationError !== gl.NO_ERROR) throw Error("Compact resolve framebuffer unavailable")

    const input = gl.getUniformLocation(program, "uInput")
    const full = gl.getUniformLocation(program, "uFull")
    const output = gl.getUniformLocation(program, "uOutput")
    const elapsed = gl.getUniformLocation(program, "uTime")
    if (!input || !full || !output || !elapsed) throw Error("Compact resolve uniforms unavailable")
    gl.useProgram(program)
    gl.uniform1i(input, 1)
    gl.uniform2f(full, fullWidth, fullHeight)
    gl.uniform2f(output, note8ScreenOutputWidth, note8ScreenOutputHeight)
    gl.useProgram(null)
    if (gl.getError() !== gl.NO_ERROR) throw Error("Compact resolve could not be initialized")

    const viewport = () => gl.viewport(0, 0, note8ScreenWidth, note8ScreenHeight)
    let checkFirstDraw = true
    return {
      draw(seconds: number, drawMaterial: () => void) {
        gl.bindFramebuffer(gl.FRAMEBUFFER, framebuffer)
        viewport()
        try {
          drawMaterial()
          gl.bindFramebuffer(gl.FRAMEBUFFER, null)
          gl.viewport(0, 0, note8ScreenOutputWidth, note8ScreenOutputHeight)
          gl.useProgram(program)
          gl.uniform1f(elapsed, seconds)
          gl.activeTexture(gl.TEXTURE1)
          gl.bindTexture(gl.TEXTURE_2D, texture)
          gl.drawArrays(gl.TRIANGLES, 0, 6)
          if (checkFirstDraw) {
            checkFirstDraw = false
            if (gl.getError() !== gl.NO_ERROR) throw Error("Compact resolve could not draw")
          }
        } finally {
          gl.bindFramebuffer(gl.FRAMEBUFFER, null)
          gl.activeTexture(gl.TEXTURE0)
        }
      },
      dispose,
    }
  } catch {
    gl.useProgram(null)
    dispose()
    // The authored fallback owns subsequent draws and their readiness checks.
    if (!gl.isContextLost()) gl.getError()
    return null
  }
}
