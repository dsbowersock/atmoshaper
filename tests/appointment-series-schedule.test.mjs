import assert from "node:assert/strict"
import { readFile } from "node:fs/promises"
import test from "node:test"
import * as schedule from "../lib/appointment-series-schedule.js"
import { createCompiledModuleLoader } from "./helpers/compiled-module.mjs"

const { buildAppointmentSeriesSchedule, shiftAppointmentSeriesStart } = schedule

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

test("moving a reviewed occurrence shifts other dates in their own time zones and preserves individual exceptions", () => {
  const timezone = "America/Los_Angeles"
  // The anchor moves 90 local minutes, while the next booked occurrence already has a 30-minute exception.
  assert.equal(shiftAppointmentSeriesStart("2027-03-07T09:00", "2027-03-07T10:30",
    new Date("2027-03-21T16:30:00Z"), timezone)?.toISOString(), "2027-03-21T18:00:00.000Z")
  assert.equal(shiftAppointmentSeriesStart("2027-03-07T09:00", "2027-03-06T09:00",
    new Date("2027-03-15T16:00:00Z"), timezone)?.toISOString(), "2027-03-14T16:00:00.000Z")
  assert.equal(shiftAppointmentSeriesStart("2027-03-07T09:00", "2027-03-07T02:30",
    new Date("2027-03-14T16:00:00Z"), timezone), null)
  assert.equal(shiftAppointmentSeriesStart("2027-03-07T09:00", "2027-02-31T09:00",
    new Date("2027-03-14T16:00:00Z"), timezone), null)
})

async function verifySeriesWriteCutoff(t, change, cutoff) {
  const boundary = Date.parse(cutoff === "destination" ? "2031-01-04T11:00:00Z" : "2031-01-07T11:00:00Z")
  t.mock.timers.enable({ apis: ["Date"], now: boundary - 1 })
  // A previous edit put the second occurrence earlier than the first in calendar time.
  const rows = ["2031-01-08T11:00:00Z", "2031-01-07T11:00:00Z"].map((start, index) => {
    const startsAt = new Date(start)
    const endsAt = new Date(+startsAt + 30 * 60_000)
    return {
      id: `appointment-${index}`, seriesPosition: index, eventId: `event-${index}`, therapistId: "provider",
      startsAt, endsAt, status: "CONFIRMED", departures: [], practice: { timezone: "UTC", slug: "practice" },
      event: { practiceId: "practice", kind: "APPOINTMENT", ownerUserId: "provider", status: "CONFIRMED", blocksAvailability: true,
        startsAt, endsAt, timezone: "UTC", resourceBookings: [] },
    }
  })
  const attempted = []
  const committed = []
  const appointment = {
    findMany: async () => rows, findFirst: async () => null,
    update: async () => ({ practiceClient: { userId: "client" } }),
  }
  const db = {
    appointment,
    async $transaction(work) {
      const writes = []
      const result = await work({
        $queryRaw: async () => [],
        appointment,
        appointmentStripeCheckoutAttempt: { updateMany: async () => {} },
        calendarResourceBooking: { deleteMany: async () => {} },
        calendarEvent: { updateMany: async () => {}, async update({ where }) {
          attempted.push(where.id)
          writes.push(where.id)
          if (cutoff === "original" && where.id === "event-0") t.mock.timers.setTime(boundary)
          return { title: "Appointment" }
        } },
      })
      committed.push(...writes)
      return result
    },
  }
  const path = "../app/calendar/actions/appointment-series-management.ts"
  const noOp = async () => {}
  const action = createCompiledModuleLoader(import.meta.url)(await readFile(new URL(path, import.meta.url), "utf8"), path, {
    "server-only": {}, "@prisma/client": { Prisma: { sql: () => ({}), join: () => ({}) } },
    "next/navigation": { unstable_rethrow() {}, redirect() {} }, "next/server": { after() {} }, "next/cache": { revalidatePath() {} },
    "@/lib/appointment-series-display": { appointmentSeriesPath: () => "/calendar/series" },
    "@/lib/appointment-series-schedule": schedule, "@/lib/booking-waitlist-mail": {}, "@/lib/booking-waitlist-openings": {
      async captureWaitlistCancellationRelease() { if (cutoff === "destination") t.mock.timers.setTime(boundary) },
      queueWaitlistCancellationRelease: noOp, queueWaitlistCapacityRelease: noOp,
    },
    "@/lib/calendar-readiness": { assertCalendarDatabaseReady: noOp },
    "@/lib/calendar-location-permissions": { canChangeCalendarLocation: () => true },
    "@/lib/calendar-sync-conflicts": { ExternalCalendarBusyConflictError: class extends Error {} },
    "@/lib/calendar-sync-service": {}, "@/lib/calendar-workspace": { canRescheduleCalendarEvent: () => true },
    "@/lib/fixed-practice-locations": {}, "@/lib/practitioner-calendar-lock": { lockPractitionerCalendar: noOp },
    "@/lib/prisma": { prisma: db },
    "./access": {
      assertPracticeAccess: noOp, currentUserId: async () => "owner", fieldString: (form, field) => form.get(field),
      getCalendarLocationAccess: async () => ({ role: "OWNER" }), lockCalendarOperatorAccess: noOp, STAFF_ROLES: ["OWNER"],
    },
    "./audit": { writeCalendarAuditAndNotifications: noOp },
    "./availability": {
      assertNoCalendarEventConflict: noOp, assertNoResourceWindowConflict: noOp, assertProviderAvailability: noOp,
      lockAppointmentSchedulingBusySources: noOp, lockAppointmentSchedulingRows: noOp, sweepAppointmentSchedulingPrepayments: noOp,
    },
    "./revalidation": { revalidateCalendarRoutes() {} },
  })
  const options = await action.appointmentSeriesChangeOptions(db, "practice", "series", "owner", { role: "OWNER" })
  const option = options.get(rows[0].id).find(({ scope }) => scope === "series")
  const form = new FormData()
  form.set("scope", option.scope)
  form.set("revision", option.revision)
  form.set("change", change)
  form.set("startsAt", cutoff === "destination" ? "2031-01-05T11:00" : "2031-01-10T11:00")
  assert.deepEqual(await action.submitAppointmentSeriesChange("practice", "series", rows[0].id, form), {
    error: cutoff === "destination"
      ? "Appointment on 2031-01-04 could not be moved. Choose a future appointment time."
      : "The selected appointments changed. Reload the series and review the change again.",
  })
  assert.deepEqual(attempted, ["event-0"])
  assert.deepEqual(committed, [])
}

test("a series move rolls back earlier writes if a reviewed destination starts during the waitlist snapshot", (t) =>
  verifySeriesWriteCutoff(t, "move", "destination"))

for (const change of ["cancel", "move"]) {
  test(`a series ${change} rolls back earlier writes if an original appointment starts during the first write`, (t) =>
    verifySeriesWriteCutoff(t, change, "original"))
}
