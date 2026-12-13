import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import { it } from "node:test"
import { runInNewContext } from "node:vm"
import { compileCommonJsModule, createCompiledModuleLoader, createElement as createJSXElement, findElement } from "./helpers/compiled-module.mjs"

const load = createCompiledModuleLoader(import.meta.url)
const source = readFileSync(new URL(
  "../components/backgrounds/effects/massage-lab-sparkles.tsx",
  import.meta.url,
), "utf8")
const clockCapSource = readFileSync(new URL(
  "../components/backgrounds/effects/fireflies-clock-cap.ts",
  import.meta.url,
), "utf8")
const clockCap = load(clockCapSource, "fireflies-clock-cap.ts")

function trialHarness(t) {
  // Keep the layout recovery timer under this test's control so ownership
  // cleanup can be checked without waiting for any real browser deadline.
  const recoveries = new Map()
  const browserWindow = Object.getOwnPropertyDescriptor(globalThis, "window")
  const browserDocument = Object.getOwnPropertyDescriptor(globalThis, "document")
  const visibility = Object.assign(new EventTarget(), { hidden: false })
  Object.defineProperty(globalThis, "document", { configurable: true, value: visibility })
  let nextRecovery = 0
  Object.defineProperty(globalThis, "window", {
    configurable: true,
    value: {
      setTimeout(callback, delay) {
        assert.equal(delay, 1_000)
        const recovery = ++nextRecovery
        recoveries.set(recovery, callback)
        return recovery
      },
    },
  })
  t.after(() => {
    if (browserWindow) Object.defineProperty(globalThis, "window", browserWindow)
    else delete globalThis.window
    if (browserDocument) Object.defineProperty(globalThis, "document", browserDocument)
    else delete globalThis.document
  })
  const clearTimer = globalThis.clearTimeout
  t.mock.method(globalThis, "clearTimeout", timer => {
    if (!recoveries.delete(timer)) clearTimer(timer)
  })
  const document = { createElement }
  function createElement(tag) {
    const node = {
      tag,
      ownerDocument: document,
      children: [],
      parentElement: null,
      get isConnected() {
        return this === layer || Boolean(this.parentElement?.isConnected)
      },
      append(child) {
        this.children.push(child)
        child.parentElement = this
      },
      remove() {
        const parent = this.parentElement
        if (!parent) return
        parent.children.splice(parent.children.indexOf(this), 1)
        this.parentElement = null
      },
    }
    return node
  }
  const layer = document.createElement("layer")
  const host = document.createElement("host")
  layer.append(host)

  const requests = []
  const readiness = []
  const loaded = []
  let effect
  let renderedContainer
  const attachedStockPainters = []
  const detachedStockPainters = []
  const items = []
  const { default: Fireflies } = load(source, "massage-lab-sparkles.tsx", {
    "react/jsx-runtime": { jsx: createJSXElement },
    react: {
      useCallback: callback => callback,
      useEffect: callback => { effect = callback },
      useId: () => ":fireflies:",
      useMemo: callback => callback(),
      useRef: () => ({ current: host }),
      useState: initial => [renderedContainer ?? initial, value => loaded.push(value)],
    },
    "@tsparticles/react": { default: "Particles", ParticlesProvider: "ParticlesProvider", useParticlesProvider: () => ({ loaded: true }) },
    "@tsparticles/engine": {
      tsParticles: {
        items,
        load({ id, element, options }) {
          // tsParticles reuses the first canvas already in an element. The
          // container which generated it still removes it when destroyed.
          let canvas = element.children.find(child => child.tag === "canvas")
          const generated = !canvas
          if (!canvas) {
            canvas = document.createElement("canvas")
            element.append(canvas)
          }
          Object.assign(canvas, { offsetWidth: 400, offsetHeight: 195, width: 300, height: 150 })
          const container = {
            canvas: { domElement: canvas, initPlugins() {}, renderCanvas: {
              get width() { return 400 },
              set width(value) { assert.equal(value, 400); container.backingResets++ },
              height: 195,
            } },
            id: { description: id },
            destroyed: false,
            plugins: [],
            retina: { pixelRatio: 1 },
            animationStatus: options.autoPlay,
            backingResets: 0,
            draws: 0,
            draw() { this.draws++ },
            destroy() {
              this.destroyed = true
              for (const plugin of this.plugins) plugin.destroy?.()
              if (generated) canvas.remove()
              items.splice(items.indexOf(this), 1)
            },
          }
          items.push(container)
          const completion = Promise.withResolvers()
          requests.push({ ...completion, element, container, color: options.particles.paint?.color?.value })
          return completion.promise
        },
      },
    },
    "@tsparticles/slim": { loadSlim: async () => {} },
    "@/lib/utils": { cn: (...values) => values.filter(Boolean).join(" ") },
    "@/components/backgrounds/BackgroundHost.module.css": { massageLabSparklesCanvas: "sparkles-canvas" },
    "./fireflies-clock-cap": clockCap,
    "./fireflies-stock-painter": {
      attachStockFirefliesPainter(container) {
        attachedStockPainters.push(container)
        return () => detachedStockPainters.push(container)
      },
    },
    "./observe-fireflies-trial-frame": {
      observeFirefliesTrialFrame(container, observedLayer, onReady) {
        assert.equal(observedLayer, layer)
        assert.equal(container.canvas.domElement.isConnected, true)
        onReady(true)
        return () => onReady(false)
      },
    },
  })

  function renderParent(props, container) {
    renderedContainer = container
    const tree = Fireflies(props)
    const attachEffect = effect
    renderedContainer = undefined
    return { tree, attachEffect }
  }

  function start(color, reduceMotion = false, installedFirefliesNote8Stock = false) {
    const props = {
      sparkles: { particleColor: color }, reduceMotion, installedFirefliesNote8Stock,
      onRenderReadyChange: ready => readiness.push(ready),
    }
    const { tree, attachEffect } = renderParent(props)
    attachEffect()
    const trial = findElement(tree, node => typeof node.type === "function")
    trial.type(trial.props)
    const cleanup = effect()
    const request = requests.at(-1)
    return { ...request, cleanup,
      attachAfterLoad: () => renderParent(props, request.container).attachEffect() }
  }

  async function attachInstalled(container) {
    const props = { installedFirefliesNote8Stock: true }
    const { tree, attachEffect } = renderParent(props)
    assert.equal(attachEffect(), undefined)
    const particles = findElement(tree, node => typeof node.props?.particlesLoaded === "function")
    assert.ok(particles)
    await particles.props.particlesLoaded(container)
    return renderParent(props, loaded.at(-1)).attachEffect()
  }

  function runRecoveryTimer() {
    const next = recoveries.entries().next().value
    assert.ok(next, "the next Fireflies commit check is scheduled")
    const [id, callback] = next
    recoveries.delete(id)
    callback()
  }

  function setHidden(hidden) {
    visibility.hidden = hidden
    visibility.dispatchEvent(new Event("visibilitychange"))
  }

  return {
    start, readiness, loaded, items, recoveries, runRecoveryTimer, setHidden,
    attachInstalled, attachedStockPainters, detachedStockPainters,
  }
}

it("attaches the stock Note 8 painter after loading only in the installed Clock", async t => {
  const { start, attachInstalled, attachedStockPainters, detachedStockPainters } = trialHarness(t)
  const trial = start("#EAF6FF", false, true)
  assert.equal(trial.color, undefined, "Source uses the engine's stock white paint")
  trial.resolve(trial.container)
  await trial.promise

  assert.equal(trial.attachAfterLoad(), undefined)
  assert.deepEqual(attachedStockPainters, [])

  const detachInstalled = await attachInstalled(trial.container)
  assert.deepEqual(attachedStockPainters, [trial.container])
  assert.equal(typeof detachInstalled, "function")
  detachInstalled()
  assert.deepEqual(detachedStockPainters, [trial.container])
  trial.cleanup()
})

it("keeps the current Fireflies canvas visible when a previous palette load resolves last", async t => {
  const { start, readiness, loaded, items, recoveries } = trialHarness(t)
  const stale = start("#EAF6FF")
  stale.cleanup()
  const current = start("#FF6622")

  current.resolve(current.container)
  await current.promise
  assert.equal(current.container.canvas.domElement.isConnected, true)

  stale.resolve(stale.container)
  await stale.promise
  assert.equal(stale.container.destroyed, true)
  assert.equal(current.container.canvas.domElement.isConnected, true, "stale cleanup removed the active canvas")
  assert.equal(stale.element.isConnected, false)
  assert.equal(current.color, "#FF6622")
  assert.deepEqual(loaded, [current.container])
  assert.deepEqual(readiness, [true])
  assert.equal(recoveries.size, 1)

  current.cleanup()
  assert.deepEqual(items, [])
  assert.equal(recoveries.size, 0)
  assert.equal(current.element.isConnected, false)
  assert.deepEqual(readiness, [true, false])
})

it("removes a rejected Fireflies attempt and lets a later palette load start", async t => {
  const { start, readiness, loaded, items, recoveries } = trialHarness(t)
  const failed = start("#EAF6FF")
  failed.reject(new Error("Canvas transfer failed"))
  await assert.rejects(failed.promise, /Canvas transfer failed/)
  assert.equal(failed.element.isConnected, false)
  assert.deepEqual(items, [])
  assert.deepEqual(readiness, [])
  failed.cleanup()

  const current = start("#FF6622")
  current.resolve(current.container)
  await current.promise
  assert.equal(current.container.canvas.domElement.isConnected, true)
  assert.deepEqual(loaded, [current.container])
  assert.deepEqual(readiness, [true])

  current.cleanup()
  assert.deepEqual(items, [])
  assert.equal(recoveries.size, 0)
  assert.deepEqual(readiness, [true, false])
})

it("keeps the replacement Fireflies canvas connected when a cancelled load rejects last", async t => {
  const { start, readiness, loaded, items, recoveries } = trialHarness(t)
  const cancelled = start("#EAF6FF")
  cancelled.cleanup()
  const current = start("#FF6622")

  current.resolve(current.container)
  await current.promise
  assert.equal(current.container.canvas.domElement.isConnected, true)

  cancelled.reject(new Error("Canvas transfer failed"))
  await assert.rejects(cancelled.promise, /Canvas transfer failed/)
  assert.equal(cancelled.container.destroyed, true)
  assert.equal(cancelled.element.isConnected, false)
  assert.equal(current.container.canvas.domElement.isConnected, true)
  assert.deepEqual(items, [current.container])
  assert.deepEqual(loaded, [current.container])
  assert.deepEqual(readiness, [true])

  current.cleanup()
  assert.deepEqual(items, [])
  assert.equal(recoveries.size, 0)
  assert.deepEqual(readiness, [true, false])
})

for (const reduceMotion of [false, true]) {
  it(`recovers a missed Fireflies commit after becoming visible with motion ${reduceMotion ? "off" : "on"}`, async t => {
    const { start, recoveries, runRecoveryTimer, setHidden } = trialHarness(t)
    const trial = start("#EAF6FF", reduceMotion)
    trial.resolve(trial.container)
    await trial.promise
    const openingDraws = trial.container.draws

    setHidden(true)
    runRecoveryTimer()
    assert.equal(trial.container.backingResets, 0)
    assert.equal(recoveries.size, 0)

    setHidden(false)
    runRecoveryTimer()
    assert.equal(trial.container.backingResets, 1)
    assert.equal(trial.container.draws - openingDraws, reduceMotion ? 1 : 0)

    setHidden(true)
    setHidden(false)
    assert.equal(recoveries.size, 0)
    trial.cleanup()
  })
}

it("removes the hidden Fireflies recovery listener when the trial closes", async t => {
  const { start, recoveries, runRecoveryTimer, setHidden } = trialHarness(t)
  const trial = start("#EAF6FF")
  trial.resolve(trial.container)
  await trial.promise
  setHidden(true)
  runRecoveryTimer()
  trial.cleanup()

  setHidden(false)
  assert.equal(recoveries.size, 0)
  assert.equal(trial.container.backingResets, 0)
})

it("only starts a Fireflies trial after the visible backing matches a painted field", () => {
  const callbacks = new Map()
  let nextCallback = 0
  const schedule = callback => {
    callbacks.set(++nextCallback, callback)
    return nextCallback
  }
  const tick = () => {
    for (const [id, callback] of [...callbacks]) {
      callbacks.delete(id)
      callback()
    }
  }
  const backing = Object.assign(new EventTarget(), { width: 400, height: 195 })
  const canvas = { width: 300, height: 150, isConnected: true }
  const reads = []
  const sampleContext = {
    clearRect() {},
    drawImage(source) { reads.push(source) },
    getImageData: () => ({ data: [255, 255, 255, 255] }),
  }
  const layer = {
    contains: child => child === canvas,
    ownerDocument: { createElement: () => ({ getContext: () => sampleContext }) },
  }
  const exports = {}
  const observerSource = readFileSync(new URL(
    "../components/backgrounds/effects/observe-fireflies-trial-frame.ts",
    import.meta.url,
  ), "utf8")
  runInNewContext(compileCommonJsModule(observerSource, "observe-fireflies-trial-frame.ts"), {
    exports,
    document: { hidden: false },
    getComputedStyle: () => ({ opacity: "1" }),
    window: {
      setTimeout: schedule,
      clearTimeout: id => callbacks.delete(id),
      requestAnimationFrame: schedule,
      cancelAnimationFrame: id => callbacks.delete(id),
    },
  })

  const readiness = []
  const release = exports.observeFirefliesTrialFrame(
    { canvas: { renderCanvas: backing, domElement: canvas } },
    layer,
    ready => readiness.push(ready),
  )
  tick()
  tick()
  assert.deepEqual(reads, [], "the mismatch masks even a painted render backing")
  assert.deepEqual(readiness, [])

  Object.assign(canvas, { width: 400, height: 195 })
  tick()
  tick()
  assert.deepEqual(reads, [backing])
  assert.deepEqual(readiness, [true])
  assert.equal(callbacks.size, 0)

  backing.dispatchEvent(new Event("contextlost"))
  assert.deepEqual(readiness, [true, false])
  release()
  assert.deepEqual(readiness, [true, false])
})

it("applies the measured Fireflies cap only while the owned Canvas is visible at the tested geometry", t => {
  const browser = Object.assign(new EventTarget(), { innerWidth: 823, innerHeight: 384, devicePixelRatio: 3.75 })
  const page = Object.assign(new EventTarget(), { hidden: false })
  const element = { isConnected: true, offsetWidth: 823, offsetHeight: 384 }
  const backing = { width: 300, height: 150 }
  let engineResizeHooks = []
  const container = {
    canvas: {
      domElement: element,
      renderCanvas: backing,
      initPlugins() { engineResizeHooks = container.plugins.map(plugin => plugin.resize).filter(Boolean) },
    },
    plugins: [],
    destroyed: false,
    fpsLimit: clockCap.stockFirefliesFpsLimit,
  }
  let observeResize
  let disconnected = false
  class ResizeObserver {
    constructor(callback) { observeResize = callback }
    observe(target) { assert.equal(target, element) }
    disconnect() { disconnected = true }
  }
  for (const [name, value] of Object.entries({ window: browser, document: page, ResizeObserver })) {
    const original = Object.getOwnPropertyDescriptor(globalThis, name)
    Object.defineProperty(globalThis, name, { configurable: true, value })
    t.after(() => {
      if (original) Object.defineProperty(globalThis, name, original)
      else delete globalThis[name]
    })
  }
  const cleanup = clockCap.attachMeasuredFirefliesCap(container)
  assert.equal(container.fpsLimit, 45, "an uncommitted backing keeps the stock cap")
  browser.dispatchEvent(new Event("resize"))
  observeResize()
  assert.equal(container.fpsLimit, 45, "CSS geometry settles before the engine changes the backing")
  Object.assign(backing, { width: 3086, height: 1440 })
  assert.equal(engineResizeHooks.length, 1)
  engineResizeHooks[0]()
  assert.equal(container.fpsLimit, 62)
  page.hidden = true
  page.dispatchEvent(new Event("visibilitychange"))
  assert.equal(container.fpsLimit, 45)
  page.hidden = false
  page.dispatchEvent(new Event("visibilitychange"))
  assert.equal(container.fpsLimit, 62)
  browser.innerWidth = 822
  browser.dispatchEvent(new Event("resize"))
  assert.equal(container.fpsLimit, 45)
  browser.innerWidth = 823
  browser.dispatchEvent(new Event("resize"))
  assert.equal(container.fpsLimit, 62)
  cleanup()
  assert.equal(disconnected, true)
  assert.deepEqual(engineResizeHooks, [])
  assert.deepEqual(container.plugins, [])
  assert.equal(container.fpsLimit, 45)
  observeResize()
  browser.dispatchEvent(new Event("resize"))
  page.dispatchEvent(new Event("visibilitychange"))
  assert.equal(container.fpsLimit, 45, "former listeners cannot reapply the cap after unmount")
})
