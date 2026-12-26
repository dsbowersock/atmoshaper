import assert from "node:assert/strict"
import { test } from "node:test"
import { canOverlapStationHandoff } from "../lib/atmosphere/station-handoff-policy.js"

const sources = { incumbentId: "mlab-proof-drone", candidateId: "generative-fm-aisatsana" }

test("only affirmative device capacity permits overlapping live music schedules", () => {
  assert.equal(canOverlapStationHandoff({ ...sources, memoryGiB: 8, hardwareConcurrency: 8 }), true)
  for (const capacity of [{ memoryGiB: 4, hardwareConcurrency: 8 }, { hardwareConcurrency: 8 }, { memoryGiB: 8, hardwareConcurrency: 2 }]) {
    assert.equal(canOverlapStationHandoff({ ...sources, ...capacity }), false)
  }
})

test("high-allocation measured stations select exclusive playback in either direction", () => {
  const device = { memoryGiB: 32, hardwareConcurrency: 32 }
  assert.equal(canOverlapStationHandoff({ ...device, ...sources, candidateId: "generative-fm-moment" }), false)
  assert.equal(canOverlapStationHandoff({ ...device, ...sources, incumbentId: "generative-fm-moment" }), false)
})
