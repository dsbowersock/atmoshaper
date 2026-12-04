import assert from "node:assert/strict"
import { test } from "node:test"
import { createOutlookCalendarAdapter } from "../lib/outlook-calendar-adapter.ts"

test("selected Outlook calendar view projects only blocking UTC intervals and rejects off-calendar continuation", async () => {
  const calls = []
  const adapter = createOutlookCalendarAdapter(async (url, init) => {
    calls.push({ url: new URL(url), init })
    return Response.json({ value: [
      { id: "busy", isCancelled: false, showAs: "oof", start: { dateTime: "2026-12-05T09:00:00.0000000", timeZone: "UTC" }, end: { dateTime: "2026-12-05T10:00:00", timeZone: "UTC" }, subject: "SYNTHETIC PRIVATE TITLE", body: "SYNTHETIC PRIVATE BODY" },
      { id: "free", isCancelled: false, showAs: "free" },
      { id: "cancelled", isCancelled: true, showAs: "busy" },
    ] })
  })
  const range = { startsAt: new Date("2026-12-05T00:00:00Z"), endsAt: new Date("2026-12-06T00:00:00Z") }
  const blocks = await adapter.listBusy({ accessToken: "fixture", calendarId: "source", ...range })
  assert.deepEqual(blocks, [{ id: "busy", startsAt: new Date("2026-12-05T09:00:00Z"), endsAt: new Date("2026-12-05T10:00:00Z") }])
  assert.equal(calls[0].url.pathname, "/v1.0/me/calendars/source/calendarView")
  assert.equal(calls[0].url.searchParams.get("$select"), "id,start,end,showAs,isCancelled")
  assert.match(new Headers(calls[0].init.headers).get("Prefer"), /outlook.timezone="UTC"/)
  const escaped = createOutlookCalendarAdapter(async () => Response.json({ value: [], "@odata.nextLink": "https://graph.microsoft.com/v1.0/me/calendars/other/calendarView?$skip=1" }))
  await assert.rejects(escaped.listBusy({ accessToken: "fixture", calendarId: "source", ...range }), /invalid Outlook Calendar continuation/i)
})

test("Outlook busy time rejects a date that JavaScript would normalize into a different day", async () => {
  const range = { startsAt: new Date("2026-02-28T00:00:00Z"), endsAt: new Date("2026-03-03T00:00:00Z") }
  const adapter = createOutlookCalendarAdapter(async () => Response.json({ value: [{
    id: "bad-date", isCancelled: false, showAs: "busy",
    start: { dateTime: "2026-02-30T09:00:00.1234567", timeZone: "UTC" },
    end: { dateTime: "2026-03-02T10:00:00Z", timeZone: "UTC" },
  }] }))
  await assert.rejects(adapter.listBusy({ accessToken: "fixture", calendarId: "source", ...range }), /invalid Outlook Calendar interval/i)
})

test("generic Outlook create, update, and delete stay on the chosen calendar with one stable retry identity", async () => {
  const { outlookEventTransactionId } = await import("../lib/outlook-calendar-adapter.ts")
  const calls = []
  const adapter = createOutlookCalendarAdapter(async (url, init) => {
    calls.push({ url: new URL(url), method: init.method, body: init.body ? JSON.parse(init.body) : null })
    return init.method === "DELETE" ? new Response(null, { status: 204 }) : Response.json({ id: "exported" })
  })
  const request = { accessToken: "fixture", calendarId: "explicit-target", startsAt: new Date("2026-12-05T09:00:00Z"), endsAt: new Date("2026-12-05T10:00:00Z") }
  const transactionId = outlookEventTransactionId("connection", request.calendarId, "mapping")
  assert.notEqual(transactionId, outlookEventTransactionId("connection", request.calendarId, "new-mapping"))
  await adapter.createEvent({ ...request, transactionId, notes: "synthetic private note" })
  await adapter.createEvent({ ...request, transactionId })
  await adapter.updateEvent({ ...request, eventId: "exported", transactionId, notes: "synthetic private note" })
  await adapter.deleteEvent({ ...request, eventId: "exported" })
  assert.deepEqual(calls.map(({ url, method }) => [url.pathname, method]), [
    ["/v1.0/me/calendars/explicit-target/events", "POST"], ["/v1.0/me/calendars/explicit-target/events", "POST"],
    ["/v1.0/me/calendars/explicit-target/events/exported", "PATCH"], ["/v1.0/me/calendars/explicit-target/events/exported", "DELETE"],
  ])
  const genericPayload = {
    subject: "AtmoShaper appointment",
    start: { dateTime: "2026-12-05T09:00:00.000", timeZone: "UTC" }, end: { dateTime: "2026-12-05T10:00:00.000", timeZone: "UTC" },
    showAs: "busy", sensitivity: "private", isReminderOn: false,
  }
  assert.deepEqual(calls[0].body, { ...genericPayload, transactionId })
  assert.deepEqual(calls[1].body, calls[0].body)
  assert.deepEqual(calls[2].body, genericPayload)
})

test("Outlook stops searching when it finds every exact transaction and rejects an ambiguous match in that page", async () => {
  const request = { accessToken: "fixture", calendarId: "target", transactionIds: new Set(["exact-transaction"]) }
  const nextLink = "https://graph.microsoft.com/v1.0/me/calendars/target/events?$skip=1"
  const entry = { id: "exact-event", transactionId: "exact-transaction" }
  const adapter = createOutlookCalendarAdapter(async (url) => {
    assert.equal(url.searchParams.has("$skip"), false)
    return Response.json({ value: [entry], "@odata.nextLink": nextLink })
  })
  assert.deepEqual(await adapter.findExportIds(request), {
    matches: new Map([[entry.transactionId, entry.id]]), complete: false,
  })
  const ambiguous = createOutlookCalendarAdapter(async () => Response.json({
    value: [entry, { ...entry, id: "another-event" }], "@odata.nextLink": nextLink,
  }))
  await assert.rejects(ambiguous.findExportIds(request), /identity was ambiguous/)
})

test("Outlook checks only the exact exported identity and accepts absence only for a 404", async () => {
  const responses = [
    Response.json({ id: "event/id", subject: "SYNTHETIC PRIVATE TITLE" }),
    new Response(null, { status: 404 }),
    new Response(null, { status: 403 }),
    Response.json({ id: "another-event" }),
  ]
  const adapter = createOutlookCalendarAdapter(async (url, init) => {
    assert.equal(init.method, "GET")
    assert.equal(url.pathname, "/v1.0/me/calendars/chosen%2Fcalendar/events/event%2Fid")
    assert.equal(url.searchParams.get("$select"), "id")
    assert.match(new Headers(init.headers).get("Prefer"), /IdType="ImmutableId"/)
    return responses.shift()
  })
  const request = { accessToken: "fixture", calendarId: "chosen/calendar", eventId: "event/id" }
  assert.equal(await adapter.hasEvent(request), true)
  assert.equal(await adapter.hasEvent(request), false)
  await assert.rejects(adapter.hasEvent(request), { status: 403 })
  await assert.rejects(adapter.hasEvent(request), /expected appointment identity/)
})

test("Outlook stays off without explicit complete settings and OAuth state is encrypted, user bound, and expiring", async () => {
  const { getOutlookCalendarConfig } = await import("../lib/outlook-calendar-config.ts")
  const { createOutlookCalendarState, readOutlookCalendarState } = await import("../lib/outlook-calendar-state.ts")
  const env = {
    OUTLOOK_CALENDAR_CLIENT_ID: "fixture-client-id",
    OUTLOOK_CALENDAR_CLIENT_SECRET: "fixture-client-secret",
    OUTLOOK_CALENDAR_REDIRECT_URI: "https://calendar.example.invalid/api/calendar/outlook/callback",
    CALENDAR_SYNC_ENCRYPTION_KEY: "fixture-encryption-key",
  }
  assert.equal(getOutlookCalendarConfig(env), null)
  assert.equal(getOutlookCalendarConfig({ ...env, OUTLOOK_CALENDAR_ENABLED: "true", CALENDAR_SYNC_ENCRYPTION_KEY: "" }), null)
  assert.equal(getOutlookCalendarConfig({ ...env, OUTLOOK_CALENDAR_ENABLED: "true", OUTLOOK_CALENDAR_REDIRECT_URI: "http://calendar.example.invalid/api/calendar/outlook/callback" }), null)
  assert.ok(getOutlookCalendarConfig({ ...env, OUTLOOK_CALENDAR_ENABLED: "true" }))
  assert.ok(getOutlookCalendarConfig({ ...env, OUTLOOK_CALENDAR_ENABLED: "true", OUTLOOK_CALENDAR_REDIRECT_URI: "http://localhost:3000/api/calendar/outlook/callback" }))
  for (const suffix of ["?", "#", "?fixture=1", "#fixture"]) {
    const redirectUri = `${env.OUTLOOK_CALENDAR_REDIRECT_URI}${suffix}`
    assert.equal(getOutlookCalendarConfig({ ...env, OUTLOOK_CALENDAR_ENABLED: "true", OUTLOOK_CALENDAR_REDIRECT_URI: redirectUri }), null, redirectUri)
  }
  const previousKey = process.env.CALENDAR_SYNC_ENCRYPTION_KEY
  process.env.CALENDAR_SYNC_ENCRYPTION_KEY = env.CALENDAR_SYNC_ENCRYPTION_KEY
  try {
    const now = Date.now()
    const oauth = createOutlookCalendarState("owner", now)
    assert.equal(oauth.cookie.includes(oauth.verifier), false)
    assert.equal(readOutlookCalendarState(oauth.cookie, oauth.state, "owner", now), oauth.verifier)
    assert.equal(readOutlookCalendarState(oauth.cookie, oauth.state, "other", now), null)
    assert.equal(readOutlookCalendarState(oauth.cookie, oauth.state, "owner", now + 600_000), null)
  } finally {
    if (previousKey === undefined) delete process.env.CALENDAR_SYNC_ENCRYPTION_KEY
    else process.env.CALENDAR_SYNC_ENCRYPTION_KEY = previousKey
  }
})
