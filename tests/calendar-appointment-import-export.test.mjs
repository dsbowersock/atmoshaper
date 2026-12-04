import assert from "node:assert/strict"
import { readFile } from "node:fs/promises"
import test from "node:test"
import { intervalsOverlap } from "../lib/calendar.js"
import { buildCalendarCreationPlan } from "../lib/calendar-flows.js"
import * as importInput from "../lib/practice-import-input.ts"
import { createCompiledModuleLoader } from "./helpers/compiled-module.mjs"

const load = createCompiledModuleLoader(import.meta.url)
const loadImportModule = async (name, dependencies) => {
  const file = `app/calendar/import/${name}.ts`
  const source = await readFile(new URL(`../${file}`, import.meta.url), "utf8")
  return load(source, file, { "server-only": {}, "@/lib/practice-import-input": importInput, ...dependencies })
}

test("staff import exports newly committed appointment events once through generic Google sync", async () => {
  const practiceId = "synthetic-practice"
  const providerEmail = "provider@example.invalid"
  const client = { id: "saved-client", email: "client@example.invalid", userId: null }
  const targetEventIds = ["calendar-event-one", "calendar-event-two"]
  const receipts = new Map()
  const committedEvents = new Set()
  const afterResponse = []
  const exports = []
  const importedClients = []

  // Outbound sync sees the staged event IDs only when transaction work returns.
  const prisma = {
    async $transaction(work) {
      const pendingEvents = []
      const pendingReceipts = []
      const result = await work({
        ...prisma,
        calendarAuditLog: {
          findFirst: async ({ where }) => receipts.get(where.id),
          create: async ({ data }) => pendingReceipts.push(data),
        },
        calendarEvent: { create: async () => ({ id: targetEventIds[pendingEvents.length] }) },
        appointment: { ...prisma.appointment, create: async ({ data }) => pendingEvents.push(data.eventId) },
        practiceClient: { createMany: async ({ data }) => importedClients.push(...data) },
      })
      for (const eventId of pendingEvents) committedEvents.add(eventId)
      for (const receipt of pendingReceipts) receipts.set(receipt.id, receipt)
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
      assertPracticeAccess: async () => {}, lockCalendarOperatorAccess: async () => {},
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
  const clientRows = [{ line: 2, cells: ["New synthetic client", "new@example.invalid", ""] }]
  const appointmentReview = await previewPracticeImport(practiceId, "appointments", appointmentRows)
  const clientReview = await previewPracticeImport(practiceId, "clients", clientRows)

  async function applyAndFinishResponse(kind, rows, token) {
    assert.deepEqual(await applyPracticeImport(practiceId, kind, rows, token), { status: "applied", count: rows.length, notices: null })
    for (const work of afterResponse.splice(0)) await work()
  }

  await applyAndFinishResponse("appointments", appointmentRows, appointmentReview.token)
  const expectedExports = targetEventIds.map((id) => ({ id, committed: true }))
  assert.deepEqual(exports, expectedExports)

  await applyAndFinishResponse("appointments", appointmentRows, appointmentReview.token)
  await applyAndFinishResponse("clients", clientRows, clientReview.token)
  assert.equal(importedClients.length, 1)
  assert.deepEqual(exports, expectedExports)
})
