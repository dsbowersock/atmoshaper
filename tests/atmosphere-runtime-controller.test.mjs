import assert from "node:assert/strict"
import { describe, it } from "node:test"
import { createAtmosphereRuntimeController } from "../lib/atmosphere/runtime-controller.js"

describe("Atmosphere runtime controller", () => {
  it("starts a playable station and records the cleanup handle", async () => {
    const events = []
    const controller = createAtmosphereRuntimeController({
      adapters: {
        "tone-proof-drone": async ({ station }) => {
          events.push(`start:${station.id}`)
          return () => events.push(`stop:${station.id}`)
        },
      },
    })

    assert.deepEqual(
      await controller.start({ id: "mlab-proof-drone", runtime: { adapterId: "tone-proof-drone" } }),
      { status: "active", requestId: 1 },
    )

    assert.equal(controller.getActiveStationId(), "mlab-proof-drone")
    assert.deepEqual(events, ["start:mlab-proof-drone"])
  })

  it("stops the previous station before replacement", async () => {
    const events = []
    const controller = createAtmosphereRuntimeController({
      adapters: {
        a: async ({ station }) => {
          events.push(`start:${station.id}`)
          return () => events.push(`stop:${station.id}`)
        },
      },
    })

    await controller.start({ id: "one", runtime: { adapterId: "a" } })
    await controller.start({ id: "two", runtime: { adapterId: "a" } })

    assert.equal(controller.getActiveStationId(), "two")
    assert.deepEqual(events, ["start:one", "stop:one", "start:two"])
  })

  it("activates the newest overlapping start without waiting for an older adapter", async () => {
    const events = []
    let releaseFirst
    let releaseSecond
    let firstAdapterEntered
    let secondAdapterEntered
    const firstReady = new Promise((resolve) => {
      releaseFirst = resolve
    })
    const secondReady = new Promise((resolve) => {
      releaseSecond = resolve
    })
    const firstEntered = new Promise((resolve) => {
      firstAdapterEntered = resolve
    })
    const secondEntered = new Promise((resolve) => {
      secondAdapterEntered = resolve
    })
    const controller = createAtmosphereRuntimeController({
      adapters: {
        a: async ({ station }) => {
          events.push(`start:${station.id}`)
          if (station.id === "one") {
            firstAdapterEntered()
            await firstReady
          } else {
            secondAdapterEntered()
            await secondReady
          }
          return () => events.push(`dispose:${station.id}`)
        },
      },
    })

    const firstStart = controller.start({ id: "one", runtime: { adapterId: "a" } })
    await firstEntered
    const secondStart = controller.start({ id: "two", runtime: { adapterId: "a" } })
    await secondEntered

    releaseSecond()
    assert.deepEqual(await secondStart, { status: "active", requestId: 2 })
    releaseFirst()
    assert.deepEqual(await firstStart, { status: "stale", requestId: 1 })

    assert.equal(controller.getActiveStationId(), "two")
    assert.deepEqual(events, ["start:one", "start:two", "dispose:one"])
  })

  it("lets a stale adapter verify ownership before mutating shared audio state", async () => {
    const events = []
    let releaseFirst
    let firstAdapterEntered
    const firstReady = new Promise((resolve) => {
      releaseFirst = resolve
    })
    const firstEntered = new Promise((resolve) => {
      firstAdapterEntered = resolve
    })
    const controller = createAtmosphereRuntimeController({
      adapters: {
        a: async ({ station, isCurrent }) => {
          if (station.id === "one") {
            firstAdapterEntered()
            await firstReady
          }
          if (isCurrent()) {
            events.push(`claim:${station.id}`)
          }
          return () => events.push(`dispose:${station.id}`)
        },
      },
    })

    const firstStart = controller.start({ id: "one", runtime: { adapterId: "a" } })
    await firstEntered
    assert.deepEqual(
      await controller.start({ id: "two", runtime: { adapterId: "a" } }),
      { status: "active", requestId: 2 },
    )
    releaseFirst()
    assert.deepEqual(await firstStart, { status: "stale", requestId: 1 })

    assert.deepEqual(events, ["claim:two", "dispose:one"])
  })

  it("returns from stop while adapter preparation remains unresolved", async () => {
    const events = []
    let releaseStart
    const startReady = new Promise((resolve) => {
      releaseStart = resolve
    })
    const controller = createAtmosphereRuntimeController({
      adapters: {
        a: async ({ station }) => {
          events.push(`start:${station.id}`)
          await startReady
          return () => events.push(`stop:${station.id}`)
        },
      },
    })

    const start = controller.start({ id: "one", runtime: { adapterId: "a" } })
    await Promise.resolve()
    assert.deepEqual(await controller.stop(), { requestId: 2 })
    assert.equal(controller.getActiveStationId(), null)

    releaseStart()
    assert.deepEqual(await start, { status: "stale", requestId: 1 })

    assert.equal(controller.getActiveStationId(), null)
    assert.deepEqual(events, ["start:one", "stop:one"])
  })

  it("offers an awaited cross-owner barrier for active station disposal", async () => {
    const events = []
    let releaseDisposal
    const disposalReady = new Promise((resolve) => { releaseDisposal = resolve })
    const controller = createAtmosphereRuntimeController({
      adapters: {
        a: async () => {
          const cleanup = () => { events.push("legacy-stop") }
          cleanup.dispose = async () => {
            events.push("dispose:start")
            await disposalReady
            events.push("dispose:end")
          }
          return cleanup
        },
      },
    })
    await controller.start({ id: "one", runtime: { adapterId: "a" } })

    assert.equal(typeof controller.stopAndWait, "function")
    let settled = false
    const barrier = controller.stopAndWait().then(() => { settled = true })
    await Promise.resolve()

    assert.equal(settled, false)
    assert.deepEqual(events, ["dispose:start"])
    releaseDisposal()
    await barrier
    assert.deepEqual(events, ["dispose:start", "dispose:end"])
  })

  it("awaited cross-owner disposal includes an adapter still preparing", async () => {
    const events = []
    let releasePreparation
    const preparationReady = new Promise((resolve) => { releasePreparation = resolve })
    const controller = createAtmosphereRuntimeController({
      adapters: {
        a: async () => {
          events.push("prepare")
          await preparationReady
          const cleanup = () => { events.push("legacy-stop") }
          cleanup.dispose = async () => { events.push("dispose") }
          return cleanup
        },
      },
    })
    const starting = controller.start({ id: "one", runtime: { adapterId: "a" } })
    await Promise.resolve()

    assert.equal(typeof controller.stopAndWait, "function")
    let settled = false
    const barrier = controller.stopAndWait().then(() => { settled = true })
    await Promise.resolve()
    assert.equal(settled, false)

    releasePreparation()
    await barrier
    assert.deepEqual(await starting, { status: "stale", requestId: 1 })
    assert.deepEqual(events, ["prepare", "dispose"])
  })

  it("does not reactivate a station after a stop cancels a slow start", async () => {
    const events = []
    let releaseStart
    const startReady = new Promise((resolve) => {
      releaseStart = resolve
    })
    const controller = createAtmosphereRuntimeController({
      adapters: {
        a: async ({ station }) => {
          events.push(`start:${station.id}`)
          await startReady
          return () => events.push(`stop:${station.id}`)
        },
      },
    })

    const start = controller.start({ id: "one", runtime: { adapterId: "a" } })
    const stop = controller.stop()

    releaseStart()
    await start

    assert.equal(controller.getActiveStationId(), null)
    assert.deepEqual(events, ["start:one", "stop:one"])

    await stop
    assert.equal(controller.getActiveStationId(), null)
  })

  it("keeps a newer active station when a stale adapter rejects", async () => {
    let rejectFirst
    let firstAdapterEntered
    const firstRejected = new Promise((_, reject) => {
      rejectFirst = reject
    })
    const firstEntered = new Promise((resolve) => {
      firstAdapterEntered = resolve
    })
    const controller = createAtmosphereRuntimeController({
      adapters: {
        a: async ({ station }) => {
          if (station.id === "one") {
            firstAdapterEntered()
            await firstRejected
          }
        },
      },
    })

    const firstStart = controller.start({ id: "one", runtime: { adapterId: "a" } })
    await firstEntered
    assert.deepEqual(
      await controller.start({ id: "two", runtime: { adapterId: "a" } }),
      { status: "active", requestId: 2 },
    )

    rejectFirst(new Error("First audio failed"))
    await assert.rejects(() => firstStart, /First audio failed/)
    assert.equal(controller.getActiveStationId(), "two")
  })

  it("disposes each of two stale activations exactly once", async () => {
    const events = []
    const releases = new Map()
    const entered = new Map()
    const controller = createAtmosphereRuntimeController({
      adapters: {
        a: async ({ station }) => {
          if (station.id !== "three") {
            const ready = new Promise((resolve) => releases.set(station.id, resolve))
            entered.set(station.id, true)
            await ready
          }
          return () => events.push(`dispose:${station.id}`)
        },
      },
    })

    const firstStart = controller.start({ id: "one", runtime: { adapterId: "a" } })
    while (!entered.has("one")) await Promise.resolve()
    const secondStart = controller.start({ id: "two", runtime: { adapterId: "a" } })
    while (!entered.has("two")) await Promise.resolve()
    assert.deepEqual(
      await controller.start({ id: "three", runtime: { adapterId: "a" } }),
      { status: "active", requestId: 3 },
    )

    releases.get("one")?.()
    releases.get("two")?.()
    assert.deepEqual(await firstStart, { status: "stale", requestId: 1 })
    assert.deepEqual(await secondStart, { status: "stale", requestId: 2 })
    await controller.stop()

    assert.deepEqual(events, ["dispose:one", "dispose:two", "dispose:three"])
  })

  it("detaches active cleanup before a replacement adapter resolves", async () => {
    const events = []
    let releaseSecond
    const secondReady = new Promise((resolve) => {
      releaseSecond = resolve
    })
    const controller = createAtmosphereRuntimeController({
      adapters: {
        a: async ({ station }) => {
          events.push(`start:${station.id}`)
          if (station.id === "two") await secondReady
          return () => events.push(`dispose:${station.id}`)
        },
      },
    })

    await controller.start({ id: "one", runtime: { adapterId: "a" } })
    const secondStart = controller.start({ id: "two", runtime: { adapterId: "a" } })

    assert.equal(controller.getActiveStationId(), null)
    assert.deepEqual(events, ["start:one", "dispose:one", "start:two"])
    releaseSecond()
    assert.deepEqual(await secondStart, { status: "active", requestId: 2 })
  })

  it("clears active state when a station fails to start", async () => {
    const events = []
    const controller = createAtmosphereRuntimeController({
      adapters: {
        bad: async () => {
          events.push("start:bad")
          throw new Error("Audio failed")
        },
      },
    })

    await assert.rejects(
      () => controller.start({ id: "bad-station", runtime: { adapterId: "bad" } }),
      /Audio failed/,
    )

    assert.equal(controller.getActiveStationId(), null)
    assert.deepEqual(events, ["start:bad"])
  })

  it("throws when an adapter is missing", async () => {
    const controller = createAtmosphereRuntimeController({ adapters: {} })

    await assert.rejects(
      () => controller.start({ id: "missing", runtime: { adapterId: "missing-adapter" } }),
      /No Atmosphere runtime adapter registered: missing-adapter/,
    )
  })
})

it("aborts only the obsolete pending adapter when a newer Play or Stop is requested", async () => {
  const signals = new Map()
  const controller = createAtmosphereRuntimeController({
    adapters: {
      a: async ({ station, signal }) => {
        signals.set(station.id, signal)
        if (station.id === "active") return () => {}
        await new Promise((resolve, reject) => {
          signal.addEventListener("abort", () => reject(signal.reason), { once: true })
        })
      },
    },
  })
  const station = (id) => ({ id, runtime: { adapterId: "a" } })
  const prior = controller.start(station("old"))
  await controller.start(station("active"))
  assert.deepEqual(await prior, { status: "stale", requestId: 1 })
  assert.equal(signals.get("old").aborted, true)
  assert.equal(signals.get("active").aborted, false)
  const pending = controller.start(station("pending"))
  controller.stop()
  assert.deepEqual(await pending, { status: "stale", requestId: 3 })
  assert.equal(signals.get("pending").aborted, true)
  assert.equal(signals.get("active").aborted, false)
})

it("keeps incumbent through held preparation, canceled output wait, and failed replacement", async () => {
  const events = []
  let ready
  let outputReady
  const station = (id) => ({ id, runtime: { adapterId: "a" } })
  const controller = createAtmosphereRuntimeController({
    retainIncumbent: true,
    adapters: { a: async ({ station, signal }) => {
      if (station.id === "b") await new Promise((resolve) => { ready = resolve })
      if (station.id === "failure") throw new Error("preparation failed")
      const handle = () => events.push(`retired:${station.id}`)
      handle.activate = () => events.push(`scheduled:${station.id}`)
      handle.fadeIn = () => events.push(`audible:${station.id}`)
      handle.waitForSignal = () => new Promise((resolve, reject) => {
        outputReady = resolve
        signal.addEventListener("abort", () => reject(signal.reason), { once: true })
      })
      return handle
    } },
  })
  await controller.start(station("a"))
  const pending = controller.start(station("b"))
  assert.equal(controller.getActiveStationId(), "a")
  assert.deepEqual(events, ["scheduled:a", "audible:a"])
  ready()
  while (!outputReady) await Promise.resolve()
  assert.equal(controller.getActiveStationId(), "a")
  controller.cancelPending()
  assert.equal((await pending).status, "stale")
  assert.equal(controller.getActiveStationId(), "a")
  await assert.rejects(controller.start(station("failure")), /preparation failed/)
  assert.equal(controller.getActiveStationId(), "a")
  assert.deepEqual(events, ["scheduled:a", "audible:a", "scheduled:b", "retired:b"])
})

it("the constrained path fully disposes the incumbent before candidate scheduling and rebuilds it on failure", async () => {
  const activeSchedules = new Set()
  const events = []
  const station = (id) => ({ id, runtime: { adapterId: "a" } })
  const controller = createAtmosphereRuntimeController({
    retainIncumbent: true,
    shouldOverlap: () => false,
    adapters: { a: async ({ station }) => {
      events.push(`prepare:${station.id}`)
      const handle = () => { activeSchedules.delete(station.id); events.push(`dispose:${station.id}`) }
      handle.activate = () => {
        assert.equal(activeSchedules.size, 0)
        activeSchedules.add(station.id)
        events.push(`schedule:${station.id}`)
        if (station.id === "bad") throw new Error("schedule failed")
      }
      handle.fadeIn = () => events.push(`audible:${station.id}`)
      handle.waitForSignal = async () => { throw new Error("Exclusive handoff may not wait through an authored opening.") }
      return handle
    } },
  })
  await controller.start(station("a"))
  await assert.rejects(controller.start(station("bad")), /schedule failed/)
  assert.equal(controller.getActiveStationId(), "a")
  assert.deepEqual([...activeSchedules], ["a"])
  await controller.start(station("b"))
  assert.equal(controller.getActiveStationId(), "b")
  assert.deepEqual([...activeSchedules], ["b"])
  assert.deepEqual(events, ["prepare:a", "schedule:a", "audible:a", "prepare:bad", "dispose:a", "schedule:bad", "dispose:bad", "prepare:a", "schedule:a", "audible:a", "prepare:b", "dispose:a", "schedule:b", "audible:b"])
  controller.stop()
  assert.equal(activeSchedules.size, 0)
})

for (const stop of [false, true]) {
  it(`${stop ? "Stop" : "Cancel"} during exclusive fade retires the candidate ${stop ? "without late recovery" : "and restores the incumbent"}`, async () => {
    let enteredFade, releaseFade
    const fading = new Promise((resolve) => { enteredFade = resolve })
    const fadeGate = new Promise((resolve) => { releaseFade = resolve })
    const events = []
    let first = true
    const station = (id) => ({ id, runtime: { adapterId: "a" } })
    const controller = createAtmosphereRuntimeController({
      retainIncumbent: true, shouldOverlap: () => false,
      adapters: { a: async ({ station }) => {
        const handle = () => events.push(`dispose:${station.id}`)
        let disposing
        handle.dispose = () => disposing ??= (async () => {
          if (station.id === "a" && first) {
            first = false
            enteredFade()
            await fadeGate
          }
          handle()
        })()
        handle.activate = () => events.push(`schedule:${station.id}`)
        handle.fadeIn = () => events.push(`audible:${station.id}`)
        return handle
      } },
    })
    await controller.start(station("a"))
    const replacement = controller.start(station("b"))
    await fading
    const cancellation = stop ? controller.stopAndWait() : controller.cancelPending()
    releaseFade()
    await cancellation
    assert.equal((await replacement).status, "stale")
    assert.equal(controller.getActiveStationId(), stop ? null : "a")
    assert.deepEqual(events, ["schedule:a", "audible:a", "dispose:a", "dispose:b", ...(stop ? [] : ["schedule:a", "audible:a"])])
  })
}

for (const recoveryFails of [false, true]) {
  it(`newest preparation failure observes the older exclusive recovery ${recoveryFails ? "failure" : "success"}`, async () => {
    let enterRecovery, settleRecovery
    const recovering = new Promise((resolve) => { enterRecovery = resolve })
    const recoveryGate = new Promise((resolve, reject) => { settleRecovery = () => recoveryFails ? reject(new Error("recovery failed")) : resolve() })
    const events = []
    let aPreparations = 0
    const station = id => ({ id, runtime: { adapterId: "a" } })
    const controller = createAtmosphereRuntimeController({
      retainIncumbent: true, shouldOverlap: () => false,
      adapters: { a: async ({ station }) => {
        if (station.id === "a" && ++aPreparations === 2) { enterRecovery(); await recoveryGate }
        if (station.id === "c") throw new Error("C preparation failed")
        const handle = () => events.push(`dispose:${station.id}`)
        handle.activate = () => {
          events.push(`schedule:${station.id}`)
          if (station.id === "b") throw new Error("B scheduling failed")
        }
        handle.fadeIn = () => events.push(`audible:${station.id}`)
        return handle
      } },
    })
    await controller.start(station("a"))
    const oldFailure = controller.start(station("b")).catch(error => error.message)
    await recovering
    const latestFailure = controller.start(station("c")).catch(async error => {
      await controller.waitForTransition()
      return { error: error.message, graphOwned: controller.hasActiveGraph(), stationId: controller.getActiveStationId() }
    })
    assert.equal(controller.getActiveStationId(), "a")
    assert.equal(controller.hasActiveGraph(), false)
    let observedLatest = false
    void latestFailure.then(() => { observedLatest = true })
    await Promise.resolve()
    assert.equal(observedLatest, false)
    settleRecovery()
    assert.equal(await oldFailure, recoveryFails ? "The previous station could not be restored." : "B scheduling failed")
    assert.deepEqual(await latestFailure, { error: "C preparation failed", graphOwned: !recoveryFails, stationId: recoveryFails ? null : "a" })
    assert.deepEqual(events, ["schedule:a", "audible:a", "dispose:a", "schedule:b", "dispose:b", ...(recoveryFails ? [] : ["schedule:a", "audible:a"])])
  })
}
