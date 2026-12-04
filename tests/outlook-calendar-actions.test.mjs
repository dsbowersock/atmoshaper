import assert from "node:assert/strict"
import { readFile } from "node:fs/promises"
import test from "node:test"
import { createCompiledModuleLoader, createElement, findElement } from "./helpers/compiled-module.mjs"

const load = createCompiledModuleLoader(import.meta.url)
const [actionSource, cardSource] = await Promise.all(["outlook-actions.ts", "outlook-calendar-card.tsx"].map((file) =>
  readFile(new URL(`../app/calendar/sync/${file}`, import.meta.url), "utf8")))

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
