import assert from "node:assert/strict"
import { readFile } from "node:fs/promises"
import test from "node:test"
import { NextRequest, NextResponse } from "next/server.js"
import { createOutlookCalendarState, OUTLOOK_STATE_COOKIE, OUTLOOK_STATE_COOKIE_PATH, readOutlookCalendarState } from "../lib/outlook-calendar-state.ts"
import { createCompiledModuleLoader, createElement, findElement } from "./helpers/compiled-module.mjs"

const load = createCompiledModuleLoader(import.meta.url)
const [actionSource, cardSource] = await Promise.all(["outlook-actions.ts", "outlook-calendar-card.tsx"].map((file) =>
  readFile(new URL(`../app/calendar/sync/${file}`, import.meta.url), "utf8")))

test("only a verified Outlook callback consumes the current consent cookie", async () => {
  const path = "app/api/calendar/outlook/callback/route.ts"
  const source = await readFile(new URL(`../${path}`, import.meta.url), "utf8")
  const userId = "fixture-owner"
  const origin = "https://calendar.example.invalid"
  const redirectUri = `${origin}${OUTLOOK_STATE_COOKIE_PATH}`
  const exchanges = []
  const connections = []
  let access = async () => ({ allowed: true })
  const adapter = { exchangeCode: async (_config, code, verifier) => {
    exchanges.push([code, verifier])
    return "synthetic-token"
  } }
  const { GET } = load(source, path, {
    "next/server": { NextResponse },
    "@/auth": { getCurrentSession: async () => ({ user: { id: userId } }) },
    "@/lib/auth-env": { getSiteUrl: () => origin },
    "@/lib/calendar-sync-access": { getExternalCalendarSyncAccess: () => access() },
    "@/lib/outlook-calendar-adapter": { createOutlookCalendarAdapter: () => adapter },
    "@/lib/outlook-calendar-config": { getOutlookCalendarConfig: () => ({ redirectUri }) },
    "@/lib/outlook-calendar-connection": { connectOutlookCalendar: async (connection) => { connections.push(connection) } },
    "@/lib/outlook-calendar-state": { OUTLOOK_STATE_COOKIE, OUTLOOK_STATE_COOKIE_PATH, readOutlookCalendarState },
  })

  const previousKey = process.env.CALENDAR_SYNC_ENCRYPTION_KEY
  process.env.CALENDAR_SYNC_ENCRYPTION_KEY = Buffer.alloc(32, 27).toString("base64")
  try {
    const earlier = createOutlookCalendarState(userId)
    const newer = createOutlookCalendarState(userId)
    let browserCookie = newer.cookie
    const callback = async (params) => {
      const url = new URL(redirectUri)
      url.search = new URLSearchParams(params).toString()
      const response = await GET(new NextRequest(url, { headers: { cookie: `${OUTLOOK_STATE_COOKIE}=${browserCookie}` } }))
      const change = response.cookies.get(OUTLOOK_STATE_COOKIE)
      if (change) browserCookie = change.value
      assert.equal(response.headers.get("referrer-policy"), "no-referrer")
      return response
    }

    access = async () => { throw new Error("Membership lookup unavailable.") }
    const unavailable = await callback({ code: "new-code", state: newer.state })
    assert.equal(unavailable.headers.get("location"), `${origin}/calendar/sync?outlook=unavailable`)
    assert.equal(unavailable.headers.get("set-cookie"), null)
    assert.deepEqual(exchanges, [])

    access = async () => ({ allowed: false })
    const deniedAccess = await callback({ code: "new-code", state: newer.state })
    assert.equal(deniedAccess.headers.get("location"), `${origin}/calendar/sync?outlook=access`)
    assert.equal(deniedAccess.headers.get("set-cookie"), null)
    assert.deepEqual(exchanges, [])

    access = async () => ({ allowed: true })
    const stale = await callback({ code: "old-code", state: earlier.state })
    assert.equal(stale.headers.get("location"), `${origin}/calendar/sync?outlook=expired`)
    assert.equal(stale.headers.get("set-cookie"), null)
    assert.deepEqual(exchanges, [])

    const connected = await callback({ code: "new-code", state: newer.state })
    assert.equal(connected.headers.get("location"), `${origin}/calendar/sync?outlook=connected`)
    assert.equal(connected.cookies.get(OUTLOOK_STATE_COOKIE).path, OUTLOOK_STATE_COOKIE_PATH)
    assert.equal(connected.cookies.get(OUTLOOK_STATE_COOKIE).maxAge, 0)
    assert.deepEqual(exchanges, [["new-code", newer.verifier]])
    assert.deepEqual(connections, [{ userId, token: "synthetic-token", adapter }])

    const declined = createOutlookCalendarState(userId)
    browserCookie = declined.cookie
    const denied = await callback({ error: "access_denied", state: declined.state })
    assert.equal(denied.headers.get("location"), `${origin}/calendar/sync?outlook=expired`)
    assert.equal(denied.cookies.get(OUTLOOK_STATE_COOKIE).maxAge, 0)
    assert.equal(exchanges.length, 1)
  } finally {
    if (previousKey === undefined) delete process.env.CALENDAR_SYNC_ENCRYPTION_KEY
    else process.env.CALENDAR_SYNC_ENCRYPTION_KEY = previousKey
  }
})

test("an Outlook busy refresh failure does not prevent owned appointment exports", async () => {
  const calls = []
  const userId = "fixture-owner"
  const connectionId = "fixture-connection"
  const { syncOutlookCalendarAction } = load(actionSource, "app/calendar/sync/outlook-actions.ts", {
    "next/cache": { revalidatePath: () => {} },
    "next/navigation": { redirect: (path) => { throw new Error(path) } },
    "@/auth": { getCurrentSession: async () => ({ user: { id: userId } }) },
    "@/lib/calendar-sync-access": { getExternalCalendarSyncAccess: async () => ({ allowed: true }) },
    "@/lib/outlook-calendar-config": { getOutlookCalendarConfig: () => ({}) },
    "@/lib/outlook-calendar-connection": { refreshOutlookBusyTime: async ({ key }) => {
      calls.push(["busy", key])
      throw new Error("Synthetic busy-time failure")
    } },
    "@/lib/outlook-calendar-export": { exportOutlookAppointments: async ({ key }) => {
      calls.push(["export", key])
      return { more: true, incomplete: false }
    } },
  })
  const form = new FormData()
  form.set("connectionId", connectionId)
  await assert.rejects(syncOutlookCalendarAction(form), { message: "/calendar/sync?outlook=busy-more" })
  assert.deepEqual(calls, [["busy", { userId, connectionId }], ["export", { userId, connectionId }]])
})

test("the Outlook card offers a replacement target when the existing calendar is read-only", async () => {
  const pass = (props) => createElement("div", props)
  const original = { id: "old-source", providerCalendarId: "old-target", label: "Old calendar", outboundEligible: false }
  const replacement = { id: "new-source", providerCalendarId: "new-target", label: "New calendar", outboundEligible: true }
  const { OutlookCalendarCard } = load(cardSource, "app/calendar/sync/outlook-calendar-card.tsx", {
    "react/jsx-runtime": { jsx: createElement, jsxs: createElement, Fragment: "fragment" },
    "lucide-react": { CalendarClock: pass },
    "@/components/ui/app-surface": { AppInset: pass, appSurfaceClassName: "" },
    "@/components/ui/badge": { Badge: pass },
    "@/components/ui/button": { Button: pass },
    "@/components/ui/card": { Card: pass, CardContent: pass, CardDescription: pass, CardHeader: pass, CardTitle: pass },
    "@/lib/calendar-sync-secrets": { decryptCalendarSyncSecret: (label) => label },
    "@/lib/outlook-calendar-config": { getOutlookCalendarConfig: () => ({}) },
    "@/lib/prisma": { prisma: { calendarConnection: { findFirst: async () => ({
      id: "fixture-connection", dedicatedCalendarId: original.providerCalendarId,
      sources: [original, replacement], eventLinks: [original],
    }) } } },
    "./outlook-actions": {},
  })
  const render = () => OutlookCalendarCard({ userId: "fixture-owner", allowed: true })
  const selectTarget = (node) => node.type === "select" && node.props.name === "outlookTargetId"
  const select = findElement(await render(), selectTarget)
  assert.ok(findElement(select, (node) => node.type === "option" && node.props.value === replacement.id))
  assert.equal(findElement(select, (node) => node.type === "option" && node.props.value === original.id), null)
  original.outboundEligible = true
  assert.equal(findElement(await render(), selectTarget), null)
})
