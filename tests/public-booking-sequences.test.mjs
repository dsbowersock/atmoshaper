import assert from "node:assert/strict"
import test from "node:test"
import {
  MAX_PUBLIC_ADD_ONS,
  buildPublicBookingSequenceCacheKey,
  normalizePublicBookingSequenceDescriptor,
  publicBookingSequenceOptions,
} from "../lib/public-booking-sequences.js"

test("normalizePublicBookingSequenceDescriptor requires pressure 1-5 and caps ordered add-ons", () => {
  assert.equal(MAX_PUBLIC_ADD_ONS, 3)

  const descriptor = normalizePublicBookingSequenceDescriptor({
    primaryServiceVariantId: "primary_60",
    addOnServiceVariantIds: ["add_1", "add_1", "add_2", "add_3", "add_4"],
    requestedPressureLevel: "5",
    preferredProviderId: " provider_1 ",
  })

  assert.deepEqual(descriptor, {
    primaryServiceVariantId: "primary_60",
    addOnServiceVariantIds: ["add_1", "add_2", "add_3"],
    requestedPressureLevel: 5,
    preferredProviderId: "provider_1",
  })

  assert.throws(() => normalizePublicBookingSequenceDescriptor({
    primaryServiceVariantId: "primary_60",
    addOnServiceVariantIds: [],
    requestedPressureLevel: "deep",
  }), /pressure preference from 1 to 5/)
})

test("normalizePublicBookingSequenceDescriptor preserves its internal add-on compatibility cap", () => {
  const descriptor = normalizePublicBookingSequenceDescriptor({
    primaryServiceVariantId: "primary_60",
    addOnServiceVariantIds: "add_1,add_2,add_3,add_4",
    requestedPressureLevel: 3,
  })

  assert.deepEqual(descriptor.addOnServiceVariantIds, ["add_1", "add_2", "add_3"])
})

test("buildPublicBookingSequenceCacheKey includes ordered descriptor and input signatures", () => {
  const base = {
    practiceId: "practice_1",
    primaryServiceVariantId: "primary_60",
    addOnServiceVariantIds: ["add_1", "add_2"],
    requestedPressureLevel: 3,
    preferredProviderId: "",
    policySignature: "policy-a",
    serviceSignature: "service-a",
    providerSignature: "provider-a",
  }

  assert.equal(
    buildPublicBookingSequenceCacheKey(base),
    buildPublicBookingSequenceCacheKey({ ...base }),
  )
  assert.notEqual(
    buildPublicBookingSequenceCacheKey(base),
    buildPublicBookingSequenceCacheKey({ ...base, addOnServiceVariantIds: ["add_2", "add_1"] }),
  )
  assert.notEqual(
    buildPublicBookingSequenceCacheKey(base),
    buildPublicBookingSequenceCacheKey({ ...base, providerSignature: "provider-b" }),
  )
  assert.notEqual(
    buildPublicBookingSequenceCacheKey(base),
    buildPublicBookingSequenceCacheKey({ ...base, policySignature: "policy-b" }),
  )
})

test("client availability shows a 30-minute appointment and excludes private-time conflicts", async () => {
  const day = "2026-12-07"
  const at = (time) => new Date(`${day}T${time}:00.000Z`)
  const [room, warmer] = ["room", "warmer"]
  const primary = {
    id: "primary",
    durationMinutes: 30,
    processingMinutes: 0,
    bufferBeforeMinutes: 0,
    bufferAfterMinutes: 45,
    serviceType: { name: "Massage", bookingRole: "PRIMARY", eligibleProviderIds: [] },
    resourceRequirements: [room, warmer].map((resourceId) => ({ resourceId, resource: { active: true } })),
  }
  const addOn = {
    id: "add-on",
    durationMinutes: 15,
    bufferBeforeMinutes: 0,
    serviceType: { name: "Stretch", bookingRole: "ADD_ON", eligibleProviderIds: [] },
  }
  let providerBlocks = []
  let resourceBlocks = []
  const query = (rows = []) => ({ findMany: async () => rows })
  const db = {
    practice: { findUnique: async () => ({
      timezone: "UTC",
      bookingPolicy: { maxAdvanceDays: 1 },
      memberships: [{ userId: "provider", user: { name: "Provider" } }],
      providerBookingPolicies: [],
    }) },
    serviceVariant: { findMany: async ({ where }) => [primary, addOn].filter((variant) => where.id.in.includes(variant.id)) },
    therapistAvailabilityRule: query([{ therapistId: "provider", dayOfWeek: 1, startMinute: 480, endMinute: 720 }]),
    calendarAvailabilitySchedule: query(),
    calendarAvailabilityOverride: query(),
    calendarEvent: { findMany: async () => providerBlocks },
    calendarResourceBooking: { findMany: async () => resourceBlocks },
    providerBookingCapacityRule: query(),
    appointment: query(),
  }
  async function options(addOnServiceVariantIds = []) {
    return (await publicBookingSequenceOptions({
      db, practiceId: "practice", primaryServiceVariantId: primary.id, addOnServiceVariantIds,
      requestedPressureLevel: 3, now: at("08:00"), maxOptions: 240,
    })).options
  }
  let offered = await options()
  const nine = offered.find((option) => option.startsAt === at("09:00").toISOString())
  assert.equal(nine?.endsAt, at("09:30").toISOString())
  assert.equal(nine?.items[0].occupiedEndsAt, at("10:15").toISOString())

  providerBlocks = [{ ownerUserId: "provider", startsAt: at("09:00"), endsAt: at("10:15") }]
  offered = await options()
  assert.equal(offered[0].startsAt, at("10:15").toISOString())

  primary.bufferBeforeMinutes = 15
  primary.processingMinutes = 15
  providerBlocks = [{ ownerUserId: "provider", startsAt: at("08:30"), endsAt: at("09:00") }]
  offered = await options()
  assert.equal(offered[0].startsAt, at("09:15").toISOString())

  providerBlocks = []
  for (const resourceId of [room, warmer]) {
    resourceBlocks = [{ resourceId, startsAt: at("10:20"), endsAt: at("10:25") }]
    offered = await options()
    assert.equal(offered.some((option) => option.startsAt === at("09:00").toISOString()), false)
  }

  resourceBlocks = []
  offered = await options([addOn.id])
  const combined = offered.find((option) => option.startsAt === at("09:00").toISOString())
  assert.deepEqual(combined?.items.map(({ startsAt, endsAt }) => [startsAt, endsAt]), [
    [at("09:00").toISOString(), at("09:30").toISOString()],
    [at("10:30").toISOString(), at("10:45").toISOString()],
  ])
  assert.equal(combined?.endsAt, at("10:45").toISOString())

  primary.bufferBeforeMinutes = primary.bufferAfterMinutes = primary.processingMinutes = 0
  offered = await options([addOn.id])
  assert.equal(offered[0].startsAt, at("08:00").toISOString())
  assert.equal(offered[0].endsAt, at("08:45").toISOString())

  addOn.bufferBeforeMinutes = 10
  offered = await options([addOn.id])
  assert.equal(offered[0].items[1].occupiedStartsAt, at("08:30").toISOString())
  assert.equal(offered[0].items[1].startsAt, at("08:40").toISOString())
  assert.equal(offered[0].endsAt, at("08:55").toISOString())

  primary.bufferAfterMinutes = 5
  addOn.bufferBeforeMinutes = 0
  assert.deepEqual(await options([addOn.id]), [])
})

test("offers a contiguous add-on across the autumn clock change", async () => {
  const query = (rows = []) => ({ findMany: async () => rows })
  const db = {
    practice: { findUnique: async () => ({
      timezone: "America/New_York",
      bookingPolicy: { maxAdvanceDays: 1 },
      memberships: [{ userId: "provider", user: { name: "Provider" } }],
      providerBookingPolicies: [],
    }) },
    serviceVariant: query([
      { id: "primary", durationMinutes: 30, serviceType: { name: "Massage", bookingRole: "PRIMARY", eligibleProviderIds: [] } },
      { id: "add-on", durationMinutes: 15, bufferBeforeMinutes: 10, serviceType: { name: "Stretch", bookingRole: "ADD_ON", eligibleProviderIds: [] } },
    ]),
    therapistAvailabilityRule: query([{ therapistId: "provider", dayOfWeek: 0, startMinute: 0, endMinute: 240 }]),
    calendarAvailabilitySchedule: query(),
    calendarAvailabilityOverride: query(),
    calendarEvent: query(),
    calendarResourceBooking: query(),
    providerBookingCapacityRule: query(),
    appointment: query(),
  }
  const { options } = await publicBookingSequenceOptions({
    db, practiceId: "practice", primaryServiceVariantId: "primary", addOnServiceVariantIds: ["add-on"],
    requestedPressureLevel: 3, now: new Date("2026-11-01T05:45:00Z"),
  })
  const option = options.find(({ startsAt }) => startsAt === "2026-11-01T05:45:00.000Z")
  assert.equal(option?.items[0].occupiedEndsAt, "2026-11-01T06:15:00.000Z")
  assert.equal(option?.items[1].occupiedStartsAt, "2026-11-01T06:15:00.000Z")
  assert.equal(option?.items[1].startsAt, "2026-11-01T06:25:00.000Z")
})
