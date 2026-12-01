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

/** Synthetic storage for the public planner, using the production slot and pressure rules. */
function bookingFixture({ enabled, approvalMode, blocks = [] }) {
  const members = [
    { userId: "hidden", user: { name: "Hidden Provider" } },
    { userId: "listed", user: { name: "Listed Therapist" } },
  ]
  const delegate = (rows) => ({ findMany: async () => rows })
  return {
    practiceId: "synthetic-practice",
    primaryServiceVariantId: "primary",
    requestedPressureLevel: 3,
    now: new Date("2026-12-01T00:00:00Z"),
    maxOptions: 1,
    db: {
      practice: { findUnique: async () => ({
        id: "synthetic-practice",
        slug: "synthetic-practice",
        timezone: "UTC",
        memberships: members,
        bookingPolicy: { enabled, approvalMode, publicRosterConfigured: true, maxAdvanceDays: 1 },
        providerBookingPolicies: [
          { providerUserId: "listed", publiclyBookable: true, practitionerSlug: "listed-therapist" },
        ],
      }) },
      serviceVariant: delegate([{
        id: "primary",
        name: "60 minutes",
        durationMinutes: 60,
        processingMinutes: 0,
        bufferBeforeMinutes: 0,
        bufferAfterMinutes: 0,
        serviceType: { name: "Massage", bookingRole: "PRIMARY", eligibleProviderIds: [], countsTowardMassageCapacity: true },
      }]),
      therapistAvailabilityRule: delegate(members.map(({ userId }) => ({
        therapistId: userId,
        dayOfWeek: 2,
        startMinute: 9 * 60,
        endMinute: 10 * 60,
        active: true,
      }))),
      calendarAvailabilitySchedule: delegate([]),
      calendarAvailabilityOverride: delegate([]),
      calendarEvent: delegate(blocks),
      calendarResourceBooking: delegate([]),
      providerBookingCapacityRule: delegate([]),
      appointment: delegate([]),
    },
  }
}

test("owner preview searches the real draft availability without exposing public times", async () => {
  const draft = bookingFixture({ enabled: false, approvalMode: "MANUAL" })
  assert.deepEqual((await publicBookingSequenceOptions(draft)).options, [])
  const preview = await publicBookingSequenceOptions({ ...draft, draftPreview: true })
  assert.equal(preview.options[0]?.startsAt, "2026-12-01T09:00:00.000Z")
})

test("publication readiness rejects a blocked roster even when an unlisted member has time", async () => {
  const draft = bookingFixture({
    enabled: false,
    approvalMode: "MANUAL",
    blocks: [{ ownerUserId: "listed", startsAt: new Date("2026-12-01T09:00:00Z"), endsAt: new Date("2026-12-01T10:00:00Z") }],
  })
  const result = await publicBookingSequenceOptions({ ...draft, draftPreview: true, publicationCheck: true })
  assert.deepEqual(result.options, [])
})

test("practice and therapist selections respect the public roster and acceptance mode", async () => {
  for (const [approvalMode, status] of [["AUTO_CONFIRM", "CONFIRMED"], ["MANUAL", "REQUESTED"]]) {
    const published = bookingFixture({ enabled: true, approvalMode })
    for (const preferredProviderId of ["", "listed"]) {
      const result = await publicBookingSequenceOptions({ ...published, preferredProviderId })
      assert.equal(result.options[0]?.items[0].providerUserId, "listed")
      assert.equal(result.options[0]?.status, status)
    }
    const hidden = await publicBookingSequenceOptions({ ...published, preferredProviderId: "hidden" })
    assert.deepEqual(hidden.options, [])
  }
})
