import assert from "node:assert/strict"
import { test } from "node:test"
import { createGenerativeFmScheduleScope, createGenerativeFmTransportOwner, runGenerativeFmEndStage } from "../lib/atmosphere/generative-fm-transport-owner.js"

function createTransport() {
  const events = new Map()
  let nextId = 0
  return {
    events,
    scheduleOnce(callback, when) { events.set(++nextId, { callback, when, once: true }); return nextId },
    scheduleRepeat(callback, interval, when) { events.set(++nextId, { callback, interval, when }); return nextId },
    clear(id) { events.delete(id) },
    invoke(id, time) {
      const event = events.get(id)
      if (!event) return
      event.callback(time)
      if (event.once) events.delete(id)
    },
  }
}

test("retiring one scoped piece removes its recurring and recursive schedules only", () => {
  const transport = createTransport()
  const a = createGenerativeFmScheduleScope(transport)
  const b = createGenerativeFmScheduleScope(transport)
  const fired = []
  const foreign = transport.scheduleOnce(() => fired.push("foreign"), "+4")
  const aId = a.run(() => transport.scheduleRepeat((time) => {
    fired.push(time)
    transport.scheduleOnce(() => fired.push("A recursive"), "+2")
  }, 2, "+1"))
  const bId = b.run(() => transport.scheduleOnce(() => fired.push("B"), "+3"))
  transport.invoke(aId, 1.25)
  assert.equal(transport.events.size, 4)
  assert.equal(transport.events.get(aId).when, "+1")
  assert.equal(transport.events.get(aId).interval, 2)
  a.clear()
  assert.deepEqual([...transport.events.keys()], [foreign, bId])
  transport.invoke(bId, 3.25)
  transport.invoke(foreign, 4.25)
  assert.deepEqual(fired, [1.25, "B", "foreign"])
})

test("a failed schedule retires partially allocated events without touching the incumbent", () => {
  const transport = createTransport()
  const a = createGenerativeFmScheduleScope(transport)
  const b = createGenerativeFmScheduleScope(transport)
  const id = a.run(() => transport.scheduleOnce(() => {}, "+1"))
  assert.throws(() => b.run(() => {
    transport.scheduleOnce(() => {}, "+2")
    throw new Error("failed")
  }), /failed/)
  b.clear()
  assert.deepEqual([...transport.events.keys()], [id])
})

test("new stage numeric offsets remain relative to its own start while the transport advances", () => {
  const transport = createTransport()
  const a = createGenerativeFmScheduleScope(transport)
  const id = a.run(() => transport.scheduleOnce(() => {}, 5))
  assert.equal(transport.events.get(id).when, 5)
  const b = createGenerativeFmScheduleScope(transport, { transportAdvancing: true, pieceId: "townsend" })
  const bId = b.run(() => transport.scheduleRepeat(() => {}, 10, 2))
  assert.equal(transport.events.get(bId).when, "+2")
  const bell = createGenerativeFmScheduleScope(transport, { transportAdvancing: true, pieceId: "little-bells" })
  const bellId = bell.run(() => transport.scheduleRepeat(() => {}, 10, 400))
  assert.equal(transport.events.get(bellId).when, "+0.05")
})

test("pinned initial schedules preserve authored numeric delays and recursive callback time arguments", () => {
  const transport = createTransport()
  for (const pieceId of ["apoapsis", "observable-streams", "lemniscate", "townsend"]) {
    const scope = createGenerativeFmScheduleScope(transport, { transportAdvancing: true, pieceId })
    const first = scope.run(() => transport.scheduleRepeat(() => {}, 9, 3.75))
    assert.equal(transport.events.get(first).when, "+3.75", pieceId)
    scope.clear()
  }
  const scope = createGenerativeFmScheduleScope(transport, { transportAdvancing: true, pieceId: "aisatsana" })
  let second
  const first = scope.run(() => transport.scheduleRepeat((time) => {
    assert.equal(time, 42.5)
    second = transport.scheduleOnce(() => {}, "+0.01")
  }, 12))
  assert.equal(transport.events.get(first).when, "+0.05")
  transport.invoke(first, 42.5)
  assert.equal(transport.events.get(second).when, "+0.01")
  const unrecognizedAbsolute = scope.run(() => transport.scheduleOnce(() => {}, 150))
  assert.equal(transport.events.get(unrecognizedAbsolute).when, 150)
  const townsend = createGenerativeFmScheduleScope(transport, { transportAdvancing: true, pieceId: "townsend" })
  const chord = townsend.run(() => transport.scheduleOnce(() => {}, 6.5))
  assert.equal(transport.events.get(chord).when, "+6.5")
})


test("Little Bells aged AudioContext start maps to a reset Transport timeline", () => {
  const transport = createTransport()
  const bell = createGenerativeFmScheduleScope(transport, { transportAdvancing: false, pieceId: "little-bells" })
  const id = bell.run(() => transport.scheduleRepeat(() => {}, 22, 180.1))
  assert.equal(transport.events.get(id).when, 0)
  const a = createGenerativeFmScheduleScope(transport, { pieceId: "townsend" })
  const chord = a.run(() => transport.scheduleOnce(() => {}, 6.5))
  assert.equal(transport.events.get(chord).when, 6.5)
})


for (const preexisting of [false, true]) {
  test(`shared clock ${preexisting ? "already advancing" : "started by music"} survives a retiring scope until its last owned lease`, () => {
    const transport = Object.assign(createTransport(), { state: preexisting ? "started" : "stopped" })
    const operations = { start() { transport.state = "started" }, stop() { transport.state = "stopped" } }
    const owner = createGenerativeFmTransportOwner()
    const foreign = preexisting ? transport.scheduleOnce(() => {}, 90) : null
    const a = createGenerativeFmScheduleScope(transport)
    const b = createGenerativeFmScheduleScope(transport)
    const aId = a.run(() => transport.scheduleRepeat(() => {}, 2, 0))
    owner.acquire(transport, a, operations)
    const bId = b.run(() => transport.scheduleOnce(() => {}, 3))
    owner.acquire(transport, b, operations)
    owner.release(transport, a)
    assert.equal(transport.state, "started")
    assert.equal(transport.events.has(aId), false)
    assert.equal(transport.events.has(bId), true)
    owner.release(transport, b)
    assert.equal(transport.state, preexisting ? "started" : "stopped")
    assert.deepEqual([...transport.events.keys()], foreign === null ? [] : [foreign])
  })
}


test("scoped scheduling restores inherited Transport methods after success and failure", () => {
  const transport = Object.create(createTransport())
  const before = transport.scheduleOnce
  const scope = createGenerativeFmScheduleScope(transport)
  scope.run(() => transport.scheduleOnce(() => {}, 1))
  assert.equal(transport.scheduleOnce, before)
  assert.equal(Object.hasOwn(transport, "scheduleOnce"), false)
  assert.throws(() => scope.run(() => { throw new Error("failed") }), /failed/)
  assert.equal(Object.hasOwn(transport, "scheduleRepeat"), false)
  scope.clear()
})


test("terminal stage cleanup uses a separate clock and restores inherited scheduleOnce exactly", () => {
  const transport = Object.create(createTransport())
  const schedule = transport.scheduleOnce
  const callbacks = []
  runGenerativeFmEndStage(transport, (callback, time) => { callbacks.push({ callback, time }); return 12 }, () => {
    assert.equal(transport.scheduleOnce(() => {}, 123.1), 12)
  })
  assert.equal(callbacks.length, 1)
  assert.equal(callbacks[0].time, 123.1)
  assert.equal(transport.events.size, 0)
  assert.equal(transport.scheduleOnce, schedule)
  assert.equal(Object.hasOwn(transport, "scheduleOnce"), false)
  assert.throws(() => runGenerativeFmEndStage(transport, () => 1, () => { throw new Error("disposal failed") }), /disposal failed/)
  assert.equal(Object.hasOwn(transport, "scheduleOnce"), false)
})


test("Spring Again uses exact reset tick zero only for an initial stopped immediate one-shot", () => {
  const transport = createTransport()
  const stopped = createGenerativeFmScheduleScope(transport, { pieceId: "spring-again", transportStopped: true })
  let recursive
  const first = stopped.run(() => transport.scheduleOnce(() => {
    recursive = transport.scheduleOnce(() => {})
  }))
  assert.equal(transport.events.get(first).when, 0)
  transport.invoke(first, 2)
  assert.equal(transport.events.get(recursive).when, undefined)
  const explicit = stopped.run(() => transport.scheduleOnce(() => {}, "+2"))
  assert.equal(transport.events.get(explicit).when, "+2")
  const repeat = stopped.run(() => transport.scheduleRepeat(() => {}, 4))
  assert.equal(transport.events.get(repeat).when, undefined)
  const paused = createGenerativeFmScheduleScope(transport, { pieceId: "spring-again" })
  const pausedId = paused.run(() => transport.scheduleOnce(() => {}))
  assert.equal(transport.events.get(pausedId).when, undefined)
  const advancing = createGenerativeFmScheduleScope(transport, { pieceId: "spring-again", transportAdvancing: true })
  const advancingId = advancing.run(() => transport.scheduleOnce(() => {}))
  assert.equal(transport.events.get(advancingId).when, "+0.05")
  const other = createGenerativeFmScheduleScope(transport, { pieceId: "aisatsana", transportStopped: true })
  const otherId = other.run(() => transport.scheduleOnce(() => {}))
  assert.equal(transport.events.get(otherId).when, undefined)
})

test("A Viable System starts all three implicit repeats at the stopped origin and retains their intervals", () => {
  const transport = createTransport()
  const scope = createGenerativeFmScheduleScope(transport, { pieceId: "a-viable-system", transportStopped: true })
  // The intervals drawn on the delayed warm replay, in registration order.
  const intervals = [13.268057973767984, 12.967674536381946, 18.114335054580927]
  const ids = scope.run(() => intervals.map(interval => transport.scheduleRepeat(() => {}, interval)))
  assert.deepEqual(ids.map(id => transport.events.get(id).when), [0, 0, 0])
  assert.deepEqual(ids.map(id => transport.events.get(id).interval), intervals)
  scope.clear()
  assert.equal(transport.events.size, 0)
})

test("A Viable System preserves other starts and clears only its own schedules on handoff", () => {
  const transport = createTransport()
  const pieceId = "a-viable-system"
  const stopped = createGenerativeFmScheduleScope(transport, { pieceId, transportStopped: true })
  const paused = createGenerativeFmScheduleScope(transport, { pieceId })
  const advancing = createGenerativeFmScheduleScope(transport, { pieceId, transportAdvancing: true })
  const other = createGenerativeFmScheduleScope(transport, { pieceId: "soundtrack", transportStopped: true })
  const repeat = () => transport.scheduleRepeat(() => {}, 12)
  const pausedId = paused.run(repeat)
  const otherId = other.run(repeat)
  const replacement = advancing.run(repeat)
  assert.equal(transport.events.get(pausedId).when, undefined)
  assert.equal(transport.events.get(otherId).when, undefined)
  assert.equal(transport.events.get(replacement).when, "+0.05")

  let recursive
  const first = stopped.run(() => transport.scheduleRepeat(() => { recursive = repeat() }, 12))
  transport.invoke(first, 2)
  assert.equal(transport.events.get(recursive).when, undefined)
  const once = stopped.run(() => transport.scheduleOnce(() => {}))
  assert.equal(transport.events.get(once).when, undefined)
  for (const start of ["+0", "+2", 3.5]) {
    const explicit = stopped.run(() => transport.scheduleRepeat(() => {}, 12, start))
    assert.equal(transport.events.get(explicit).when, start)
  }
  stopped.clear()
  assert.deepEqual([...transport.events.keys()], [pausedId, otherId, replacement])
})

test("Stratospheric uses timeline zero only for its stopped initial relative-zero one-shots", () => {
  const transport = createTransport()
  const stopped = createGenerativeFmScheduleScope(transport, { pieceId: "stratospheric", transportStopped: true })
  let recursive
  const [zero, later, repeat, explicit] = stopped.run(() => [
    transport.scheduleOnce(() => { recursive = transport.scheduleOnce(() => {}, "+0") }, "+0"),
    transport.scheduleOnce(() => {}, "+8.540547369048"),
    transport.scheduleRepeat(() => {}, 5, "+0"),
    transport.scheduleOnce(() => {}),
  ])
  assert.equal(transport.events.get(zero).when, 0)
  assert.equal(transport.events.get(later).when, "+8.540547369048")
  assert.equal(transport.events.get(repeat).when, "+0")
  assert.equal(transport.events.get(explicit).when, undefined)
  transport.invoke(zero, 2)
  assert.equal(transport.events.get(recursive).when, "+0")

  const paused = createGenerativeFmScheduleScope(transport, { pieceId: "stratospheric" })
  assert.equal(transport.events.get(paused.run(() => transport.scheduleOnce(() => {}, "+0"))).when, "+0")
  const advancing = createGenerativeFmScheduleScope(transport, { pieceId: "stratospheric", transportAdvancing: true })
  assert.equal(transport.events.get(advancing.run(() => transport.scheduleOnce(() => {}, "+0"))).when, "+0.05")
  const other = createGenerativeFmScheduleScope(transport, { pieceId: "soundtrack", transportStopped: true })
  assert.equal(transport.events.get(other.run(() => transport.scheduleOnce(() => {}, "+0"))).when, "+0")
})
