import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import { it } from "node:test"
import { createCompiledModuleLoader, createElement as createJSXElement, findElement } from "./helpers/compiled-module.mjs"

const load = createCompiledModuleLoader(import.meta.url)
const source = readFileSync(new URL(
  "../components/backgrounds/effects/massage-lab-sparkles.tsx",
  import.meta.url,
), "utf8")

function trialHarness() {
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
  const items = []
  const { default: Fireflies } = load(source, "massage-lab-sparkles.tsx", {
    "react/jsx-runtime": { jsx: createJSXElement },
    react: {
      useCallback: callback => callback,
      useEffect: callback => { effect = callback },
      useId: () => ":fireflies:",
      useMemo: callback => callback(),
      useRef: () => ({ current: host }),
      useState: () => [false, value => loaded.push(value)],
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
          const container = {
            canvas,
            id: { description: id },
            destroyed: false,
            destroy() {
              this.destroyed = true
              if (generated) canvas.remove()
              items.splice(items.indexOf(this), 1)
            },
          }
          items.push(container)
          const completion = Promise.withResolvers()
          requests.push({ ...completion, element, container, color: options.particles.color.value })
          return completion.promise
        },
      },
    },
    "@tsparticles/slim": { loadSlim: async () => {} },
    "@/lib/utils": { cn: (...values) => values.filter(Boolean).join(" ") },
    "@/components/backgrounds/BackgroundHost.module.css": { massageLabSparklesCanvas: "sparkles-canvas" },
    "./observe-fireflies-trial-frame": {
      observeFirefliesTrialFrame(container, observedLayer, onReady) {
        assert.equal(observedLayer, layer)
        assert.equal(container.canvas.isConnected, true)
        onReady(true)
        return () => onReady(false)
      },
    },
  })

  function start(color) {
    const tree = Fireflies({ sparkles: { particleColor: color }, onRenderReadyChange: ready => readiness.push(ready) })
    const trial = findElement(tree, node => typeof node.type === "function")
    trial.type(trial.props)
    const cleanup = effect()
    return { ...requests.at(-1), cleanup }
  }

  return { start, readiness, loaded, items }
}

it("keeps the current Fireflies canvas visible when a previous palette load resolves last", async () => {
  const { start, readiness, loaded, items } = trialHarness()
  const stale = start("#EAF6FF")
  stale.cleanup()
  const current = start("#FF6622")

  current.resolve(current.container)
  await current.promise
  assert.equal(current.container.canvas.isConnected, true)

  stale.resolve(stale.container)
  await stale.promise
  assert.equal(stale.container.destroyed, true)
  assert.equal(current.container.canvas.isConnected, true, "stale cleanup removed the active canvas")
  assert.equal(stale.element.isConnected, false)
  assert.equal(current.color, "#FF6622")
  assert.deepEqual(loaded, [true])
  assert.deepEqual(readiness, [true])

  current.cleanup()
  assert.deepEqual(items, [])
  assert.equal(current.element.isConnected, false)
  assert.deepEqual(readiness, [true, false])
})

it("removes a rejected Fireflies attempt and lets a later palette load start", async () => {
  const { start, readiness, loaded, items } = trialHarness()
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
  assert.equal(current.container.canvas.isConnected, true)
  assert.deepEqual(loaded, [true])
  assert.deepEqual(readiness, [true])

  current.cleanup()
  assert.deepEqual(items, [])
  assert.deepEqual(readiness, [true, false])
})

it("keeps the replacement Fireflies canvas connected when a cancelled load rejects last", async () => {
  const { start, readiness, loaded, items } = trialHarness()
  const cancelled = start("#EAF6FF")
  cancelled.cleanup()
  const current = start("#FF6622")

  current.resolve(current.container)
  await current.promise
  assert.equal(current.container.canvas.isConnected, true)

  cancelled.reject(new Error("Canvas transfer failed"))
  await assert.rejects(cancelled.promise, /Canvas transfer failed/)
  assert.equal(cancelled.container.destroyed, true)
  assert.equal(cancelled.element.isConnected, false)
  assert.equal(current.container.canvas.isConnected, true)
  assert.deepEqual(items, [current.container])
  assert.deepEqual(loaded, [true])
  assert.deepEqual(readiness, [true])

  current.cleanup()
  assert.deepEqual(items, [])
  assert.deepEqual(readiness, [true, false])
})
