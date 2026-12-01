import assert from "node:assert/strict"
import test from "node:test"
import {
  appointmentHandoffState,
  ownsDepartureNotice,
} from "../lib/practice-departure-policy.ts"
import { departureAccessToken, departureNoticeTokenId, validDepartureAccessToken } from "../lib/practice-departure-capability.ts"

const original = {
  startsAt: new Date("2031-01-01T15:00Z"),
  endsAt: new Date("2031-01-01T16:00Z"),
  location: "Room 1",
  merchantPracticeId: "practice",
  merchantLabel: "Original Studio",
}

test("a departed member's booking follows its recorded owner and changed terms require client approval", () => {
  assert.equal(appointmentHandoffState("PRACTICE", original, original), "OWNER_RESOLUTION")
  assert.equal(appointmentHandoffState("PRACTITIONER", original, null), "PENDING_SETUP")
  assert.equal(appointmentHandoffState("PRACTITIONER", original, { ...original }), "TRANSFERRED")
  for (const change of [
    { startsAt: new Date("2031-01-01T15:30Z") },
    { endsAt: new Date("2031-01-01T16:30Z") },
    { location: "Room 2" },
    { merchantPracticeId: "independent" },
    { merchantLabel: "New Business" },
  ]) {
    assert.equal(appointmentHandoffState("PRACTITIONER", original, { ...original, ...change }), "AWAITING_CLIENT")
  }
})

test("a signed-in client or a verified guest email can see the notice; other accounts cannot", () => {
  const booking = { clientUserId: "client", clientEmail: "client@example.test" }
  assert.equal(ownsDepartureNotice(booking, { id: "client", email: null, emailVerified: false }), true)
  assert.equal(ownsDepartureNotice(booking, { id: "other", email: "client@example.test", emailVerified: true }), false)
  const guest = { ...booking, clientUserId: null }
  assert.equal(ownsDepartureNotice(guest, { id: "client", email: "Client@Example.Test", emailVerified: true }), true)
  assert.equal(ownsDepartureNotice(guest, { id: "client", email: "Client@Example.Test", emailVerified: false }), false)
})

test("a guest capability is private to one notice revision and expires", () => {
  const secret = "synthetic-notice-test-secret"
  const notice = { id: "cdummy1234567890abcdefghi", revision: 2, createdAt: new Date("2031-01-01T12:00Z") }
  const nextDay = new Date("2031-01-02T12:00Z")
  const token = departureAccessToken(notice.id, notice.revision, notice.createdAt, secret)
  assert.equal(departureNoticeTokenId(token), notice.id)
  assert.equal(validDepartureAccessToken(token, notice, secret, nextDay), true)
  assert.equal(validDepartureAccessToken(token, { ...notice, revision: 3 }, secret, nextDay), false)
  assert.equal(validDepartureAccessToken(token, notice, "other-secret", nextDay), false)
  assert.equal(validDepartureAccessToken(token, notice, secret, new Date("2031-01-08T12:00Z")), false)
  assert.equal(departureNoticeTokenId(`${token}.`), null)
})
