import assert from "node:assert/strict"
import test from "node:test"
import { buildRecurringClassSchedule } from "../lib/class-recurrence.js"

test("weekly classes keep the first session's local time across daylight saving", () => {
  const schedule = buildRecurringClassSchedule("2027-03-07T09:15", "weekly", "3", "America/New_York")
  assert.equal(schedule.intervalWeeks, 1)
  assert.deepEqual(schedule.sessions.map(({ startsAt }) => startsAt.toISOString()), [
    "2027-03-07T14:15:00.000Z",
    "2027-03-14T13:15:00.000Z",
    "2027-03-21T13:15:00.000Z",
  ])
})

test("an every-other-week schedule includes the first date and crosses year boundaries", () => {
  const schedule = buildRecurringClassSchedule("2026-12-27T08:30", "every-other-week", "3", "America/New_York")
  assert.equal(schedule.intervalWeeks, 2)
  assert.deepEqual(schedule.sessions.map(({ date }) => date), ["2026-12-27", "2027-01-10", "2027-01-24"])
})

test("recurrence rejects nonexistent and repeated local starts with the affected date", () => {
  assert.throws(() => buildRecurringClassSchedule("2027-03-07T02:15", "weekly", "3", "America/New_York"), /2027-03-14/)
  assert.throws(() => buildRecurringClassSchedule("2027-10-31T01:15", "weekly", "3", "America/New_York"), /2027-11-07/)
  assert.throws(() => buildRecurringClassSchedule("2027-02-30T09:15", "weekly", "3", "America/New_York"), /valid first start time/)
  assert.throws(() => buildRecurringClassSchedule("2027-03-07T24:00", "weekly", "3", "UTC"), /valid first start time/)
})

test("recurrence accepts bounded whole session counts and known frequencies", () => {
  assert.equal(buildRecurringClassSchedule("2027-03-07T09:15", "weekly", "12", "UTC").sessions.length, 12)
  for (const count of ["", "1", "13", "3.5"]) {
    assert.throws(() => buildRecurringClassSchedule("2027-03-07T09:15", "weekly", count, "UTC"), /2 to 12/)
  }
  assert.throws(() => buildRecurringClassSchedule("2027-03-07T09:15", "monthly", "3", "UTC"), /repeat schedule/)
})
