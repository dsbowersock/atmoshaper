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

test("refund and capacity privileges are independent, location-scoped and denied to unconfigured staff", () => {
  const membership = {
    role: "STAFF",
    practice: { calendarRoleDefaults: { STAFF: { view: east, change: east, refund: east } } },
  }
  const access = calendarAccessForMember(membership)
  assert.equal(allowsCalendarLocation(access.refund, "east"), true)
  assert.equal(allowsCalendarLocation(access.refund, "west"), false)
  assert.equal(allowsCalendarLocation(access.overrideCapacity, null), false)

  const explicit = calendarAccessForMember({
    ...membership,
    calendarAccessOverride: { refund: west, overrideCapacity: { ...east, unassigned: true } },
  })
  assert.equal(allowsCalendarLocation(explicit.view, "west"), false)
  assert.equal(allowsCalendarLocation(explicit.refund, "west"), true)
  assert.equal(allowsCalendarLocation(explicit.overrideCapacity, null), true)
  assert.equal(allowsCalendarLocation(calendarAccessForMember({ role: "STAFF" }).refund, "east"), false)
  assert.equal(allowsCalendarLocation(calendarAccessForMember({ role: "OWNER" }).overrideCapacity, null), true)
  const therapist = { role: "THERAPIST", calendarAccessOverride: { refund: west, overrideCapacity: west } }
  assert.equal(allowsCalendarLocation(calendarAccessForMember(therapist).refund, "west"), false)
  assert.equal(allowsCalendarLocation(calendarAccessForMember(therapist).overrideCapacity, "west"), true)
})
