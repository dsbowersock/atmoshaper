import * as bookingPrepayment from "../lib/practice-payments/booking-prepayment.js"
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
  let roomMove
  let appointmentBlocks = []
  let timedReservations = []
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
        ...(roomMove ? { processingMinutes: 10, bufferBeforeMinutes: 5, bufferAfterMinutes: 5 } : {}),
        serviceType: { name: "Massage", bookingRole: "PRIMARY", eligibleProviderIds: [], roomMove,
          updatedAt: new Date(roomMove?.retainFirstRoom ? "2026-12-06T11:00:00Z" : "2026-12-06T10:00:00Z") },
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
    calendarEvent: { findMany: async ({ where }) => appointmentBlocks.filter(({ ownerUserId, startsAt, endsAt }) =>
      (!where.ownerUserId?.in || where.ownerUserId.in.includes(ownerUserId))
      && (!where.startsAt?.lt || startsAt < where.startsAt.lt)
      && (!where.endsAt?.gt || endsAt > where.endsAt.gt)
      && (!where.endsAt?.gte || endsAt >= where.endsAt.gte)) },
    externalCalendarBusyBlock: { findMany: async () => [] },
    bookingWaitlistTimedReservation: { findMany: async () => timedReservations, findFirst: async () => null },
    calendarResourceBooking: {
      findMany: async ({ where }) => occupiedIds.map((entry) => typeof entry === "string" ? { resourceId: entry, startsAt, endsAt } : entry).filter(({ resourceId }) => !where.resourceId || where.resourceId.in.includes(resourceId))
        .map((entry) => ({ ...entry, event: { status: "CONFIRMED", blocksAvailability: true } })),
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
    "@/lib/calendar-resource-allocation.js": resourceAllocation,
    "@/lib/fixed-practice-locations": fixedPracticeLocations,
    "@/lib/calendar-availability": {},
    "@/lib/calendar-sync-conflicts": {},
    "@/lib/calendar-flows": {},
    "@/lib/practitioner-calendar-lock": {},
    "@/lib/practice-payments/booking-prepayment.js": bookingPrepayment,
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
    async recheck(overrides = {}) {
      const [variant] = await prisma.serviceVariant.findMany()
      return assertNoResourceConflict({
        db: prisma, resourceIds: variant.resourceRequirements.map(({ resourceId }) => resourceId), startsAt, endsAt, ...overrides,
      })
    },
    occupy(...ids) { occupiedIds = ids },
    blockProvider(...blocks) { appointmentBlocks = blocks },
    holdRooms(...holds) { timedReservations = holds },
    moveRooms(retainFirstRoom) {
      roomMove = {
        minutesAfterStart: 15, retainFirstRoom,
        firstRoom: { id: "first-room", practiceId, active: true },
        secondRoom: { id: "second-room", practiceId, active: true },
      }
    },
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

test("a valid pool edit advances the public availability revision in the membership transaction", async () => {
  const calls = []
  const tx = {
    calendarResourcePool: { updateMany: async () => ({ count: 1 }) },
    calendarResourcePoolMember: {
      deleteMany: async () => calls.push("remove old members"),
      createMany: async () => calls.push("add new members"),
    },
    serviceType: { findMany: async () => [{ id: "dependent-service", couplesBooking: false }] },
    practice: { update: async ({ where, data }) => {
      assert.equal(where.id, practiceId)
      assert.ok(data.updatedAt instanceof Date)
      calls.push("advance public revision")
    } },
  }
  const prisma = {}
  let invalid = true
  const { saveResourcePool } = production("app/calendar/actions/resource-pools.ts", {
    "next/cache": { revalidatePath() {} },
    "@/lib/calendar-resource-name": production("lib/calendar-resource-name.ts"),
    "@/lib/calendar-readiness": { assertCalendarDatabaseReady: async () => true },
    "@/lib/prisma": { prisma },
    "@/lib/commerce/transactions": { runCommerceTransaction: (db, work) => { assert.equal(db, prisma); return work(tx) } },
    "@/lib/service-variant-editor": { ServiceCatalogSaveError },
    "./access": { currentUserId: async () => "owner", fieldString: (form, field) => form.get(field), lockCalendarOperatorAccess: async () => {}, STAFF_ROLES: ["OWNER"] },
    "./service-resources": {
      resolveServiceResources: async () => ({ selected: ["replacement-room"] }),
      assertServiceResourceRequirements: async () => {
        calls.push("validate dependent service")
        if (invalid) throw new ServiceCatalogSaveError("The service needs another resource.")
      },
    },
  })
  const form = new FormData()
  form.set("practiceId", practiceId)
  form.set("poolId", "pool")
  form.set("name", "Rooms")
  assert.deepEqual(await saveResourcePool({}, form), { error: "The service needs another resource." })
  assert.equal(calls.includes("advance public revision"), false)

  calls.length = 0
  invalid = false
  assert.deepEqual(await saveResourcePool({}, form), { saved: true })
  assert.deepEqual(calls, ["remove old members", "add new members", "validate dependent service", "advance public revision"])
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

test("booking admits each room only for its phase and reserves the provider through cleanup", async () => {
  const catalog = fixture()
  catalog.moveRooms(false)
  const instant = (time) => new Date(`2026-12-07T${time}:00Z`)
  const slot = async () => (await catalog.options()).options.find((option) => option.startsAt === instant("09:15").toISOString())
  catalog.occupy(
    { resourceId: "second-room", startsAt: instant("09:00"), endsAt: instant("09:30") },
    { resourceId: "first-room", startsAt: instant("09:30"), endsAt: instant("10:00") },
  )
  assert.deepEqual((await slot())?.items[0].resourceBookings, [
    { resourceId: "first-room", startsAt: instant("09:10"), endsAt: instant("09:30") },
    { resourceId: "room-1", startsAt: instant("09:10"), endsAt: instant("10:00") },
    { resourceId: "second-room", startsAt: instant("09:30"), endsAt: instant("10:00") },
  ])
  catalog.moveRooms(true)
  assert.equal(await slot(), undefined)

  catalog.moveRooms(false)
  catalog.blockProvider({ ownerUserId: "provider", startsAt: instant("09:50"), endsAt: instant("09:55") })
  assert.equal(await slot(), undefined)
  catalog.blockProvider({ ownerUserId: "provider", startsAt: instant("10:00"), endsAt: instant("10:05") })
  assert.equal((await slot())?.startsAt, instant("09:15").toISOString())
})

test("timed offers protect only the held phase windows and cannot change those windows on claim", async () => {
  const catalog = fixture()
  const instant = (time) => new Date(`2026-12-07T${time}:00Z`)
  catalog.moveRooms(false)
  const opening = (await catalog.options()).options.find((option) => option.startsAt === instant("09:15").toISOString())
  assert.ok(opening)
  const [item] = opening.items
  catalog.holdRooms({
    ownerUserId: "another-provider", startsAt: instant("09:10"), endsAt: instant("10:00"),
    resourceIds: item.resourceIds, resourceWindows: item.resourceBookings.map(({ resourceId, startsAt, endsAt }) =>
      ({ resourceId, startsAt: startsAt.toISOString(), endsAt: endsAt.toISOString() })),
  })
  await assert.rejects(catalog.recheck({
    resourceIds: ["first-room"], startsAt: instant("09:15"), endsAt: instant("09:30"),
  }), /resource is no longer available/)
  await catalog.recheck({ resourceIds: ["first-room"], startsAt: instant("09:30"), endsAt: instant("09:45") })
  await catalog.recheck({ resourceIds: ["second-room"], startsAt: instant("09:00"), endsAt: instant("09:30") })
  await assert.rejects(catalog.recheck({
    resourceIds: ["second-room"], startsAt: instant("09:30"), endsAt: instant("09:45"),
  }), /resource is no longer available/)

  catalog.holdRooms()
  const exactOpening = {
    startsAt: opening.startsAt, optionKey: sequenceOptionKey(opening), heldNoticeId: "timed-notice",
    heldResourceIds: [item.resourceIds], heldResourceWindows: [item.resourceBookings],
  }
  assert.deepEqual((await catalog.options({ exactOpening })).options[0].items[0].resourceBookings, item.resourceBookings)
  const changedWindows = item.resourceBookings.map((window, index) =>
    index === 0 ? { ...window, endsAt: new Date(+window.endsAt - 60_000) } : window)
  assert.deepEqual((await catalog.options({
    exactOpening: { ...exactOpening, heldResourceWindows: [changedWindows] },
  })).options, [])
  catalog.moveRooms(true)
  assert.deepEqual((await catalog.options({ exactOpening })).options, [])
})
