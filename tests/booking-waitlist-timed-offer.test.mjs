import assert from "node:assert/strict"
import test from "node:test"
import { normalizeBookingPolicy } from "../lib/booking-policy.js"
import { waitlistTimedOfferDeadline } from "../lib/waitlist-timed-occupancy.js"

const now = new Date("2026-12-04T14:00:00Z")
const at = (time) => new Date(`2026-12-04T${time}:00Z`)

test("new and existing practices retain first-come alerts and a 15-minute timed-offer default", () => {
  const policy = normalizeBookingPolicy({})
  assert.equal(policy.waitlistTimedOffers, false)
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
