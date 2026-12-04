import assert from "node:assert/strict"
import { test } from "node:test"
import { buildBookingReport, calendarBookingReportRange } from "../lib/calendar-booking-report.js"

test("appointment outcomes, sources, and future commitments reconcile by the practice-local start", () => {
  const range = calendarBookingReportRange("2027-01-05", "2027-01-05", "America/New_York", new Date("2027-01-05T15:00:00Z"))
  const booking = (time, status, source, repeats = false) => ({
    startsAt: new Date(time), endsAt: new Date(+new Date(time) + 30 * 60_000),
    status, source, repeats, providerId: "internal-provider", reservation: null,
  })
  const report = buildBookingReport({
    range, now: new Date("2027-01-05T15:00:00Z"),
    bookings: [
      booking("2027-01-05T04:45:00Z", "CONFIRMED", "staff"),
      booking("2027-01-05T13:00:00Z", "COMPLETED", "import"),
      booking("2027-01-05T14:00:00Z", "NO_SHOW", "client"),
      booking("2027-01-05T15:00:00Z", "CANCELLED", "waitlist"),
      booking("2027-01-05T16:00:00Z", "REQUESTED", "discovery"),
      booking("2027-01-06T02:00:00Z", "CONFIRMED", "walkIn", true),
      booking("2027-01-06T05:00:00Z", "CONFIRMED", "staff"),
    ],
    schedules: null,
  })
  assert.deepEqual(report.counts, { total: 5, future: 2, completed: 1, cancelled: 1, noShow: 1, confirmed: 1, requested: 1, repeat: 1 })
  assert.deepEqual(report.sources, { client: 1, staff: 0, waitlist: 1, walkIn: 1, import: 1, discovery: 1, socialLink: 0, ownedAction: 0 })
  assert.deepEqual(report.futureBookings, [
    { startsAt: "2027-01-05T16:00:00.000Z", endsAt: "2027-01-05T16:30:00.000Z", status: "REQUESTED", source: "discovery" },
    { startsAt: "2027-01-06T02:00:00.000Z", endsAt: "2027-01-06T02:30:00.000Z", status: "CONFIRMED", source: "walkIn" },
  ])
  assert.deepEqual(report.utilization, { reservedMinutes: 0, scheduledMinutes: null, utilizedMinutes: null })
})

test("provider utilization clips and merges Calendar reservations, including those crossing the date boundary", () => {
  const now = new Date("2027-11-07T05:00:00Z")
  const range = calendarBookingReportRange("2027-11-07", "2027-11-07", "America/New_York", now)
  assert.equal(+range.endsAt - +range.startsAt, 25 * 60 * 60_000)
  const window = (start, end) => ({ startsAt: new Date(start), endsAt: new Date(end) })
  const booking = (start, end, providerId) => ({
    ...window(start, end), status: "CONFIRMED", source: "staff", repeats: false, providerId, reservation: window(start, end),
  })
  const providerHours = window("2027-11-07T04:00:00Z", "2027-11-07T09:00:00Z")
  const secondProviderHours = window("2027-11-07T08:00:00Z", "2027-11-07T11:00:00Z")
  const report = buildBookingReport({
    range, now,
    bookings: [
      booking("2027-11-07T03:30:00Z", "2027-11-07T05:00:00Z", "first"),
      booking("2027-11-07T04:30:00Z", "2027-11-07T05:30:00Z", "first"),
      booking("2027-11-07T08:30:00Z", "2027-11-07T09:30:00Z", "first"),
      booking("2027-11-07T08:30:00Z", "2027-11-07T09:00:00Z", "second"),
      booking("2027-11-07T08:30:00Z", "2027-11-07T09:00:00Z", "unscheduled"),
    ],
    schedules: new Map([["first", [providerHours, providerHours]], ["second", [secondProviderHours]]]),
  })
  assert.deepEqual(report.utilization, { reservedMinutes: 210, scheduledMinutes: 480, utilizedMinutes: 150 })
  assert.equal(report.counts.total, 4)
})

test("date selection rejects incomplete, reversed, oversized, and impossible ranges", () => {
  const now = new Date("2027-01-05T02:00:00Z")
  const range = calendarBookingReportRange(undefined, undefined, "America/Los_Angeles", now)
  assert.equal(range.first, "2027-01-04")
  assert.equal(range.last, "2027-02-02")
  for (const dates of [["2027-02-30", "2027-03-05"], ["2027-02-04"], ["2027-02-04", "2027-02-03"], ["2027-01-01", "2027-04-01"]]) {
    assert.equal(calendarBookingReportRange(dates[0], dates[1], "America/New_York", now), null)
  }
})
