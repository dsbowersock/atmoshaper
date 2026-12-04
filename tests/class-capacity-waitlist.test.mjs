import assert from "node:assert/strict"
import { readFile } from "node:fs/promises"
import test from "node:test"
import { createCompiledModuleLoader } from "./helpers/compiled-module.mjs"

test("a capacity override adds one named seat when payment holds fill the published class", async () => {
  const startsAt = new Date("2100-01-02T10:00:00Z")
  const endsAt = new Date("2100-01-02T11:00:00Z")
  const event = {
    startsAt, endsAt, kind: "CLASS", status: "CONFIRMED", blocksAvailability: true,
    ownerUserId: "instructor", timezone: "UTC", resourceBookings: [{ resourceId: "room", startsAt, endsAt }],
  }
  const session = { id: "session", roomResourceId: "room", instructorId: "instructor", enrollmentStatus: "OPEN", capacity: 2, event }
  const enrollments = []
  const groupHold = { seatCount: 1, status: "PENDING" }
  const attendeeHold = { status: "PENDING" }
  const unrelatedEntries = [
    { classId: session.id, practiceClientId: "another-client" },
    { classId: "another-session", practiceClientId: "waiting-client" },
  ]
  let waitlist = [{ classId: session.id, practiceClientId: "waiting-client" }, ...unrelatedEntries]
  const audits = []
  const matches = (record, where) => Object.entries(where).every(([key, value]) => record[key] === value)
  const tx = {
    calendarClass: { findFirst: async () => session },
    calendarResource: { count: async () => 1 },
    practiceClient: { findFirst: async () => ({ id: "waiting-client" }) },
    calendarClassEnrollment: {
      findUnique: async ({ where }) => enrollments.find((record) => matches(record, where.classId_practiceClientId)),
      count: async () => enrollments.length,
      create: async ({ data }) => {
        const enrollment = { id: "override-seat", ...data }
        enrollments.push(enrollment)
        return enrollment
      },
    },
    calendarClassGroupOrder: { aggregate: async () => ({ _sum: { seatCount: groupHold.seatCount } }) },
    calendarClassAttendeeShare: { count: async () => Number(attendeeHold.status === "PENDING") },
    calendarClassWaitlistEntry: {
      deleteMany: async ({ where }) => {
        waitlist = waitlist.filter((entry) => !matches(entry, where))
      },
    },
    calendarAuditLog: { create: async ({ data }) => audits.push(data) },
  }

  const source = await readFile(new URL("../app/calendar/actions/class-capacity.ts", import.meta.url), "utf8")
  const load = createCompiledModuleLoader(import.meta.url)
  const bookingSource = await readFile(new URL("../lib/class-booking.ts", import.meta.url), "utf8")
  const { countClassSeatCommitments } = load(bookingSource, "lib/class-booking.ts", {
    "server-only": {}, "@/lib/practice-payments/booking-credits": {}, "@/lib/practice-payments/class-group-checkout": {},
    "@/lib/booking-policy": {}, "@/lib/practice-payments/pilot-access": {}, "@/lib/practice-scheduling-access": {}, "@/lib/prisma": {},
  })
  const { overrideClassCapacity } = load(source, "app/calendar/actions/class-capacity.ts", {
    "next/cache": { revalidatePath() {} },
    "@/auth": { getCurrentSession: async () => ({ user: { id: "operator" } }) },
    "@/lib/class-booking": {
      classAttendanceWindow: ({ event }) => event, classRosterPath: (eventId) => `/calendar/classes/${eventId}`,
      lockClassEnrollment: async () => {}, staffClassScope: () => ({}),
      countClassSeatCommitments,
    },
    "@/lib/calendar-location-permissions": { allowsCalendarLocation: () => true },
    "@/lib/calendar-readiness": { isCalendarDatabaseReady: async () => true },
    "@/lib/calendar-sync-conflicts": { ExternalCalendarBusyConflictError: class extends Error {} },
    "@/lib/practitioner-calendar-lock": { lockPractitionerCalendar: async () => {} },
    "@/lib/prisma": { prisma: { $transaction: (execute) => execute(tx) } },
    "./access": {
      assertCalendarLocationChange: async () => ({}), fieldString: (form, field) => form.get(field),
      lockCalendarOperatorAccess: async () => {}, STAFF_ROLES: ["OWNER"],
    },
    "./availability": {
      assertNoCalendarEventConflict: async () => {}, assertNoResourceConflict: async () => {},
      assertProviderAvailability: async () => {}, lockAppointmentSchedulingRows: async () => {},
      CalendarReservationConflictError: class extends Error {}, OutsideProviderAvailabilityError: class extends Error {},
    },
  })

  const form = new FormData()
  form.set("clientId", "waiting-client")
  form.set("reason", "room-setup-verified")
  const override = () => overrideClassCapacity("practice", "event", startsAt.toISOString(), endsAt.toISOString(), { status: "idle" }, form)

  assert.deepEqual(await override(), { status: "saved", message: "Additional seat reserved." })
  assert.deepEqual(await override(), { status: "saved", message: "This participant already has a seat." })
  assert.equal(enrollments.filter(({ practiceClientId }) => practiceClientId === "waiting-client").length, 1)
  assert.deepEqual(waitlist, unrelatedEntries)
  assert.equal(audits.length, 1)
  assert.equal(audits[0].metadata.reservedAfter, 3)
  assert.equal(session.capacity, 2)
  assert.deepEqual(groupHold, { seatCount: 1, status: "PENDING" })
  assert.deepEqual(attendeeHold, { status: "PENDING" })
})
