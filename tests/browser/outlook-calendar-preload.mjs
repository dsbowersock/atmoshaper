import assert from "node:assert/strict"
import { createHash } from "node:crypto"
import { appendFileSync } from "node:fs"
import { isBrowserQaDatabaseTargetAuthorized } from "../../scripts/assert-browser-qa-database-target.mjs"

const trace = process.env.ATMO_OUTLOOK_FIXTURE_TRACE
if (!isBrowserQaDatabaseTargetAuthorized() || !/^\/tmp\/[^/]+\/outlook\.ndjson$/.test(trace ?? "")
  || !process.env.PLAYWRIGHT_BASE_URL?.startsWith("http://127.0.0.1:")
  || process.env.OUTLOOK_CALENDAR_CLIENT_SECRET !== "fixture-outlook-calendar-secret") {
  throw new Error("The Outlook fixture needs an authorized disposable browser environment.")
}

const exportsByTransaction = new Map()
const usedCodes = new Set()
const realFetch = globalThis.fetch
const calendar = (id, name, canEdit, isDefaultCalendar) => ({ id, name, canEdit, isDefaultCalendar })
const root = "/v1.0/me"

globalThis.fetch = async function outlookFixtureFetch(input, init) {
  const requestUrl = new URL(input instanceof Request ? input.url : String(input))
  const { hostname, pathname, searchParams } = requestUrl
  if (!["graph.microsoft.com", "login.microsoftonline.com"].includes(hostname)) return realFetch(input, init)
  if (hostname === "login.microsoftonline.com") {
    assert.equal(pathname, "/common/oauth2/v2.0/token")
    const form = new URLSearchParams(init.body)
    assert.equal(form.get("client_secret"), "fixture-outlook-calendar-secret")
    const grant = form.get("grant_type")
    if (grant === "authorization_code") {
      const code = form.get("code")
      assert.equal(code, createHash("sha256").update(form.get("code_verifier")).digest("base64url"))
      assert.equal(usedCodes.has(code), false)
      usedCodes.add(code)
    } else {
      assert.equal(grant, "refresh_token")
      assert.equal(form.get("refresh_token"), "fixture-refresh")
    }
    appendFileSync(trace, JSON.stringify({ method: "TOKEN", grant }) + "\n")
    return Response.json({
      scope: "User.Read Calendars.ReadWrite", access_token: "fixture-access",
      refresh_token: grant === "authorization_code" ? "fixture-refresh" : "fixture-rotated-refresh", expires_in: 3_600,
    })
  }

  assert.equal(new Headers(init.headers).get("Authorization"), "Bearer fixture-access")
  if (pathname === root) {
    assert.equal(searchParams.get("$select"), "id")
    return Response.json({ id: "fixture-mailbox" })
  }
  if (pathname === `${root}/calendars`) {
    return Response.json({ value: [
      calendar("personal", "Synthetic personal calendar", true, true),
      calendar("exports", "Synthetic export calendar", true, false),
      calendar("other", "Synthetic unselected calendar", false, false),
    ] })
  }
  if (pathname === `${root}/calendars/personal/calendarView`) {
    assert.equal(searchParams.get("$select"), "id,start,end,showAs,isCancelled")
    const busyStart = new Date(Date.now() + 2 * 86_400_000)
    busyStart.setUTCHours(15, 0, 0, 0)
    const busyEnd = new Date(+busyStart + 30 * 60_000)
    const requestedStart = Date.parse(searchParams.get("startDateTime") ?? "")
    const requestedEnd = Date.parse(searchParams.get("endDateTime") ?? "")
    assert.ok(requestedStart <= +busyStart && requestedEnd >= +busyEnd, "Outlook busy fixture requires the full synthetic interval.")
    const time = (date) => ({ dateTime: date.toISOString().slice(0, -1), timeZone: "UTC" })
    appendFileSync(trace, JSON.stringify({ method: "BUSY", pathname }) + "\n")
    return Response.json({ value: [{
      id: "fixture-busy", start: time(busyStart), end: time(busyEnd),
      showAs: "busy", isCancelled: false, subject: "Synthetic private Outlook title",
      body: "Synthetic private Outlook body", attendees: ["synthetic-attendee@example.invalid"],
    }] })
  }
  const base = `${root}/calendars/exports/events`
  assert.ok(pathname === base || pathname.startsWith(base + "/"), "Unexpected Outlook calendar")
  const method = init.method
  const body = init.body ? JSON.parse(init.body) : null
  appendFileSync(trace, JSON.stringify({ method, pathname, body }) + "\n")
  if (method === "GET" && pathname === base) {
    return Response.json({ value: [...exportsByTransaction.values()].map(({ id, transactionId }) => ({ id, transactionId })) })
  }
  if (method === "POST") {
    assert.equal(Object.keys(body).sort().join(","), "end,isReminderOn,sensitivity,showAs,start,subject,transactionId")
    assert.equal(body.subject, "AtmoShaper appointment")
    const existing = exportsByTransaction.get(body.transactionId)
    if (existing) return Response.json(existing, { status: 201 })
    const event = { id: `fixture-${body.transactionId}`, ...body }
    exportsByTransaction.set(body.transactionId, event)
    // The provider committed the write before its response was lost.
    return new Response(null, { status: 503 })
  }
  const event = [...exportsByTransaction.values()].find(({ id }) => pathname === `${base}/${id}`)
  if (!event) return new Response(null, { status: 404 })
  if (method === "GET") return Response.json({ id: event.id })
  if (method === "PATCH") {
    Object.assign(event, body)
    return Response.json({ id: event.id })
  }
  assert.equal(method, "DELETE")
  exportsByTransaction.delete(event.transactionId)
  return new Response(null, { status: 204 })
}
