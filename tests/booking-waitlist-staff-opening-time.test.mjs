import assert from "node:assert/strict"
import { test } from "node:test"
import { resolveStaffWaitlistOpeningStart, staffWaitlistOpeningStarts } from "../lib/booking-waitlist-staff-opening-time.ts"

test("staff must select one exact occurrence of a published venue's repeated time", () => {
  const localStart = "2027-11-07T01:30"
  const zone = "America/New_York"
  const first = "2027-11-07T05:30:00.000Z"
  const second = "2027-11-07T06:30:00.000Z"

  assert.deepEqual(staffWaitlistOpeningStarts(localStart, zone, true).map((start) => start.toISOString()), [first, second])
  assert.equal(resolveStaffWaitlistOpeningStart(localStart, zone, true, ""), null)
  assert.equal(resolveStaffWaitlistOpeningStart(localStart, zone, true, first)?.toISOString(), first)
  assert.equal(resolveStaffWaitlistOpeningStart(localStart, zone, true, second)?.toISOString(), second)
  assert.equal(resolveStaffWaitlistOpeningStart(localStart, "America/Los_Angeles", true, second), null)
  assert.equal(resolveStaffWaitlistOpeningStart("2027-11-07T01:45", zone, true, second), null)
  assert.equal(resolveStaffWaitlistOpeningStart(localStart, zone, false, "")?.toISOString(), first)
})

test("the repeated time follows the venue's offset change, including a half-hour transition", () => {
  assert.deepEqual(staffWaitlistOpeningStarts("2027-04-04T01:45", "Australia/Lord_Howe", true)
    .map((start) => start.toISOString()), ["2027-04-03T14:45:00.000Z", "2027-04-03T15:15:00.000Z"])
})

test("ordinary start times need no selection, and skipped or malformed times cannot be submitted", () => {
  const zone = "America/New_York"
  assert.equal(resolveStaffWaitlistOpeningStart("2027-03-14T03:30", zone, true, "")?.toISOString(), "2027-03-14T07:30:00.000Z")
  assert.equal(resolveStaffWaitlistOpeningStart("2027-03-14T02:30", zone, true, "2027-03-14T07:30:00.000Z"), null)
  assert.equal(resolveStaffWaitlistOpeningStart("2027-03-14T01:60", zone, true, ""), null)
  assert.equal(resolveStaffWaitlistOpeningStart("2027-02-30T01:30", zone, true, ""), null)
})
