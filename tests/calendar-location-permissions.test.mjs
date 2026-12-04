import assert from "node:assert/strict"
import test from "node:test"
import {
  allowsCalendarLocation,
  calendarAccessForMember,
  calendarLocationWhere,
} from "../lib/calendar-location-permissions.js"

const east = { allLocations: false, locationIds: ["east"], unassigned: false }
const west = { allLocations: false, locationIds: ["west"], unassigned: false }

test("a member override replaces one role default and leaving it unset restores inheritance", () => {
  const membership = { role: "STAFF", practice: { calendarRoleDefaults: { STAFF: { view: east, change: east } } } }
  const inherited = calendarAccessForMember(membership)
  assert.equal(allowsCalendarLocation(inherited.view, "east"), true)
  assert.equal(allowsCalendarLocation(inherited.view, "west"), false)
  assert.equal(allowsCalendarLocation(inherited.view, null), false)
  const explicit = calendarAccessForMember({ ...membership, calendarAccessOverride: { view: west } })
  assert.equal(allowsCalendarLocation(explicit.view, "west"), true)
  assert.equal(allowsCalendarLocation(explicit.view, "east"), false)
  assert.equal(allowsCalendarLocation(explicit.change, "east"), true)
})

test("legacy members and owners retain full access, while malformed explicit scopes fail closed", () => {
  for (const role of ["STAFF", "THERAPIST", "OWNER"]) {
    const access = calendarAccessForMember({ role })
    assert.equal(allowsCalendarLocation(access.change, null), true)
    assert.equal(allowsCalendarLocation(access.view, "west"), true)
  }
  const access = calendarAccessForMember({ role: "STAFF", calendarAccessOverride: { view: {} } })
  assert.equal(allowsCalendarLocation(access.view, null), false)
  assert.equal(allowsCalendarLocation(access.view, "east"), false)
  assert.deepEqual(calendarLocationWhere(east), { fixedLocationId: { in: ["east"] } })
})
