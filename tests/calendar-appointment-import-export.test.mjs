import assert from "node:assert/strict"
import { readFile } from "node:fs/promises"
import test from "node:test"
import { intervalsOverlap } from "../lib/calendar.js"
import { buildCalendarCreationPlan } from "../lib/calendar-flows.js"
import * as waitlistResolution from "../lib/booking-waitlist-resolution.ts"
import * as importInput from "../lib/practice-import-input.ts"
import { createCompiledModuleLoader } from "./helpers/compiled-module.mjs"

const load = createCompiledModuleLoader(import.meta.url)
const loadImportModule = async (name, dependencies) => {
  const file = `app/calendar/import/${name}.ts`
  const source = await readFile(new URL(`../${file}`, import.meta.url), "utf8")
  return load(source, file, { "server-only": {}, "@/lib/practice-import-input": importInput, ...dependencies })
}

const practiceId = "synthetic-practice"
const providerEmail = "provider@example.invalid"
const client = { id: "saved-client", email: "client@example.invalid", userId: null }
const serviceCategory = "synthetic-service-category"

async function appointmentImportFixture(waitlistEntries = []) {
  const targetEventIds = ["calendar-event-one", "calendar-event-two"]
  const receipts = new Map()
  const committedEvents = new Set()
  const afterResponse = []
  const exports = []
  const importedClients = []

  // Simulate transaction visibility for appointment rows and waitlist changes.
  const prisma = {
    async $transaction(work) {
      const pendingEvents = new Map()
      const pendingAppointments = new Map()
      const pendingReceipts = []
      const pendingWaitlistEntries = structuredClone(waitlistEntries)
      const candidateEntries = ({ status, practiceId, practiceClientId, AND: [{ OR: services }] }) => (
        pendingWaitlistEntries.filter((entry) => entry.status === status && entry.practiceId === practiceId
          && entry.practiceClientId === practiceClientId
          && services.some((service) => Object.entries(service).every(([field, value]) => entry[field] === value)))
      )
      const result = await work({
        ...prisma,
        calendarAuditLog: {
          findFirst: async ({ where }) => receipts.get(where.id),
          create: async ({ data }) => pendingReceipts.push(data),
        },
        calendarEvent: { create: async ({ data }) => {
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
              serviceType: { categoryId: serviceCategory },
            })
            return { id }
          },
          findUnique: async ({ where }) => pendingAppointments.get(where.id),
        },
        bookingWaitlistEntry: {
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
      waitlistEntries.splice(0, waitlistEntries.length, ...pendingWaitlistEntries)
      return result
    },
    $queryRaw: async () => [client],
    practice: { findUniqueOrThrow: async () => ({ timezone: "UTC" }) },
    serviceVariant: { findMany: async () => [{
      id: "variant", name: "Standard", serviceTypeId: "service",
      serviceType: { name: "Synthetic service", eligibleProviderIds: [] },
      resourceRequirements: [],
    }] },
    appointment: { findMany: async () => [] },
  }
  const providers = { loadImportProviders: async () => new Map([[providerEmail, "provider"]]) }
  const authEnv = { getAuthSecret: () => "synthetic-test-only" }
  const appointmentImport = await loadImportModule("appointment-import", {
    "@/app/calendar/actions/audit": { writeCalendarAuditAndNotifications: async () => {} },
    "@/app/calendar/actions/availability": {
      assertNoCalendarEventConflict: async () => {}, assertNoResourceConflict: async () => {},
      assertProviderAvailability: async () => {}, lockAppointmentSchedulingBusySources: async () => {},
      lockAppointmentSchedulingRows: async () => {},
    },
    "@/app/calendar/actions/service-catalog": {
      serviceResourceIds: () => [], serviceSnapshotForCreate: () => ({ serviceName: "Synthetic service" }),
    },
    "@/lib/auth-env": authEnv,
    "@/lib/booking-waitlist-resolution": waitlistResolution,
    "@/lib/calendar-import-notices": {},
    "@/lib/calendar": { intervalsOverlap },
    "@/lib/calendar-flows": { buildCalendarCreationPlan },
    "@/lib/calendar-sync-conflicts": {},
    "@/lib/practice-appointment-ownership": { snapshotAppointmentOwnership: async () => ({}) },
    "./schedule-scope": providers,
  })
  const importPlan = await loadImportModule("import-plan", {
    "@/lib/service-variant-editor": {}, "./appointment-import": appointmentImport, "./schedule-import": {},
  })
  const reviewToken = await loadImportModule("review-token", { "@/lib/auth-env": authEnv })
  const { applyPracticeImport, previewPracticeImport } = await loadImportModule("actions", {
    "next/server": { after: (work) => afterResponse.push(work) },
    "next/cache": { revalidatePath: () => {} },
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

  return { applyAndFinishResponse, appointmentRows, exports, importedClients, previewPracticeImport, targetEventIds }
}

test("staff import exports newly committed appointment events once through generic Google sync", async () => {
  const { applyAndFinishResponse, appointmentRows, exports, importedClients, previewPracticeImport, targetEventIds } =
    await appointmentImportFixture()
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
    status: "OPEN", addOnServiceVariantIds: [],
    preferredProviderId: "provider", providerPreference: "REQUIRED",
    preferredLocationId: null, locationPreference: null,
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
  ]
  const { applyAndFinishResponse, appointmentRows, previewPracticeImport } = await appointmentImportFixture(entries)
  const rows = [appointmentRows[0]]
  const review = await previewPracticeImport(practiceId, "appointments", rows)
  assert.ok(entries.every(({ status }) => status === "OPEN"))

  await applyAndFinishResponse("appointments", rows, review.token)
  assert.deepEqual(Object.fromEntries(entries.map(({ id, status }) => [id, status])), {
    matching: "BOOKED", "matching-category": "BOOKED", "other-category": "OPEN",
    "fixed-location": "OPEN", "other-provider": "OPEN", "other-time": "OPEN", "other-practice": "OPEN",
  })
})
