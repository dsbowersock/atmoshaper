import assert from "node:assert/strict"
import { readFile } from "node:fs/promises"
import test from "node:test"
import * as importNotices from "../lib/calendar-import-notices.ts"
import { createCompiledModuleLoader } from "./helpers/compiled-module.mjs"

const load = createCompiledModuleLoader(import.meta.url)
const now = +new Date("2099-12-01T08:00:00Z")
const secret = "synthetic-mail-secret"
const schedulerSecret = "synthetic-scheduler-secret"

async function noticeFixture(count, send, canDeliver = true) {
  const notices = Array.from({ length: count }, (_, index) => {
    const eventId = `event-${index}`
    const email = `guest-${index}@example.invalid`
    return {
      eventId, importAuditId: "synthetic-import", attemptedAt: null, deliveredAt: null, nextAttemptAt: null,
      recipientDigest: importNotices.importNoticeRecipient(secret, eventId, email),
      importAudit: { actorUserId: "operator", practiceId: "practice", action: "PRACTICE_RECORDS_IMPORTED" },
      event: {
        practiceId: "practice", status: "CONFIRMED", blocksAvailability: true, startsAt: new Date(now + 60 * 60_000),
        appointment: { status: "CONFIRMED", practiceId: "practice", practiceClient: { practiceId: "practice", email, userId: null } },
      },
    }
  })
  const matches = (notice, where) =>
    (!where.eventId || notice.eventId === where.eventId)
    && (!where.importAuditId || notice.importAuditId === where.importAuditId)
    && (where.attemptedAt === undefined || notice.attemptedAt === where.attemptedAt)
    && (where.deliveredAt === undefined || notice.deliveredAt === where.deliveredAt)
    && (where.nextAttemptAt === undefined || (where.nextAttemptAt === null
      ? notice.nextAttemptAt === null : notice.nextAttemptAt && notice.nextAttemptAt <= where.nextAttemptAt.lte))
    && (!where.OR || where.OR.some(({ nextAttemptAt }) =>
      nextAttemptAt === null ? notice.nextAttemptAt === null : notice.nextAttemptAt && notice.nextAttemptAt <= nextAttemptAt.lte))
  const db = { calendarImportNotice: {
    async findMany({ where, orderBy, take }) {
      const matchesQuery = notices.filter((notice) => matches(notice, where))
      if (orderBy[0].nextAttemptAt) matchesQuery.sort((left, right) => +left.nextAttemptAt - +right.nextAttemptAt)
      return matchesQuery.slice(0, take)
    },
    async findUnique({ where }) {
      const notice = notices.find((candidate) => matches(candidate, where))
      return notice ? { ...notice } : null
    },
    async updateMany({ where, data }) {
      const notice = notices.find((candidate) => matches(candidate, where))
      if (!notice) return { count: 0 }
      Object.assign(notice, data)
      return { count: 1 }
    },
  } }
  const workerPath = "app/calendar/import/import-notice-delivery.ts"
  const worker = load(await readFile(new URL(`../${workerPath}`, import.meta.url), "utf8"), workerPath, {
    "server-only": {},
    "@/lib/auth-env": { getAuthSecret: () => secret },
    "@/lib/auth-mail": { isPracticeInvitationMailConfigured: () => canDeliver, sendCalendarImportEmail: send },
    "@/lib/calendar-import-notices": importNotices,
    "@/lib/prisma": { prisma: db },
  })
  const routePath = "app/api/appointments/notices/deliver/route.ts"
  const route = load(await readFile(new URL(`../${routePath}`, import.meta.url), "utf8"), routePath, {
    "@/app/calendar/import/import-notice-delivery": worker,
    "@/lib/appointment-notice-delivery": { sweepAppointmentNotices: async () => ({ delivered: 0, deferred: 0, uncertain: 0, failed: 0 }) },
  })
  const request = (token) => new Request("http://localhost/api/appointments/notices/deliver", {
    method: "POST", headers: { authorization: `Bearer ${token}` },
  })
  return { db, notices, worker, post: (token = schedulerSecret) => route.POST(request(token)) }
}

function setNoticeEnvironment(t) {
  t.mock.timers.enable({ apis: ["Date"], now })
  const values = { PRACTICE_IMPORT_EMAIL_ENABLED: "1", ATMO_APPOINTMENT_NOTICE_SWEEP_SECRET: schedulerSecret }
  const previous = Object.fromEntries(Object.keys(values).map((name) => [name, process.env[name]]))
  Object.assign(process.env, values)
  t.after(() => {
    for (const [name, value] of Object.entries(previous)) {
      if (value === undefined) delete process.env[name]
      else process.env[name] = value
    }
  })
}

test("the appointment scheduler recovers notices left by the import time budget while retaining the attempt fence", async (t) => {
  setNoticeEnvironment(t)
  const sent = new Set()
  const { worker, post, notices } = await noticeFixture(7, async (email) => {
    assert.equal(sent.has(email), false)
    sent.add(email)
    t.mock.timers.setTime(now + 13_000)
    return { delivered: true }
  })
  assert.equal((await worker.deliverImportEmails("synthetic-import")).delivered, 5)
  assert.equal(notices.filter(({ attemptedAt }) => !attemptedAt).length, 2)
  assert.equal((await post("wrong-secret")).status, 401)
  const results = await Promise.all([post(), post()])
  assert.ok(results.every(({ status }) => status === 200))
  const totals = await Promise.all(results.map((result) => result.json()))
  assert.equal(totals.reduce((sum, result) => sum + result.delivered, 0), 2)
  assert.equal(sent.size, 7)
  assert.ok(notices.every(({ deliveredAt }) => deliveredAt))
})

test("notice recovery defers an unattempted transport and never sends to a changed recipient", async (t) => {
  setNoticeEnvironment(t)
  const sent = []
  const { notices, post } = await noticeFixture(3, async (email) => {
    sent.push(email)
    if (email === "guest-1@example.invalid" && sent.length === 1) return { delivered: false, notAttempted: true }
    return { delivered: true }
  })
  notices[0].event.appointment.practiceClient.email = "replacement@example.invalid"
  assert.deepEqual(await (await post()).json(), { delivered: 1, deferred: 2, uncertain: 0, failed: 0 })
  assert.equal(+notices[1].nextAttemptAt, now + 15 * 60_000)
  assert.equal(notices[1].attemptedAt, null)
  assert.deepEqual(await (await post()).json(), { delivered: 0, deferred: 0, uncertain: 0, failed: 0 })
  t.mock.timers.setTime(now + 15 * 60_000)
  assert.deepEqual(await (await post()).json(), { delivered: 1, deferred: 1, uncertain: 0, failed: 0 })
  assert.deepEqual(sent, ["guest-1@example.invalid", "guest-2@example.invalid", "guest-1@example.invalid"])
})

test("fresh and due retry notices share the first delivery batch before a slow scheduler exhausts its budget", async (t) => {
  setNoticeEnvironment(t)
  const { notices, post } = await noticeFixture(10, async () => {
    t.mock.timers.setTime(now + 13_000)
    return { delivered: true }
  })
  for (const notice of notices.slice(0, 5)) notice.nextAttemptAt = new Date(now - 1)
  assert.equal((await (await post()).json()).delivered, 5)
  assert.equal(notices.slice(0, 5).filter(({ deliveredAt }) => deliveredAt).length, 2)
  assert.equal(notices.slice(5).filter(({ deliveredAt }) => deliveredAt).length, 3)
})
