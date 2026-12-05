import assert from "node:assert/strict"
import { readFile } from "node:fs/promises"
import test from "node:test"
import { createAppointmentPilotModuleLoader } from "./helpers/appointment-pilot.mjs"
import * as departurePolicy from "../lib/practice-departure-policy.ts"
import { appointmentHandoffState } from "../lib/practice-departure-policy.ts"
import { managePracticeHandover } from "../lib/practice-handover.ts"
import { hasPracticeClientScheduling, practiceSchedulingOwner } from "../lib/practice-scheduling-access.ts"
import { offerSupporterSponsorship } from "../lib/supporter-sponsorship/offers.ts"
import * as lapseEvidence from "../lib/supporter-sponsorship/lapse-evidence.ts"

function handoverFixture() {
  const members = new Map([
    ["former", { id: "m1", userId: "former", role: "OWNER", user: { emailVerified: new Date() } }],
    ["successor", { id: "m2", userId: "successor", role: "THERAPIST", user: { emailVerified: new Date() } }],
    ["other", { id: "m3", userId: "other", role: "STAFF", user: { emailVerified: new Date() } }],
  ])
  const grants = new Set()
  const paidThrough = new Date("2031-02-01T12:00Z")
  const paid = { id: "original", state: "ACTIVE", payerUserId: "former", beneficiaryUserId: "other", paidThrough, providerEndedAt: null, renewalStopRequestedAt: null }
  const practice = { billingDelegatedAt: null, createdById: "former", independentOwnerId: "former", slug: "stable-practice" }
  let offer
  const db = {
    $queryRaw: async () => [{ id: "practice" }],
    practice: {
      findUnique: async () => ({ ...practice, memberships: [...members.values()].filter(({ role }) => role === "OWNER") }),
      update: async ({ data }) => Object.assign(practice, data),
    },
    membershipSubscription: { findMany: async ({ where }) => where.userId === "former"
      ? [{ status: "active", membershipLevel: "SUPPORTER", currentPeriodEnd: paidThrough, cancelAtPeriodEnd: true }] : [] },
    studentAccess: { findUnique: async () => null },
    temporaryFeatureGrant: { findMany: async () => [] },
    userRole: { findFirst: async () => null },
    practiceMembership: {
      findUnique: async ({ where }) => {
        const member = members.get(where.practiceId_userId.userId)
        return member && Object.assign(member, { supporterBillingGrant: grants.has(member.id) ? { membershipId: member.id } : null })
      },
      findFirst: async ({ where }) => [...members.values()].find(({ id, role }) =>
        where.supporterBillingGrant ? grants.has(id) : id === where.id && where.role.in.includes(role)),
      findMany: async ({ where }) => [...members.values()].filter(({ role }) => role === where.role),
      update: async ({ where, data }) => Object.assign([...members.values()].find(({ id }) => id === where.id), data),
    },
    practiceSupporterBillingGrant: {
      upsert: async ({ where }) => grants.add(where.membershipId),
      deleteMany: async ({ where }) => grants.delete(where.membershipId),
    },
    practiceSupporterSponsorship: {
      findFirst: async () => null,
      findMany: async ({ where }) => (!where.OR || where.OR.some(({ payerUserId }) => payerUserId === paid.payerUserId)) ? [paid] : [],
      updateMany: async ({ data }) => { Object.assign(paid, data); return { count: 1 } },
    },
    supporterSponsorshipNotice: { createMany: async () => {} },
    practiceHandover: {
      findFirst: async () => offer?.acceptedAt ? null : offer,
      create: async ({ data }) => (offer = { ...data, id: "offer" }),
      update: async ({ data }) => Object.assign(offer, data),
    },
    bookingPolicy: { updateMany: async () => {} },
    calendarAuditLog: { create: async () => {} },
  }
  return { db, members, grants, practice, paid }
}
const scope = { practiceId: "practice" }
test("only the nominated successor can accept a handover and administration leaves billing with its current administrator", async () => {
  const { db, members, grants, practice, paid } = handoverFixture()
  assert.equal(await managePracticeHandover(db, { ...scope, actorId: "former", operation: "offer", successorId: "successor", scope: "ADMINISTRATION" }), "offered")
  assert.equal(await managePracticeHandover(db, { ...scope, actorId: "other", operation: "accept", offerId: "offer" }), "unavailable")
  assert.equal(members.get("former").role, "OWNER")
  assert.equal(await managePracticeHandover(db, { ...scope, actorId: "successor", operation: "accept", offerId: "offer" }), "accepted")
  assert.equal(members.get("successor").role, "OWNER")
  assert.equal(members.get("former").role, "THERAPIST")
  assert.equal(members.get("other").role, "STAFF")
  assert.deepEqual([...grants], ["m1"])
  assert.equal(practice.slug, "stable-practice")
  assert.equal(practice.createdById, "former")
  assert.equal(practice.independentOwnerId, "former")
  assert.equal(paid.renewalStopRequestedAt, null)
  assert.equal(await practiceSchedulingOwner(db, "practice"), "former")
  assert.equal(await hasPracticeClientScheduling(db, "practice", new Date("2031-01-15T12:00Z")), true)
  assert.equal(await hasPracticeClientScheduling(db, "practice", new Date("2031-02-01T12:00Z")), false)
  members.delete("former")
  assert.equal(await practiceSchedulingOwner(db, "practice"), "successor")
  members.set("former", { id: "m-new", userId: "former", role: "THERAPIST" })
  assert.equal(await practiceSchedulingOwner(db, "practice"), "successor")
})


test("practice-owned appointments need the client's confirmation even when a lapse handoff keeps the same terms", () => {
  const original = { startsAt: new Date("2031-01-01T15:00Z"), endsAt: new Date("2031-01-01T16:00Z"),
    location: "Room 1", merchantPracticeId: "practice", merchantLabel: "Original Studio" };
  assert.equal(appointmentHandoffState("PRACTICE", original, original), "OWNER_RESOLUTION");
  assert.equal(appointmentHandoffState("PRACTICE", original, original, "LAPSE"), "AWAITING_CLIENT");
  assert.equal(appointmentHandoffState("PRACTITIONER", original, original, "LAPSE"), "TRANSFERRED");
});

test("a billing-only handover queues a precise old-payer stop and preserves coverage and membership", async () => {
  const { db, members, grants, paid } = handoverFixture()
  const paidThrough = paid.paidThrough
  const now = new Date("2031-01-02T12:00Z")
  assert.equal(await managePracticeHandover(db, { ...scope, actorId: "former", operation: "offer", successorId: "successor", scope: "BILLING" }, now), "offered")
  assert.equal(paid.renewalStopRequestedAt, null)
  assert.equal(await managePracticeHandover(db, { ...scope, actorId: "successor", operation: "accept", offerId: "offer" }, now), "accepted")
  assert.equal(members.get("former").role, "OWNER")
  assert.equal(members.get("successor").role, "THERAPIST")
  assert.deepEqual([...grants], ["m2"])
  assert.equal(paid.renewalStopRequestedAt, now)
  assert.equal(paid.paidThrough, paidThrough)
  assert.equal(paid.payerUserId, "former")
  assert.equal(paid.expectedPayerUserId, "successor")
  assert.equal(paid.providerEndedAt, null)
})

test("a combined handover preserves the previous scheduling qualifier and paid through boundary", async () => {
  const { db, members, grants, paid } = handoverFixture()
  const now = new Date("2031-01-02T12:00Z")
  assert.equal(await managePracticeHandover(db, { ...scope, actorId: "former", operation: "offer", successorId: "successor", scope: "BOTH" }, now), "offered")
  assert.equal(await managePracticeHandover(db, { ...scope, actorId: "successor", operation: "accept", offerId: "offer" }, now), "accepted")
  assert.equal(members.get("successor").role, "OWNER")
  assert.deepEqual([...grants], ["m2"])
  assert.equal(await practiceSchedulingOwner(db, "practice"), "former")
  assert.equal(await hasPracticeClientScheduling(db, "practice", now), true)
  assert.equal(await hasPracticeClientScheduling(db, "practice", paid.paidThrough), false)
})

test("a vacant billing grant can only be reassigned by an Owner with the verified successor's acceptance", async () => {
  const { db, members, grants, practice, paid } = handoverFixture()
  const now = new Date("2031-01-02T12:00Z")
  practice.billingDelegatedAt = now
  paid.payerUserId = "departed-payer"
  paid.expectedPayerUserId = "departed-payer"
  const offer = { ...scope, actorId: "former", operation: "offer", successorId: "successor", scope: "BILLING" }
  const accept = { ...scope, actorId: "successor", operation: "accept", offerId: "offer" }
  grants.add("m3")
  assert.equal(await managePracticeHandover(db, offer, now), "unavailable")
  grants.delete("m3")
  assert.equal(await managePracticeHandover(db, { ...offer, actorId: "other" }, now), "unavailable")
  assert.equal(await managePracticeHandover(db, offer, now), "offered")
  assert.deepEqual([...grants], [])
  assert.equal(paid.renewalStopRequestedAt, null)
  assert.equal(await managePracticeHandover(db, { ...accept, actorId: "other" }, now), "unavailable")
  grants.add("m3")
  assert.equal(await managePracticeHandover(db, accept, now), "unavailable")
  assert.equal(paid.expectedPayerUserId, "departed-payer")
  grants.delete("m3")
  assert.equal(await managePracticeHandover(db, accept, now), "accepted")
  assert.deepEqual([...grants], ["m2"])
  assert.equal(members.get("former").role, "OWNER")
  assert.equal(paid.payerUserId, "departed-payer")
  assert.equal(paid.expectedPayerUserId, "successor")
  assert.equal(paid.renewalStopRequestedAt, now)
  assert.equal(paid.providerEndedAt, null)
})

test("removal and rejoining void the old nomination", async () => {
  const { db, members } = handoverFixture()
  assert.equal(await managePracticeHandover(db, { ...scope, actorId: "former", operation: "offer", successorId: "successor", scope: "BOTH" }), "offered")
  members.get("successor").id = "rejoined"
  assert.equal(await managePracticeHandover(db, { ...scope, actorId: "successor", operation: "accept", offerId: "offer" }), "unavailable")
  assert.equal(members.get("former").role, "OWNER")
})

const departureSource = await readFile(new URL("../lib/practice-departures.ts", import.meta.url), "utf8")
const { listPracticeAppointmentChanges, proposePracticeAppointmentChange, updatePracticeAppointmentHandoff } = createAppointmentPilotModuleLoader(import.meta.url)(
  departureSource, "lib/practice-departures.ts", {
    "./practice-departure-policy": departurePolicy,
    "./practice-departure-capability": {},
    "./practice-payments/booking-prepayment-service": {},
    "./practitioner-calendar-lock": { lockPractitionerCalendar: async () => {} },
    "./supporter-sponsorship/renewal": {},
    "./practice-scheduling-access": { practiceSchedulingOwner: async (db) => db.qualifierId ?? null },
    "./supporter-sponsorship/lapse-evidence": lapseEvidence,
    "./membership.js": {
      FEATURE_KEYS: { calendarClientScheduling: "calendarClientScheduling" },
      getUserEntitlementState: async (db, id) => ({ hasFeature: () => db.activeUsers.has(id) }),
    },
  },
)

function bookingFixture() {
  const startsAt = new Date("2031-01-15T15:00Z")
  const endsAt = new Date("2031-01-15T16:00Z")
  const practice = { name: "Renamed practice", publicLocationLabel: "New room", timezone: "UTC" }
  const appointment = { id: "booking", eventId: "event", practiceId: "practice", status: "CONFIRMED",
    therapistId: "therapist", bookingOwnership: "PRACTICE", startsAt, endsAt, bookingLocation: "Old room",
    departures: [], originalMerchantPracticeId: "billing-practice", originalMerchantLabel: "Original merchant",
    originalSquareMerchantId: "square", serviceName: "Session", practice, practiceClient: { userId: "client" },
  }
  const destination = { id: "independent", name: "Independent business", publicLocationLabel: "Independent room" }
  const payment = { merchant: "billing-practice", collected: 9000 }
  let handoff
  let unresolvedPayment = false
  const roster = new Map([["therapist", { sponsorshipEndedAt: new Date("2031-01-01T12:00Z") }]])
  const appointmentRows = [appointment]
  const db = {
    activeUsers: new Set(),
    $queryRaw: async () => [],
    practice: { findFirst: async ({ where }) => where.id === "practice"
      ? { ...practice, memberships: [{ role: where.memberships.some.userId === "former" ? "OWNER" : "THERAPIST" }] }
      : destination },
    practiceMembership: { findFirst: async ({ where }) => where.userId === "former" ? { id: "owner" } : null },
    practiceAppointmentDeparture: {
      create: async ({ data }) => {
        handoff = { id: "handoff", ...data, appointment, notices: [{ id: "initial-notice" }] }
        return handoff
      },
      update: async ({ data }) => {
        Object.assign(handoff, data, { notices: [{ id: "confirmed-notice" }] })
        return handoff
      },
      findUnique: async () => handoff,
    },
    user: { findMany: async ({ where }) => {
      const [scope, evidence] = where.AND
      const [sponsored, selfPaid] = evidence.OR
      return [...roster.entries()].flatMap(([id, row]) => {
        const scoped = scope.id ? scope.id.in.includes(id)
          : scope.OR.some((branch) => branch.id === id || (branch.appointmentsAsTherapist
            && appointmentRows.some((booking) => booking.therapistId === id
              && (!branch.appointmentsAsTherapist.some.therapistId || branch.appointmentsAsTherapist.some.therapistId === id))))
        const personal = selfPaid.membershipSubscriptions.some
        const matched = (row.sponsorshipEndedAt && row.sponsorshipEndedAt <= sponsored.supporterSponsorships.some.accessEndedAt.lte)
          || (row.membershipLevel === personal.membershipLevel && personal.status.in.includes(row.status)
            && personal.OR.some((branch) => Object.entries(branch).every(([key, condition]) => row[key] && row[key] <= condition.lte)))
        return scoped && matched ? [{ id }] : []
      })
    } },
    appointmentSquarePayment: { findFirst: async () => unresolvedPayment ? { id: "checkout" } : null },
    bookingPolicy: { updateMany: async () => {} },
    appointment: {
      findFirst: async () => appointment,
      findMany: async ({ where, take, orderBy }) => {
        assert.deepEqual(orderBy, [{ startsAt: "asc" }, { id: "asc" }])
        const [visibility, eligibility] = where.AND
        return appointmentRows.filter((row) => (!visibility.therapistId || (visibility.therapistId === row.therapistId
          && visibility.bookingOwnership === row.bookingOwnership)) && eligibility.OR.some((branch) => {
          if (branch.AND) return !row.departures.length && branch.AND[1].OR.some(({ bookingLocation }) => bookingLocation
            ? row.bookingLocation !== bookingLocation.not : row.bookingLocation === null)
          return !branch.therapistId || branch.therapistId.in.includes(row.therapistId)
        })).slice(0, take)
      },
      update: async ({ data }) => Object.assign(appointment, data),
    },
  }
  const propose = (kind, actorId = "former") => proposePracticeAppointmentChange(db,
    { practiceId: "practice", appointmentId: "booking", expectedVenue: practice.publicLocationLabel, actorId, kind },
    new Date("2031-01-10T12:00Z"))
  const confirm = (id = "client") => updatePracticeAppointmentHandoff(db,
    { id: "handoff", revision: 1, operation: "confirm", actor: { id } }, new Date("2031-01-10T13:00Z"))
  const list = (actorId = "former") => listPracticeAppointmentChanges(db, "practice", actorId, new Date("2031-01-10T12:00Z"))
  return { propose, confirm, list, db, roster, appointmentRows, appointment, practice, payment, handoff: () => handoff,
    blockPayment: (flag) => { unresolvedPayment = flag } }
}

test("a renamed workspace can propose a venue change without changing the client's booking until confirmation", async () => {
  const { propose, confirm, appointment, practice, handoff, payment } = bookingFixture()
  assert.equal((await propose("VENUE", "therapist")).status, "handoff-unavailable")
  assert.equal((await propose("VENUE")).status, "AWAITING_CLIENT")
  assert.equal(appointment.bookingLocation, "Old room")
  assert.equal((await confirm("unrelated")).status, "handoff-unavailable")
  practice.publicLocationLabel = "Different room"
  await assert.rejects(confirm(), { message: "handoff-terms-stale" })
  practice.publicLocationLabel = "New room"
  assert.equal((await confirm()).status, "venue-confirmed")
  assert.equal(handoff().originalLocation, "Old room")
  assert.equal(appointment.bookingLocation, "New room")
  assert.equal(appointment.originalMerchantLabel, "Original merchant")
  assert.equal(payment.collected, 9000)
})

test("a practice-approved lapse move waits for the client and unresolved checkout, preserving original settlement", async () => {
  const { propose, confirm, appointment, handoff, payment, blockPayment } = bookingFixture()
  assert.equal((await propose("LAPSE", "therapist")).status, "handoff-unavailable")
  assert.equal((await propose("LAPSE")).status, "AWAITING_CLIENT")
  assert.equal(handoff().proposedMerchantLabel, "Independent business")
  assert.equal(appointment.practiceId, "practice")
  blockPayment(true)
  await assert.rejects(confirm(), { message: "handoff-square-payment-pending" })
  assert.equal(handoff().state, "AWAITING_CLIENT")
  blockPayment(false)
  assert.equal((await confirm()).status, "TRANSFERRED")
  assert.equal(handoff().independentPracticeId, "independent")
  assert.equal(appointment.practiceId, "practice")
  assert.equal(appointment.originalMerchantPracticeId, "billing-practice")
  assert.deepEqual(payment, { merchant: "billing-practice", collected: 9000 })
})

test("a practitioner-owned appointment can follow the practitioner after lapse without practice approval", async () => {
  const { propose, confirm, appointment, handoff } = bookingFixture()
  appointment.bookingOwnership = "PRACTITIONER"
  assert.equal((await propose("LAPSE", "therapist")).status, "AWAITING_CLIENT")
  assert.equal((await confirm()).status, "TRANSFERRED")
  assert.equal(handoff().independentPracticeId, "independent")
})

test("a verified self-paid lapse is actionable both before and after the notice worker consumes the paid period", async () => {
  for (const field of ["selfPaidCoverageEnd", "selfPaidLapseBoundary"]) {
    const f = bookingFixture()
    f.appointment.bookingOwnership = "PRACTITIONER"
    f.roster.set("therapist", { membershipLevel: "SUPPORTER", status: "past_due", [field]: new Date("2031-01-08T00:00Z") })
    assert.deepEqual((await f.list("therapist")).map(({ id, canTransfer }) => ({ id, canTransfer })), [{ id: "booking", canTransfer: true }])
    assert.equal((await f.propose("LAPSE", "therapist")).status, "AWAITING_CLIENT")
  }
})

test("the workspace qualifier can trigger a lapse handoff, while historical data and restored coverage cannot", async () => {
  const f = bookingFixture()
  f.roster.clear()
  f.db.qualifierId = "former"
  f.practice.publicLocationLabel = f.appointment.bookingLocation
  const selfPaid = { membershipLevel: "SUPPORTER", status: "canceled", currentPeriodEnd: new Date("2031-01-08T00:00Z") }
  f.roster.set("former", selfPaid)
  assert.deepEqual(await f.list(), [])
  await assert.rejects(f.propose("LAPSE"), { message: "handoff-unavailable" })
  selfPaid.selfPaidLapseBoundary = selfPaid.currentPeriodEnd
  f.db.activeUsers.add("former")
  assert.deepEqual(await f.list(), [])
  await assert.rejects(f.propose("LAPSE"), { message: "handoff-unavailable" })
  f.db.activeUsers.clear()
  assert.equal((await f.list())[0].canTransfer, true)
  assert.deepEqual(await f.list("therapist"), [])
  assert.equal((await f.propose("LAPSE")).status, "AWAITING_CLIENT")
})

test("unactionable upcoming appointments do not consume the handoff queue's display cap", async () => {
  const f = bookingFixture()
  f.practice.publicLocationLabel = f.appointment.bookingLocation
  f.appointmentRows.unshift(...Array.from({ length: 105 }, (_, index) => ({
    ...f.appointment, id: `early-${index}`, therapistId: "covered", startsAt: new Date("2031-01-11T00:00Z"),
  })))
  f.appointmentRows.push({ ...f.appointment, id: "venue", bookingLocation: null, therapistId: "covered" })
  assert.deepEqual((await f.list()).map(({ id, venue, canTransfer }) => ({ id, venue, canTransfer })), [
    { id: "booking", venue: null, canTransfer: true },
    { id: "venue", venue: f.practice.publicLocationLabel, canTransfer: false },
  ])
})

test("only the accepted successor can offer a replacement and the offer carries no recurring authorization", async () => {
  const billingDelegatedAt = new Date("2031-01-01T12:00Z")
  let created
  const db = {
    practiceMembership: { findUnique: async ({ where }) => {
      const id = where.practiceId_userId.userId
      return {
        role: id === "former" ? "OWNER" : "THERAPIST",
        user: { emailVerified: billingDelegatedAt },
        supporterBillingGrant: id === "successor" || id === "anotherBiller" ? { membershipId: id } : null,
        practice: { billingDelegatedAt },
      }
    } },
    practiceSupporterSponsorship: {
      findFirst: async ({ where }) => where.providerEndedAt === null ? null : { expectedPayerUserId: "successor" },
      create: async ({ data }) => { created = data },
    },
  }
  const input = { practiceId: "practice", beneficiaryUserId: "therapist",
    terms: { amountChoiceId: "support-2", interval: "month", amountCents: 200, priceId: "synthetic" } }
  assert.equal(await offerSupporterSponsorship(db, { ...input, actorId: "former" }), "denied")
  assert.equal(await offerSupporterSponsorship(db, { ...input, actorId: "anotherBiller" }), "denied")
  assert.equal(await offerSupporterSponsorship(db, { ...input, actorId: "successor" }), "offered")
  assert.equal(created.expectedPayerUserId, "successor")
  assert.equal(created.payerUserId, undefined)
  assert.equal(created.payerAuthorizedAt, undefined)
  assert.equal(created.sponsorshipAcceptedAt, undefined)
})
