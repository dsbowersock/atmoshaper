import * as calendarPracticeNavigation from "../lib/calendar-practice-navigation.ts"
import * as bookingPrepayment from "../lib/practice-payments/booking-prepayment.js"
import * as calendarPermissions from "../lib/calendar-location-permissions.js"
import * as fixedPracticeLocations from "../lib/fixed-practice-locations.ts"
import assert from "node:assert/strict"
import { readFile } from "node:fs/promises"
import test from "node:test"
import { createAppointmentPilotModuleLoader, withAppointmentPilot } from "./helpers/appointment-pilot.mjs"
import * as bookingPolicy from "../lib/booking-policy.js"
import { bookingClientIsEligible } from "../lib/booking-client-eligibility.ts"
import * as waitlistCategoryRanking from "../lib/booking-waitlist-category-ranking.ts"
import * as flows from "../lib/calendar-flows.js"
import * as policy from "../lib/practice-departure-policy.ts"
import * as capability from "../lib/practice-departure-capability.ts"
import * as publicBookingUrl from "../lib/public-booking-url.js"
import {
  appointmentHandoffState,
  ownsDepartureNotice,
} from "../lib/practice-departure-policy.ts"
import { departureAccessToken, departureNoticeTokenId, validDepartureAccessToken } from "../lib/practice-departure-capability.ts"
import { endSponsorshipOnDeparture } from "../lib/supporter-sponsorship/renewal.ts"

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
const load = createAppointmentPilotModuleLoader(import.meta.url)
const departures = load(departureSource, "lib/practice-departures.ts", {
  "./practice-departure-policy": policy,
  "./membership.js": {},
  "./practice-scheduling-access": {},
  "./practice-payments/booking-prepayment-service": { releasePractitionerPrepaymentHolds: async () => {} },
  "./practice-departure-capability": capability,
  "./practitioner-calendar-lock": { lockPractitionerCalendar: async (tx, ids) => tx.revisionWrites.push(...ids) },
  "./supporter-sponsorship/renewal": { endSponsorshipOnDeparture },
  "./supporter-sponsorship/lapse-evidence": {},
})
const { managePracticeDepartureMember, readGuestDepartureNotice, updatePracticeAppointmentHandoff } = departures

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

test("an unexpired consumed guest notice shows only the accepted terms after cancellation", async () => {
  const secret = "synthetic-notice-test-secret"
  const now = new Date("2031-01-01T12:00Z")
  const notice = {
    id: "cdummy1234567890abcdefghi", revision: 2, createdAt: now, guestConfirmedAt: now,
    departure: { clientUserId: null, revision: 4, state: "CANCELLED", appointment: { status: "CANCELLED" },
      proposedStartsAt: original.startsAt, proposedEndsAt: original.endsAt, proposedLocation: "Room 2",
      proposedMerchantLabel: "Independent practice", proposedMerchantPracticeId: "private-id", clientEmail: "guest@example.test" },
  }
  const token = departureAccessToken(notice.id, notice.revision, notice.createdAt, secret)
  const db = { practiceAppointmentDepartureNotice: { findUnique: async () => notice } }
  assert.deepEqual(await readGuestDepartureNotice(db, token, secret, now), {
    kind: "confirmation", cancelled: true, terms: {
      startsAt: original.startsAt, endsAt: original.endsAt, location: "Room 2", merchantLabel: "Independent practice",
    },
  })
  assert.equal(await readGuestDepartureNotice(db, token, "other-secret", now), null)
  assert.equal(await readGuestDepartureNotice(db, token, secret, new Date("2031-01-08T12:00Z")), null)
  notice.guestConfirmedAt = null
  assert.equal(await readGuestDepartureNotice(db, token, secret, now), null)
})

const operatorActionSources = await Promise.all(["access", "booking", "events"].map((name) => (
  readFile(new URL(`../app/calendar/actions/${name}.ts`, import.meta.url), "utf8")
)))
const waitlistReleasePolicyPath = "lib/booking-waitlist-release-policy.ts"
const waitlistReleasePolicySource = await readFile(new URL(`../${waitlistReleasePolicyPath}`, import.meta.url), "utf8")
const waitlistReleasePolicy = load(waitlistReleasePolicySource, waitlistReleasePolicyPath, {
  "server-only": {}, "@/lib/booking-policy": bookingPolicy,
})

/** Expose the preflight snapshot and the later locked view at the real action boundary. */
function revokedOperatorFixture({
  role = "STAFF", currentRole = null, targetRole = "THERAPIST", therapistCount = 1,
  calendarAccessOverride, replacement = null, fixedLocationId = null, venue = null, linkedAppointment = null,
  publicRequest,
} = {}) {
  const writes = []
  const locks = []
  const variant = { id: "variant", updatedAt: new Date(0), clientVisible: true,
    serviceType: { updatedAt: new Date(0), clientVisible: true, publicEntryAction: publicRequest?.entryAction, bookingRole: "PRIMARY" } }
  const lockedVariant = { ...variant, serviceType: { ...variant.serviceType, bookingRole: publicRequest?.bookingRole ?? "PRIMARY" } }
  class CalendarReservationConflictError extends Error {}
  class OutsideProviderAvailabilityError extends Error {}
  const practice = { id: "practice", slug: "practice", timezone: "UTC" }
  const practiceDelegate = { findUnique: async () => practice, findFirst: async () => null,
    update: async ({ data }) => { writes.push(data) } }
  const practiceFixedLocation = { findFirst: async () => venue }
  const tx = {
    $queryRaw: async (sql, practiceId) => {
      if (sql.join("").includes('FROM "Practice"')) locks.push("practice")
      if (sql.join("").includes('FROM "BookingPolicy"')) {
        if (publicRequest) {
          assert.equal(practiceId, practice.id)
          assert.match(sql.join(""), /FOR SHARE/)
        }
        locks.push("booking policy")
        return [{ approvalMode: publicRequest?.approvalMode, clientEligibility: publicRequest?.clientEligibility }]
      }
      return [{ id: practice.id }]
    },
    practice: practiceDelegate,
    practiceFixedLocation,
    serviceVariant: { findUniqueOrThrow: async ({ where }) => {
      assert.equal(where.id, lockedVariant.id)
      assert.ok(locks.includes("service catalog"))
      return { serviceType: { cancellationPolicy: publicRequest?.cancellationPolicy } }
    } },
    user: { findUnique: async ({ where }) => {
      assert.equal(where.id, "actor")
      return { email: "client@example.invalid", emailVerified: null }
    } },
    appointment: { findFirst: async ({ where }) => {
      assert.ok(locks.includes("booking policy"))
      assert.equal(where.practiceId, practice.id)
      assert.deepEqual(where.OR, [{ attendeeKind: null, practiceClient: { userId: "actor" } }])
      assert.deepEqual(where.status, { in: ["CONFIRMED", "COMPLETED"] })
      return publicRequest?.priorVisit ? { id: "prior-visit" } : null
    } },
    bookingReplacement: { findUnique: async () => replacement },
    practiceMembership: {
      findUnique: async () => currentRole && { role: currentRole, calendarAccessOverride },
      findFirst: async () => targetRole && { role: targetRole },
      count: async () => therapistCount,
    },
    calendarEvent: { create: async () => { writes.push("reminder event"); return { id: "event" } } },
    calendarReminder: { create: async () => writes.push("reminder") },
  }
  const db = {
    practice: practiceDelegate,
    practiceFixedLocation,
    appointment: {
      findUnique: async () => linkedAppointment ?? { practiceId: practice.id, status: "REQUESTED", practice, fixedLocationId,
        bookingGroup: { prepayment: { bookingGroupId: "booking" } } },
      findMany: async () => [linkedAppointment],
    },
    practiceMembership: { findUnique: async () => ({ role, calendarAccessOverride }), findFirst: async () => ({ id: "target" }),
      findMany: async () => [], count: async () => 1 },
    user: { findUnique: async () => ({ email: "guest@example.invalid" }) },
    $transaction: (work) => work(tx),
  }
  const deps = { "server-only": {}, "next/navigation": { redirect: () => { throw new Error("redirected") } },
    "@/lib/booking-waitlist-category-ranking": waitlistCategoryRanking,
    "@/lib/practitioner-calendar-lock": { lockPractitionerCalendar: async () => locks.push("providers") },
    "@/lib/calendar-location-permissions": calendarPermissions, "@/lib/prisma": { prisma: db }, "@/lib/calendar-flows": flows }
  const access = load(operatorActionSources[0], "access.ts", { ...deps, "@/auth": { getCurrentSession: async () => ({ user: { id: "actor" } }) } })
  Object.assign(deps, { "./access": access, "./revalidation": { revalidateCalendarRoutes() {} },
    "@/lib/calendar-readiness": { assertCalendarDatabaseReady: async () => true } })
  const booking = load(operatorActionSources[1], "booking.ts", {
    ...deps, "@/lib/booking-policy": bookingPolicy, "@/lib/public-booking-url": publicBookingUrl,
    "@/lib/calendar-practice-navigation": calendarPracticeNavigation,
    "@/lib/booking-waitlist-release-policy": waitlistReleasePolicy,
  })
  const events = load(operatorActionSources[2], "events.ts", { ...deps,
    "@/lib/practice-payments/booking-prepayment": bookingPrepayment,
    "@/lib/booking-waitlist-openings": {}, "@/lib/booking-waitlist-mail": {},
    "@/lib/booking-waitlist-resolution": {}, "@/lib/client-bookings": {},
    "@/lib/class-booking": {},
    "@/lib/class-recurrence": {},
    "@/lib/calendar-sync-conflicts": {},
    "@/lib/practice-scheduling-access": {}, "@/lib/practice-appointment-ownership": {}, "@/lib/auth-security": {},
    "@/lib/practice-payments/booking-prepayment-service": { lockedBookingPaymentMode: async () => null,
      reviewBookingPrepayment: async () => writes.push("prepayment review") },
    "@/lib/practice-payments/stripe-appointment-provider": {},
    "@/lib/booking-policy": {}, "@/lib/booking-client-eligibility": { bookingClientIsEligible },
    "@/lib/calendar": { localDateTimeToUtc: (time) => new Date(time) },
    "@/lib/calendar-sync-service": {}, "@/lib/service-catalog": {
      calculateServiceEndTime: ({ startsAt }) => new Date(+startsAt + 30 * 60_000),
    },
    "./availability": {
      CalendarReservationConflictError, OutsideProviderAvailabilityError,
      lockAppointmentSchedulingRows: async () => { if (linkedAppointment || publicRequest) throw new Error("reservation reached") },
      sweepAppointmentSchedulingPrepayments: async () => locks.push("sweep"),
      lockAppointmentSchedulingBusySources: async () => locks.push("busy sources"),
      assertProviderAvailability: async () => { throw new Error("provider check reached") },
    },
    "./service-catalog": {
      selectedServiceVariantIds: () => [],
      getServiceVariantForScheduling: async () => variant,
      serviceSnapshotForCreate: () => ({}),
      serviceCompositionEndTime: (start) => new Date(+start + 30 * 60_000),
    },
    "@/lib/fixed-practice-locations": fixedPracticeLocations,
    "@/lib/calendar-resource-allocation.js": {},
    "../walk-ins/queue": {},
    "./resource-allocation": { lockServiceResourceCatalog: async () => {
      locks.push("service catalog")
      return [lockedVariant]
    }, staffAppointmentResourceSlots: () => [] },
    "./audit": { writeCalendarAuditAndNotifications: async () => writes.push("notification") },
  })
  return { ...booking, ...events, writes, locks }
}

function legacyAppointmentRequest() {
  const form = new FormData()
  for (const [key, value] of Object.entries({
    practiceId: "practice", therapistId: "provider", serviceVariantId: "variant", startsAt: "2031-01-06T21:30:00Z",
  })) form.set(key, value)
  return form
}

test("the legacy online request checks the locked public entry action and approval mode before reserving", async () => {
  for (const [entryAction, approvalMode, error] of [
    ["CALL", "MANUAL", /does not accept online appointment requests/],
    ["REQUEST", "AUTO_CONFIRM", /does not accept online appointment requests/],
    [undefined, undefined, /reservation reached/],
    ["BOOK", "AUTO_CONFIRM", /reservation reached/],
    ["REQUEST", "MANUAL", /reservation reached/],
  ]) {
    const fixture = revokedOperatorFixture({ publicRequest: { entryAction, approvalMode } })
    await assert.rejects(fixture.requestAppointment(legacyAppointmentRequest()), error)
    assert.deepEqual(fixture.writes, [])
  }
})

test("legacy standalone requests reject a variant whose locked service is an add-on", async () => {
  const fixture = revokedOperatorFixture({ publicRequest: { bookingRole: "ADD_ON" } })
  await assert.rejects(fixture.requestAppointment(legacyAppointmentRequest()), /Choose a primary service before add-ons/)
  assert.deepEqual(fixture.writes, [])
})

test("legacy requests with current cancellation terms hand off to public booking before reserving", async () => {
  for (const [cancellationPolicy, error] of [
    ["  Cancel at least 24 hours before the appointment.", /public booking page.*cancellation terms/],
    [" \n ", /reservation reached/],
  ]) {
    const fixture = revokedOperatorFixture({ publicRequest: { cancellationPolicy } })
    await assert.rejects(fixture.requestAppointment(legacyAppointmentRequest()), error)
    assert.deepEqual(fixture.writes, [])
  }
})

test("legacy requests enforce the current practice's client history rules before reserving", async () => {
  for (const [clientEligibility, priorVisit, error] of [
    ["RETURNING_CLIENTS", false, /Client scheduling is unavailable for this practice/],
    ["RETURNING_CLIENTS", true, /reservation reached/],
    ["NEW_CLIENTS", true, /Client scheduling is unavailable for this practice/],
    ["NEW_CLIENTS", false, /reservation reached/],
    ["ANY_CLIENT", false, /reservation reached/],
  ]) {
    const fixture = revokedOperatorFixture({ publicRequest: { clientEligibility, priorVisit } })
    await assert.rejects(fixture.requestAppointment(legacyAppointmentRequest()), error)
    assert.deepEqual(fixture.writes, [])
  }
})

test("a removed Staff member cannot clear or change the public booking link after preflight", async () => {
  const fixture = revokedOperatorFixture()
  const form = new FormData()
  form.set("practiceId", "practice")
  await assert.rejects(() => fixture.savePublicBookingUrl(form), /do not have access/)
  form.set("publicBookingStateSlug", "ohio")
  form.set("publicBookingSlug", "new-booking-link")
  await assert.rejects(() => fixture.savePublicBookingUrl(form), /do not have access/)
  assert.deepEqual(fixture.writes, [])
})

test("a Therapist can change a public booking link only while they are the sole current provider", async () => {
  const shared = revokedOperatorFixture({ role: "THERAPIST", currentRole: "THERAPIST", therapistCount: 2 })
  const solo = revokedOperatorFixture({ role: "THERAPIST", currentRole: "THERAPIST" })
  const form = new FormData()
  form.set("practiceId", "practice")
  await assert.rejects(() => shared.savePublicBookingUrl(form), /Only owners and staff/)
  await assert.rejects(() => solo.savePublicBookingUrl(form), /redirected/)
  assert.deepEqual(shared.writes, [])
  assert.deepEqual(solo.writes, [{ publicBookingStateSlug: null, publicBookingSlug: null }])
})

test("a reminder is rejected when either the operator or target was removed after preflight", async () => {
  const removedOperator = revokedOperatorFixture()
  const removedTarget = revokedOperatorFixture({ currentRole: "STAFF", targetRole: null })
  const form = new FormData()
  form.set("practiceId", "practice")
  form.set("targetUserId", "target")
  form.set("startsAt", "2031-01-01T12:00:00Z")
  await assert.rejects(() => removedOperator.createReminder(form), /do not have access/)
  await assert.rejects(() => removedTarget.createReminder(form), /Choose a therapist/)
  assert.deepEqual(removedOperator.writes, [])
  assert.deepEqual(removedTarget.writes, [])
})

test("a private paid booking can be approved only by the designated Owner while their role is current", async () => {
  await withAppointmentPilot({ practiceId: "practice", ownerId: "actor", buyerId: "buyer" }, async () => {
    const demoted = revokedOperatorFixture({ role: "OWNER", currentRole: "STAFF" })
    const current = revokedOperatorFixture({ role: "OWNER", currentRole: "OWNER" })
    const form = new FormData()
    form.set("appointmentId", "booking-appointment")
    form.set("status", "CONFIRMED")
    await assert.rejects(() => demoted.updateAppointmentRequestStatus(form), /do not have access/)
    assert.deepEqual(demoted.writes, [])
    await assert.rejects(() => current.updateAppointmentRequestStatus(form), /redirected/)
    assert.deepEqual(current.writes, ["prepayment review"])
  })
})

test("linked request review acquires practice access before sweeping holds and locking busy sources", async () => {
  const linkedAppointment = {
    id: "booking-appointment", practiceId: "practice", therapistId: "provider", status: "REQUESTED",
    fixedLocationId: null, bookingGroupId: "group", eventId: "event", practice: { slug: "practice", timezone: "UTC" },
    event: { resourceBookings: [], startsAt: original.startsAt, endsAt: original.endsAt },
    bookingGroup: { successiveVisitOptionKey: "sequence" },
  }
  const form = new FormData()
  form.set("appointmentId", linkedAppointment.id)
  form.set("status", "CONFIRMED")
  const staff = revokedOperatorFixture({ currentRole: "STAFF", linkedAppointment })
  await assert.rejects(() => staff.updateAppointmentRequestStatus(form), /reservation reached/)
  assert.deepEqual(staff.locks, ["providers", "practice", "sweep", "busy sources"])

  const removed = revokedOperatorFixture({ linkedAppointment })
  await assert.rejects(() => removed.updateAppointmentRequestStatus(form), /do not have access/)
  assert.deepEqual(removed.locks, ["providers", "practice"])
})

test("a manual appointment cannot book past the venue's closing time with a provider override", async () => {
  const venue = { id: "venue", timezone: "America/New_York",
    weeklyHours: [{ dayOfWeek: 1, startMinute: 9 * 60, endMinute: 17 * 60 }] }
  const staff = revokedOperatorFixture({ currentRole: "STAFF", venue })
  const form = new FormData()
  for (const [name, value] of Object.entries({
    practiceId: "practice", therapistId: "provider", serviceTypeId: "service", fixedLocationId: venue.id,
    allowOutsideAvailability: "true", startsAt: "2031-01-06T21:45:00Z",
  })) form.set(name, value)

  assert.deepEqual(await staff.createAppointmentForm({}, form), {
    status: "error", message: "The location is closed during part of this appointment.",
  })
  assert.deepEqual(staff.writes, [])
  form.set("startsAt", "2031-01-06T21:30:00Z")
  assert.deepEqual(await staff.createAppointmentForm({}, form), { status: "error", message: "provider check reached" })
})

test("a staff grant at the destination alone cannot approve a paid move from another location", async () => {
  const east = { allLocations: false, locationIds: ["east"], unassigned: false }
  const staff = revokedOperatorFixture({
    role: "STAFF", currentRole: "STAFF", fixedLocationId: "east",
    calendarAccessOverride: { view: east, change: east },
    replacement: { originalAppointment: { practiceId: "practice", therapistId: "provider", fixedLocationId: "west" } },
  })
  const form = new FormData()
  form.set("appointmentId", "booking-appointment")
  form.set("status", "CONFIRMED")
  await assert.rejects(() => staff.updateAppointmentRequestStatus(form), /do not have permission/)
  assert.deepEqual(staff.writes, [])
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

test("transferred approval rejects a cleanup overlap and allows the reservation boundary", async () => {
  const event = { status: "REQUESTED", startsAt: new Date("2031-01-01T14:45Z"), endsAt: new Date("2031-01-01T16:45Z") }
  const handoff = {
    id: "handoff", practitionerId: "provider", independentPracticeId: "independent", state: "TRANSFERRED", revision: 2,
    originalStartsAt: original.startsAt, originalEndsAt: original.endsAt,
    appointment: {
      id: "appointment", eventId: "event", practiceId: "source", therapistId: "provider", status: "REQUESTED",
      bookingOwnership: "PRACTITIONER", event,
    },
  }
  const writes = []
  const tx = {
    revisionWrites: [],
    $queryRaw: async () => [],
    practice: { findFirst: async () => ({ id: "independent" }) },
    practiceAppointmentDeparture: {
      findUnique: async () => handoff,
      update: async () => { writes.push("handoff"); return { notices: [] } },
    },
    calendarEvent: { update: async () => writes.push("event") },
    appointment: { update: async () => writes.push("appointment") },
  }
  let nextStartsAt = new Date("2031-01-01T16:15Z")
  const nextEndsAt = new Date("2031-01-01T17:30Z")
  const path = "../app/calendar/handoffs/actions.ts"
  const action = load(await readFile(new URL(path, import.meta.url), "utf8"), path, {
    "next/cache": { revalidatePath() {} },
    "next/navigation": { redirect: (target) => { throw new Error(target) } },
    "@/auth": { getCurrentSession: async () => ({ user: { id: "provider" } }) },
    "@/lib/auth-env": { getAuthSecret: () => "" },
    "@/lib/calendar-readiness": { isCalendarDatabaseReady: async () => true },
    "@/lib/calendar-sync-service": {},
    "@/lib/practice-departures": departures,
    "@/lib/practice-departure-mail": { notifyPracticeDepartureClients: async () => {} },
    "@/lib/prisma": { prisma: tx },
    "@/lib/supporter-sponsorship/transaction": { withSupporterSponsorshipTransaction: (db, run) => run(db) },
    "../actions/access": { fieldString: (form, name) => form.get(name) ?? "" },
    "../actions/availability": {
      async assertNoCalendarEventConflict({ ownerUserId, startsAt, endsAt, excludeEventId }) {
        assert.equal(ownerUserId, "provider")
        assert.equal(excludeEventId, "event")
        if (startsAt < nextEndsAt && endsAt > nextStartsAt) throw new Error("Calendar conflict")
      },
    },
    "../actions/revalidation": { revalidateCalendarRoutes() {} },
  })
  const form = new FormData()
  for (const [key, value] of Object.entries({ handoffId: handoff.id, revision: "2", practiceId: "independent", operation: "approve" })) {
    form.set(key, value)
  }

  await assert.rejects(action.updateAppointmentHandoffAction(form), /status=appointment-time-unavailable$/)
  assert.deepEqual(writes, [])

  nextStartsAt = event.endsAt
  await assert.rejects(action.updateAppointmentHandoffAction(form), /status=appointment-approved$/)
  assert.deepEqual(writes, ["event", "appointment", "handoff"])
})

test("handoff cancellation restores the recorded purchaser's credit for a dependent appointment once", async () => {
  const now = new Date("2031-01-01T12:00:00Z")
  const cancellationPolicy = { cancellationHours: 1, ordinary: true, late: false, noShow: false }
  for (const attendeeId of [null, "attendee"]) {
    const creditRedemption = { cancellationPolicy, credit: { purchaserUserId: "purchaser" } }
    const handoff = {
      id: "handoff", practitionerId: "provider", state: "OWNER_RESOLUTION", revision: 2, originalStartsAt: original.startsAt,
      appointment: { id: "appointment", eventId: "event", practiceId: "practice", bookingOwnership: "PRACTICE",
        bookingGroupId: "group", startsAt: original.startsAt, status: "CONFIRMED", practiceClient: { userId: attendeeId },
        bookingGroup: { couplesBooking: false, creditRedemption } },
    }
    const outcomes = []
    const db = {
      revisionWrites: [],
      $queryRaw: async () => [],
      practiceMembership: { findFirst: async () => ({ id: "owner-membership" }) },
      practiceAppointmentDeparture: { findUnique: async () => handoff,
        update: async ({ data }) => { Object.assign(handoff, data); return { notices: [] } } },
      calendarEvent: { update: async () => {} },
      appointment: { update: async () => {} },
      bookingPolicy: { updateMany: async () => {} },
      bookingCreditRedemption: {
        findFirst: async ({ where }) => {
          assert.deepEqual(where, { target: "APPOINTMENT", targetId: "appointment", commitmentId: "appointment", bookingGroupId: "group",
            merchantPracticeId: "practice", credit: { practiceId: "practice", purchaserUserId: "purchaser" } })
          return { id: "redemption", creditId: "credit", cancellationPolicy, giftState: null }
        },
        updateMany: async ({ data }) => { outcomes.push(data); return { count: 1 } },
      },
      bookingCredit: { update: async ({ where, data }) => {
        assert.equal(where.purchaserUserId, "purchaser")
        outcomes.push(data)
      } },
    }
    const input = { id: handoff.id, revision: 2, operation: "cancel", practiceId: "practice", actor: { id: "owner", email: null, emailVerified: false } }
    assert.equal((await updatePracticeAppointmentHandoff(db, input, now)).status, "CANCELLED")
    assert.equal((await updatePracticeAppointmentHandoff(db, input, now)).status, "handoff-unavailable")
    assert.deepEqual(outcomes, [
      { cancellationOutcome: "ORDINARY_CANCELLATION", cancellationRecordedAt: now, creditRestoredAt: now },
      { remainingUnits: { increment: 1 } },
    ])
  }
})

test("handoff reassignment checks the full reservation and the individual room windows", async () => {
  const path = "../app/calendar/handoffs/actions.ts"
  const startsAt = new Date(+original.startsAt - 5 * 60_000)
  const endsAt = new Date(+original.endsAt + 10 * 60_000)
  const resourceBookings = [{ resourceId: "room", startsAt: original.startsAt, endsAt: original.endsAt }]
  const handoff = { originalStartsAt: original.startsAt, originalEndsAt: original.endsAt, appointment: {
    practiceId: "practice", eventId: "event", fixedLocationId: "location", practice: { timezone: "UTC" },
    event: { startsAt, endsAt, resourceBookings },
  } }
  const windows = []
  const providerCheck = async ({ startsAt, endsAt }) => { windows.push([startsAt, endsAt]) }
  const tx = { calendarResource: { count: async () => 1 } }
  const action = load(await readFile(new URL(path, import.meta.url), "utf8"), path, {
    "next/navigation": { redirect: (target) => { throw new Error(target) } },
    "next/cache": { revalidatePath() {} },
    "@/auth": { getCurrentSession: async () => ({ user: { id: "owner" } }) },
    "@/lib/auth-env": { getAuthSecret: () => "" },
    "@/lib/calendar-readiness": { isCalendarDatabaseReady: async () => true },
    "@/lib/calendar-sync-service": {},
    "@/lib/practice-departures": { RejectedDepartureWrite: class extends Error {}, async updatePracticeAppointmentHandoff(_tx, input) {
      await input.checkReassignment(tx, handoff, "replacement")
      return { status: "RESOLVED", noticeIds: [] }
    } },
    "@/lib/practice-departure-mail": { notifyPracticeDepartureClients: async () => {} },
    "@/lib/prisma": {},
    "@/lib/supporter-sponsorship/transaction": { withSupporterSponsorshipTransaction: (_db, work) => work(tx) },
    "../actions/access": { fieldString: (form, name) => form.get(name) ?? "" },
    "../actions/availability": {
      lockAppointmentSchedulingRows: (_tx, input) => providerCheck(input),
      assertProviderAvailability: providerCheck, assertNoCalendarEventConflict: providerCheck,
      async assertNoResourceWindowConflict(input) { assert.deepEqual(input.windows, resourceBookings) },
    },
    "../actions/revalidation": { revalidateCalendarRoutes() {} },
  })
  const form = new FormData()
  for (const [key, value] of Object.entries({ handoffId: "handoff", revision: "2", operation: "reassign", therapistId: "replacement" })) {
    form.set(key, value)
  }
  await assert.rejects(action.updateAppointmentHandoffAction(form), /status=RESOLVED/)
  assert.deepEqual(windows, Array(3).fill([startsAt, endsAt]))
})

for (const [name, bookingGroup] of [
  ["couples booking", { couplesBooking: true }],
  ["concurrent package", { couplesBooking: false, concurrentPackageOptionKey: "package-key" }],
]) {
  test(`authorized legacy standalone handoffs cannot move or cancel one appointment in a ${name}`, async () => {
    const now = new Date("2031-01-01T12:00Z")
    const handoff = { id: "handoff", practitionerId: "provider", state: "TRANSFERRED", revision: 2,
      independentPracticeId: "independent", originalStartsAt: original.startsAt, appointment: {
        id: "appointment", eventId: "event", practiceId: "source", therapistId: "provider",
        bookingOwnership: "PRACTITIONER", status: "REQUESTED", event: { status: "REQUESTED" },
        bookingGroup,
      } }
    const db = {
      revisionWrites: [],
      practice: { findFirst: async () => ({ id: "independent" }) },
      practiceMembership: { findFirst: async () => ({ id: "owner-membership" }) },
      practiceAppointmentDeparture: { findUnique: async () => handoff },
    }
    const actor = { id: "provider", email: null, emailVerified: true }
    const request = { id: handoff.id, revision: 2, practiceId: "independent", actor }
    const denied = { status: "handoff-unavailable", noticeIds: [] }
    assert.deepEqual(await updatePracticeAppointmentHandoff(db, { ...request, operation: "approve" }, now), denied)
    assert.deepEqual(await updatePracticeAppointmentHandoff(db, { ...request, operation: "decline" }, now), denied)
    handoff.state = "OWNER_RESOLUTION"
    handoff.appointment.bookingOwnership = "PRACTICE"
    const owner = { ...request, practiceId: "source", actor: { ...actor, id: "owner" } }
    assert.deepEqual(await updatePracticeAppointmentHandoff(db, { ...owner, operation: "cancel" }, now), denied)
    assert.deepEqual(await updatePracticeAppointmentHandoff(db, { ...owner, operation: "reassign", therapistId: "replacement" }, now), denied)
    assert.deepEqual(db.revisionWrites, [])
  })
}

test("handoff cancellation and charging-business transfer wait for unresolved checkout", async () => {
  const now = new Date("2031-01-01T12:00Z")
  const actor = { id: "buyer", email: null, emailVerified: false }
  for (const operation of ["cancel", "confirm"]) {
    let attemptState = "RESERVED"
    let ledgerInstalled = true
    let claimsInstalled = true
    let dispatchStartedAt = new Date()
    let squarePayment = null
    const writes = []
    const handoff = {
      id: "handoff", revision: 1, state: operation === "confirm" ? "AWAITING_CLIENT" : "OWNER_RESOLUTION",
      clientUserId: actor.id, practitionerId: "provider", independentPracticeId: "independent",
      originalStartsAt: original.startsAt, originalEndsAt: original.endsAt, originalLocation: original.location,
      originalMerchantPracticeId: original.merchantPracticeId, originalMerchantLabel: original.merchantLabel,
      proposedStartsAt: original.startsAt, proposedEndsAt: original.endsAt, proposedLocation: "Room 2",
      proposedMerchantPracticeId: "independent", proposedMerchantLabel: "New Business",
      appointment: { id: "appointment", practiceId: "practice", eventId: "event", therapistId: "provider",
        status: "CONFIRMED", bookingOwnership: operation === "cancel" ? "PRACTICE" : "PRACTITIONER" },
    }
    const update = async ({ data }) => { writes.push(data.status || data.state); return { notices: [] } }
    const locks = []
    const db = {
      revisionWrites: [],
      $queryRaw: async (sql, id) => {
        const query = sql.join("?")
        if (query.includes("to_regclass")) return [{ installed: ledgerInstalled, claimsInstalled }]
        if (query.includes('FROM "AppointmentStripeCheckoutAttempt"')) {
          assert.ok(locks.includes("Practice") && locks.includes("Appointment"))
          return [{ active: attemptState === "PENDING" || (attemptState === "RESERVED" && (!claimsInstalled || Boolean(dispatchStartedAt))) }]
        }
        if (query.includes("UPDATE")) locks.push(query.match(/FROM "(\w+)"/)[1], id)
        return []
      },
      appointmentSquarePayment: { findFirst: async ({ where }) => {
        assert.ok(locks.includes("practice") && locks.includes("original-seller") && locks.includes("Appointment"))
        assert.deepEqual(where, { appointmentId: "appointment", dispatchStartedAt: { not: null }, paidAt: null, orderCanceledAt: null })
        return squarePayment?.dispatchStartedAt && !squarePayment.paidAt && !squarePayment.orderCanceledAt ? { id: "square-payment" } : null
      } },
      practice: { findFirst: async () => ({ id: "independent", name: "New Business", publicLocationLabel: "Room 2" }) },
      practiceMembership: { findFirst: async () => ({ id: "owner-membership" }) },
      practiceAppointmentDeparture: { findUnique: async () => handoff, update },
      calendarEvent: { update }, appointment: { update }, bookingPolicy: { updateMany: async () => ({ count: 1 }) },
      appointmentStripeCheckoutAttempt: { updateMany: async ({ where, data }) => {
        assert.deepEqual(where, { appointmentId: "appointment", state: "RESERVED", dispatchStartedAt: null })
        if (attemptState !== "RESERVED" || dispatchStartedAt) return { count: 0 }
        attemptState = data.state
        return { count: 1 }
      } },
    }
    const input = { id: handoff.id, revision: 1, operation, actor }
    for (const state of ["RESERVED", "PENDING"]) {
      attemptState = state
      await assert.rejects(updatePracticeAppointmentHandoff(db, input, now), /handoff-payment-pending/)
    }
    assert.deepEqual(writes, [])
    attemptState = "RESERVED"
    dispatchStartedAt = null
    claimsInstalled = false
    await assert.rejects(updatePracticeAppointmentHandoff(db, input, now), /handoff-payment-pending/)
    claimsInstalled = true
    const expected = operation === "cancel" ? "CANCELLED" : "TRANSFERRED"
    assert.equal((await updatePracticeAppointmentHandoff(db, input, now)).status, expected)
    assert.equal(attemptState, "VOIDED")
    attemptState = "PAID"
    assert.equal((await updatePracticeAppointmentHandoff(db, input, now)).status, expected)
    ledgerInstalled = false
    attemptState = "PENDING"
    assert.equal((await updatePracticeAppointmentHandoff(db, input, now)).status, expected)

    handoff.appointment.originalSquareMerchantId = "square-merchant"
    handoff.appointment.originalMerchantPracticeId = "original-seller"
    squarePayment = { dispatchStartedAt: now, paidAt: null }
    writes.length = 0
    await assert.rejects(updatePracticeAppointmentHandoff(db, input, now), /handoff-square-payment-pending/)
    assert.deepEqual(writes, [])
    squarePayment.dispatchStartedAt = null
    assert.equal((await updatePracticeAppointmentHandoff(db, input, now)).status, expected)
    squarePayment.dispatchStartedAt = now
    squarePayment.paidAt = now
    assert.equal((await updatePracticeAppointmentHandoff(db, input, now)).status, expected)
    assert.deepEqual(squarePayment, { dispatchStartedAt: now, paidAt: now })
    squarePayment.paidAt = null
    squarePayment.orderCanceledAt = now
    assert.equal((await updatePracticeAppointmentHandoff(db, input, now)).status, expected)
    assert.deepEqual(squarePayment, { dispatchStartedAt: now, paidAt: null, orderCanceledAt: now })
  }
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


test("removing a member ends access and records a pending handoff when an identical-term transfer is fenced", async () => {
  const now = new Date("2031-01-01T12:00Z")
  const member = { id: "member", role: "THERAPIST" }
  const sponsorship = { id: "sponsored", state: "ACTIVE", beneficiaryUserId: "provider", paidThrough: new Date("2031-02-01") }
  const destination = { id: "independent", name: "Recorded seller", publicLocationLabel: "Room 1" }
  const upcoming = {
    id: "appointment", startsAt: original.startsAt, endsAt: original.endsAt, bookingOwnership: "PRACTITIONER",
    bookingLocation: destination.publicLocationLabel, originalMerchantPracticeId: destination.id,
    originalMerchantLabel: destination.name, originalSquareMerchantId: "original-square",
    serviceName: "Appointment", practiceClient: { displayName: "Buyer" },
  }
  const writes = []
  const db = {
    revisionWrites: [],
    $queryRaw: async (sql) => { writes.push(sql.join().includes('"Appointment"') ? "appointment-lock" : "practice-lock"); return [] },
    practice: { findFirst: async ({ where }) => where.independentOwnerId ? destination : { name: "Source" } },
    practiceMembership: {
      findUnique: async () => member,
      delete: async ({ where }) => { assert.equal(where.id, member.id); writes.push("member-removed") },
    },
    practiceSupporterSponsorship: {
      findMany: async () => [sponsorship],
      updateMany: async ({ data }) => { Object.assign(sponsorship, data); return { count: 1 } },
    },
    supporterSponsorshipNotice: { createMany: async ({ data }) => { assert.equal(data[0].recipientUserId, "provider") } },
    providerBookingPolicy: { updateMany: async ({ data }) => { assert.equal(data.publiclyBookable, false); writes.push("public-booking-ended") } },
    bookingPolicy: { updateMany: async () => {} },
    appointment: { findMany: async () => [upcoming] },
    appointmentSquarePayment: { findFirst: async () => {
      assert.ok(writes.includes("practice-lock") && writes.includes("appointment-lock"))
      return { id: "dispatched-square" }
    } },
    practiceAppointmentDeparture: { updateMany: async () => {}, create: async ({ data }) => {
      assert.equal(data.state, "PENDING_SETUP")
      assert.equal(data.independentPracticeId, destination.id)
      assert.equal(data.proposedMerchantPracticeId, destination.id)
      assert.equal(data.notices.create.state, "PENDING_SETUP")
      writes.push("pending-notice")
      return { notices: [{ id: "pending-notice" }] }
    } },
    calendarAuditLog: { create: async ({ data }) => {
      assert.equal(data.action, "calendar.practice.member.remove")
      assert.equal(data.metadata.checkoutHandoffPendingCount, 1)
      writes.push("audit")
    } },
  }
  assert.deepEqual(await managePracticeDepartureMember(db, {
    practiceId: "source", memberId: "provider", actorId: "owner", operation: "remove",
  }, now), { status: "member-removed", noticeIds: ["pending-notice"] })
  assert.equal(sponsorship.renewalStopRequestedAt, now)
  assert.equal(sponsorship.paidThrough.toISOString(), "2031-02-01T00:00:00.000Z")
  assert.deepEqual(writes, ["practice-lock", "member-removed", "public-booking-ended", "appointment-lock", "pending-notice", "audit"])
})

test("a legacy booking still needs venue confirmation after the workspace location changes", async () => {
  const departure = { practiceId: "source", memberId: "provider", actorId: "owner", operation: "remove" }
  const appointment = { id: "legacy-booking", startsAt: original.startsAt, endsAt: original.endsAt, bookingOwnership: "PRACTITIONER",
    bookingLocation: "Original studio", originalMerchantPracticeId: null, serviceName: "Appointment", practiceClient: { displayName: "Buyer" } }
  let proposal
  const db = {
    revisionWrites: [], $queryRaw: async () => [],
    practice: { findFirst: async ({ where }) => where.independentOwnerId
      ? { id: "independent", name: "Independent practice", publicLocationLabel: "New studio" }
      : { name: "Source", publicLocationLabel: "New studio" } },
    practiceMembership: { findUnique: async () => ({ id: "member", role: "THERAPIST" }), delete: async () => {} },
    practiceSupporterSponsorship: { findMany: async () => [] },
    providerBookingPolicy: { updateMany: async () => {} },
    bookingPolicy: { updateMany: async () => {} },
    appointment: { findMany: async () => [appointment] },
    practiceAppointmentDeparture: { updateMany: async () => {}, create: async ({ data }) => {
      proposal = data
      return { notices: [{ id: "notice" }] }
    } },
    calendarAuditLog: { create: async () => {} },
  }
  await managePracticeDepartureMember(db, departure, new Date("2031-01-01T12:00Z"))
  assert.equal(proposal.originalLocation, "Original studio")
  assert.equal(proposal.proposedLocation, "New studio")
  assert.equal(proposal.state, "AWAITING_CLIENT")
})
