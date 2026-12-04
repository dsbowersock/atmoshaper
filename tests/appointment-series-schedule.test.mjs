import assert from "node:assert/strict"
import test from "node:test"
import { buildAppointmentSeriesSchedule } from "../lib/appointment-series-schedule.js"

test("weekly appointment dates retain venue wall time across a daylight saving transition", () => {
  const schedule = buildAppointmentSeriesSchedule("2027-03-07T09:00", "weekly", "3", "America/Los_Angeles")
  assert.deepEqual(schedule.occurrences.map(({ date, startsAt }) => [date, startsAt?.toISOString()]), [
    ["2027-03-07", "2027-03-07T17:00:00.000Z"],
    ["2027-03-14", "2027-03-14T16:00:00.000Z"],
    ["2027-03-21", "2027-03-21T16:00:00.000Z"],
  ])
})

test("a nonexistent venue-local time leaves only that date ineligible", () => {
  const schedule = buildAppointmentSeriesSchedule("2027-03-07T02:15", "weekly", "3", "America/Los_Angeles")
  assert.deepEqual(schedule.occurrences.map(({ startsAt }) => startsAt?.toISOString() ?? null), [
    "2027-03-07T10:15:00.000Z", null, "2027-03-21T09:15:00.000Z",
  ])
})
