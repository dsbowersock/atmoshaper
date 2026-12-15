import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import test from "node:test"
import { setImmediate as nextTurn } from "node:timers/promises"
import { runInNewContext } from "node:vm"
import ts from "typescript"

const effectDirectory = new URL("../components/backgrounds/effects/", import.meta.url)
const measured = {
  intensity: 5, speed: 0.5, animationType: "rotate3d", colors: ["#ff8c2a", "#4169e1", "#fb7185", "#0f172a"],
  distort: 50, offsetX: 0, offsetY: 0, hoverDampness: 0, rayCount: 64, mixBlendMode: "lighten",
}

const installedStock = { colors: ["#8a5cf6", "#ec4899", "#fb7185", "#0f172a"] }

function compile(file, globals, require) {
  const source = readFileSync(new URL(file, effectDirectory), "utf8")
  const { outputText } = ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX },
  })
  const exports = {}
  const moduleUrl = JSON.stringify(new URL(file, effectDirectory).href)
  runInNewContext(outputText.replace("import.meta.url", moduleUrl), { exports, require, ...globals }, { filename: file })
  return exports
}

/** Drive the public canvas and render callback with controlled animation,
 * WebGL allocation, and React effect commit boundaries. */
function fixture({ hasContext = true, initialFailure = false, initialLoss = false, bitmapFrames = false, gpuFences = false, installed = false,
  note8 = false, previousTools = false, attested = true, incompleteResolve = false, failFirstResolve = false } = {}) {
  const canvas = new EventTarget()
  canvas.style = { opacity: "", willChange: "" }
  const note8Viewport = note8 || previousTools
  const bounds = { width: note8Viewport ? 846 : 796, height: note8Viewport ? 412 : 384, left: 0, top: 0 }
  canvas.closest = () => previousTools ? canvas : null
  let framebuffer
  let framebufferCount = 0
  let framebufferDeletes = 0
  let error = 0
  let note8Allocations = 0
  let note8Disposals = 0
  let note8FrameError = false
  canvas.getBoundingClientRect = () => ({
    ...bounds,
    width: previousTools && bounds.width === 846 ? 846.0000610351562 : bounds.width,
    height: previousTools && bounds.height === 412 ? 412.0000305175781 : bounds.height,
  })
  let lost = false
  let attempts = 0
  let denials = initialFailure ? 1 : 0
  let storageDenials = 0
  let gradientDenials = 0
  let boundBuffer
  let fenceCount = 0
  let fencesSignaled = false
  let bitmapCount = 0
  let bitmapVisible = false
  let currentShader
  let gradient
  let uniforms = {}
  const draws = []
  const gl = new Proxy({
    VERTEX_SHADER: 1, FRAGMENT_SHADER: 2, NO_ERROR: 0, TIMEOUT_EXPIRED: 3, ALREADY_SIGNALED: 4,
    canvas,
    get drawingBufferWidth() { return canvas.width },
    get drawingBufferHeight() { return canvas.height },
    fenceSync() { return { id: ++fenceCount } },
    clientWaitSync() { return fencesSignaled ? this.ALREADY_SIGNALED : this.TIMEOUT_EXPIRED },
    getBufferSubData(_target, _offset, pixels) { pixels.fill(255) },
    isContextLost: () => lost,
    createShader(type) {
      if (lost) return null
      if (type === 1) {
        attempts++
        if (initialLoss && attempts === 1) {
          lost = true
          return null
        }
        if (denials > 0) {
          denials--
          return null
        }
      }
      return { type }
    },
    shaderSource(shader, source) { shader.source = source },
    getShaderParameter: () => true,
    createProgram: () => ({}),
    attachShader(program, shader) { if (shader.type === 2) program.fragment = shader.source },
    getProgramParameter: () => true,
    createBuffer: () => ({}),
    createTexture: () => ({}),
    bindBuffer(_target, buffer) { boundBuffer = buffer },
    bufferData(_target, vertices) {
      if (storageDenials > 0) {
        storageDenials--
        error = 1285
        return
      }
      boundBuffer.size = vertices.byteLength
    },
    getBufferParameter: () => boundBuffer?.size ?? 0,
    getParameter: () => boundBuffer ?? null,
    getAttribLocation: () => 0,
    getUniformLocation: (_, name) => name,
    getError() { const last = error; error = 0; return last },
    texImage2D(...args) {
      if (args.at(-1) && gradientDenials > 0) {
        gradientDenials--
        error = 1285
      } else if (args.at(-1)) gradient = [...args.at(-1)]
      else if (incompleteResolve) error = 1281
    },
    createFramebuffer() { return { id: ++framebufferCount } },
    bindFramebuffer(_, target) { framebuffer = target },
    FRAMEBUFFER_COMPLETE: 36053,
    checkFramebufferStatus() { return incompleteResolve ? 36054 : 36053 },
    deleteFramebuffer() { framebufferDeletes++ },
    useProgram(program) {
      currentShader = program?.fragment
      // WebGL uniforms persist per linked program between useProgram calls.
      uniforms = program ? (program.uniforms ??= {}) : {}
    },
    uniform1f(key, value) { uniforms[key] = value },
    uniform1i(key, value) { uniforms[key] = value },
    uniform2f(key, x, y) { uniforms[key] = [x, y] },
    drawArrays() {
      assert.equal(lost, false, "A lost canvas must not be drawn")
      if (!boundBuffer?.size) return
      const kind = currentShader.includes("uRenderToFull") ? "compact-material"
        : currentShader.includes("uniform sampler2D uInput") ? "compact-resolve"
          : currentShader.includes("const float uDistort = 50.0") ? "demanding" : "authored"
      if (kind === "compact-resolve" && failFirstResolve) error = 1282
      draws.push({ kind, gradient, uniforms: { ...uniforms }, framebuffer, backing: [canvas.width, canvas.height] })
    },
  }, { get(target, key) { return target[key] ?? (() => {}) } })
  canvas.getContext = () => hasContext ? gl : null

  let timerId = 0
  let rafId = 0
  let now = 0
  const timers = new Map()
  const frames = new Map()
  const window = Object.assign(new EventTarget(), {
    innerWidth: bounds.width, innerHeight: bounds.height, devicePixelRatio: note8Viewport ? 3.5 : 3.75,
    location: new URL(note8 ? "https://appassets.androidplatform.net/assets/core/clock-effect.html"
      : `https://appassets.androidplatform.net/assets/core/index.html${previousTools ? "#/clock" : ""}`),
    matchMedia: () => Object.assign(new EventTarget(), { matches: false }),
    requestAnimationFrame(fn) { frames.set(++rafId, fn); return rafId },
    cancelAnimationFrame(id) { frames.delete(id) },
    setTimeout(fn, delay) { timers.set(++timerId, { at: now + delay, fn }); return timerId },
    clearTimeout(id) { timers.delete(id) },
  })
  const fullscreenElement = { contains: node => node === canvas }
  const document = Object.assign(new EventTarget(), { visibilityState: "visible", hidden: false,
    fullscreenElement: note8 ? null : fullscreenElement })
  const globals = { window, document, performance: { now: () => now },
    requestAnimationFrame: window.requestAnimationFrame, cancelAnimationFrame: window.cancelAnimationFrame,
    navigator: { userAgent: note8Viewport ? `Mozilla/5.0 (Linux; Android 9; SM-N950U1 Build/PPR1; wv) Version/4.0 Chrome/119.0.6045.67 Mobile Safari/537.36${previousTools && attested ? " AtmoShaperNote8Kaleidoscope/1 AtmoShaperNativeTimer/1" : ""}`
      : "Version/4.0 Chrome/158.0.8127.92 AtmoShaperS22Kaleidoscope/1 AtmoShaperNativeTimer/1" },
    ResizeObserver: class { observe() {} disconnect() {} } }
  const trialFrame = gpuFences || bitmapFrames ? compile("observe-webgl-trial-frame.ts", globals) : {
    hasVisibleWebGLTrialPixels: () => true,
    observeWebGLTrialFrame: (_context, _validate, report) => ({
      isPending: () => false, dispose() {}, sample() { report(true) },
    }),
  }
  const bitmapObserver = bitmapFrames ? compile("observe-webgl-first-draw.ts", {
    ...globals, URL, OffscreenCanvas: class {},
    Worker: class {
      postMessage() { this.onmessage({ data: bitmapVisible }) }
      terminate() {}
    },
    async createImageBitmap(_canvas, { resizeWidth, resizeHeight }) {
      bitmapCount++
      return { width: resizeWidth, height: resizeHeight, close() {} }
    },
  }, id => {
    assert.equal(id, "./observe-webgl-trial-frame.ts")
    return trialFrame
  }) : { canObserveWebGlBitmap: () => false }

  const hooks = []
  let index = 0
  let commits = []
  const same = (previous, next) => previous?.length === next.length && next.every((value, i) => value === previous[i])
  const react = {
    useRef(initial) { const id = index++; return hooks[id] ??= { current: initial } },
    useMemo(compute, deps) {
      const id = index++
      if (!same(hooks[id]?.deps, deps)) hooks[id] = { deps, value: compute() }
      return hooks[id].value
    },
    useEffect(setup, deps) {
      const id = index++
      if (!same(hooks[id]?.deps, deps)) commits.push({ id, deps, setup })
    },
  }
  const s22Profile = compile("s22-ultra-clock-profile.ts", globals)
  const demanding = compile("prismatic-burst-demanding-clock.ts", globals, (id) => {
    assert.equal(id, "./s22-ultra-clock-profile.ts")
    return s22Profile
  })
  const stubs = {
    react,
    "react/jsx-runtime": { jsx(_tag, { ref }) { ref.current = canvas } },
    "./observe-webgl-first-draw": bitmapObserver,
    "./observe-webgl-trial-frame": trialFrame,
    "./s22-ultra-clock-profile": s22Profile,
    "./prismatic-burst-demanding-clock": demanding,
    "./prismatic-burst-note8-screen": compile("prismatic-burst-note8-screen.ts", globals),
    "./prismatic-burst-note8-r8": { createNote8PrismaticBurstRenderer() {
      note8Allocations++
      return {
        draw(time) {
          if (note8FrameError) throw Error("Measured GPU path unavailable")
          assert.equal(lost, false)
          draws.push({ kind: "note8", uniforms: { uTime: time } })
        },
        dispose() { note8Disposals++ },
      }
    } },
    "@/lib/public-product-identity": { PUBLIC_PRODUCT_IDENTITY: { name: "AtmoShaper" } },
    "@/lib/motion-preferences": { shouldAnimateAmbientBackground: state => !state.documentHidden && state.ambientMotionMode !== "reduced" },
    "@/lib/utils": { cn() {} },
    "@/components/backgrounds/BackgroundHost.module.css": { default: {} },
  }
  const component = compile("massage-lab-prismatic-burst-background.tsx", globals, id => {
    assert.ok(Object.hasOwn(stubs, id), id)
    return stubs[id]
  }).default
  const readiness = []
  const installedStatuses = []
  const report = ready => {
    readiness.push(ready)
    if (installed && ready) installedStatuses.push({ status: "ready", draws: draws.length })
  }
  const reportInstalledFailure = () => installedStatuses.push({ status: "failed", draws: draws.length })
  const glyphs = []
  const prepareGlyphs = prepare => glyphs.push(prepare)
  return {
    draws, readiness, installedStatuses, glyphs, canvasStyle: canvas.style,
    get fenceCount() { return fenceCount },
    get bitmapCount() { return bitmapCount },
    showBitmapPixels() { bitmapVisible = true },
    signalFences() { fencesSignaled = true },
    setFullscreen(fullscreen) {
      document.fullscreenElement = fullscreen ? fullscreenElement : null
      document.dispatchEvent(new Event("fullscreenchange"))
    },
    setVisible(visible) {
      document.visibilityState = visible ? "visible" : "hidden"
      document.hidden = !visible
      document.dispatchEvent(new Event("visibilitychange"))
    },
    get attempts() { return attempts },
    get framebufferCount() { return framebufferCount },
    get framebufferDeletes() { return framebufferDeletes },
    get error() { return error },
    setSize(width, height) {
      Object.assign(bounds, { width, height })
      Object.assign(window, { innerWidth: width, innerHeight: height })
      window.dispatchEvent(new Event("resize"))
    },
    navigate(hash, event = "hashchange") {
      window.location.hash = hash
      window.dispatchEvent(new Event(event))
    },
    get note8Allocations() { return note8Allocations },
    get note8Disposals() { return note8Disposals },
    failNote8Frame() { note8FrameError = true },
    deny(count) { denials = count },
    denyStorage(count) { storageDenials = count },
    denyGradient(count) { gradientDenials = count },
    render(options = note8 ? installedStock : measured, installedPrismaticBurstFullscreen, reduceMotion = false,
      note8Screen = previousTools, note8ClockGlyphsReady = true, note8TwentyFourHourPacing = false) {
      index = 0
      commits = []
      component({ massageLabPrismaticBurst: options, prismaticBurstClockDemandingShader: true, onRenderReadyChange: report,
        installedPrismaticBurstFullscreen, reduceMotion, prismaticBurstNote8Screen: note8Screen,
        note8ClockGlyphsReady, note8TwentyFourHourPacing, onNote8ClockGlyphPreparation: prepareGlyphs,
        onInstalledPrismaticBurstFailure: installed ? reportInstalledFailure : undefined })
      for (const { id } of commits) hooks[id]?.cleanup?.()
      for (const { id, deps, setup } of commits) hooks[id] = { deps, cleanup: setup() }
    },
    contextLoss() {
      lost = true
      const event = new Event("webglcontextlost", { cancelable: true })
      canvas.dispatchEvent(event)
      return event.defaultPrevented
    },
    contextRestore() {
      lost = false
      canvas.dispatchEvent(new Event("webglcontextrestored"))
    },
    advance(ms) {
      const end = now + ms
      for (;;) {
        const next = [...timers].filter(([, item]) => item.at <= end).sort((a, b) => a[1].at - b[1].at)[0]
        if (!next) break
        timers.delete(next[0])
        now = next[1].at
        next[1].fn()
      }
      now = end
    },
    advanceFrame(ms) {
      now += ms
      const pending = [...frames.values()]
      frames.clear()
      for (const draw of pending) draw(now)
    },
    unmount() { for (const hook of hooks) hook.cleanup?.() },
  }
}

test("edits on the same lost canvas are used for the first verified authored recovery draw", () => {
  const effect = fixture()
  effect.render()
  assert.equal(effect.draws.at(-1).kind, "demanding")
  assert.equal(effect.contextLoss(), true)
  assert.equal(effect.readiness.at(-1), false)
  const drawCount = effect.draws.length
  effect.render({ ...measured, speed: 0.9, colors: ["#123456", "#654321"], distort: 37 })
  assert.equal(effect.draws.length, drawCount)
  effect.contextRestore()
  assert.ok(effect.draws.length > drawCount, "The same canvas draws after restoration without another control edit")
  assert.equal(effect.draws.at(-1).kind, "authored")
  assert.equal(effect.draws.at(-1).uniforms.uSpeed, 0.9)
  assert.equal(effect.draws.at(-1).uniforms.uDistort, 37)
  assert.deepEqual(effect.draws.at(-1).gradient.slice(0, 4), [18, 52, 86, 255])
  assert.equal(effect.readiness.at(-1), true)
})

test("a transient authored allocation denial retries then preserves the elapsed clock and authored switchback", () => {
  const effect = fixture()
  effect.render()
  effect.advanceFrame(40)
  const prior = effect.draws.at(-1)
  effect.contextLoss()
  effect.deny(1)
  effect.contextRestore()
  assert.equal(effect.readiness.at(-1), false)
  assert.equal(effect.draws.at(-1), prior)
  const beforeRetry = effect.draws.length
  effect.advance(99)
  assert.equal(effect.draws.length, beforeRetry, "The denied allocation waits for the first retry")
  effect.advance(1)
  assert.ok(effect.draws.length > beforeRetry, "The restored context recovers without visibility or size changes")
  const recovered = effect.draws[beforeRetry]
  assert.equal(recovered.kind, "authored")
  assert.ok(Math.abs(recovered.uniforms.uTime - 0.140) < 1e-6, "Recovery preserves the original shader clock")
  assert.equal(recovered.uniforms.uSpeed, 0.5)
  effect.advanceFrame(34)
  assert.ok(Math.abs(effect.draws.at(-1).uniforms.uTime - 0.174) < 1e-6)
  assert.ok(Math.abs(recovered.uniforms.uTime - 0.140) < 1e-6, "Later draws cannot rewrite the first recovery frame")
  assert.equal(effect.readiness.at(-1), true)
  for (const fullscreen of [false, true]) {
    const beforeTransition = effect.draws.length
    effect.setFullscreen(fullscreen)
    assert.ok(effect.draws.length > beforeTransition, fullscreen ? "Fullscreen re-entry draws again" : "Fullscreen exit draws again")
    assert.ok(effect.draws.slice(beforeTransition).every(draw => draw.kind === "authored"))
  }
})

test("a failed restored authored gradient upload retries before drawing", () => {
  const effect = fixture()
  effect.render()
  const count = effect.draws.length
  assert.equal(effect.contextLoss(), true)
  effect.denyGradient(1)
  effect.contextRestore()
  assert.equal(effect.draws.length, count)
  assert.equal(effect.readiness.at(-1), false)
  assert.equal(effect.error, 0)
  effect.advance(100)
  assert.equal(effect.draws.at(-1).kind, "authored")
  assert.equal(effect.readiness.at(-1), true)
  effect.unmount()
})

test("a restored authored buffer without storage is retried before readiness", () => {
  const effect = fixture()
  effect.render()
  const previous = effect.draws.at(-1)
  effect.contextLoss()
  effect.denyStorage(1)
  effect.contextRestore()
  assert.equal(effect.draws.at(-1), previous)
  assert.equal(effect.readiness.at(-1), false)
  effect.advance(2_000)
  assert.equal(effect.draws.at(-1).kind, "authored")
  assert.equal(effect.readiness.at(-1), true)
})

test("stale buffer errors do not reject the last successful authored recovery attempt", () => {
  const effect = fixture()
  effect.render()
  const count = effect.draws.length
  effect.contextLoss()
  effect.denyStorage(3)
  effect.contextRestore()
  effect.advance(849)
  assert.equal(effect.draws.length, count)
  assert.equal(effect.readiness.at(-1), false)
  effect.advance(1)
  assert.equal(effect.draws.at(-1).kind, "authored")
  assert.equal(effect.readiness.at(-1), true)
  assert.equal(effect.error, 0)
  effect.unmount()
})

test("retry exhaustion, subsequent context loss and unmount never draw or retry stale setup", () => {
  const effect = fixture()
  effect.render()
  const count = effect.draws.length
  effect.contextLoss()
  effect.deny(100)
  const before = effect.attempts
  effect.contextRestore()
  effect.advance(5_000)
  assert.ok(effect.attempts > before + 1 && effect.attempts <= before + 5)
  assert.equal(effect.draws.length, count)
  assert.equal(effect.readiness.at(-1), false)

  effect.contextLoss()
  effect.deny(1)
  effect.contextRestore()
  effect.contextLoss()
  const lostAttempts = effect.attempts
  effect.advance(5_000)
  assert.equal(effect.attempts, lostAttempts)
  effect.deny(1)
  effect.contextRestore()
  effect.unmount()
  const unmountedAttempts = effect.attempts
  effect.advance(5_000)
  assert.equal(effect.attempts, unmountedAttempts)
  assert.equal(effect.draws.length, count)
})

test("a control edit can recover after the restored context exhausted its automatic retries", () => {
  const effect = fixture()
  effect.render()
  const prior = effect.draws.at(-1)
  effect.contextLoss()
  effect.deny(100)
  effect.contextRestore()
  effect.advance(5_000)
  assert.equal(effect.draws.at(-1), prior)
  assert.equal(effect.readiness.at(-1), false)
  const exhaustedAttempts = effect.attempts
  effect.advance(5_000)
  assert.equal(effect.attempts, exhaustedAttempts)

  effect.deny(0)
  effect.render({ ...measured, distort: 37 })
  assert.equal(effect.attempts, exhaustedAttempts + 1)
  assert.equal(effect.draws.at(-1).kind, "authored")
  assert.equal(effect.draws.at(-1).uniforms.uDistort, 37)
  assert.equal(effect.readiness.at(-1), true)
})

test("context loss during initial allocation retains the same canvas recovery callback", () => {
  const effect = fixture({ initialLoss: true })
  effect.render()
  assert.deepEqual(effect.draws, [])
  assert.equal(effect.contextLoss(), true)
  effect.contextRestore()
  assert.equal(effect.draws.at(-1)?.kind, "authored")
  assert.equal(effect.readiness.at(-1), true)
})

test("no context or healthy initial allocation failure does not schedule recovery or claim ready", () => {
  for (const options of [{ hasContext: false }, { initialFailure: true }]) {
    const effect = fixture(options)
    effect.render()
    const attempts = effect.attempts
    effect.advance(5_000)
    assert.equal(effect.attempts, attempts)
    assert.deepEqual(effect.draws, [])
    assert.deepEqual(effect.readiness, [])
    effect.unmount()
  }
})


test("the Note 8 cube uses native fullscreen, preserves the timeline, and paces scheduled draws", () => {
  const effect = fixture({ note8: true })
  effect.render(undefined, false)
  assert.equal(effect.draws.at(-1).kind, "authored")
  assert.equal(effect.note8Allocations, 0)
  effect.advance(100)
  effect.render(undefined, true)
  assert.equal(effect.draws.at(-1).kind, "note8")
  assert.equal(effect.draws.at(-1).uniforms.uTime, .1)
  effect.advanceFrame(16.7)
  const firstScheduled = effect.draws.length
  effect.advanceFrame(16.7)
  assert.equal(effect.draws.length, firstScheduled)
  effect.advanceFrame(16.7)
  assert.equal(effect.draws.length, firstScheduled + 1)
  effect.render(undefined, false)
  assert.equal(effect.draws.at(-1).kind, "authored")
  effect.render(undefined, true)
  assert.equal(effect.draws.at(-1).kind, "note8")
  assert.ok(effect.draws.at(-1).uniforms.uTime >= .15)
  assert.equal(effect.note8Allocations, 1)
  effect.render({ ...installedStock, intensity: 3 }, true)
  assert.equal(effect.draws.at(-1).kind, "authored")
  assert.equal(effect.note8Disposals, 1)
  effect.render(undefined, true, true)
  assert.equal(effect.draws.at(-1).kind, "authored")
  assert.equal(effect.note8Allocations, 1)
  effect.unmount()
})

test("the installed Clock reports a completed first draw or terminal buffer allocation failure", () => {
  const healthy = fixture({ installed: true })
  healthy.render(undefined, undefined, true)
  assert.deepEqual(healthy.installedStatuses, [{ status: "ready", draws: 1 }])
  healthy.unmount()

  const allocationFailure = fixture({ installed: true })
  allocationFailure.denyStorage(1)
  allocationFailure.render()
  assert.deepEqual(allocationFailure.installedStatuses, [{ status: "failed", draws: 0 }])
  assert.deepEqual(allocationFailure.readiness, [])
  allocationFailure.unmount()
})

test("a real resize can verify a still after the first GPU fence expires", () => {
  const effect = fixture({ gpuFences: true })
  effect.render(undefined, undefined, true)
  assert.equal(effect.fenceCount, 1)
  effect.advanceFrame(3501)
  assert.deepEqual(effect.readiness, [])

  effect.setSize(795, 384)
  assert.equal(effect.fenceCount, 2, "The new backing samples even though the old verifier stopped")
  effect.signalFences()
  effect.advanceFrame(16)
  assert.deepEqual(effect.readiness, [true])
  effect.unmount()
})

test("only a changed backing restarts an exhausted bitmap verifier", async () => {
  const effect = fixture({ bitmapFrames: true })
  effect.render(undefined, undefined, true)
  await nextTurn()
  for (let sample = 1; sample < 4; sample++) {
    effect.advance(180)
    await nextTurn()
  }
  assert.equal(effect.bitmapCount, 4)
  assert.deepEqual(effect.readiness, [])
  effect.setSize(796, 384)
  await nextTurn()
  assert.equal(effect.bitmapCount, 4, "Same-size redraws cannot refill the sample budget")

  effect.showBitmapPixels()
  effect.setSize(795, 384)
  await nextTurn()
  assert.equal(effect.bitmapCount, 5, "The replacement backing qualifies using its own sample")
  assert.deepEqual(effect.readiness, [true])
  effect.unmount()
})

test("the 24-hour Note 8 renderer draws at 31 ms without changing elapsed shader time", () => {
  for (const paceTwentyFourHour of [false, true]) {
    const effect = fixture({ note8: true })
    effect.render(undefined, true, false, false, true, paceTwentyFourHour)
    effect.advanceFrame(16)
    const afterAnchor = effect.draws.length
    effect.advanceFrame(31)
    assert.equal(effect.draws.length, afterAnchor + Number(paceTwentyFourHour))
    assert.equal(effect.draws.at(-1).kind, "note8")
    assert.equal(effect.draws.at(-1).uniforms.uTime, paceTwentyFourHour ? 0.047 : 0.016)
    effect.unmount()
  }
})

test("a Note 8 cube draw error restores the authored path on the same frame", () => {
  const effect = fixture({ note8: true })
  effect.render(undefined, true)
  effect.failNote8Frame()
  effect.advanceFrame(17)
  assert.equal(effect.draws.at(-1).kind, "authored")
  assert.equal(effect.draws.at(-1).uniforms.uTime, .017)
  assert.equal(effect.note8Disposals, 1)
  effect.render(undefined, false)
  effect.render(undefined, true)
  assert.equal(effect.note8Allocations, 1)
  assert.equal(effect.draws.at(-1).kind, "authored")
  effect.unmount()
})

test("a lost Note 8 cube is not reused after authored recovery", () => {
  const effect = fixture({ note8: true })
  effect.render(undefined, true)
  effect.advanceFrame(17)
  assert.equal(effect.contextLoss(), true)
  effect.advance(200)
  effect.contextRestore()
  assert.equal(effect.draws.at(-1).kind, "authored")
  assert.equal(effect.draws.at(-1).uniforms.uTime, .217)
  assert.equal(effect.note8Allocations, 1)
  assert.equal(effect.note8Disposals, 0, "Context loss already invalidated the cube handles")
  effect.unmount()
})

const screen = { ...measured, mixBlendMode: "screen" }

test("Previous Tools Screen requires the measured fullscreen, readout, active motion and unmodified controls", () => {
  for (const [fixtureOptions, options, reduced, admitted] of [
    [{ attested: false }, screen, false, true],
    [{}, measured, false, true],
    [{}, { ...screen, rayCount: 63 }, false, true],
    [{}, { ...screen, colors: ["#ff8c2a", "#4169e1", "#fb7185", "#13172a"] }, false, true],
    [{}, screen, true, true],
    [{}, screen, false, false],
  ]) {
    const effect = fixture({ previousTools: true, ...fixtureOptions })
    effect.render(options, undefined, reduced, admitted)
    assert.equal(effect.framebufferCount, 0)
    assert.equal(effect.draws.at(-1).kind, "authored")
    assert.deepEqual(effect.draws.at(-1).backing, [1692, 824])
    effect.unmount()
  }
})

test("Previous Tools Screen uses the measured backing and virtual coordinates without pacing", () => {
  const effect = fixture({ previousTools: true })
  effect.setFullscreen(false)
  effect.render(screen)
  assert.equal(effect.framebufferCount, 0)
  effect.advance(100)
  effect.setFullscreen(true)
  assert.equal(effect.framebufferCount, 1)
  let [material, resolved] = effect.draws.slice(-2)
  assert.equal(material.kind, "compact-material")
  assert.equal(material.uniforms.uTime, .100)
  assert.deepEqual(material.uniforms.uResolution, [1692, 824])
  assert.deepEqual(material.uniforms.uRenderToFull, [1692 / 560, 824 / 273])
  assert.deepEqual(material.gradient, [255, 140, 42, 255, 65, 105, 225, 255, 251, 113, 133, 255, 15, 23, 42, 255])
  assert.ok(material.framebuffer)
  assert.equal(resolved.framebuffer, null)
  assert.deepEqual(resolved.backing, [1120, 546])
  assert.deepEqual(resolved.uniforms.uOutput, [1120, 546])
  assert.equal(resolved.uniforms.uTime, material.uniforms.uTime)
  for (let i = 0; i < 3; i++) {
    const draws = effect.draws.length
    effect.advanceFrame(16)
    assert.equal(effect.draws.length, draws + 2)
  }
  assert.equal(effect.framebufferCount, 1)
  effect.setSize(845, 412)
  assert.equal(effect.draws.at(-1).kind, "authored")
  assert.deepEqual(effect.draws.at(-1).backing, [1690, 824])
  assert.equal(effect.framebufferDeletes, 1)
  effect.setSize(846, 412)
  assert.equal(effect.draws.at(-1).kind, "compact-resolve")
  effect.navigate("#/clock?panel=background")
  assert.equal(effect.draws.at(-1).kind, "compact-resolve")
  assert.equal(effect.framebufferCount, 2, "The native shortcut reuses the live fullscreen backing")
  for (const route of [
    "#/timer",
    "#/clock?panel=other",
    "#/clock?panel=background&extra=1",
    "#/clock?extra=1&panel=background",
  ]) {
    effect.navigate(route)
    assert.equal(effect.draws.at(-1).kind, "authored", route)
  }
  effect.navigate("#/clock")
  assert.equal(effect.draws.at(-1).kind, "compact-resolve")
  effect.setFullscreen(false)
  assert.equal(effect.draws.at(-1).kind, "authored")
  assert.deepEqual(effect.draws.at(-1).backing, [1692, 824])
  assert.equal(effect.draws.at(-1).uniforms.uTime, .148)
  assert.equal(effect.framebufferDeletes, 3)
  effect.unmount()
})

test("incomplete allocation and the first resolve error immediately draw authored without leaking GL state", () => {
  for (const mode of [{ incompleteResolve: true }, { failFirstResolve: true }]) {
    const effect = fixture({ previousTools: true, ...mode })
    effect.setFullscreen(false)
    effect.render(screen)
    effect.advance(121)
    effect.setFullscreen(true)
    const actual = effect.draws.at(-1)
    assert.equal(actual.kind, "authored")
    assert.equal(actual.uniforms.uTime, .121)
    assert.deepEqual(actual.backing, [1692, 824])
    assert.equal(actual.framebuffer, null)
    assert.equal(effect.framebufferDeletes, 1)
    assert.equal(effect.error, 0)
    assert.equal(effect.readiness.at(-1), true)
    effect.setFullscreen(false)
    effect.setFullscreen(true)
    assert.equal(effect.framebufferCount, 1)
    effect.unmount()
  }
})

test("a lost Previous Tools Screen context returns to authored at the same elapsed clock", () => {
  const effect = fixture({ previousTools: true })
  effect.render(screen)
  assert.equal(effect.draws.at(-1).kind, "compact-resolve")
  effect.advanceFrame(17)
  assert.equal(effect.contextLoss(), true)
  effect.advance(200)
  effect.contextRestore()
  assert.equal(effect.draws.at(-1).kind, "authored")
  assert.equal(effect.draws.at(-1).uniforms.uTime, .217)
  assert.equal(effect.readiness.at(-1), true)
  assert.equal(effect.framebufferCount, 1)
  effect.unmount()
})


test("Previous Tools prepares the Clock glyphs and warms the same hidden renderer before reveal", () => {
  const effect = fixture({ previousTools: true })
  effect.render(screen, undefined, false, true, false)
  assert.deepEqual(effect.glyphs, [true])
  assert.equal(effect.draws.length, 0)
  assert.equal(effect.framebufferCount, 0)
  assert.equal(effect.canvasStyle.opacity, "0.001")
  effect.advance(1200)
  effect.render(screen)
  assert.equal(effect.draws.at(-1).kind, "compact-resolve")
  assert.equal(effect.canvasStyle.opacity, "0.001")
  for (let i = 0; i < 18; i++) {
    effect.advance(16)
    effect.setSize(846, 412)
  }
  assert.equal(effect.canvasStyle.opacity, "0.001", "Resize draws are not scheduled animation intervals")
  for (let i = 0; i < 16; i++) effect.advanceFrame(16)
  assert.equal(effect.canvasStyle.opacity, "0.001")
  effect.advanceFrame(16)
  assert.equal(effect.canvasStyle.opacity, "")
  assert.equal(effect.canvasStyle.willChange, "opacity")
  assert.equal(effect.framebufferCount, 1)
  effect.setFullscreen(false)
  assert.equal(effect.canvasStyle.willChange, "")
  assert.deepEqual(effect.glyphs, [true, false])
  assert.equal(effect.draws.at(-1).kind, "authored")
  effect.unmount()
})

test("Previous Tools falls back to the visible authored renderer when preparation stalls", () => {
  const effect = fixture({ previousTools: true })
  effect.render(screen, undefined, false, true, false)
  effect.advance(5500)
  assert.equal(effect.canvasStyle.opacity, "")
  assert.equal(effect.framebufferCount, 0)
  assert.deepEqual(effect.glyphs, [true, false])
  assert.equal(effect.draws.at(-1).kind, "authored")
  effect.render(screen)
  assert.equal(effect.framebufferCount, 0)
  effect.unmount()
})

test("Previous Tools route events stop the compact renderer on an unsupported native URL", () => {
  const effect = fixture({ previousTools: true })
  effect.render(screen)
  assert.equal(effect.draws.at(-1).kind, "compact-resolve")
  effect.navigate("#/clock?panel=other", "atmoshaper:native-route")
  assert.equal(effect.draws.at(-1).kind, "authored")
  assert.equal(effect.canvasStyle.opacity, "")
  assert.deepEqual(effect.glyphs, [true, false])
  effect.navigate("#/clock?panel=background", "popstate")
  assert.equal(effect.draws.at(-1).kind, "compact-resolve")
  effect.unmount()
})

test("Previous Tools resumes a warmed canvas after Android briefly covers it", () => {
  const effect = fixture({ previousTools: true })
  effect.render(screen)
  for (let i = 0; i < 17; i++) effect.advanceFrame(16)
  const count = effect.draws.length
  effect.setVisible(false)
  effect.setSize(845, 412)
  effect.advanceFrame(500)
  assert.equal(effect.draws.length, count)
  assert.equal(effect.framebufferDeletes, 0)
  effect.setVisible(true)
  assert.equal(effect.draws.at(-1).kind, "authored")
  assert.deepEqual(effect.draws.at(-1).backing, [1690, 824])
  effect.setSize(846, 412)
  assert.equal(effect.framebufferCount, 1)
  assert.equal(effect.draws.at(-1).kind, "compact-resolve")
  assert.equal(effect.glyphs.at(-1), true)
  effect.unmount()
})

test("Previous Tools reuses warmed fullscreen programs after a windowed Clock visit", () => {
  const effect = fixture({ previousTools: true })
  effect.render(screen)
  for (let i = 0; i < 17; i++) effect.advanceFrame(16)
  assert.equal(effect.canvasStyle.opacity, "")
  effect.setFullscreen(false)
  assert.equal(effect.draws.at(-1).kind, "authored")
  assert.deepEqual(effect.draws.at(-1).backing, [1692, 824])
  assert.equal(effect.framebufferDeletes, 0)
  effect.render(screen, undefined, false, true, false)
  effect.advance(2000)
  effect.setSize(798, 388)
  effect.setFullscreen(true)
  assert.equal(effect.draws.at(-1).kind, "authored")
  assert.deepEqual(effect.draws.at(-1).backing, [1596, 776])
  assert.equal(effect.framebufferDeletes, 0, "Fullscreen entry can precede the final native viewport")
  const beforePreparation = effect.draws.length
  effect.setSize(846, 412)
  assert.equal(effect.draws.length, beforePreparation + 1)
  assert.equal(effect.draws.at(-1).kind, "authored")
  assert.deepEqual(effect.draws.at(-1).backing, [1692, 824])
  assert.equal(effect.framebufferDeletes, 0)
  assert.equal(effect.canvasStyle.opacity, "")
  effect.advance(1200)
  assert.equal(effect.draws.at(-1).kind, "authored")
  effect.render(screen)
  assert.equal(effect.draws.at(-1).kind, "compact-resolve")
  assert.equal(effect.canvasStyle.opacity, "")
  assert.equal(effect.framebufferCount, 1)
  assert.equal(effect.glyphs.at(-1), true)
  assert.deepEqual(effect.draws.at(-1).backing, [1120, 546])
  assert.equal(effect.draws.at(-1).uniforms.uTime, 3.472)
  effect.setFullscreen(false)
  assert.equal(effect.framebufferDeletes, 0, "An interrupted reveal keeps the already warmed programs")
  effect.setFullscreen(true)
  assert.equal(effect.framebufferCount, 1)
  effect.setFullscreen(false)
  assert.equal(effect.framebufferDeletes, 0)
  effect.navigate("#/clock?panel=other", "atmoshaper:native-route")
  assert.equal(effect.framebufferDeletes, 1)
  effect.unmount()
  assert.equal(effect.framebufferDeletes, 1)
})
