import * as serviceCatalog from "../lib/service-catalog.js"
import assert from "node:assert/strict"
import { readFile } from "node:fs/promises"
import test from "node:test"
import * as resourceAllocation from "../lib/calendar-resource-allocation.js"
import * as calendar from "../lib/calendar.js"
import * as availability from "../lib/calendar-availability.js"
import * as policy from "../lib/booking-policy.js"
import * as sequences from "../lib/public-booking-sequences.js"
import * as waitlist from "../lib/booking-waitlist.ts"
import { buildCalendarCreationPlan } from "../lib/calendar-flows.js"
import * as waitlistResolution from "../lib/booking-waitlist-resolution.ts"
import * as importInput from "../lib/practice-import-input.ts"
import { createCompiledModuleLoader } from "./helpers/compiled-module.mjs"

const load = createCompiledModuleLoader(import.meta.url)
const loadImportModule = async (name, dependencies) => {
  const file = `app/calendar/import/${name}.ts`
  const source = await readFile(new URL(`../${file}`, import.meta.url), "utf8")
  return load(source, file, { "server-only": {}, "@/lib/practice-import-input": importInput, "@/lib/service-catalog": serviceCatalog, ...dependencies })
}

const practiceId = "synthetic-practice"
const providerEmail = "provider@example.invalid"
const client = { id: "saved-client", email: "client@example.invalid", userId: null }
const serviceCategory = "synthetic-service-category"

async function importFixture(waitlistEntries = [], hasScheduleWaitlist = false, {
  timezone = "UTC", existingBookings = [], existingAppointments = [], dynamic = false,
  snapshotOwnership = async () => ({}),
} = {}) {
  const targetEventIds = ["calendar-event-one", "calendar-event-two"]
  const receipts = new Map()
  const committedEvents = new Set()
  const afterResponse = []
  const exports = []
  const importedClients = []
  const committedOverrides = []
  const committedReleases = new Map()
  const dispatches = []
  const savedOverrides = (rows) => ({ async findMany({ where: { therapistId, date, OR } }) {
    return rows.filter((row) => row.therapistId === therapistId
      && (OR ?? [{ date }]).some(({ date: { gte, lt } }) => row.date >= gte && row.date < lt))
  } })

  // Simulate transaction visibility for appointment rows and waitlist changes.
  const prisma = {
    async $transaction(work) {
      const pendingEvents = new Map()
      const pendingAppointments = new Map()
      const pendingReceipts = []
      const pendingWaitlistEntries = structuredClone(waitlistEntries)
      const pendingOverrides = structuredClone(committedOverrides)
      const pendingReleases = new Map()
      const candidateEntries = ({ practiceId, practiceClientId, AND: [active, { OR: services }] }) => (
        pendingWaitlistEntries.filter((entry) => entry.status === active.status && entry.practiceId === practiceId
          && entry.practiceClientId === practiceClientId
          && active.OR.some(({ expiresAt }) => expiresAt === null ? entry.expiresAt === null : entry.expiresAt > expiresAt.gt)
          && services.some((service) => Object.entries(service).every(([field, value]) => entry[field] === value)))
      )
      const result = await work({
        ...prisma,
        calendarAuditLog: {
          findFirst: async ({ where }) => receipts.get(where.id),
          create: async ({ data }) => pendingReceipts.push(data),
        },
        calendarAvailabilityOverride: { ...savedOverrides(pendingOverrides), async create({ data }) {
          const id = `override-${pendingOverrides.length + 1}`
          pendingOverrides.push({ ...data, id, intervals: data.intervals.create })
          return { id }
        } },
        bookingWaitlistCancellationRelease: { async createMany({ data }) {
          pendingReleases.set(data.id, data)
        } },
        calendarEvent: { ...prisma.calendarEvent, create: async ({ data }) => {
          const id = targetEventIds[pendingEvents.size]
          pendingEvents.set(id, data)
          return { id }
        } },
        appointment: {
          ...prisma.appointment,
          create: async ({ data }) => {
            const id = `appointment-for-${data.eventId}`
            pendingAppointments.set(id, {
              ...data, id, event: pendingEvents.get(data.eventId), serviceItems: [data.serviceItems.create],
              serviceType: { categoryId: serviceCategory }, practice: { id: data.practiceId, publicLocationLabel: "Synthetic studio" },
            })
            return { id }
          },
          findUnique: async ({ where }) => pendingAppointments.get(where.id),
        },
        bookingWaitlistEntry: {
          findFirst: async () => hasScheduleWaitlist ? { practice: { timezone: "UTC", bookingPolicy: { maxAdvanceDays: 14 } } } : null,
          findMany: async ({ where }) => candidateEntries(where),
          updateMany: async ({ where: { AND: [scope, ids] }, data }) => {
            for (const entry of candidateEntries(scope)) {
              if (ids.id.in.includes(entry.id)) Object.assign(entry, data)
            }
          },
        },
        practiceClient: { createMany: async ({ data }) => importedClients.push(...data) },
      })
      for (const eventId of pendingEvents.keys()) committedEvents.add(eventId)
      for (const receipt of pendingReceipts) receipts.set(receipt.id, receipt)
      for (const [id, release] of pendingReleases) committedReleases.set(id, release)
      committedOverrides.splice(0, committedOverrides.length, ...pendingOverrides)
      waitlistEntries.splice(0, waitlistEntries.length, ...pendingWaitlistEntries)
      return result
    },
    $queryRaw: async () => [client],
    practice: { findUniqueOrThrow: async () => ({ timezone }) },
    calendarAvailabilityOverride: savedOverrides(committedOverrides),
    calendarAvailabilitySchedule: { findMany: async () => [] },
    therapistAvailabilityRule: { findMany: async () => [] },
    calendarEvent: { findMany: async ({ where }) => existingBookings.filter(({ startsAt, endsAt }) =>
      startsAt < where.startsAt.lt && endsAt > where.endsAt.gt) },
    serviceVariant: { findMany: async () => [{
      id: "variant", name: "Standard", serviceTypeId: "service",
      serviceType: { name: "Synthetic service", eligibleProviderIds: [] },
      resourceRequirements: [],
      ...(dynamic ? { resourcePoolRequirements: [{}] } : {}),
    }] },
    appointment: { findMany: async () => existingAppointments },
  }
  const providers = { loadImportProviders: async () => new Map([[providerEmail, "provider"]]) }
  const authEnv = { getAuthSecret: () => "synthetic-test-only" }
  class CalendarReservationConflictError extends Error {}
  const appointmentImport = await loadImportModule("appointment-import", {
    "@/app/calendar/actions/audit": { writeCalendarAuditAndNotifications: async () => {} },
    "@/app/calendar/actions/availability": {
      assertNoCalendarEventConflict: async () => {}, assertNoResourceConflict: async () => {},
      assertProviderAvailability: async () => {}, lockAppointmentSchedulingBusySources: async () => {},
      lockAppointmentSchedulingRows: async () => {}, CalendarReservationConflictError,
    },
    "@/app/calendar/actions/resource-allocation": { async readCalendarResourceWindowAllocations() {
      throw new CalendarReservationConflictError("The only dynamic room is already occupied.")
    } },
    "@/lib/calendar-resource-allocation.js": {
      ...resourceAllocation,
      ...(dynamic ? { serviceResourceWindowRequirements: () => [] } : {}),
    },
    "@/app/calendar/actions/service-catalog": {
      serviceResourceIds: () => [], serviceSnapshotForCreate: () => ({ serviceName: "Synthetic service" }),
    },
    "@/lib/auth-env": authEnv,
    "@/lib/booking-waitlist-resolution": waitlistResolution,
    "@/lib/calendar-import-notices": {},
    "@/lib/calendar": calendar,
    "@/lib/calendar-flows": { buildCalendarCreationPlan },
    "@/lib/calendar-sync-conflicts": {},
    "@/lib/practice-appointment-ownership": { snapshotAppointmentOwnership: snapshotOwnership },
    "./schedule-scope": providers,
  })
  const workingHoursPath = "lib/booking-waitlist-working-hours.ts"
  const workingHours = load(await readFile(new URL(`../${workingHoursPath}`, import.meta.url), "utf8"), workingHoursPath, {
    "server-only": {}, "@/lib/calendar": calendar, "@/lib/calendar-availability": availability, "@/lib/booking-policy": policy,
    "@/lib/public-booking-sequences": sequences, "@/lib/booking-waitlist": waitlist,
    "./booking-waitlist-openings": { async queueWaitlistCapacityRelease(tx, id, reservations) {
      await tx.bookingWaitlistCancellationRelease.createMany({ data: { id, reservations } })
      return id
    } },
  })
  const scheduleImport = await loadImportModule("schedule-import", {
    "@/lib/calendar": calendar, "@/lib/calendar-availability": availability,
    "@/lib/booking-waitlist-working-hours": workingHours, "./schedule-scope": providers,
  })
  const importPlan = await loadImportModule("import-plan", {
    "@/lib/service-variant-editor": {}, "./appointment-import": appointmentImport, "./schedule-import": scheduleImport,
  })
  const reviewToken = await loadImportModule("review-token", { "@/lib/auth-env": authEnv })
  const { applyPracticeImport, previewPracticeImport } = await loadImportModule("actions", {
    "next/server": { after: (work) => afterResponse.push(work) },
    "next/cache": { revalidatePath: () => {} },
    "@/lib/booking-waitlist-mail": { async dispatchWaitlistCancellationReleases(ids) {
      dispatches.push(ids.map((id) => ({ id, committed: committedReleases.has(id) })))
    } },
    "@/lib/calendar-readiness": { assertCalendarDatabaseReady: async () => {} },
    "@/lib/calendar-sync-env": { hasGoogleCalendarSyncConfig: () => true },
    "@/lib/calendar-sync-service": { pushCalendarEventToGoogleBestEffort: async (id) => {
      exports.push({ id, committed: committedEvents.has(id) })
    } },
    "@/lib/practitioner-calendar-lock": { lockPractitionerCalendar: async () => {} },
    "@/lib/prisma": { prisma },
    "../actions/access": {
      PRACTICE_SCHEDULING_ROLES: ["STAFF"], currentUserId: async () => "staff",
      assertPracticeAccess: async () => {}, lockCalendarOperatorAccess: async () => {}, assertCalendarLocationChange: async () => {},
    },
    "./import-notice-delivery": {},
    "../actions/revalidation": { revalidateCalendarRoutes: () => {} },
    "./appointment-import": appointmentImport,
    "./import-plan": importPlan,
    "./schedule-scope": providers,
    "./review-token": reviewToken,
  })
  const appointmentRows = ["09", "10"].map((hour, index) => ({ line: index + 2, cells: [
    providerEmail, client.email, "", "", "Synthetic service", "Standard",
    `2099-12-01T${hour}:00:00Z`, `2099-12-01T${hour}:30:00Z`, "", "",
  ] }))
  async function applyAndFinishResponse(kind, rows, token) {
    assert.deepEqual(await applyPracticeImport(practiceId, kind, rows, token), { status: "applied", count: rows.length, notices: null })
    for (const work of afterResponse.splice(0)) await work()
  }

  return { applyAndFinishResponse, applyPracticeImport, appointmentRows, exports, importedClients, previewPracticeImport, targetEventIds,
    committedEvents, receipts, committedOverrides, committedReleases, dispatches }
}

test("staff import exports newly committed appointment events once through generic Google sync", async () => {
  const { applyAndFinishResponse, appointmentRows, exports, importedClients, previewPracticeImport, targetEventIds } =
    await importFixture()
  const clientRows = [{ line: 2, cells: ["New synthetic client", "new@example.invalid", ""] }]
  const appointmentReview = await previewPracticeImport(practiceId, "appointments", appointmentRows)
  const clientReview = await previewPracticeImport(practiceId, "clients", clientRows)

  await applyAndFinishResponse("appointments", appointmentRows, appointmentReview.token)
  const expectedExports = targetEventIds.map((id) => ({ id, committed: true }))
  assert.deepEqual(exports, expectedExports)

  await applyAndFinishResponse("appointments", appointmentRows, appointmentReview.token)
  await applyAndFinishResponse("clients", clientRows, clientReview.token)
  assert.equal(importedClients.length, 1)
  assert.deepEqual(exports, expectedExports)
})

test("staff appointment import closes only waitlist entries satisfied by the confirmed visit", async () => {
  const matching = {
    id: "matching", practiceId, practiceClientId: client.id, primaryServiceVariantId: "variant",
    status: "OPEN", expiresAt: null, addOnServiceVariantIds: [],
    preferredProviderId: "provider", providerPreference: "REQUIRED",
    preferredLocationId: practiceId, locationPreference: "REQUIRED",
    requestWindows: [{ startsAt: "2099-12-01T09:00:00.000Z", endsAt: "2099-12-01T09:30:00.000Z" }],
  }
  const entries = [
    matching,
    { ...matching, id: "matching-category", primaryServiceVariantId: null, requestedCategoryId: serviceCategory },
    { ...matching, id: "other-category", primaryServiceVariantId: null, requestedCategoryId: "other-category" },
    { ...matching, id: "fixed-location", preferredLocationId: "required-room", locationPreference: "REQUIRED" },
    { ...matching, id: "other-provider", preferredProviderId: "other-provider" },
    { ...matching, id: "other-time", requestWindows: [{ startsAt: "2099-12-01T10:00:00.000Z", endsAt: "2099-12-01T10:30:00.000Z" }] },
    { ...matching, id: "other-practice", practiceId: "other-practice" },
    { ...matching, id: "expired", expiresAt: new Date("2000-01-01T00:00:00.000Z") },
  ]
  const { applyAndFinishResponse, appointmentRows, previewPracticeImport } = await importFixture(entries)
  const rows = [appointmentRows[0]]
  const review = await previewPracticeImport(practiceId, "appointments", rows)
  assert.ok(entries.every(({ status }) => status === "OPEN"))

  await applyAndFinishResponse("appointments", rows, review.token)
  assert.deepEqual(Object.fromEntries(entries.map(({ id, status }) => [id, status])), {
    matching: "BOOKED", "matching-category": "BOOKED", "other-category": "OPEN",
    "fixed-location": "OPEN", "other-provider": "OPEN", "other-time": "OPEN", "other-practice": "OPEN", expired: "OPEN",
  })
})

test("staff schedule imports offer new working hours once after the dated shifts commit", async () => {
  const { applyAndFinishResponse, previewPracticeImport, committedOverrides, committedReleases, dispatches } = await importFixture([], true)
  const dates = [2, 3].map((offset) => new Date(Date.now() + offset * 86_400_000).toISOString().slice(0, 10))
  const rows = dates.map((date, index) => ({ line: index + 2, cells: [providerEmail, date, "09:00", "12:00"] }))
  const review = await previewPracticeImport(practiceId, "schedules", rows)
  assert.ok(review.token)
  assert.deepEqual([committedOverrides.length, committedReleases.size, dispatches.length], [0, 0, 0])

  await applyAndFinishResponse("schedules", rows, review.token)
  assert.equal(committedOverrides.length, 2)
  assert.equal(committedReleases.size, 1)
  const [[releaseId, release]] = committedReleases
  assert.deepEqual(release.reservations.map(({ previousHours }) => previousHours),
    dates.map((date) => ({ date, timeZone: "UTC", intervals: [] })))
  assert.deepEqual(dispatches, [[{ id: releaseId, committed: true }]])
  await applyAndFinishResponse("schedules", rows, review.token)
  assert.deepEqual([committedOverrides.length, dispatches.length], [2, 1])
})

test("an expired review recovers an authorized receipt but cannot create a new import", async (t) => {
  const now = +new Date("2099-11-30T08:00:00Z")
  t.mock.timers.enable({ apis: ["Date"], now })
  const { applyAndFinishResponse, applyPracticeImport, previewPracticeImport, receipts } = await importFixture()
  const saved = [{ line: 2, cells: ["Saved synthetic client", "saved@example.invalid", ""] }]
  const unsaved = [{ line: 2, cells: ["Unsaved synthetic client", "unsaved@example.invalid", ""] }]
  const savedReview = await previewPracticeImport(practiceId, "clients", saved)
  const unsavedReview = await previewPracticeImport(practiceId, "clients", unsaved)
  await applyAndFinishResponse("clients", saved, savedReview.token)

  t.mock.timers.setTime(now + 31 * 60_000)
  await applyAndFinishResponse("clients", saved, savedReview.token)
  assert.equal((await applyPracticeImport(practiceId, "clients", unsaved, unsavedReview.token)).status, "error")
  assert.equal(receipts.size, 1)

  t.mock.timers.setTime(now + (24 * 60 + 31) * 60_000)
  assert.equal((await applyPracticeImport(practiceId, "clients", saved, savedReview.token)).status, "error")
})

test("appointment import rolls back the receipt and earlier rows if a later reservation starts during apply", async (t) => {
  t.mock.timers.enable({ apis: ["Date"], now: +new Date("2099-12-01T08:59:59Z") })
  let snapshots = 0
  const { applyPracticeImport, appointmentRows, committedEvents, previewPracticeImport, receipts } =
    await importFixture([], false, { snapshotOwnership: async () => {
      snapshots++
      if (snapshots === 2) t.mock.timers.setTime(+new Date("2099-12-01T10:00:00Z"))
      return {}
    } })
  const review = await previewPracticeImport(practiceId, "appointments", appointmentRows)

  assert.equal((await applyPracticeImport(practiceId, "appointments", appointmentRows, review.token)).status, "error")
  assert.equal(snapshots, 2)
  assert.equal(committedEvents.size, 0)
  assert.equal(receipts.size, 0)
})

test("an exact saved appointment is a duplicate even while its dynamic room is occupied", async () => {
  const startsAt = new Date("2099-12-01T09:00:00Z")
  const endsAt = new Date("2099-12-01T09:30:00Z")
  const { appointmentRows, previewPracticeImport } = await importFixture([], false, {
    dynamic: true,
    existingAppointments: [{ therapistId: "provider", serviceVariantId: "variant", startsAt, endsAt, event: { startsAt, endsAt } }],
  })
  const review = await previewPracticeImport(practiceId, "appointments", [appointmentRows[0]])
  assert.deepEqual(review.rows, [{ line: 2, status: "duplicate", message: "Already in this practice." }])

  const unsaved = await importFixture([], false, { dynamic: true })
  const conflict = await unsaved.previewPracticeImport(practiceId, "appointments", [unsaved.appointmentRows[0]])
  assert.deepEqual(conflict.rows, [{ line: 2, status: "conflict", message: "The only dynamic room is already occupied." }])
})

test("schedule import includes late bookings before a skipped midnight and excludes the next civil date", async (t) => {
  t.mock.timers.enable({ apis: ["Date"], now: +new Date("2027-03-13T12:00:00Z") })
  const timezone = "America/Havana"
  const rows = [{ line: 2, cells: [providerEmail, "2027-03-13", "09:00", "17:00"] }]
  const startsAt = new Date("2027-03-14T04:15:00Z")
  const endsAt = new Date("2027-03-14T05:00:00Z")
  const { previewPracticeImport } = await importFixture([], false, { timezone, existingBookings: [{ startsAt, endsAt }] })
  assert.equal((await previewPracticeImport(practiceId, "schedules", rows)).rows[0].status, "conflict")
  const nextDay = await importFixture([], false, { timezone, existingBookings: [{
    startsAt: endsAt, endsAt: new Date("2027-03-14T05:30:00Z"),
  }] })
  assert.equal((await nextDay.previewPracticeImport(practiceId, "schedules", rows)).rows[0].status, "ready")
})

test("schedule import clips overnight occupancy to the date being replaced", async () => {
  const overnight = { startsAt: new Date("2099-12-01T23:45:00Z"), endsAt: new Date("2099-12-02T00:30:00Z") }
  const { previewPracticeImport } = await importFixture([], false, { existingBookings: [overnight] })
  const preview = (end) => previewPracticeImport(practiceId, "schedules", [{ line: 2, cells: [providerEmail, "2099-12-02", "00:00", end] }])
  assert.equal((await preview("00:30")).rows[0].status, "ready")
  assert.equal((await preview("00:29")).rows[0].status, "conflict")
})
