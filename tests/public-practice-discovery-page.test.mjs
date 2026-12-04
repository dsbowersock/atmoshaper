import assert from "node:assert/strict"
import { readFile } from "node:fs/promises"
import test from "node:test"
import { safeErrorCode } from "../lib/safe-error-code.js"
import { createCompiledModuleLoader, createElement, elementText } from "./helpers/compiled-module.mjs"

test("eligibility filtering can reach the next name-ordered practice page", async () => {
  const source = await readFile(new URL("../lib/public-practice-discovery.ts", import.meta.url), "utf8")
  const { readPublicPracticeDiscovery } = createCompiledModuleLoader(import.meta.url)(source, "public-practice-discovery.ts", {
    "server-only": {}, "@/lib/booking-policy": { isPublicBookingProvider: () => true },
    "@/lib/practice-payments/pilot-access": { isAppointmentPilotPractice: () => false },
    "@/lib/practice-scheduling-access": { hasPracticeClientScheduling: async (_db, id) => id === "eligible" },
    "@/lib/public-booking-url": {
      legalPublicBookingPath: () => "/book/office", publicBookingPathForPractice: () => "/book/office",
      publicBookingSelectionPath: (path) => path,
    },
    "@/lib/public-service-entry": { publicServiceCanSchedule: () => true },
    "@/lib/service-catalog": { isServiceProviderEligible: () => true },
  })
  const practice = {
    name: "Office", bookingPolicy: { enabled: true }, memberships: [{ userId: "provider" }], providerBookingPolicies: [],
    serviceTypes: [{ name: "Service", variants: [{ id: "offer", name: "Service", durationMinutes: 30 }] }],
  }
  const requests = []
  const db = { practice: { findMany: async ({ cursor, skip, take, orderBy }) => {
    assert.deepEqual(orderBy, [{ name: "asc" }, { id: "asc" }])
    requests.push({ cursor, skip })
    return cursor ? [{ ...practice, id: "eligible" }]
      : Array.from({ length: take }, (_, index) => ({ ...practice, id: `denied-${index}` }))
  } } }

  const result = await readPublicPracticeDiscovery(db, "office")
  assert.deepEqual(requests, [{ cursor: undefined, skip: undefined }, { cursor: { id: "denied-99" }, skip: 1 }])
  assert.deepEqual(result.listings.map(({ name }) => name), ["Office"])
})

test("public discovery reports only a sanitized read failure and keeps the unavailable page", async (t) => {
  const source = await readFile(new URL("../app/find-a-practice/page.tsx", import.meta.url), "utf8")
  const component = (props) => createElement("div", props)
  const search = "synthetic private filter"
  let ready = true
  let reads = 0
  const report = t.mock.method(console, "error", () => {})
  const Page = createCompiledModuleLoader(import.meta.url)(source, "find-a-practice/page.tsx", {
    "react/jsx-runtime": { jsx: createElement, jsxs: createElement },
    "next/link": { default: component },
    "@/components/ui/app-surface": { AppSurface: component },
    "@/components/ui/button": { Button: component },
    "@/components/ui/input": { Input: component },
    "@/components/ui/label": { Label: component },
    "@/lib/calendar-readiness": { isCalendarDatabaseReady: async () => ready },
    "@/lib/prisma": { prisma: {} },
    "@/lib/public-practice-discovery": {
      PRACTICE_DISCOVERY_PATH: "/find-a-practice", PRACTICE_DISCOVERY_QUERY_MAX: 80,
      readPublicPracticeDiscovery: async () => {
        reads += 1
        throw Object.assign(new Error("synthetic private connection detail"), { code: "P1001" })
      },
    },
    "@/lib/safe-error-code": { safeErrorCode },
    "@/lib/seo": { createNoindexPageMetadata: () => ({}) },
  }).default
  const params = { searchParams: Promise.resolve({ q: search }) }

  assert.match(elementText(await Page(params)), /Practice discovery is temporarily unavailable/)
  ready = false
  assert.match(elementText(await Page(params)), /Practice discovery is temporarily unavailable/)
  assert.equal(reads, 1)
  assert.deepEqual(report.mock.calls.map(({ arguments: args }) => args), [
    ["Public practice discovery read failed.", { code: "P1001" }],
  ])
})
