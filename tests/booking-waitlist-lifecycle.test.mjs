import assert from "node:assert/strict"
import { readFile } from "node:fs/promises"
import test from "node:test"
import { createCompiledModuleLoader } from "./helpers/compiled-module.mjs"
import * as guestProof from "../lib/booking-waitlist-guest-proof.ts"
import { activeWaitlistTimedOfferWhere, openWaitlistEntryWhere, waitlistClaimDeadline, waitlistTimedOfferDeadline } from "../lib/waitlist-timed-occupancy.js"

const now = new Date("2026-12-04T14:00:00Z")
const minute = 60_000
const afterMinutes = (minutes) => new Date(+now + minutes * minute)
const phone = "+12125550123"
const email = "guest@example.invalid"

async function loadWaitlistSource(name, dependencies) {
  const path = `lib/booking-waitlist-${name}.ts`
  const source = await readFile(new URL(`../${path}`, import.meta.url), "utf8")
  return createCompiledModuleLoader(import.meta.url)(source, path, { "server-only": {}, ...dependencies })
}

const releasePredicates = await loadWaitlistSource("timed-offers", {
  "@/app/calendar/actions/availability": {}, "@/lib/booking-waitlist-openings": {},
  "@/lib/booking-waitlist-release-policy": {}, "@/lib/booking-waitlist-reservations": {}, "@/lib/booking-waitlist-sms": {},
  "@/lib/commerce/transactions": {}, "@/lib/practitioner-calendar-lock": {}, "@/lib/practice-scheduling-access": {},
  "@/lib/prisma": {}, "@/lib/waitlist-timed-occupancy.js": { activeWaitlistTimedOfferWhere, openWaitlistEntryWhere, waitlistClaimDeadline, waitlistTimedOfferDeadline },
})

/** Apply the scheduler's actual selection and compare-and-set predicates to synthetic rows. */
function matchesQueueWhere(row, where) {
  return Object.entries(where).every(([key, value]) => {
    if (key === "OR") return value.some((condition) => matchesQueueWhere(row, condition))
    if (key === "AND") return value.every((condition) => matchesQueueWhere(row, condition))
    if (key === "NOT") return !matchesQueueWhere(row, value)
    const current = row[key]
    if (value && typeof value === "object") {
      if ("in" in value) return value.in.some((candidate) => candidate instanceof Date
        ? current != null && +current === +candidate
        : current === candidate)
      if ("not" in value) return current != null && current !== value.not
      if ("gt" in value) return current != null && current > value.gt
      if ("lte" in value) return current != null && current <= value.lte
      if (value instanceof Date) return current != null && +current === +value
      return current != null && matchesQueueWhere(current, value)
    }
    return current === value
  })
}

function selectQueueRows(rows, { where, take, orderBy = [] }) {
  return rows.filter((row) => matchesQueueWhere(row, where)).sort((left, right) => {
    for (const [key] of orderBy.map(Object.keys)) {
      if (left[key] < right[key]) return -1
      if (left[key] > right[key]) return 1
    }
    return 0
  }).slice(0, take).map((row) => ({ ...row }))
}

function releaseQueue(rows) {
  return {
    findMany: async (query) => selectQueueRows(rows, query),
    updateMany: async ({ where, data }) => {
      const matches = rows.filter((row) => matchesQueueWhere(row, where))
      for (const row of matches) Object.assign(row, data)
      return { count: matches.length }
    },
  }
}

test("timed reservation rechecks selected channels and distinguishes a busy recipient from a lost opening", async (t) => {
  t.mock.timers.enable({ apis: ["Date"], now })
  const release = { id: "release", practiceId: "practice", expiresAt: afterMinutes(90) }
  const notice = { id: "notice", entryId: "entry", recipientEmail: email, emailSelected: true, recipientSmsPhone: phone }
  const reservations = [{ startsAt: afterMinutes(45), ownerUserId: "provider", resourceIds: [] }]
  const candidate = { notice, recipientUserId: null, reservations }
  let entry = { emailNotices: false, practiceClient: { email } }
  let available = true
  let competingOffer = null
  let lookupTime = 0
  const updates = []
  const created = []
  const tx = {
    $queryRaw: async () => [],
    bookingWaitlistEntry: { findFirst: async () => entry },
    bookingWaitlistTimedOffer: { findMany: async () => {
      t.mock.timers.tick(lookupTime)
      return competingOffer ? [competingOffer] : []
    } },
    bookingWaitlistCancellationRelease: { updateMany: async ({ data }) => { updates.push(data); return { count: 1 } } },
    bookingWaitlistOpeningNotice: { create: async ({ data }) => { created.push(data) } },
  }
  const noop = async () => {}
  const { reserveCancellationTimedOffer } = await loadWaitlistSource("timed-offers", {
    "@/app/calendar/actions/availability": {
      lockAppointmentSchedulingBusySources: noop, lockAppointmentSchedulingRows: noop,
      lockCalendarResourceRows: noop, sweepAppointmentSchedulingPrepayments: noop,
    },
    "@/lib/booking-waitlist-openings": {
      noticeEmail: (client) => client.email, recipientSelect: {},
      queryWaitlistOpening: async () => available ? {
        reservations, option: { startsAt: afterMinutes(45).toISOString() }, paid: false,
        policy: { waitlistOfferMinutes: 15, minNoticeMinutes: 0 },
      } : null,
    },
    "@/lib/booking-waitlist-release-policy": { lockWaitlistReleaseMode: async () => "TIMED" },
    "@/lib/booking-waitlist-reservations": { sameWaitlistReservations: Object.is, waitlistReservationCreateData: (rows) => rows },
    "@/lib/booking-waitlist-sms": { acceptsWaitlistSmsNumber: (number) => number === phone },
    "@/lib/commerce/transactions": { runCommerceTransaction: async (_db, callback) => callback(tx) },
    "@/lib/practitioner-calendar-lock": { lockPractitionerCalendar: noop },
    "@/lib/practice-scheduling-access": { hasPracticeClientScheduling: async () => true },
    "@/lib/prisma": { prisma: {} },
    "@/lib/waitlist-timed-occupancy.js": { activeWaitlistTimedOfferWhere, openWaitlistEntryWhere, waitlistClaimDeadline, waitlistTimedOfferDeadline },
  })

  await reserveCancellationTimedOffer(release, candidate)
  assert.equal(created.length, 0, "a stale email selection cannot create a hold without valid SMS consent")
  assert.equal(updates.length, 0)

  entry = { ...entry, smsConsentPhone: phone, smsConsentedAt: now }
  competingOffer = { expiresAt: afterMinutes(2), notice: { entry: { expiresAt: afterMinutes(1) } } }
  assert.deepEqual(await reserveCancellationTimedOffer(release, candidate),
    { outcome: "RECIPIENT_BUSY", availableAt: +afterMinutes(1), claimDeadline: +afterMinutes(45) })
  available = false
  assert.deepEqual(await reserveCancellationTimedOffer(release, candidate), { outcome: "UNAVAILABLE" })
  assert.equal(updates.length, 0)

  available = true
  entry = { ...entry, expiresAt: afterMinutes(1) }
  lookupTime = minute
  assert.deepEqual(await reserveCancellationTimedOffer(release, candidate), { outcome: "UNAVAILABLE" })
  assert.equal(created.length, 0)
  assert.equal(updates.length, 0)

  t.mock.timers.setTime(+now)
  entry = { ...entry, expiresAt: afterMinutes(2) }
  // The query returns a snapshot taken while the competing entry was still open.
  assert.deepEqual(await reserveCancellationTimedOffer(release, candidate), { outcome: "RESERVED" })
  assert.deepEqual([created[0].emailSelected, created[0].recipientSmsPhone], [false, phone])
  entry = { ...entry, emailNotices: true, smsWithdrawnAt: now }
  lookupTime = 0
  competingOffer = null
  assert.deepEqual(await reserveCancellationTimedOffer(release, candidate), { outcome: "RESERVED" })
  assert.deepEqual([created[1].emailSelected, created[1].recipientSmsPhone], [true, null])
})

function mailDependencies(db, match, reserve, deliver, withdraw = async () => []) {
  return {
    "@/lib/booking-waitlist-release-policy": { lockWaitlistReleaseMode: async () => db.mode },
    "@/lib/booking-waitlist-openings": { matchWaitlistCancellationRelease: match },
    "@/lib/booking-waitlist-timed-offers": { ...releasePredicates, reserveCancellationTimedOffer: reserve },
    "@/lib/prisma": { prisma: db },
    "@/lib/booking-waitlist-notice-delivery": { deliverWaitlistOpeningNotices: deliver, deliverWaitlistOpeningNotice: deliver, dueWaitlistNoticeWhere: () => ({ pending: true }) },
    "@/lib/booking-waitlist-withdrawal-delivery": { deliverWaitlistWithdrawals: withdraw,
      selectDueWaitlistWithdrawals: async () => ({
        fresh: await db.bookingWaitlistOpeningNotice.findMany({ where: { withdrawn: true }, take: 8 }), retries: [],
      }) },
  }
}

test("timed advancement keeps the exact prior offer for a bounded retry and tries the other eligible recipients", async (t) => {
  t.mock.timers.enable({ apis: ["Date"], now })
  const prior = { practiceId: "practice", currentOfferNoticeId: "prior", processedAt: afterMinutes(-10), nextAttemptAt: now }
  const release = { ...prior, id: "release", expiresAt: afterMinutes(3) }
  const recoverable = { ...prior, id: "recoverable", expiresAt: afterMinutes(8) }
  const exhausted = { ...prior, id: "exhausted", expiresAt: afterMinutes(8) }
  const shortWindow = { ...prior, id: "short-window", expiresAt: afterMinutes(12) }
  const attempts = []
  const db = {
    mode: "TIMED",
    $transaction: async (run) => run(db),
    bookingWaitlistCancellationRelease: releaseQueue([release, recoverable, exhausted, shortWindow]),
  }
  let candidates = ["busy"]
  let busy = true
  let availableAt = +afterMinutes(10)
  let claimDeadline = +afterMinutes(10)
  const { dispatchWaitlistCancellationReleases } = await loadWaitlistSource("mail", mailDependencies(
    db, async () => ({ mode: "TIMED", timedCandidates: candidates, notices: [] }), async (attempted, candidate) => {
      attempts.push(candidate)
      if (candidate === "busy" && busy) return { outcome: "RECIPIENT_BUSY", availableAt, claimDeadline }
      const reservedAt = new Date()
      const expiresAt = new Date(Math.min(+reservedAt + minute / 2, +attempted.expiresAt, claimDeadline))
      await db.bookingWaitlistCancellationRelease.updateMany({
        where: releasePredicates.waitlistReleaseAttemptWhere(attempted, reservedAt),
        data: { currentOfferNoticeId: candidate, processedAt: reservedAt, nextAttemptAt: expiresAt },
      })
      return { outcome: "RESERVED" }
    }, async () => {},
  ))

  await dispatchWaitlistCancellationReleases([release.id])
  assert.equal(release.currentOfferNoticeId, "prior")
  assert.deepEqual(release.nextAttemptAt, afterMinutes(1))
  assert.deepEqual(attempts, ["busy"])

  t.mock.timers.tick(minute)
  candidates = ["busy", "available"]
  await dispatchWaitlistCancellationReleases([release.id])
  assert.equal(release.currentOfferNoticeId, "available")
  assert.deepEqual(attempts, ["busy", "busy", "available"])

  t.mock.timers.tick(minute / 2 - 1)
  candidates = ["busy"]
  await dispatchWaitlistCancellationReleases([release.id])
  assert.equal(release.currentOfferNoticeId, "available", "a valid active hold prevents advancement")
  assert.deepEqual(attempts, ["busy", "busy", "available"])

  t.mock.timers.tick(1)
  await dispatchWaitlistCancellationReleases([release.id])
  assert.deepEqual(attempts, ["busy", "busy", "available", "busy"])
  assert.deepEqual(release.nextAttemptAt, afterMinutes(2.5))

  t.mock.timers.tick(minute / 2)
  await dispatchWaitlistCancellationReleases([recoverable.id])
  assert.deepEqual(recoverable.nextAttemptAt, afterMinutes(3))
  busy = false
  await dispatchWaitlistCancellationReleases([recoverable.id])
  assert.equal(recoverable.currentOfferNoticeId, "prior", "even freed recipients wait until the scheduled retry")
  t.mock.timers.tick(minute / 2)
  busy = true
  await dispatchWaitlistCancellationReleases([release.id])
  assert.deepEqual(release.nextAttemptAt, afterMinutes(2.75), "release expiry can be earlier than the claim deadline")
  t.mock.timers.tick(minute / 2)
  busy = false
  await dispatchWaitlistCancellationReleases([recoverable.id, release.id])
  assert.equal(recoverable.currentOfferNoticeId, "busy", "the previously busy recipient can accept after the other offer ends")
  assert.equal(release.currentOfferNoticeId, "available", "the expired release does not reserve another opening")

  // Here the competing hold ends 20 seconds from now and the opening closes
  // at 40 seconds. An ordinary 60-second contention retry would miss it.
  availableAt = +new Date() + 20_000
  claimDeadline = +new Date() + 40_000
  busy = true
  await dispatchWaitlistCancellationReleases([exhausted.id])
  assert.equal(+exhausted.nextAttemptAt, availableAt)
  t.mock.timers.tick(20_000)
  busy = false
  await dispatchWaitlistCancellationReleases([exhausted.id])
  assert.equal(exhausted.currentOfferNoticeId, "busy")
  t.mock.timers.tick(minute)

  candidates = []
  await dispatchWaitlistCancellationReleases([exhausted.id])
  assert.equal(exhausted.currentOfferNoticeId, null, "an unavailable exact opening completes the release")
  assert.equal(exhausted.nextAttemptAt, null)

  // A newly freed recipient can still claim if the competing hold outlasts the
  // claim cutoff and the recipient declines it before the bounded retry.
  candidates = ["busy"]
  busy = true
  availableAt = +new Date() + 90_000
  claimDeadline = +new Date() + 40_000
  await dispatchWaitlistCancellationReleases([shortWindow.id])
  assert.equal(shortWindow.currentOfferNoticeId, "prior")
  assert.equal(+shortWindow.nextAttemptAt, +new Date() + 20_000)
  t.mock.timers.tick(20_000)
  busy = false
  await dispatchWaitlistCancellationReleases([shortWindow.id])
  assert.equal(shortWindow.currentOfferNoticeId, "busy")
})

test("direct dispatch defers one failed match and still matches and delivers the remaining committed releases", async (t) => {
  t.mock.timers.enable({ apis: ["Date"], now })
  const base = { practiceId: "practice", processedAt: null, nextAttemptAt: null, currentOfferNoticeId: null, expiresAt: afterMinutes(5) }
  const broken = { ...base, id: "broken" }
  const ready = { ...base, id: "ready" }
  const seen = []
  const matchError = new Error("match error")
  const deliveryError = new Error("delivery error")
  const db = {
    mode: "FIRST_COME", $transaction: async (run) => run(db),
    bookingWaitlistCancellationRelease: releaseQueue([broken, ready]),
    bookingWaitlistOpeningNotice: { createMany: async ({ data }) => seen.push(...data) },
  }
  const { dispatchWaitlistCancellationReleases } = await loadWaitlistSource("mail", mailDependencies(
    db, async (_db, { id }) => {
      if (id === broken.id) throw matchError
      return { mode: db.mode, timedCandidates: [], notices: ["new-notice"] }
    }, async () => {}, async (ids) => { seen.push(...ids); throw deliveryError },
  ))

  await assert.rejects(dispatchWaitlistCancellationReleases(["broken", "ready", "committed"]), (error) => {
    assert.deepEqual(error.errors, [matchError, deliveryError])
    return true
  })
  assert.deepEqual(seen, ["new-notice", "broken", "ready", "committed"])
  assert.deepEqual([broken.processedAt, broken.nextAttemptAt], [null, afterMinutes(1)])
  assert.deepEqual([ready.processedAt, ready.nextAttemptAt], [now, null])
})

test("direct dispatch attempts the committed notices when its release selection fails", async () => {
  const lookupError = new Error("release lookup")
  const deliveryError = new Error("delivery lookup")
  const deliveryQueries = []
  const db = { bookingWaitlistCancellationRelease: { findMany: async () => { throw lookupError } } }
  const { dispatchWaitlistCancellationReleases } = await loadWaitlistSource("mail", mailDependencies(
    db, () => assert.fail("no release was returned"), () => assert.fail("no release was returned"),
    async (ids) => { deliveryQueries.push(ids); throw deliveryError },
  ))

  await assert.rejects(dispatchWaitlistCancellationReleases(["committed"]), (error) => {
    assert.deepEqual(error.errors, [lookupError, deliveryError])
    return true
  })
  assert.deepEqual(deliveryQueries, [["committed"]])
})

test("overlapping working-hours releases publish a first-come opening once per entry", async (t) => {
  t.mock.timers.enable({ apis: ["Date"], now })
  const base = {
    practiceId: "practice", processedAt: null, nextAttemptAt: null,
    currentOfferNoticeId: null, expiresAt: afterMinutes(120),
    reservations: [{ previousHours: { date: "2026-12-04", timeZone: "UTC", intervals: [] } }],
  }
  const releases = ["first-edit", "overlapping-edit", "later-edit", "new-venue", "after-withdrawal", "after-claim", "new-address", "cancellation"].map((id) => ({
    ...base, id, ...(id === "cancellation" ? { reservations: [] } : {}),
  }))
  const written = []
  const delivered = []
  let practiceLock = Promise.resolve()
  let activeTransactions = 0
  let peakTransactions = 0
  const db = {
    mode: "FIRST_COME",
    $transaction: async (run) => {
      const tx = { ...db, releasePracticeLock: null }
      activeTransactions += 1
      peakTransactions = Math.max(peakTransactions, activeTransactions)
      try { return await run(tx) } finally {
        activeTransactions -= 1
        tx.releasePracticeLock?.()
      }
    },
    bookingWaitlistCancellationRelease: releaseQueue(releases),
    bookingWaitlistOpeningNotice: {
      findMany: async (query) => selectQueueRows(written, query),
      createMany: async ({ data }) => written.push(...data.map((notice) => ({
        ...notice, timedOffer: null, withdrawnAt: null, claimedBookingGroupId: null,
      }))),
    },
  }
  const dependencies = mailDependencies(
    db, async (_db, { id }) => ({
      mode: db.mode, timedCandidates: [], notices: [{
        releaseEventId: id, entryId: "entry", startsAt: afterMinutes(45),
        recipientEmail: id === "new-address" ? "updated@example.invalid" : email,
        optionKey: id === "new-venue" ? "other-exact-venue" : "exact-opening",
      }],
    }), async () => {}, async (ids) => {
      delivered.push(...written.filter(({ releaseEventId }) => ids.includes(releaseEventId)).map(({ optionKey }) => optionKey))
    },
  )
  // Only the injected practice lock serializes the overlapping transactions.
  dependencies["@/lib/booking-waitlist-release-policy"].lockWaitlistReleaseMode = async (tx, practiceId) => {
    assert.equal(practiceId, "practice")
    const prior = practiceLock
    practiceLock = new Promise((resolve) => { tx.releasePracticeLock = resolve })
    await prior
    return db.mode
  }
  const { dispatchWaitlistCancellationReleases } = await loadWaitlistSource("mail", dependencies)
  await Promise.all(releases.slice(0, 2).map(({ id }) => dispatchWaitlistCancellationReleases([id])))
  assert.equal(peakTransactions, 2)
  assert.equal(written.length, 1)
  await dispatchWaitlistCancellationReleases(["later-edit", "new-venue"])
  assert.deepEqual(written.slice(1).map(({ releaseEventId }) => releaseEventId), ["new-venue"])
  assert.deepEqual(delivered, ["exact-opening", "other-exact-venue"])

  written[0].withdrawnAt = now
  await dispatchWaitlistCancellationReleases(["after-withdrawal"])
  assert.equal(written.at(-1).releaseEventId, "after-withdrawal")
  written.at(-1).claimedBookingGroupId = "accepted-booking"
  await dispatchWaitlistCancellationReleases(["after-claim", "new-address", "cancellation"])
  assert.deepEqual(written.slice(3).map(({ releaseEventId, recipientEmail }) => [releaseEventId, recipientEmail]), [
    ["after-claim", email], ["new-address", "updated@example.invalid"], ["cancellation", email],
  ])
})

test("guest verification keeps its browser proof through the committed-receipt recovery window", async () => {
  const path = "app/appointment-waitlist/actions.ts"
  const source = await readFile(new URL(`../${path}`, import.meta.url), "utf8")
  const id = "123e4567-e89b-42d3-a456-426614174001"
  const offerExpiresAt = afterMinutes(5)
  const writes = []
  const challenges = []
  const noticePath = `/appointment-waitlist/openings/${id}`
  const { requestWaitlistGuestCodeAction } = createCompiledModuleLoader(import.meta.url)(source, path, {
    "next/cache": {}, "next/navigation": {}, "next/server": { after() {} },
    "next/headers": { cookies: async () => ({ set: (...args) => writes.push(args) }) },
    "@/auth": { getCurrentSession: async () => null },
    "@/lib/auth-mail": {}, "@/lib/prisma": {}, "@/lib/booking-waitlist-message-leave": {},
    "@/lib/booking-waitlist-mail": {}, "@/lib/booking-waitlist-timed-offers": {},
    "@/lib/booking-waitlist-management": {}, "@/lib/booking-waitlist": {},
    "@/lib/booking-waitlist-openings": { validWaitlistOpeningId: (value) => value === id, waitlistOpeningPath: () => noticePath },
    "@/lib/booking-waitlist-guest-proof": guestProof,
    "@/lib/booking-waitlist-guest-verification": {
      issueWaitlistGuestVerification: async (openingId, browserToken) => {
        challenges.push([openingId, browserToken])
        return { offerExpiresAt }
      },
    },
    "@/lib/public-booking-url": {},
  })
  const form = new FormData()
  form.set("openingId", id)
  await requestWaitlistGuestCodeAction("", form)
  assert.equal(writes.length, 1)
  const [[name, token, settings]] = writes
  assert.equal(name, guestProof.waitlistGuestOpeningCookieName(id))
  assert.match(token, /^[0-9a-f]{64}$/)
  assert.deepEqual(challenges, [[id, token]])
  assert.equal(settings.httpOnly, true)
  assert.equal(settings.path, noticePath)
  assert.deepEqual(settings.expires, afterMinutes(20))
})

test("withdrawal recovery moves past changed and unavailable contacts while keeping channel receipts separate", async (t) => {
  t.mock.timers.enable({ apis: ["Date"], now })
  const makeNotice = (id, contactEmail, withdrawnAt) => ({
    id, entryId: id, withdrawnAt, recipientEmail: email, emailSelected: true, recipientSmsPhone: phone,
    withdrawalEmailAttemptedAt: null, withdrawalEmailDeliveredAt: null, withdrawalEmailRetryAt: null,
    withdrawalSmsAttemptedAt: null, withdrawalSmsDeliveredAt: null, withdrawalSmsRetryAt: null,
    entry: { status: "OPEN", expiresAt: null, emailNotices: true, practiceId: id, practiceClient: { email: contactEmail },
      smsConsentPhone: phone, smsConsentedAt: now, smsWithdrawnAt: null },
  })
  const changed = Array.from({ length: 7 }, (_, index) => makeNotice(`changed-${index}`, "new@example.invalid", afterMinutes(-4)))
  const temporary = Array.from({ length: 8 }, (_, index) => makeNotice(`temporary-${index}`, "", afterMinutes(-3)))
  const ready = makeNotice("z-ready", email, afterMinutes(-2))
  const notices = [...changed, ...temporary, ready]
  const sent = []
  const db = {
    $transaction: async (run) => run(db), $queryRaw: async () => [],
    bookingWaitlistCancellationRelease: releaseQueue([]),
    bookingWaitlistOpeningNotice: {
      findUnique: async ({ where }) => notices.find(({ id }) => id === where.id),
      findFirst: async ({ where }) => notices.find((row) => matchesQueueWhere(row, where)),
      findMany: async ({ where, ...query }) => where.pending ? [] : selectQueueRows(notices, { where, ...query }),
      update: async ({ where, data }) => Object.assign(notices.find(({ id }) => id === where.id), data),
    },
  }
  let signed = false
  let emailTransportReady = false
  const withdrawalDelivery = await loadWaitlistSource("withdrawal-delivery", {
    "@/lib/auth-mail": { sendWaitlistWithdrawalEmail: async (_to, practice) => {
      if (!emailTransportReady) return { notAttempted: true }
      sent.push(`email:${practice}`)
      return { delivered: true }
    } },
    "@/lib/booking-waitlist-message-leave": { waitlistMessageLeaveUrl: () => signed ? "http://127.0.0.1:3000/leave" : undefined },
    "@/lib/booking-waitlist-openings": { noticeEmail: (client) => client.email, recipientSelect: {} },
    "@/lib/booking-waitlist-sms": { acceptsWaitlistSmsNumber: () => true, hasWaitlistSmsDelivery: () => true,
      sendWaitlistWithdrawalSms: async (id) => { sent.push(`sms:${id}`); return "DELIVERED" } },
    "@/lib/prisma": { prisma: db }, "@/lib/waitlist-timed-occupancy.js": { openWaitlistEntryWhere },
  })
  const { sweepDueWaitlistOffers } = await loadWaitlistSource("mail", {
    ...mailDependencies(db, async () => {}, async () => {}, async () => {}),
    "@/lib/booking-waitlist-withdrawal-delivery": withdrawalDelivery,
  })

  assert.deepEqual(await sweepDueWaitlistOffers(), { attempted: 8, failed: 0 })
  assert.ok(changed.every((row) => row.withdrawalEmailRetryAt > afterMinutes(1000)
    && row.withdrawalSmsRetryAt > afterMinutes(1000) && !row.withdrawalEmailAttemptedAt && !row.withdrawalSmsAttemptedAt
    && !row.withdrawalEmailDeliveredAt && !row.withdrawalSmsDeliveredAt))
  assert.deepEqual([temporary[0].withdrawalEmailRetryAt, temporary[0].withdrawalSmsRetryAt], [afterMinutes(1), afterMinutes(1)])

  // The first pending, unverified contact can retry on this later sweep.
  // The ready withdrawal reaches transport even with the older backlog.
  t.mock.timers.tick(minute)
  assert.deepEqual(await sweepDueWaitlistOffers(), { attempted: 8, failed: 0 })
  assert.deepEqual(await sweepDueWaitlistOffers(), { attempted: 1, failed: 0 })
  assert.deepEqual([ready.withdrawalEmailRetryAt, ready.withdrawalSmsRetryAt], [afterMinutes(2), afterMinutes(2)])
  assert.deepEqual(await sweepDueWaitlistOffers(), { attempted: 0, failed: 0 })

  emailTransportReady = signed = true
  changed[0].entry.practiceClient.email = email
  temporary[0].entry.practiceClient.email = email
  // Seven older unverified contacts and an older SMS-only retry are still eligible.
  // One eligible channel is enough to give the newer, now ready notice its turn.
  for (const notice of temporary.slice(1)) {
    notice.withdrawalEmailRetryAt = notice.withdrawalSmsRetryAt = afterMinutes(3)
  }
  const smsOnlyRetry = makeNotice("sms-only-retry", "", afterMinutes(-3))
  smsOnlyRetry.withdrawalEmailAttemptedAt = now
  smsOnlyRetry.withdrawalSmsRetryAt = afterMinutes(2)
  notices.push(smsOnlyRetry)
  t.mock.timers.tick(2 * minute)
  assert.deepEqual(await sweepDueWaitlistOffers(), { attempted: 8, failed: 0 })
  assert.deepEqual(sent.sort(), ["email:temporary-0", "email:z-ready", "sms:temporary-0", "sms:z-ready"])
  assert.deepEqual(await sweepDueWaitlistOffers(), { attempted: 2, failed: 0 })
  assert.deepEqual(await sweepDueWaitlistOffers(), { attempted: 0, failed: 0 })
})

test("one sweep shares a notice budget between the backlog and newly committed notices", async () => {
  const pending = ["already-queued"]
  const delivered = []
  let due = true
  const db = {
    mode: "FIRST_COME",
    $transaction: async (run) => run(db),
    bookingWaitlistCancellationRelease: {
      findMany: async ({ where }) => due && where.nextAttemptAt === null ? [{ id: "release", practiceId: "practice" }] : [],
      updateMany: async () => { due = false; return { count: 1 } },
    },
    bookingWaitlistOpeningNotice: {
      createMany: async ({ data }) => pending.push(...data),
      findMany: async ({ where, take }) => where.withdrawn || where.deliveryRetryAt !== null ? [] : pending.slice(0, take).map((id) => ({ id, releaseEventId: "release" })),
    },
  }
  const newlyQueued = Array.from({ length: 12 }, (_, index) => `new-${index}`)
  const lastNotice = newlyQueued.at(-1)
  let failLastNotice = true
  const { sweepDueWaitlistOffers } = await loadWaitlistSource("mail", mailDependencies(
    db, async () => ({ mode: "FIRST_COME", timedCandidates: [], notices: newlyQueued }), async () => {},
    async (id) => {
      if (id === lastNotice && failLastNotice) throw new Error("notice delivery failed")
      if (Array.isArray(id)) delivered.push(...pending.splice(0))
      else delivered.push(...pending.splice(pending.indexOf(id), 1))
    },
  ))
  assert.deepEqual(await sweepDueWaitlistOffers(), { attempted: 9, failed: 0 })
  assert.deepEqual(delivered, ["already-queued", ...newlyQueued.slice(0, 7)])
  assert.deepEqual(pending, newlyQueued.slice(7))
  assert.deepEqual(await sweepDueWaitlistOffers(), { attempted: 5, failed: 1 })
  assert.deepEqual(pending, [lastNotice])
  failLastNotice = false
  assert.deepEqual(await sweepDueWaitlistOffers(), { attempted: 1, failed: 0 })
  assert.deepEqual(delivered, ["already-queued", ...newlyQueued])
})

test("the sweep settles in-flight withdrawals before reporting a pending-notice query failure", async () => {
  const selectionError = new Error("pending-notice query failed")
  const finishWithdrawal = Promise.withResolvers()
  let withdrawalSettled = false
  const db = {
    bookingWaitlistCancellationRelease: { findMany: async () => [] },
    bookingWaitlistOpeningNotice: {
      findMany: async ({ where }) => {
        if (where.withdrawn) return where.NOT ? [] : [{ id: "withdrawal" }]
        if (where.deliveryRetryAt === null) throw selectionError
        return []
      },
    },
  }
  const { sweepDueWaitlistOffers } = await loadWaitlistSource("mail", mailDependencies(
    db, async () => {}, async () => {}, async () => {}, async () => {
      await finishWithdrawal.promise
      withdrawalSettled = true
      return []
    },
  ))
  const outcome = sweepDueWaitlistOffers().catch((error) => ({ error, withdrawalSettled }))
  await new Promise((resolve) => setImmediate(resolve))
  finishWithdrawal.resolve()
  assert.deepEqual(await outcome, { error: selectionError, withdrawalSettled: true })
})

test("a withdrawal lookup failure leaves release matching and opening delivery running", async () => {
  const selectionError = new Error("withdrawal lookup failed")
  const work = []
  const db = {
    mode: "FIRST_COME",
    $transaction: async (run) => run(db),
    bookingWaitlistCancellationRelease: {
      findMany: async ({ where }) => where.nextAttemptAt === null ? [{ id: "release", practiceId: "practice" }] : [],
      updateMany: async () => ({ count: 1 }),
    },
    bookingWaitlistOpeningNotice: {
      findMany: async ({ where }) => {
        if (where.withdrawn) throw selectionError
        return where.deliveryRetryAt === null ? [{ id: "opening" }] : []
      },
    },
  }
  const { sweepDueWaitlistOffers } = await loadWaitlistSource("mail", mailDependencies(
    db, async (_db, { id }) => {
      work.push(id)
      return { mode: "FIRST_COME", timedCandidates: [], notices: [] }
    }, async () => {}, async (id) => { work.push(id) },
  ))

  await assert.rejects(sweepDueWaitlistOffers(), (error) => error === selectionError)
  assert.deepEqual(work, ["release", "opening"])
})

test("independent due withdrawals and opening retries finish when other queue lookups fail", async () => {
  const freshReleaseError = new Error("fresh release lookup failed")
  const retryReleaseError = new Error("release retry lookup failed")
  const freshOpeningError = new Error("fresh opening lookup failed")
  const work = []
  const db = {
    bookingWaitlistCancellationRelease: { findMany: async ({ where }) => {
      throw where.nextAttemptAt === null ? freshReleaseError : retryReleaseError
    } },
    bookingWaitlistOpeningNotice: {
      findMany: async ({ where }) => {
        if (where.withdrawn) return [{ id: "withdrawal" }]
        if (where.deliveryRetryAt === null) throw freshOpeningError
        return [{ id: "opening retry" }]
      },
    },
  }
  const { sweepDueWaitlistOffers } = await loadWaitlistSource("mail", mailDependencies(
    db, async () => assert.fail("No release loaded"), async () => {}, async (id) => { work.push(id) },
    async (ids) => { work.push(...ids); return [] },
  ))

  await assert.rejects(sweepDueWaitlistOffers(), (error) => {
    assert.ok(error instanceof AggregateError)
    assert.deepEqual(error.errors, [freshReleaseError, retryReleaseError, freshOpeningError])
    return true
  })
  assert.deepEqual(work.sort(), ["opening retry", "withdrawal"])
})

test("opening delivery finishes independent attempts and retry writes before reporting unrecoverable failures", async () => {
  const readError = new Error("opening read failed")
  const claimError = new Error("email attempt claim failed")
  const retryError = new Error("deferral write failed")
  const deferrals = []
  const sent = []
  const smsCalls = []
  const notices = ["claim-error", "read-error", "success"]
  const db = {
    $transaction: async (run) => run(db), $queryRaw: async () => [],
    bookingWaitlistOpeningNotice: {
      findMany: async () => notices.map((id) => ({ id })),
      updateMany: async ({ where: { id }, data }) => {
        if (id === "claim-error" && data.deliveryAttemptedAt) throw claimError
        if (data.deliveryRetryAt) {
          deferrals.push(id)
          if (id === "claim-error") throw retryError
        }
        return { count: 1 }
      },
      update: async ({ where: { id } }) => sent.push(id),
    },
  }
  const { deliverWaitlistOpeningNotices } = await loadWaitlistSource("notice-delivery", {
    "@/lib/auth-env": { getSiteUrl: () => "http://127.0.0.1:3000" },
    "@/lib/auth-mail": { sendWaitlistOpeningEmail: async () => ({ delivered: true }) },
    "@/lib/booking-waitlist-message-leave": { waitlistMessageLeaveUrl: () => "http://127.0.0.1:3000/leave" },
    "@/lib/booking-waitlist-openings": {
      readCurrentWaitlistOpening: async (_db, id) => {
        if (id === "read-error") throw readError
        return { id, recipientEmail: email, recipientSmsPhone: id === "claim-error" ? phone : null, emailSelected: true,
          entry: { practiceId: "practice", practiceClient: {} } }
      },
      resolveWaitlistOpening: async () => true, waitlistOpeningPath: () => "/opening",
    },
    "@/lib/booking-waitlist-release-policy": { hasAutomaticWaitlistRelease: () => false },
    "@/lib/booking-waitlist-sms": {
      acceptsWaitlistSmsNumber: () => true, hasWaitlistSmsDelivery: () => true,
      sendWaitlistOpeningSms: async ({ noticeId }) => { smsCalls.push(noticeId); return "DELIVERED" },
    },
    "@/lib/prisma": { prisma: db },
    "@/lib/waitlist-timed-occupancy.js": { activeWaitlistTimedOfferWhere, openWaitlistEntryWhere },
  })

  function reasons(error) {
    return error instanceof AggregateError ? error.errors.flatMap(reasons) : [error]
  }
  await assert.rejects(deliverWaitlistOpeningNotices(["release"]), (error) => {
    assert.ok(error instanceof AggregateError)
    assert.deepEqual(new Set(reasons(error)), new Set([readError, claimError, retryError]))
    return true
  })
  assert.deepEqual(new Set(deferrals), new Set(notices))
  assert.deepEqual(smsCalls, ["claim-error"])
  assert.deepEqual(new Set(sent), new Set(["claim-error", "success"]))
})

test("failed matches yield to fresh releases and due advancements without deferring successful competing work", async (t) => {
  t.mock.timers.enable({ apis: ["Date"], now })
  const releases = Array.from({ length: 9 }, (_, index) => ({
    id: `release-${index}`, practiceId: "practice", expiresAt: afterMinutes(index + 10),
    currentOfferNoticeId: null, processedAt: null, nextAttemptAt: null,
  }))
  const advanced = { ...releases[0], id: "advanced", processedAt: afterMinutes(-1), nextAttemptAt: now, currentOfferNoticeId: "prior" }
  const advancing = { ...advanced, id: "advancing" }
  const attempts = []
  const failure = new Error("match failed")
  const db = {
    mode: "TIMED",
    $transaction: async (run) => run(db),
    bookingWaitlistCancellationRelease: releaseQueue(releases),
    bookingWaitlistOpeningNotice: { findMany: async () => [] },
  }
  const { sweepDueWaitlistOffers, dispatchWaitlistCancellationReleases } = await loadWaitlistSource("mail", mailDependencies(
    db, async (_db, { id }) => {
      attempts.push(id)
      if (id === "advanced") Object.assign(advanced, { nextAttemptAt: afterMinutes(9), currentOfferNoticeId: "new" })
      if (id !== "release-8") throw failure
      return { mode: "TIMED", timedCandidates: [], notices: [] }
    }, async () => {}, async () => {},
  ))
  assert.deepEqual(await sweepDueWaitlistOffers(), { attempted: 8, failed: 8 })
  assert.ok(releases.slice(0, 8).every(({ nextAttemptAt, processedAt }) => +nextAttemptAt === +afterMinutes(1) && processedAt === null))
  await dispatchWaitlistCancellationReleases([releases[0].id])
  assert.equal(attempts.length, 8, "direct dispatch also honors the first-match deferral")

  releases.push(advanced, advancing)
  t.mock.timers.tick(2 * minute)
  assert.deepEqual(await sweepDueWaitlistOffers(), { attempted: 8, failed: 7 })
  assert.deepEqual(attempts.slice(8, 11), ["release-8", "advanced", "advancing"])
  assert.equal(+releases[8].processedAt, +afterMinutes(2))
  assert.deepEqual([advanced.currentOfferNoticeId, advanced.nextAttemptAt], ["new", afterMinutes(9)])
  assert.deepEqual([advancing.currentOfferNoticeId, advancing.nextAttemptAt], ["prior", afterMinutes(3)])
})

test("due notice retries and fresh notices each receive a turn under sustained backlog", async (t) => {
  t.mock.timers.enable({ apis: ["Date"], now })
  const rows = Array.from({ length: 8 }, (_, index) => [
    { id: `fresh-${index}`, startsAt: afterMinutes(index + 10), pending: true, deliveryRetryAt: null },
    { id: `retry-${index}`, startsAt: afterMinutes(index + 20), pending: true, deliveryRetryAt: afterMinutes(index - 8) },
  ]).flat()
  rows.push({ id: "deferred", startsAt: afterMinutes(9), pending: true, deliveryRetryAt: afterMinutes(1) })
  const delivered = []
  const db = {
    bookingWaitlistCancellationRelease: releaseQueue([]),
    bookingWaitlistOpeningNotice: { findMany: async (query) => selectQueueRows(rows, query) },
  }
  const { sweepDueWaitlistOffers } = await loadWaitlistSource("mail", mailDependencies(
    db, async () => {}, async () => {}, async (id) => {
      delivered.push(id)
      rows.find((row) => row.id === id).pending = false
    },
  ))
  assert.deepEqual(await sweepDueWaitlistOffers(), { attempted: 8, failed: 0 })
  assert.deepEqual(delivered, ["fresh-0", "fresh-1", "fresh-2", "fresh-3", "retry-0", "retry-1", "retry-2", "retry-3"])
  assert.deepEqual(await sweepDueWaitlistOffers(), { attempted: 8, failed: 0 })
  assert.deepEqual(delivered.slice(8), ["fresh-4", "fresh-5", "fresh-6", "fresh-7", "retry-4", "retry-5", "retry-6", "retry-7"])
  assert.deepEqual(await sweepDueWaitlistOffers(), { attempted: 0, failed: 0 })
  t.mock.timers.tick(minute)
  assert.deepEqual(await sweepDueWaitlistOffers(), { attempted: 1, failed: 0 })
  assert.equal(delivered.at(-1), "deferred")
})

test("a stale worker cannot claim either channel until a delivery deferral is due", async (t) => {
  t.mock.timers.enable({ apis: ["Date"], now })
  const notice = { id: "notice", entryId: "entry", recipientEmail: email, recipientSmsPhone: phone,
    emailSelected: true, deliveryRetryAt: null, deliveryAttemptedAt: null, smsDeliveryAttemptedAt: null,
    entry: { practiceId: "practice", practiceClient: {} } }
  const attempted = []
  let firstRead = true
  const db = {
    $transaction: async (run) => run(db), $queryRaw: async () => [],
    bookingWaitlistOpeningNotice: {
      // The notice was selected before another worker wrote its deferral.
      updateMany: async ({ where, data }) => {
        const retryPredicate = where.AND.find((part) => part.OR?.some((condition) => Object.hasOwn(condition, "deliveryRetryAt")))
        if (retryPredicate && !matchesQueueWhere(notice, retryPredicate)) return { count: 0 }
        if (data.deliveryRetryAt && notice.deliveryAttemptedAt && notice.smsDeliveryAttemptedAt) return { count: 0 }
        Object.assign(notice, data)
        return { count: 1 }
      },
      update: async () => {},
    },
  }
  const { deliverWaitlistOpeningNotice } = await loadWaitlistSource("notice-delivery", {
    "@/lib/auth-env": { getSiteUrl: () => "http://127.0.0.1:3000" },
    "@/lib/auth-mail": { sendWaitlistOpeningEmail: async () => { attempted.push("email"); return { delivered: true } } },
    "@/lib/booking-waitlist-message-leave": { waitlistMessageLeaveUrl: () => "http://127.0.0.1:3000/leave" },
    "@/lib/booking-waitlist-openings": {
      readCurrentWaitlistOpening: async () => {
        const snapshot = { ...notice }
        if (firstRead) {
          firstRead = false
          notice.deliveryRetryAt = afterMinutes(1)
        }
        return snapshot
      },
      resolveWaitlistOpening: async () => true, waitlistOpeningPath: () => "/opening",
    },
    "@/lib/booking-waitlist-release-policy": { hasAutomaticWaitlistRelease: () => false },
    "@/lib/booking-waitlist-sms": {
      acceptsWaitlistSmsNumber: () => true, hasWaitlistSmsDelivery: () => true,
      sendWaitlistOpeningSms: async () => { attempted.push("sms"); return "DELIVERED" },
    },
    "@/lib/prisma": { prisma: db },
    "@/lib/waitlist-timed-occupancy.js": { activeWaitlistTimedOfferWhere, openWaitlistEntryWhere },
  })

  await deliverWaitlistOpeningNotice(notice.id)
  assert.deepEqual(attempted, [])
  t.mock.timers.tick(minute)
  await deliverWaitlistOpeningNotice(notice.id)
  assert.deepEqual(attempted.sort(), ["email", "sms"])
})

test("staff recheck consent under the entry lock and write timed holds only before the claim and entry deadlines", async (t) => {
  t.mock.timers.enable({ apis: ["Date"], now })
  const startsAt = afterMinutes(45)
  const claimDeadline = afterMinutes(30)
  const reservations = [{ startsAt, ownerUserId: "provider", resourceIds: [] }]
  const opening = { reservations, paid: false, option: { startsAt: startsAt.toISOString(), status: "REQUESTED",
    items: [{ serviceVariantId: "variant" }] }, policy: { waitlistOfferMinutes: 15, minNoticeMinutes: 0 } }
  const initial = {
    practiceClientId: "client", preferredLocationId: null, primaryServiceVariantId: "variant", createdById: null,
    practiceClient: { userId: null, email },
    practice: { timezone: "UTC", fixedLocations: [{ id: "east", timezone: "America/New_York" }] },
    emailNotices: false, smsConsentPhone: phone, smsConsentedAt: now, smsWithdrawnAt: null, expiresAt: afterMinutes(60),
  }
  let current = initial
  let schedulingLocked = false
  let entryLocked = false
  let elapsedDuringLookup = 0
  let competingOffers = []
  const creates = []
  const audits = []
  const readCompetingOffers = async () => {
    t.mock.timers.tick(elapsedDuringLookup)
    return competingOffers
  }
  const db = {
    $queryRaw: async () => {
      assert.ok(schedulingLocked)
      entryLocked = true
    },
    bookingWaitlistEntry: { findFirst: async ({ where }) => {
      if (entryLocked) {
        assert.equal(where.practiceClientId, "client")
        return current
      }
      return initial
    } },
    bookingWaitlistOpeningNotice: {
      findUnique: async () => null, findFirst: async () => null,
      create: async ({ data }) => creates.push(data),
    },
    bookingWaitlistTimedOffer: { findMany: readCompetingOffers, findFirst: async () => (await readCompetingOffers())[0] },
    calendarAuditLog: { create: async ({ data }) => audits.push(data) },
  }
  const { createStaffWaitlistOpening } = await loadWaitlistSource("staff", {
    "@/app/calendar/actions/access": { getCalendarLocationAccess: async () => ({ view: {} }), lockCalendarOperatorAccess: async () => {} },
    "@/lib/booking-waitlist": { waitlistHasServiceSelection: {},
      waitlistLocationChoices: (_entry, practice) => practice.fixedLocations.map(({ id }) => id) },
    "@/lib/booking-waitlist-release-policy": { staffWaitlistReleasePrefix: "staff-waitlist:" },
    "@/lib/calendar-location-permissions": { allowsCalendarLocation: () => true, canChangeCalendarLocation: () => true },
    "@/lib/booking-waitlist-openings": {
      noticeEmail: (client) => client.email, recipientSelect: {}, queryStaffWaitlistOpening: async () => opening,
      queryWaitlistOpening: async () => opening,
    },
    "@/lib/booking-waitlist-reservations": { sameWaitlistReservations: Object.is, waitlistReservationCreateData: (rows) => rows },
    "@/lib/booking-waitlist-timed-offers": { ...releasePredicates, lockWaitlistSchedulingRows: async () => { schedulingLocked = true } },
    "@/lib/commerce/transactions": { runCommerceTransaction: async (_db, callback) => {
      schedulingLocked = entryLocked = false
      return callback(db)
    } },
    "@/lib/practitioner-calendar-lock": { lockPractitionerCalendar: async () => {} },
    "@/lib/practice-scheduling-access": { hasPracticeClientScheduling: async () => true },
    "@/lib/practice-payments/pilot-access": { isAppointmentPilotPractice: () => false },
    "@/lib/prisma": { prisma: {} },
    "@/lib/public-booking-picker": { sequenceOptionKey: () => "exact" },
    "@/lib/waitlist-timed-occupancy.js": { activeWaitlistTimedOfferWhere, openWaitlistEntryWhere },
    "./booking-waitlist-sms": { acceptsWaitlistSmsNumber: (number) => number === phone },
    "./booking-waitlist-staff-opening-time": { resolveStaffWaitlistOpeningStart: () => startsAt },
  })
  const input = { id: "opening", entryId: "entry", practiceId: "practice", actorUserId: "staff", providerUserId: "provider",
    fixedLocationId: "east", mode: "TIMED", reason: "Exact opening" }
  current = { ...initial, smsWithdrawnAt: now }
  assert.equal(await createStaffWaitlistOpening(input), null)

  current = { ...initial, emailNotices: true,
    practice: { ...initial.practice, fixedLocations: [{ id: "east", timezone: "America/Chicago" }] } }
  assert.equal(await createStaffWaitlistOpening(input), null, "a locked time zone change invalidates the proposed wall time")
  assert.equal(creates.length, 0)

  // Crossing the entry deadline inside the recipient lookup cannot create a hold.
  current = { ...initial, smsWithdrawnAt: now, emailNotices: true, expiresAt: afterMinutes(1) }
  elapsedDuringLookup = minute
  assert.equal(await createStaffWaitlistOpening(input), null)

  // Until the claim deadline, the remaining email channel can carry the offer.
  current = { ...current, expiresAt: afterMinutes(60) }
  competingOffers = [{ expiresAt: afterMinutes(4), notice: { entry: { expiresAt: afterMinutes(2) } } }]
  elapsedDuringLookup = 0
  assert.equal(await createStaffWaitlistOpening(input), null, "a live competing offer still blocks issuance")
  elapsedDuringLookup = minute
  assert.equal(await createStaffWaitlistOpening(input), "staff-waitlist:opening")
  assert.equal(creates.length, 1, "a competing entry that expires during lookup releases its hold")
  creates.length = audits.length = 0
  t.mock.timers.setTime(+afterMinutes(1))
  elapsedDuringLookup = 29 * minute - 1
  assert.equal(await createStaffWaitlistOpening(input), "staff-waitlist:opening")
  assert.deepEqual([creates[0].emailSelected, creates[0].recipientSmsPhone, creates[0].timedOffer.create.expiresAt],
    [true, null, claimDeadline])

  elapsedDuringLookup = 1
  assert.equal(await createStaffWaitlistOpening(input), null)
  assert.equal(creates.length, 1)
  assert.equal(audits.length, 1)
})
