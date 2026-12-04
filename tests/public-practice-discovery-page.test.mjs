import assert from "node:assert/strict"
import { readFile } from "node:fs/promises"
import test from "node:test"
import { safeErrorCode } from "../lib/safe-error-code.js"
import { createCompiledModuleLoader, createElement, elementText, findElement } from "./helpers/compiled-module.mjs"

async function loadDiscovery(hasPracticeClientScheduling) {
  const source = await readFile(new URL("../lib/public-practice-discovery.ts", import.meta.url), "utf8")
  return createCompiledModuleLoader(import.meta.url)(source, "public-practice-discovery.ts", {
    "server-only": {}, "@/lib/booking-policy": { isPublicBookingProvider: () => true },
    "@/lib/practice-payments/pilot-access": { isAppointmentPilotPractice: () => false },
    "@/lib/practice-scheduling-access": { hasPracticeClientScheduling },
    "@/lib/public-booking-url": {
      legalPublicBookingPath: () => "/book/office", publicBookingPathForPractice: () => "/book/office",
      publicBookingSelectionPath: (path) => path,
    },
    "@/lib/public-service-entry": { publicServiceCanSchedule: () => true },
    "@/lib/service-catalog": { isServiceProviderEligible: () => true },
  })
}

const practice = {
  name: "Office", bookingPolicy: { enabled: true }, memberships: [{ userId: "provider" }], providerBookingPolicies: [],
  serviceTypes: [{ name: "Service", variants: [{ id: "offer", name: "Service", durationMinutes: 30 }] }],
}

test("eligibility filtering reaches later rows and resumes after a bounded scan", async () => {
  let admissionChecks = 0
  const { readPublicPracticeDiscovery } = await loadDiscovery(async (_db, id) => {
    admissionChecks += 1
    return id === "early-eligible" || id === "later-eligible"
  })
  const candidates = Array.from({ length: 202 }, (_, index) => ({ ...practice, id: `denied-${index}` }))
  candidates[100].id = "early-eligible"
  candidates[200].id = "later-eligible"
  const requests = []
  const db = { practice: { findMany: async ({ skip, take, orderBy }) => {
    assert.deepEqual(orderBy, [{ name: "asc" }, { id: "asc" }])
    assert.equal(take, 201)
    requests.push(skip)
    return candidates.slice(skip, skip + take)
  } } }

  const first = await readPublicPracticeDiscovery(db, "office")
  assert.equal(admissionChecks, 200)
  assert.equal(first.listings.length, 1)
  assert.equal(first.nextOffset, 200)
  const next = await readPublicPracticeDiscovery(db, "office", first.nextOffset)
  assert.deepEqual(requests, [0, 200])
  assert.equal(admissionChecks, 202)
  assert.equal(next.listings.length, 1)
  assert.equal(next.nextOffset, null)
})

test("a combined displayed service and variant name searches for one eligible offer", async () => {
  const { readPublicPracticeDiscovery } = await loadDiscovery(async () => true)
  const variant = { id: "deep", name: "Deep Tissue", durationMinutes: 30 }
  const unrelated = { ...practice, id: "different-offers", serviceTypes: [
    { name: "Massage", variants: [{ ...variant, id: "relax", name: "Relax" }] },
    { name: "Other", variants: [variant] },
  ] }
  const exact = { ...practice, id: "exact", serviceTypes: [{ name: "Massage", variants: [variant] }] }
  const db = { practice: { findMany: async ({ where }) => {
    const offerFilters = where.OR[2].serviceTypes.some.OR
    assert.ok(offerFilters.some(({ name, variants }) => name?.contains === "massage"
      && variants?.some.name?.contains === "deep tissue"))
    return [unrelated, exact]
  } } }
  const result = await readPublicPracticeDiscovery(db, "Massage · Deep Tissue")
  assert.deepEqual(result.listings.map(({ offers }) => offers.map(({ name }) => name)), [["Massage · Deep Tissue"]])
})

async function loadDiscoveryPage({ isReady, readDiscovery }) {
  const source = await readFile(new URL("../app/find-a-practice/page.tsx", import.meta.url), "utf8")
  const component = (props) => createElement("div", props)
  return createCompiledModuleLoader(import.meta.url)(source, "find-a-practice/page.tsx", {
    "react/jsx-runtime": { jsx: createElement, jsxs: createElement },
    "next/link": { default: component },
    "@/components/ui/app-surface": { AppSurface: component },
    "@/components/ui/button": { Button: component },
    "@/components/ui/input": { Input: component },
    "@/components/ui/label": { Label: component },
    "@/lib/calendar-readiness": { isCalendarDatabaseReady: isReady },
    "@/lib/prisma": { prisma: {} },
    "@/lib/public-practice-discovery": {
      PRACTICE_DISCOVERY_PATH: "/find-a-practice", PRACTICE_DISCOVERY_QUERY_MAX: 80, PRACTICE_DISCOVERY_MAX_OFFSET: 999_999,
      readPublicPracticeDiscovery: readDiscovery,
    },
    "@/lib/safe-error-code": { safeErrorCode },
    "@/lib/seo": { createNoindexPageMetadata: () => ({}) },
  }).default
}

test("the public discovery continuation keeps the search on a page with no admitted listings", async () => {
  const search = "Massage · Deep Tissue"
  const page = await loadDiscoveryPage({ isReady: async () => true, readDiscovery: async (_db, query, offset) => {
    assert.equal(query, search)
    assert.equal(offset, 200)
    return { listings: [], limit: 24, nextOffset: 400 }
  } })
  const render = await page({ searchParams: Promise.resolve({ q: search, after: "200" }) })
  const link = findElement(render, ({ props }) => props.href?.includes("after=400"))
  assert.equal(new URL(link.props.href, "https://booking.example").searchParams.get("q"), search)
  assert.match(elementText(render), /No bookable practices on this page/)
  assert.match(elementText(render), /More practices/)
})

test("public discovery reports only a sanitized read failure and keeps the unavailable page", async (t) => {
  const search = "synthetic private filter"
  let ready = true
  let reads = 0
  const report = t.mock.method(console, "error", () => {})
  const Page = await loadDiscoveryPage({ isReady: async () => ready, readDiscovery: async () => {
    reads += 1
    throw Object.assign(new Error("synthetic private connection detail"), { code: "P1001" })
  } })
  const params = { searchParams: Promise.resolve({ q: search }) }

  assert.match(elementText(await Page(params)), /Practice discovery is temporarily unavailable/)
  ready = false
  assert.match(elementText(await Page(params)), /Practice discovery is temporarily unavailable/)
  assert.equal(reads, 1)
  assert.deepEqual(report.mock.calls.map(({ arguments: args }) => args), [
    ["Public practice discovery read failed.", { code: "P1001" }],
  ])
})
