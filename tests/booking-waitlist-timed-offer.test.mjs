import assert from "node:assert/strict"
import { readFile } from "node:fs/promises"
import test from "node:test"
import { normalizeBookingPolicy, waitlistReleaseMode } from "../lib/booking-policy.js"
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

test("timed advancement matches a different variant only on the prior opening's exact footprint", async () => {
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
  const { matchWaitlistCancellationRelease } = load(source, "lib/booking-waitlist-openings.ts", {
    "server-only": {}, "@/lib/auth-security": { normalizeEmail: (value) => value }, "@/lib/calendar": {},
    "@/lib/booking-policy": { normalizeBookingPolicy, waitlistReleaseMode }, "@/lib/booking-waitlist-category-ranking": {},
    "@/lib/booking-waitlist": {
      appointmentMatchesWaitlistRequirements: () => true, openWaitlistEntryWhere: () => ({}),
      waitlistHasServiceSelection: {}, waitlistLocationChoices: () => ["original-venue", "other-venue"],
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
    bookingWaitlistTimedOffer: { findMany: async () => [] },
  }
  const release = { id: "release", practiceId: "practice", createdAt: now, currentOfferNoticeId: "prior-notice",
    reservations: [{ practiceId: "practice", ownerUserId: "original-provider", practiceClientId: "cancelled-client",
      startsAt: startsAt.toISOString(), endsAt: at("16:00").toISOString(), resourceBookings: [] }] }
  assert.deepEqual((await matchWaitlistCancellationRelease(db, release, now)).timedCandidates, [])
  candidates = [...otherOpenings, noticeOption]
  const matches = (await matchWaitlistCancellationRelease(db, release, now)).timedCandidates
  assert.deepEqual(matches.map(({ notice, reservations }) => [notice.primaryServiceVariantId, reservations]), [["eligible-variant", held]])
})
