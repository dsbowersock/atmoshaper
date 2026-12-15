import assert from "node:assert/strict"
import { createHash } from "node:crypto"
import test from "node:test"
import { isMeasuredNote8PrismaticHost } from "../components/backgrounds/effects/prismatic-burst-demanding-clock.ts"
import { createNote8PrismaticBurstRenderer } from "../components/backgrounds/effects/prismatic-burst-note8-r8.ts"

const constants = ("MAX_DRAW_BUFFERS MAX_COLOR_ATTACHMENTS MAX_CUBE_MAP_TEXTURE_SIZE " +
  "ARRAY_BUFFER BUFFER_SIZE STATIC_DRAW FLOAT TEXTURE0 TEXTURE1 TEXTURE_2D TEXTURE_CUBE_MAP " +
  "RGBA8 RGBA UNSIGNED_BYTE R8 TEXTURE_MAG_FILTER TEXTURE_MIN_FILTER LINEAR TEXTURE_WRAP_S TEXTURE_WRAP_T " +
  "TEXTURE_WRAP_R CLAMP_TO_EDGE FRAMEBUFFER COLOR_ATTACHMENT0 COLOR_ATTACHMENT1 COLOR_ATTACHMENT2 " +
  "FRAMEBUFFER_COMPLETE VERTEX_SHADER FRAGMENT_SHADER COMPILE_STATUS LINK_STATUS TRIANGLES TEXTURE_CUBE_MAP_POSITIVE_X").split(" ")

function fixture({ incompleteSecond = false } = {}) {
  const calls = []
  const resources = new Set()
  const gl = Object.fromEntries(constants.map((key, i) => [key, i + 1]))
  const record = (name, ...args) => calls.push([name, ...args])
  let targets = 0
  let framebuffer = null
  let viewport = []
  let error = 0
  Object.assign(gl, {
    drawingBufferWidth: 1692,
    drawingBufferHeight: 824,
    NO_ERROR: 0,
    isContextLost: () => false,
    getParameter: () => 512,
    getBufferParameter: () => 48,
    checkFramebufferStatus: () => incompleteSecond && ++targets === 2 ? 0 : gl.FRAMEBUFFER_COMPLETE,
    getShaderParameter: () => true,
    getProgramParameter: () => true,
    getUniformLocation: (_, name) => name,
    getError: () => error,
    bindFramebuffer(_, handle) {
      framebuffer = handle
      record("framebuffer", handle)
    },
    viewport(...coords) {
      viewport = coords
      record("viewport", ...coords)
    },
    drawArrays(...args) { record("draw", framebuffer, viewport, args) },
  })
  for (const kind of ["VertexArray", "Buffer", "Texture", "Framebuffer", "Program", "Shader"]) {
    gl["create" + kind] = () => {
      const handle = { kind }
      resources.add(handle)
      return handle
    }
    gl["delete" + kind] = handle => assert.ok(resources.delete(handle), "Resource was already deleted")
  }
  for (const method of ["activeTexture", "attachShader", "bindAttribLocation", "bindBuffer", "bindTexture", "bindVertexArray",
    "bufferData", "compileShader", "disable", "drawBuffers", "enableVertexAttribArray", "framebufferTexture2D", "linkProgram",
    "shaderSource", "texImage2D", "texParameteri", "texStorage2D", "uniform1f", "uniform1i", "uniform2f", "useProgram",
    "vertexAttribPointer"]) {
    gl[method] = (...args) => record(method, ...args)
  }
  return { gl, calls, resources, failDraw() { error = 1 } }
}

test("only the attested installed Note 8 effect URL and WebView version are eligible", () => {
  const location = new URL("https://appassets.androidplatform.net/assets/core/clock-effect.html")
  const agent = "Mozilla/5.0 (Linux; Android 9; SM-N950U1 Build/PPR1; wv) Version/4.0 Chrome/119.0.6045.67"
  assert.ok(isMeasuredNote8PrismaticHost(location, agent))
  for (const value of [agent.replace("950U1", "950F"), agent.replace("Android 9", "Android 8"), agent + "1"]) {
    assert.equal(isMeasuredNote8PrismaticHost(location, value), false)
  }
  assert.equal(isMeasuredNote8PrismaticHost(new URL("index.html", location), agent), false)
  assert.equal(isMeasuredNote8PrismaticHost(new URL("https://atmoshaper.com/assets/core/clock-effect.html"), agent), false)
})

test("the prepared cube uses the physical shader bytes and draws both MRTs before the visible pass", () => {
  const { gl, calls, resources } = fixture()
  const renderer = createNote8PrismaticBurstRenderer(gl)
  assert.ok(renderer)
  assert.deepEqual(calls.filter(([method]) => method === "shaderSource").map(([, , source]) =>
    createHash("sha256").update(source).digest("hex")), [
    "44d92487d3cfb2190a81aa2021ebfdaa4b85738bdebae5efca7f2d48f188caa8",
    "911cb091d32f06643dd81e4ec10a24027f62fee79da049f19f6a8d048a37c89a",
    "44d92487d3cfb2190a81aa2021ebfdaa4b85738bdebae5efca7f2d48f188caa8",
    "481878d176b2e3b9eed3de8ee7fadf81c4b0379e80184181d03644ba86cdd8ae",
  ])
  assert.deepEqual(calls.find(([method]) => method === "texStorage2D"), ["texStorage2D", gl.TEXTURE_CUBE_MAP, 1, gl.R8, 448, 448])
  assert.deepEqual(calls.filter(([method]) => method === "drawBuffers").map(([, buffers]) => buffers),
    Array.from({ length: 2 }, () => [gl.COLOR_ATTACHMENT0, gl.COLOR_ATTACHMENT1, gl.COLOR_ATTACHMENT2]))
  assert.deepEqual(calls.filter(([method]) => method === "framebufferTexture2D").map(call => call[3]),
    Array.from({ length: 6 }, (_, i) => gl.TEXTURE_CUBE_MAP_POSITIVE_X + i))
  calls.length = 0
  renderer.draw(1.917)
  assert.deepEqual(calls.filter(([method, key]) => method === "uniform1f" && key === "uTime").map(call => call[2]),
    [1.917, 1.917, 1.917])
  assert.deepEqual(calls.filter(([method]) => method === "draw").map(([, target, viewport]) => [target?.kind ?? null, viewport]),
    [["Framebuffer", [0, 0, 448, 448]], ["Framebuffer", [0, 0, 448, 448]], [null, [0, 0, 1692, 824]]])
  assert.deepEqual(calls.slice(-4), [["framebuffer", null], ["bindVertexArray", null], ["activeTexture", gl.TEXTURE0],
    ["viewport", 0, 0, 1692, 824]])
  renderer.dispose()
  renderer.dispose()
  assert.equal(resources.size, 0)
})

test("incomplete targets clean up and the first failed draw restores the authored bindings", () => {
  const broken = fixture({ incompleteSecond: true })
  assert.equal(createNote8PrismaticBurstRenderer(broken.gl), null)
  assert.equal(broken.resources.size, 0)
  const { gl, calls, failDraw, resources } = fixture()
  const renderer = createNote8PrismaticBurstRenderer(gl)
  failDraw()
  assert.throws(() => renderer.draw(.31), /did not draw/)
  assert.deepEqual(calls.slice(-4), [["framebuffer", null], ["bindVertexArray", null], ["activeTexture", gl.TEXTURE0],
    ["viewport", 0, 0, 1692, 824]])
  renderer.dispose()
  assert.equal(resources.size, 0)
})
