import test from "node:test"
import assert from "node:assert/strict"
import { finishFixture } from "../scripts/music-performance/download-update-fixture.mjs"

test("fixture cleanup independently attempts disconnect, stop, radio restore and receipt after failures", async () => {
  const receipt = { completed: false }
  const events = []
  const journey = new Error("journey failed")
  await assert.rejects(finishFixture(receipt, [
    ["disconnect", async () => { events.push("disconnect"); throw new Error("debugger failed") }],
    ["force-stop", async () => { events.push("force-stop"); throw new Error("ADB stop failed") }],
    ["restore radio settings", async () => { events.push("restore radio settings") }],
  ], async () => { events.push("receipt") }, journey), error => {
    assert.ok(error instanceof AggregateError)
    assert.equal(error.errors[0], journey)
    assert.equal(error.errors.length, 3)
    return true
  })
  assert.deepEqual(events, ["disconnect", "force-stop", "restore radio settings", "receipt"])
  assert.deepEqual(receipt, { completed: false, error: { message: "journey failed" }, cleanup: [
    { step: "disconnect", completed: false, error: { message: "debugger failed" } },
    { step: "force-stop", completed: false, error: { message: "ADB stop failed" } },
    { step: "restore radio settings", completed: true },
  ] })
})

test("a failing restoration invalidates an otherwise completed fixture receipt", async () => {
  const receipt = { completed: true }
  await assert.rejects(finishFixture(receipt, [
    ["restore radio settings", async () => { throw new Error("radio failed") }],
  ], async () => {}), /restoration failed/)
  assert.equal(receipt.completed, false)
  assert.deepEqual(receipt.cleanup, [{ step: "restore radio settings", completed: false, error: { message: "radio failed" } }])
})
