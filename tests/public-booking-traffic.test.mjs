import * as mobilePracticeVisits from "../lib/mobile-practice-visits.ts"
import * as calendarPermissions from "../lib/calendar-location-permissions.js"
import { PublicBookingCatalogUnavailableError } from "../lib/public-booking-sequences.js"
import * as timedOccupancy from "../lib/waitlist-timed-occupancy.js"
import assert from "node:assert/strict"
import { readFile } from "node:fs/promises"
import { describe, it } from "node:test"

import {
  MAX_PUBLIC_ADD_ONS,
  normalizePublicBookingSequenceDescriptor,
  PUBLIC_SEQUENCE_PICKER_MAX_OPTIONS,
} from "../lib/public-booking-sequences.js"
import { normalizeBookingPolicy } from "../lib/booking-policy.js"
import { createCompiledModuleLoader } from "./helpers/compiled-module.mjs"
import { loadAppointmentPilotAccess, withAppointmentPilot } from "./helpers/appointment-pilot.mjs"

const loadCompiledModule = createCompiledModuleLoader(import.meta.url)
const pilotAccess = loadAppointmentPilotAccess()
const [
  routeSource,
  cacheSource,
  actionStateSource,
  actionWrappersSource,
  publicBookingActionsSource,
] = await Promise.all([
  readFile(new URL("../app/api/book/[practiceSlug]/sequence-options/route.ts", import.meta.url), "utf8"),
  readFile(new URL("../lib/public-booking-availability-cache.ts", import.meta.url), "utf8").catch((error) => {
    if (error?.code === "ENOENT") return ""
    throw error
  }),
  readFile(new URL("../app/calendar/actions/public-booking-state.ts", import.meta.url), "utf8").catch((error) => {
    if (error?.code === "ENOENT") return ""
    throw error
  }),
  readFile(new URL("../app/calendar/actions.ts", import.meta.url), "utf8"),
  readFile(new URL("../app/calendar/actions/public-booking.ts", import.meta.url), "utf8"),
])

const DESCRIPTOR_BODY = Object.freeze({
  primaryServiceVariantId: "primary-60",
  addOnServiceVariantIds: ["addon-15"],
  requestedPressureLevel: 3,
  preferredProviderId: "provider-1",
})
const COMPLETE_OPTIONS = Object.freeze([{
  startsAt: "2026-09-02T14:00:00.000Z",
  endsAt: "2026-09-02T15:15:00.000Z",
  status: "REQUESTED",
  totalMassageCapacityMinutes: 75,
  items: Object.freeze([{
    sortOrder: 0,
    providerUserId: "provider-1",
    providerLabel: "Provider One",
    serviceVariantId: "primary-60",
    serviceName: "Massage",
    serviceVariantName: "60 minutes",
    startsAt: "2026-09-02T14:00:00.000Z",
    endsAt: "2026-09-02T15:00:00.000Z",
    massageCapacityMinutes: 60,
  }]),
}])

const OPTIONS_WITH_OCCUPANCY = COMPLETE_OPTIONS.map((option) => ({
  ...option,
  items: option.items.map((item) => ({
    ...item,
    occupiedStartsAt: "2026-09-02T13:45:00.000Z",
    occupiedEndsAt: "2026-09-02T15:30:00.000Z",
  })),
}))

function responseJson(payload, init = {}) {
  return Response.json(payload, {
    status: init.status ?? 200,
    headers: init.headers,
  })
}

function routeRequest(body = DESCRIPTOR_BODY, { headers = {}, stream = false } = {}) {
  const serializedBody = typeof body === "string" ? body : JSON.stringify(body)
  return new Request("https://massagelab.test/api/book/practice-slug/sequence-options", {
    method: "POST",
    headers: {
      "content-type": "application/json",
      "x-forwarded-for": "198.51.100.8",
      ...headers,
    },
    body: stream
      ? new ReadableStream({
          start(controller) {
            const bytes = new TextEncoder().encode(serializedBody)
            const midpoint = Math.floor(bytes.byteLength / 2)
            controller.enqueue(bytes.slice(0, midpoint))
            controller.enqueue(bytes.slice(midpoint))
            controller.close()
          },
        })
      : serializedBody,
    ...(stream ? { duplex: "half" } : {}),
  })
}

function routeRequestBytes(bytes, { headers = {} } = {}) {
  return new Request("https://massagelab.test/api/book/practice-slug/sequence-options", {
    method: "POST",
    headers: {
      "content-type": "application/json",
      "x-forwarded-for": "198.51.100.8",
      ...headers,
    },
    body: new ReadableStream({
      start(controller) {
        controller.enqueue(bytes)
        controller.close()
      },
    }),
    duplex: "half",
  })
}

function openRouteRequest(body) {
  const bytes = new TextEncoder().encode(typeof body === "string" ? body : JSON.stringify(body))
  let cancellationCount = 0
  const request = new Request("https://massagelab.test/api/book/practice-slug/sequence-options", {
    method: "POST",
    headers: {
      "content-type": "application/json",
      "x-forwarded-for": "198.51.100.8",
    },
    body: new ReadableStream({
      start(controller) {
        controller.enqueue(bytes)
      },
      cancel() {
        cancellationCount += 1
      },
    }),
    duplex: "half",
  })

  return { request, cancellationCount: () => cancellationCount }
}

function exactSizeDescriptorBody(byteLength) {
  const encoder = new TextEncoder()
  const body = { ...DESCRIPTOR_BODY, padding: "" }
  const emptyPaddingBytes = encoder.encode(JSON.stringify(body)).byteLength
  assert.ok(emptyPaddingBytes <= byteLength)
  body.padding = "x".repeat(byteLength - emptyPaddingBytes)
  const serialized = JSON.stringify(body)
  assert.equal(encoder.encode(serialized).byteLength, byteLength)
  return serialized
}

it("publishes successive prices and isolates cached options by each provider choice", async () => {
  const choice = { serviceVariantId: "stretch-20", providerId: "provider-2" }
  const descriptor = { ...DESCRIPTOR_BODY, addOnServiceVariantIds: [], successiveServices: [choice] }
  const first = { ...OPTIONS_WITH_OCCUPANCY[0].items[0], priceCents: 6500, currency: "USD" }
  const solverOptions = [{
    ...OPTIONS_WITH_OCCUPANCY[0], successiveVisit: true,
    items: [first, { ...first, serviceVariantId: choice.serviceVariantId, sortOrder: 1, providerUserId: choice.providerId,
      priceCents: 3500, resourceIds: ["private-room"] }],
  }]
  const route = loadAvailabilityRoute({ solverOptions })
  const response = await postAvailability(route, descriptor)
  assert.equal(response.status, 200)
  assert.deepEqual((await response.json()).options[0].items.map(({ providerUserId, priceCents, currency, resourceIds }) =>
    [providerUserId, priceCents, currency, resourceIds]), [
    ["provider-1", 6500, "USD", undefined], ["provider-2", 3500, "USD", undefined],
  ])

  const alternate = { ...descriptor, successiveServices: [{ ...choice, providerId: "provider-3" }] }
  assert.equal((await postAvailability(route, alternate)).status, 200)
  assert.notEqual(route.cacheWrites[1].key, route.cacheWrites[0].key)

  const guest = loadAvailabilityRoute({ providerBookingPolicies: [{ providerUserId: "provider-2", requireClientAccount: true }] })
  assert.equal((await postAvailability(guest, descriptor)).status, 401)
  assert.equal(guest.solverCalls.length, 0)
  assert.equal((await postAvailability(route, { ...descriptor, successiveServices: [choice, choice] })).status, 400)
  assert.equal((await postAvailability(route, { ...descriptor, addOnServiceVariantIds: ["addon-15"] })).status, 400)
})

it("projects one quoted concurrent package and scopes cached results to its published selection", async () => {
  const descriptor = { ...DESCRIPTOR_BODY, addOnServiceVariantIds: [], concurrentServiceVariantIds: ["stretch-20"] }
  const first = { ...OPTIONS_WITH_OCCUPANCY[0].items[0], priceCents: 6500, currency: "USD" }
  const route = loadAvailabilityRoute({ solverOptions: [{
    ...OPTIONS_WITH_OCCUPANCY[0], concurrentPackage: "Recovery pair",
    items: [first, { ...first, serviceVariantId: "stretch-20", sortOrder: 1, providerUserId: "provider-2",
      priceCents: 3500, resourceIds: ["private-room"] }],
  }] })
  const response = await postAvailability(route, descriptor)
  assert.equal(response.status, 200)
  const { options: [option] } = await response.json()
  assert.equal(option.concurrentPackage, "Recovery pair")
  assert.deepEqual(option.items.map(({ providerUserId, priceCents, resourceIds, occupiedStartsAt }) =>
    [providerUserId, priceCents, resourceIds, occupiedStartsAt]), [
    ["provider-1", 6500, undefined, undefined], ["provider-2", 3500, undefined, undefined],
  ])

  assert.equal((await postAvailability(route, { ...descriptor, concurrentServiceVariantIds: ["different"] })).status, 200)
  assert.notEqual(route.cacheWrites[1].key, route.cacheWrites[0].key)
  assert.equal((await postAvailability(route, { ...descriptor, concurrentServiceVariantIds: ["stretch-20", "stretch-20"] })).status, 400)
  assert.equal((await postAvailability(route, { ...descriptor, couplesBooking: true })).status, 400)
})

it("keeps unpublished availability private even when an old public response is cached", async () => {
  const { POST } = loadAvailabilityRoute({
    bookingPolicy: { enabled: false },
    limiterDecision: { allowed: false, reason: "UNAVAILABLE" },
    cachedOptions: COMPLETE_OPTIONS,
  })
  const response = await POST(routeRequest(), { params: Promise.resolve({ practiceSlug: "practice-slug" }) })
  assert.equal(response.status, 404)
})

it("serves private pilot availability only to the approved buyer without using the public cache", async () => {
  await withAppointmentPilot({ practiceId: "practice-1", ownerId: "pilot-owner", buyerId: "pilot-buyer" }, async () => {
    for (const id of [undefined, "someone-else", "pilot-owner"]) {
      const route = loadAvailabilityRoute({ session: id ? { user: { id } } : null })
      assert.equal((await postAvailability(route)).status, 404)
      assert.equal(route.cacheReads.length + route.cacheWrites.length, 0)
    }
    const approved = loadAvailabilityRoute({
      session: { user: { id: "pilot-buyer" } },
      bookingPolicy: { enabled: false },
      solverOptions: OPTIONS_WITH_OCCUPANCY,
    })
    const response = await postAvailability(approved)
    assert.equal(response.status, 200)
    assert.equal(response.headers.get("Cache-Control"), "private, no-store")
    assert.deepEqual(await response.json(), { options: COMPLETE_OPTIONS })
    assert.equal(approved.cacheReads.length + approved.cacheWrites.length, 0)
  })
})

it("keeps cached availability private when a published practice loses client scheduling access", async () => {
  const { POST } = loadAvailabilityRoute({
    hasSchedulingAccess: false,
    limiterDecision: { allowed: false, reason: "UNAVAILABLE" },
    cachedOptions: COMPLETE_OPTIONS,
  })
  const response = await POST(routeRequest(), { params: Promise.resolve({ practiceSlug: "practice-slug" }) })
  assert.equal(response.status, 404)
})

it("does not serve an outage-cached time after a therapist books in another practice", async () => {
  const limiterDecision = { allowed: true }
  const calendarRevisions = [{ userId: "provider-1", revision: 1n }]
  const route = loadAvailabilityRoute({ limiterDecision, calendarRevisions })
  assert.equal((await postAvailability(route)).status, 200)

  Object.assign(limiterDecision, { allowed: false, reason: "UNAVAILABLE" })
  assert.equal((await postAvailability(route)).status, 200)

  calendarRevisions[0].revision++
  assert.equal((await postAvailability(route)).status, 503)
})

function loadAvailabilityRoute({
  session = null,
  practiceExists = true,
  bookingPolicy = { enabled: true },
  providerBookingPolicies = [],
  hasSchedulingAccess = true,
  limiterDecision = { allowed: true },
  cachedOptions = null,
  solverOptions = COMPLETE_OPTIONS,
  calendarRevisions = [],
} = {}) {
  const events = []
  const practiceReads = []
  const limiterCalls = []
  const solverCalls = []
  const cacheReads = []
  const cacheWrites = []
  const cache = loadAvailabilityCache()
  const storedOptions = new Map()
  const prisma = {
    bookingWaitlistTimedOffer: { findMany: async () => [] },
    practiceMembership: {
      findMany: async () => calendarRevisions.map(({ userId, revision }) => ({
        userId, user: { practitionerCalendarRevision: { revision } },
      })),
    },
    practice: {
      async findFirst({ where }) {
        return where.id === "practice-1" && where.memberships.some.userId === "pilot-owner"
          && where.memberships.none.userId === "pilot-buyer" ? { id: where.id } : null
      },
      async findUnique(query) {
        practiceReads.push(query)
        if (Object.hasOwn(query.where, "slug")) {
          events.push("practice-id")
          return practiceExists ? { id: "practice-1", bookingPolicy } : null
        }
        events.push("practice-policy")
        return practiceExists
          ? { id: "practice-1", bookingPolicy, providerBookingPolicies }
          : null
      },
    },
  }

  const route = loadCompiledModule(routeSource, "public-booking-sequence-options.route-test.ts", {
    "next/server": { NextResponse: { json: responseJson } },
    "@/auth": {
      async getCurrentSession() {
        events.push("session")
        return session
      },
    },
    "@/lib/auth-request": {
      authRequestNetworkIdentifier(request) {
        events.push("network")
        assert.equal(request.headers.get("x-forwarded-for"), "198.51.100.8")
        return "network-1"
      },
    },
    "@/lib/operational-rate-limit": {
      async consumeOperationalRateLimit(input) {
        events.push("limiter")
        limiterCalls.push(input)
        return limiterDecision
      },
    },
    "@/lib/practice-payments/pilot-access": pilotAccess,
    "@/lib/public-booking-availability-cache": {
      projectPublicBookingOptions: cache.projectPublicBookingOptions,
      publicAvailabilityCacheKey(input) {
        return JSON.stringify(input)
      },
      readPublicAvailabilityCache(key, input) {
        events.push("cache-read")
        cacheReads.push({ key, input })
        return storedOptions.get(key) ?? cachedOptions
      },
      writePublicAvailabilityCache(key, options, input) {
        events.push("cache-write")
        cacheWrites.push({ key, options, input })
        const publicOptions = cache.writePublicAvailabilityCache(key, options, input)
        storedOptions.set(key, publicOptions)
        return publicOptions
      },
    },
    "@/lib/public-booking-sequences": {
        PublicBookingCatalogUnavailableError,
      MAX_PUBLIC_ADD_ONS,
      PUBLIC_SEQUENCE_PICKER_MAX_OPTIONS,
      async publicBookingSequenceOptions(input) {
        assert.equal(input.draftPreview, true)
        return { options: solverOptions }
      },
      normalizePublicBookingSequenceDescriptor(input) {
        events.push("descriptor")
        return normalizePublicBookingSequenceDescriptor(input)
      },
      async cachedPublicBookingSequenceOptions(input) {
        events.push("solver")
        solverCalls.push(input)
        return { options: solverOptions }
      },
    },
    "@/lib/booking-policy": {
      normalizeBookingPolicy(input) {
        events.push("policy")
        return normalizeBookingPolicy(input)
      },
    },
    "@/lib/waitlist-timed-occupancy.js": timedOccupancy,
    "@/lib/mobile-practice-visits": mobilePracticeVisits,
    "@/lib/calendar-location-permissions": calendarPermissions, "@/lib/prisma": { prisma },
    "@/lib/practice-scheduling-access": { hasPracticeClientScheduling: async () => hasSchedulingAccess },
  })

  return {
    ...route,
    events,
    practiceReads,
    limiterCalls,
    solverCalls,
    cacheReads,
    cacheWrites,
  }
}

async function postAvailability(route, body = DESCRIPTOR_BODY) {
  return route.POST(routeRequest(body), {
    params: Promise.resolve({ practiceSlug: "practice-slug" }),
  })
}

async function postAvailabilityRequest(route, request) {
  return route.POST(request, {
    params: Promise.resolve({ practiceSlug: "practice-slug" }),
  })
}

function loadAvailabilityCache() {
  if (!cacheSource) return {}
  return loadCompiledModule(cacheSource, "lib/public-booking-availability-cache.test.ts", {
    "server-only": {},
    "./public-booking-sequences.js": { normalizePublicBookingSequenceDescriptor },
  })
}

function mutableCompleteOptions(label = "Provider One") {
  return [{
    startsAt: "2026-09-02T14:00:00.000Z",
    endsAt: "2026-09-02T15:15:00.000Z",
    status: "REQUESTED",
    totalMassageCapacityMinutes: 75,
    items: [{
      sortOrder: 0,
      providerUserId: "provider-1",
      providerLabel: label,
      serviceVariantId: "primary-60",
      serviceName: "Massage",
      serviceVariantName: "60 minutes",
      startsAt: "2026-09-02T14:00:00.000Z",
      endsAt: "2026-09-02T15:00:00.000Z",
      massageCapacityMinutes: 60,
    }],
  }]
}

describe("public booking availability traffic", () => {
  it("availability accepts exactly 4096 UTF-8 JSON bytes with a charset media parameter", async () => {
    const body = exactSizeDescriptorBody(4096)
    const requests = [
      routeRequest(body, {
        headers: { "content-type": "application/json; charset=utf-8" },
        stream: true,
      }),
      routeRequest(body, {
        headers: {
          "content-type": "application/json; charset=utf-8",
          "content-length": "4096",
        },
      }),
    ]
    assert.equal(requests[0].headers.get("content-length"), null)
    assert.equal(requests[1].headers.get("content-length"), "4096")

    for (const request of requests) {
      const route = loadAvailabilityRoute()
      const response = await postAvailabilityRequest(route, request)

      assert.equal(response.status, 200)
      assert.equal(route.practiceReads.length, 2)
      assert.equal(route.limiterCalls.length, 1)
      assert.equal(route.solverCalls.length, 1)
    }
  })

  it("availability rejects exactly 4097 streamed UTF-8 JSON bytes without Content-Length", async () => {
    const route = loadAvailabilityRoute()
    const { request, cancellationCount } = openRouteRequest(exactSizeDescriptorBody(4097))
    assert.equal(request.headers.get("content-length"), null)

    const response = await postAvailabilityRequest(route, request)

    assert.equal(response.status, 400)
    assert.equal(cancellationCount(), 1)
    assert.deepEqual(route.practiceReads, [])
    assert.deepEqual(route.limiterCalls, [])
    assert.doesNotMatch(route.events.join(","), /descriptor|session|network|limiter|cache|policy|solver/)
  })

  it("availability rejects malformed UTF-8 before descriptor or downstream work", async () => {
    const encoder = new TextEncoder()
    const prefix = encoder.encode('{"primaryServiceVariantId":"')
    const suffix = encoder.encode('","addOnServiceVariantIds":[],"requestedPressureLevel":3,"preferredProviderId":""}')
    const bytes = new Uint8Array(prefix.byteLength + 2 + suffix.byteLength)
    bytes.set(prefix)
    bytes.set([0xc3, 0x28], prefix.byteLength)
    bytes.set(suffix, prefix.byteLength + 2)
    const route = loadAvailabilityRoute()
    const response = await postAvailabilityRequest(route, routeRequestBytes(bytes))

    assert.equal(response.status, 400)
    assert.deepEqual(route.practiceReads, [])
    assert.deepEqual(route.limiterCalls, [])
    assert.doesNotMatch(route.events.join(","), /descriptor|session|network|limiter|cache|policy|solver/)
  })

  it("availability accepts only a bounded UTF-8 JSON object before descriptor or downstream work", async () => {
    const requestWithoutContentType = routeRequest(DESCRIPTOR_BODY)
    requestWithoutContentType.headers.delete("content-type")
    assert.equal(requestWithoutContentType.headers.get("content-type"), null)
    const cases = [
      ["wrong media type", routeRequest(DESCRIPTOR_BODY, { headers: { "content-type": "text/plain" } })],
      ["missing media type", requestWithoutContentType],
      ["declared oversize", routeRequest(DESCRIPTOR_BODY, { headers: { "content-length": "4097" } })],
      ["decimal declared length", routeRequest(DESCRIPTOR_BODY, { headers: { "content-length": "12.5" } })],
      ["nonnumeric declared length", routeRequest(DESCRIPTOR_BODY, { headers: { "content-length": "not-a-number" } })],
      ["streamed oversize", routeRequest({ ...DESCRIPTOR_BODY, padding: "x".repeat(4096) }, { stream: true })],
      ["non-object JSON", routeRequest([])],
    ]

    const results = []
    for (const [label, request] of cases) {
      const route = loadAvailabilityRoute()
      const response = await postAvailabilityRequest(route, request)
      results.push({
        label,
        status: response.status,
        practiceReads: route.practiceReads.length,
        limiterCalls: route.limiterCalls.length,
        downstreamEvents: route.events.filter((event) => /descriptor|session|network|limiter|cache|policy|solver/.test(event)),
      })
    }

    assert.deepEqual(results, cases.map(([label]) => ({
      label,
      status: 400,
      practiceReads: 0,
      limiterCalls: 0,
      downstreamEvents: [],
    })))
  })

  it("availability enforces canonical 191-character identifiers before downstream work", async () => {
    const acceptedIdentifier = "a".repeat(191)
    const acceptedRoute = loadAvailabilityRoute()
    const acceptedResponse = await postAvailability(acceptedRoute, {
      primaryServiceVariantId: acceptedIdentifier,
      addOnServiceVariantIds: [acceptedIdentifier],
      requestedPressureLevel: 3,
      preferredProviderId: acceptedIdentifier,
    })

    assert.equal(acceptedResponse.status, 200)
    assert.equal(acceptedRoute.practiceReads.length, 2)
    assert.equal(acceptedRoute.limiterCalls.length, 1)
    assert.equal(acceptedRoute.solverCalls.length, 1)

    for (const body of [
      { ...DESCRIPTOR_BODY, primaryServiceVariantId: "a".repeat(192) },
      { ...DESCRIPTOR_BODY, addOnServiceVariantIds: ["a".repeat(192)] },
      { ...DESCRIPTOR_BODY, preferredProviderId: "a".repeat(192) },
    ]) {
      const route = loadAvailabilityRoute()
      const response = await postAvailability(route, body)

      assert.equal(response.status, 400)
      assert.deepEqual(route.practiceReads, [])
      assert.deepEqual(route.limiterCalls, [])
      assert.doesNotMatch(route.events.join(","), /descriptor|session|network|limiter|cache|policy|solver/)
    }
  })

  it("availability counts raw identifier characters before trimming for every descriptor ID", async () => {
    const rawOversizeIdentifier = `${"a".repeat(191)} `
    assert.equal(rawOversizeIdentifier.length, 192)

    for (const body of [
      { ...DESCRIPTOR_BODY, primaryServiceVariantId: rawOversizeIdentifier },
      { ...DESCRIPTOR_BODY, addOnServiceVariantIds: [rawOversizeIdentifier] },
      { ...DESCRIPTOR_BODY, preferredProviderId: rawOversizeIdentifier },
    ]) {
      const route = loadAvailabilityRoute()
      const response = await postAvailability(route, body)

      assert.equal(response.status, 400)
      assert.deepEqual(route.practiceReads, [])
      assert.deepEqual(route.limiterCalls, [])
      assert.doesNotMatch(route.events.join(","), /descriptor|session|network|limiter|cache|policy|solver/)
    }
  })

  it("availability rejects more than the public add-on maximum before normalizing or downstream work", async () => {
    const acceptedRoute = loadAvailabilityRoute()
    const acceptedResponse = await postAvailability(acceptedRoute, {
      ...DESCRIPTOR_BODY,
      addOnServiceVariantIds: ["add-1", "add-2", "add-3"],
    })

    assert.equal(acceptedResponse.status, 200)
    assert.equal(acceptedRoute.practiceReads.length, 2)
    assert.equal(acceptedRoute.limiterCalls.length, 1)
    assert.deepEqual(acceptedRoute.solverCalls[0].addOnServiceVariantIds, ["add-1", "add-2", "add-3"])

    const rejectedRoute = loadAvailabilityRoute()
    const rejectedResponse = await postAvailability(rejectedRoute, {
      ...DESCRIPTOR_BODY,
      addOnServiceVariantIds: ["add-1", "add-2", "add-3", "add-4"],
    })

    assert.equal(rejectedResponse.status, 400)
    assert.deepEqual(rejectedRoute.practiceReads, [])
    assert.deepEqual(rejectedRoute.limiterCalls, [])
    assert.doesNotMatch(rejectedRoute.events.join(","), /descriptor|session|network|limiter|cache|policy|solver/)
  })

  it("availability rejects malformed JSON and invalid descriptors before practice, session, network, or quota", async () => {
    for (const body of ["{", { requestedPressureLevel: 3 }]) {
      const route = loadAvailabilityRoute()
      const response = await postAvailability(route, body)

      assert.equal(response.status, 400)
      assert.deepEqual(route.practiceReads, [])
      assert.deepEqual(route.limiterCalls, [])
      assert.doesNotMatch(route.events.join(","), /session|network|limiter|policy|solver/)
    }
  })

  it("availability resolves a missing practice with one lookup and consumes no quota", async () => {
    const route = loadAvailabilityRoute({ practiceExists: false })
    const response = await postAvailability(route)

    assert.equal(response.status, 404)
    assert.deepEqual(await response.json(), { error: "Practice not found" })
    assert.equal(route.practiceReads.length, 1)
    assert.deepEqual(route.practiceReads[0].select, { id: true, updatedAt: true, bookingPolicy: { select: { enabled: true, updatedAt: true, clientEligibility: true } } })
    assert.deepEqual(route.limiterCalls, [])
    assert.doesNotMatch(route.events.join(","), /session|network|limiter|policy|solver/)
  })

  it("returns client times while keeping the provider and resource interval private", async () => {
    const route = loadAvailabilityRoute({ solverOptions: OPTIONS_WITH_OCCUPANCY })
    const response = await postAvailability(route)
    assert.equal(response.status, 200)
    assert.deepEqual(await response.json(), { options: COMPLETE_OPTIONS })
  })

  it("availability consumes authenticated account and network policy before detailed policy or solver reads", async () => {
    const route = loadAvailabilityRoute({
      session: { user: { id: "account-1" } },
    })
    const response = await postAvailability(route)

    assert.equal(response.status, 200)
    assert.deepEqual(await response.json(), { options: COMPLETE_OPTIONS })
    assert.deepEqual(route.events.filter((event) => [
      "descriptor",
      "practice-id",
      "network",
      "session",
      "limiter",
      "practice-policy",
      "policy",
      "solver",
      "cache-write",
    ].includes(event)), [
      "descriptor",
      "practice-id",
      "network",
      "session",
      "limiter",
      "practice-policy",
      "policy",
      "solver",
      "cache-write",
    ])
    assert.deepEqual(route.practiceReads[0], {
      where: { slug: "practice-slug" },
      select: { id: true, updatedAt: true, bookingPolicy: { select: { enabled: true, updatedAt: true, clientEligibility: true } } },
    })
    assert.deepEqual(route.limiterCalls, [{
      operation: "BOOKING_AVAILABILITY",
      networkIdentifier: "network-1",
      practiceId: "practice-1",
      account: { kind: "ACCOUNT_ID", value: "account-1" },
    }])
    assert.equal(route.solverCalls.length, 1)
    assert.equal(route.solverCalls[0].viewerUserId, "account-1")
    assert.equal(route.cacheWrites.length, 1)
    assert.equal(route.cacheWrites[0].options, COMPLETE_OPTIONS)
  })

  it("availability consumes only anonymous network and practice policy for guests", async () => {
    const route = loadAvailabilityRoute()
    const response = await postAvailability(route)

    assert.equal(response.status, 200)
    assert.deepEqual(route.limiterCalls, [{
      operation: "BOOKING_AVAILABILITY",
      networkIdentifier: "network-1",
      practiceId: "practice-1",
    }])
    assert.equal(route.solverCalls[0].viewerUserId, "")
  })

  it("availability returns exact integer Retry-After on rate-limit denial without policy or solver reads", async () => {
    const route = loadAvailabilityRoute({
      limiterDecision: { allowed: false, reason: "RATE_LIMITED", retryAfterSeconds: 47 },
    })
    const response = await postAvailability(route)

    assert.equal(response.status, 429)
    assert.equal(response.headers.get("Retry-After"), "47")
    assert.deepEqual(await response.json(), { error: "Too many booking availability requests. Please try again later." })
    assert.equal(route.practiceReads.length, 1)
    assert.deepEqual(route.solverCalls, [])
    assert.deepEqual(route.cacheReads, [])
    assert.doesNotMatch(route.events.join(","), /practice-policy|policy|solver/)
  })

  it("availability serves only the account-mode stale final projection during limiter outage", async () => {
    const route = loadAvailabilityRoute({
      session: { user: { id: "account-1" } },
      limiterDecision: { allowed: false, reason: "UNAVAILABLE" },
      cachedOptions: COMPLETE_OPTIONS,
    })
    const response = await postAvailability(route)

    assert.equal(response.status, 200)
    assert.deepEqual(await response.json(), { options: COMPLETE_OPTIONS })
    assert.equal(route.practiceReads.length, 1)
    assert.deepEqual(route.solverCalls, [])
    assert.equal(route.cacheReads.length, 1)
    assert.deepEqual(route.cacheReads[0].input, { allowStale: true })
    assert.match(route.cacheReads[0].key, /"accountMode":"signed-in"/)
    assert.doesNotMatch(route.events.join(","), /practice-policy|policy|solver|cache-write/)
  })

  it("availability returns generic 503 on limiter outage without an eligible final projection", async () => {
    const route = loadAvailabilityRoute({
      limiterDecision: { allowed: false, reason: "UNAVAILABLE" },
      cachedOptions: null,
    })
    const response = await postAvailability(route)

    assert.equal(response.status, 503)
    assert.deepEqual(await response.json(), { error: "Booking availability is temporarily unavailable." })
    assert.deepEqual(route.solverCalls, [])
    assert.doesNotMatch(route.events.join(","), /practice-policy|policy|solver|cache-write/)
  })

  it("availability preserves practice and provider account requirements after allowance", async () => {
    for (const input of [
      { bookingPolicy: { enabled: true, requireClientAccount: true }, providerBookingPolicies: [] },
      {
        bookingPolicy: { enabled: true },
        providerBookingPolicies: [{ providerUserId: "provider-1", requireClientAccount: true }],
      },
    ]) {
      const route = loadAvailabilityRoute(input)
      const response = await postAvailability(route)

      assert.equal(response.status, 401)
      assert.equal((await response.json()).code, "account-required")
      assert.equal(route.limiterCalls.length, 1)
      assert.deepEqual(route.solverCalls, [])
      assert.ok(route.events.indexOf("limiter") < route.events.indexOf("practice-policy"))
    }
  })

  it("availability cache keys normalize descriptors and exclude caller identity or contact extras", () => {
    const { publicAvailabilityCacheKey } = loadAvailabilityCache()
    assert.equal(typeof publicAvailabilityCacheKey, "function")
    const base = {
      practiceId: "practice-1",
      accountMode: "guest",
      descriptor: DESCRIPTOR_BODY,
      maxOptions: PUBLIC_SEQUENCE_PICKER_MAX_OPTIONS,
    }
    const normalizedKey = publicAvailabilityCacheKey(base)
    const extraKey = publicAvailabilityCacheKey({
      ...base,
      descriptor: {
        ...DESCRIPTOR_BODY,
        requestedPressureLevel: "3",
        preferredProviderId: " provider-1 ",
      },
      userId: "private-user",
      email: "private@example.test",
      cookie: "private-cookie",
    })

    assert.equal(extraKey, normalizedKey)
    assert.doesNotMatch(extraKey, /private-user|private@example|private-cookie/)
    assert.notEqual(publicAvailabilityCacheKey({ ...base, accountMode: "signed-in" }), normalizedKey)
  })

  it("availability cache honors 20-second freshness and 60-second outage-stale maximum", () => {
    const { readPublicAvailabilityCache, writePublicAvailabilityCache } = loadAvailabilityCache()
    assert.equal(typeof readPublicAvailabilityCache, "function")
    assert.equal(typeof writePublicAvailabilityCache, "function")
    const options = mutableCompleteOptions()
    writePublicAvailabilityCache("availability-key", options, { now: 1_000 })
    options[0].items[0].providerLabel = "Mutated caller copy"

    const fresh = readPublicAvailabilityCache("availability-key", { now: 20_999 })
    assert.equal(fresh[0].items[0].providerLabel, "Provider One")
    assert.equal(Object.isFrozen(fresh), true)
    assert.equal(Object.isFrozen(fresh[0]), true)
    assert.equal(Object.isFrozen(fresh[0].items), true)
    assert.equal(Object.isFrozen(fresh[0].items[0]), true)
    assert.equal(readPublicAvailabilityCache("availability-key", { now: 21_000 }), null)
    assert.notEqual(readPublicAvailabilityCache("availability-key", { now: 61_000, allowStale: true }), null)
    assert.equal(readPublicAvailabilityCache("availability-key", { now: 61_001, allowStale: true }), null)
  })

  it("availability cache accepts an empty complete projection and rejects incomplete values", () => {
    const { readPublicAvailabilityCache, writePublicAvailabilityCache } = loadAvailabilityCache()
    writePublicAvailabilityCache("empty", [], { now: 1_000 })
    assert.deepEqual(readPublicAvailabilityCache("empty", { now: 1_001 }), [])
    assert.throws(
      () => writePublicAvailabilityCache("incomplete", [{ startsAt: "2026-09-02T14:00:00.000Z" }], { now: 1_000 }),
      /complete public availability projection/i,
    )
    assert.equal(readPublicAvailabilityCache("incomplete", { now: 1_001, allowStale: true }), null)
  })

  it("availability cache caps storage at 250 entries by evicting the oldest key", () => {
    const { readPublicAvailabilityCache, writePublicAvailabilityCache } = loadAvailabilityCache()
    for (let index = 0; index <= 250; index += 1) {
      writePublicAvailabilityCache(`availability-${index}`, [], { now: index + 1 })
    }

    assert.equal(readPublicAvailabilityCache("availability-0", { now: 251 }), null)
    assert.deepEqual(readPublicAvailabilityCache("availability-1", { now: 251 }), [])
    assert.deepEqual(readPublicAvailabilityCache("availability-250", { now: 251 }), [])
  })
})

describe("public booking action state", () => {
  it("action state owns the exact serializable union, ambiguous recovery, and fixed privacy-safe copy", async () => {
    assert.ok(actionStateSource)
    const state = loadCompiledModule(actionStateSource, "public-booking-state.test.ts", {})

    assert.deepEqual(state.INITIAL_PUBLIC_BOOKING_ACTION_STATE, { status: "IDLE" })
    assert.deepEqual(state.publicBookingSuccess("/book/practice?booking=requested"), {
      status: "SUCCESS",
      redirectTo: "/book/practice?booking=requested",
    })
    assert.deepEqual(state.publicBookingValidationError(), {
      status: "VALIDATION_ERROR",
      message: "Review your booking details and try again.",
    })
    assert.deepEqual(state.publicBookingConflict(), {
      status: "CONFLICT",
      message: "This request could not be completed. Start a new request and try again.",
    })
    assert.deepEqual(state.publicBookingRateLimited(2.1), {
      status: "RATE_LIMITED",
      message: "Too many requests. Please wait before trying again.",
      retryAfterSeconds: 3,
    })
    assert.deepEqual(state.publicBookingUnavailable(), {
      status: "UNAVAILABLE",
      message: "Booking is temporarily unavailable. Please try again.",
    })
    const success = { status: "SUCCESS", redirectTo: "/book/practice?booking=requested" }
    assert.equal(await state.runPublicBookingActionWithRecovery(async () => success, { status: "IDLE" }, new FormData()), success)
    assert.deepEqual(
      await state.runPublicBookingActionWithRecovery(async () => { throw new Error("private transport detail") }, { status: "IDLE" }, new FormData()),
      state.publicBookingUnavailable(),
    )
    const conflict = state.publicBookingConflict()
    assert.equal(state.publicBookingActionStateForAttempt(conflict, "request-1", "request-1"), conflict)
    assert.deepEqual(
      state.publicBookingActionStateForAttempt(conflict, "request-1", "request-2"),
      { status: "IDLE" },
      "a deliberately rotated attempt must not render or act on the old result",
    )
    assert.doesNotMatch(actionStateSource, /account exists|practice client|database row|quota key/i)
  })

  it("action state wrappers and domain functions use React 19 state signatures without server UUIDs or redirects", () => {
    assert.match(actionWrappersSource, /requestBookingSequenceAction\(\s*previousState:\s*PublicBookingActionState,\s*formData:\s*FormData,?\s*\)/s)
    assert.match(actionWrappersSource, /joinBookingWaitlistAction\(\s*previousState:\s*PublicBookingActionState,\s*formData:\s*FormData,?\s*\)/s)
    assert.match(actionWrappersSource, /return requestBookingSequence\(previousState, formData\)/)
    assert.match(actionWrappersSource, /return joinBookingWaitlist\(previousState, formData\)/)

    const bookingStart = publicBookingActionsSource.indexOf("export async function requestBookingSequence(")
    const waitlistStart = publicBookingActionsSource.indexOf("export async function joinBookingWaitlist(")
    const convertStart = publicBookingActionsSource.indexOf("export async function convertWaitlistEntry(")
    const bookingBlock = publicBookingActionsSource.slice(bookingStart, waitlistStart)
    const waitlistBlock = publicBookingActionsSource.slice(waitlistStart, convertStart)
    for (const block of [bookingBlock, waitlistBlock]) {
      assert.match(block, /previousState:\s*PublicBookingActionState[\s\S]*formData:\s*FormData/)
      assert.match(block, /Promise<PublicBookingActionState>/)
      assert.doesNotMatch(block, /redirect\(/)
      assert.doesNotMatch(block, /randomUUID/)
    }
    assert.match(bookingBlock, /publicBookingSuccess\([^)]*\?booking=requested/)
    assert.match(waitlistBlock, /publicWaitlistSuccess\(prepared,/)
    assert.doesNotMatch(actionWrappersSource, /randomUUID|Retry-After|status:\s*429|status:\s*503/)
  })
})
