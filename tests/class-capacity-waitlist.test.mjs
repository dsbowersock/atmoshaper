import assert from "node:assert/strict"
import { readFile } from "node:fs/promises"
import test from "node:test"
import { createCompiledModuleLoader } from "./helpers/compiled-module.mjs"

test("a capacity override adds one named seat when payment holds fill the published class", async (t) => {
  const now = new Date("2100-01-01T10:00:00Z")
  t.mock.timers.enable({ apis: ["Date"], now })
  const startsAt = new Date("2100-01-02T10:00:00Z")
  const endsAt = new Date("2100-01-02T11:00:00Z")
  const event = {
    startsAt, endsAt, kind: "CLASS", status: "CONFIRMED", blocksAvailability: true,
    ownerUserId: "instructor", timezone: "UTC", resourceBookings: [{ resourceId: "room", startsAt, endsAt }],
  }
  const session = { id: "session", roomResourceId: "room", instructorId: "instructor", enrollmentStatus: "OPEN", capacity: 2, event }
  const enrollments = []
  const dispatchBy = new Date(+now - 60_000)
  const groupHold = { seatCount: 1, status: "PENDING", dispatchStartedAt: new Date(+dispatchBy - 60_000), dispatchBy }
  const expiredOrder = { seatCount: 2, status: "PENDING", dispatchStartedAt: null, dispatchBy }
  const groupOrders = [groupHold, expiredOrder]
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
    calendarClassGroupOrder: { aggregate: async ({ where }) => {
      assert.equal(where.classId, session.id)
      const active = groupOrders.filter((order) => order.status === where.status && where.OR.some((condition) =>
        condition.dispatchStartedAt?.not === null && order.dispatchStartedAt !== null
        || condition.dispatchBy?.gt && order.dispatchBy > condition.dispatchBy.gt))
      return { _sum: { seatCount: active.reduce((total, order) => total + order.seatCount, 0) } }
    } },
    calendarClassAttendeeShare: { count: async ({ where }) => {
      assert.equal(where.classId, session.id)
      return Number(where.OR?.some((condition) => condition.attempts?.some?.status === attendeeHold.status))
    } },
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

  assert.equal(await countClassSeatCommitments(tx, session.id), 2, "An expired undispatched order contributes no seats")
  assert.deepEqual(await override(), { status: "saved", message: "Additional seat reserved." })
  assert.deepEqual(await override(), { status: "saved", message: "This participant already has a seat." })
  assert.equal(enrollments.filter(({ practiceClientId }) => practiceClientId === "waiting-client").length, 1)
  assert.deepEqual(waitlist, unrelatedEntries)
  assert.equal(audits.length, 1)
  assert.equal(audits[0].metadata.reservedAfter, 3)
  assert.equal(session.capacity, 2)
  assert.deepEqual(groupHold, { seatCount: 1, status: "PENDING", dispatchStartedAt: new Date(+dispatchBy - 60_000), dispatchBy })
  assert.deepEqual(attendeeHold, { status: "PENDING" })
})

test("course enrollment converts an owned over-capacity seat and still checks seats it must add", async (t) => {
  const startsAt = new Date("2100-01-02T10:00:00Z")
  const endsAt = new Date("2100-01-02T11:00:00Z")
  const series = { id: "series", courseEnrollmentEnabled: true, courseDropInAllowed: true, sessionCount: 2 }
  const sessions = ["reserved", "new-seat"].map((id, index) => ({
    id, capacity: 1, instructorId: "instructor", series, seriesPosition: index + 1,
    event: { startsAt, endsAt, title: "Course" }, groupSeatPriceCents: null, attendeePaidEnabled: false,
    enrollments: index === 0 ? [{ id: "existing-seat", classId: id, courseEnrollment: false }] : [],
    _count: { enrollments: index === 0 ? 2 : 0, attendeeShares: 0 }, groupOrders: [],
  }))
  const checked = []
  const writes = []
  const beforeStart = new Date(+startsAt - 1)
  t.mock.timers.enable({ apis: ["Date"], now: beforeStart })
  let upsertCompletesAt = beforeStart
  let clients = []
  let pendingClients
  const tx = {
    calendarClassSeries: { findFirst: async () => ({ sessionCount: 2, _count: { sessions: 2 }, sessions }) },
    calendarClassEnrollment: {
      findMany: async () => sessions.flatMap(({ enrollments }) => enrollments),
      createMany: async ({ data }) => writes.push(...data),
      updateMany: async ({ where, data }) => writes.push({ ids: where.id.in, ...data }),
    },
    calendarClassWaitlistEntry: { deleteMany: async () => {} },
    practiceClient: { upsert: async () => {
      pendingClients.push("client")
      t.mock.timers.setTime(+upsertCompletesAt)
      return { id: "client" }
    } },
  }
  let viewer = "participant"
  const load = createCompiledModuleLoader(import.meta.url)
  const actionSource = await readFile(new URL("../app/calendar/actions/class-roster.ts", import.meta.url), "utf8")
  const dependencies = {
    "@/lib/class-booking": {
      classReservationPolicy: async (_tx, practice, user) => practice === "practice" && user === "participant" ? {} : null,
      lockCourseEnrollment: async () => {},
      publicClassWhere: () => ({}),
      classAttendanceWindow: ({ event }) => event,
      isPublicClassInstructor: async () => true,
      countClassSeatCommitments: async (_tx, id) => {
        checked.push(id)
        return sessions.find((session) => session.id === id)._count.enrollments
      },
      getPublicClasses: async () => sessions,
      offersBookingCreditSeat: () => false,
    },
    "@/lib/prisma": { prisma: { async $transaction(execute) {
      pendingClients = []
      const result = await execute(tx)
      clients = pendingClients
      return result
    } } },
    "@/lib/practice-payments/booking-credits": {},
  }
  const { reserveClassCourse } = load(actionSource, "class-roster.ts", {
    ...dependencies,
    "next/cache": { refresh() {} },
    "next/navigation": { unstable_rethrow: (error) => { throw error } },
    "@/auth": { getCurrentSession: async () => viewer ? { user: { id: viewer } } : null },
    "@/lib/calendar-readiness": { isCalendarDatabaseReady: async () => true },
    "@/lib/class-recurrence": { MAX_CLASS_OCCURRENCES: 20 },
    "@/lib/calendar-sync-conflicts": {},
    "@/lib/practice-payments/booking-credit-cancellation": {},
    "@/lib/practice-payments/booking-credit-cancellation-write": {},
    "@/lib/practice-payments/pilot-access": {},
    "@/lib/practice-payments/booking-credit-terms": {},
    "./access": {}, "./availability": {}, "./reschedule": {},
  })
  const scheduleSource = await readFile(new URL("../app/book/public-class-schedule.tsx", import.meta.url), "utf8")
  const { renderToStaticMarkup } = await import("react-dom/server")
  const { PublicClassSchedule } = load(scheduleSource, "public-class-schedule.tsx", {
    ...dependencies,
    "next/link": () => null,
    "@/components/ui/app-surface": { AppSurface: ({ children }) => children },
    "@/lib/practice-payments/booking-credit-terms": {},
    "@/lib/practice-payments/class-group-checkout": {},
    "./class-group-form": { ClassGroupForm: () => null },
    "./class-seat-form": { ClassSeatForm: () => null },
    "./course-enrollment-form": { CourseEnrollmentForm: () => "Enroll in course" },
  })
  const schedule = async () => renderToStaticMarkup(await PublicClassSchedule({
    practiceId: "practice", viewerUserId: "participant", timezone: "UTC", bookingPath: "/book/practice",
    allowGroupBookings: false, waitlistsEnabled: false, creditCancellationPolicy: null, instructors: [],
  }))
  const reserve = () => reserveClassCourse("practice", series.id,
    sessions.map(({ id }) => ({ id, startsAt: startsAt.toISOString(), endsAt: endsAt.toISOString() })))

  for (const unauthorized of [null, "someone-else"]) {
    viewer = unauthorized
    assert.equal((await reserve()).status, "error")
  }
  assert.deepEqual(writes, [])
  viewer = "participant"

  sessions[1]._count.enrollments = 1
  assert.match(await schedule(), /At least one session is full/)
  assert.equal((await reserve()).status, "full")
  assert.deepEqual(writes, [])

  sessions[1]._count.enrollments = 0
  assert.match(await schedule(), /Enroll in course/)
  upsertCompletesAt = startsAt
  assert.deepEqual(await reserve(), { status: "error", message: "This course is unavailable." })
  assert.deepEqual(writes, [])
  assert.deepEqual(clients, [])
  t.mock.timers.setTime(+beforeStart)
  upsertCompletesAt = beforeStart
  assert.equal((await reserve()).status, "reserved")
  assert.deepEqual(clients, ["client"])
  assert.deepEqual(checked, ["new-seat", "new-seat", "new-seat"])
  assert.deepEqual(writes, [
    { classId: "new-seat", practiceClientId: "client", courseEnrollment: true },
    { ids: ["existing-seat"], courseEnrollment: true },
  ])
})

test("a class seat retains its existing receipt and rechecks the clock before a new enrollment", async (t) => {
  const startsAt = new Date("2031-01-06T12:00:00Z")
  const endsAt = new Date("2031-01-06T13:00:00Z")
  const beforeStart = new Date(+startsAt - 1)
  t.mock.timers.enable({ apis: ["Date"], now: beforeStart })
  let existing = { id: "existing", creditRedemption: null }
  let upsertCompletesAt = startsAt
  const enrollments = []
  let clients = []
  let pendingClients
  const tx = {
    calendarClass: { findFirst: async () => ({ capacity: 1, instructorId: "instructor" }) },
    calendarClassEnrollment: {
      findFirst: async () => existing,
      create: async ({ data }) => { enrollments.push(data); return { id: "new-seat" } },
    },
    calendarClassWaitlistEntry: { deleteMany: async () => {} },
    practiceClient: { upsert: async () => {
      pendingClients.push("client")
      t.mock.timers.setTime(+upsertCompletesAt)
      return { id: "client" }
    } },
  }
  const path = "app/calendar/actions/class-roster.ts"
  const source = await readFile(new URL(`../${path}`, import.meta.url), "utf8")
  const load = createCompiledModuleLoader(import.meta.url)
  const { reserveClassSeat } = load(source, path, {
    "next/cache": {}, "next/navigation": {},
    "@/auth": { getCurrentSession: async () => ({ user: { id: "participant" } }) },
    "@/lib/calendar-readiness": { isCalendarDatabaseReady: async () => true },
    "@/lib/class-booking": {
      classReservationPolicy: async () => ({}), lockClassEnrollment: async () => {}, publicClassWhere: () => ({}),
      offersUnpaidIndividualClassSeats: () => true, isPublicClassInstructor: async () => true,
      classAttendanceWindow: () => ({ startsAt, endsAt }), countClassSeatCommitments: async () => 0,
    },
    "@/lib/prisma": { prisma: { async $transaction(work) {
      pendingClients = []
      const result = await work(tx)
      clients = pendingClients
      return result
    } } },
    "@/lib/class-recurrence": {}, "@/lib/calendar-sync-conflicts": {},
    "@/lib/practice-payments/booking-credit-cancellation": {}, "@/lib/practice-payments/booking-credit-cancellation-write": {},
    "@/lib/practice-payments/pilot-access": {}, "@/lib/practice-payments/booking-credits": { BookingCreditUnavailableError: class extends Error {} },
    "@/lib/practice-payments/booking-credit-terms": { readBookingCreditSelection: () => undefined },
    "./access": {}, "./availability": {}, "./reschedule": {},
  })
  const reserve = () => reserveClassSeat("practice", "class", startsAt.toISOString(), endsAt.toISOString())
  assert.equal((await reserve()).enrollmentId, existing.id)
  existing = undefined
  assert.deepEqual(await reserve(), { status: "error", message: "This class is unavailable." })
  assert.deepEqual(enrollments, [])
  assert.deepEqual(clients, [])
  t.mock.timers.setTime(+beforeStart)
  upsertCompletesAt = beforeStart
  assert.equal((await reserve()).enrollmentId, "new-seat")
  assert.deepEqual(enrollments, [{ classId: "class", practiceClientId: "client" }])
  assert.deepEqual(clients, ["client"])
})
