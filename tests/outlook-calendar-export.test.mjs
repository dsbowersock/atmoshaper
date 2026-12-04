import assert from "node:assert/strict"
import { randomUUID } from "node:crypto"
import { registerHooks } from "node:module"
import test from "node:test"
import { isBrowserQaDatabaseTargetAuthorized } from "../scripts/assert-browser-qa-database-target.mjs"

const fixtureOptions = {
  skip: !isBrowserQaDatabaseTargetAuthorized() && "Requires an authorized disposable PostgreSQL database.",
}

async function withOutlookExportFixture(runTest) {
  const hooks = registerHooks({ resolve(specifier, context, nextResolve) {
    if (specifier === "server-only") return { url: "data:text/javascript,export%20%7B%7D", shortCircuit: true }
    return nextResolve(specifier, context)
  } })
  const { prisma } = await import("../lib/prisma.ts")
  const { createOutlookCalendarAdapter, OutlookCalendarRequestError, outlookEventTransactionId } = await import("../lib/outlook-calendar-adapter.ts")
  const { decryptCalendarSyncSecret, encryptCalendarSyncSecret } = await import("../lib/calendar-sync-secrets.ts")
  const { exportOutlookAppointments } = await import("../lib/outlook-calendar-export.ts")
  const { disconnectOutlookCalendar, prepareOutlookSync, refreshOutlookBusyTime, saveOutlookCalendarSettings } = await import("../lib/outlook-calendar-connection.ts")
  Object.assign(process.env, {
    OUTLOOK_CALENDAR_ENABLED: "true",
    OUTLOOK_CALENDAR_CLIENT_ID: "synthetic-client",
    OUTLOOK_CALENDAR_CLIENT_SECRET: "synthetic-secret",
    OUTLOOK_CALENDAR_REDIRECT_URI: "http://127.0.0.1:3000/api/calendar/outlook/callback",
    CALENDAR_SYNC_ENCRYPTION_KEY: Buffer.alloc(32, 23).toString("base64"),
  })
  const run = randomUUID()
  const ownerId = `outlook-export-${run}`
  const otherOwnerId = `outlook-other-${run}`
  const now = new Date()
  const startsAt = new Date(+now + 2 * 86_400_000)
  const endsAt = new Date(+startsAt + 1_800_000)
  const providerCalendarId = "isolated-outlook-export"
  let practiceId

  try {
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
      findExportIds: async () => new Map(),
      createEvent: async () => { throw new Error("Unexpected Outlook create.") },
      updateEvent: async ({ calendarId, eventId, startsAt }) => { mutations.push(["update", calendarId, eventId, startsAt]) },
      deleteEvent: async ({ calendarId, eventId }) => { mutations.push(["delete", calendarId, eventId]) },
    }
    const sync = (overrides) => exportOutlookAppointments({ key, now, adapter: { ...adapter, ...overrides } })
    const refresh = (catalog) => refreshOutlookBusyTime({ key, now, adapter: { ...adapter, listCalendars: async () => catalog } })
    const save = (catalog, targetSourceId, sourceIds = []) => saveOutlookCalendarSettings({
      key, sourceIds, targetSourceId, adapter: { ...adapter, listCalendars: async () => catalog },
    })

    await runTest({
      prisma, connection, otherOwnerId, providerCalendarId, now, newAppointment, cancel, links, mutations, sync,
      createOutlookCalendarAdapter, OutlookCalendarRequestError, outlookEventTransactionId, refresh, save,
      encryptCalendarSyncSecret, decryptCalendarSyncSecret,
      prepare: (options) => prepareOutlookSync(key, options), disconnect: () => disconnectOutlookCalendar(key),
    })
  } finally {
    if (practiceId) await prisma.practice.delete({ where: { id: practiceId } })
    await prisma.user.deleteMany({ where: { id: { in: [ownerId, otherOwnerId] } } })
    await prisma.$disconnect()
    hooks.deregister()
  }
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

test("Outlook token refresh shares a concurrent winner without holding its connection lock", fixtureOptions,
  () => withOutlookExportFixture(async ({ prisma, connection, prepare, encryptCalendarSyncSecret, decryptCalendarSyncSecret }) => {
    const refreshToken = "synthetic-original-refresh"
    await prisma.calendarConnection.update({ where: { id: connection.id }, data: {
      encryptedRefreshToken: encryptCalendarSyncSecret(refreshToken),
      accessTokenExpiresAt: null,
    } })
    const entered = Promise.withResolvers()
    const resume = Promise.withResolvers()
    const token = (name) => ({
      accessToken: name, refreshToken: `${name}-refresh`, expiresAt: new Date(Date.now() + 600_000), grantedScopes: "User.Read Calendars.ReadWrite",
    })
    const first = prepare({
      refreshToken: async (_config, original) => {
        assert.equal(original, refreshToken)
        entered.resolve()
        await resume.promise
        return token("old-flight")
      },
      accountId: async () => connection.providerAccountId,
    })
    try {
      await whileProviderIsPaused(entered.promise)
      const winner = await whileProviderIsPaused(prepare({
        refreshToken: async (_config, original) => {
          assert.equal(original, refreshToken)
          return token("accepted-flight")
        },
        accountId: async () => connection.providerAccountId,
      }))
      assert.equal(winner.accessToken, "accepted-flight")
    } finally {
      resume.resolve()
      await first
    }
    assert.equal((await first).accessToken, "accepted-flight")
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
    const entered = Promise.withResolvers()
    const resume = Promise.withResolvers()
    const stale = assert.rejects(prepare({
      refreshToken: async () => {
        entered.resolve()
        await resume.promise
        return { accessToken: "stale-access", refreshToken: "stale-refresh", expiresAt: new Date(Date.now() + 600_000), grantedScopes: "" }
      },
      accountId: async () => connection.providerAccountId,
    }), /active Outlook Calendar connection/)
    try {
      await whileProviderIsPaused(entered.promise)
      await whileProviderIsPaused(disconnect())
    } finally {
      resume.resolve()
      await Promise.allSettled([stale])
    }
    await stale
    const saved = await prisma.calendarConnection.findUniqueOrThrow({ where: { id: connection.id } })
    assert.deepEqual([saved.status, saved.encryptedRefreshToken, saved.encryptedAccessToken], ["DISCONNECTED", "", null])
  }))

test("a local cancellation proceeds during an Outlook create and the next sync removes the exact event", fixtureOptions,
  () => withOutlookExportFixture(async ({ prisma, connection, newAppointment, cancel, disconnect, links, mutations, providerCalendarId, refresh, save, sync }) => {
    const event = await newAppointment()
    const entered = Promise.withResolvers()
    const resume = Promise.withResolvers()
    const first = sync({ createEvent: async () => {
      entered.resolve()
      await resume.promise
      return "created-before-reconciliation"
    } })
    let cancellation
    try {
      await whileProviderIsPaused(entered.promise)
      cancellation = cancel(event)
      await whileProviderIsPaused(cancellation)
      await assert.rejects(whileProviderIsPaused(disconnect()), /current Outlook export/)
      assert.equal((await prisma.calendarConnection.findUniqueOrThrow({ where: { id: connection.id } })).status, "ACTIVE")
      const replacement = [{ id: "replacement-outlook-export", label: "Replacement", canExport: true }]
      await whileProviderIsPaused(refresh(replacement))
      const source = await prisma.externalCalendarSource.findFirstOrThrow({ where: { connectionId: connection.id, providerCalendarId: replacement[0].id } })
      await assert.rejects(whileProviderIsPaused(save(replacement, source.id)), /current Outlook export/)
      assert.equal((await prisma.calendarConnection.findUniqueOrThrow({ where: { id: connection.id } })).dedicatedCalendarId, providerCalendarId)
      assert.deepEqual(await whileProviderIsPaused(sync()), retry)
    } finally {
      resume.resolve()
      await Promise.all([first, cancellation])
    }
    assert.deepEqual(await first, done)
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
    const entered = Promise.withResolvers()
    const resume = Promise.withResolvers()
    const first = sync({ updateEvent: async ({ startsAt }) => {
      assert.deepEqual(startsAt, firstTime.startsAt)
      entered.resolve()
      await resume.promise
    } })
    let secondMove
    try {
      await whileProviderIsPaused(entered.promise)
      secondMove = move(9, 120_000)
      await whileProviderIsPaused(secondMove)
    } finally {
      resume.resolve()
      await Promise.all([first, secondMove])
    }
    const secondTime = await secondMove
    assert.deepEqual(await first, done)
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
      updateEvent: notFound,
      hasEvent: async () => false,
      findExportIds: async () => new Map([[originalTransaction, "recovered-remote-event"]]),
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
        return new Map()
      },
    }), retry)
    const replacement = await prisma.externalCalendarEventLink.findUniqueOrThrow({ where })
    assert.notEqual(replacement.id, originalMapping.id)
    assert.equal(replacement.providerEventId, null)
    assert.deepEqual(await sync({ createEvent: async (request) => {
      assert.equal(request.calendarId, providerCalendarId)
      assert.deepEqual([request.startsAt, request.endsAt], [startsAt, endsAt])
      assert.equal(request.transactionId, outlookEventTransactionId(connection.id, providerCalendarId, replacement.id))
      assert.notEqual(request.transactionId, originalTransaction)
      return "replacement-remote-event"
    } }), done)
    assert.equal((await prisma.externalCalendarEventLink.findUniqueOrThrow({ where })).providerEventId, "replacement-remote-event")
  }))

test("Outlook replacement requires a missing pin and keeps confirmed or ambiguous receipts on the original calendar", fixtureOptions,
  () => withOutlookExportFixture(async ({ prisma, connection, providerCalendarId, newAppointment, refresh, save, sync }) => {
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
    await refresh([replacement])
    assert.equal(await prisma.externalCalendarSource.count({ where: { connectionId: connection.id, providerCalendarId } }), 0)
    await save([replacement], replacementSource.id)
    let creates = 0
    assert.deepEqual(await sync({
      listCalendars: async () => [replacement],
      createEvent: async ({ calendarId }) => {
        assert.equal(calendarId, replacement.id)
        return `new-export-${++creates}`
      },
    }), done)
    assert.equal(creates, 2)
    const receipts = await prisma.externalCalendarEventLink.findMany({ where: { connectionId: connection.id } })
    assert.deepEqual(new Map(receipts.map(({ calendarEventId, providerCalendarId }) => [calendarEventId, providerCalendarId])), new Map([
      [confirmed.id, previous.id], [uncertain.id, previous.id], [undispatched.id, replacement.id], [fresh.id, replacement.id],
    ]))
    await refresh(catalog)
    const returned = await prisma.externalCalendarSource.findFirstOrThrow({ where: { connectionId: connection.id, providerCalendarId } })
    await assert.rejects(save(catalog, undefined, [returned.id]), /separate calendars for busy time and exports/)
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
    assert.deepEqual(await sync({ findExportIds: async () => new Map([[transaction, "recovered-outlook-id"]]) }), done)
    assert.equal(await links(lost), 0)
    assert.deepEqual(mutations.map((mutation) => mutation.slice(0, 3)), [
      ["update", providerCalendarId, "original-outlook-id"],
      ["delete", providerCalendarId, "recovered-outlook-id"],
    ])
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
        return new Map([...recovered].filter(([transaction]) => transactionIds.has(transaction)))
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
    const findExportIds = async ({ transactionIds }) => new Map([...transactionIds].map((id) => [id, `recovered-${id}`]))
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
    assert.deepEqual(await sync({ findExportIds: async () => new Map([[transaction, "just-created-event"]]) }), retry)
    assert.deepEqual(mutations, [])
    assert.deepEqual(await prisma.externalCalendarEventLink.findUnique({ where: { id: receipt.id } }), receipt)
  }))

test("Outlook continues exact exports when ambiguous recovery exceeds the Graph page limit", fixtureOptions,
  () => withOutlookExportFixture(async ({
    prisma, connection, providerCalendarId, now, newAppointment, cancel, links, mutations, sync,
    createOutlookCalendarAdapter, outlookEventTransactionId,
  }) => {
    const [uncertain, uncertainRetired, known, knownRetired, fresh] = await Promise.all(
      Array.from({ length: 5 }, (_, index) => newAppointment(index)),
    )
    await cancel(uncertainRetired)
    await cancel(knownRetired)
    const receipts = await prisma.externalCalendarEventLink.createManyAndReturn({ data: [
      { calendarEventId: uncertain.id, lastErrorCode: "CREATE_UNCERTAIN" },
      { calendarEventId: uncertainRetired.id, lastErrorCode: "CREATE_UNCERTAIN" },
      { calendarEventId: known.id, providerEventId: "known-update" },
      { calendarEventId: knownRetired.id, providerEventId: "known-retirement" },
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
      return Response.json({ value: [], "@odata.nextLink": next.href })
    })
    const creates = []
    assert.deepEqual(await sync({ findExportIds, createEvent: async ({ startsAt }) => {
      creates.push(startsAt)
      return "fresh-export"
    } }), retry)
    assert.deepEqual(pages, Array.from({ length: 30 }, (_, index) => index))
    assert.deepEqual(creates, [fresh.startsAt])
    assert.deepEqual(new Set(mutations.map((mutation) => mutation[2])), new Set(["known-update", "known-retirement"]))
    assert.equal(await links(knownRetired), 0)
    const remaining = await prisma.externalCalendarEventLink.findMany({ where: { connectionId: connection.id, providerEventId: null } })
    assert.deepEqual(new Set(remaining.map(({ id }) => id)), new Set([receiptFor(uncertain).id, receiptFor(uncertainRetired).id]))
    assert.ok(remaining.every((link) => link.lastErrorCode === "CREATE_UNCERTAIN" && link.updatedAt > receiptFor({ id: link.calendarEventId }).updatedAt))

    assert.deepEqual(await sync({ findExportIds: async () => new Map([
      [transactionFor(uncertain), "recovered-update"], [transactionFor(uncertainRetired), "recovered-retirement"],
    ]) }), done)
    assert.deepEqual(new Set(mutations.slice(2).map((mutation) => mutation[2])), new Set(["recovered-update", "recovered-retirement"]))
    assert.equal(await links(uncertainRetired), 0)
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
        return new Map()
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
