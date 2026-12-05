import test from "node:test"
import assert from "node:assert/strict"
import { createClientBookingToken, verifyClientBookingToken } from "../lib/client-booking-access.ts"
import { parseBookingAttendee, attendeeBookingAllowed, createAttendanceToken, verifyAttendanceToken } from "../lib/booking-attendee.ts"

function form(fields) {
  const input = new FormData()
  for (const [name, value] of Object.entries(fields)) input.set(name, value)
  return input
}

test("a purchaser supplies only the applicable attendee information and contact permission", () => {
  assert.equal(parseBookingAttendee(form({})), null)
  assert.deepEqual(parseBookingAttendee(form({ attendeeKind: "GUEST", attendeeName: " Casey Guest ",
    attendeeEmail: " CASEY@Example.invalid ", attendeePermission: "yes" })),
  { attendeeKind: "GUEST", attendeeName: "Casey Guest", attendeeEmail: "casey@example.invalid" })
  assert.deepEqual(parseBookingAttendee(form({ attendeeKind: "DEPENDENT", attendeeName: "Riley Dependent",
    attendeePermission: "yes" })), { attendeeKind: "DEPENDENT", attendeeName: "Riley Dependent", attendeeEmail: null })
  assert.throws(() => parseBookingAttendee(form({ attendeeKind: "GUEST", attendeeName: "Casey Guest", attendeeEmail: "casey@example.invalid" })))
  assert.throws(() => parseBookingAttendee(form({ attendeeKind: "DEPENDENT", attendeeName: "Riley Dependent",
    attendeeEmail: "child@example.invalid", attendeePermission: "yes" })))
  assert.throws(() => parseBookingAttendee(form({ attendeeKind: "SELF", attendeeName: "Casey Guest" })))
})

test("delegated booking respects purchaser sign-in and practice and provider eligibility", () => {
  const practice = { allowBookingForOthers: true, requireClientAccount: false }
  assert.equal(attendeeBookingAllowed("buyer", practice, [{ requireClientAccount: false }]), true)
  assert.equal(attendeeBookingAllowed(null, practice, []), false)
  assert.equal(attendeeBookingAllowed("buyer", { ...practice, allowBookingForOthers: false }, []), false)
  assert.equal(attendeeBookingAllowed("buyer", { ...practice, requireClientAccount: true }, []), false)
  assert.equal(attendeeBookingAllowed("buyer", practice, [{ requireClientAccount: true }]), false)
})

test("an attendance link is valid only for that attendee and cannot manage the purchaser's booking", () => {
  const now = new Date("2026-12-04T12:00:00Z")
  const endsAt = new Date("2026-12-05T13:00:00Z")
  const secret = "synthetic-booking-secret"
  const owner = { id: "appointment1", practiceId: "practice1", practiceClientId: "buyer1", attendeeEmail: "guest@example.invalid" }
  const attendance = createAttendanceToken(owner, endsAt, secret)
  assert.equal(verifyAttendanceToken(attendance, owner, secret, now), true)
  assert.equal(verifyAttendanceToken(attendance, { ...owner, attendeeEmail: "different@example.invalid" }, secret, now), false)
  assert.equal(verifyAttendanceToken(attendance, { ...owner, practiceId: "practice2" }, secret, now), false)
  assert.equal(verifyAttendanceToken(attendance, owner, secret, endsAt), false)
  assert.equal(verifyClientBookingToken(attendance, owner, secret, now), false)
  assert.equal(verifyAttendanceToken(createClientBookingToken(owner, endsAt, secret), owner, secret, now), false)
  assert.equal(verifyAttendanceToken(attendance, { ...owner, attendeeEmail: null }, secret, now), false)
})

test("replacing a couples guest supersedes earlier attendance links even if the inbox comes back", () => {
  const now = new Date("2026-12-04T12:00:00Z")
  const endsAt = new Date("2026-12-05T13:00:00Z")
  const secret = "synthetic-booking-secret"
  const original = { id: "appointment1", practiceId: "practice1", practiceClientId: "buyer1", attendeeEmail: "guest@example.invalid" }
  const revised = { ...original, attendeeRevision: new Date("2026-12-04T10:00:00Z") }
  // Captured on the unversioned #198 implementation.
  const issued = "appointment1.1796475600000.54p-t5q3RWy59tHcTVZCSJkTmPxGXO4cyev_Dan5IlA"
  assert.equal(verifyAttendanceToken(issued, { ...original, attendeeRevision: null }, secret, now), true)
  assert.equal(verifyAttendanceToken(issued, revised, secret, now), false)
  const updated = createAttendanceToken(revised, endsAt, secret)
  assert.equal(verifyAttendanceToken(updated, revised, secret, now), true)
  assert.equal(verifyAttendanceToken(updated, { ...revised, attendeeRevision: new Date("2026-12-04T11:00:00Z") }, secret, now), false)
})
