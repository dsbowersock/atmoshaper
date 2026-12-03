import assert from "node:assert/strict"
import { test } from "node:test"
import {
  clientBookingActions,
  createClientBookingToken,
  verifyClientBookingToken,
} from "../lib/client-booking-access.ts"

const startsAt = new Date("2027-01-02T16:00:00Z")
const occupiedFrom = new Date("2027-01-02T15:45:00Z")
const now = new Date("2027-01-01T16:00:00Z")
const slot = { startsAt, occupiedFrom, status: "CONFIRMED", clientConfirmed: false }
const booking = { id: "appointment-1", practiceId: "practice-1", practiceClientId: "client-1" }

test("a guest capability grants access to one booking and expires at its deadline", () => {
  const secret = "synthetic-test-secret"
  const token = createClientBookingToken(booking, startsAt, secret)
  assert.equal(verifyClientBookingToken(token, booking, secret, now), true)
  assert.equal(verifyClientBookingToken(token, { ...booking, id: "appointment-2" }, secret, now), false)
  assert.equal(verifyClientBookingToken(token, { ...booking, practiceId: "practice-2" }, secret, now), false)
  assert.equal(verifyClientBookingToken(token, { ...booking, practiceClientId: "client-2" }, secret, now), false)
  assert.equal(verifyClientBookingToken(token + "x", booking, secret, now), false)
  assert.equal(verifyClientBookingToken(token, booking, secret, startsAt), false)
})

test("clients acknowledge approved visits and respect reserved time and accepted notice", () => {
  const acceptedCardDeadline = clientBookingActions([slot], { now, cancelHours: 24 })
  assert.equal(acceptedCardDeadline.canConfirm, true)
  assert.equal(acceptedCardDeadline.canCancel, true)
  assert.equal(acceptedCardDeadline.cancelBy.toISOString(), "2027-01-01T16:00:00.000Z")
  assert.equal(clientBookingActions([slot], { now: new Date(+now + 1), cancelHours: 24 }).canCancel, false)
  assert.equal(clientBookingActions([slot], { now: occupiedFrom, cancelHours: null }).canCancel, false)
  assert.equal(clientBookingActions([slot], { now: startsAt, cancelHours: null }).canConfirm, false)
  assert.equal(clientBookingActions([{ ...slot, status: "REQUESTED" }], { now, cancelHours: null }).canConfirm, false)
  assert.equal(clientBookingActions([{ ...slot, status: "REQUESTED" }], { now, cancelHours: null }).canCancel, true)
  assert.equal(clientBookingActions([{ ...slot, clientConfirmed: true }], { now, cancelHours: null }).canConfirm, false)
})

test("revoked card terms on one item leave a second item's notice in effect", () => {
  const secondSlot = { ...slot, startsAt: new Date("2027-01-02T17:00:00Z") }
  const actions = clientBookingActions([{ ...slot, cardNoticeApplies: false }, secondSlot], {
    now: new Date("2027-01-01T17:00:01Z"), cancelHours: 24,
  })
  assert.equal(actions.cancelBy.toISOString(), "2027-01-01T17:00:00.000Z")
  assert.equal(actions.canCancel, false)
})
