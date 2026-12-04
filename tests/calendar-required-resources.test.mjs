import * as fixedPracticeLocations from "../lib/fixed-practice-locations.ts"
import { ServiceCatalogSaveError } from "../lib/service-variant-editor.js"
import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import test from "node:test"
import * as resourceAllocation from "../lib/calendar-resource-allocation.js"
import * as serviceCatalog from "../lib/service-catalog.js"
import * as timedOccupancy from "../lib/waitlist-timed-occupancy.js"
import { sequenceOptionKey } from "../lib/public-booking-picker.js"
import { publicBookingSequenceOptions } from "../lib/public-booking-sequences.js"
import { createCompiledModuleLoader } from "./helpers/compiled-module.mjs"

const load = createCompiledModuleLoader(import.meta.url)
function production(path, dependencies) {
  return load(readFileSync(new URL(`../${path}`, import.meta.url), "utf8"), path, dependencies)
}

const practiceId = "practice-a"
const startsAt = new Date("2026-12-07T09:00:00Z")
const endsAt = new Date("2026-12-07T09:30:00Z")

function fixture() {
  const resources = [
    { id: "room-1", practiceId, name: "Room 1", active: true },
    { id: "legacy-room", practiceId, name: " ROOM 1 ", active: true },
    { id: "outside-resource", practiceId: "practice-b", name: "Outside", active: true },
  ]
  const variants = [{ id: "original-variant" }, { id: "second-variant" }]
  let requirements = [
    { serviceVariantId: variants[0].id, resourceId: "room-1" },
    { serviceVariantId: variants[1].id, resourceId: "legacy-room" },
  ]
  let occupiedIds = []
  let roomPools = []
  const prisma = {
    $queryRaw: async () => [],
    calendarResource: {
      findMany: async ({ where }) => resources.filter((resource) =>
        resource.practiceId === where.practiceId && (!where.id || where.id.in.includes(resource.id))),
      create: async ({ data }) => {
        const created = { ...data, id: "warmer", active: true }
        resources.push(created)
        return created
      },
    },
    serviceVariantResource: {
      deleteMany: async ({ where }) => {
        requirements = requirements.filter(({ serviceVariantId, resourceId }) =>
          !where.serviceVariantId.in.includes(serviceVariantId) || !where.resourceId.in.includes(resourceId))
      },
      createMany: async ({ data }) => {
        for (const item of data) {
          if (!requirements.some((entry) => entry.serviceVariantId === item.serviceVariantId && entry.resourceId === item.resourceId)) {
            requirements.push(item)
          }
        }
      },
    },
    practice: {
      findUnique: async () => ({
        id: practiceId, slug: "test-practice", timezone: "UTC",
        bookingPolicy: { enabled: true },
        memberships: [{ userId: "provider", user: { name: "Test provider" } }],
        providerBookingPolicies: [],
      }),
    },
    serviceVariant: {
      findMany: async () => [{
        id: variants[0].id,
        serviceTypeId: "service",
        name: "30 minutes",
        durationMinutes: 30,
        serviceType: { name: "Massage", bookingRole: "PRIMARY", eligibleProviderIds: [] },
        resourcePoolRequirements: roomPools,
        resourceRequirements: requirements.filter(({ serviceVariantId }) => serviceVariantId === variants[0].id)
          .map(({ resourceId }) => ({ resourceId, resource: { active: true } })),
      }],
    },
    therapistAvailabilityRule: {
      findMany: async () => [{ therapistId: "provider", dayOfWeek: 1, startMinute: 540, endMinute: 720, active: true }],
    },
    calendarAvailabilitySchedule: { findMany: async () => [] },
    calendarAvailabilityOverride: { findMany: async () => [] },
    calendarEvent: { findMany: async () => [] },
    externalCalendarBusyBlock: { findMany: async () => [] },
    bookingWaitlistTimedReservation: { findMany: async () => [], findFirst: async () => null },
    calendarResourceBooking: {
      findMany: async ({ where }) => occupiedIds.filter((id) => !where.resourceId || where.resourceId.in.includes(id))
        .map((resourceId) => ({ resourceId, startsAt, endsAt, event: { status: "CONFIRMED", blocksAvailability: true } })),
    },
    providerBookingCapacityRule: { findMany: async () => [] },
    appointment: { findMany: async () => [] },
  }
  const { resolveServiceResources, saveServiceResources } = production("app/calendar/actions/service-resources.ts", {
    "server-only": {},
    "@/lib/calendar-resource-allocation.js": resourceAllocation,
    "@/lib/calendar-resource-name": production("lib/calendar-resource-name.ts"),
    "@/lib/service-variant-editor": { ServiceCatalogSaveError },
  })
  const { assertNoResourceConflict } = production("app/calendar/actions/availability.ts", {
    "server-only": {},
    "@prisma/client": {},
    "@/lib/calendar": {},
    "@/lib/fixed-practice-locations": fixedPracticeLocations,
    "@/lib/calendar-availability": {},
    "@/lib/calendar-sync-conflicts": {},
    "@/lib/calendar-flows": {},
    "@/lib/practitioner-calendar-lock": {},
    "@/lib/practice-payments/booking-prepayment-service": {},
    "./access": {},
    "@/lib/prisma": { prisma },
    "@/lib/service-catalog": serviceCatalog,
    "@/lib/waitlist-timed-occupancy.js": timedOccupancy,
  })

  return {
    resources,
    getRequirements: () => requirements,
    async save(fields, includeNewVariant = false) {
      const form = new FormData()
      for (const [name, values] of Object.entries(fields)) {
        for (const value of values) form.append(name, value)
      }
      const selections = await resolveServiceResources(prisma, practiceId, form)
      const saved = includeNewVariant ? [...variants, { id: "new-variant" }] : variants
      await saveServiceResources(prisma, saved, new Set(variants.map(({ id }) => id)), selections)
    },
    options: (input = {}) => publicBookingSequenceOptions({
      practiceId, primaryServiceVariantId: variants[0].id, requestedPressureLevel: 3,
      now: new Date("2026-12-07T00:00:00Z"), db: prisma, ...input,
    }),
    async recheck() {
      const [variant] = await prisma.serviceVariant.findMany()
      return assertNoResourceConflict({
        db: prisma, resourceIds: variant.resourceRequirements.map(({ resourceId }) => resourceId), startsAt, endsAt,
      })
    },
    occupy(...ids) { occupiedIds = ids },
    requirePools(...members) {
      roomPools = members.map((ids, index) => ({
        poolId: `pool-${index}`,
        pool: { practiceId, members: ids.map((resourceId) => ({ resourceId, resource: { practiceId, active: true } })) },
      }))
    },
  }
}

test("resource selection keeps legacy identities, reuses normalized names and rejects other practice IDs", async () => {
  const catalog = fixture()
  await catalog.save({}, true)
  assert.deepEqual(catalog.getRequirements().map(({ resourceId }) => resourceId), ["room-1", "legacy-room"])

  await catalog.save({
    requiredResourceId: ["room-1", "legacy-room"],
    newRequiredResourceName: [" Table warmer ", "TABLE WARMER"],
  })
  assert.deepEqual(catalog.resources.map(({ id, name }) => [id, name]), [
    ["room-1", "Room 1"], ["legacy-room", " ROOM 1 "], ["outside-resource", "Outside"], ["warmer", "Table warmer"],
  ])
  assert.deepEqual(catalog.getRequirements(), [
    { serviceVariantId: "original-variant", resourceId: "room-1" },
    { serviceVariantId: "second-variant", resourceId: "legacy-room" },
    { serviceVariantId: "original-variant", resourceId: "warmer" },
    { serviceVariantId: "second-variant", resourceId: "warmer" },
  ])
  await assert.rejects(catalog.save({ requiredResourceId: ["outside-resource"] }), /this practice/)
})

test("explicitly applying a partially assigned resource adds only its identity to the other variants", async () => {
  const catalog = fixture()
  await catalog.save({ requiredResourceId: ["room-1"], addRequiredResourceId: ["room-1"] }, true)
  assert.deepEqual(catalog.getRequirements(), [
    { serviceVariantId: "original-variant", resourceId: "room-1" },
    { serviceVariantId: "second-variant", resourceId: "legacy-room" },
    { serviceVariantId: "second-variant", resourceId: "room-1" },
    { serviceVariantId: "new-variant", resourceId: "room-1" },
  ])
})

test("the booking picker and submit-time conflict check both require the room and warmer", async () => {
  const catalog = fixture()
  await catalog.save({ requiredResourceId: ["room-1", "legacy-room"], newRequiredResourceName: ["Table warmer"] })
  assert.ok((await catalog.options()).options.some((option) => option.startsAt === startsAt.toISOString()))
  for (const id of ["room-1", "warmer"]) {
    catalog.occupy(id)
    assert.ok(!(await catalog.options()).options.some((option) => option.startsAt === startsAt.toISOString()))
    await assert.rejects(catalog.recheck(), /resource is no longer available/)
  }
})

test("an inactive inherited resource blocks adding a variant without changing existing assignments", async () => {
  const catalog = fixture()
  catalog.resources.find(({ id }) => id === "room-1").active = false
  const fields = { requiredResourceId: ["room-1"] }
  await catalog.save(fields)
  await assert.rejects(catalog.save(fields, true), /required resource is inactive/)
  assert.equal(catalog.getRequirements().some(({ serviceVariantId }) => serviceVariantId === "new-variant"), false)
})

test("availability requires separate named and pooled items and can use an alternate", async () => {
  const catalog = fixture()
  // Room 1 is already required by name. It cannot also satisfy the pool.
  catalog.requirePools(["room-1", "room-2"])
  const atStart = async () => (await catalog.options()).options.find((option) => option.startsAt === startsAt.toISOString())
  assert.ok(await atStart())
  catalog.occupy("room-2")
  assert.equal(await atStart(), undefined)

  // A broad pool must leave the only eligible resource for a restricted pool.
  catalog.requirePools(["room-2", "room-3"], ["room-2"])
  catalog.occupy()
  assert.ok(await atStart())
  catalog.occupy("room-3")
  assert.equal(await atStart(), undefined)
})

test("an exact timed offering retains its actual pooled room when an alternate is free", async () => {
  const catalog = fixture()
  catalog.requirePools(["room-2", "room-3"])
  catalog.occupy("room-2")
  const { options } = await catalog.options()
  const opening = options.find((option) => option.startsAt === startsAt.toISOString())
  assert.deepEqual(opening.items[0].resourceIds, ["room-1", "room-3"])
  catalog.occupy()
  const exactOpening = {
    startsAt: opening.startsAt, optionKey: sequenceOptionKey(opening), heldNoticeId: "timed-notice",
    heldResourceIds: [opening.items[0].resourceIds],
  }
  const held = (await catalog.options({ exactOpening })).options[0]
  assert.deepEqual(held.items[0].resourceIds, ["room-1", "room-3"])
  catalog.occupy("room-3")
  assert.deepEqual((await catalog.options({ exactOpening })).options, [])
})
