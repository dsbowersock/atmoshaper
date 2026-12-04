import assert from "node:assert/strict"
import { readFile } from "node:fs/promises"
import test from "node:test"
import { normalizeBookingPolicy, waitlistReleaseMode } from "../lib/booking-policy.js"
import * as calendar from "../lib/calendar.js"
import { availabilityInTimeZone } from "../lib/fixed-practice-locations.ts"
import { appointmentMatchesWaitlistRequirements, waitlistLocationId } from "../lib/booking-waitlist.ts"
import { heldWaitlistResources, reservationsForWaitlistOption, sameWaitlistReservations } from "../lib/booking-waitlist-reservations.ts"
import { createCompiledModuleLoader } from "./helpers/compiled-module.mjs"
import { waitlistTimedOfferDeadline } from "../lib/waitlist-timed-occupancy.js"

const now = new Date("2026-12-04T14:00:00Z")
const at = (time) => new Date(`2026-12-04T${time}:00Z`)

test("new and existing practices retain first-come alerts and a 15-minute timed-offer default", () => {
  const policy = normalizeBookingPolicy({})
  assert.equal(policy.waitlistTimedOffers, false)
  assert.equal(policy.waitlistReleaseMode, "FIRST_COME")
  assert.equal(normalizeBookingPolicy({ waitlistTimedOffers: true }).waitlistReleaseMode, "TIMED")
  assert.equal(normalizeBookingPolicy({ waitlistStaffOnly: true, waitlistTimedOffers: true }).waitlistReleaseMode, "STAFF_ONLY")
  assert.equal(normalizeBookingPolicy({ waitlistStaffOnly: true }).waitlistReleaseMode, "STAFF_ONLY")
  assert.equal(policy.waitlistOfferMinutes, 15)
  assert.equal(normalizeBookingPolicy({ waitlistTimedOffers: true, waitlistOfferMinutes: 12 }).waitlistOfferMinutes, 12)
})

test("imminent offers shorten to prep start or ordinary booking notice", () => {
  const offer = { now, startsAt: at("14:30"), occupiedStart: at("14:10"), offerMinutes: 15, noticeMinutes: 0, paid: false }
  assert.deepEqual(waitlistTimedOfferDeadline(offer), at("14:10"))
  assert.deepEqual(waitlistTimedOfferDeadline({ ...offer, noticeMinutes: 25 }), at("14:05"))
  assert.equal(waitlistTimedOfferDeadline({ ...offer, occupiedStart: now }), null)
})

test("paid offers leave the same complete checkout window after an imminent claim", () => {
  const offer = { now, startsAt: at("15:00"), occupiedStart: at("14:42"), offerMinutes: 15, noticeMinutes: 0, paid: true }
  assert.deepEqual(waitlistTimedOfferDeadline(offer), at("14:06"))
  assert.equal(waitlistTimedOfferDeadline({ ...offer, occupiedStart: at("14:36") }), null)
  assert.deepEqual(waitlistTimedOfferDeadline({ ...offer, startsAt: at("16:00"), occupiedStart: at("15:42") }), at("14:15"))
})

test("waitlist deadlines honor the optional shortcut and leave sequential approval and checkout time", () => {
  const ordinaryNotice = normalizeBookingPolicy({ minNoticeMinutes: 90, waitlistMinNoticeMinutes: null })
  assert.equal(ordinaryNotice.waitlistMinNoticeMinutes, null)
  const shortNotice = normalizeBookingPolicy({ minNoticeMinutes: 90, waitlistMinNoticeMinutes: 0 })
  assert.equal(shortNotice.waitlistMinNoticeMinutes, 0)
  assert.equal(normalizeBookingPolicy({ minNoticeMinutes: 10, waitlistMinNoticeMinutes: 20 }).waitlistMinNoticeMinutes, 10)

  const offer = {
    now, startsAt: at("15:00"), occupiedStart: at("14:57"), offerMinutes: 15,
    noticeMinutes: shortNotice.waitlistMinNoticeMinutes, manualApproval: true,
  }
  assert.deepEqual(waitlistTimedOfferDeadline({ ...offer, paid: false, occupiedStart: at("14:19") }), at("14:04"))
  assert.equal(waitlistTimedOfferDeadline({ ...offer, paid: false, occupiedStart: at("14:15") }), null)
  assert.deepEqual(waitlistTimedOfferDeadline({ ...offer, paid: true }), at("14:06"))
  assert.equal(waitlistTimedOfferDeadline({ ...offer, paid: true, occupiedStart: at("14:51") }), null)
})

test("staff offers choose a fitting same-start sequence before the one-option limit", async () => {
  const startsAt = at("15:00")
  const windowEnd = at("16:00").toISOString()
  const practice = { id: "practice", publicLocationLabel: "Studio" }
  const entry = {
    practice, practiceId: practice.id, primaryServiceVariantId: "primary", addOnServiceVariantIds: ["stretch"],
    practiceClient: { userId: "recipient" }, practiceClientId: "client",
    requestWindows: [{ startsAt: startsAt.toISOString(), endsAt: windowEnd }],
    providerPreference: "REQUIRED", preferredProviderId: "provider",
    locationPreference: "REQUIRED", preferredLocationId: practice.id,
  }
  const primary = { sortOrder: 0, providerUserId: "provider", occupiedStartsAt: startsAt.toISOString(), occupiedEndsAt: at("15:30").toISOString() }
  function sequence(addOnProvider, endsAt) {
    return { startsAt: startsAt.toISOString(), endsAt, items: [primary, {
      sortOrder: 1, providerUserId: addOnProvider, occupiedStartsAt: primary.occupiedEndsAt, occupiedEndsAt: endsAt,
    }] }
  }
  const wrongDuration = sequence("long-add-on-provider", at("16:15").toISOString())
  const fitting = sequence("short-add-on-provider", windowEnd)
  const wrongVenue = { ...fitting, fixedLocationId: "other-venue" }
  const source = await readFile(new URL("../lib/booking-waitlist-openings.ts", import.meta.url), "utf8")
  let options = [wrongDuration, wrongVenue, fitting]
  const { queryStaffWaitlistOpening } = createCompiledModuleLoader(import.meta.url)(source, "lib/booking-waitlist-openings.ts", {
    "server-only": {}, "@/lib/auth-security": {}, "@/lib/calendar": {}, "@/lib/fixed-practice-locations": {},
    "@/lib/booking-policy": {}, "@/lib/booking-waitlist-category-ranking": {}, "@/lib/booking-waitlist": {
      appointmentMatchesWaitlistRequirements, waitlistLocationId,
    },
    "@/lib/booking-waitlist-sms": {}, "@/lib/booking-waitlist-guest-proof": {}, "@/lib/practice-scheduling-access": {},
    "@/lib/practice-payments/booking-prepayment": { requiresOnlineBookingPayment: () => false },
    "@/lib/practice-payments/pilot-access": { appointmentPilotBookingAccess: async () => "public" },
    "@/lib/public-booking-picker": {}, "./booking-waitlist-reservations": { reservationsForWaitlistOption },
    "@/lib/public-booking-sequences": { publicBookingSequenceOptions: async ({ release, maxOptions }) => ({
      practice, options: options.filter(release.matches).slice(0, maxOptions), policy: {},
    }) },
  })

  assert.equal((await queryStaffWaitlistOpening({}, entry, "provider", startsAt, now))?.option, fitting)
  options = [wrongDuration, wrongVenue]
  assert.equal(await queryStaffWaitlistOpening({}, entry, "provider", startsAt, now), null)
})

test("timed matching preserves the released or previously held capacity footprint", async (t) => {
  const startsAt = at("15:00")
  const endsAt = at("15:30")
  const held = [{ sortOrder: 0, ownerUserId: "original-provider", startsAt, endsAt, resourceIds: ["original-room"] }]
  const noticeOption = {
    startsAt: startsAt.toISOString(), endsAt: endsAt.toISOString(), fixedLocationId: "original-venue",
    items: [{ serviceVariantId: "eligible-variant", sortOrder: 0, providerUserId: "original-provider",
      occupiedStartsAt: startsAt.toISOString(), occupiedEndsAt: endsAt.toISOString(), resourceIds: ["original-room"] }],
  }
  const otherOpenings = [
    { ...noticeOption, startsAt: at("15:15").toISOString() },
    { ...noticeOption, fixedLocationId: "other-venue" },
    { ...noticeOption, items: [{ ...noticeOption.items[0], providerUserId: "other-provider" }] },
    { ...noticeOption, items: [{ ...noticeOption.items[0], occupiedEndsAt: at("15:45").toISOString() }] },
    { ...noticeOption, items: [{ ...noticeOption.items[0], resourceIds: ["other-room"] }] },
  ]
  const source = await readFile(new URL("../lib/booking-waitlist-openings.ts", import.meta.url), "utf8")
  const load = createCompiledModuleLoader(import.meta.url)
  let candidates = otherOpenings
  let activeOffers = []
  const { matchWaitlistCancellationRelease } = load(source, "lib/booking-waitlist-openings.ts", {
    "server-only": {}, "@/lib/auth-security": { normalizeEmail: (value) => value }, "@/lib/calendar": calendar,
    "@/lib/fixed-practice-locations": { availabilityInTimeZone },
    "@/lib/booking-policy": { normalizeBookingPolicy, waitlistReleaseMode }, "@/lib/booking-waitlist-category-ranking": {},
    "@/lib/booking-waitlist": {
      appointmentMatchesWaitlistRequirements: () => true, openWaitlistEntryWhere: () => ({}),
      waitlistHasServiceSelection: {}, waitlistLocationChoices: () => ["original-venue", "other-venue"], waitlistLocationId,
    },
    "@/lib/booking-waitlist-sms": {}, "@/lib/booking-waitlist-guest-proof": {},
    "@/lib/practice-scheduling-access": { hasPracticeClientScheduling: async () => true },
    "@/lib/practice-payments/booking-prepayment": { requiresOnlineBookingPayment: () => false },
    "@/lib/practice-payments/pilot-access": { appointmentPilotBookingAccess: async () => "public" },
    "@/lib/public-booking-picker": { sequenceOptionKey: () => "synthetic-option" },
    "./booking-waitlist-reservations": { reservationsForWaitlistOption, sameWaitlistReservations, heldWaitlistResources },
    "@/lib/public-booking-sequences": { publicBookingSequenceOptions: async ({ release }) => ({
      practice: { id: "practice" }, options: candidates.filter(release.matches),
    }) },
    "@/lib/waitlist-timed-occupancy.js": { activeWaitlistTimedOfferWhere: () => ({}) },
  })
  const db = {
    practice: { findUnique: async () => ({ id: "practice", publicLocationLabel: null,
      fixedLocations: [{ id: "original-venue" }, { id: "other-venue" }], bookingPolicy: { waitlistTimedOffers: true },
      memberships: [{ userId: "original-provider" }, { userId: "other-provider" }] }) },
    bookingWaitlistEntry: { findMany: async () => [{ id: "entry", practiceId: "practice", practiceClientId: "client",
      practiceClient: { userId: null, email: "recipient@example.invalid" }, primaryServiceVariantId: "eligible-variant",
      addOnServiceVariantIds: [], emailNotices: true }] },
    serviceVariant: { findMany: async () => [{ id: "eligible-variant", priceCents: 2500, currency: "USD" }] },
    bookingWaitlistOpeningNotice: {
      findMany: async () => [{ recipientEmail: "prior-recipient@example.invalid", timedOffer: null }],
      findFirst: async () => ({ startsAt, providerUserId: "original-provider", fixedLocationId: "original-venue",
        primaryServiceVariantId: "more-expensive-variant", timedOffer: { reservations: held } }),
    },
    bookingWaitlistTimedOffer: { findMany: async () => activeOffers },
  }
  const release = { id: "release", practiceId: "practice", createdAt: now, currentOfferNoticeId: "prior-notice",
    reservations: [{ practiceId: "practice", ownerUserId: "original-provider", practiceClientId: "cancelled-client",
      startsAt: startsAt.toISOString(), endsAt: at("16:00").toISOString(), resourceBookings: [] }] }
  await t.test("advancement accepts a different variant only on the prior exact footprint", async () => {
    assert.deepEqual((await matchWaitlistCancellationRelease(db, release, now)).timedCandidates, [])
    candidates = [...otherOpenings, noticeOption]
    const matches = (await matchWaitlistCancellationRelease(db, release, now)).timedCandidates
    assert.deepEqual(matches.map(({ notice, reservations }) => [notice.primaryServiceVariantId, reservations]), [["eligible-variant", held]])

    // A disjoint active offer is temporary. Reservation decides whether it still blocks this recipient.
    activeOffers = [{ recipientUserId: null, notice: { recipientEmail: "recipient@example.invalid" } }]
    assert.equal((await matchWaitlistCancellationRelease(db, release, now)).timedCandidates.length, 1)
  })

  await t.test("a later same-day opening needs released capacity and its deadline precedes prep", async () => {
    activeOffers = []
    const expiresAt = at("14:10")
    const initialRelease = { ...release, expiresAt, currentOfferNoticeId: null,
      reservations: [{ ...release.reservations[0], startsAt: at("14:05").toISOString(), endsAt: expiresAt.toISOString() }] }
    candidates = [noticeOption]
    assert.deepEqual((await matchWaitlistCancellationRelease(db, initialRelease, now)).timedCandidates, [])

    const prepStartsAt = at("14:08")
    candidates = [{ ...noticeOption, startsAt: at("14:12").toISOString(),
      items: [{ ...noticeOption.items[0], occupiedStartsAt: prepStartsAt.toISOString() }] }]
    const [candidate] = (await matchWaitlistCancellationRelease(db, initialRelease, now)).timedCandidates
    assert.ok(candidate.notice.startsAt > expiresAt)
    const deadline = waitlistTimedOfferDeadline({ now, startsAt: candidate.notice.startsAt,
      occupiedStart: candidate.reservations[0].startsAt, offerMinutes: 30, noticeMinutes: 0, paid: false })
    assert.deepEqual(deadline, prepStartsAt)
    assert.ok(deadline < expiresAt)
  })

  await t.test("working-hours extensions respect the venue arrival grid and the occupied interval", async () => {
    const date = "2026-12-05"
    const iso = (time) => `${date}T${time}:00.000Z`
    const makeOption = (prep, start, end) => ({
      ...noticeOption, startsAt: iso(start), endsAt: iso(end),
      items: [{ ...noticeOption.items[0], startsAt: iso(start), occupiedStartsAt: iso(prep), occupiedEndsAt: iso(end) }],
    })
    // The venue opens at 09:05. The previously valid first slot is off the
    // provider's old 09:00 grid; the later slot needs the extended hours.
    candidates = [makeOption("09:05", "09:05", "09:35"), makeOption("09:45", "09:50", "10:20")]
    const edited = { ...release, currentOfferNoticeId: null, reservations: [{
      ...release.reservations[0], startsAt: iso("00:00"), endsAt: "2026-12-06T00:00:00.000Z",
      previousHours: { date, timeZone: "UTC", intervals: [{ startMinute: 9 * 60, endMinute: 10 * 60 }] },
    }] }
    const matches = () => matchWaitlistCancellationRelease(db, edited, now)
    assert.deepEqual((await matches()).timedCandidates.map(({ notice }) => notice.startsAt.toISOString()), [iso("09:50")])

    // Without a venue, an edit really can introduce a new provider grid.
    candidates = [{ ...candidates[0], fixedLocationId: undefined }]
    assert.deepEqual((await matches()).timedCandidates.map(({ notice }) => notice.startsAt.toISOString()), [iso("09:05")])
  })
})

test("a definitive no-attempt after switching to staff-only frees only the unused automatic hold", async (t) => {
  const load = createCompiledModuleLoader(import.meta.url)
  const [policySource, deliverySource] = await Promise.all([
    readFile(new URL("../lib/booking-waitlist-release-policy.ts", import.meta.url), "utf8"),
    readFile(new URL("../lib/booking-waitlist-notice-delivery.ts", import.meta.url), "utf8"),
  ])
  const policy = load(policySource, "lib/booking-waitlist-release-policy.ts", {
    "server-only": {}, "@/lib/booking-policy": { waitlistReleaseMode },
  })
  const cases = [
    { name: "unused automatic email", channel: "email", retire: true },
    { name: "unused automatic SMS", channel: "sms", retire: true },
    { name: "ambiguous email", channel: "email", attempted: true },
    { name: "delivered SMS", channel: "sms", attempted: true, delivered: true },
    { name: "email with another attempted channel", channel: "email", otherAttempt: true },
    { name: "claimed hold", channel: "email", claimed: true },
    { name: "manual hold", channel: "sms", manual: true },
    { name: "email while timed mode remains enabled", channel: "email", keepTimed: true },
  ]
  for (const scenario of cases) {
    await t.test(scenario.name, async () => {
      let staffOnly = false
      let practiceLocked = false
      const transportEntries = []
      const attemptedAt = scenario.channel === "email" ? "deliveryAttemptedAt" : "smsDeliveryAttemptedAt"
      const deliveredAt = scenario.channel === "email" ? "deliveredAt" : "smsDeliveredAt"
      const releaseEventId = scenario.manual ? "staff-waitlist:release" : "release"
      let notice = {
        id: "notice", entryId: "entry", releaseEventId, recipientEmail: "guest@example.invalid",
        emailSelected: scenario.channel === "email", recipientSmsPhone: scenario.channel === "sms" ? "+12125550123" : null,
        entry: { practiceId: "practice", practiceClient: { userId: null } },
        timedOffer: { expiresAt: at("15:30"), claimedAt: null },
        deliveryAttemptedAt: null, deliveredAt: null, smsDeliveryAttemptedAt: scenario.otherAttempt ? now : null,
        smsDeliveredAt: null, claimedBookingGroupId: null, withdrawnAt: null, deliveryRetryAt: null,
      }
      const eligibleForDelivery = () => notice && !notice.claimedBookingGroupId && (!staffOnly || scenario.manual)
        && ((notice.emailSelected && !notice.deliveryAttemptedAt) || (notice.recipientSmsPhone && !notice.smsDeliveryAttemptedAt))
      const db = {
        $queryRaw: async (strings) => {
          if (strings[0].includes('"Practice"')) practiceLocked = true
        },
        bookingPolicy: { findUnique: async () => ({ waitlistStaffOnly: staffOnly, waitlistTimedOffers: true }) },
        bookingWaitlistCancellationRelease: { updateMany: async () => ({ count: 1 }) },
        bookingWaitlistOpeningNotice: {
          findMany: async () => eligibleForDelivery() ? [{ id: notice.id }] : [],
          updateMany: async ({ data }) => {
            if (!notice || (data.deliveryRetryAt && !Object.hasOwn(data, attemptedAt) && !eligibleForDelivery())) return { count: 0 }
            if (data[attemptedAt] === null) {
              assert.ok(data.deliveryRetryAt > new Date(), "the same write clears the attempt and defers its retry")
            }
            if (!scenario.manual && Object.hasOwn(data, attemptedAt)) assert.ok(practiceLocked)
            Object.assign(notice, data)
            return { count: 1 }
          },
          update: async ({ data }) => { Object.assign(notice, data) },
          deleteMany: async ({ where }) => {
            assert.ok(practiceLocked)
            if (!notice || notice.releaseEventId.startsWith(where.NOT.releaseEventId.startsWith)
              || (where.id && where.id !== notice.id)
              || ((where.timedOffer || where.OR) && notice.timedOffer.claimedAt)
              || ["deliveryAttemptedAt", "deliveredAt", "smsDeliveryAttemptedAt", "smsDeliveredAt", "claimedBookingGroupId", "withdrawnAt"]
                .some((field) => where[field] === null && notice[field] !== null)) return { count: 0 }
            notice = null
            return { count: 1 }
          },
        },
        $transaction: async (run) => {
          try {
            return await run(db)
          } finally {
            practiceLocked = false
          }
        },
      }
      const simulateTransport = async () => {
        transportEntries.push({ practiceLocked, attempted: Boolean(notice[attemptedAt]) })
        if (!scenario.keepTimed) {
          await db.$transaction(async (tx) => {
            await policy.lockWaitlistReleaseMode(tx, "practice")
            if (!scenario.manual) assert.deepEqual(await tx.bookingPolicy.findUnique(), {
              waitlistStaffOnly: false, waitlistTimedOffers: true,
            })
            staffOnly = true
            await policy.retireAutomaticWaitlistReleases(tx, "practice")
          })
          assert.ok(notice, "the in-flight attempt is conservatively kept at the switch")
        }
        if (scenario.claimed) {
          notice.claimedBookingGroupId = "booking"
          notice.timedOffer.claimedAt = now
        }
      }
      const { deliverWaitlistOpeningNotices } = load(deliverySource, "lib/booking-waitlist-notice-delivery.ts", {
        "server-only": {}, "@/lib/auth-env": { getSiteUrl: () => "http://127.0.0.1:3000" },
        "@/lib/auth-mail": { sendWaitlistOpeningEmail: async () => {
          await simulateTransport()
          return scenario.attempted ? { delivered: false } : { delivered: false, notAttempted: true }
        } },
        "@/lib/booking-waitlist-message-leave": { waitlistMessageLeaveUrl: () => "http://127.0.0.1:3000/leave" },
        "@/lib/booking-waitlist-openings": {
          readCurrentWaitlistOpening: async () => notice, resolveWaitlistOpening: async () => true, waitlistOpeningPath: () => "/opening",
        },
        "@/lib/booking-waitlist-release-policy": policy,
        "@/lib/booking-waitlist-sms": {
          hasWaitlistSmsDelivery: () => true, acceptsWaitlistSmsNumber: () => true,
          sendWaitlistOpeningSms: async () => {
            await simulateTransport()
            return scenario.delivered ? "DELIVERED" : "NOT_ATTEMPTED"
          },
        },
        "@/lib/prisma": { prisma: db },
        "@/lib/waitlist-timed-occupancy.js": { activeWaitlistTimedOfferWhere: () => ({}), openWaitlistEntryWhere: () => ({}) },
      })
      await deliverWaitlistOpeningNotices([releaseEventId])
      assert.deepEqual(transportEntries, [{ practiceLocked: false, attempted: true }])
      assert.equal(staffOnly, !scenario.keepTimed)
      if (scenario.retire) {
        assert.equal(notice, null, "the unused notice and its cascading timed reservation are removed")
        staffOnly = false
        await deliverWaitlistOpeningNotices([releaseEventId])
        assert.equal(transportEntries.length, 1, "switching back cannot retry retired automation")
      } else {
        assert.ok(notice)
        assert.equal(Boolean(notice[attemptedAt]), Boolean(scenario.attempted))
        assert.equal(Boolean(notice[deliveredAt]), Boolean(scenario.delivered))
        if (scenario.keepTimed) assert.ok(notice.deliveryRetryAt, "ordinary no-attempts retain retry eligibility")
      }
    })
  }
})
