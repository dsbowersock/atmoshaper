import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import test from "node:test"
import { runInNewContext } from "node:vm"
import ts from "typescript"

const filename = "use-stock-dna-surface.ts"
const source = readFileSync(new URL("../components/backgrounds/effects/" + filename, import.meta.url), "utf8")
const parsed = ts.createSourceFile(filename, source, ts.ScriptTarget.Latest, true)
const rendererFunctions = ["getMeasuredViewportWidth", "matchesMeasuredViewport", "matchesMeasuredBounds", "sameBounds", "startSurface", "useStockDnaSurface"]
const profilesSource = parsed.statements.find(node => ts.isVariableStatement(node)
  && node.declarationList.declarations.some(declaration => declaration.name.getText(parsed) === "measuredProfiles"))
assert(profilesSource)
const rendererSource = [profilesSource.getText(parsed), ...rendererFunctions.map(name => {
  const declaration = parsed.statements.find(node => ts.isFunctionDeclaration(node) && node.name?.text === name)
  assert(declaration, name)
  return declaration.getText(parsed)
})].join("\n")
const javascript = ts.transpileModule(rendererSource, {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
}).outputText

function makeTrack(time) {
  return {
    currentTime: time,
    playState: "running",
    playCalls: 0,
    cancelCalls: 0,
    pause() { this.playState = "paused" },
    play() { this.playState = "running"; this.playCalls++ },
    cancel() { this.currentTime = null; this.playState = "idle"; this.cancelCalls++ },
  }
}

class EventSource {
  listeners = new Map()

  addEventListener(name, callback) { this.listeners.set(name, callback) }
  removeEventListener(name, callback) {
    if (this.listeners.get(name) === callback) this.listeners.delete(name)
  }
  dispatch(name) { this.listeners.get(name)?.() }
}

// Use the production start/stop and React effect wiring. Only layout capture,
// Canvas paint and the Chrome-owned animation objects are controlled fixtures.
async function fixture({ model = "XT1575", version = "119.0.6045.193", viewportWidth = 732, adopts = true,
  brand = "Google Chrome" } = {}) {
  const bounds = { x: 0, y: 0, left: 0, top: 0, width: viewportWidth, height: 412 }
  const attributes = new Set()
  const attachedCanvases = new Set()
  const frames = new Map()
  const microtasks = []
  const scene = { visibility: "visible" }
  const composition = { parentElement: scene }
  const root = {
    isConnected: true,
    contains: target => target === composition,
    hasAttribute: key => attributes.has(key),
    getBoundingClientRect: () => bounds,
    prepend: canvas => attachedCanvases.add(canvas),
  }
  scene.parentElement = root
  const document = Object.assign(new EventSource(), {
    fullscreenElement: { contains: item => item === root },
    createElement: () => ({ style: {}, setAttribute() {}, remove() { attachedCanvases.delete(this) } }),
  })
  const viewport = Object.assign(new EventSource(), { width: viewportWidth, height: 412, scale: 1, offsetLeft: 0, offsetTop: 0 })
  const window = Object.assign(new EventSource(), {
    location: { pathname: "/clock" }, visualViewport: viewport,
    innerWidth: viewportWidth, innerHeight: 412, devicePixelRatio: 3.5,
  })
  window.top = window
  let now = 100
  let cleanup
  let released = 0
  let frameId = 0
  let painterDelays
  let tracks = [makeTrack(120), makeTrack(170), makeTrack(215)]
  const exports = {}
  runInNewContext(javascript, {
    exports, document, window, height: 412, dpr: 3.5, boundsTolerance: 0.1,
    navigator: { userAgentData: { mobile: true, platform: "Android",
      getHighEntropyValues: async () => ({ model, fullVersionList: [{ brand, version }] }) } },
    captureScene: () => ({ layout: { nodes: [{ timing: { delay: 0 } }, { timing: { delay: 0 } }] },
      animations: tracks.map(animation => ({ animation, time: animation.currentTime })), paints: [] }),
    createDnaSurfacePainter: (_canvas, layout) => {
      painterDelays = Array.from(layout.nodes, node => node.timing.delay)
      return { paint: () => true, release() { released++ } }
    },
    performance: { now: () => now },
    requestAnimationFrame: callback => { frames.set(++frameId, callback); return frameId },
    cancelAnimationFrame: id => frames.delete(id),
    queueMicrotask: callback => microtasks.push(callback),
    overrideStyle: (element, key, value) => {
      const old = element[key]
      element[key] = value
      return () => { element[key] = old }
    },
    ResizeObserver: class { observe() {} disconnect() {} },
    useLayoutEffect: setup => { cleanup = setup() },
  })
  const mount = async () => {
    exports.useStockDnaSurface({ current: composition }, true)
    await new Promise(resolve => setImmediate(resolve))
    if (!adopts) {
      assert.equal(attachedCanvases.size, 0)
      assert.equal(scene.visibility, "visible")
      assert(tracks.every(track => track.playState === "running"))
      return
    }
    assert.equal(attachedCanvases.size, 1)
    assert.equal(scene.visibility, "hidden")
    assert.equal(frames.size, 1)
    assert(tracks.every(track => track.playState === "paused"))
  }
  await mount()
  if (adopts) assert.deepEqual(painterDelays, [-50, -95])
  const verifyLayerReleased = () => {
    assert.equal(attachedCanvases.size, 0)
    assert.equal(scene.visibility, "visible")
    assert.equal(frames.size, 0)
    assert.equal(released, 1)
  }
  return {
    get tracks() { return tracks }, set tracks(value) { tracks = value },
    setTime: time => { now = time }, cleanup: () => cleanup(),
    flushCommit: () => { for (const callback of microtasks.splice(0)) callback() },
    mount, root, document, window, attributes, verifyLayerReleased,
  }
}

test("the Note 8 stock canvas requires its own measured browser fingerprint and viewport", async () => {
  const measured = { model: "SM-N950U1", version: "119.0.6045.67", viewportWidth: 846 }
  for (const profile of [measured,
    { ...measured, viewportWidth: 732, adopts: false },
    { ...measured, version: "119.0.6045.193", adopts: false },
    { ...measured, brand: "Android WebView", adopts: false },
  ]) {
    const clock = await fixture(profile)
    clock.cleanup()
    clock.flushCommit()
  }
})

test("Motion Off cancels stale paused tracks after React applies the disabled DOM", async () => {
  const clock = await fixture()
  const stale = clock.tracks
  clock.setTime(160)
  clock.cleanup()
  clock.verifyLayerReleased()
  assert(stale.every(track => track.playCalls === 0 && track.playState === "paused"))
  clock.attributes.add("data-reduce-motion")
  clock.flushCommit()
  assert(stale.every(track => track.playCalls === 0 && track.cancelCalls === 1 && track.playState === "idle"))

  clock.attributes.delete("data-reduce-motion")
  clock.tracks = [makeTrack(0), makeTrack(0), makeTrack(0)]
  await clock.mount()
  assert(clock.tracks.every(track => track.cancelCalls === 0 && track.playState === "paused"))
  assert(stale.every(track => track.playCalls === 0 && track.playState === "idle"))
})

test("unmount does not replay the formerly connected track objects", async () => {
  const clock = await fixture()
  clock.cleanup()
  clock.root.isConnected = false
  clock.flushCommit()
  clock.verifyLayerReleased()
  assert(clock.tracks.every(track => track.playCalls === 0 && track.cancelCalls === 1))
})

test("eligibility cleanup still hands back elapsed time when authored motion remains enabled", async () => {
  const clock = await fixture()
  clock.setTime(160)
  clock.cleanup()
  assert(clock.tracks.every(track => track.playCalls === 0))
  clock.setTime(166)
  clock.flushCommit()
  clock.verifyLayerReleased()
  assert.deepEqual(clock.tracks.map(track => track.currentTime), [186, 236, 281])
  assert(clock.tracks.every(track => track.playCalls === 1 && track.cancelCalls === 0))
})

test("turning off just strand rotation leaves the node clocks running", async () => {
  const clock = await fixture()
  clock.setTime(160)
  clock.cleanup()
  clock.attributes.add("data-strand-rotation-disabled")
  clock.flushCommit()
  const [rotation, ...nodes] = clock.tracks
  assert.equal(rotation.playCalls, 0)
  assert.equal(rotation.cancelCalls, 1)
  assert.deepEqual(nodes.map(track => track.currentTime), [230, 275])
  assert(nodes.every(track => track.playCalls === 1 && track.cancelCalls === 0))
})

for (const reason of ["fullscreen exit", "resize"]) {
  test(reason + " hands back the original CSS clocks synchronously", async () => {
    const clock = await fixture()
    clock.setTime(160)
    if (reason === "fullscreen exit") {
      clock.document.fullscreenElement = null
      clock.document.dispatch("fullscreenchange")
    } else {
      clock.window.innerWidth = 731
      clock.window.dispatch("resize")
    }
    clock.verifyLayerReleased()
    assert.deepEqual(clock.tracks.map(track => track.currentTime), [180, 230, 275])
    assert(clock.tracks.every(track => track.playCalls === 1 && track.cancelCalls === 0))
  })
}
