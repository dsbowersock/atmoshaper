import * as publicBookingEntry from "../lib/public-booking-entry-channel.ts"
import * as bookingCreditTerms from "../lib/practice-payments/booking-credit-terms.ts"
import { readProviderBookingWorkload } from "../lib/provider-booking-workload.js"
import * as bookingAttendee from "../lib/booking-attendee.ts"
import * as mobilePracticeVisits from "../lib/mobile-practice-visits.ts"
import * as calendarPermissions from "../lib/calendar-location-permissions.js"
import { PublicBookingCatalogUnavailableError } from "../lib/public-booking-sequences.js"
import * as fixedPracticeLocations from "../lib/fixed-practice-locations.ts"
import * as waitlistReservations from "../lib/booking-waitlist-reservations.ts"
import * as timedOccupancy from "../lib/waitlist-timed-occupancy.js"
import * as clientBookingAccess from "../lib/client-booking-access.ts"
import * as serviceCatalog from "../lib/service-catalog.js"
import assert from "node:assert/strict"
import * as prepaymentPolicy from "../lib/practice-payments/booking-prepayment.js"
import * as cardPolicy from "../lib/practice-payments/booking-card-reserve.js"
import { snapshotAppointmentOwnership } from "../lib/practice-appointment-ownership.ts"
import { readFile } from "node:fs/promises"
import { describe, it } from "node:test"

import { sequenceOptionKey } from "../lib/public-booking-picker.js"
import * as bookingWaitlist from "../lib/booking-waitlist.ts"
import * as bookingWaitlistGuestProof from "../lib/booking-waitlist-guest-proof.ts"
import * as bookingWaitlistResolution from "../lib/booking-waitlist-resolution.ts"
import { safeErrorCode } from "../lib/safe-error-code.js"
import { createAppointmentPilotModuleLoader } from "./helpers/appointment-pilot.mjs"

const actionSource = await readFile(
  new URL("../app/calendar/actions/public-booking.ts", import.meta.url),
  "utf8",
)
const [
  actionStateSource,
  publicRequestIdSource,
  publicRequestOwnerSource,
  publicBookingIdempotencySource,
] = await Promise.all([
  readFile(new URL("../app/calendar/actions/public-booking-state.ts", import.meta.url), "utf8"),
  readFile(new URL("../lib/public-request-id.ts", import.meta.url), "utf8"),
  readFile(new URL("../lib/public-request-owner.ts", import.meta.url), "utf8"),
  readFile(new URL("../lib/public-booking-idempotency.ts", import.meta.url), "utf8"),
])
const loadCompiledModule = createAppointmentPilotModuleLoader(import.meta.url)
const publicRequestIdModule = loadCompiledModule(
  publicRequestIdSource,
  "lib/public-request-id.waitlist-traffic-test.ts",
)
const publicRequestOwnerModule = loadCompiledModule(
  publicRequestOwnerSource,
  "lib/public-request-owner.waitlist-traffic-test.ts",
  {
    "server-only": {},
    "./public-request-id.ts": publicRequestIdModule,
  },
)
const publicBookingIdempotencyModule = loadCompiledModule(
  publicBookingIdempotencySource,
  "lib/public-booking-idempotency.waitlist-traffic-test.ts",
  {
    "server-only": {},
    "./public-request-id.ts": publicRequestIdModule,
    "./public-request-owner.ts": publicRequestOwnerModule,
  },
)
const publicBookingStateModule = loadCompiledModule(
  actionStateSource,
  "app/calendar/actions/public-booking-state.waitlist-traffic-test.ts",
)

const WAITLIST_REQUEST_ID = "223e4567-e89b-42d3-a456-426614174000"
const PREFERRED_START = "2026-09-03T14:00:00.000Z"

function waitlistForm(overrides = {}) {
  const values = {
    requestId: WAITLIST_REQUEST_ID,
    practiceId: "practice-1",
    primaryServiceVariantId: "primary-60",
    addOnServiceVariantIds: ["addon-20", "addon-15"],
    requestedPressureLevel: "3",
    preferredProviderId: "provider-1",
    preferredStartsAt: PREFERRED_START,
    guestName: "Guest Person",
    guestEmail: "Guest@Example.COM",
    guestPhone: "555-0100",
    ...overrides,
  }
  const formData = new FormData()
  for (const [key, value] of Object.entries(values)) {
    if (Array.isArray(value)) {
      for (const item of value) formData.append(key, item)
    } else {
      formData.set(key, value)
    }
  }
  return formData
}

function waitlistSelection(overrides = {}) {
  return {
    requestId: WAITLIST_REQUEST_ID,
    primaryServiceVariantId: "primary-60",
    addOnServiceVariantIds: ["addon-15", "addon-20"],
    requestedPressureLevel: 3,
    preferredStartsAt: PREFERRED_START,
    preferredProviderId: "provider-1",
    ...overrides,
  }
}

function storedWaitlistRow({
  selection = waitlistSelection(),
  practiceId = "practice-1",
  userId = null,
  guestEmail = "guest@example.com",
  status = "OPEN",
  convertedBookingGroupId = null,
  requestedPressureLevel = selection.requestedPressureLevel,
  primaryServiceVariantId = selection.primaryServiceVariantId,
  addOnServiceVariantIds = selection.addOnServiceVariantIds,
  preferredProviderId = selection.preferredProviderId || null,
  preferredStartsAt = selection.preferredStartsAt ? new Date(selection.preferredStartsAt) : null,
} = {}) {
  const owner = publicBookingIdempotencyModule.publicWaitlistRequestOwner(selection)
  return {
    id: owner.id,
    practiceId,
    practiceClientId: userId ? "client-account" : "client-guest",
    createdById: userId,
    status,
    requestedPressureLevel,
    primaryServiceVariantId,
    addOnServiceVariantIds,
    preferredProviderId,
    preferredStartsAt,
    convertedBookingGroupId,
    practiceClient: {
      userId,
      email: userId ? "account@example.com" : guestEmail,
    },
  }
}

function createPrefixMutex() {
  let locked = false
  const waiters = []
  return {
    async acquire() {
      if (locked) await new Promise((resolve) => waiters.push(resolve))
      else locked = true
      return () => {
        const next = waiters.shift()
        if (next) next()
        else locked = false
      }
    },
  }
}

function loadWaitlistAction({
  sessionUserId = null,
  limiterDecision = { allowed: true },
  existingRows = [],
  allowGuestBooking = true,
  hasBookableOption = false,
  catalogProviders = [{ userId: "provider-1", publiclyBookable: true }],
  offerProviders = {},
  teamSequencingEnabled = true,
  fixedLocations = [],
  failFirstTransaction = false,
  failFirstRevalidation = false,
  failLimiterPersistence = false,
  retryFirstSerializableAttempt = false,
  staleConflictCode = "P2034",
  failLimiterUniqueWithoutWinner = false,
  acceptsSms = false,
} = {}) {
  const events = []
  const limiterCalls = []
  const waitlistRows = [...existingRows]
  const clients = new Map()
  for (const row of waitlistRows) {
    clients.set(row.practiceClientId, { id: row.practiceClientId, ...row.practiceClient })
  }
  const mutex = createPrefixMutex()
  let nextId = 1
  let shouldFailTransaction = failFirstTransaction
  let shouldFailRevalidation = failFirstRevalidation
  let limiterFailuresRemaining = typeof failLimiterPersistence === "number"
    ? failLimiterPersistence
    : failLimiterPersistence ? 1 : 0
  let shouldRetrySerializable = retryFirstSerializableAttempt
  let shouldFailLimiterUnique = failLimiterUniqueWithoutWinner
  let revision = 0
  const durable = {
    entries: waitlistRows.length,
    contactWrites: 0,
    revalidations: 0,
    quotaCharges: 0,
  }

  function findRow(query, event, rows = waitlistRows) {
    events.push(event)
    const prefix = query.where.id.startsWith
    return rows.find((row) => row.id.startsWith(prefix)) ?? null
  }

  const prisma = {
    bookingWaitlistEntry: {
      async findFirst(query) {
        return findRow(query, "replay-preflight")
      },
    },
    bookingGroup: {
      async findFirst() {
        throw new Error("booking replay is outside the waitlist harness")
      },
    },
    practice: {
      async findUnique(query) {
        events.push("practice-path")
        assert.deepEqual(query, {
          where: { id: "practice-1" },
          select: {
            slug: true,
            publicBookingStateSlug: true,
            primaryBookingSlug: true,
            publicBookingSlug: true,
          },
        })
        return {
          slug: "practice-slug",
          publicBookingStateSlug: null,
          primaryBookingSlug: null,
          publicBookingSlug: null,
        }
      },
    },
    practiceMembership: {
      async findMany() {
        throw new Error("booking staff reads are outside the waitlist harness")
      },
    },
    async $transaction(callback) {
      const startRevision = revision
      const waitlistSnapshot = waitlistRows.map((row) => ({ ...row }))
      const clientSnapshot = new Map([...clients].map(([id, client]) => [id, { ...client }]))
      const staged = {
        waitlistRows: [],
        clients: new Map(),
        contactWrites: 0,
        quotaCharges: 0,
      }
      let release = null
      const visibleClients = () => new Map([...clientSnapshot, ...staged.clients]).values()
      const tx = {
        __staged: staged,
        __startRevision: startRevision,
        async $queryRaw(_strings, ...values) {
          assert.match(values[0], /^public-waitlist-v1:/)
          release = await mutex.acquire()
          events.push("tx-lock")
          return []
        },
        practice: prisma.practice,
        bookingWaitlistEntry: {
          async findFirst(query) {
            return findRow(query, "replay-transaction", [...waitlistSnapshot, ...staged.waitlistRows])
          },
          async create({ data }) {
            events.push("entry-create")
            if (shouldFailTransaction) {
              shouldFailTransaction = false
              throw new Error("injected transaction failure")
            }
            if (waitlistRows.some((row) => row.id === data.id)) {
              const error = new Error("exact owner id unique conflict")
              error.code = "P2002"
              throw error
            }
            const row = {
              ...data,
              id: data.id ?? "generated-waitlist-" + nextId++,
              status: "OPEN",
              convertedBookingGroupId: null,
            }
            staged.waitlistRows.push(row)
            return row
          },
          async updateMany() {
            throw new Error("staff conversion is outside the waitlist harness")
          },
        },
        practiceClient: {
          async findFirst({ where }) {
            events.push("contact-read")
            return [...visibleClients()].find((client) => (
              client.id === where.id
              || (client.userId === null && client.email === where.email)
            )) ?? null
          },
          async update({ where, data }) {
            events.push("contact-write")
            staged.contactWrites += 1
            const client = { ...(staged.clients.get(where.id) ?? clientSnapshot.get(where.id)), ...data }
            staged.clients.set(client.id, client)
            return client
          },
          async create({ data }) {
            events.push("contact-write")
            staged.contactWrites += 1
            const client = { id: "client-" + nextId++, ...data }
            staged.clients.set(client.id, client)
            return client
          },
          async upsert({ where, create, update }) {
            events.push("contact-write")
            staged.contactWrites += 1
            const existing = [...visibleClients()].find((client) => (
              client.userId === where.practiceId_userId.userId
            ))
            const client = existing
              ? { ...existing, ...update }
              : { id: "client-" + nextId++, ...create }
            staged.clients.set(client.id, client)
            return client
          },
        },
        user: {
          async findUnique() {
            events.push("account-read")
            return { name: "Account Person", email: "account@example.com" }
          },
        },
      }

      try {
        const result = await callback(tx)
        if (shouldRetrySerializable) {
          shouldRetrySerializable = false
          const error = new Error("injected serialization conflict")
          error.code = "P2034"
          throw error
        }
        const dirty = staged.quotaCharges > 0
          || staged.waitlistRows.length > 0
          || staged.clients.size > 0
        if (dirty && startRevision !== revision) {
          const error = new Error("snapshot serialization conflict")
          error.code = "P2034"
          throw error
        }
        for (const [id, client] of staged.clients) clients.set(id, client)
        for (const row of staged.waitlistRows) {
          const practiceClient = clients.get(row.practiceClientId)
          waitlistRows.push({ ...row, practiceClient })
        }
        durable.entries += staged.waitlistRows.length
        durable.contactWrites += staged.contactWrites
        durable.quotaCharges += staged.quotaCharges
        if (dirty) revision += 1
        return result
      } finally {
        release?.()
      }
    },
  }

  const action = loadCompiledModule(
    actionSource,
    "app/calendar/actions/public-booking.waitlist-traffic-test.ts",
    {
      "server-only": {},
      "@/lib/client-bookings": {},
      "@/lib/practice-payments/booking-prepayment": prepaymentPolicy,
      "@/lib/practice-payments/booking-card-reserve": cardPolicy,
      "@/lib/practice-payments/card-reserve-settings": {},
      "@/lib/practice-payments/square-appointment-provider": {},
      "@/lib/practice-payments/square-booking-policy": {},
      "@/lib/practice-payments/booking-prepayment-service": { lockedBookingPaymentMode: async () => "PAY_AT_APPOINTMENT" },
      "@/lib/practice-payments/stripe-appointment-provider": {},
      "next/headers": {
        cookies: async () => ({ set: () => {} }),
        async headers() {
          events.push("headers")
          return new Headers({ "x-forwarded-for": "198.51.100.8" })
        },
      },
      "next/navigation": { redirect() { throw new Error("unexpected redirect") } },
      "@prisma/client": { Prisma: {} },
      "@/auth": {
        async getCurrentSession() {
          events.push("session")
          return sessionUserId ? { user: { id: sessionUserId } } : null
        },
      },
      "@/lib/auth-request": {
        authRequestNetworkIdentifier(request) {
          events.push("network")
          assert.equal(request.headers.get("x-forwarded-for"), "198.51.100.8")
          return "network-1"
        },
      },
      "@/lib/auth-security": {
        normalizeEmail(value) {
          return typeof value === "string" ? value.trim().toLowerCase() : ""
        },
      },
      "@/lib/waitlist-timed-occupancy.js": timedOccupancy,
      "@/lib/booking-waitlist-mail": {},
      "@/lib/booking-waitlist-sms": { acceptsWaitlistSmsNumber: () => acceptsSms },
      "@/lib/booking-waitlist-reservations": waitlistReservations,
      "@/lib/booking-waitlist": bookingWaitlist,
      "@/lib/service-catalog": serviceCatalog,
      "@/lib/booking-waitlist-guest-proof": bookingWaitlistGuestProof,
      "@/lib/booking-waitlist-resolution": bookingWaitlistResolution,
      "@/lib/booking-waitlist-openings": {},
      "@/lib/booking-policy": {
        capacityAllowsBooking: () => ({ allowed: true }),
        hasRestGapConflict: () => false,
        normalizePressureLevel(value) {
          const number = Number(value)
          return Number.isInteger(number) && number >= 1 && number <= 5 ? number : null
        },
        providerAppointmentLimitAllows: () => ({ allowed: true }),
      },
      "@/lib/calendar": {
        dateValue(value) {
          const date = value instanceof Date ? value : new Date(value)
          if (!Number.isFinite(date.getTime())) throw new Error("invalid date")
          return date
        },
        localDateTimeToUtc: () => null,
      },
      "@/lib/calendar-readiness": {
        async assertCalendarDatabaseReady() {
          events.push("readiness")
        },
      },
      "@/lib/calendar-sync-service": {
        async pushCalendarEventToGoogleBestEffort() {
          throw new Error("Google push is outside the waitlist harness")
        },
      },
      "@/lib/calendar-flows": {
        buildCalendarCreationPlan() {
          throw new Error("calendar creation is outside the waitlist harness")
        },
      },
      "@/lib/commerce/transactions": {
        async runCommerceTransaction(client, callback) {
          for (let attempt = 0; attempt < 3; attempt += 1) {
            events.push("transaction")
            assert.equal(client, prisma)
            try {
              return await client.$transaction(callback, { isolationLevel: "Serializable" })
            } catch (error) {
              if (error?.code !== "P2034" || attempt === 2) throw error
            }
          }
        },
      },
      "@/lib/operational-rate-limit": {
        async consumeOperationalRateLimitInTransaction(input) {
          events.push("limiter")
          assert.ok(input.transaction, "expected the caller-owned transaction")
          limiterCalls.push({
            operation: input.operation,
            networkIdentifier: input.networkIdentifier,
            practiceId: input.practiceId,
            owner: input.owner,
          })
          if (input.transaction.__startRevision !== revision && staleConflictCode) {
            const error = new Error("stale limiter snapshot")
            error.code = staleConflictCode
            throw error
          }
          if (shouldFailLimiterUnique) {
            shouldFailLimiterUnique = false
            const error = new Error("unrelated unique conflict")
            error.code = "P2002"
            throw error
          }
          if (limiterFailuresRemaining > 0) {
            limiterFailuresRemaining -= 1
            input.transaction.__staged.quotaCharges += 1
            throw new Error("injected limiter persistence failure")
          }
          if (limiterDecision.allowed) input.transaction.__staged.quotaCharges += 1
          return limiterDecision
        },
      },
      "@/lib/calendar-location-permissions": calendarPermissions, "@/lib/prisma": { prisma },
      "@/lib/practice-payments/booking-credit-terms": bookingCreditTerms,
      "@/lib/practice-payments/booking-credits": {
        // These requests use the existing booking and waitlist paths without a credit selection.
        BookingCreditUnavailableError: class extends Error {},
      },
      "@/lib/practice-appointment-ownership": { snapshotAppointmentOwnership },
      "@/lib/provider-booking-workload": { readProviderBookingWorkload },
      "@/lib/practitioner-calendar-lock": { lockPractitionerCalendar: async () => {} },
      "@/lib/practice-scheduling-access": { hasPracticeClientScheduling: async () => true },
      "@/lib/safe-error-code": { safeErrorCode },
      "@/lib/fixed-practice-locations": fixedPracticeLocations,
      "@/lib/mobile-practice-visits": mobilePracticeVisits,
      "@/lib/calendar-sync-conflicts": { ExternalCalendarBusyConflictError: class extends Error {} },
      "@/lib/public-booking-idempotency": publicBookingIdempotencyModule,
      "@/lib/booking-attendee": bookingAttendee,
      "@/lib/public-booking-picker": { sequenceOptionKey },
      "@/lib/public-booking-sequences": {
        PublicBookingCatalogUnavailableError,
        PUBLIC_SEQUENCE_PICKER_MAX_OPTIONS: 8,
        async publicBookingSequenceOptions(input) {
          events.push("solver")
          assert.equal(input.maxOptions, 1)
          assert.equal(input.catalogOnly, true)
          assert.ok(input.db, "expected the solver to use the caller-owned transaction")
          return {
            allowGuestBooking,
            practice: {
              id: "practice-1",
              slug: "practice-slug",
              publicBookingStateSlug: null,
              publicBookingSlug: null,
              timezone: "America/New_York",
              publicLocationLabel: "Main studio",
              fixedLocations,
            },
            policy: { teamSequencingEnabled },
            providers: catalogProviders,
            variants: [input.primaryServiceVariantId, ...input.addOnServiceVariantIds].map((id) => ({
              id, eligibleProviderIds: offerProviders[id] ?? [], serviceType: { eligibleProviderIds: [] },
            })),
            options: hasBookableOption ? [{ startsAt: PREFERRED_START }] : [],
          }
        },
      },
      "@/lib/public-booking-entry-channel": publicBookingEntry,
      "@/lib/auth-env": { getAuthSecret: () => "" },
      "@/lib/client-booking-access": clientBookingAccess,
      "@/lib/public-booking-url": {
        publicBookingPathForPractice(practice) {
          events.push("public-path")
          return practice.publicBookingStateSlug && practice.publicBookingSlug
            ? "/book/" + practice.publicBookingStateSlug + "/" + practice.publicBookingSlug
            : "/book/" + practice.slug
        },
      },
      "@/lib/public-request-id": publicRequestIdModule,
      "./access": {
        STAFF_ROLES: ["OWNER", "THERAPIST", "STAFF"],
        assertPracticeAccess: async () => ({ role: "OWNER" }),
        currentUserId: async () => "account-1",
        fieldString(formData, key) {
          const value = formData.get(key)
          return typeof value === "string" ? value.trim() : ""
        },
      },
      "./resource-allocation": {},
      "@/lib/calendar-resource-allocation.js": {},
      "./availability": {
        CalendarReservationConflictError: class extends Error {},
        OutsideProviderAvailabilityError: class extends Error {},
        async lockAppointmentSchedulingBusySources() {},
        async sweepAppointmentSchedulingPrepayments() {},
        assertNoCalendarEventConflict: async () => {},
        assertNoResourceConflict: async () => {},
        assertProviderAvailability: async () => {},
        lockAppointmentSchedulingRows: async () => {},
      },
      "./audit": { writeCalendarAuditAndNotifications: async () => {} },
      "./revalidation": {
        revalidateCalendarRoutes() {
          events.push("revalidate")
          durable.revalidations += 1
          if (shouldFailRevalidation) {
            shouldFailRevalidation = false
            throw new Error("injected post-commit revalidation failure")
          }
        },
      },
      "./service-catalog": {
        selectedAddOnVariantIds(formData) {
          return [...new Set(formData.getAll("addOnServiceVariantIds")
            .flatMap((value) => String(value).split(","))
            .map((value) => value.trim())
            .filter(Boolean))].slice(0, 4)
        },
        serviceResourceIds: () => [],
        serviceSnapshotForCreate: () => ({}),
      },
      "./public-booking-state": publicBookingStateModule,
    },
  )

  return {
    ...action,
    durable,
    events,
    limiterCalls,
    waitlistRows,
  }
}

describe("public booking waitlist traffic", () => {
  it("validates canonical bounded waitlist input before replay, quota, or protected reads", async () => {
    for (const formData of [
      waitlistForm({ requestId: "not-a-canonical-uuid" }),
      waitlistForm({ requestId: " " + WAITLIST_REQUEST_ID }),
      waitlistForm({ practiceId: "x".repeat(192) }),
      waitlistForm({ primaryServiceVariantId: "x".repeat(192) }),
      waitlistForm({ addOnServiceVariantIds: ["x".repeat(192)] }),
      waitlistForm({ preferredProviderId: "x".repeat(192) }),
      waitlistForm({ preferredStartsAt: "not-a-date" }),
      waitlistForm({ preferredStartsAt: "2026-09-03T14:00:00Z" }),
      waitlistForm({ preferredStartsAt: ` ${PREFERRED_START}` }),
      waitlistForm({ guestName: "x".repeat(192) }),
      waitlistForm({ guestEmail: "x".repeat(255) }),
      waitlistForm({ guestPhone: "x".repeat(192) }),
    ]) {
      const action = loadWaitlistAction()
      const result = await action.joinBookingWaitlist({ status: "IDLE" }, formData)

      assert.deepEqual(result, publicBookingStateModule.publicBookingValidationError())
      assert.deepEqual(action.limiterCalls, [])
      assert.doesNotMatch(
        action.events.join(","),
        /network|replay-|readiness|solver|contact-|tx-lock|entry-create|revalidate/,
      )
    }
  })

  it("maps a disabled guest policy to unavailable without exposing request data", async () => {
    const action = loadWaitlistAction({ allowGuestBooking: false })
    const errors = []
    const originalError = console.error
    console.error = (...args) => errors.push(args)

    try {
      assert.deepEqual(
        await action.joinBookingWaitlist({ status: "IDLE" }, waitlistForm()),
        publicBookingStateModule.publicBookingUnavailable(),
      )
    } finally {
      console.error = originalError
    }

    assert.deepEqual(action.durable, {
      entries: 0,
      contactWrites: 0,
      revalidations: 0,
      quotaCharges: 0,
    })
    assert.doesNotMatch(action.events.join(","), /contact-|entry-create|revalidate/)
    assert.deepEqual(errors, [[
      "Public booking action unavailable.",
      { operation: "WAITLIST_JOIN", failureClass: "POLICY", code: "unexpected_error" },
    ]])
    assert.doesNotMatch(JSON.stringify(errors), /sign in|practice-1|request|owner|guest|example|network-1/i)
  })

  it("replays exact guest requests including converted entries and an empty preferred start", async () => {
    for (const input of [
      {
        row: storedWaitlistRow({ status: "BOOKED", convertedBookingGroupId: "group-1" }),
        form: waitlistForm(),
      },
      {
        row: storedWaitlistRow({
          selection: waitlistSelection({ preferredStartsAt: "", preferredProviderId: "" }),
          preferredStartsAt: null,
          preferredProviderId: null,
        }),
        form: waitlistForm({ preferredStartsAt: "", preferredProviderId: "" }),
      },
    ]) {
      const action = loadWaitlistAction({ existingRows: [input.row] })
      const result = await action.joinBookingWaitlist({ status: "IDLE" }, input.form)

      assert.deepEqual(
        result,
        publicBookingStateModule.publicBookingSuccess("/book/practice-slug?waitlist=joined"),
      )
      assert.deepEqual(action.limiterCalls, [])
      assert.deepEqual(
        action.events.filter((event) => event === "replay-preflight" || event === "practice-path"),
        ["replay-preflight", "practice-path"],
      )
      assert.doesNotMatch(
        action.events.join(","),
        /solver|contact-|entry-create|revalidate/,
      )
    }
  })

  it("requires both authoritative signed-in owner mappings for replay", async () => {
    const accepted = loadWaitlistAction({
      sessionUserId: "account-1",
      existingRows: [storedWaitlistRow({ userId: "account-1" })],
    })
    assert.equal(
      (await accepted.joinBookingWaitlist({ status: "IDLE" }, waitlistForm())).status,
      "SUCCESS",
    )

    for (const row of [
      { ...storedWaitlistRow({ userId: "account-1" }), createdById: "other-account" },
      {
        ...storedWaitlistRow({ userId: "account-1" }),
        practiceClient: { userId: "other-account", email: "other@example.com" },
      },
    ]) {
      const action = loadWaitlistAction({ sessionUserId: "account-1", existingRows: [row] })
      assert.deepEqual(
        await action.joinBookingWaitlist({ status: "IDLE" }, waitlistForm()),
        publicBookingStateModule.publicBookingConflict(),
      )
      assert.deepEqual(action.limiterCalls, [])
    }
  })

  it("maps changed selection, owner, practice, or persisted evidence to generic conflict", async () => {
    const inputs = [
      { row: storedWaitlistRow(), form: waitlistForm({ requestedPressureLevel: "4" }) },
      { row: storedWaitlistRow({ guestEmail: "other@example.com" }), form: waitlistForm() },
      { row: storedWaitlistRow({ practiceId: "other-practice" }), form: waitlistForm() },
      { row: storedWaitlistRow({ primaryServiceVariantId: "other-primary" }), form: waitlistForm() },
      { row: storedWaitlistRow({ addOnServiceVariantIds: ["other-addon"] }), form: waitlistForm() },
      { row: storedWaitlistRow({ preferredProviderId: "other-provider" }), form: waitlistForm() },
      {
        row: storedWaitlistRow({
          preferredStartsAt: new Date("2026-09-04T14:00:00.000Z"),
        }),
        form: waitlistForm(),
      },
    ]
    for (const input of inputs) {
      const action = loadWaitlistAction({ existingRows: [input.row] })
      assert.deepEqual(
        await action.joinBookingWaitlist({ status: "IDLE" }, input.form),
        publicBookingStateModule.publicBookingConflict(),
      )
      assert.deepEqual(action.limiterCalls, [])
      assert.doesNotMatch(
        action.events.join(","),
        /practice-path|readiness|solver|contact-|tx-lock|entry-create|revalidate/,
      )
    }
  })

  it("locks and rechecks before consuming quota and performing availability or contact work", async () => {
    const guest = loadWaitlistAction()
    assert.equal(
      (await guest.joinBookingWaitlist({ status: "IDLE" }, waitlistForm())).status,
      "SUCCESS",
    )
    assert.deepEqual(guest.limiterCalls, [{
      operation: "WAITLIST_JOIN",
      networkIdentifier: "network-1",
      practiceId: "practice-1",
      owner: { kind: "GUEST_EMAIL", value: "guest@example.com" },
    }])
    assert.ok(guest.events.indexOf("replay-preflight") < guest.events.indexOf("transaction"))
    assert.ok(guest.events.indexOf("transaction") < guest.events.indexOf("tx-lock"))
    assert.ok(guest.events.indexOf("replay-transaction") < guest.events.indexOf("limiter"))
    assert.ok(guest.events.indexOf("limiter") < guest.events.indexOf("solver"))
    assert.ok(guest.events.indexOf("limiter") < guest.events.indexOf("contact-read"))

    const account = loadWaitlistAction({ sessionUserId: "account-1" })
    assert.equal(
      (await account.joinBookingWaitlist({ status: "IDLE" }, waitlistForm())).status,
      "SUCCESS",
    )
    assert.deepEqual(account.limiterCalls[0].owner, {
      kind: "ACCOUNT_ID",
      value: "account-1",
    })
    assert.doesNotMatch(account.waitlistRows[0].id, /account-1|guest|example|555/)
  })

  it("maps quota denial and outage without availability, contact, entry, or revalidation work", async () => {
    for (const input of [
      {
        decision: { allowed: false, reason: "RATE_LIMITED", retryAfterSeconds: 47 },
        expected: publicBookingStateModule.publicBookingRateLimited(47),
      },
      {
        decision: { allowed: false, reason: "UNAVAILABLE" },
        expected: publicBookingStateModule.publicBookingUnavailable(),
      },
    ]) {
      const action = loadWaitlistAction({ limiterDecision: input.decision })
      assert.deepEqual(
        await action.joinBookingWaitlist({ status: "IDLE" }, waitlistForm()),
        input.expected,
      )
      assert.deepEqual(action.durable, {
        entries: 0,
        contactWrites: 0,
        revalidations: 0,
        quotaCharges: 0,
      })
      assert.doesNotMatch(
        action.events.join(","),
        /solver|contact-|entry-create|revalidate/,
      )
    }
  })

  it("saves the requested windows and preferences when other booking options exist", async (t) => {
    t.mock.timers.enable({ apis: ["Date"], now: new Date("2026-12-03T12:00:00.000Z") })
    const action = loadWaitlistAction({ sessionUserId: "account-1", hasBookableOption: true })
    const first = new Date(Date.now() + 5 * 86_400_000).toISOString().slice(0, 10)
    const second = new Date(Date.now() + 7 * 86_400_000).toISOString().slice(0, 10)
    const result = await action.joinBookingWaitlist({ status: "IDLE" }, waitlistForm({
      preferredStartsAt: "",
      windowTimeZone: "America/New_York",
      windowStartsAt: [`${first}T14:00`, `${second}T10:00`],
      windowEndsAt: [`${first}T17:00`, `${second}T13:00`],
      providerPreference: "REQUIRED",
      preferredLocationId: "practice-1",
      locationPreference: "PREFERRED",
    }))

    assert.equal(result.status, "SUCCESS")
    assert.equal(action.limiterCalls.length, 1)
    assert.deepEqual(action.waitlistRows[0].requestWindows, [
      { startsAt: `${first}T19:00:00.000Z`, endsAt: `${first}T22:00:00.000Z` },
      { startsAt: `${second}T15:00:00.000Z`, endsAt: `${second}T18:00:00.000Z` },
    ])
    assert.equal(action.waitlistRows[0].expiresAt.toISOString(), `${second}T18:00:00.000Z`)
    assert.equal(action.waitlistRows[0].providerPreference, "REQUIRED")
    assert.equal(action.waitlistRows[0].locationPreference, "PREFERRED")
    assert.equal(action.waitlistRows[0].preferredLocationId, "practice-1")
  })

  it("requires an eligible provider for a specific offer and allows a preferred fallback", async (t) => {
    t.mock.timers.enable({ apis: ["Date"], now: new Date("2026-12-03T12:00:00.000Z") })
    const catalogProviders = ["provider-1", "provider-2"].map((userId) => ({ userId, publiclyBookable: true }))
    const options = { sessionUserId: "account-1", catalogProviders, offerProviders: { "primary-60": ["provider-2"] } }
    const form = (providerPreference) => waitlistForm({
      preferredStartsAt: "", providerPreference,
      windowTimeZone: "America/New_York", windowStartsAt: ["2026-12-04T14:00"], windowEndsAt: ["2026-12-04T17:00"],
    })
    const required = loadWaitlistAction(options)
    assert.deepEqual(await required.joinBookingWaitlist({ status: "IDLE" }, form("REQUIRED")), publicBookingStateModule.publicBookingUnavailable())
    assert.equal(required.waitlistRows.length, 0)

    const preferred = loadWaitlistAction(options)
    assert.equal((await preferred.joinBookingWaitlist({ status: "IDLE" }, form("PREFERRED"))).status, "SUCCESS")
    assert.equal(preferred.waitlistRows[0].preferredProviderId, "provider-1")
    assert.equal(preferred.waitlistRows[0].providerPreference, "PREFERRED")
  })

  it("admits waitlist add-ons only when the practice can assign all services", async () => {
    const catalogProviders = ["provider-1", "provider-2"].map((userId) => ({ userId, publiclyBookable: true }))
    const offerProviders = { "primary-60": ["provider-1"], "addon-15": ["provider-2"] }
    const solo = loadWaitlistAction({ catalogProviders, offerProviders, teamSequencingEnabled: false })
    assert.deepEqual(await solo.joinBookingWaitlist({ status: "IDLE" }, waitlistForm()), publicBookingStateModule.publicBookingUnavailable())
    assert.equal(solo.waitlistRows.length, 0)

    const team = loadWaitlistAction({ catalogProviders, offerProviders, teamSequencingEnabled: true })
    assert.equal((await team.joinBookingWaitlist({ status: "IDLE" }, waitlistForm())).status, "SUCCESS")
    assert.deepEqual(team.waitlistRows[0].addOnServiceVariantIds, ["addon-20", "addon-15"])
  })

  const textNoticeSelection = {
    preferredStartsAt: "", preferredProviderId: "",
    windowTimeZone: "America/New_York", windowStartsAt: ["2026-12-04T14:00"], windowEndsAt: ["2026-12-04T17:00"],
    waitlistNoticeChannel: "SMS", waitlistSmsConsent: "yes", waitlistSmsPhone: "+1 (202) 555-0165",
  }

  it("rejects new SMS-only enrollment when safe SMS delivery is unavailable", async (t) => {
    t.mock.timers.enable({ apis: ["Date"], now: new Date("2026-12-03T12:00:00.000Z") })
    const action = loadWaitlistAction({ sessionUserId: "account-1" })
    const result = await action.joinBookingWaitlist({ status: "IDLE" }, waitlistForm(textNoticeSelection))
    assert.deepEqual(result, {
      status: "VALIDATION_ERROR",
      message: "Text notices are unavailable for this number. Choose Email to join the waitlist.",
    })
    assert.equal(action.durable.entries, 0)
    assert.equal(action.durable.quotaCharges, 0)
  })

  it("requires affirmative consent and rejects changing the recipient or channels on replay", async (t) => {
    const now = new Date("2026-12-03T12:00:00.000Z")
    t.mock.timers.enable({ apis: ["Date"], now })
    const action = loadWaitlistAction({ sessionUserId: "account-1", acceptsSms: true })
    const join = (changes = {}) => action.joinBookingWaitlist({ status: "IDLE" }, waitlistForm({ ...textNoticeSelection, ...changes }))
    assert.equal((await join({ waitlistSmsConsent: "" })).status, "VALIDATION_ERROR")
    assert.equal((await join()).status, "SUCCESS")
    assert.equal((await join({ waitlistSmsPhone: "+12025550165" })).status, "SUCCESS")
    assert.equal((await join({ waitlistSmsPhone: "+12025550166" })).status, "CONFLICT")
    assert.equal((await join({ waitlistNoticeChannel: "BOTH" })).status, "CONFLICT")
    assert.equal(action.durable.entries, 1)
    assert.equal(action.durable.quotaCharges, 1)
  })

  it("replays the same windows after expiry and rejects changed windows for the same request", async (t) => {
    t.mock.timers.enable({ apis: ["Date"], now: new Date("2026-12-03T12:00:00.000Z") })
    const action = loadWaitlistAction({ sessionUserId: "account-1" })
    const selection = {
      preferredStartsAt: "", preferredProviderId: "",
      windowTimeZone: "America/New_York", windowStartsAt: ["2026-12-04T14:00"], windowEndsAt: ["2026-12-04T17:00"],
    }
    const result = await action.joinBookingWaitlist({ status: "IDLE" }, waitlistForm(selection))
    assert.equal(result.status, "SUCCESS")
    t.mock.timers.setTime(Date.parse("2026-12-05T12:00:00.000Z"))
    assert.deepEqual(await action.joinBookingWaitlist({ status: "IDLE" }, waitlistForm(selection)), result)
    assert.equal(
      (await action.joinBookingWaitlist({ status: "IDLE" }, waitlistForm({ ...selection, windowEndsAt: ["2026-12-04T18:00"] }))).status,
      "CONFLICT",
    )
    assert.equal(action.durable.entries, 1)
    assert.equal(action.durable.quotaCharges, 1)
  })

  it("rejects a skipped local clock time before recording a guest or quota charge", async (t) => {
    t.mock.timers.enable({ apis: ["Date"], now: new Date("2027-03-13T12:00:00.000Z") })
    const action = loadWaitlistAction()
    const join = (start) => action.joinBookingWaitlist({ status: "IDLE" }, waitlistForm({
      preferredStartsAt: "", preferredProviderId: "", windowTimeZone: "America/New_York",
      windowStartsAt: [start], windowEndsAt: ["2027-03-14T04:00"],
      guestManagementToken: "a9".repeat(32),
    }))
    const result = await join("2027-03-14T02:30")
    assert.deepEqual(result, {
      status: "VALIDATION_ERROR",
      message: "Review your waitlist window dates and times in the practice time zone.",
    })
    assert.equal(action.durable.entries, 0)
    assert.equal(action.durable.contactWrites, 0)
    assert.ok(!action.events.includes("contact-write"))
    assert.equal(action.durable.quotaCharges, 0)

    assert.equal((await join("2027-03-14T03:30")).status, "SUCCESS")
    assert.equal(action.waitlistRows[0].createdById, null)
    assert.equal(action.durable.contactWrites, 1)
    assert.equal(action.durable.quotaCharges, 1)
  })

  it("accepts a published fixed venue and fences a different or removed venue before creating another entry", async (t) => {
    t.mock.timers.enable({ apis: ["Date"], now: new Date("2026-12-03T12:00:00.000Z") })
    const fixedLocations = [{ id: "studio-east" }, { id: "studio-west" }]
    const action = loadWaitlistAction({ sessionUserId: "account-1", fixedLocations })
    const selection = {
      preferredStartsAt: "", preferredProviderId: "", windowTimeZone: "America/New_York",
      windowStartsAt: ["2026-12-04T14:00"], windowEndsAt: ["2026-12-04T17:00"],
      preferredLocationId: "studio-east", locationPreference: "REQUIRED",
    }
    const submit = (overrides = {}) => action.joinBookingWaitlist({ status: "IDLE" }, waitlistForm({ ...selection, ...overrides }))
    const first = await submit()
    assert.equal(first.status, "SUCCESS")
    assert.equal((await submit({ preferredLocationId: "studio-west" })).status, "CONFLICT")
    fixedLocations.shift()
    assert.deepEqual(await submit(), first)
    assert.equal((await submit({ requestId: "c89148a7-cae4-4f8d-a7b2-fdc922f13767" })).status, "UNAVAILABLE")
    assert.equal(action.durable.entries, 1)
  })

  it("locks and rechecks before contact and explicit waitlist owner creation", async () => {
    const action = loadWaitlistAction()
    const result = await action.joinBookingWaitlist({ status: "IDLE" }, waitlistForm())

    assert.equal(result.status, "SUCCESS")
    assert.deepEqual(action.events.filter((event) => [
      "tx-lock",
      "replay-transaction",
      "limiter",
      "solver",
      "contact-read",
      "contact-write",
      "entry-create",
      "revalidate",
    ].includes(event)), [
      "tx-lock",
      "replay-transaction",
      "limiter",
      "solver",
      "contact-read",
      "contact-write",
      "entry-create",
      "revalidate",
    ])
    assert.equal(
      action.waitlistRows[0].id,
      publicBookingIdempotencyModule.publicWaitlistRequestOwner(waitlistSelection()).id,
    )
  })

  it("serializes concurrent same and changed waitlist selections under one prefix", async () => {
    const same = loadWaitlistAction()
    const sameResults = await Promise.all([
      same.joinBookingWaitlist({ status: "IDLE" }, waitlistForm()),
      same.joinBookingWaitlist({ status: "IDLE" }, waitlistForm()),
    ])
    assert.deepEqual(sameResults.map((result) => result.status), ["SUCCESS", "SUCCESS"])
    assert.deepEqual(same.durable, {
      entries: 1,
      contactWrites: 1,
      revalidations: 1,
      quotaCharges: 1,
    })

    assert.equal(same.events.filter((event) => event === "transaction").length, 3)
    const changed = loadWaitlistAction()
    const changedResults = await Promise.all([
      changed.joinBookingWaitlist({ status: "IDLE" }, waitlistForm()),
      changed.joinBookingWaitlist(
        { status: "IDLE" },
        waitlistForm({ requestedPressureLevel: "4" }),
      ),
    ])
    assert.deepEqual(
      changedResults.map((result) => result.status).sort(),
      ["CONFLICT", "SUCCESS"],
    )
    assert.deepEqual(changed.durable, {
      entries: 1,
      contactWrites: 1,
      revalidations: 1,
      quotaCharges: 1,
    })
    assert.equal(changed.events.filter((event) => event === "transaction").length, 3)
  })

  it("rolls back a failed waitlist transaction so the same request can retry", async () => {
    const action = loadWaitlistAction({ failFirstTransaction: true })
    assert.deepEqual(
      await action.joinBookingWaitlist({ status: "IDLE" }, waitlistForm()),
      publicBookingStateModule.publicBookingUnavailable(),
    )
    assert.deepEqual(action.durable, {
      entries: 0,
      contactWrites: 0,
      revalidations: 0,
      quotaCharges: 0,
    })
    assert.equal(action.waitlistRows.length, 0)

    assert.equal(
      (await action.joinBookingWaitlist({ status: "IDLE" }, waitlistForm())).status,
      "SUCCESS",
    )
    assert.deepEqual(action.durable, {
      entries: 1,
      contactWrites: 1,
      revalidations: 1,
      quotaCharges: 1,
    })
  })

  it("recovers a post-commit ambiguity without repeating protected work", async () => {
    const action = loadWaitlistAction({ failFirstRevalidation: true })
    assert.deepEqual(
      await action.joinBookingWaitlist({ status: "IDLE" }, waitlistForm()),
      publicBookingStateModule.publicBookingUnavailable(),
    )
    assert.deepEqual(action.durable, {
      entries: 1,
      contactWrites: 1,
      revalidations: 1,
      quotaCharges: 1,
    })

    assert.equal(
      (await action.joinBookingWaitlist({ status: "IDLE" }, waitlistForm())).status,
      "SUCCESS",
    )
    assert.deepEqual(action.durable, {
      entries: 1,
      contactWrites: 1,
      revalidations: 1,
      quotaCharges: 1,
    })
    assert.equal(action.events.filter((event) => event === "solver").length, 1)
  })

  it("rolls limiter persistence failures back before availability or waitlist writes", async () => {
    const action = loadWaitlistAction({ failLimiterPersistence: 2 })
    const errors = []
    const originalError = console.error
    console.error = (...args) => errors.push(args)

    try {
      assert.deepEqual(
        await action.joinBookingWaitlist({ status: "IDLE" }, waitlistForm()),
        publicBookingStateModule.publicBookingUnavailable(),
      )
      assert.deepEqual(
        await action.joinBookingWaitlist({ status: "IDLE" }, waitlistForm()),
        publicBookingStateModule.publicBookingUnavailable(),
      )
    } finally {
      console.error = originalError
    }
    assert.equal(action.durable.quotaCharges, 0)
    assert.equal(action.waitlistRows.length, 0)
    assert.doesNotMatch(action.events.join(","), /solver|contact-|entry-create|revalidate/)
    assert.deepEqual(errors, [[
      "Public booking action unavailable.",
      { operation: "WAITLIST_JOIN", failureClass: "UNEXPECTED", code: "unexpected_error" },
    ]])
    assert.doesNotMatch(JSON.stringify(errors), /injected|request|owner|guest|example|network-1/i)
  })

  it("retries the complete Serializable unit without double-charging waitlist quota", async () => {
    const action = loadWaitlistAction({ retryFirstSerializableAttempt: true })

    assert.equal((await action.joinBookingWaitlist({ status: "IDLE" }, waitlistForm())).status, "SUCCESS")
    assert.equal(action.events.filter((event) => event === "transaction").length, 2)
    assert.equal(action.limiterCalls.length, 2)
    assert.deepEqual(action.durable, {
      entries: 1,
      contactWrites: 1,
      revalidations: 1,
      quotaCharges: 1,
    })
  })

  it("reconciles an expected stale-snapshot P2002 but fails closed on an unrelated unique conflict", async () => {
    const same = loadWaitlistAction({ staleConflictCode: null })
    const sameResults = await Promise.all([
      same.joinBookingWaitlist({ status: "IDLE" }, waitlistForm()),
      same.joinBookingWaitlist({ status: "IDLE" }, waitlistForm()),
    ])
    assert.deepEqual(sameResults.map((result) => result.status), ["SUCCESS", "SUCCESS"])
    assert.deepEqual(same.durable, {
      entries: 1,
      contactWrites: 1,
      revalidations: 1,
      quotaCharges: 1,
    })
    assert.equal(same.events.filter((event) => event === "entry-create").length, 2)
    assert.equal(same.events.filter((event) => event === "transaction").length, 2)

    const changed = loadWaitlistAction()
    const changedResults = await Promise.all([
      changed.joinBookingWaitlist({ status: "IDLE" }, waitlistForm()),
      changed.joinBookingWaitlist(
        { status: "IDLE" },
        waitlistForm({ requestedPressureLevel: "4" }),
      ),
    ])
    assert.deepEqual(changedResults.map((result) => result.status).sort(), ["CONFLICT", "SUCCESS"])
    assert.equal(changed.durable.entries, 1)
    assert.equal(changed.durable.quotaCharges, 1)

    const unrelated = loadWaitlistAction({ failLimiterUniqueWithoutWinner: true })
    assert.deepEqual(
      await unrelated.joinBookingWaitlist({ status: "IDLE" }, waitlistForm()),
      publicBookingStateModule.publicBookingUnavailable(),
    )
    assert.equal(unrelated.waitlistRows.length, 0)
    assert.equal(unrelated.durable.quotaCharges, 0)
    assert.equal(unrelated.events.filter((event) => event === "entry-create").length, 0)
  })
})
