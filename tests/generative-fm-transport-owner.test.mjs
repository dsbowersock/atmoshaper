import assert from "node:assert/strict"
import { test } from "node:test"
import { createGenerativeFmScheduleScope } from "../lib/atmosphere/generative-fm-transport-owner.js"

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
