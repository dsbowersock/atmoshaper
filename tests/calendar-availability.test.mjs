import * as bookingPrepayment from "../lib/practice-payments/booking-prepayment.js"
import * as fixedPracticeLocations from "../lib/fixed-practice-locations.ts"
import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import { describe, it } from "node:test"
import * as calendar from "../lib/calendar.js"
import * as calendarAvailability from "../lib/calendar-availability.js"
import {
  OUTSIDE_PROVIDER_AVAILABILITY_MESSAGE,
  availabilityRangeOverrideState,
  availabilityContainsRange,
  calendarDateParts,
  resolveAvailabilityForDate,
} from "../lib/calendar-availability.js"
import { createCompiledModuleLoader } from "./helpers/compiled-module.mjs"

function range(start, end, date = "2026-05-18", timeZone = "UTC") {
  return {
    date, timeZone,
    startsAt: calendar.dateAtMinute(date, start * 60, timeZone),
    endsAt: calendar.dateAtMinute(date, end * 60, timeZone),
  }
}

describe("advanced calendar availability", () => {
  it("resolves availability using blackout, one-time override, named schedule, then weekly fallback", () => {
    const weeklyRules = [
      { dayOfWeek: 1, startMinute: 9 * 60, endMinute: 17 * 60, active: true },
    ]
    const schedules = [
      {
        name: "Summer schedule",
        active: true,
        effectiveFrom: "2026-05-01",
        effectiveTo: "2026-08-31",
        intervals: [
          { dayOfWeek: 1, startMinute: 10 * 60, endMinute: 15 * 60 },
        ],
      },
    ]

    assert.deepEqual(resolveAvailabilityForDate({
      date: "2026-05-18",
      weeklyRules,
      schedules,
      overrides: [{ date: "2026-05-18", kind: "BLACKOUT", reason: "Holiday" }],
    }), { source: "blackout", intervals: [] })

    assert.deepEqual(resolveAvailabilityForDate({
      date: "2026-05-19",
      weeklyRules,
      schedules,
      overrides: [{ date: "2026-05-19", kind: "OPEN", intervals: [{ startMinute: 12 * 60, endMinute: 16 * 60 }] }],
    }), { source: "override", intervals: [{ startMinute: 12 * 60, endMinute: 16 * 60 }] })

    assert.deepEqual(resolveAvailabilityForDate({
      date: "2026-05-18",
      weeklyRules,
      schedules,
      overrides: [],
    }), { source: "schedule", intervals: [{ startMinute: 10 * 60, endMinute: 15 * 60 }] })

    assert.deepEqual(resolveAvailabilityForDate({
      date: "2026-09-07",
      weeklyRules,
      schedules,
      overrides: [],
    }), { source: "weekly", intervals: [{ startMinute: 9 * 60, endMinute: 17 * 60 }] })
  })

  it("checks whether a local appointment range fits within resolved intervals", () => {
    const availability = { intervals: [{ startMinute: 9 * 60, endMinute: 17 * 60 }] }

    assert.equal(availabilityContainsRange({ availability, ...range(9, 10) }), true)
    assert.equal(availabilityContainsRange({ availability, ...range(8.75, 10) }), false)
    assert.equal(availabilityContainsRange({ availability, ...range(16.5, 17.25) }), false)
  })

  it("requires an explicit override before manual scheduling outside provider availability", () => {
    const availability = { intervals: [{ startMinute: 9 * 60, endMinute: 17 * 60 }] }

    assert.deepEqual(availabilityRangeOverrideState({
      availability,
      ...range(18, 19),
      allowOutsideAvailability: false,
    }), {
      allowed: false,
      outsideAvailability: true,
      message: OUTSIDE_PROVIDER_AVAILABILITY_MESSAGE,
    })

    assert.deepEqual(availabilityRangeOverrideState({
      availability,
      ...range(18, 19),
      allowOutsideAvailability: true,
    }), {
      allowed: true,
      outsideAvailability: true,
      message: OUTSIDE_PROVIDER_AVAILABILITY_MESSAGE,
    })
  })

  it("extracts practice-local date, weekday, and minute parts from UTC instants", () => {
    assert.deepEqual(calendarDateParts("2026-05-18T13:30:00.000Z", "America/New_York"), {
      date: "2026-05-18",
      dayOfWeek: 1,
      minute: 9 * 60 + 30,
    })
  })

  it("accepts clock changes and enforces availability across practice midnight unless staff explicitly override", async () => {
    const timeZone = "America/New_York"
    const date = "2026-11-01"
    const rules = [
      { dayOfWeek: 0, startMinute: 0, endMinute: 240 },
      { dayOfWeek: 0, startMinute: 23 * 60, endMinute: 24 * 60 },
    ]
    const overrides = []
    const db = {
      therapistAvailabilityRule: { findMany: async () => rules },
      calendarAvailabilitySchedule: { findMany: async () => [] },
      calendarAvailabilityOverride: { findMany: async ({ where }) => overrides.filter((override) =>
        where.OR.some(({ date: { gte, lt } }) => override.date >= gte && override.date < lt)) },
    }
    const path = "../app/calendar/actions/availability.ts"
    const { assertProviderAvailability } = createCompiledModuleLoader(import.meta.url)(
      readFileSync(new URL(path, import.meta.url), "utf8"), path, {
        "server-only": {},
        "@prisma/client": {},
        "@/lib/calendar": calendar,
        "@/lib/calendar-resource-allocation.js": {},
        "@/lib/fixed-practice-locations": fixedPracticeLocations,
        "@/lib/calendar-availability": calendarAvailability,
        "@/lib/calendar-sync-conflicts": {},
        "@/lib/calendar-flows": {},
        "@/lib/practitioner-calendar-lock": {},
        "@/lib/practice-payments/booking-prepayment.js": bookingPrepayment,
        "@/lib/practice-payments/booking-prepayment-service": {},
        "./access": {},
        "@/lib/prisma": { prisma: db },
        "@/lib/service-catalog": {},
        "@/lib/waitlist-timed-occupancy.js": {},
      },
    )
    const slots = calendar.buildAvailabilitySlots({ date, timeZone, serviceDurationMinutes: 30, rules })
    const input = { db, practiceId: "practice", therapistId: "provider", timezone: timeZone }
    for (const [start, end] of [
      ["2026-11-01T05:45:00.000Z", "2026-11-01T06:15:00.000Z"],
      ["2026-11-02T04:30:00.000Z", "2026-11-02T05:00:00.000Z"],
    ]) {
      const slot = slots.find(({ startsAt }) => startsAt.toISOString() === start)
      assert.equal(slot?.endsAt.toISOString(), end)
      await assertProviderAvailability({ ...input, startsAt: slot.startsAt, endsAt: slot.endsAt })
    }
    const overnight = {
      ...input, startsAt: new Date("2026-11-02T04:30:00Z"), endsAt: new Date("2026-11-02T05:15:00Z"),
    }
    await assert.rejects(assertProviderAvailability(overnight), /stay within one local availability day/)
    await assert.rejects(assertProviderAvailability({ ...overnight, spanLocalDays: true }), /outside the provider's availability/)
    await assertProviderAvailability({ ...overnight, spanLocalDays: true, allowOutsideAvailability: true })
    rules.push({ dayOfWeek: 1, startMinute: 0, endMinute: 30 })
    await assertProviderAvailability({ ...overnight, spanLocalDays: true })

    rules.push({ dayOfWeek: 0, startMinute: 0, endMinute: 1440 }, { dayOfWeek: 6, startMinute: 0, endMinute: 1440 })
    await assertProviderAvailability({ ...input, timezone: "America/St_Johns", spanLocalDays: true,
      startsAt: new Date("2009-11-01T02:30:00Z"), endsAt: new Date("2009-11-01T02:31:30Z") })

    const timezone = "America/Havana"
    const [springDay] = calendar.availabilityIntervalBounds("2024-03-10", { startMinute: 0, endMinute: 1440 }, timezone)
    assert.equal(springDay.startsAt.toISOString(), "2024-03-10T05:00:00.000Z")
    overrides.push({ date: springDay.startsAt, kind: "CLOSED", intervals: [] })
    for (const spanLocalDays of [false, true]) {
      await assertProviderAvailability({ ...input, timezone, spanLocalDays,
        startsAt: new Date("2024-03-10T04:30:00Z"), endsAt: new Date("2024-03-10T05:00:00Z") })
      await assert.rejects(assertProviderAvailability({ ...input, timezone, spanLocalDays,
        startsAt: new Date("2024-03-10T05:00:00Z"), endsAt: new Date("2024-03-10T05:30:00Z") }), /outside the provider's availability/)
    }
  })

  it("joins interleaved venue hours when an offset change turns Sunday back into Saturday", () => {
    const { fixedLocationAvailability } = fixedPracticeLocations
    const saturday = { dayOfWeek: 6, startMinute: 0, endMinute: 1440 }
    const sunday = { dayOfWeek: 0, startMinute: 0, endMinute: 1440 }
    const timezone = "America/St_Johns"
    const hours = fixedLocationAvailability({ timezone, weeklyHours: [saturday, sunday] })
    const saturdayHours = fixedLocationAvailability({ timezone, weeklyHours: [saturday] })

    assert.equal(hours(new Date("2009-11-01T02:30:00Z"), new Date("2009-11-01T02:31:30Z")), true)
    assert.equal(hours(new Date("2009-11-01T02:29:00Z"), new Date("2009-11-01T03:31:00Z")), true)
    assert.equal(saturdayHours(new Date("2009-11-01T02:29:00Z"), new Date("2009-11-01T03:31:00Z")), false)
    assert.equal(saturdayHours(new Date("2009-11-01T02:29:00Z"), new Date("2009-11-01T02:30:00Z")), true)
  })

  it("accepts both occurrences of a repeated availability interval while keeping its gap closed", () => {
    const input = {
      date: "2026-11-01",
      timeZone: "America/New_York",
      availability: { intervals: [{ startMinute: 60, endMinute: 105 }] },
    }
    function contains(start, end) {
      return availabilityContainsRange({
        ...input,
        startsAt: new Date(`2026-11-01T${start}:00Z`),
        endsAt: new Date(`2026-11-01T${end}:00Z`),
      })
    }
    assert.equal(contains("05:15", "05:30"), true)
    assert.equal(contains("06:15", "06:30"), true)
    assert.equal(contains("05:30", "06:15"), false)
  })
})
