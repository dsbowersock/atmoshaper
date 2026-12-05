import assert from "node:assert/strict"
import { randomUUID } from "node:crypto"
import { registerHooks } from "node:module"
import test from "node:test"
import { setTimeout as delay } from "node:timers/promises"
import { calendarSyncWindow } from "../lib/calendar-sync-constants.ts"
import { isBrowserQaDatabaseTargetAuthorized } from "../scripts/assert-browser-qa-database-target.mjs"

const fixtureOptions = {
  skip: !isBrowserQaDatabaseTargetAuthorized() && "Requires an authorized disposable PostgreSQL database.",
}

const completeLookup = (matches) => ({ matches: new Map(matches), complete: true })

async function withOutlookExportFixture(runTest) {
  const hooks = registerHooks({ resolve(specifier, context, nextResolve) {
    if (specifier === "server-only") return { url: "data:text/javascript,export%20%7B%7D", shortCircuit: true }
    return nextResolve(specifier, context)
  } })
  const fixtureEnv = {
    OUTLOOK_CALENDAR_ENABLED: "true",
    OUTLOOK_CALENDAR_CLIENT_ID: "synthetic-client",
    OUTLOOK_CALENDAR_CLIENT_SECRET: "synthetic-secret",
    OUTLOOK_CALENDAR_REDIRECT_URI: "http://127.0.0.1:3000/api/calendar/outlook/callback",
    CALENDAR_SYNC_ENCRYPTION_KEY: Buffer.alloc(32, 23).toString("base64"),
  }
  const originalEnv = Object.entries(fixtureEnv).map(([name]) => [name, process.env[name]])
  const run = randomUUID()
  const ownerId = `outlook-export-${run}`
  const otherOwnerId = `outlook-other-${run}`
  const now = new Date()
  const startsAt = new Date(+now + 2 * 86_400_000)
  const endsAt = new Date(+startsAt + 1_800_000)
  const providerCalendarId = "isolated-outlook-export"
  const failures = []
  let prisma
  let practiceId

  try {
    prisma = (await import("../lib/prisma.ts")).prisma
    const { createOutlookCalendarAdapter, OutlookCalendarRequestError, outlookEventTransactionId } = await import("../lib/outlook-calendar-adapter.ts")
    const { decryptCalendarSyncSecret, encryptCalendarSyncSecret } = await import("../lib/calendar-sync-secrets.ts")
    const { exportOutlookAppointments } = await import("../lib/outlook-calendar-export.ts")
    const { connectOutlookCalendar, disconnectOutlookCalendar, prepareOutlookSync, refreshOutlookBusyTime, saveOutlookCalendarSettings } =
      await import("../lib/outlook-calendar-connection.ts")
    Object.assign(process.env, fixtureEnv)
    await prisma.user.create({ data: { id: ownerId, email: `${ownerId}@example.invalid` } })
    const practice = await prisma.practice.create({
      data: {
        slug: ownerId, name: "Synthetic export practice", timezone: "UTC",
        clients: { create: { displayName: "Synthetic client" } },
        serviceTypes: { create: { name: "Synthetic appointment", durationMinutes: 30 } },
      },
      include: { clients: true, serviceTypes: true },
    })
    practiceId = practice.id
    const connection = await prisma.calendarConnection.create({ data: {
      userId: ownerId, provider: "OUTLOOK", providerAccountId: "synthetic-outlook-account",
      dedicatedCalendarId: providerCalendarId, encryptedRefreshToken: "unused",
      encryptedAccessToken: encryptCalendarSyncSecret("synthetic-token"), accessTokenExpiresAt: new Date(+now + 600_000),
    } })
    const key = { userId: ownerId, connectionId: connection.id }
    const newAppointment = (offsetHours = 0) => {
      const times = { startsAt: new Date(+startsAt + offsetHours * 3_600_000), endsAt: new Date(+endsAt + offsetHours * 3_600_000) }
      return prisma.calendarEvent.create({ data: {
        practiceId, title: "Synthetic booking", ownerUserId: ownerId, kind: "APPOINTMENT", ...times, status: "CONFIRMED",
        appointment: { create: {
          practiceId, practiceClientId: practice.clients[0].id, serviceTypeId: practice.serviceTypes[0].id,
          therapistId: ownerId, ...times, status: "CONFIRMED",
        } },
      } })
    }
    const cancel = (event) => prisma.calendarEvent.update({ where: { id: event.id },
      data: { status: "CANCELLED", appointment: { update: { status: "CANCELLED" } } },
    })
    const links = (event) => prisma.externalCalendarEventLink.count({ where: { connectionId: connection.id, calendarEventId: event.id } })
    const mutations = []
    const adapter = {
      listCalendars: async () => [{ id: providerCalendarId, canExport: true }],
      findExportIds: async () => completeLookup(),
      createEvent: async () => { throw new Error("Unexpected Outlook create.") },
      updateEvent: async ({ calendarId, eventId, startsAt }) => { mutations.push(["update", calendarId, eventId, startsAt]) },
      deleteEvent: async ({ calendarId, eventId }) => { mutations.push(["delete", calendarId, eventId]) },
    }
    const sync = (overrides) => exportOutlookAppointments({ key, now, adapter: { ...adapter, ...overrides } })
    const refresh = (catalog, overrides) => refreshOutlookBusyTime({
      key, now, adapter: { ...adapter, listCalendars: async () => catalog, ...overrides },
    })
    const save = (catalog, targetSourceId, sourceIds = []) => saveOutlookCalendarSettings({
      key, sourceIds, targetSourceId, adapter: { ...adapter, listCalendars: async () => catalog },
    })

    await runTest({
      prisma, connection, otherOwnerId, providerCalendarId, now, newAppointment, cancel, links, mutations, sync,
      createOutlookCalendarAdapter, OutlookCalendarRequestError, outlookEventTransactionId, refresh, save,
      encryptCalendarSyncSecret, decryptCalendarSyncSecret,
      connect: (token, options) => connectOutlookCalendar({ userId: ownerId, token, adapter: { ...adapter, ...options } }),
      prepare: (options) => prepareOutlookSync(key, options), disconnect: () => disconnectOutlookCalendar(key),
    })
  } catch (error) {
    failures.push(error)
  } finally {
    // Keep database cleanup ahead of disconnect, even when a previous step fails.
    const cleanup = [
      () => practiceId && prisma.practice.delete({ where: { id: practiceId } }),
      () => prisma?.user.deleteMany({ where: { id: { in: [ownerId, otherOwnerId] } } }),
      () => prisma?.$disconnect(),
      () => hooks.deregister(),
    ]
    for (const step of cleanup) {
      try {
        await step()
      } catch (error) {
        failures.push(error)
      }
    }
    for (const [name, value] of originalEnv) {
      if (value === undefined) delete process.env[name]
      else process.env[name] = value
    }
  }
  if (failures.length > 1) throw new AggregateError(failures, "Outlook test or fixture cleanup failed.")
  if (failures.length === 1) throw failures[0]
}

const done = { more: false, incomplete: false }
const retry = { more: false, incomplete: true }
const reconciliation = { ...done, reconciliationRequired: true }

async function whileProviderIsPaused(task) {
  let timer
  try {
    return await Promise.race([
      task,
      new Promise((_, reject) => { timer = setTimeout(() => reject(new Error("The database operation waited for Outlook.")), 1500) }),
    ])
  } finally {
    clearTimeout(timer)
  }
}

/** Race provider entry against premature action completion and settle every task before fixture cleanup. */
async function withPausedProvider(start, runWhilePaused) {
  const entered = Promise.withResolvers()
  const resume = Promise.withResolvers()
  const first = start(async () => {
    entered.resolve()
    await resume.promise
  })
  const tasks = [first]
  try {
    await whileProviderIsPaused(Promise.race([
      entered.promise,
      first.then(() => { throw new Error("The Outlook operation finished before reaching the provider.") }),
    ]))
    await runWhilePaused((task) => {
      tasks.push(task)
      return whileProviderIsPaused(task)
    })
  } finally {
    resume.resolve()
    await Promise.allSettled(tasks)
  }
  return first
}

test("Outlook token refresh shares a concurrent winner without holding its connection lock", fixtureOptions,
  () => withOutlookExportFixture(async ({ prisma, connection, prepare, encryptCalendarSyncSecret, decryptCalendarSyncSecret }) => {
    const refreshToken = "synthetic-original-refresh"
    await prisma.calendarConnection.update({ where: { id: connection.id }, data: {
      encryptedRefreshToken: encryptCalendarSyncSecret(refreshToken),
      accessTokenExpiresAt: null,
    } })
    const token = (name) => ({
      accessToken: name, refreshToken: `${name}-refresh`, expiresAt: new Date(Date.now() + 600_000), grantedScopes: "User.Read Calendars.ReadWrite",
    })
    const first = await withPausedProvider((pause) => prepare({
      refreshToken: async (_config, original) => {
        assert.equal(original, refreshToken)
        await pause()
        return token("old-flight")
      },
      accountId: async () => connection.providerAccountId,
    }), async (run) => {
      const winner = await run(prepare({
        refreshToken: async (_config, original) => {
          assert.equal(original, refreshToken)
          return token("accepted-flight")
        },
        accountId: async () => connection.providerAccountId,
      }))
      assert.equal(winner.accessToken, "accepted-flight")
    })
    assert.equal(first.accessToken, "accepted-flight")
    const saved = await prisma.calendarConnection.findUniqueOrThrow({ where: { id: connection.id } })
    assert.equal(decryptCalendarSyncSecret(saved.encryptedRefreshToken), "accepted-flight-refresh")
    const cached = await prepare({ refreshToken: async () => { throw new Error("The cached path cannot call Outlook.") } })
    assert.equal(cached.accessToken, "accepted-flight")
  }))

test("Outlook refresh cannot restore credentials after disconnect", fixtureOptions,
  () => withOutlookExportFixture(async ({ prisma, connection, prepare, disconnect, encryptCalendarSyncSecret }) => {
    await prisma.calendarConnection.update({ where: { id: connection.id }, data: {
      encryptedRefreshToken: encryptCalendarSyncSecret("synthetic-original-refresh"),
      accessTokenExpiresAt: null,
    } })
    await withPausedProvider((pause) => assert.rejects(prepare({
      refreshToken: async () => {
        await pause()
        return { accessToken: "stale-access", refreshToken: "stale-refresh", expiresAt: new Date(Date.now() + 600_000), grantedScopes: "" }
      },
      accountId: async () => connection.providerAccountId,
    }), /active Outlook Calendar connection/), (run) => run(disconnect()))
    const saved = await prisma.calendarConnection.findUniqueOrThrow({ where: { id: connection.id } })
    assert.deepEqual([saved.status, saved.encryptedRefreshToken, saved.encryptedAccessToken], ["DISCONNECTED", "", null])
  }))

test("Outlook reauthorization advances the latest connection revision after waiting for the row lock", fixtureOptions,
  () => withOutlookExportFixture(async ({ prisma, connection, connect, now, decryptCalendarSyncSecret }) => {
    const newerRevision = new Date(+now + 60_000)
    const token = {
      accessToken: "reauthorized-access", refreshToken: "reauthorized-refresh",
      expiresAt: new Date(+now + 600_000), grantedScopes: "User.Read Calendars.ReadWrite",
    }
    let writerPid
    const waitForReauthorizationLock = async () => {
      const deadline = AbortSignal.timeout(1200)
      for (;;) {
        deadline.throwIfAborted()
        const [row] = await prisma.$queryRaw`
          SELECT exists (
            SELECT 1 FROM pg_stat_activity
            WHERE datname = current_database() AND wait_event_type = 'Lock'
              AND query LIKE '%SELECT id FROM "CalendarConnection"%FOR UPDATE%'
              AND ${writerPid} = ANY(pg_blocking_pids(pid))
          ) AS waiting
        `
        if (row.waiting) return
        await delay(10, undefined, { signal: deadline })
      }
    }
    let reauthorization
    await withPausedProvider((pause) => prisma.$transaction(async (tx) => {
      const [writer] = await tx.$queryRaw`SELECT pg_backend_pid() AS pid`
      writerPid = writer.pid
      await tx.$queryRaw`SELECT id FROM "CalendarConnection" WHERE id = ${connection.id} FOR UPDATE`
      await pause()
      await tx.calendarConnection.update({ where: { id: connection.id }, data: { updatedAt: newerRevision } })
    }), async (run) => {
      reauthorization = connect(token, { accountId: async () => connection.providerAccountId })
      await Promise.race([
        run(waitForReauthorizationLock()),
        run(reauthorization).then(() => { throw new Error("Reauthorization did not wait for the connection lock.") }),
      ])
    })
    assert.equal(await reauthorization, connection.id)
    const saved = await prisma.calendarConnection.findUniqueOrThrow({ where: { id: connection.id } })
    assert.equal(+saved.updatedAt, +newerRevision + 1)
    assert.equal(decryptCalendarSyncSecret(saved.encryptedRefreshToken), token.refreshToken)
  }))

test("Outlook refresh removes a missing busy source and keeps the next snapshot on a transient failure", fixtureOptions,
  () => withOutlookExportFixture(async ({ prisma, connection, providerCalendarId, now, refresh, save }) => {
    const target = { id: providerCalendarId, canExport: true }
    const healthy = { id: "healthy-source", canExport: false }
    const removed = { id: "removed-source", canExport: false }
    const catalog = [target, healthy, removed]
    await refresh(catalog)
    const sources = await prisma.externalCalendarSource.findMany({ where: {
      connectionId: connection.id, providerCalendarId: { in: [healthy.id, removed.id] },
    } })
    await save(catalog, undefined, sources.map(({ id }) => id))
    const startsAt = new Date(+now + 60_000)
    const endsAt = new Date(+startsAt + 60_000)
    const storedIntervals = async () => (await prisma.externalCalendarBusyBlock.findMany({
      where: { connectionId: connection.id }, select: { providerEventId: true }, orderBy: { providerEventId: "asc" },
    })).map(({ providerEventId }) => providerEventId)
    await refresh(catalog, { listBusy: async ({ calendarId }) => [{ id: calendarId, startsAt, endsAt }] })
    assert.deepEqual(await storedIntervals(), [healthy.id, removed.id])

    await refresh([target, healthy], { listBusy: async ({ calendarId }) => {
      assert.equal(calendarId, healthy.id)
      return [{ id: "replacement-interval", startsAt, endsAt }]
    } })
    assert.deepEqual(await storedIntervals(), ["replacement-interval"])
    assert.equal(await prisma.externalCalendarSource.count({ where: { connectionId: connection.id, providerCalendarId: removed.id } }), 0)

    await assert.rejects(refresh([target, healthy], { listBusy: async () => { throw new Error("Temporary Outlook failure") } }),
      /Temporary Outlook failure/)
    assert.deepEqual(await storedIntervals(), ["replacement-interval"])
  }))

test("a local cancellation proceeds during an Outlook create and the next sync removes the exact event", fixtureOptions,
  () => withOutlookExportFixture(async ({ prisma, connection, newAppointment, cancel, disconnect, links, mutations, providerCalendarId, refresh, save, sync }) => {
    const event = await newAppointment()
    const first = await withPausedProvider((pause) => sync({ createEvent: async () => {
      await pause()
      return "created-before-reconciliation"
    } }), async (run) => {
      await run(cancel(event))
      await assert.rejects(run(disconnect()), /current Outlook export/)
      const currentConnection = () => prisma.calendarConnection.findUniqueOrThrow({ where: { id: connection.id } })
      assert.equal((await run(currentConnection())).status, "ACTIVE")
      const replacement = [{ id: "replacement-outlook-export", label: "Replacement", canExport: true }]
      await run(refresh(replacement))
      const source = await run(prisma.externalCalendarSource.findFirstOrThrow({
        where: { connectionId: connection.id, providerCalendarId: replacement[0].id },
      }))
      await assert.rejects(run(save(replacement, source.id)), /current Outlook export/)
      assert.equal((await run(currentConnection())).dedicatedCalendarId, providerCalendarId)
      assert.deepEqual(await run(sync()), retry)
    })
    assert.deepEqual(first, retry)
    assert.deepEqual(await sync(), done)
    assert.deepEqual(mutations, [["delete", providerCalendarId, "created-before-reconciliation"]])
    assert.equal(await links(event), 0)
    await disconnect()
  }))

test("an Outlook move remains eligible when a scheduling update commits during the preceding Graph update", fixtureOptions,
  () => withOutlookExportFixture(async ({ prisma, now, newAppointment, providerCalendarId, sync, mutations }) => {
    const event = await newAppointment()
    assert.deepEqual(await sync({ createEvent: async () => "known-outlook-event" }), done)
    const move = (days, revision) => {
      const startsAt = new Date(+now + days * 86_400_000)
      const endsAt = new Date(+startsAt + 1_800_000)
      return prisma.calendarEvent.update({
        where: { id: event.id }, data: {
          startsAt, endsAt, updatedAt: new Date(+now + revision), appointment: { update: { startsAt, endsAt } },
        },
      })
    }
    const firstTime = await move(8, 60_000)
    let secondTime
    const first = await withPausedProvider((pause) => sync({ updateEvent: async ({ startsAt }) => {
      assert.deepEqual(startsAt, firstTime.startsAt)
      await pause()
    } }), async (run) => {
      secondTime = await run(move(9, 120_000))
    })
    assert.deepEqual(first, retry)
    assert.deepEqual(await sync(), done)
    assert.deepEqual(mutations, [["update", providerCalendarId, "known-outlook-event", secondTime.startsAt]])
  }))

test("Outlook replaces a proven missing event with a new transaction identity beyond the initial window", fixtureOptions,
  () => withOutlookExportFixture(async ({
    prisma, connection, providerCalendarId, now, newAppointment, sync, OutlookCalendarRequestError, outlookEventTransactionId,
  }) => {
    const event = await newAppointment()
    let originalTransaction
    assert.deepEqual(await sync({ createEvent: async ({ transactionId }) => {
      originalTransaction = transactionId
      return "missing-remote-event"
    } }), done)
    const where = { connectionId_calendarEventId: { connectionId: connection.id, calendarEventId: event.id } }
    const originalMapping = await prisma.externalCalendarEventLink.findUniqueOrThrow({ where })
    const startsAt = new Date(+now + 270 * 86_400_000)
    const endsAt = new Date(+startsAt + 1_800_000)
    await prisma.calendarEvent.update({ where: { id: event.id }, data: {
      startsAt, endsAt, updatedAt: new Date(+now + 60_000), appointment: { update: { startsAt, endsAt } },
    } })
    const notFound = async () => { throw new OutlookCalendarRequestError(404) }
    assert.deepEqual(await sync({ updateEvent: notFound, hasEvent: async () => true }), retry)
    assert.equal((await prisma.externalCalendarEventLink.findUniqueOrThrow({ where })).id, originalMapping.id)
    assert.deepEqual(await sync({
      updateEvent: notFound, hasEvent: async () => false,
      findExportIds: async () => ({ matches: new Map(), complete: false }),
    }), retry)
    assert.equal((await prisma.externalCalendarEventLink.findUniqueOrThrow({ where })).id, originalMapping.id)
    assert.deepEqual(await sync({
      updateEvent: notFound,
      hasEvent: async () => false,
      findExportIds: async () => completeLookup([[originalTransaction, "recovered-remote-event"]]),
    }), retry)
    const recovered = await prisma.externalCalendarEventLink.findUniqueOrThrow({ where })
    assert.deepEqual([recovered.id, recovered.providerEventId], [originalMapping.id, "recovered-remote-event"])
    assert.deepEqual(await sync({
      updateEvent: notFound,
      hasEvent: async (request) => {
        assert.deepEqual([request.calendarId, request.eventId], [providerCalendarId, "recovered-remote-event"])
        return false
      },
      findExportIds: async ({ transactionIds }) => {
        assert.deepEqual([...transactionIds], [originalTransaction])
        return completeLookup()
      },
    }), retry)
    const replacement = await prisma.externalCalendarEventLink.findUniqueOrThrow({ where })
    assert.notEqual(replacement.id, originalMapping.id)
    assert.equal(replacement.providerEventId, null)
    const replacementTransaction = outlookEventTransactionId(connection.id, providerCalendarId, replacement.id)
    const rejectedCreates = []
    assert.deepEqual(await sync({ createEvent: async ({ calendarId, transactionId }) => {
      rejectedCreates.push([calendarId, transactionId])
      throw new OutlookCalendarRequestError(403)
    } }), retry)
    assert.deepEqual(rejectedCreates, [[providerCalendarId, replacementTransaction]])
    assert.deepEqual(await sync({ createEvent: async (request) => {
      assert.equal(request.calendarId, providerCalendarId)
      assert.deepEqual([request.startsAt, request.endsAt], [startsAt, endsAt])
      assert.equal(request.transactionId, replacementTransaction)
      assert.notEqual(request.transactionId, originalTransaction)
      return "replacement-remote-event"
    } }), done)
    assert.equal((await prisma.externalCalendarEventLink.findUniqueOrThrow({ where })).providerEventId, "replacement-remote-event")
  }))

test("Outlook replaces an unavailable pin and reconciles exact receipts only when the original calendar returns", fixtureOptions,
  () => withOutlookExportFixture(async ({ prisma, connection, providerCalendarId, newAppointment, cancel, mutations, refresh, save, sync,
    outlookEventTransactionId,
  }) => {
    const previous = { id: providerCalendarId, label: "Original", canExport: true }
    const replacement = { id: "replacement-outlook-export", label: "Replacement", canExport: true }
    const catalog = [previous, replacement]
    await refresh(catalog)
    const replacementSource = await prisma.externalCalendarSource.findFirstOrThrow({ where: {
      connectionId: connection.id, providerCalendarId: replacement.id,
    } })
    await assert.rejects(save(catalog, replacementSource.id), /writable, dedicated Outlook Calendar/)

    const confirmed = await newAppointment()
    const uncertain = await newAppointment(1)
    const undispatched = await newAppointment(2)
    const fresh = await newAppointment(3)
    await prisma.externalCalendarEventLink.createMany({ data: [
      { calendarEventId: confirmed.id, providerEventId: "already-exported" },
      { calendarEventId: uncertain.id, lastErrorCode: "CREATE_UNCERTAIN" },
      { calendarEventId: undispatched.id },
    ].map((data) => ({ ...data, connectionId: connection.id, provider: "OUTLOOK", providerCalendarId })) })
    const readOnlyCatalog = [{ ...previous, canExport: false }, replacement]
    await refresh(readOnlyCatalog)
    await save(readOnlyCatalog, replacementSource.id)
    assert.equal((await prisma.calendarConnection.findUniqueOrThrow({ where: { id: connection.id } })).dedicatedCalendarId, replacement.id)
    let creates = 0
    assert.deepEqual(await sync({
      listCalendars: async () => readOnlyCatalog,
      createEvent: async ({ calendarId }) => {
        assert.equal(calendarId, replacement.id)
        return `new-export-${++creates}`
      },
    }), retry)
    assert.equal(creates, 2)
    const receipts = await prisma.externalCalendarEventLink.findMany({ where: { connectionId: connection.id } })
    assert.deepEqual(new Map(receipts.map(({ calendarEventId, providerCalendarId }) => [calendarEventId, providerCalendarId])), new Map([
      [confirmed.id, previous.id], [uncertain.id, previous.id], [undispatched.id, replacement.id], [fresh.id, replacement.id],
    ]))
    await refresh([replacement])
    assert.equal(await prisma.externalCalendarSource.count({ where: { connectionId: connection.id, providerCalendarId } }), 0)
    await refresh(catalog)
    const returned = await prisma.externalCalendarSource.findFirstOrThrow({ where: { connectionId: connection.id, providerCalendarId } })
    await assert.rejects(save(catalog, undefined, [returned.id]), /separate calendars for busy time and exports/)
    const uncertainReceipt = receipts.find(({ calendarEventId }) => calendarEventId === uncertain.id)
    const originalTransaction = outlookEventTransactionId(connection.id, previous.id, uncertainReceipt.id)
    const unexported = await newAppointment(4)
    await cancel(uncertain)
    assert.deepEqual(await sync({
      listCalendars: async () => [previous, { ...replacement, canExport: false }],
      findExportIds: async ({ calendarId, transactionIds }) => {
        assert.equal(calendarId, previous.id)
        assert.deepEqual([...transactionIds], [originalTransaction])
        return completeLookup([[originalTransaction, "recovered-original"]])
      },
    }), retry)
    assert.deepEqual(mutations, [
      ["update", previous.id, "already-exported", confirmed.startsAt],
      ["delete", previous.id, "recovered-original"],
    ])
    assert.equal(await prisma.externalCalendarEventLink.count({ where: { connectionId: connection.id, calendarEventId: unexported.id } }), 0)
  }))

test("Outlook reports only prior calendar receipts that need an update or cancellation while the calendar is read-only", fixtureOptions,
  () => withOutlookExportFixture(async ({ prisma, connection, now, providerCalendarId, newAppointment, cancel, mutations, refresh, save, sync, links }) => {
    const previous = { id: providerCalendarId, canExport: true }
    const replacement = { id: "new-outlook-export", canExport: true }
    const readOnlyCatalog = [{ ...previous, canExport: false }, replacement]
    const [unchanged, moved, cancelled] = await Promise.all([newAppointment(), newAppointment(1), newAppointment(2)])
    const ids = new Map([unchanged, moved, cancelled].map(({ startsAt }, index) => [+startsAt, `original-${index}`]))
    assert.deepEqual(await sync({ createEvent: async ({ startsAt }) => ids.get(+startsAt) }), done)
    await refresh(readOnlyCatalog)
    const replacementSource = await prisma.externalCalendarSource.findFirstOrThrow({
      where: { connectionId: connection.id, providerCalendarId: replacement.id },
    })
    await save(readOnlyCatalog, replacementSource.id)
    const listCalendars = async () => readOnlyCatalog
    assert.deepEqual(await sync({ listCalendars }), done)

    const startsAt = new Date(+moved.startsAt + 15 * 60_000)
    const endsAt = new Date(+moved.endsAt + 15 * 60_000)
    await prisma.calendarEvent.update({ where: { id: moved.id }, data: {
      startsAt, endsAt, updatedAt: new Date(+now + 60_000), appointment: { update: { startsAt, endsAt } },
    } })
    await cancel(cancelled)
    const fresh = await newAppointment(3)
    assert.deepEqual(await sync({ listCalendars, createEvent: async ({ calendarId }) => {
      assert.equal(calendarId, replacement.id)
      return "new-export"
    } }), retry)
    assert.deepEqual(mutations, [])
    assert.equal(await links(cancelled), 1)
    assert.equal(await links(fresh), 1)

    assert.deepEqual(await sync({ listCalendars: async () => [previous, replacement] }), done)
    assert.ok(mutations.some(([method, calendarId, eventId, time]) =>
      method === "update" && calendarId === previous.id && eventId === "original-1" && +time === +startsAt))
    assert.ok(mutations.some(([method, calendarId, eventId]) =>
      method === "delete" && calendarId === previous.id && eventId === "original-2"))
    assert.equal(mutations.length, 2)
    assert.equal(await links(cancelled), 0)
  }))

test("Outlook sends an undispatched export only to the selected calendar while retaining prior receipts", fixtureOptions,
  () => withOutlookExportFixture(async ({
    prisma, connection, providerCalendarId, newAppointment, outlookEventTransactionId, refresh, save, sync, mutations,
  }) => {
    const previous = { id: providerCalendarId, canExport: true }
    const replacement = { id: "selected-outlook-export", canExport: true }
    const replacementCatalog = [{ ...previous, canExport: false }, replacement]
    await refresh(replacementCatalog)
    const source = await prisma.externalCalendarSource.findFirstOrThrow({
      where: { connectionId: connection.id, providerCalendarId: replacement.id },
    })
    await save(replacementCatalog, source.id)

    const [reserved, rejected, known, uncertain] = await Promise.all(
      Array.from({ length: 4 }, (_, index) => newAppointment(index)),
    )
    // Reproduce persisted prior-calendar mappings even after the selection changed.
    const receipts = await prisma.externalCalendarEventLink.createManyAndReturn({ data: [
      { calendarEventId: reserved.id },
      { calendarEventId: rejected.id, lastErrorCode: "SYNC_FAILED" },
      { calendarEventId: known.id, providerEventId: "known-before-selection" },
      { calendarEventId: uncertain.id, lastErrorCode: "CREATE_UNCERTAIN" },
    ].map((data) => ({ ...data, connectionId: connection.id, provider: "OUTLOOK", providerCalendarId })) })
    const receiptFor = (event) => receipts.find(({ calendarEventId }) => calendarEventId === event.id)
    const transactionFor = (event, target) => outlookEventTransactionId(connection.id, target, receiptFor(event).id)
    const findExportIds = async ({ calendarId, transactionIds }) => {
      const transaction = transactionFor(uncertain, previous.id)
      assert.equal(calendarId, previous.id)
      assert.deepEqual(transactionIds, new Set([transaction]))
      return completeLookup([[transaction, "recovered-before-selection"]])
    }
    const creates = []
    const createEvent = async ({ calendarId, startsAt, transactionId }) => {
      creates.push([calendarId, startsAt, transactionId])
      return `created-after-selection-${creates.length}`
    }

    assert.deepEqual(await sync({
      listCalendars: async () => [previous, { ...replacement, canExport: false }], findExportIds, createEvent,
    }), retry)
    assert.deepEqual(creates, [])
    assert.deepEqual(new Set(mutations), new Set([
      ["update", previous.id, "known-before-selection", known.startsAt],
      ["update", previous.id, "recovered-before-selection", uncertain.startsAt],
    ]))
    assert.deepEqual(await sync({ listCalendars: async () => [previous, replacement], findExportIds, createEvent }), done)
    assert.deepEqual(new Set(creates), new Set([
      [replacement.id, reserved.startsAt, transactionFor(reserved, replacement.id)],
      [replacement.id, rejected.startsAt, transactionFor(rejected, replacement.id)],
    ]))
    assert.deepEqual(new Map((await prisma.externalCalendarEventLink.findMany({ where: { connectionId: connection.id } }))
      .map(({ id, providerCalendarId: calendarId }) => [id, calendarId])), new Map([
      [receiptFor(reserved).id, replacement.id], [receiptFor(rejected).id, replacement.id],
      [receiptFor(known).id, previous.id], [receiptFor(uncertain).id, previous.id],
    ]))
  }))

test("Outlook retires only safe intents and updates existing exports beyond the initial booking window", fixtureOptions,
  () => withOutlookExportFixture(async ({
    prisma, connection, providerCalendarId, now, newAppointment, cancel, links, mutations, sync, OutlookCalendarRequestError,
  }) => {
    const fartherStart = new Date(+now + 270 * 86_400_000)
    const fartherEnd = new Date(+fartherStart + 1_800_000)

    const undispatched = await newAppointment()
    await prisma.externalCalendarEventLink.create({ data: {
      connectionId: connection.id, calendarEventId: undispatched.id, provider: "OUTLOOK", providerCalendarId,
    } })
    await cancel(undispatched)
    assert.deepEqual(await sync(), done)
    assert.equal(await links(undispatched), 0)

    const rejected = await newAppointment()
    assert.deepEqual(await sync({ createEvent: async () => { throw new OutlookCalendarRequestError(400) } }), retry)
    await cancel(rejected)
    assert.deepEqual(await sync(), done)
    assert.equal(await links(rejected), 0)

    const rescheduled = await newAppointment()
    assert.deepEqual(await sync({ createEvent: async () => "original-outlook-id" }), done)
    await prisma.calendarEvent.update({ where: { id: rescheduled.id }, data: {
      startsAt: fartherStart, endsAt: fartherEnd, updatedAt: new Date(+now + 60_000),
      appointment: { update: { startsAt: fartherStart, endsAt: fartherEnd } },
    } })
    assert.deepEqual(await sync(), done)
    assert.deepEqual(mutations, [["update", providerCalendarId, "original-outlook-id", fartherStart]])

    const lost = await newAppointment()
    let transaction
    assert.deepEqual(await sync({ createEvent: async ({ transactionId }) => {
      transaction = transactionId
      throw new Error("Synthetic Graph write with a lost response.")
    } }), retry)
    assert.deepEqual(await sync({ createEvent: async () => { throw new OutlookCalendarRequestError(400) } }), retry)
    await cancel(lost)
    assert.deepEqual(await sync(), reconciliation)
    assert.equal(await links(lost), 1)
    assert.deepEqual(await sync({ findExportIds: async () => completeLookup([[transaction, "recovered-outlook-id"]]) }), done)
    assert.equal(await links(lost), 0)
    assert.deepEqual(mutations.map((mutation) => mutation.slice(0, 3)), [
      ["update", providerCalendarId, "original-outlook-id"],
      ["delete", providerCalendarId, "recovered-outlook-id"],
    ])
  }))

test("Outlook rechecks the window under the export claim while retaining prior receipt recovery", fixtureOptions,
  () => withOutlookExportFixture(async ({
    prisma, connection, providerCalendarId, now, newAppointment, sync, outlookEventTransactionId,
  }) => {
    const [known, future, expired, uncertain, ordinary] = await Promise.all(
      Array.from({ length: 5 }, (_, index) => newAppointment(index)),
    )
    const common = { connectionId: connection.id, provider: "OUTLOOK", providerCalendarId }
    await prisma.externalCalendarEventLink.create({ data: {
      ...common, calendarEventId: known.id, providerEventId: "known-event", updatedAt: new Date(+now - 120_000),
    } })
    const lost = await prisma.externalCalendarEventLink.create({ data: {
      ...common, calendarEventId: uncertain.id, lastErrorCode: "CREATE_UNCERTAIN", updatedAt: new Date(+now - 60_000),
    } })
    const move = ({ id }, startsAt, endsAt) => prisma.calendarEvent.update({ where: { id }, data: {
      startsAt, endsAt, appointment: { update: { startsAt, endsAt } },
    } })
    const duration = 30 * 60_000
    const boundary = calendarSyncWindow(now).endsAt
    const recoveredStart = new Date(+boundary + 2 * duration)
    const transaction = outlookEventTransactionId(connection.id, providerCalendarId, lost.id)
    const updates = []
    const creates = []
    const createEvent = async ({ startsAt }) => {
      creates.push(startsAt)
      return "new-event-" + creates.length
    }
    assert.deepEqual(await sync({
      updateEvent: async ({ eventId, startsAt }) => {
        updates.push([eventId, startsAt])
        if (eventId === "known-event") {
          await move(future, boundary, new Date(+boundary + duration))
          await move(expired, new Date(+now - duration), now)
          await move(uncertain, recoveredStart, new Date(+recoveredStart + duration))
        }
      },
      findExportIds: async ({ transactionIds }) => {
        assert.deepEqual([...transactionIds], [transaction])
        return completeLookup([[transaction, "recovered-event"]])
      },
      createEvent,
    }), done)
    assert.deepEqual(updates, [["known-event", known.startsAt], ["recovered-event", recoveredStart]])
    assert.deepEqual(creates, [ordinary.startsAt])
    const firstCreates = await prisma.externalCalendarEventLink.findMany({
      where: { connectionId: connection.id, calendarEventId: { in: [future.id, expired.id] } },
      select: { providerEventId: true, lastErrorCode: true },
    })
    assert.deepEqual(firstCreates, Array.from({ length: 2 }, () => ({ providerEventId: null, lastErrorCode: null })))

    await move(future, future.startsAt, future.endsAt)
    assert.deepEqual(await sync({ createEvent }), done)
    assert.deepEqual(creates, [ordinary.startsAt, future.startsAt])
  }))

test("Outlook rotates a full batch of unresolved retirements and later deletes an exact recovered event", fixtureOptions,
  () => withOutlookExportFixture(async ({
    prisma, connection, otherOwnerId, providerCalendarId, now, newAppointment, cancel, mutations, sync, outlookEventTransactionId,
  }) => {
    const retired = []
    for (let index = 0; index < 15; index++) {
      const event = await newAppointment()
      await cancel(event)
      retired.push(await prisma.externalCalendarEventLink.create({ data: {
        connectionId: connection.id, calendarEventId: event.id, provider: "OUTLOOK", providerCalendarId,
        lastErrorCode: index % 2 ? "CREATE_UNCERTAIN" : "CREATE_STARTING", updatedAt: new Date(+now - 120_000),
      } }))
    }
    const healthy = await newAppointment()
    await prisma.user.create({ data: { id: otherOwnerId, email: `${otherOwnerId}@example.invalid` } })
    const otherConnection = await prisma.calendarConnection.create({ data: {
      userId: otherOwnerId, provider: "OUTLOOK", providerAccountId: "other-synthetic-mailbox",
      dedicatedCalendarId: "other-isolated-calendar", encryptedRefreshToken: "other-synthetic-refresh",
      encryptedAccessToken: "other-synthetic-access",
    } })
    const otherLink = await prisma.externalCalendarEventLink.create({ data: {
      connectionId: otherConnection.id, calendarEventId: retired[0].calendarEventId,
      provider: "OUTLOOK", providerCalendarId: otherConnection.dedicatedCalendarId, lastErrorCode: "CREATE_UNCERTAIN",
    } })

    const transactionFor = ({ id }) => outlookEventTransactionId(connection.id, providerCalendarId, id)
    const allRetiredTransactions = new Set(retired.map(transactionFor))
    const scans = []
    const runSync = (recovered = new Map()) => sync({
      findExportIds: async ({ calendarId, accessToken, transactionIds }) => {
        assert.equal(calendarId, providerCalendarId)
        assert.equal(accessToken, "synthetic-token")
        scans.push(transactionIds)
        return completeLookup([...recovered].filter(([transaction]) => transactionIds.has(transaction)))
      },
      createEvent: async ({ calendarId, accessToken }) => {
        mutations.push(["create", calendarId, accessToken])
        return "healthy-outlook-event"
      },
    })

    assert.deepEqual(await runSync(), { ...reconciliation, more: true })
    assert.deepEqual(scans[0], allRetiredTransactions)
    assert.deepEqual(mutations, [])
    assert.deepEqual(await runSync(), reconciliation)
    assert.deepEqual(mutations, [["create", providerCalendarId, "synthetic-token"]])
    assert.equal(scans[1].size, 14)
    assert.ok([...scans[1]].every((transaction) => allRetiredTransactions.has(transaction)))
    const healthyMapping = await prisma.externalCalendarEventLink.findUniqueOrThrow({
      where: { connectionId_calendarEventId: { connectionId: connection.id, calendarEventId: healthy.id } },
    })
    assert.equal(healthyMapping.providerEventId, "healthy-outlook-event")

    assert.deepEqual(await runSync(new Map([[transactionFor(retired[0]), "recovered-retired-event"]])), reconciliation)
    assert.deepEqual(scans[2], allRetiredTransactions)
    assert.deepEqual(mutations, [
      ["create", providerCalendarId, "synthetic-token"],
      ["delete", providerCalendarId, "recovered-retired-event"],
    ])
    const remaining = await prisma.externalCalendarEventLink.findMany({
      where: { connectionId: connection.id, providerEventId: null },
    })
    assert.deepEqual(new Set(remaining.map(transactionFor)), new Set(retired.slice(1).map(transactionFor)))
    assert.ok(remaining.every((link) => link.providerCalendarId === providerCalendarId))
    assert.ok(remaining.every((link) => link.lastErrorCode === "CREATE_RECONCILIATION_REQUIRED"))
    assert.deepEqual(await prisma.calendarConnection.findUnique({ where: { id: otherConnection.id } }), otherConnection)
    assert.deepEqual(await prisma.externalCalendarEventLink.findUnique({ where: { id: otherLink.id } }), otherLink)
  }))

test("Outlook reports an unselected reconciliation receipt after all selected retirements recover", fixtureOptions,
  () => withOutlookExportFixture(async ({ prisma, connection, providerCalendarId, now, newAppointment, cancel, mutations, sync, outlookEventTransactionId }) => {
    for (let index = 0; index < 16; index++) {
      const event = await newAppointment()
      await cancel(event)
      await prisma.externalCalendarEventLink.create({ data: {
        connectionId: connection.id, calendarEventId: event.id, provider: "OUTLOOK", providerCalendarId,
        lastErrorCode: "CREATE_RECONCILIATION_REQUIRED", updatedAt: new Date(+now - 120_000 + index),
      } })
    }
    const findExportIds = async ({ transactionIds }) => completeLookup([...transactionIds].map((id) => [id, `recovered-${id}`]))
    assert.deepEqual(await sync({ findExportIds }), reconciliation)
    assert.equal(mutations.length, 15)
    const remaining = await prisma.externalCalendarEventLink.findFirstOrThrow({ where: { connectionId: connection.id } })
    assert.deepEqual(await sync({ findExportIds }), done)
    assert.equal(mutations.length, 16)
    assert.deepEqual(mutations.at(-1), ["delete", providerCalendarId,
      `recovered-${outlookEventTransactionId(connection.id, providerCalendarId, remaining.id)}`])
  }))

test("Outlook leaves an active first-dispatch receipt for its original sync", fixtureOptions,
  () => withOutlookExportFixture(async ({
    prisma, connection, providerCalendarId, newAppointment, cancel, mutations, sync, outlookEventTransactionId,
  }) => {
    const event = await newAppointment()
    await cancel(event)
    const receipt = await prisma.externalCalendarEventLink.create({ data: {
      connectionId: connection.id, calendarEventId: event.id, provider: "OUTLOOK", providerCalendarId,
      lastErrorCode: "CREATE_STARTING",
    } })
    const transaction = outlookEventTransactionId(connection.id, providerCalendarId, receipt.id)

    assert.deepEqual(await sync(), retry)
    assert.deepEqual(await sync({ findExportIds: async () => completeLookup([[transaction, "just-created-event"]]) }), retry)
    assert.deepEqual(mutations, [])
    assert.deepEqual(await prisma.externalCalendarEventLink.findUnique({ where: { id: receipt.id } }), receipt)
  }))

test("Outlook settles a found receipt and continues exact exports when recovery exceeds the page limit", fixtureOptions,
  () => withOutlookExportFixture(async ({
    prisma, connection, providerCalendarId, now, newAppointment, cancel, links, mutations, sync,
    createOutlookCalendarAdapter, outlookEventTransactionId,
  }) => {
    const [uncertain, uncertainRetired, known, knownRetired, fresh, early] = await Promise.all(
      Array.from({ length: 6 }, (_, index) => newAppointment(index)),
    )
    await cancel(uncertainRetired)
    await cancel(knownRetired)
    const receipts = await prisma.externalCalendarEventLink.createManyAndReturn({ data: [
      { calendarEventId: uncertain.id, lastErrorCode: "CREATE_UNCERTAIN" },
      { calendarEventId: uncertainRetired.id, lastErrorCode: "CREATE_UNCERTAIN" },
      { calendarEventId: known.id, providerEventId: "known-update" },
      { calendarEventId: knownRetired.id, providerEventId: "known-retirement" },
      { calendarEventId: early.id, lastErrorCode: "CREATE_UNCERTAIN" },
    ].map((data) => ({ ...data, connectionId: connection.id, provider: "OUTLOOK", providerCalendarId, updatedAt: new Date(+now - 60_000) })) })
    const receiptFor = ({ id }) => receipts.find(({ calendarEventId }) => calendarEventId === id)
    const transactionFor = (event) => outlookEventTransactionId(connection.id, providerCalendarId, receiptFor(event).id)
    const pages = []
    const { findExportIds } = createOutlookCalendarAdapter(async (url, { method }) => {
      assert.equal(method, "GET")
      assert.equal(url.origin, "https://graph.microsoft.com")
      assert.equal(url.pathname, `/v1.0/me/calendars/${providerCalendarId}/events`)
      assert.equal(url.searchParams.get("$select"), "id,transactionId")
      const page = Number(url.searchParams.get("$skip") ?? 0)
      pages.push(page)
      const next = new URL(url)
      next.searchParams.set("$skip", String(page + 1))
      const value = page === 4 ? [{ id: "early-recovery", transactionId: transactionFor(early) }] : []
      return Response.json({ value, "@odata.nextLink": next.href })
    })
    const creates = []
    assert.deepEqual(await sync({ findExportIds, createEvent: async ({ startsAt }) => {
      creates.push(startsAt)
      return "fresh-export"
    } }), retry)
    assert.deepEqual(pages, Array.from({ length: 30 }, (_, index) => index))
    assert.deepEqual(creates, [fresh.startsAt])
    assert.deepEqual(new Set(mutations), new Set([
      ["update", providerCalendarId, "known-update", known.startsAt],
      ["delete", providerCalendarId, "known-retirement"],
      ["update", providerCalendarId, "early-recovery", early.startsAt],
    ]))
    assert.equal(await links(knownRetired), 0)
    const remaining = await prisma.externalCalendarEventLink.findMany({ where: { connectionId: connection.id, providerEventId: null } })
    assert.deepEqual(new Set(remaining.map(({ id }) => id)), new Set([receiptFor(uncertain).id, receiptFor(uncertainRetired).id]))
    assert.ok(remaining.every((link) => link.lastErrorCode === "CREATE_UNCERTAIN" && link.updatedAt > receiptFor({ id: link.calendarEventId }).updatedAt))

    assert.deepEqual(await sync({ findExportIds: async () => completeLookup([
      [transactionFor(uncertain), "recovered-update"], [transactionFor(uncertainRetired), "recovered-retirement"],
    ]) }), done)
    assert.deepEqual(new Set(mutations.slice(3)), new Set([
      ["update", providerCalendarId, "recovered-update", uncertain.startsAt],
      ["delete", providerCalendarId, "recovered-retirement"],
    ]))
    assert.equal(await links(uncertainRetired), 0)
  }))

test("an Outlook recovery timeout leaves another calendar able to recover its exact event", fixtureOptions,
  (t) => withOutlookExportFixture(async ({ prisma, connection, providerCalendarId, now, newAppointment, cancel, sync, links,
    mutations, outlookEventTransactionId,
  }) => {
    const healthyCalendarId = "returning-outlook-calendar"
    const waitingCalendarId = "waiting-outlook-calendar"
    const events = await Promise.all(Array.from({ length: 16 }, (_, index) => newAppointment(index)))
    const slow = events.slice(0, 14)
    const [healthy, waiting] = events.slice(14)
    await Promise.all([cancel(healthy), cancel(waiting)])
    const receipts = await prisma.externalCalendarEventLink.createManyAndReturn({ data: [
      ...slow.map(({ id }) => ({ calendarEventId: id, providerCalendarId, updatedAt: new Date(+now - 120_000) })),
      { calendarEventId: healthy.id, providerCalendarId: healthyCalendarId, updatedAt: new Date(+now - 60_000) },
      { calendarEventId: waiting.id, providerCalendarId: waitingCalendarId, updatedAt: new Date(+now - 30_000) },
    ].map((data) => ({ ...data, connectionId: connection.id, provider: "OUTLOOK", lastErrorCode: "CREATE_UNCERTAIN" })) })
    const forEvent = (event) => receipts.find(({ calendarEventId }) => calendarEventId === event.id)
    const knownTransactions = new Map([healthy, waiting].map((event) => {
      const { providerCalendarId: id, id: receiptId } = forEvent(event)
      return [id, outlookEventTransactionId(connection.id, id, receiptId)]
    }))
    const timeout = AbortSignal.timeout
    t.mock.method(AbortSignal, "timeout", (ms) => timeout(ms <= 10_000 ? 35 : ms))
    const attempted = []
    const slowAborts = []
    const runSync = () => sync({
      listCalendars: async () => [providerCalendarId, healthyCalendarId, waitingCalendarId].map((id) => ({ id, canExport: true })),
      findExportIds: async ({ calendarId, signal, transactionIds }) => {
        signal.throwIfAborted()
        attempted.push(calendarId)
        if (calendarId === providerCalendarId) {
          try {
            await delay(500, undefined, { signal })
          } catch (error) {
            slowAborts.push(signal.aborted)
            throw error
          }
          throw new Error("The slow Outlook lookup should have timed out.")
        }
        const transactionId = knownTransactions.get(calendarId)
        assert.deepEqual([...transactionIds], [transactionId])
        return completeLookup([[transactionId, calendarId + "-recovered"]])
      },
    })
    assert.deepEqual(await runSync(), { ...retry, more: true })
    assert.deepEqual(slowAborts, [true])
    assert.deepEqual(attempted, [providerCalendarId, healthyCalendarId])
    assert.deepEqual(mutations, [["delete", healthyCalendarId, healthyCalendarId + "-recovered"]])
    assert.equal(await links(healthy), 0)
    const read = (event) => prisma.externalCalendarEventLink.findUniqueOrThrow({ where: { id: forEvent(event).id } })
    assert.deepEqual(await read(waiting), forEvent(waiting))
    const pending = await read(slow[0])
    assert.equal(pending.providerEventId, null)
    assert.equal(pending.lastErrorCode, "CREATE_UNCERTAIN")
    assert.ok(pending.updatedAt > forEvent(slow[0]).updatedAt)

    assert.deepEqual(await runSync(), retry)
    assert.deepEqual(slowAborts, [true, true])
    assert.deepEqual(attempted.slice(2), [waitingCalendarId, providerCalendarId])
    assert.deepEqual(mutations.slice(1), [["delete", waitingCalendarId, waitingCalendarId + "-recovered"]])
    assert.equal(await links(waiting), 0)
  }))

test("Outlook requires lookup evidence for the latest ambiguous mapping revision", fixtureOptions,
  () => withOutlookExportFixture(async ({ prisma, connection, providerCalendarId, now, newAppointment, sync }) => {
    const uncertain = await newAppointment()
    const receipt = await prisma.externalCalendarEventLink.create({ data: {
      connectionId: connection.id, calendarEventId: uncertain.id, provider: "OUTLOOK", providerCalendarId,
      lastErrorCode: "CREATE_UNCERTAIN", updatedAt: new Date(+now - 60_000),
    } })

    let creates = 0
    assert.deepEqual(await sync({
      findExportIds: async () => {
        await prisma.externalCalendarEventLink.update({
          where: { id: receipt.id }, data: { updatedAt: now },
        })
        return completeLookup()
      },
      createEvent: async () => { creates++; return "must-not-replay" },
    }), retry)
    assert.equal(creates, 0)
    assert.deepEqual(await sync({
      createEvent: async () => { creates++; return "current-replay" },
    }), done)
    assert.equal(creates, 1)
  }))

test("Outlook does not replay a fresh candidate that became ambiguous after reservation", fixtureOptions,
  () => withOutlookExportFixture(async ({ prisma, connection, providerCalendarId, now, newAppointment, sync }) => {
    const known = await newAppointment()
    const fresh = await newAppointment(1)
    const common = { connectionId: connection.id, provider: "OUTLOOK", providerCalendarId }
    await prisma.externalCalendarEventLink.create({ data: {
      ...common, calendarEventId: known.id, providerEventId: "known-export", updatedAt: new Date(+now - 120_000),
    } })
    const freshLink = await prisma.externalCalendarEventLink.create({ data: {
      ...common, calendarEventId: fresh.id, updatedAt: new Date(+now - 60_000),
    } })
    const calls = []
    assert.deepEqual(await sync({
      updateEvent: async ({ eventId }) => {
        calls.push(eventId)
        await prisma.externalCalendarEventLink.update({
          where: { id: freshLink.id }, data: { lastErrorCode: "CREATE_UNCERTAIN" },
        })
      },
      createEvent: async () => { calls.push("unexpected-replay"); return "unexpected-replay" },
    }), retry)
    assert.deepEqual(calls, ["known-export"])
    const remaining = await prisma.externalCalendarEventLink.findUniqueOrThrow({ where: { id: freshLink.id } })
    assert.equal(remaining.lastErrorCode, "CREATE_UNCERTAIN")
    assert.equal(remaining.providerEventId, null)
  }))
