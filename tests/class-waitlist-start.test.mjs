import assert from "node:assert/strict"
import { readFile } from "node:fs/promises"
import test from "node:test"
import { createCompiledModuleLoader } from "./helpers/compiled-module.mjs"

const load = createCompiledModuleLoader(import.meta.url)
const path = "app/calendar/actions/class-waitlist.ts"
const source = await readFile(new URL(`../${path}`, import.meta.url), "utf8")

for (const intent of ["accept", "place", "join"]) {
  test(`class waitlist ${intent} respects the attendance start before the first seat or entry write`, async (t) => {
    const startsAt = new Date("2031-01-06T12:00:00Z")
    const endsAt = new Date("2031-01-06T13:00:00Z")
    const beforeStart = new Date(+startsAt - 1)
    t.mock.timers.enable({ apis: ["Date"], now: beforeStart })
    const entry = { id: "waiter", practiceClientId: "client", practiceClient: { userId: "participant" } }
    const session = { id: "class", instructorId: "instructor", capacity: 1, waitlistEnabled: true,
      event: { practice: { bookingPolicy: { classWaitlistEnabled: true } } } }
    const writes = []
    let clients = []
    let pendingClients
    let finishCountAt = startsAt
    const tx = {
      calendarClass: { findFirst: async () => session },
      practiceClient: {
        findUnique: async () => intent === "join" ? null : { id: "client", classEnrollments: [], classWaitlistEntries: [entry] },
        upsert: async () => {
          pendingClients.push("client")
          t.mock.timers.setTime(+finishCountAt)
          return { id: "client" }
        },
      },
      calendarClassWaitlistEntry: {
        findFirst: async () => entry,
        delete: async () => writes.push("remove waitlist entry"),
        upsert: async () => writes.push("join waitlist"),
      },
      calendarClassEnrollment: { create: async () => { writes.push("reserve"); return { id: "seat" } } },
      calendarAuditLog: { create: async () => writes.push("audit") },
    }
    const { manageOwnClassWaitlist, manageStaffClassWaitlist } = load(source, path, {
      "next/cache": { refresh() {}, revalidatePath() {} },
      "@/auth": { getCurrentSession: async () => ({ user: { id: "actor" } }) },
      "@/lib/calendar-readiness": { isCalendarDatabaseReady: async () => true },
      "@/lib/prisma": { prisma: { async $transaction(work) {
        pendingClients = []
        const result = await work(tx)
        clients = pendingClients
        return result
      } } },
      "@/lib/class-booking": {
        classAttendanceWindow: () => ({ startsAt, endsAt }),
        classReservationPolicy: async () => ({ classWaitlistEnabled: true }),
        classRosterPath: () => "/calendar/classes/event",
        countClassSeatCommitments: async () => {
          if (intent === "join") return session.capacity
          t.mock.timers.setTime(+finishCountAt)
          return 0
        },
        isPublicClassInstructor: async () => true,
        lockClassEnrollment: async () => {},
        offersUnpaidIndividualClassSeats: () => true,
        publicClassWhere: () => ({}),
        staffClassScope: () => ({}),
      },
      "./access": { assertCalendarLocationChange: async () => {}, lockCalendarOperatorAccess: async () => {}, STAFF_ROLES: ["OWNER"] },
    })
    const reserve = () => intent !== "place"
      ? manageOwnClassWaitlist("practice", "class", startsAt.toISOString(), endsAt.toISOString(), intent)
      : manageStaffClassWaitlist("practice", "event", startsAt.toISOString(), endsAt.toISOString(), intent, entry.id)

    assert.deepEqual(await reserve(), { status: "error", message: "This class waitlist is unavailable." })
    assert.deepEqual(writes, [])
    assert.deepEqual(clients, [])

    t.mock.timers.setTime(+beforeStart)
    finishCountAt = beforeStart
    if (intent === "join") {
      assert.equal((await reserve()).status, "waiting")
      assert.deepEqual(writes, ["join waitlist"])
      assert.deepEqual(clients, ["client"])
    } else {
      assert.equal((await reserve()).status, intent === "accept" ? "reserved" : "saved")
      assert.deepEqual(writes, intent === "accept" ? ["reserve", "remove waitlist entry"] : ["reserve", "remove waitlist entry", "audit"])
    }
  })
}

test("staff can release an unpaid seat but cannot detach a credit redemption from the roster", async () => {
  const startsAt = new Date("2100-01-02T12:00:00Z")
  const endsAt = new Date("2100-01-02T13:00:00Z")
  const session = { id: "class", waitlistEnabled: true, event: { practice: { bookingPolicy: { classWaitlistEnabled: true } } } }
  const seats = new Map([
    ["legacy-pass", { cancellationPolicy: null }],
    ["active-pass", { cancellationPolicy: { ordinary: true } }],
    ["unpaid", null],
  ])
  const audits = []
  const tx = {
    calendarClass: { findFirst: async () => session },
    calendarClassEnrollment: { deleteMany: async ({ where }) => {
      assert.equal(where.classId, session.id)
      assert.equal(where.attendance, "RESERVED")
      assert.deepEqual(where.practiceClient, { practiceId: "practice" })
      const redemption = seats.get(where.id)
      if (!seats.has(where.id) || (where.creditRedemption === null && redemption !== null)) return { count: 0 }
      return { count: Number(seats.delete(where.id)) }
    } },
    calendarAuditLog: { create: async ({ data }) => audits.push(data) },
  }
  const { manageStaffClassWaitlist } = load(source, path, {
    "next/cache": { revalidatePath() {} },
    "@/auth": { getCurrentSession: async () => ({ user: { id: "operator" } }) },
    "@/lib/calendar-readiness": { isCalendarDatabaseReady: async () => true },
    "@/lib/prisma": { prisma: { $transaction: (work) => work(tx) } },
    "@/lib/class-booking": {
      classAttendanceWindow: () => ({ startsAt, endsAt }),
      classRosterPath: () => "/calendar/classes/event", lockClassEnrollment: async () => {},
      offersUnpaidIndividualClassSeats: () => true, publicClassWhere: () => ({}), staffClassScope: () => ({}),
    },
    "./access": { assertCalendarLocationChange: async () => {}, lockCalendarOperatorAccess: async () => {}, STAFF_ROLES: ["OWNER"] },
  })
  const release = (id) => manageStaffClassWaitlist("practice", "event", startsAt.toISOString(), endsAt.toISOString(), "release", id)
  assert.equal((await release("legacy-pass")).status, "error")
  assert.equal((await release("active-pass")).status, "error")
  assert.equal((await release("unpaid")).status, "saved")
  assert.deepEqual([...seats.keys()], ["legacy-pass", "active-pass"])
  assert.deepEqual(audits.map(({ metadata }) => metadata.enrollmentId), ["unpaid"])
})
