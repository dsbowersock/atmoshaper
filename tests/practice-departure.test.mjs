import assert from "node:assert/strict"
import { readFile } from "node:fs/promises"
import test from "node:test"
import { createCompiledModuleLoader } from "./helpers/compiled-module.mjs"
import * as policy from "../lib/practice-departure-policy.ts"
import * as capability from "../lib/practice-departure-capability.ts"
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

const departureSource = await readFile(new URL("../lib/practice-departures.ts", import.meta.url), "utf8")
const load = createCompiledModuleLoader(import.meta.url)
const { managePracticeDepartureMember, readGuestDepartureNotice, updatePracticeAppointmentHandoff } = load(departureSource, "lib/practice-departures.ts", {
  "./practice-departure-policy": policy,
  "./practice-departure-capability": capability,
  "./practitioner-calendar-lock": { lockPractitionerCalendar: async (tx, ids) => tx.revisionWrites.push(...ids) },
})

test("an outsider or unknown member cannot cause a calendar revision write", async () => {
  const db = {
    revisionWrites: [],
    practice: { findFirst: async ({ where }) => where.memberships.some.userId === "owner" ? {} : null },
    practiceMembership: { findUnique: async ({ where }) => where.practiceId_userId.userId === "provider" ? { role: "THERAPIST" } : null },
  }
  const input = { practiceId: "practice", memberId: "provider", operation: "remove" }
  assert.equal((await managePracticeDepartureMember(db, { ...input, actorId: "outsider" })).status, "member-denied")
  assert.equal((await managePracticeDepartureMember(db, { ...input, memberId: "unknown", actorId: "owner" })).status, "member-unavailable")
  assert.deepEqual(db.revisionWrites, [])
})

const mailSource = await readFile(new URL("../lib/practice-departure-mail.ts", import.meta.url), "utf8")
const { deliverPracticeDepartureNotice } = load(mailSource, "lib/practice-departure-mail.ts", {
  "server-only": {}, "@/lib/auth-env": {}, "@/lib/auth-mail": {}, "@/lib/prisma": {},
  "@/lib/practice-departure-capability": capability,
})

test("a proven pre-dispatch failure leaves a guest notice retryable, while an ambiguous delivery does not", async () => {
  const notice = { id: "cdummy1234567890abcdefghi", revision: 1, createdAt: new Date(), emailAttemptedAt: null,
    emailDeliveredAt: null, departure: { revision: 1, clientUserId: null, clientEmail: "guest@example.test" } }
  const db = { practiceAppointmentDepartureNotice: {
    findUnique: async () => notice,
    updateMany: async ({ where, data }) => {
      if (where.emailAttemptedAt !== notice.emailAttemptedAt) return { count: 0 }
      Object.assign(notice, data)
      return { count: 1 }
    },
    update: async ({ data }) => Object.assign(notice, data),
  } }
  const options = { secret: "synthetic-notice-test-secret", origin: new URL("https://example.test") }
  assert.equal(await deliverPracticeDepartureNotice(db, notice.id, { ...options, send: async () => "not-attempted" }), false)
  assert.equal(notice.emailAttemptedAt, null)
  assert.equal(await deliverPracticeDepartureNotice(db, notice.id, { ...options, send: async () => false }), false)
  assert.ok(notice.emailAttemptedAt instanceof Date)
  let sent = false
  assert.equal(await deliverPracticeDepartureNotice(db, notice.id, { ...options, send: async () => { sent = true; return true } }), false)
  assert.equal(sent, false)
})

test("an unexpired consumed guest notice shows a limited receipt even after another revision", async () => {
  const secret = "synthetic-notice-test-secret"
  const now = new Date("2031-01-01T12:00Z")
  const notice = {
    id: "cdummy1234567890abcdefghi", revision: 2, createdAt: now, guestConfirmedAt: now,
    departure: { clientUserId: null, revision: 4 },
  }
  const token = departureAccessToken(notice.id, notice.revision, notice.createdAt, secret)
  const db = { practiceAppointmentDepartureNotice: { findUnique: async () => notice } }
  assert.deepEqual(await readGuestDepartureNotice(db, token, secret, now), { kind: "confirmation" })
  assert.equal(await readGuestDepartureNotice(db, token, "other-secret", now), null)
  assert.equal(await readGuestDepartureNotice(db, token, secret, new Date("2031-01-08T12:00Z")), null)
  notice.guestConfirmedAt = null
  assert.equal(await readGuestDepartureNotice(db, token, secret, now), null)
})

test("only the current destination practitioner can approve a transferred request", async () => {
  const now = new Date("2031-01-01T12:00Z")
  const handoff = { id: "handoff", practitionerId: "provider", independentPracticeId: "independent", state: "TRANSFERRED",
    revision: 2, originalStartsAt: original.startsAt, appointment: {
      id: "appointment", eventId: "event", practiceId: "source", therapistId: "provider", status: "REQUESTED", bookingOwnership: "PRACTITIONER",
      event: { status: "REQUESTED" },
    } }
  const statuses = []
  const db = {
    revisionWrites: [],
    $queryRaw: async () => [],
    practice: { findFirst: async () => ({ id: "independent" }) },
    practiceAppointmentDeparture: {
      findUnique: async () => handoff,
      update: async ({ data }) => { Object.assign(handoff, data); return { notices: [{ id: "approval-notice" }] } },
    },
    calendarEvent: { update: async ({ data }) => statuses.push(data.status) },
    appointment: { update: async ({ data }) => statuses.push(data.status) },
  }
  const input = { id: handoff.id, revision: 2, operation: "approve", practiceId: "independent",
    actor: { id: "provider", email: null, emailVerified: false } }
  assert.equal((await updatePracticeAppointmentHandoff(db, { ...input, practiceId: "source" }, now)).status, "handoff-unavailable")
  assert.equal((await updatePracticeAppointmentHandoff(db, { ...input, actor: { ...input.actor, id: "outsider" } }, now)).status, "handoff-unavailable")
  assert.deepEqual(db.revisionWrites, [])
  assert.deepEqual(await updatePracticeAppointmentHandoff(db, input, now), {
    status: "appointment-approved", noticeIds: ["approval-notice"], calendarEventId: undefined,
  })
  assert.deepEqual(statuses, ["CONFIRMED", "CONFIRMED"])
  assert.equal(handoff.state, "TRANSFERRED")
  assert.equal(handoff.revision, 3)
})

test("a known original venue keeps the handoff pending until the destination provides its own location", async () => {
  const now = new Date("2031-01-01T12:00Z")
  const handoff = { id: "handoff", practitionerId: "provider", independentPracticeId: null, state: "PENDING_SETUP",
    revision: 1, originalStartsAt: original.startsAt, originalEndsAt: original.endsAt, originalLocation: original.location,
    originalMerchantPracticeId: original.merchantPracticeId, originalMerchantLabel: original.merchantLabel,
    appointment: { practiceId: "source", therapistId: "provider", status: "REQUESTED", bookingOwnership: "PRACTITIONER" },
  }
  const destination = { id: "independent", name: "Independent practice", publicLocationLabel: null }
  const db = {
    revisionWrites: [], $queryRaw: async () => [], practice: { findFirst: async () => destination },
    practiceAppointmentDeparture: {
      findUnique: async () => handoff,
      update: async ({ data }) => { Object.assign(handoff, data); return { notices: [{ id: "replacement-notice" }] } },
    },
  }
  const input = { id: handoff.id, revision: 1, operation: "claim", actor: { id: "provider", email: null, emailVerified: false } }
  await assert.rejects(() => updatePracticeAppointmentHandoff(db, input, now), /handoff-needs-setup/)
  assert.equal(handoff.state, "PENDING_SETUP")
  assert.equal(handoff.revision, 1)

  destination.publicLocationLabel = "Room 2"
  assert.equal((await updatePracticeAppointmentHandoff(db, input, now)).status, "AWAITING_CLIENT")
  assert.equal(handoff.proposedLocation, "Room 2")
})
