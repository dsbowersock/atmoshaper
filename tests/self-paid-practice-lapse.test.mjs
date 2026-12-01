import assert from "node:assert/strict"
import test from "node:test"
import { recordSelfPaidMembershipLapses, sendPendingSponsorshipNotices } from "../lib/supporter-sponsorship/notices.ts"

const boundary = new Date("2026-12-01T12:00:00Z")
const atLapse = new Date(boundary)

function lapseFixture() {
  const source = { id: "local-membership", userId: "payer-owner", status: "past_due", membershipLevel: "SUPPORTER",
    selfPaidCoverageEnd: boundary, updatedAt: new Date(boundary.getTime() - 60_000) }
  const memberships = [
    { id: "owner-role", userId: source.userId, practiceId: "eligible", role: "OWNER" },
    { id: "staff-role", userId: "staff", practiceId: "eligible", role: "STAFF" },
    { id: "departing-role", userId: "departing", practiceId: "eligible", role: "THERAPIST" },
    { id: "unverified-role", userId: "unverified", practiceId: "eligible", role: "THERAPIST" },
    { id: "other-owner-role", userId: "other-owner", practiceId: "outside", role: "OWNER" },
    { id: "secondary-role", userId: source.userId, practiceId: "outside", role: "OWNER" },
    { id: "outside-staff-role", userId: "outside-staff", practiceId: "outside", role: "STAFF" },
  ]
  let sponsor = null
  let eligiblePracticeOwner = source.userId
  const notices = []
  const messages = []
  const db = {
    membershipSubscription: {
      findMany: async ({ where }) => where.userId ? where.userId === source.userId ? [source] : []
        : source.selfPaidCoverageEnd && source.selfPaidCoverageEnd <= where.selfPaidCoverageEnd.lte && where.status.in.includes(source.status)
          ? [{ ...source }] : [],
      findFirst: async ({ where }) => where.id === source.id && where.membershipLevel === source.membershipLevel
        && +where.selfPaidLapseBoundary === +source.selfPaidLapseBoundary && where.status.in.includes(source.status) ? source : null,
      updateMany: async ({ where, data }) => {
        if (source.id !== where.id || source.userId !== where.userId || !where.status.in.includes(source.status)
          || source.selfPaidCoverageEnd?.getTime() !== where.selfPaidCoverageEnd.getTime()) return { count: 0 }
        assert.equal(data.updatedAt, source.updatedAt)
        Object.assign(source, data)
        return { count: 1 }
      },
    },
    practiceSupporterSponsorship: { findFirst: async () => sponsor },
    studentAccess: { findUnique: async () => null },
    temporaryFeatureGrant: { findMany: async () => [] },
    userRole: { findFirst: async () => null },
    practiceMembership: {
      findMany: async ({ where }) => where.practiceId
        ? memberships.filter(({ practiceId, userId }) => practiceId === where.practiceId && userId !== where.userId.not)
        : memberships.filter(({ userId }) => userId === where.userId),
      findUnique: async ({ where: { practiceId_userId: where } }) =>
        memberships.find(({ practiceId, userId }) => practiceId === where.practiceId && userId === where.userId),
    },
    practice: { findUnique: async ({ where }) => ({
      createdById: where.id === "eligible" ? eligiblePracticeOwner : "other-owner",
      memberships: memberships.filter(({ practiceId, role }) => practiceId === where.id && role === "OWNER"),
    }) },
    supporterSponsorshipNotice: {
      createMany: async ({ data, skipDuplicates }) => {
        assert.equal(skipDuplicates, true)
        notices.push(...data.map((notice) => ({ id: notice.recipientUserId, attemptedAt: null, ...notice })))
      },
      findMany: async () => notices.filter(({ attemptedAt }) => !attemptedAt),
      updateMany: async ({ where, data }) => {
        const notice = notices.find(({ id, attemptedAt }) => id === where.id && !attemptedAt)
        if (!notice) return { count: 0 }
        Object.assign(notice, data)
        return { count: 1 }
      },
      update: async ({ where, data }) => Object.assign(notices.find(({ id }) => id === where.id), data),
    },
    user: { findUnique: async ({ where }) => ({ emailVerified: where.id !== "unverified", email: `${where.id}@example.invalid` }) },
  }
  db.$transaction = async (work) => work(db)
  const send = (now = atLapse) => sendPendingSponsorshipNotices(db, async (email, subject, body) => {
    messages.push({ email, subject, body })
    return { delivered: true }
  }, "https://example.invalid", now)
  return { db, source, memberships, notices, messages, send,
    setSponsor: (value) => { sponsor = value },
    transferOwner: () => {
      eligiblePracticeOwner = "new-owner"
      memberships[0].role = "THERAPIST"
      memberships.push({ id: "new-office-owner", userId: eligiblePracticeOwner, practiceId: "eligible", role: "OWNER" })
    },
  }
}

test("self-paid lapses wait until paid through and queue only the current qualifying practice team once", async () => {
  const f = lapseFixture()
  assert.deepEqual(await recordSelfPaidMembershipLapses(f.db, new Date(boundary.getTime() - 1)), { examined: 0, failed: 0 })
  assert.equal(f.notices.length, 0)
  assert.deepEqual(await recordSelfPaidMembershipLapses(f.db, atLapse), { examined: 1, failed: 0 })
  assert.equal(f.source.selfPaidCoverageEnd, null)
  assert.equal(f.source.selfPaidLapseBoundary, boundary)
  assert.deepEqual(await recordSelfPaidMembershipLapses(f.db, atLapse), { examined: 0, failed: 0 })
  assert.deepEqual(f.notices.map(({ membershipSubscriptionId, practiceId, recipientUserId, kind }) =>
    ({ membershipSubscriptionId, practiceId, recipientUserId, kind })), ["staff", "departing", "unverified"].map((recipientUserId) => ({
    membershipSubscriptionId: f.source.id, practiceId: "eligible", recipientUserId, kind: "TEAM_ACCESS_PAUSED",
  })))
  f.memberships.splice(f.memberships.findIndex(({ userId }) => userId === "departing"), 1)
  assert.equal(await f.send(), 1)
  assert.equal(await f.send(), 0)
  assert.deepEqual(f.messages, [{
    email: "staff@example.invalid", subject: "Practice access has changed",
    body: "Some new practice activity is paused. Existing appointments remain available within your role. Contact your practice Owner for help.\n\nhttps://example.invalid/calendar",
  }])
})

test("overlapping sponsored coverage and a renewed or transferred owner suppress a self-paid lapse message", async () => {
  const covered = lapseFixture()
  covered.setSponsor({ paidThrough: new Date(boundary.getTime() + 60_000) })
  await recordSelfPaidMembershipLapses(covered.db, atLapse)
  assert.equal(covered.notices.length, 0)

  const renewed = lapseFixture()
  await recordSelfPaidMembershipLapses(renewed.db, atLapse)
  Object.assign(renewed.source, { status: "active", currentPeriodEnd: new Date(boundary.getTime() + 60_000) })
  assert.equal(await renewed.send(), 0)

  const transferred = lapseFixture()
  await recordSelfPaidMembershipLapses(transferred.db, atLapse)
  transferred.transferOwner()
  assert.equal(await transferred.send(), 0)

  const historical = lapseFixture()
  historical.source.selfPaidCoverageEnd = null
  assert.deepEqual(await recordSelfPaidMembershipLapses(historical.db, atLapse), { examined: 0, failed: 0 })
  assert.equal(historical.notices.length, 0)
})
