import test from "node:test"
import assert from "node:assert/strict"
import { createStationTransportScope } from "../lib/offline-station-transport.js"

function fixture() {
  let next = 0
  const pending = new Map()
  const starts = new Map()
  const transport = { clear(id) { pending.delete(id) } }
  for (const method of ["schedule", "scheduleOnce", "scheduleRepeat"]) transport[method] = (callback, ...args) => { const id = ++next; pending.set(id, callback); starts.set(id, { method, args }); return id }
  return { transport, pending, starts }
}

test("stopping a piece clears discarded repeat IDs and recursively registered events only", () => {
  const { transport, pending } = fixture()
  const outside = transport.scheduleRepeat(() => {})
  const first = createStationTransportScope(transport)
  let calls = 0, nested
  const repeat = first.run(() => transport.scheduleRepeat(() => { calls++; nested = transport.scheduleOnce(() => { calls++ }) }))
  const oldCallback = pending.get(repeat)
  oldCallback()
  assert.ok(pending.has(nested))
  const next = createStationTransportScope(transport)
  const replacement = next.run(() => transport.scheduleRepeat(() => {}))
  first.stop(); first.stop()
  oldCallback()
  assert.equal(calls, 1, "a callback already dispatched before Stop cannot reschedule after it")
  assert.deepEqual([...pending.keys()], [outside, replacement])
  next.stop()
  assert.deepEqual([...pending.keys()], [outside])
})

test("failed scheduling restores shared methods and cancels acquired registrations", () => {
  const { transport, pending } = fixture()
  const original = transport.scheduleRepeat
  const scope = createStationTransportScope(transport)
  assert.throws(() => scope.run(() => { transport.scheduleRepeat(() => {}); throw new Error("schedule failure") }), /schedule failure/)
  assert.equal(transport.scheduleRepeat, original)
  scope.stop()
  assert.equal(pending.size, 0)
  const cleanup = transport.scheduleOnce(() => {})
  assert.ok(pending.has(cleanup), "upstream deactivation can still schedule its final gain disposal outside the stopped scope")
})

test("only Spring's advancing initial implicit one-shots receive the scheduling lead", () => {
  const { transport, pending, starts } = fixture()
  const scope = createStationTransportScope(transport, { pieceId: "spring-again", transportAdvancing: true })
  let recursiveImplicit, recursiveExplicit
  const [implicit, omitted, explicit, repeat, schedule] = scope.run(() => [
    transport.scheduleOnce(() => {
      recursiveImplicit = transport.scheduleOnce(() => {})
      recursiveExplicit = transport.scheduleOnce(() => {}, "+1.25")
    }, undefined),
    transport.scheduleOnce(() => {}),
    transport.scheduleOnce(() => {}, 0),
    transport.scheduleRepeat(() => {}, 2),
    transport.schedule(() => {}, undefined),
  ])
  assert.deepEqual(starts.get(implicit).args, ["+0.05"])
  assert.deepEqual(starts.get(omitted).args, ["+0.05"])
  assert.deepEqual(starts.get(explicit).args, [0])
  assert.deepEqual(starts.get(repeat).args, [2])
  assert.deepEqual(starts.get(schedule).args, [undefined])
  pending.get(implicit)()
  assert.deepEqual(starts.get(recursiveImplicit).args, [])
  assert.deepEqual(starts.get(recursiveExplicit).args, ["+1.25"])
  scope.stop()
  assert.ok(!pending.has(recursiveImplicit) && !pending.has(recursiveExplicit))
})

test("stopped and paused Spring or advancing other pieces retain implicit arguments", () => {
  const { transport, starts } = fixture()
  for (const options of [
    { pieceId: "spring-again", transportAdvancing: false },
    { pieceId: "spring-again" },
    { pieceId: "pulse-code-modulation", transportAdvancing: true },
  ]) {
    const scope = createStationTransportScope(transport, options)
    const [omitted, explicitUndefined] = scope.run(() => [
      transport.scheduleOnce(() => {}),
      transport.scheduleOnce(() => {}, undefined),
    ])
    assert.deepEqual(starts.get(omitted).args, [])
    assert.deepEqual(starts.get(explicitUndefined).args, [undefined])
    scope.stop()
  }
})
