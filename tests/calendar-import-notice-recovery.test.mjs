import assert from "node:assert/strict"
import { randomUUID } from "node:crypto"
import { readFile } from "node:fs/promises"
import { registerHooks } from "node:module"
import test from "node:test"
import { setTimeout as delay } from "node:timers/promises"
import * as importNotices from "../lib/calendar-import-notices.ts"
import { isBrowserQaDatabaseTargetAuthorized } from "../scripts/assert-browser-qa-database-target.mjs"
import { createCompiledModuleLoader } from "./helpers/compiled-module.mjs"

const load = createCompiledModuleLoader(import.meta.url)
const now = +new Date("2099-12-01T08:00:00Z")
const secret = "synthetic-mail-secret"
const schedulerSecret = "synthetic-scheduler-secret"

async function noticeFixture(count, send, { canDeliver = true, beforeClaim, prepareMail } = {}) {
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
      return notice ? structuredClone(notice) : null
    },
    async updateMany({ where, data }) {
      const notice = notices.find((candidate) => matches(candidate, where))
      if (!notice) return { count: 0 }
      Object.assign(notice, data)
      return { count: 1 }
    },
  }, async $executeRaw(parts, eventId, recipientDigest, actorUserId, email, attemptedAt) {
    const statement = parts.join("?")
    assert.match(statement, /FOR UPDATE OF e, a, c, n/)
    assert.match(statement, /eligible\."startsAt" > \(clock_timestamp\(\) AT TIME ZONE 'UTC'\)/)
    assert.match(statement, /c\.email = \? AND c\."userId" IS NULL/)
    assert.match(statement, /n\."recipientDigest" = \?/)
    await beforeClaim?.(notices.find((notice) => notice.eventId === eventId))
    const claimTime = new Date()
    const notice = notices.find((entry) => matches(entry, { eventId, ...importNotices.dueCalendarImportNoticeWhere(claimTime) }))
    if (!notice || notice.recipientDigest !== recipientDigest || notice.importAudit.actorUserId !== actorUserId
      || notice.event.startsAt <= claimTime || notice.event.status !== "CONFIRMED" || !notice.event.blocksAvailability
      || notice.event.appointment.status !== "CONFIRMED" || notice.event.appointment.practiceClient.userId
      || notice.event.appointment.practiceClient.email !== email) return 0
    Object.assign(notice, { attemptedAt, nextAttemptAt: null })
    return 1
  } }
  const workerPath = "app/calendar/import/import-notice-delivery.ts"
  const worker = load(await readFile(new URL(`../${workerPath}`, import.meta.url), "utf8"), workerPath, {
    "server-only": {},
    "@/lib/auth-env": { getAuthSecret: () => secret },
    "@/lib/auth-mail": { isPracticeInvitationMailConfigured: () => canDeliver, async sendCalendarImportEmail(email, actorId, beforeDispatch) {
      const unavailable = { delivered: false, notAttempted: true }
      if (prepareMail && !await prepareMail(email)) return unavailable
      if (!await beforeDispatch()) return unavailable
      return send(email, actorId)
    } },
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
  let canSendFirst = false
  const { notices, post } = await noticeFixture(3, async (email) => {
    sent.push(email)
    return { delivered: true }
  }, {
    prepareMail(email) {
      if (email !== "guest-1@example.invalid" || canSendFirst) return true
      canSendFirst = true
      return false
    },
  })
  notices[0].event.appointment.practiceClient.email = "replacement@example.invalid"
  assert.deepEqual(await (await post()).json(), { delivered: 1, deferred: 2, uncertain: 0, failed: 0 })
  assert.equal(+notices[1].nextAttemptAt, now + 15 * 60_000)
  assert.equal(notices[1].attemptedAt, null)
  assert.deepEqual(await (await post()).json(), { delivered: 0, deferred: 0, uncertain: 0, failed: 0 })
  t.mock.timers.setTime(now + 15 * 60_000)
  assert.deepEqual(await (await post()).json(), { delivered: 1, deferred: 1, uncertain: 0, failed: 0 })
  assert.deepEqual(sent, ["guest-2@example.invalid", "guest-1@example.invalid"])
})

test("the durable claim rejects a changed contact, changed digest, and elapsed start after the notice read", async (t) => {
  setNoticeEnvironment(t)
  const sent = []
  const { notices, post } = await noticeFixture(4, async (email) => {
    sent.push(email)
    return { delivered: true }
  }, {
    beforeClaim(notice) {
      if (notice.eventId === "event-0") notice.event.appointment.practiceClient.email = "changed@example.invalid"
      if (notice.eventId === "event-1") notice.recipientDigest = "changed"
      if (notice.eventId === "event-2") t.mock.timers.setTime(+notice.event.startsAt)
    },
  })
  notices[2].event.startsAt = new Date(now + 1_000)
  assert.deepEqual(await (await post()).json(), { delivered: 1, deferred: 3, uncertain: 0, failed: 0 })
  assert.deepEqual(sent, ["guest-3@example.invalid"])
  assert.ok(notices.slice(0, 3).every(({ attemptedAt }) => attemptedAt === null))
})

test("a failed pre-SMTP deferral can retry while an ambiguous transport result stays claimed", async (t) => {
  setNoticeEnvironment(t)
  const sent = []
  let interrupted = true
  const { db, notices, post } = await noticeFixture(2, async (email) => {
    sent.push(email)
    return { delivered: email === "guest-0@example.invalid" }
  }, {
    prepareMail(email) {
      if (email === "guest-0@example.invalid" && interrupted) throw new Error("stopped before SMTP")
      return true
    },
  })
  const update = db.calendarImportNotice.updateMany
  db.calendarImportNotice.updateMany = async (args) => {
    if (args.data.nextAttemptAt && interrupted) throw new Error("deferral write unavailable")
    return update(args)
  }
  assert.deepEqual(await (await post()).json(), { delivered: 0, deferred: 0, uncertain: 1, failed: 1 })
  assert.equal(notices[0].attemptedAt, null)
  assert.ok(notices[1].attemptedAt)
  interrupted = false
  assert.deepEqual(await (await post()).json(), { delivered: 1, deferred: 0, uncertain: 0, failed: 0 })
  assert.deepEqual(sent, ["guest-1@example.invalid", "guest-0@example.invalid"])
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

test("PostgreSQL checks the start after waiting for locked reservation rows", {
  skip: !isBrowserQaDatabaseTargetAuthorized() && "Requires an authorized disposable PostgreSQL database.",
  timeout: 10_000,
}, async () => {
  const hooks = registerHooks({ resolve(specifier, context, nextResolve) {
    if (specifier === "server-only") return { url: "data:text/javascript,export%20%7B%7D", shortCircuit: true }
    return nextResolve(specifier, context)
  } })
  const actorId = `import-notice-${randomUUID()}`
  let prisma
  let practiceId
  let pending
  const failures = []
  try {
    const database = await import("../lib/prisma.ts")
    prisma = database.prisma
    const email = "import-notice@example.invalid"
    await prisma.user.create({ data: { id: actorId, email: `${actorId}@example.invalid` } })
    const practice = await prisma.practice.create({
      data: {
        slug: actorId, name: "Synthetic import practice", timezone: "UTC",
        clients: { create: { displayName: "Synthetic contact", email } },
        serviceTypes: { create: { name: "Synthetic appointment", durationMinutes: 30 } },
      },
      include: { clients: true, serviceTypes: true },
    })
    practiceId = practice.id
    const startsAt = new Date(Date.now() + 60_000)
    const endsAt = new Date(+startsAt + 30 * 60_000)
    const event = await prisma.calendarEvent.create({ data: {
      practiceId, title: "Synthetic appointment", ownerUserId: actorId, kind: "APPOINTMENT", startsAt, endsAt, status: "CONFIRMED",
      appointment: { create: {
        practiceId, practiceClientId: practice.clients[0].id, serviceTypeId: practice.serviceTypes[0].id,
        therapistId: actorId, startsAt, endsAt, status: "CONFIRMED",
      } },
    } })
    const audit = await prisma.calendarAuditLog.create({ data: { practiceId, actorUserId: actorId, action: "PRACTICE_RECORDS_IMPORTED" } })
    await prisma.calendarImportNotice.create({ data: {
      eventId: event.id, importAuditId: audit.id, recipientDigest: importNotices.importNoticeRecipient(secret, event.id, email),
    } })
    let smtpCalls = 0
    await prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM "CalendarEvent" WHERE id = ${event.id} FOR UPDATE`
      pending = importNotices.deliverCalendarImportNotice(prisma, event.id, {
        secret, async send(_email, _actorId, beforeDispatch) {
          if (!await beforeDispatch()) return "not-attempted"
          smtpCalls++
          return true
        },
      })
      let deliveryFinished = false
      void pending.then(
        () => { deliveryFinished = true },
        () => { deliveryFinished = true },
      )
      // Confirm PostgreSQL actually queued the notice claim behind this writer's event lock.
      const deadline = performance.now() + 3_000
      let blocked = false
      do {
        if (deliveryFinished) assert.fail(`Delivery returned ${await pending} before reaching the event lock.`)
        await tx.$queryRaw`SELECT pg_stat_clear_snapshot()::text`
        const [activity] = await tx.$queryRaw`
          SELECT EXISTS (
            SELECT 1 FROM pg_stat_activity AS session
            WHERE session.datname = current_database() AND session.wait_event_type = 'Lock'
              AND session.query LIKE '%FOR UPDATE OF e, a, c, n%'
              AND pg_backend_pid() = ANY(pg_blocking_pids(session.pid))
          ) AS blocked
        `
        blocked = activity.blocked
        if (!blocked) await delay(15)
      } while (!blocked && performance.now() < deadline)
      assert.equal(blocked, true, "Expected the notice claim to wait for the writer's row lock.")
      // Make the event start after the read, and keep the lock until that time has passed.
      await tx.$executeRaw`UPDATE "CalendarEvent" SET "startsAt" = (clock_timestamp() AT TIME ZONE 'UTC') + INTERVAL '200 milliseconds' WHERE id = ${event.id}`
      await tx.$queryRaw`SELECT pg_sleep(0.3)::text`
    })
    assert.equal(await pending, "deferred")
    assert.equal(smtpCalls, 0)
    const notice = await prisma.calendarImportNotice.findUniqueOrThrow({ where: { eventId: event.id } })
    assert.equal(notice.attemptedAt, null)

    await prisma.calendarEvent.update({ where: { id: event.id }, data: { startsAt } })
    await prisma.calendarImportNotice.update({ where: { eventId: event.id }, data: { nextAttemptAt: null } })
    const send = async (_email, _actorId, beforeDispatch) => {
      if (!await beforeDispatch()) return "not-attempted"
      smtpCalls++
      return true
    }
    const results = await Promise.all([1, 2].map(() => importNotices.deliverCalendarImportNotice(prisma, event.id, { secret, send })))
    assert.deepEqual(results.sort(), ["deferred", "delivered"])
    assert.equal(smtpCalls, 1)
  } catch (error) {
    failures.push(error)
  } finally {
    // Let the notice claim release its database connection before removing rows.
    await pending?.catch(() => {})
    for (const cleanUp of [
      () => practiceId && prisma.practice.delete({ where: { id: practiceId } }),
      () => prisma?.user.deleteMany({ where: { id: actorId } }),
      () => prisma?.$disconnect(),
      () => hooks.deregister(),
    ]) {
      try {
        await cleanUp()
      } catch (error) {
        failures.push(error)
      }
    }
  }
  if (failures.length === 1) throw failures[0]
  if (failures.length > 1) throw new AggregateError(failures, "Import notice test and fixture failures")
})
