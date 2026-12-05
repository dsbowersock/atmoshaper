import assert from "node:assert/strict"
import test from "node:test"
import { matchesCalendarView, readSavedCalendarViews, resolveSavedCalendarView } from "../lib/calendar-saved-views.ts"

const saved = { id: "view-1", name: "Treatment desk", range: "agenda", providerId: "staff-1", location: "fixed:west", resourceId: "room-1" }
const options = {
  providers: [{ id: "staff-1", label: "Therapist" }],
  locations: [{ id: "fixed:west", label: "West studio" }],
  resources: [{ id: "room-1", label: "Room one" }],
}

test("a saved Calendar view uses all three filters and opens only while each remains available", () => {
  assert.deepEqual(readSavedCalendarViews([saved]), [saved])
  const active = resolveSavedCalendarView(saved, options)
  assert.deepEqual(active, saved)
  assert.equal(matchesCalendarView(active, { ownerUserId: "staff-1", fixedLocationId: "west", resourceIds: ["room-1"] }), true)
  assert.equal(matchesCalendarView(active, { ownerUserId: "staff-1", fixedLocationId: "west", resourceIds: ["room-2"] }), false)
  assert.equal(matchesCalendarView(active, { ownerUserId: "staff-1", fixedLocationId: "east", resourceIds: ["room-1"] }), false)
  assert.equal(matchesCalendarView(active, { ownerUserId: "staff-2", fixedLocationId: "west", resourceIds: ["room-1"] }), false)
  assert.deepEqual(resolveSavedCalendarView(saved, { ...options, locations: [] }), { id: "view-1", name: "Treatment desk", range: "agenda", unavailable: true })
})
