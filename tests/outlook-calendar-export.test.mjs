import assert from "node:assert/strict"
import { randomUUID } from "node:crypto"
import { registerHooks } from "node:module"
import test from "node:test"
import { isBrowserQaDatabaseTargetAuthorized } from "../scripts/assert-browser-qa-database-target.mjs"

test("Outlook retires only safe intents and updates existing exports beyond the initial booking window", {
  skip: !isBrowserQaDatabaseTargetAuthorized() && "Requires an authorized disposable PostgreSQL database.",
}, async () => {
  const hooks = registerHooks({ resolve(specifier, context, nextResolve) {
    if (specifier === "server-only") return { url: "data:text/javascript,export%20%7B%7D", shortCircuit: true }
    return nextResolve(specifier, context)
  } })
  const { prisma } = await import("../lib/prisma.ts")
  const { OutlookCalendarRequestError } = await import("../lib/outlook-calendar-adapter.ts")
  const { encryptCalendarSyncSecret } = await import("../lib/calendar-sync-secrets.ts")
  const { exportOutlookAppointments } = await import("../lib/outlook-calendar-export.ts")
  Object.assign(process.env, {
    OUTLOOK_CALENDAR_ENABLED: "true",
    OUTLOOK_CALENDAR_CLIENT_ID: "synthetic-client",
    OUTLOOK_CALENDAR_CLIENT_SECRET: "synthetic-secret",
    OUTLOOK_CALENDAR_REDIRECT_URI: "http://127.0.0.1:3000/api/calendar/outlook/callback",
    CALENDAR_SYNC_ENCRYPTION_KEY: Buffer.alloc(32, 23).toString("base64"),
  })
  const run = randomUUID()
  const ownerId = `outlook-export-${run}`
  const now = new Date()
  const startsAt = new Date(+now + 2 * 86_400_000)
  const endsAt = new Date(+startsAt + 1_800_000)
  const fartherStart = new Date(+now + 270 * 86_400_000)
  const fartherEnd = new Date(+fartherStart + 1_800_000)
  const providerCalendarId = "isolated-outlook-export"
  const done = { more: false, incomplete: false }
  const retry = { more: false, incomplete: true }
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
    const newAppointment = () => prisma.calendarEvent.create({ data: {
      practiceId, title: "Synthetic booking", ownerUserId: ownerId, kind: "APPOINTMENT", startsAt, endsAt, status: "CONFIRMED",
      appointment: { create: {
        practiceId, practiceClientId: practice.clients[0].id, serviceTypeId: practice.serviceTypes[0].id,
        therapistId: ownerId, startsAt, endsAt, status: "CONFIRMED",
      } },
    } })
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
    assert.deepEqual(await sync(), retry)
    assert.equal(await links(lost), 1)
    assert.deepEqual(await sync({ findExportIds: async () => new Map([[transaction, "recovered-outlook-id"]]) }), done)
    assert.equal(await links(lost), 0)
    assert.deepEqual(mutations.map((mutation) => mutation.slice(0, 3)), [
      ["update", providerCalendarId, "original-outlook-id"],
      ["delete", providerCalendarId, "recovered-outlook-id"],
    ])
  } finally {
    if (practiceId) await prisma.practice.delete({ where: { id: practiceId } })
    await prisma.user.deleteMany({ where: { id: ownerId } })
    await prisma.$disconnect()
    hooks.deregister()
  }
})
