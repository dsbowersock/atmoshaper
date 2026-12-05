import assert from "node:assert/strict"
import test from "node:test"
import {
  MAX_PUBLIC_ADD_ONS,
  buildPublicBookingSequenceCacheKey,
  normalizePublicBookingSequenceDescriptor,
  publicBookingSequenceOptions,
} from "../lib/public-booking-sequences.js"
import { sequenceOptionKey } from "../lib/public-booking-picker.js"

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
  let approvalMode = "MANUAL"
  let providerBlocks = []
  let resourceBlocks = []
  const query = (rows = []) => ({ findMany: async () => rows })
  const db = {
    practice: { findUnique: async () => ({
      timezone: "UTC",
      bookingPolicy: { enabled: true, maxAdvanceDays: 1, approvalMode },
      memberships: [{ userId: "provider", user: { name: "Provider" } }],
      providerBookingPolicies: [],
    }) },
    serviceVariant: { findMany: async ({ where }) => [primary, addOn].filter((variant) => where.id.in.includes(variant.id)) },
    therapistAvailabilityRule: query([{ therapistId: "provider", dayOfWeek: 1, startMinute: 480, endMinute: 720 }]),
    calendarAvailabilitySchedule: query(),
    calendarAvailabilityOverride: query(),
    calendarEvent: { findMany: async () => providerBlocks },
    externalCalendarBusyBlock: query(),
    calendarResourceBooking: { findMany: async () => resourceBlocks },
    bookingWaitlistTimedReservation: { findMany: async () => [] },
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

  primary.serviceType.publicEntryAction = "REQUEST"
  assert.equal((await options())[0].status, "REQUESTED")
  approvalMode = "AUTO_CONFIRM"
  await assert.rejects(options(), /Choose available booking services/)

  primary.serviceType.publicEntryAction = "CALL"
  await assert.rejects(options(), /Choose available booking services/)

  primary.serviceType.publicEntryAction = "BOOK"
  assert.equal((await options())[0].status, "CONFIRMED")
})

test("provider-specific variants only offer valid assignments and bind the displayed visit price", async () => {
  const providerIds = ["first", "second", "third"]
  const query = (rows = []) => ({ findMany: async () => rows })
  const base = { name: "Massage", bookingRole: "PRIMARY", eligibleProviderIds: ["first", "second"] }
  const variants = [
    { id: "short", name: "Short", durationMinutes: 30, priceCents: 6500, currency: "USD",
      eligibleProviderIds: ["first", "third"], serviceType: base },
    { id: "long", name: "Long", durationMinutes: 45, priceCents: 8500, currency: "USD",
      eligibleProviderIds: ["second"], serviceType: base },
    { id: "stretch", name: "Stretch", durationMinutes: 15, priceCents: 1200, currency: "USD",
      eligibleProviderIds: ["second"], serviceType: { name: "Stretch", bookingRole: "ADD_ON", eligibleProviderIds: [] } },
  ]
  let teamSequencingEnabled = false
  const db = {
    practice: { findUnique: async () => ({
      timezone: "UTC", bookingPolicy: { enabled: true, maxAdvanceDays: 1, teamSequencingEnabled },
      memberships: providerIds.map((userId) => ({ userId, user: { name: userId } })),
      providerBookingPolicies: [],
    }) },
    serviceVariant: { findMany: async ({ where }) => variants.filter(({ id }) => where.id.in.includes(id)) },
    therapistAvailabilityRule: query(providerIds.map((therapistId) => ({
      therapistId, dayOfWeek: 1, startMinute: 540, endMinute: 720,
    }))),
    calendarAvailabilitySchedule: query(), calendarAvailabilityOverride: query(), calendarEvent: query(),
    externalCalendarBusyBlock: query(),
    calendarResourceBooking: query(), bookingWaitlistTimedReservation: query(), providerBookingCapacityRule: query(), appointment: query(),
  }
  async function options(primaryServiceVariantId, addOnServiceVariantIds = [], preferredProviderId = "") {
    return (await publicBookingSequenceOptions({
      db, practiceId: "practice", primaryServiceVariantId, addOnServiceVariantIds, preferredProviderId,
      requestedPressureLevel: 3, now: new Date("2026-12-07T00:00:00Z"),
    })).options
  }

  assert.deepEqual(await options("short", ["stretch"]), [])
  assert.deepEqual(await options("short", [], "second"), [])
  assert.deepEqual(await options("short", [], "third"), [])
  const [short] = await options("short")
  assert.equal(short.endsAt, "2026-12-07T09:30:00.000Z")
  assert.deepEqual(short.items.map(({ providerUserId, priceCents }) => [providerUserId, priceCents]), [["first", 6500]])

  const [long] = await options("long", ["stretch"])
  assert.equal(long.endsAt, "2026-12-07T10:00:00.000Z")
  assert.deepEqual(long.items.map(({ providerUserId, priceCents }) => [providerUserId, priceCents]), [["second", 8500], ["second", 1200]])
  variants[2].priceCents = 1500
  const [revised] = await options("long", ["stretch"])
  assert.notEqual(sequenceOptionKey(revised), sequenceOptionKey(long))

  teamSequencingEnabled = true
  const [team] = await options("short", ["stretch"])
  assert.deepEqual(team.items.map(({ providerUserId }) => providerUserId), ["first", "second"])
})

test("offers a contiguous add-on across the autumn clock change", async () => {
  const query = (rows = []) => ({ findMany: async () => rows })
  const db = {
    practice: { findUnique: async () => ({
      timezone: "America/New_York",
      bookingPolicy: { enabled: true, maxAdvanceDays: 1 },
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
    externalCalendarBusyBlock: query(),
    calendarResourceBooking: query(),
    bookingWaitlistTimedReservation: query(),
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

/** Synthetic storage for the public planner, using the production slot and pressure rules. */
function bookingFixture({ enabled, approvalMode, blocks = [], staffVisibility }) {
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
        bookingPolicy: { enabled, approvalMode, publicRosterConfigured: true, maxAdvanceDays: 1, staffVisibility },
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
      externalCalendarBusyBlock: delegate([]),
      calendarResourceBooking: delegate([]),
      bookingWaitlistTimedReservation: delegate([]),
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

test("ordinary public availability omits selected external busy time while keeping adjacent and other providers' slots", async () => {
  const fixture = bookingFixture({ enabled: true, approvalMode: "AUTO_CONFIRM" })
  const readPractice = fixture.db.practice.findUnique
  fixture.db.practice.findUnique = async () => {
    const practice = await readPractice()
    return {
      ...practice,
      providerBookingPolicies: [...practice.providerBookingPolicies, { providerUserId: "hidden", publiclyBookable: true, practitionerSlug: "other-therapist" }],
    }
  }
  fixture.db.therapistAvailabilityRule.findMany = async () => ["listed", "hidden"].map((therapistId) => ({
    therapistId, dayOfWeek: 2, startMinute: 540, endMinute: 720, active: true,
  }))
  const at = (hours) => new Date(`2026-12-01T${hours}:00:00Z`)
  for (const provider of ["GOOGLE", "OUTLOOK"]) {
    fixture.db.externalCalendarBusyBlock = { findMany: async ({ where, select }) => {
      assert.deepEqual(where.connection, { status: "ACTIVE" })
      assert.deepEqual(where.source, { selectedForBusySync: true })
      assert.deepEqual(where.status, { in: ["BUSY"] })
      assert.deepEqual(select, { ownerUserId: true, startsAt: true, endsAt: true })
      if (where.provider && where.provider !== provider && !where.provider.in?.includes(provider)) return []
      const block = { ownerUserId: "listed", startsAt: at("09"), endsAt: at("10"), provider }
      assert.ok(where.endsAt?.gt instanceof Date)
      return where.ownerUserId?.in?.includes(block.ownerUserId)
        && (!where.startsAt?.lt || block.startsAt < where.startsAt.lt) && block.endsAt > where.endsAt.gt ? [block] : []
    } }
    const busyProvider = await publicBookingSequenceOptions({ ...fixture, preferredProviderId: "listed" })
    const otherProvider = await publicBookingSequenceOptions({ ...fixture, preferredProviderId: "hidden" })
    assert.equal(busyProvider.options[0]?.startsAt, at("10").toISOString())
    assert.equal(busyProvider.options[0]?.items[0].providerUserId, "listed")
    assert.equal(otherProvider.options[0]?.startsAt, at("09").toISOString())
    assert.equal(otherProvider.options[0]?.items[0].providerUserId, "hidden")
  }
})

test("a shared therapist keeps separate hours and another practice only removes busy times", async () => {
  function practiceFixture(practiceId, startHour, blocks = []) {
    const fixture = bookingFixture({ enabled: true, approvalMode: "AUTO_CONFIRM" })
    fixture.practiceId = practiceId
    fixture.db.therapistAvailabilityRule.findMany = async ({ where }) => {
      assert.equal(where.practiceId, practiceId)
      return [{
        therapistId: "listed", dayOfWeek: 2,
        startMinute: startHour * 60, endMinute: (startHour + 2) * 60, active: true,
      }]
    }
    fixture.db.calendarEvent.findMany = async ({ where, select }) => {
      assert.deepEqual(select, { ownerUserId: true, startsAt: true, endsAt: true })
      return blocks.filter((event) =>
        (!where.practiceId || where.practiceId === event.practiceId) &&
        (!where.ownerUserId?.in || where.ownerUserId.in.includes(event.ownerUserId)),
      ).map(({ ownerUserId, startsAt, endsAt }) => ({ ownerUserId, startsAt, endsAt }))
    }
    return fixture
  }

  const busy = {
    practiceId: "morning-practice", ownerUserId: "listed",
    startsAt: new Date("2026-12-01T10:00:00Z"), endsAt: new Date("2026-12-01T11:00:00Z"),
  }
  const morning = await publicBookingSequenceOptions(practiceFixture("morning-practice", 9, [busy]))
  const afternoon = await publicBookingSequenceOptions(practiceFixture("afternoon-practice", 10, [busy]))
  assert.equal(morning.options[0]?.startsAt, "2026-12-01T09:00:00.000Z")
  assert.equal(afternoon.options[0]?.startsAt, "2026-12-01T11:00:00.000Z")
  assert.equal(afternoon.options[0]?.items[0].providerLabel, "Listed Therapist")
  assert.deepEqual((await publicBookingSequenceOptions({
    ...practiceFixture("afternoon-practice", 10, [busy]), preferredProviderId: "listed",
  })).options, afternoon.options)
})

test("by-time selection respects a practice's existing staff visibility policy", async () => {
  const shown = bookingFixture({ enabled: true, approvalMode: "AUTO_CONFIRM" })
  const hidden = bookingFixture({ enabled: true, approvalMode: "AUTO_CONFIRM", staffVisibility: "HIDE_STAFF" })
  assert.equal((await publicBookingSequenceOptions(shown)).options[0]?.items[0].providerLabel, "Listed Therapist")
  const option = (await publicBookingSequenceOptions(hidden)).options[0]
  assert.equal(option?.items[0].providerLabel, "Available provider")
  assert.doesNotMatch(JSON.stringify(option), /Listed Therapist|Hidden Provider/)
})

test("fixed-location availability uses its local hours and both repeated clock times without exposing private events", async () => {
  const venue = {
    id: "west", name: "West studio", address: "Example address", timezone: "America/Los_Angeles",
    weeklyHours: [{ dayOfWeek: 0, startMinute: 60, endMinute: 120 }],
  }
  const query = (rows = []) => ({ findMany: async () => rows })
  const db = {
    practice: { findUnique: async () => ({
      timezone: "UTC", fixedLocations: [venue],
      bookingPolicy: { enabled: true, maxAdvanceDays: 1 },
      memberships: [{ userId: "provider", user: { name: "Provider" } }],
      providerBookingPolicies: [],
    }) },
    serviceVariant: query([{ id: "primary", durationMinutes: 30,
      serviceType: { name: "Massage", bookingRole: "PRIMARY", eligibleProviderIds: [] } }]),
    therapistAvailabilityRule: query([{ therapistId: "provider", dayOfWeek: 0, startMinute: 480, endMinute: 660 }]),
    calendarAvailabilitySchedule: query(),
    calendarAvailabilityOverride: query(),
    calendarEvent: query([{ ownerUserId: "provider", startsAt: new Date("2026-11-01T08:00:00Z"),
      endsAt: new Date("2026-11-01T08:15:00Z"), title: "Another practice private appointment" }]),
    externalCalendarBusyBlock: query(),
    calendarResourceBooking: query(),
    bookingWaitlistTimedReservation: query(),
    providerBookingCapacityRule: query(),
    appointment: query(),
  }
  const input = { db, practiceId: "practice", primaryServiceVariantId: "primary",
    fixedLocationId: "west", requestedPressureLevel: 3, now: new Date("2026-11-01T07:00:00Z"), maxOptions: 240 }
  const { options } = await publicBookingSequenceOptions(input)
  assert.deepEqual(options.map(({ startsAt }) => startsAt), [
    "2026-11-01T08:15:00.000Z", "2026-11-01T08:30:00.000Z", "2026-11-01T08:45:00.000Z",
    "2026-11-01T09:00:00.000Z", "2026-11-01T09:15:00.000Z", "2026-11-01T09:30:00.000Z",
  ])
  assert.ok(options.every((option) => option.fixedLocationId === "west"))
  assert.doesNotMatch(JSON.stringify(options), /Another practice private appointment/)
  await assert.rejects(publicBookingSequenceOptions({ ...input, fixedLocationId: "another-workspace-location" }), /available booking location/)
})

test("staff waitlist selection and exact rechecks use the later repeated practice-wide start", async () => {
  const first = new Date("2027-11-07T05:30:00.000Z")
  const second = new Date("2027-11-07T06:30:00.000Z")
  const query = (rows = []) => ({ findMany: async () => rows })
  const db = {
    practice: { findUnique: async () => ({
      timezone: "America/New_York", publicLocationLabel: "Practice studio", fixedLocations: [],
      bookingPolicy: { enabled: true, maxAdvanceDays: 1, minNoticeMinutes: 0 },
      memberships: [{ userId: "provider", user: { name: "Provider" } }], providerBookingPolicies: [],
    }) },
    serviceVariant: query([{ id: "primary", durationMinutes: 30,
      serviceType: { name: "Massage", bookingRole: "PRIMARY", eligibleProviderIds: [] } }]),
    therapistAvailabilityRule: query([{ therapistId: "provider", dayOfWeek: 0, startMinute: 0, endMinute: 180 }]),
    calendarAvailabilitySchedule: query(), calendarAvailabilityOverride: query(),
    calendarEvent: query([{ ownerUserId: "provider", startsAt: first, endsAt: new Date(+first + 30 * 60_000) }]),
    externalCalendarBusyBlock: query(), calendarResourceBooking: query(),
    bookingWaitlistTimedReservation: query(), providerBookingCapacityRule: query(), appointment: query(),
  }
  const input = { db, practiceId: "practice", primaryServiceVariantId: "primary", preferredProviderId: "provider",
    requestedPressureLevel: 3, now: new Date("2027-11-07T04:00:00.000Z"), maxOptions: 1 }
  const select = (start) => publicBookingSequenceOptions({
    ...input, release: { startsAt: start, endsAt: start, matches: (option) => option.startsAt === start.toISOString() },
  })
  assert.deepEqual((await select(first)).options, [])
  const [offered] = (await select(second)).options
  assert.equal(offered?.startsAt, second.toISOString())
  assert.equal(offered.fixedLocationId, undefined)
  const exactOpening = { startsAt: second.toISOString(), optionKey: sequenceOptionKey(offered) }
  assert.deepEqual((await publicBookingSequenceOptions({ ...input, exactOpening })).options, [offered])
})

test("fixed venues honor midnight across time zones and skip spring-forward wall times", async () => {
  const venue = { id: "west", name: "West studio", address: null, timezone: "America/Los_Angeles",
    weeklyHours: [
      { dayOfWeek: 6, startMinute: 23 * 60 + 45, endMinute: 1440 },
      { dayOfWeek: 0, startMinute: 0, endMinute: 60 },
      { dayOfWeek: 0, startMinute: 120, endMinute: 210 },
    ] }
  const query = (rows = []) => ({ findMany: async () => rows })
  const db = {
    practice: { findUnique: async () => ({
      timezone: "UTC", fixedLocations: [venue], bookingPolicy: { enabled: true, maxAdvanceDays: 2 },
      memberships: [{ userId: "provider", user: { name: "Provider" } }],
      providerBookingPolicies: [],
    }) },
    serviceVariant: query([{ id: "primary", durationMinutes: 30,
      serviceType: { name: "Massage", bookingRole: "PRIMARY", eligibleProviderIds: [] } }]),
    therapistAvailabilityRule: query([{ therapistId: "provider", dayOfWeek: 0, startMinute: 240, endMinute: 780 }]),
    calendarAvailabilitySchedule: query(),
    calendarAvailabilityOverride: query(),
    calendarEvent: query(),
    externalCalendarBusyBlock: query(),
    calendarResourceBooking: query(),
    bookingWaitlistTimedReservation: query(),
    providerBookingCapacityRule: query(),
    appointment: query(),
  }
  const input = { db, practiceId: "practice", primaryServiceVariantId: "primary",
    fixedLocationId: "west", requestedPressureLevel: 3, now: new Date("2026-03-08T07:00:00Z"), maxOptions: 240 }
  const { options } = await publicBookingSequenceOptions(input)
  assert.deepEqual(options.map(({ startsAt, endsAt }) => [startsAt, endsAt]), [
    ["2026-03-08T07:45:00.000Z", "2026-03-08T08:15:00.000Z"],
    ["2026-03-08T08:00:00.000Z", "2026-03-08T08:30:00.000Z"],
    ["2026-03-08T08:15:00.000Z", "2026-03-08T08:45:00.000Z"],
    ["2026-03-08T08:30:00.000Z", "2026-03-08T09:00:00.000Z"],
    ["2026-03-08T10:00:00.000Z", "2026-03-08T10:30:00.000Z"],
  ])

  venue.weeklyHours[1].startMinute = 15
  const afterGap = await publicBookingSequenceOptions(input)
  assert.equal(afterGap.options[0].startsAt, "2026-03-08T08:15:00.000Z")
})

test("mobile openings fit configured ZIPs and hours with travel on both sides of service", async () => {
  const at = (time) => new Date(`2026-12-07T${time}:00.000Z`)
  const weeklyHours = [{ dayOfWeek: 1, startMinute: 540, endMinute: 720 }]
  const rows = (result = []) => ({ findMany: async () => result })
  const db = {
    practice: { findUnique: async () => ({
      timezone: "UTC",
      bookingPolicy: { enabled: true, maxAdvanceDays: 1 },
      fixedLocations: [{ id: "office", timezone: "UTC", weeklyHours, updatedAt: at("07:00") }],
      mobileVisitSettings: {
        published: true, weeklyHours, postalCodes: ["44101"], providerIds: ["provider"],
        serviceVariantIds: ["service"], travelMinutes: 30, updatedAt: at("07:00"),
      },
      memberships: [{ userId: "provider", user: { name: "Provider" } }],
      providerBookingPolicies: [],
    }) },
    serviceVariant: rows([{
      id: "service", durationMinutes: 30, bufferBeforeMinutes: 15, bufferAfterMinutes: 15,
      serviceType: { name: "Massage", bookingRole: "PRIMARY", eligibleProviderIds: [] },
    }]),
    therapistAvailabilityRule: rows([{ therapistId: "provider", dayOfWeek: 1, startMinute: 480, endMinute: 780 }]),
    calendarAvailabilitySchedule: rows(),
    calendarAvailabilityOverride: rows(),
    calendarEvent: rows([
      { ownerUserId: "provider", startsAt: at("09:00"), endsAt: at("09:15") },
      { ownerUserId: "provider", startsAt: at("11:15"), endsAt: at("11:30") },
    ]),
    externalCalendarBusyBlock: rows(),
    calendarResourceBooking: rows(),
    providerBookingCapacityRule: rows(),
    appointment: rows(),
    bookingWaitlistTimedReservation: rows(),
  }
  const input = {
    db, practiceId: "practice", primaryServiceVariantId: "service", requestedPressureLevel: 3,
    now: at("08:00"), requireFixedLocation: true, maxOptions: 100,
  }
  const { options } = await publicBookingSequenceOptions({ ...input, mobilePostalCode: "44101" })
  assert.deepEqual(options.map(({ startsAt, endsAt }) => [startsAt, endsAt]), [
    [at("10:00").toISOString(), at("10:30").toISOString()],
  ])
  assert.equal(options[0].items[0].occupiedStartsAt, at("09:15").toISOString())
  assert.equal(options[0].items[0].occupiedEndsAt, at("11:15").toISOString())
  await assert.rejects(publicBookingSequenceOptions({ ...input, mobilePostalCode: "99999" }), /service area/i)
  const office = await publicBookingSequenceOptions({ ...input, fixedLocationId: "office" })
  assert.equal(office.options[0].startsAt, at("09:30").toISOString())
  assert.equal(office.options[0].items[0].occupiedEndsAt, at("10:15").toISOString())
})

test("a successive visit honors each chosen provider and the later service's buffered conflicts", async () => {
  const at = (time) => new Date(`2026-12-07T${time}:00.000Z`)
  const massage = {
    id: "massage", name: "30 minutes", durationMinutes: 30, bufferBeforeMinutes: 5, bufferAfterMinutes: 10,
    priceCents: 6500, currency: "USD",
    serviceType: { name: "Massage", bookingRole: "PRIMARY", eligibleProviderIds: ["alex"] },
  }
  const stretch = {
    id: "stretch", name: "20 minutes", durationMinutes: 20, bufferBeforeMinutes: 5, bufferAfterMinutes: 5,
    priceCents: 3500, currency: "USD",
    serviceType: { name: "Stretch", bookingRole: "PRIMARY", eligibleProviderIds: ["bea", "cam"] },
    resourceRequirements: [{ resourceId: "stretch-room", resource: { active: true } }],
  }
  let blockingResources = []
  let blockingEvents = []
  let teamSequencingEnabled = true
  const rows = (values = []) => ({ findMany: async () => values })
  const db = {
    practice: { findUnique: async () => ({
      timezone: "UTC",
      bookingPolicy: { enabled: true, maxAdvanceDays: 1, teamSequencingEnabled },
      memberships: ["alex", "bea", "cam"].map((userId) => ({ userId, user: { name: userId } })),
      providerBookingPolicies: [],
    }) },
    serviceVariant: { findMany: async ({ where }) => [massage, stretch].filter(({ id }) => where.id.in.includes(id)) },
    therapistAvailabilityRule: rows(["alex", "bea", "cam"].map((therapistId) => ({
      therapistId, dayOfWeek: 1, startMinute: 480, endMinute: 720,
    }))),
    calendarAvailabilitySchedule: rows(),
    calendarAvailabilityOverride: rows(),
    calendarEvent: { findMany: async () => blockingEvents },
    externalCalendarBusyBlock: rows(),
    calendarResourceBooking: { findMany: async () => blockingResources },
    bookingWaitlistTimedReservation: rows(),
    providerBookingCapacityRule: rows(),
    appointment: rows(),
  }
  const options = async (providerId = "bea") => (await publicBookingSequenceOptions({
    db, practiceId: "practice", primaryServiceVariantId: massage.id, preferredProviderId: "alex", requestedPressureLevel: 3,
    successiveServices: [{ serviceVariantId: stretch.id, providerId }], now: at("08:00"), maxOptions: 240,
  })).options
  const nine = async (providerId) => (await options(providerId)).find(({ startsAt }) => startsAt === at("09:00").toISOString())
  const choice = await nine()
  assert.deepEqual(choice?.items.map(({ serviceVariantId, providerUserId, startsAt, endsAt, priceCents, currency }) =>
    [serviceVariantId, providerUserId, startsAt, endsAt, priceCents, currency]), [
    ["massage", "alex", at("09:00").toISOString(), at("09:30").toISOString(), 6500, "USD"],
    ["stretch", "bea", at("09:45").toISOString(), at("10:05").toISOString(), 3500, "USD"],
  ])
  assert.equal(await nine("alex"), undefined)

  blockingResources = [{ resourceId: "stretch-room", startsAt: at("09:40"), endsAt: at("09:45") }]
  assert.equal(await nine(), undefined)
  blockingResources = []
  blockingEvents = [{ ownerUserId: "bea", startsAt: at("10:05"), endsAt: at("10:10") }]
  assert.equal(await nine(), undefined)
  assert.equal((await nine("cam"))?.items[1].providerUserId, "cam")
  stretch.eligibleProviderIds = ["bea"]
  assert.equal(await nine("cam"), undefined)

  teamSequencingEnabled = false
  assert.deepEqual(await options(), [])
})

test("a published concurrent package assigns distinct eligible providers and actual resources together", async () => {
  const at = (time) => new Date(`2026-12-07T${time}:00.000Z`)
  const room = (resourceId) => ({ resourceId, resource: { active: true, practiceId: "practice" } })
  const massage = {
    id: "massage", name: "30 minutes", durationMinutes: 30, bufferBeforeMinutes: 5, bufferAfterMinutes: 10,
    priceCents: 6500, currency: "USD",
    concurrentPackageName: "Recovery pair", concurrentPackageVariantIds: ["stretch"],
    serviceType: { name: "Massage", bookingRole: "PRIMARY", eligibleProviderIds: ["alex"] },
    resourcePoolRequirements: [{ poolId: "rooms", pool: { practiceId: "practice", members: [room("a"), room("b")] } }],
  }
  const stretch = {
    id: "stretch", name: "45 minutes", durationMinutes: 45, bufferBeforeMinutes: 10, bufferAfterMinutes: 5,
    priceCents: 3500, currency: "USD",
    serviceType: { name: "Stretch", bookingRole: "PRIMARY", eligibleProviderIds: ["alex", "bea"] },
    resourceRequirements: [room("a")],
  }
  let resourceBlocks = []
  let externalBlocks = []
  const rows = (values = []) => ({ findMany: async () => values })
  const db = {
    practice: { findUnique: async () => ({
      timezone: "UTC", bookingPolicy: { enabled: true, maxAdvanceDays: 1, teamSequencingEnabled: false },
      memberships: ["alex", "bea", "cam"].map((userId) => ({ userId, user: { name: userId } })),
      providerBookingPolicies: [],
    }) },
    serviceVariant: { findMany: async ({ where }) => [massage, stretch].filter(({ id }) => where.id.in.includes(id)) },
    therapistAvailabilityRule: rows(["alex", "bea", "cam"].map((therapistId) => ({
      therapistId, dayOfWeek: 1, startMinute: 480, endMinute: 720,
    }))),
    calendarAvailabilitySchedule: rows(),
    calendarAvailabilityOverride: rows(),
    calendarEvent: rows(),
    calendarResourceBooking: { findMany: async () => resourceBlocks },
    externalCalendarBusyBlock: { findMany: async () => externalBlocks },
    bookingWaitlistTimedReservation: rows(),
    providerBookingCapacityRule: rows(),
    appointment: rows(),
  }
  const input = {
    db, practiceId: "practice", primaryServiceVariantId: "massage", requestedPressureLevel: 3,
    concurrentServiceVariantIds: ["stretch"], now: at("08:00"), maxOptions: 240,
  }
  const nine = async () => (await publicBookingSequenceOptions(input)).options
    .find(({ startsAt }) => startsAt === at("09:00").toISOString())
  const choice = await nine()
  assert.equal(choice?.concurrentPackage, "Recovery pair")
  assert.equal(choice?.endsAt, at("09:45").toISOString())
  assert.deepEqual(choice.items.map(({ serviceVariantId, providerUserId, startsAt, occupiedStartsAt, occupiedEndsAt, resourceIds, priceCents }) =>
    [serviceVariantId, providerUserId, startsAt, occupiedStartsAt, occupiedEndsAt, resourceIds, priceCents]), [
    ["massage", "alex", at("09:00").toISOString(), at("08:55").toISOString(), at("09:40").toISOString(), ["b"], 6500],
    ["stretch", "bea", at("09:00").toISOString(), at("08:50").toISOString(), at("09:50").toISOString(), ["a"], 3500],
  ])
  await assert.rejects(publicBookingSequenceOptions({
    ...input, exactOpening: {
      startsAt: choice.startsAt, optionKey: sequenceOptionKey(choice), heldNoticeId: "timed-offer", heldResourceIds: [["b"], ["a"]],
    },
  }), /ordinary public office booking for a concurrent package/)
  await assert.rejects(publicBookingSequenceOptions({
    ...input, release: { startsAt: at("08:50"), endsAt: at("09:50"), matches: () => true },
  }), /ordinary public office booking for a concurrent package/)

  stretch.eligibleProviderIds = ["alex"]
  assert.equal(await nine(), undefined)
  stretch.eligibleProviderIds = ["bea"]

  resourceBlocks = [{ resourceId: "b", startsAt: at("08:50"), endsAt: at("08:56") }]
  assert.equal(await nine(), undefined)
  resourceBlocks = []
  externalBlocks = [{ ownerUserId: "bea", startsAt: at("08:50"), endsAt: at("08:55") }]
  assert.equal(await nine(), undefined)
  await assert.rejects(publicBookingSequenceOptions({ ...input, concurrentServiceVariantIds: ["other"] }), /available|published/)

  // The same room can serve another appointment as soon as its phase ends.
  externalBlocks = []
  massage.resourcePoolRequirements = []
  massage.serviceType.roomMove = {
    minutesAfterStart: 20, retainFirstRoom: false,
    firstRoom: { id: "a", active: true, practiceId: "practice" },
    secondRoom: { id: "b", active: true, practiceId: "practice" },
  }
  stretch.resourceRequirements = [room("b")]
  stretch.durationMinutes = 15
  const phased = await nine()
  assert.deepEqual(phased?.items[0].resourceBookings?.map(({ resourceId, startsAt, endsAt }) => [resourceId, +startsAt, +endsAt]), [
    ["a", +at("08:55"), +at("09:20")], ["b", +at("09:20"), +at("09:40")],
  ])
  assert.deepEqual(phased?.items[1].resourceIds, ["b"])
  stretch.bufferAfterMinutes = 6
  assert.equal(await nine(), undefined)
})

test("an itinerary change keeps accepted rooms and counts completed work without counting the original visit twice", async () => {
  const at = (time) => new Date(`2026-12-07T${time}:00.000Z`)
  const newService = {
    id: "replacement", serviceTypeId: "type", name: "Shorter", durationMinutes: 20, processingMinutes: 0,
    bufferBeforeMinutes: 5, bufferAfterMinutes: 0, priceCents: 6500, currency: "USD",
    serviceType: { name: "Massage", bookingRole: "PRIMARY", eligibleProviderIds: [] },
    resourceRequirements: [{ resourceId: "new-room", resource: { active: true } }],
  }
  const query = (rows = []) => ({ findMany: async () => rows })
  let dailyAppointmentLimit = 3
  const original = { eventId: "original-event", therapistId: "provider", status: "CONFIRMED",
    event: { startsAt: at("08:55"), endsAt: at("09:40") } }
  const completed = { eventId: "completed-event", therapistId: "provider", status: "COMPLETED",
    event: { startsAt: at("07:30"), endsAt: at("07:55") } }
  const db = {
    practice: { findUnique: async () => ({
      timezone: "UTC", bookingPolicy: { enabled: true, maxAdvanceDays: 1, dailyAppointmentLimit },
      memberships: [{ userId: "provider", user: { name: "Provider" } }], providerBookingPolicies: [],
    }) },
    serviceVariant: query([newService]),
    therapistAvailabilityRule: query([{ therapistId: "provider", dayOfWeek: 1, startMinute: 480, endMinute: 720, active: true }]),
    calendarAvailabilitySchedule: query(),
    calendarAvailabilityOverride: query(),
    externalCalendarBusyBlock: query(),
    calendarEvent: { findMany: async ({ where }) => where.id?.notIn?.includes("original-event") ? [] : [
      { ownerUserId: "provider", startsAt: at("08:55"), endsAt: at("10:00") },
    ] },
    calendarResource: query([{ id: "old-room" }, { id: "new-room" }]),
    calendarResourceBooking: query(),
    bookingWaitlistTimedReservation: query(),
    providerBookingCapacityRule: query(),
    appointment: { findMany: async ({ where }) => [original, completed].filter(({ eventId, status }) =>
      !where.eventId?.notIn?.includes(eventId) && where.status.in.includes(status)) },
  }
  const retained = {
    serviceVariantId: "retained", providerId: "provider", serviceName: "Accepted stretch", serviceVariantName: "20 minutes",
    startsAt: at("09:45"), endsAt: at("10:00"), occupiedStartsAt: at("09:40"), occupiedEndsAt: at("10:05"),
    priceCents: 3500, currency: "USD", massageCapacityMinutes: 0,
    resourceBookings: [{ resourceId: "old-room", startsAt: at("09:40"), endsAt: at("10:05") }],
  }
  const options = () => publicBookingSequenceOptions({
    db, practiceId: "practice", primaryServiceVariantId: newService.id, preferredProviderId: "provider",
    requestedPressureLevel: 3, successiveServices: [{ serviceVariantId: "retained", providerId: "provider" }],
    viewerUserId: "client", now: at("08:00"), successiveStartsAt: at("09:00").toISOString(),
    itineraryChange: { excludeEventIds: ["original-event"], retained: [retained] },
  })
  const [choice] = (await options()).options
  assert.deepEqual(choice?.items.map(({ serviceName, startsAt, endsAt, priceCents, resourceIds }) =>
    [serviceName, startsAt, endsAt, priceCents, resourceIds]), [
    ["Massage", at("09:00").toISOString(), at("09:20").toISOString(), 6500, ["new-room"]],
    ["Accepted stretch", at("09:45").toISOString(), at("10:00").toISOString(), 3500, ["old-room"]],
  ])
  dailyAppointmentLimit = 2
  assert.deepEqual((await options()).options, [])
})
