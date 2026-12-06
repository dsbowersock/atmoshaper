import * as publicBookingEntry from "../lib/public-booking-entry-channel.ts"
import * as serviceCatalog from "../lib/service-catalog.js"
import * as bookingCreditTerms from "../lib/practice-payments/booking-credit-terms.ts"
import * as bookingAttendee from "../lib/booking-attendee.ts"
import * as mobilePracticeVisits from "../lib/mobile-practice-visits.ts"
import * as calendarPermissions from "../lib/calendar-location-permissions.js"
import { localDateTimeToUtc } from "../lib/calendar.js"
import * as appointmentNoticePreferences from "../lib/appointment-notice-preferences.ts"
import { normalizePublicBookingSequenceDescriptor, PublicBookingCatalogUnavailableError } from "../lib/public-booking-sequences.js"
import * as fixedPracticeLocations from "../lib/fixed-practice-locations.ts"
import * as resourceAllocation from "../lib/calendar-resource-allocation.js"
import * as waitlistReservations from "../lib/booking-waitlist-reservations.ts"
import * as timedOccupancy from "../lib/waitlist-timed-occupancy.js"
import * as clientBookingAccess from "../lib/client-booking-access.ts"
import assert from "node:assert/strict"
import { normalizeBookingPolicy, isPublicBookingProvider, bookingStatusForApprovalMode, providerAppointmentLimitAllows } from "../lib/booking-policy.js"
import * as bookingWaitlist from "../lib/booking-waitlist.ts"
import * as bookingWaitlistGuestProof from "../lib/booking-waitlist-guest-proof.ts"
import * as bookingWaitlistResolution from "../lib/booking-waitlist-resolution.ts"
import { readProviderBookingWorkload } from "../lib/provider-booking-workload.js"
import * as prepaymentPolicy from "../lib/practice-payments/booking-prepayment.js"
import * as paymentDomain from "../lib/practice-payments/domain.js"
import * as cardPolicy from "../lib/practice-payments/booking-card-reserve.js"
import { appointmentMerchantReviewKey, snapshotAppointmentOwnership } from "../lib/practice-appointment-ownership.ts"
import { readFile } from "node:fs/promises"
import { describe, it } from "node:test"

import { PUBLIC_SEQUENCE_PICKER_MAX_OPTIONS } from "../lib/public-booking-sequences.js"
import { sequenceOptionKey } from "../lib/public-booking-picker.js"
import { safeErrorCode } from "../lib/safe-error-code.js"
import { createCompiledModuleLoader } from "./helpers/compiled-module.mjs"
import { loadAppointmentPilotAccess, withAppointmentPilot } from "./helpers/appointment-pilot.mjs"

const loadCompiledModule = createCompiledModuleLoader(import.meta.url)
const pilotAccess = loadAppointmentPilotAccess()
const squarePolicyPath = "lib/practice-payments/square-booking-policy.ts"
const squarePolicy = loadCompiledModule(await readFile(new URL("../" + squarePolicyPath, import.meta.url), "utf8"), squarePolicyPath, {
  "server-only": {}, "./booking-prepayment": prepaymentPolicy, "./booking-card-reserve": cardPolicy, "./domain": paymentDomain,
})
const square = { enabled: true, mode: "sandbox", applicationId: "square-app", cardReserveEnabled: true }
const readySquareSeller = { id: "merchant", practiceId: "practice-1", sellerName: "Square Seller", locationName: "Location",
  locationId: "square-location", merchantId: "square-seller", mode: square.mode, applicationId: square.applicationId,
  collectionEnabled: true, useForNewAppointments: true, confirmedById: "square-owner", cardReserveAuthorized: true }
const [
  publicBookingActionsSource,
  actionStateSource,
  publicRequestIdSource,
  publicRequestOwnerSource,
  publicBookingIdempotencySource,
] = await Promise.all([
  readFile(new URL("../app/calendar/actions/public-booking.ts", import.meta.url), "utf8"),
  readFile(new URL("../app/calendar/actions/public-booking-state.ts", import.meta.url), "utf8"),
  readFile(new URL("../lib/public-request-id.ts", import.meta.url), "utf8"),
  readFile(new URL("../lib/public-request-owner.ts", import.meta.url), "utf8"),
  readFile(new URL("../lib/public-booking-idempotency.ts", import.meta.url), "utf8"),
])

const publicRequestIdModule = loadCompiledModule(
  publicRequestIdSource,
  "lib/public-request-id.booking-create-traffic-test.ts",
)
const publicRequestOwnerModule = loadCompiledModule(
  publicRequestOwnerSource,
  "lib/public-request-owner.booking-create-traffic-test.ts",
  {
    "server-only": {},
    "./public-request-id.ts": publicRequestIdModule,
  },
)
const publicBookingIdempotencyModule = loadCompiledModule(
  publicBookingIdempotencySource,
  "lib/public-booking-idempotency.booking-create-traffic-test.ts",
  {
    "server-only": {},
    "./public-request-id.ts": publicRequestIdModule,
    "./public-request-owner.ts": publicRequestOwnerModule,
  },
)
const publicBookingStateModule = loadCompiledModule(
  actionStateSource,
  "app/calendar/actions/public-booking-state.booking-create-traffic-test.ts",
)

const openingsPath = "lib/booking-waitlist-openings.ts"
const waitlistOpenings = loadCompiledModule(await readFile(new URL("../" + openingsPath, import.meta.url), "utf8"), openingsPath, {
  "server-only": {}, "@/lib/auth-security": { normalizeEmail: (value) => value?.trim().toLowerCase() ?? "" },
  "@/lib/calendar": {}, "@/lib/booking-policy": {}, "@/lib/fixed-practice-locations": {},
  "@/lib/booking-waitlist-category-ranking": {}, "@/lib/booking-waitlist": bookingWaitlist,
  "@/lib/booking-waitlist-sms": {}, "@/lib/booking-waitlist-guest-proof": bookingWaitlistGuestProof,
  "@/lib/practice-scheduling-access": {}, "@/lib/practice-payments/booking-prepayment": prepaymentPolicy,
  "@/lib/practice-payments/pilot-access": pilotAccess, "@/lib/public-booking-picker": { sequenceOptionKey },
  "./booking-waitlist-reservations": waitlistReservations, "@/lib/public-booking-sequences": {},
  "@/lib/waitlist-timed-occupancy.js": timedOccupancy,
})

const WAITLIST_OPENING_ID = "123e4567-e89b-42d3-a456-426614174001"
const WAITLIST_RELEASE_ID = "prior-cancelled-appointment-event"
const BOOKING_REQUEST_ID = "123e4567-e89b-42d3-a456-426614174000"
const BOOKING_START = "2026-09-02T14:00:00.000Z"
const ADD_ON_START = "2026-09-02T15:00:00.000Z"
const ADD_ON_END = "2026-09-02T15:15:00.000Z"
const BOOKING_OPTION = {
  startsAt: BOOKING_START,
  endsAt: ADD_ON_END,
  status: "REQUESTED",
  items: [
    { sortOrder: 0, providerUserId: "provider-1", serviceVariantId: "primary-60", startsAt: BOOKING_START, endsAt: ADD_ON_START, occupiedStartsAt: BOOKING_START, occupiedEndsAt: ADD_ON_START, massageCapacityMinutes: 60 },
    { sortOrder: 1, providerUserId: "provider-1", serviceVariantId: "addon-15", startsAt: ADD_ON_START, endsAt: ADD_ON_END, occupiedStartsAt: ADD_ON_START, occupiedEndsAt: ADD_ON_END, massageCapacityMinutes: 15 },
  ],
}
const BUFFERED_BOOKING_OPTION = {
  ...BOOKING_OPTION,
  endsAt: "2026-09-02T16:15:00.000Z",
  items: [
    { ...BOOKING_OPTION.items[0], occupiedStartsAt: "2026-09-02T13:45:00.000Z", occupiedEndsAt: "2026-09-02T16:00:00.000Z" },
    { ...BOOKING_OPTION.items[1], startsAt: "2026-09-02T16:00:00.000Z", endsAt: "2026-09-02T16:15:00.000Z",
      occupiedStartsAt: "2026-09-02T16:00:00.000Z", occupiedEndsAt: "2026-09-02T16:15:00.000Z" },
  ],
}
const TIMED_BOOKING_RESERVATIONS = waitlistReservations.reservationsForWaitlistOption({
  ...BOOKING_OPTION, items: BOOKING_OPTION.items.map((item) => ({ ...item, resourceIds: [] })),
})
const TEAM_BOOKING_OPTION = {
  ...BOOKING_OPTION,
  items: [BOOKING_OPTION.items[0], { ...BOOKING_OPTION.items[1], providerUserId: "provider-2" }],
}
const BOOKING_SEQUENCE_KEY = JSON.stringify([
  BOOKING_START,
  [
    ["provider-1", "primary-60", BOOKING_START, ADD_ON_START],
    ["provider-1", "addon-15", ADD_ON_START, ADD_ON_END],
  ],
])
const BUFFERED_BOOKING_SEQUENCE_KEY = JSON.stringify([BOOKING_START, BUFFERED_BOOKING_OPTION.items.map((item) => [
  item.providerUserId, item.serviceVariantId, item.startsAt, item.endsAt,
])])
const TEAM_BOOKING_SEQUENCE_KEY = BOOKING_SEQUENCE_KEY.replace('"provider-1","addon-15"', '"provider-2","addon-15"')

function bookingForm(overrides = {}) {
  const values = {
    requestId: BOOKING_REQUEST_ID,
    practiceId: "practice-1",
    primaryServiceVariantId: "primary-60",
    addOnServiceVariantIds: ["addon-15"],
    requestedPressureLevel: "3",
    startsAt: BOOKING_START,
    sequenceOptionKey: BOOKING_SEQUENCE_KEY,
    expectedBookingStatus: "REQUESTED",
    preferredProviderId: "provider-1",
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

function bookingSelection(overrides = {}) {
  return {
    requestId: BOOKING_REQUEST_ID,
    primaryServiceVariantId: "primary-60",
    addOnServiceVariantIds: ["addon-15"],
    requestedPressureLevel: 3,
    requestedStartsAt: BOOKING_START,
    preferredProviderId: "provider-1",
    ...overrides,
  }
}

function storedBookingRow({
  selection = bookingSelection(),
  practiceId = "practice-1",
  userId = null,
  guestEmail = "guest@example.com",
  requestedPressureLevel = selection.requestedPressureLevel,
} = {}) {
  const owner = publicBookingIdempotencyModule.publicBookingRequestOwner(selection)
  return {
    id: owner.id,
    practiceId,
    practiceClientId: userId ? "client-account" : "client-guest",
    createdById: userId,
    requestedPressureLevel,
    status: "REQUESTED",
    practiceClient: {
      userId,
      email: userId ? "account@example.com" : guestEmail,
    },
    appointments: [
      {
        bookingGroupOrder: 0,
        serviceVariantId: "primary-60",
        therapistId: "provider-1",
        startsAt: new Date(BOOKING_START),
        endsAt: new Date(ADD_ON_START),
      },
      {
        bookingGroupOrder: 1,
        serviceVariantId: "addon-15",
        therapistId: "provider-1",
        startsAt: new Date(ADD_ON_START),
        endsAt: new Date(ADD_ON_END),
      },
    ],
  }
}

function createPrefixMutex() {
  let locked = false
  const waiters = []
  return {
    async acquire() {
      if (locked) {
        await new Promise((resolve) => waiters.push(resolve))
      } else {
        locked = true
      }
      return () => {
        const next = waiters.shift()
        if (next) next()
        else locked = false
      }
    },
  }
}

function loadBookingCreateAction({
  bookingLinkSecret = "",
  sessionUserId = null,
  limiterDecision = { allowed: true },
  existingRows = [],
  allowGuestBooking = true,
  clientScheduling = true,
  failFirstTransaction = false,
  failLimiterPersistence = false,
  limiterFailureCode = null,
  retryFirstSerializableAttempt = false,
  staleConflictCode = "P2034",
  failLimiterUniqueWithoutWinner = false,
  failFirstRevalidation = false,
  dropSecondSolverOptionAfterCommit = false,
  staleOccupiedConflict = null,
  solverOptions = [BOOKING_OPTION],
  practitionerMerchant = null,
  stripeMerchant = null,
  practitionerStripePolicyKey = null,
  requiresPrepayment = false,
  depositPractice = null,
  cardReservePractice = null,
  waitlistSelection = null,
  timedOffer = null,
  guestOpening = null,
  waitlistMinNoticeMinutes = null,
  ordinaryMinNoticeMinutes = waitlistMinNoticeMinutes ?? 0,
  bookingPaymentExpiresAt = new Date(BOOKING_START),
  replacementSource = null,
  addOnCancellationPolicy = null,
  squareMerchant = null,
  practitionerSquarePolicyKey = null,
  delegatePolicy = null,
  providerDelegatePolicies = [],
  existingProviderAppointments = [],
  couplesBooking = false,
  concurrentPackage = null,
  staffConversionRoomHeld = false,
  onEventCreate = () => {},
  onOpeningClaim = () => {},
} = {}) {
  class FixtureReservationConflict extends Error {}
  const staffWaitlist = staffConversionRoomHeld ? {
    id: "staff-entry", practiceId: "practice-1", status: "OPEN", expiresAt: null,
    practice: { id: "practice-1", fixedLocations: [], timezone: "UTC" },
    practiceClientId: "buyer-client", practiceClient: { userId: "buyer" },
    preferredLocationId: null, locationPreference: null, primaryServiceVariantId: "primary-60",
    addOnServiceVariantIds: ["addon-15"], requestedPressureLevel: 3,
  } : null
  const catalogVersion = new Date("2026-08-01T00:00:00.000Z")
  const catalog = [
    { id: "primary-60", ...(concurrentPackage && { concurrentPackageName: concurrentPackage, concurrentPackageVariantIds: ["addon-15"] }), serviceTypeId: "service-primary", priceCents: 8000, currency: "usd",
      updatedAt: catalogVersion, clientVisible: true,
      serviceType: { cancellationPolicy: null, updatedAt: catalogVersion, clientVisible: true, couplesBooking },
      resourceRequirements: (timedOffer ? [] : couplesBooking ? ["room"] : ["room", "warmer"]).map((resourceId) => ({ resourceId, resource: { active: true, practiceId: "practice-1" } })),
    },
    { id: "addon-15", serviceTypeId: "service-addon", priceCents: 2000, currency: "usd",
      updatedAt: catalogVersion, clientVisible: true,
      serviceType: { cancellationPolicy: addOnCancellationPolicy, updatedAt: catalogVersion, clientVisible: true },
    },
  ]
  const events = []
  const limiterCalls = []
  const reservedEvents = []
  const resourceReservations = []
  const bookingRows = [...existingRows]
  const receiptCookies = []
  const clients = new Map()
  for (const row of bookingRows) clients.set(row.practiceClientId, { id: row.practiceClientId, ...row.practiceClient })
  if (guestOpening) clients.set("buyer-client", { id: "buyer-client", userId: null, email: guestOpening.email })
  const mutex = createPrefixMutex()
  let nextId = 1
  let shouldFailTransaction = failFirstTransaction
  let limiterFailuresRemaining = typeof failLimiterPersistence === "number"
    ? failLimiterPersistence
    : failLimiterPersistence ? 1 : 0
  let shouldRetrySerializable = retryFirstSerializableAttempt
  let shouldFailLimiterUnique = failLimiterUniqueWithoutWinner
  let revision = 0
  let shouldFailRevalidation = failFirstRevalidation
  let solverCallCount = 0
  let resolveFirstCommit
  const firstCommit = new Promise((resolve) => { resolveFirstCommit = resolve })
  const durable = {
    calendarEvents: 0,
    appointments: 0,
    notifications: 0,
    pushes: 0,
    revalidations: 0,
    contactWrites: 0,
    quotaCharges: 0,
  }

  function findRow(query, event, rows = bookingRows) {
    events.push(event)
    const prefix = query.where.id.startsWith
    return rows.find((row) => row.id.startsWith(prefix)) ?? null
  }

  const prisma = {
    bookingWaitlistEntry: { findUnique: async ({ where }) => where.id === staffWaitlist?.id ? staffWaitlist : null },
    bookingGroup: {
      async findFirst(query) {
        return findRow(query, "replay-preflight")
      },
    },
    practice: {
      async findUniqueOrThrow({ select } = {}) {
        if (select?.bookingDepositFixedCents) return depositPractice
        return select ? { publicLocationLabel: null } : cardReservePractice
      },
      async findFirst({ where }) {
        const { some, none } = where.memberships
        return where.id === "practice-1" && some.userId === "pilot-owner" && some.role === "OWNER"
          && none.userId === "pilot-buyer" ? { id: where.id } : null
      },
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
      async findUnique({ where }) {
        return { role: "THERAPIST", practice: { name: "Synthetic Practice", publicLocationLabel: null, squareMerchant, stripeMerchant },
          practitionerSquareMerchant: squareMerchant?.useForNewAppointments === false ? squareMerchant : null,
          prepaymentPolicyKey: practitionerSquarePolicyKey ?? practitionerStripePolicyKey,
          practitionerMerchant: where.practiceId_userId.userId === "provider-2" ? practitionerMerchant : null }
      },
      async findFirst({ where }) {
        return where.role === "OWNER" && (where.userId === squareMerchant?.confirmedById
          || where.userId === (where.practiceId === "practice-1" ? stripeMerchant : practitionerMerchant)?.sellerConfirmedById)
          ? { id: "seller-owner" } : null
      },
      async findMany() {
        events.push("staff-read")
        return [{ userId: "staff-1" }]
      },
    },
    async $transaction(callback) {
      const startRevision = revision
      const bookingSnapshot = bookingRows.map((row) => ({ ...row }))
      const clientSnapshot = new Map([...clients].map(([id, client]) => [id, { ...client }]))
      const staged = {
        bookingRows: [],
        reservedEvents: [],
        resourceReservations: [],
        clients: new Map(),
        calendarEvents: 0,
        appointments: 0,
        notifications: 0,
        contactWrites: 0,
        quotaCharges: 0,
      }
      let release = null
      const visibleClients = () => new Map([...clientSnapshot, ...staged.clients]).values()
      const tx = {
        __staged: staged,
        __startRevision: startRevision,
        async $queryRaw(strings, ...values) {
          if (strings[0].includes('"BookingPolicy"')) return []
          if (concurrentPackage && strings[0]?.includes('"ProviderBookingPolicy"')) return []
          if (couplesBooking && strings[0].includes('"ServiceType"')) return [{ id: "service-primary" }]
          assert.match(values[0], /^public-booking-v1:/)
          release = await mutex.acquire()
          events.push("tx-lock")
          return []
        },
        practice: prisma.practice,
        practiceFixedLocation: { findFirst: async () => null },
        calendarResource: { findFirst: async () => couplesBooking ? { id: "room" } : null },
        bookingPolicy: { findUnique: async () => delegatePolicy },
        providerBookingPolicy: { findMany: async () => providerDelegatePolicies },
        practiceMembership: prisma.practiceMembership,
        practiceSquareMerchant: { findUnique: async () => squareMerchant },
        practiceStripeMerchant: { findUnique: async ({ where }) => where.practiceId === "practice-1" ? stripeMerchant : practitionerMerchant },
        bookingPrepayment: { create: async ({ data }) => {
          const group = staged.bookingRows.find((row) => row.id === data.bookingGroupId)
          // Store the card consent relation as Prisma returns it on replay.
          const { cardConsent, ...prepayment } = data
          group.prepayment = { ...prepayment, cardConsent: cardConsent?.create ?? null }
        } },
        bookingGroup: {
          async findFirst(query) {
            return findRow(query, "replay-transaction", [...bookingSnapshot, ...staged.bookingRows])
          },
          async create({ data }) {
            events.push("group-create")
            if (bookingRows.some((row) => row.id === data.id)) {
              const error = new Error("exact owner id unique conflict")
              error.code = "P2002"
              throw error
            }
            const row = {
              id: data.id ?? `generated-group-${nextId++}`,
              practiceId: data.practiceId,
              practiceClientId: data.practiceClientId,
              createdById: data.createdById,
              requestedPressureLevel: data.requestedPressureLevel,
              couplesBooking: data.couplesBooking,
              entryChannel: data.entryChannel,
              providerOfferOptionKey: data.providerOfferOptionKey,
              roomMoveOptionKey: data.roomMoveOptionKey,
              successiveVisitOptionKey: data.successiveVisitOptionKey,
              concurrentPackageOptionKey: data.concurrentPackageOptionKey,
              concurrentPackageName: data.concurrentPackageName,
              status: data.status,
              appointments: [],
            }
            staged.bookingRows.push(row)
            return row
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
            const existing = staged.clients.get(where.id) ?? clientSnapshot.get(where.id)
            const client = { ...existing, ...data }
            staged.clients.set(client.id, client)
            return client
          },
          async create({ data }) {
            events.push("contact-write")
            staged.contactWrites += 1
            const client = { id: `client-${nextId++}`, ...data }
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
              : { id: `client-${nextId++}`, ...create }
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
        bookingWaitlistTimedOffer: {
          async updateMany({ where, data }) {
            assert.equal(where.noticeId, WAITLIST_OPENING_ID)
            assert.equal(where.recipientUserId, sessionUserId)
            assert.equal(where.claimedAt, null)
            assert.ok(data.claimedAt < timedOffer.expiresAt)
            const [group] = staged.bookingRows
            assert.equal(group.appointments.length, 2)
            assert.ok(group.appointments.every(({ id }) => id))
            group.waitlistTimedOfferClaimedAt = data.claimedAt
            events.push("timed-hold-transferred")
            return { count: 1 }
          },
        },
        bookingWaitlistCancellationRelease: {
          async updateMany({ where, data }) {
            assert.equal(where.id, WAITLIST_RELEASE_ID)
            assert.equal(where.currentOfferNoticeId, WAITLIST_OPENING_ID)
            assert.deepEqual(data, { currentOfferNoticeId: null, nextAttemptAt: null })
            assert.equal(events.at(-1), "timed-hold-transferred")
            events.push("timed-advance-cleared")
            return { count: 1 }
          },
        },
        bookingWaitlistOpeningNotice: {
          async updateMany({ where, data }) {
            assert.equal(where.id, WAITLIST_OPENING_ID)
            assert.equal(where.claimedBookingGroupId, null)
            const group = staged.bookingRows.find((row) => row.id === data.claimedBookingGroupId)
            assert.ok(group)
            group.waitlistOpeningClaim = { id: where.id }
            events.push("opening-claimed")
            onOpeningClaim()
            return { count: 1 }
          },
        },
        bookingWaitlistEntry: {
          findFirst: async ({ where }) => where.id === staffWaitlist?.id ? staffWaitlist : null,
          async updateMany() {
            throw new Error("waitlist conversion is outside this harness")
          },
        },
        appointment: {
          async findUnique() { return null },
          async findMany({ where }) {
            events.push("appointment-policy-read")
            return existingProviderAppointments.filter(({ therapistId }) => where.therapistId.in.includes(therapistId))
          },
          async create({ data }) {
            events.push("appointment-create")
            staged.appointments += 1
            const group = staged.bookingRows.find((row) => row.id === data.bookingGroupId)
            const id = `appointment-${nextId++}`
            group?.appointments.push({
              id,
              bookingGroupOrder: data.bookingGroupOrder,
              attendeeKind: data.attendeeKind,
              attendeeName: data.attendeeName,
              attendeeEmail: data.attendeeEmail,
              noticeChannel: data.noticeChannel,
              serviceVariantId: data.serviceVariantId,
              servicePriceCents: data.servicePriceCents,
              therapistId: data.therapistId,
              startsAt: data.startsAt,
              endsAt: data.endsAt,
              status: data.status,
              originalMerchantPracticeId: data.originalMerchantPracticeId,
              originalMerchantLabel: data.originalMerchantLabel,
              originalStripeMerchantId: data.originalStripeMerchantId,
              originalSquareMerchantId: data.originalSquareMerchantId,
            })
            return { id, ...data }
          },
        },
        providerBookingCapacityRule: {
          async findMany() {
            events.push("capacity-read")
            return []
          },
        },
        calendarEvent: {
          async create({ data }) {
            events.push("event-create")
            onEventCreate()
            if (shouldFailTransaction) {
              shouldFailTransaction = false
              throw new Error("injected transaction failure")
            }
            staged.reservedEvents.push({ startsAt: data.startsAt, endsAt: data.endsAt })
            staged.calendarEvents += 1
            return { id: `event-${nextId++}`, ...data }
          },
        },
        calendarResourceBooking: {
          async createMany({ data }) {
            staged.resourceReservations.push(...data)
            events.push("resource-write")
            return { count: 0 }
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
          || staged.bookingRows.length > 0
          || staged.clients.size > 0
          || staged.calendarEvents > 0
          || staged.appointments > 0
          || staged.notifications > 0
        if (dirty && startRevision !== revision) {
          const error = new Error("snapshot serialization conflict")
          error.code = "P2034"
          throw error
        }
        for (const [id, client] of staged.clients) clients.set(id, client)
        for (const row of staged.bookingRows) {
          const practiceClient = clients.get(row.practiceClientId)
          bookingRows.push({ ...row, practiceClient })
        }
        if (staged.bookingRows.length > 0) resolveFirstCommit()
        reservedEvents.push(...staged.reservedEvents)
        resourceReservations.push(...staged.resourceReservations)
        durable.calendarEvents += staged.calendarEvents
        durable.appointments += staged.appointments
        durable.notifications += staged.notifications
        durable.contactWrites += staged.contactWrites
        durable.quotaCharges += staged.quotaCharges
        if (dirty) revision += 1
        return result
      } finally {
        release?.()
      }
    },
  }

  const state = publicBookingStateModule
  const action = loadCompiledModule(
    publicBookingActionsSource,
    "app/calendar/actions/public-booking.booking-create-test.ts",
    {
      "@/lib/waitlist-timed-occupancy.js": timedOccupancy,
      "@/lib/booking-waitlist-mail": {},
      "@/lib/appointment-notice-preferences": appointmentNoticePreferences,
      "@/lib/booking-waitlist-sms": { acceptsWaitlistSmsNumber: () => false },
      "@/lib/booking-waitlist-reservations": waitlistReservations,
      "@/lib/booking-waitlist": bookingWaitlist,
      "@/lib/booking-waitlist-guest-proof": bookingWaitlistGuestProof,
      "@/lib/booking-waitlist-resolution": bookingWaitlistResolution,
      "@/lib/booking-waitlist-openings": {
        validWaitlistOpeningId: (id) => id === WAITLIST_OPENING_ID,
        readWaitlistOpening: async (tx, id, caller) => {
          if (!waitlistSelection || id !== WAITLIST_OPENING_ID || caller.userId !== sessionUserId) return null
          const group = [...bookingRows, ...(tx.__staged?.bookingRows ?? [])]
            .find(({ waitlistOpeningClaim }) => waitlistOpeningClaim?.id === id)
          const notice = {
            id, entryId: "guest-entry", releaseEventId: WAITLIST_RELEASE_ID, claimedBookingGroupId: group?.id ?? null,
            timedOffer: timedOffer && { ...timedOffer, claimedAt: group?.waitlistTimedOfferClaimedAt },
            startsAt: new Date(waitlistSelection.exactOpening.startsAt),
            entry: {
              practiceId: waitlistSelection.practiceId, practiceClientId: "buyer-client",
              providerPreference: "REQUIRED", preferredProviderId: waitlistSelection.preferredProviderId,
              locationPreference: null, preferredLocationId: null, requestWindows: null,
              practiceClient: { userId: sessionUserId, email: guestOpening?.email },
            },
            recipientEmail: guestOpening?.email,
          }
          return guestOpening ? waitlistOpenings.readWaitlistOpening({
            bookingWaitlistOpeningNotice: { findFirst: async () => notice },
            bookingWaitlistGuestVerification: { findFirst: async ({ where }) =>
              where.noticeId === id && where.verifiedAt.not === null
                && where.browserHash === bookingWaitlistGuestProof.waitlistGuestOpeningBrowserHash(notice, guestOpening.verifiedToken)
                ? { browserHash: where.browserHash } : null },
          }, id, caller) : notice
        },
        waitlistOpeningSelection: () => waitlistSelection,
        waitlistOpeningPath: (id) => `/appointment-waitlist/openings/${id}`,
        waitlistOpeningReceiptCookie: (id) => `atmo-waitlist-receipt-${id}`,
        waitlistOpeningMatchesReplacement: waitlistOpenings.waitlistOpeningMatchesReplacement,
      },
      "server-only": {},
      "@/lib/client-bookings": {
        getBookingReplacementSource: async (credential) => {
          if (!replacementSource || !("token" in credential)) return replacementSource
          const owner = { ...replacementSource, id: replacementSource.originalAppointmentId }
          return clientBookingAccess.verifyClientBookingToken(credential.token, owner, bookingLinkSecret, new Date())
            ? replacementSource : null
        },
        async createClientBookingReplacement(tx, groupId, source) {
          tx.__staged.bookingRows.find(({ id }) => id === groupId).replacement = source
          return true
        },
      },
      "@/lib/practice-payments/booking-prepayment": prepaymentPolicy,
      "@/lib/practice-payments/booking-card-reserve": cardPolicy,
      "@/lib/practice-payments/card-reserve-settings": {},
      "@/lib/practice-payments/square-appointment-provider": { squareConfig: () => squareMerchant ? square : null },
      "@/lib/practice-payments/square-booking-policy": squarePolicy,
      "@/lib/practice-payments/booking-prepayment-service": {
        lockedBookingPaymentMode: async () => cardReservePractice ? "CARD_TO_RESERVE"
          : depositPractice ? "DEPOSIT" : requiresPrepayment ? "FULL_PREPAYMENT" : "PAY_AT_APPOINTMENT",
        prepaymentDeadline: () => bookingPaymentExpiresAt,
        practitionerPrepaymentKey: ({ id }) => `accepted-${id}`,
      },
      "@/lib/practice-payments/stripe-appointment-provider": { APPOINTMENT_PAYMENT_PATH: "/calendar/appointment-payments",
        appointmentStripeCreationConfig: () => squareMerchant && !stripeMerchant ? null : { livemode: false } },
      "next/headers": {
        async cookies() { return {
          get: (name) => name === bookingWaitlistGuestProof.waitlistGuestOpeningCookieName(WAITLIST_OPENING_ID) && guestOpening?.cookieToken
            ? { value: guestOpening.cookieToken } : undefined,
          getAll: () => [],
          set: (...args) => { receiptCookies.push(args) },
        } },
        async headers() {
          events.push("headers")
          return new Headers({ "x-forwarded-for": "198.51.100.8" })
        },
      },
      "next/navigation": { redirect(destination) { throw new Error(staffWaitlist ? destination : "unexpected redirect") } },
      "@prisma/client": { Prisma: { sql: (strings) => strings, join: (values) => values } },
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
      "@/lib/booking-policy": {
        normalizeBookingPolicy, isPublicBookingProvider, bookingStatusForApprovalMode,
        capacityAllowsBooking: () => ({ allowed: true }),
        hasRestGapConflict: () => false,
        normalizePressureLevel(value) {
          const number = Number(value)
          return Number.isInteger(number) && number >= 1 && number <= 5 ? number : null
        },
        providerAppointmentLimitAllows,
      },
      "@/lib/calendar": {
        dateValue(value) {
          const date = value instanceof Date ? value : new Date(value)
          if (!Number.isFinite(date.getTime())) throw new Error("invalid date")
          return date
        },
        localDateTimeToUtc,
      },
      "@/lib/calendar-readiness": {
        async assertCalendarDatabaseReady() {
          events.push("readiness")
        },
      },
      "@/lib/calendar-sync-service": {
        async pushCalendarEventToGoogleBestEffort() {
          events.push("google-push")
          durable.pushes += 1
        },
      },
      "@/lib/calendar-flows": {
        buildCalendarCreationPlan(input) {
          return {
            event: {
              practiceId: input.practiceId,
              ownerUserId: input.targetUserId,
              startsAt: input.startsAt,
              endsAt: input.endsAt,
              title: input.title,
            },
            auditAction: "calendar.booking_sequence.requested",
          }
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
            const error = new Error("injected limiter persistence failure")
            if (limiterFailureCode) error.code = limiterFailureCode
            throw error
          }
          if (limiterDecision.allowed) input.transaction.__staged.quotaCharges += 1
          return limiterDecision
        },
      },
      "@/lib/calendar-location-permissions": calendarPermissions, "@/lib/prisma": { prisma },
      "@/lib/service-catalog": serviceCatalog,
      "@/lib/practice-payments/booking-credit-terms": bookingCreditTerms,
      "@/lib/practice-payments/booking-credits": {
        // These requests use the existing booking and waitlist paths without a credit selection.
        BookingCreditUnavailableError: class extends Error {},
      },
      "@/lib/practice-appointment-ownership": { snapshotAppointmentOwnership, appointmentMerchantReviewKey },
      "@/lib/practice-payments/pilot-access": pilotAccess,
      "@/lib/provider-booking-workload": { readProviderBookingWorkload },
      "@/lib/practitioner-calendar-lock": {
        async lockPractitionerCalendar() { events.push("practitioner-lock") },
      },
      "@/lib/practice-scheduling-access": { hasPracticeClientScheduling: async () => clientScheduling },
      "@/lib/safe-error-code": { safeErrorCode },
      "@/lib/fixed-practice-locations": fixedPracticeLocations,
      "@/lib/mobile-practice-visits": mobilePracticeVisits,
      "@/lib/calendar-sync-conflicts": { ExternalCalendarBusyConflictError: class extends Error {} },
      "@/lib/public-booking-idempotency": publicBookingIdempotencyModule,
      "@/lib/booking-attendee": bookingAttendee,
      "@/lib/public-booking-sequences": {
        normalizePublicBookingSequenceDescriptor,
        PublicBookingCatalogUnavailableError,
        PUBLIC_SEQUENCE_PICKER_MAX_OPTIONS,
        async publicBookingSequenceOptions(input) {
          events.push("solver")
          assert.ok(input.db, "expected the solver to use the caller-owned transaction")
          if (waitlistSelection) assert.deepEqual(input.exactOpening, {
            ...waitlistSelection.exactOpening, ...waitlistReservations.heldWaitlistResources(timedOffer?.reservations),
          })
          solverCallCount += 1
          if (dropSecondSolverOptionAfterCommit && solverCallCount === 2) await firstCommit
          return {
            allowGuestBooking,
            practice: {
              id: "practice-1",
              slug: "practice-slug",
              publicBookingStateSlug: null,
              publicBookingSlug: null,
              timezone: "America/New_York",
            },
            policy: normalizeBookingPolicy({ minNoticeMinutes: ordinaryMinNoticeMinutes, waitlistMinNoticeMinutes }),
            providers: [{ userId: "provider-1" }, { userId: "provider-2" }],
            variants: catalog,
            options: dropSecondSolverOptionAfterCommit && solverCallCount === 2 ? [] : solverOptions.map((option) => ({
              ...option,
              items: option.items.map((item) => ({
                ...item,
                resourceIds: catalog.find(({ id }) => id === item.serviceVariantId)?.resourceRequirements?.map(({ resourceId }) => resourceId) ?? [],
              })),
            })),
          }
        },
      },
      "@/lib/public-booking-picker": { sequenceOptionKey },
      "@/lib/public-booking-entry-channel": publicBookingEntry,
      "@/lib/auth-env": { getAuthSecret: () => bookingLinkSecret },
      "@/lib/client-booking-access": clientBookingAccess,
      "@/lib/public-booking-url": {
        publicBookingPathForPractice(practice) {
          events.push("public-path")
          return practice.publicBookingStateSlug && practice.publicBookingSlug
            ? `/book/${practice.publicBookingStateSlug}/${practice.publicBookingSlug}`
            : `/book/${practice.slug}`
        },
      },
      "@/lib/public-request-id": publicRequestIdModule,
      "./access": {
        STAFF_ROLES: ["OWNER", "THERAPIST", "STAFF"],
        assertPracticeAccess: async () => ({ role: "OWNER" }),
        assertCalendarLocationChange: async () => ({ role: "OWNER", ...calendarPermissions.calendarAccessForMember({ role: "OWNER" }) }),
        currentUserId: async () => "account-1",
        fieldString(formData, key) {
          const value = formData.get(key)
          return typeof value === "string" ? value.trim() : ""
        },
      },
      "./resource-allocation": {
        lockServiceResourceCatalog: async () => catalog,
        async allocateLockedCalendarResourceWindows(_tx, _practiceId, slots) {
          if (staffConversionRoomHeld) {
            events.push("locked-resource-conflict")
            throw new FixtureReservationConflict("A required room or resource is no longer available.")
          }
          return slots.map(({ requirements, heldIds, heldWindows }) =>
            resourceAllocation.allocateCalendarResourceWindows(requirements, () => true, heldIds, heldWindows))
        },
      },
      "@/lib/calendar-resource-allocation.js": resourceAllocation,
      "./availability": {
        CalendarReservationConflictError: FixtureReservationConflict,
        OutsideProviderAvailabilityError: class extends Error {},
        async lockAppointmentSchedulingBusySources() {},
        async assertNoCalendarEventConflict({ startsAt, ownerUserId }) {
          events.push("calendar-conflict-read")
          if (staleOccupiedConflict === "second-provider" && ownerUserId === "provider-2") {
            throw new FixtureReservationConflict("The second therapist was booked concurrently.")
          }
          if (staleOccupiedConflict === "provider" && startsAt.toISOString() === "2026-09-02T13:45:00.000Z") {
            throw new Error("Provider reserved during prep")
          }
        },
        async assertNoResourceWindowConflict({ windows }) {
          events.push("resource-conflict-read")
          if (windows.some(({ resourceId, endsAt }) => resourceId === staleOccupiedConflict && endsAt.toISOString() === "2026-09-02T16:00:00.000Z")) {
            throw new Error("Resource reserved during cleanup")
          }
        },
        async assertProviderAvailability() { events.push("provider-availability-read") },
        async lockAppointmentSchedulingRows() { events.push("schedule-lock") },
        async sweepAppointmentSchedulingPrepayments(_tx, slots) {
          events.push("prepayment-sweep:" + slots.map(({ therapistId }) => therapistId).join("/"))
        },
      },
      "./audit": {
        async writeCalendarAuditAndNotifications(tx) {
          events.push("notification-write")
          tx.__staged.notifications += 1
        },
      },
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
        serviceSnapshotForCreate(variant) {
          return {
            serviceName: variant.id === "primary-60" ? "Massage" : "Add-on",
            serviceVariantName: variant.id,
            durationMinutes: variant.id === "primary-60" ? 60 : 15,
            servicePriceCents: variant.id === "primary-60" ? 8000 : 2000,
            serviceCurrency: "usd",
            priceCents: null,
            currency: "usd",
          }
        },
      },
      "./public-booking-state": state,
    },
  )

  return {
    ...action,
    bookingRows,
    reservedEvents,
    resourceReservations,
    durable,
    receiptCookies,
    events,
    limiterCalls,
  }
}

describe("public booking create traffic", () => {
  it("rejects a replacement request paired with an unverifiable waitlist claim", async () => {
    const available = loadBookingCreateAction({
      sessionUserId: "buyer",
      replacementSource: { originalAppointmentId: "original", practiceId: "practice-1", practiceClientId: "buyer-client" },
    })
    const form = bookingForm({
      waitlistOpeningId: WAITLIST_OPENING_ID,
      replacementAppointmentId: "original",
      replacementRevision: "a".repeat(64),
      replacementTerms: "[]",
    })

    const result = await available.requestBookingSequence({ status: "IDLE" }, form)

    assert.equal(result.status, "SELECTION_UNAVAILABLE")
    assert.deepEqual(available.events, ["session", "headers", "network"])
    assert.equal(available.durable.appointments, 0)
  })

  it("commits no default-practice prepaid booking until the buyer supplies all reviewed merchant keys", async () => {
    const available = loadBookingCreateAction({ sessionUserId: "buyer", requiresPrepayment: true })
    const result = await available.requestBookingSequence({ status: "IDLE" }, bookingForm({
      prepaymentPolicyVersion: prepaymentPolicy.FULL_PREPAYMENT_POLICY,
      prepaymentTotal: "10000",
    }))
    assert.equal(result.status, "SELECTION_UNAVAILABLE")
    assert.ok(available.events.includes("solver"))
    assert.doesNotMatch(available.events.join(","), /group-create/)
    assert.equal(available.bookingRows.length, 0)
    assert.equal(available.durable.appointments, 0)
    assert.equal(available.durable.quotaCharges, 0)
  })

  it("creates and replays a Square full-prepayment hold from the real booking action", async () => {
    const available = loadBookingCreateAction({ sessionUserId: "buyer", requiresPrepayment: true, squareMerchant: readySquareSeller, solverOptions: [BUFFERED_BOOKING_OPTION] })
    const reviewedMerchant = appointmentMerchantReviewKey({ originalMerchantPracticeId: "practice-1", originalMerchantLabel: "Square Seller",
      originalSquareMerchantId: "merchant", originalStripeMerchantId: null })
    const form = bookingForm({ sequenceOptionKey: BUFFERED_BOOKING_SEQUENCE_KEY, prepaymentPolicyVersion: prepaymentPolicy.FULL_PREPAYMENT_POLICY, prepaymentTotal: "10000",
      merchantTerms: [reviewedMerchant, reviewedMerchant] })
    const result = await available.requestBookingSequence({ status: "IDLE" }, form)
    assert.equal(result.status, "SUCCESS")
    assert.match(result.redirectTo, /\/calendar\/appointment-payments\?appointment=/)
    const { prepayment, status } = available.bookingRows[0]
    assert.equal(status, "REQUESTED")
    assert.equal(result.receipt, undefined)
    assert.equal(available.reservedEvents[0].startsAt.toISOString(), "2026-09-02T13:45:00.000Z")
    assert.equal(available.reservedEvents[0].endsAt.toISOString(), "2026-09-02T16:00:00.000Z")
    assert.equal(available.bookingRows[0].appointments[0].startsAt.toISOString(), BOOKING_START)
    assert.equal(prepayment.state, "AWAITING_APPROVAL")
    assert.equal(prepayment.paymentProvider, "SQUARE")
    assert.equal(prepayment.amountCents, 10000)
    assert.equal(prepayment.merchantAccountId, "square-seller")
    assert.equal(prepayment.sellerIdentityKey, squarePolicy.squareBookingSellerKey(readySquareSeller))
    assert.equal(prepayment.squareLocationId, readySquareSeller.locationId)
    assert.equal(prepayment.squareLocationName, readySquareSeller.locationName)
    assert.deepEqual(await available.requestBookingSequence({ status: "IDLE" }, form), result)
  })

  it("holds one quoted successive checkout and rolls it back if the later provider is taken", async () => {
    const [first, second] = BUFFERED_BOOKING_OPTION.items
    const option = {
      ...BUFFERED_BOOKING_OPTION, successiveVisit: true, status: "CONFIRMED",
      items: [
        { ...first, priceCents: 8000, currency: "usd" },
        { ...second, providerUserId: "provider-2", priceCents: 2000, currency: "usd" },
      ],
    }
    const reviewedMerchant = appointmentMerchantReviewKey({ originalMerchantPracticeId: "practice-1", originalMerchantLabel: "Square Seller",
      originalSquareMerchantId: "merchant", originalStripeMerchantId: null })
    const fixtureOptions = { sessionUserId: "buyer", requiresPrepayment: true, squareMerchant: readySquareSeller, solverOptions: [option] }
    const form = (overrides = {}) => bookingForm({
      addOnServiceVariantIds: [], preferredProviderId: "provider-1", expectedBookingStatus: "CONFIRMED",
      successiveServices: JSON.stringify([{ serviceVariantId: second.serviceVariantId, providerId: "provider-2" }]),
      sequenceOptionKey: sequenceOptionKey(option), prepaymentPolicyVersion: prepaymentPolicy.FULL_PREPAYMENT_POLICY,
      prepaymentTotal: "10000", merchantTerms: [reviewedMerchant, reviewedMerchant], ...overrides,
    })
    const request = (fixture, data = form()) => fixture.requestBookingSequence({ status: "IDLE" }, data)
    const unavailable = loadBookingCreateAction({ ...fixtureOptions, staleOccupiedConflict: "second-provider" })
    assert.equal((await request(unavailable)).status, "SELECTION_UNAVAILABLE")
    assert.deepEqual(unavailable.bookingRows, [])
    assert.deepEqual(unavailable.resourceReservations, [])
    assert.equal(unavailable.durable.appointments, 0)

    const available = loadBookingCreateAction(fixtureOptions)
    const stalePrice = { ...option, items: [option.items[0], { ...option.items[1], priceCents: 1900 }] }
    assert.equal((await request(available, form({ sequenceOptionKey: sequenceOptionKey(stalePrice) }))).status, "SELECTION_UNAVAILABLE")
    assert.equal(available.bookingRows.length, 0)
    const result = await request(available)
    assert.equal(result.status, "SUCCESS")
    assert.match(result.redirectTo, /\/calendar\/appointment-payments\?appointment=/)
    const [booking] = available.bookingRows
    assert.equal(booking.prepayment.amountCents, 10_000)
    assert.equal(booking.prepayment.itemCount, 2)
    assert.deepEqual(booking.appointments.map(({ therapistId, servicePriceCents }) => [therapistId, servicePriceCents]), [
      ["provider-1", 8000], ["provider-2", 2000],
    ])
    assert.deepEqual(await request(available), result)
    // A purchaser edit changes the live service and times, while the original
    // sequence and settlement still own the initial public booking request.
    booking.appointments[0].serviceVariantId = "replacement-75"
    booking.appointments[0].endsAt = new Date("2026-09-02T16:15:00.000Z")
    booking.appointments[1].startsAt = booking.appointments[0].endsAt
    booking.appointments[1].endsAt = new Date("2026-09-02T16:30:00.000Z")
    booking.prepayment.state = "CONFIRMED"
    const revised = structuredClone(booking)
    const operations = { ...available.durable }
    assert.deepEqual(await request(available), result)
    assert.equal((await request(available, form({
      successiveServices: JSON.stringify([{ serviceVariantId: second.serviceVariantId, providerId: "provider-1" }]),
    }))).status, "CONFLICT")
    assert.equal((await request(available, form({
      successiveServices: JSON.stringify([{ serviceVariantId: "replacement-75", providerId: "provider-2" }]),
    }))).status, "CONFLICT")
    assert.equal((await request(available, form({
      merchantTerms: [reviewedMerchant, "a".repeat(64)],
    }))).status, "CONFLICT")
    assert.deepEqual(available.bookingRows, [revised])
    assert.deepEqual(available.durable, operations)
  })

  it("reopens the revised pay-at-appointment itinerary from the exact original request", async () => {
    const [first, second] = BOOKING_OPTION.items
    const laterService = { serviceVariantId: second.serviceVariantId, providerId: "provider-2" }
    const key = sequenceOptionKey({ ...BOOKING_OPTION, successiveVisit: true, items: [
      { ...first, priceCents: 8000, currency: "usd" },
      { ...second, providerUserId: laterService.providerId, priceCents: 2000, currency: "usd" },
    ] })
    const booking = storedBookingRow({ selection: bookingSelection({ addOnServiceVariantIds: [] }), userId: "buyer" })
    booking.successiveVisitOptionKey = key
    Object.assign(booking.appointments[0], { id: "appointment-lead", status: "CONFIRMED" })
    Object.assign(booking.appointments[1], { therapistId: laterService.providerId, status: "CONFIRMED",
      serviceVariantId: "replacement", endsAt: new Date("2026-09-02T15:30:00.000Z") })
    const fixture = loadBookingCreateAction({ existingRows: [booking], sessionUserId: "buyer" })
    const form = bookingForm({ addOnServiceVariantIds: [], sequenceOptionKey: key, successiveServices: JSON.stringify([laterService]) })

    const result = await fixture.requestBookingSequence({ status: "IDLE" }, form)
    assert.equal(result.status, "SUCCESS")
    assert.deepEqual(result.receipt, {
      confirmed: true, startsAt: BOOKING_START, endsAt: "2026-09-02T15:30:00.000Z", successiveVisit: true,
      managementHref: "/calendar/my-bookings?appointment=appointment-lead",
    })
    form.set("successiveServices", JSON.stringify([{ ...laterService, serviceVariantId: "replacement" }]))
    assert.equal((await fixture.requestBookingSequence({ status: "IDLE" }, form)).status, "CONFLICT")
    assert.deepEqual(fixture.limiterCalls, [])
    assert.doesNotMatch(fixture.events.join(","), /solver|group-create|event-create|google-push/)
  })

  it("reserves one concurrent checkout and rolls back the whole package when a provider conflicts", async () => {
    const [first, second] = BUFFERED_BOOKING_OPTION.items
    const option = {
      ...BUFFERED_BOOKING_OPTION, concurrentPackage: "Recovery pair", status: "CONFIRMED", endsAt: first.endsAt,
      items: [
        { ...first, priceCents: 8000, currency: "usd" },
        { ...second, providerUserId: "provider-2", startsAt: first.startsAt, endsAt: "2026-09-02T14:15:00.000Z",
          occupiedStartsAt: "2026-09-02T13:40:00.000Z", occupiedEndsAt: "2026-09-02T14:25:00.000Z",
          priceCents: 2000, currency: "usd" },
      ],
    }
    const reviewedMerchant = appointmentMerchantReviewKey({ originalMerchantPracticeId: "practice-1", originalMerchantLabel: "Square Seller",
      originalSquareMerchantId: "merchant", originalStripeMerchantId: null })
    const fixtureOptions = { sessionUserId: "buyer", requiresPrepayment: true, squareMerchant: readySquareSeller, solverOptions: [option],
      concurrentPackage: option.concurrentPackage, delegatePolicy: { enabled: true, approvalMode: "AUTO_CONFIRM", minNoticeMinutes: 0 } }
    const form = (overrides = {}) => bookingForm({
      addOnServiceVariantIds: [], expectedBookingStatus: "CONFIRMED", concurrentServiceVariantIds: '["addon-15"]',
      sequenceOptionKey: sequenceOptionKey(option), prepaymentPolicyVersion: prepaymentPolicy.FULL_PREPAYMENT_POLICY,
      prepaymentTotal: "10000", merchantTerms: [reviewedMerchant, reviewedMerchant], ...overrides,
    })
    const request = (fixture, data = form()) => fixture.requestBookingSequence({ status: "IDLE" }, data)
    const unavailable = loadBookingCreateAction({ ...fixtureOptions, staleOccupiedConflict: "second-provider" })
    assert.equal((await request(unavailable)).status, "SELECTION_UNAVAILABLE")
    assert.deepEqual(unavailable.bookingRows, [])
    assert.deepEqual(unavailable.resourceReservations, [])
    assert.equal(unavailable.durable.appointments, 0)

    const hiddenProvider = loadBookingCreateAction({ ...fixtureOptions,
      providerDelegatePolicies: [{ providerUserId: "provider-2", publiclyBookable: false }] })
    assert.equal((await request(hiddenProvider)).status, "SELECTION_UNAVAILABLE")
    assert.equal(hiddenProvider.durable.appointments, 0)

    const changedEligibility = loadBookingCreateAction({ ...fixtureOptions,
      delegatePolicy: { ...fixtureOptions.delegatePolicy, clientEligibility: "RETURNING_CLIENTS" } })
    assert.equal((await request(changedEligibility)).status, "SELECTION_UNAVAILABLE")
    assert.equal(changedEligibility.durable.appointments, 0)

    const providerAtLimit = loadBookingCreateAction({ ...fixtureOptions,
      providerDelegatePolicies: [{ providerUserId: "provider-2", dailyAppointmentLimit: 1 }],
      existingProviderAppointments: [{ therapistId: "provider-2", status: "COMPLETED", requestedPressureLevel: 3,
        massageCapacityMinutes: 0, event: { startsAt: new Date("2026-09-02T12:00:00Z"), endsAt: new Date("2026-09-02T12:30:00Z") } }],
    })
    assert.equal((await request(providerAtLimit)).status, "UNAVAILABLE")
    assert.ok(providerAtLimit.events.includes("appointment-create"))
    assert.equal(providerAtLimit.durable.appointments, 0)
    assert.deepEqual(providerAtLimit.resourceReservations, [])
    assert.deepEqual(providerAtLimit.bookingRows, [])

    const available = loadBookingCreateAction(fixtureOptions)
    const stalePackage = { ...option, concurrentPackage: "Old package name" }
    assert.equal((await request(available, form({ sequenceOptionKey: sequenceOptionKey(stalePackage) }))).status, "SELECTION_UNAVAILABLE")
    assert.equal(available.bookingRows.length, 0)
    const result = await request(available)
    assert.equal(result.status, "SUCCESS")
    const [booking] = available.bookingRows
    assert.equal(booking.concurrentPackageName, "Recovery pair")
    assert.equal(booking.prepayment.amountCents, 10_000)
    assert.equal(booking.prepayment.itemCount, 2)
    assert.deepEqual(booking.appointments.map(({ therapistId, startsAt, servicePriceCents }) =>
      [therapistId, startsAt.toISOString(), servicePriceCents]), [
      ["provider-1", BOOKING_START, 8000], ["provider-2", BOOKING_START, 2000],
    ])
    assert.deepEqual(await request(available), result)
    assert.equal((await request(available, form({ merchantTerms: [reviewedMerchant, "a".repeat(64)] }))).status, "CONFLICT")
    assert.equal((await request(available, form({ concurrentServiceVariantIds: '["different"]' }))).status, "CONFLICT")
    assert.equal(available.bookingRows.length, 1)

    const payAtAppointment = loadBookingCreateAction({ ...fixtureOptions, requiresPrepayment: false, squareMerchant: null })
    const payAtAppointmentForm = form({ prepaymentPolicyVersion: "", prepaymentTotal: "", merchantTerms: [] })
    const booked = await request(payAtAppointment, payAtAppointmentForm)
    assert.equal(booked.status, "SUCCESS")
    assert.equal(booked.receipt.endsAt, first.endsAt)
    assert.deepEqual(await request(payAtAppointment, payAtAppointmentForm), booked)
  })

  it("keeps one couples checkout and rolls back both appointments when the second therapist is taken", async () => {
    const first = BUFFERED_BOOKING_OPTION.items[0]
    const option = {
      ...BUFFERED_BOOKING_OPTION, endsAt: first.endsAt, status: "CONFIRMED", couplesBooking: true,
      items: [first, { ...first, sortOrder: 1, providerUserId: "provider-2" }],
    }
    const policy = { enabled: true, allowBookingForOthers: true, requireClientAccount: false,
      confirmationDelayMinutes: 0, reminderLeadMinutes: null }
    const merchant = appointmentMerchantReviewKey({ originalMerchantPracticeId: "practice-1", originalMerchantLabel: "Square Seller",
      originalSquareMerchantId: "merchant", originalStripeMerchantId: null })
    const options = { sessionUserId: "buyer", requiresPrepayment: true, squareMerchant: readySquareSeller,
      solverOptions: [option], delegatePolicy: policy, couplesBooking: true }
    const form = (overrides = {}) => bookingForm({
      couplesBooking: "yes", attendeeKind: "GUEST", attendeeName: "Synthetic Companion",
      attendeeEmail: "companion@example.invalid", attendeePermission: "yes", addOnServiceVariantIds: [],
      sequenceOptionKey: sequenceOptionKey(option), expectedBookingStatus: "CONFIRMED",
      prepaymentPolicyVersion: prepaymentPolicy.FULL_PREPAYMENT_POLICY, prepaymentTotal: "16000",
      merchantTerms: [merchant, merchant], ...overrides,
    })
    const request = (fixture, data = form()) => fixture.requestBookingSequence({ status: "IDLE" }, data)
    const unavailable = loadBookingCreateAction({ ...options, staleOccupiedConflict: "second-provider" })
    assert.equal((await request(unavailable)).status, "SELECTION_UNAVAILABLE")
    assert.deepEqual(unavailable.bookingRows, [])
    assert.deepEqual(unavailable.resourceReservations, [])
    assert.equal(unavailable.durable.appointments, 0)

    const available = loadBookingCreateAction(options)
    const receipt = await request(available)
    assert.equal(receipt.status, "SUCCESS")
    assert.match(receipt.redirectTo, /\/calendar\/appointment-payments\?appointment=/)
    const [booking] = available.bookingRows
    assert.equal(booking.couplesBooking, true)
    assert.equal(booking.practiceClient.userId, "buyer")
    assert.equal(booking.prepayment.amountCents, 16_000)
    assert.equal(booking.prepayment.itemCount, 2)
    assert.equal(booking.prepayment.anchorAppointmentId, booking.appointments[0].id)
    assert.deepEqual(booking.appointments.map(({ therapistId, attendeeKind, attendeeEmail, noticeChannel }) =>
      [therapistId, attendeeKind, attendeeEmail, noticeChannel]), [
      ["provider-1", undefined, undefined, undefined],
      ["provider-2", "GUEST", "companion@example.invalid", "EMAIL"],
    ])
    assert.deepEqual(available.resourceReservations.map(({ resourceId }) => resourceId), ["room", "room"])
    assert.deepEqual(await request(available), receipt)
    assert.equal((await request(available, form({ attendeeName: "Changed Companion" }))).status, "CONFLICT")
    assert.equal((await request(available, form({ couplesBooking: "" }))).status, "VALIDATION_ERROR")
    assert.equal(available.bookingRows.length, 1)
  })

  it("reserves a guest visit under the purchaser's exact reviewed merchant and replay scope", async () => {
    const policy = { enabled: true, allowBookingForOthers: true, requireClientAccount: false,
      confirmationDelayMinutes: 0, reminderLeadMinutes: null }
    const attendee = { attendeeKind: "GUEST", attendeeName: "Avery Guest", attendeeEmail: "attendee@example.invalid",
      attendeePermission: "yes" }
    const reviewedMerchant = appointmentMerchantReviewKey({ originalMerchantPracticeId: "practice-1", originalMerchantLabel: "Square Seller",
      originalSquareMerchantId: "merchant", originalStripeMerchantId: null })
    const options = { sessionUserId: "buyer", requiresPrepayment: true, squareMerchant: readySquareSeller,
      solverOptions: [{ ...BUFFERED_BOOKING_OPTION, status: "CONFIRMED" }], delegatePolicy: policy }
    const form = (overrides = {}) => bookingForm({ ...attendee, sequenceOptionKey: BUFFERED_BOOKING_SEQUENCE_KEY,
      expectedBookingStatus: "CONFIRMED", prepaymentPolicyVersion: prepaymentPolicy.FULL_PREPAYMENT_POLICY,
      prepaymentTotal: "10000", merchantTerms: [reviewedMerchant, reviewedMerchant], ...overrides })
    const request = (fixture, formData) => fixture.requestBookingSequence({ status: "IDLE" }, formData)

    const allowed = loadBookingCreateAction(options)
    const receipt = await request(allowed, form())
    assert.equal(receipt.status, "SUCCESS")
    assert.match(receipt.redirectTo, /\/calendar\/appointment-payments\?appointment=/)
    const [booking] = allowed.bookingRows
    assert.equal(booking.practiceClient.userId, "buyer")
    assert.equal(booking.practiceClient.email, "account@example.com")
    assert.equal(allowed.durable.contactWrites, 1)
    assert.equal(booking.prepayment.state, "AWAITING_PAYMENT")
    assert.equal(booking.prepayment.amountCents, 10_000)
    assert.equal(booking.prepayment.merchantAccountId, readySquareSeller.merchantId)
    assert.equal(booking.appointments[0].noticeChannel, "EMAIL")
    assert.deepEqual(booking.appointments.map(({ attendeeKind, attendeeName, attendeeEmail }) => [attendeeKind, attendeeName, attendeeEmail]),
      [["GUEST", "Avery Guest", "attendee@example.invalid"], ["GUEST", "Avery Guest", "attendee@example.invalid"]])
    assert.deepEqual(await request(allowed, form()), receipt)
    assert.equal((await request(allowed, form({ attendeeEmail: "different@example.invalid" }))).status, "CONFLICT")
    assert.equal(allowed.bookingRows.length, 1)
    assert.equal(allowed.resourceReservations.length, 2)

    const deniedCases = [
      [{ ...options, sessionUserId: null }, {}, "VALIDATION_ERROR"],
      [{ ...options, delegatePolicy: { ...policy, allowBookingForOthers: false } }, {}, "SELECTION_UNAVAILABLE"],
      [{ ...options, providerDelegatePolicies: [{ requireClientAccount: true }] }, {}, "SELECTION_UNAVAILABLE"],
      [options, { attendeeEmail: "account@example.com" }, "SELECTION_UNAVAILABLE"],
      [options, { merchantTerms: ["a".repeat(64), reviewedMerchant] }, "SELECTION_UNAVAILABLE"],
    ]
    for (const [fixtureOptions, overrides, expectedStatus] of deniedCases) {
      const denied = loadBookingCreateAction(fixtureOptions)
      assert.equal((await request(denied, form(overrides))).status, expectedStatus)
      assert.equal(denied.bookingRows.length, 0)
      assert.equal(denied.durable.calendarEvents, 0)
      assert.equal(denied.durable.quotaCharges, 0)
    }
  })

  it("rolls back a first-come booking that reaches its claim deadline while writing", async (t) => {
    const claimDeadline = new Date("2026-09-02T13:30:00.000Z")
    t.mock.timers.enable({ apis: ["Date"], now: +claimDeadline - 1 })
    const waitlistSelection = { practiceId: "practice-1", primaryServiceVariantId: "primary-60",
      addOnServiceVariantIds: ["addon-15"], requestedPressureLevel: 3, preferredProviderId: "provider-1",
      exactOpening: { startsAt: BOOKING_START, optionKey: BUFFERED_BOOKING_SEQUENCE_KEY } }
    const fixture = { waitlistSelection, solverOptions: [BUFFERED_BOOKING_OPTION], sessionUserId: "buyer" }
    const form = () => bookingForm({ waitlistOpeningId: WAITLIST_OPENING_ID, sequenceOptionKey: BUFFERED_BOOKING_SEQUENCE_KEY })
    for (const stage of ["onEventCreate", "onOpeningClaim"]) {
      t.mock.timers.setTime(+claimDeadline - 1)
      const action = loadBookingCreateAction({ ...fixture, [stage]: () => t.mock.timers.setTime(+claimDeadline) })
      const result = await action.requestBookingSequence({ status: "IDLE" }, form())
      assert.equal(result.status, "SELECTION_UNAVAILABLE")
      assert.equal(action.bookingRows.length, 0)
      assert.ok(Object.values(action.durable).every((count) => count === 0))
      assert.equal(action.events.includes("opening-claimed"), stage === "onOpeningClaim")
    }

    t.mock.timers.setTime(+claimDeadline - 1)
    const beforeDeadline = loadBookingCreateAction(fixture)
    assert.equal((await beforeDeadline.requestBookingSequence({ status: "IDLE" }, form())).status, "SUCCESS")
    assert.equal(beforeDeadline.bookingRows.length, 1)
    assert.ok(beforeDeadline.events.includes("opening-claimed"))
  })

  it("rolls back a timed claim when the current notice cutoff passes before transfer", async (t) => {
    const deadline = new Date("2026-09-02T13:00:00.000Z")
    t.mock.timers.enable({ apis: ["Date"], now: +deadline - 1 })
    const waitlistSelection = { practiceId: "practice-1", primaryServiceVariantId: "primary-60",
      addOnServiceVariantIds: ["addon-15"], requestedPressureLevel: 3, preferredProviderId: "provider-1",
      exactOpening: { startsAt: BOOKING_START, optionKey: BOOKING_SEQUENCE_KEY, heldNoticeId: WAITLIST_OPENING_ID } }
    const timedOffer = { recipientUserId: "buyer", expiresAt: new Date(+deadline + 60_000),
      reservations: TIMED_BOOKING_RESERVATIONS }
    const fixture = { waitlistSelection, timedOffer, waitlistMinNoticeMinutes: 60, ordinaryMinNoticeMinutes: 120, sessionUserId: "buyer" }
    const form = () => bookingForm({ waitlistOpeningId: WAITLIST_OPENING_ID })
    const late = loadBookingCreateAction({ ...fixture, onEventCreate: () => t.mock.timers.setTime(+deadline) })
    assert.equal((await late.requestBookingSequence({ status: "IDLE" }, form())).status, "SELECTION_UNAVAILABLE")
    assert.ok(late.events.includes("event-create"))
    assert.ok(!late.events.includes("timed-hold-transferred"))
    assert.ok(Object.values(late.durable).every((count) => count === 0))

    t.mock.timers.setTime(+deadline - 1)
    const justInTime = loadBookingCreateAction(fixture)
    assert.equal((await justInTime.requestBookingSequence({ status: "IDLE" }, form())).status, "SUCCESS")
    assert.ok(justInTime.events.includes("timed-hold-transferred"))
  })

  it("recovers an exact committed guest timed claim during the post-expiry proof window", async (t) => {
    t.mock.timers.enable({ apis: ["Date"], now: new Date("2026-09-02T12:00:00Z") })
    const verifiedToken = "a9".repeat(32)
    const guestOpening = { email: "guest@example.com", verifiedToken, cookieToken: verifiedToken }
    const waitlistSelection = { practiceId: "practice-1", primaryServiceVariantId: "primary-60",
      addOnServiceVariantIds: ["addon-15"], requestedPressureLevel: 3, preferredProviderId: "provider-1",
      exactOpening: { startsAt: BOOKING_START, optionKey: BOOKING_SEQUENCE_KEY, heldNoticeId: WAITLIST_OPENING_ID } }
    const timedOffer = { recipientUserId: null, expiresAt: new Date(Date.now() + 60_000),
      reservations: TIMED_BOOKING_RESERVATIONS }
    const fixture = { waitlistSelection, timedOffer, guestOpening, bookingLinkSecret: "synthetic-guest-opening-receipt" }
    const action = loadBookingCreateAction(fixture)
    const submit = (target, overrides = {}) => target.requestBookingSequence(
      { status: "IDLE" }, bookingForm({ waitlistOpeningId: WAITLIST_OPENING_ID, ...overrides }),
    )
    const receipt = await submit(action)
    assert.equal(receipt.status, "SUCCESS")
    assert.match(receipt.receipt.managementHref, /^\/book\/manage\/guest#appointment-/)
    action.receiptCookies.length = 0

    t.mock.timers.setTime(+timedOffer.expiresAt)
    guestOpening.cookieToken = "ff".repeat(32)
    assert.equal((await submit(action)).status, "SELECTION_UNAVAILABLE")
    guestOpening.cookieToken = verifiedToken
    assert.equal((await submit(action, { guestEmail: "different@example.com" })).status, "SELECTION_UNAVAILABLE")
    assert.equal((await submit(action, { requestId: "123e4567-e89b-42d3-a456-426614174055" })).status, "SELECTION_UNAVAILABLE")
    assert.equal((await submit(loadBookingCreateAction(fixture))).status, "SELECTION_UNAVAILABLE")
    assert.deepEqual(action.receiptCookies, [])
    assert.deepEqual(await submit(action), receipt)
    assert.deepEqual(action.receiptCookies.map(([name, href]) => [name, href]), [
      [waitlistOpenings.waitlistOpeningReceiptCookie(WAITLIST_OPENING_ID), receipt.receipt.managementHref],
    ])
    assert.equal(action.bookingRows.length, 1)
    assert.equal(action.durable.quotaCharges, 1)

    t.mock.timers.tick(bookingWaitlistGuestProof.waitlistGuestReceiptLifetimeSeconds * 1000)
    assert.equal((await submit(action)).status, "SELECTION_UNAVAILABLE")
  })

  for (const kind of ["account payment", "signed guest approval"]) {
    it(`keeps the original booked when a first-come replacement awaits ${kind}`, async (t) => {
      t.mock.timers.enable({ apis: ["Date"], now: new Date("2026-09-02T12:00:00Z") })
      const guest = kind === "signed guest approval"
      const bookingLinkSecret = "synthetic-replacement-test-secret"
      const replacementSource = { originalAppointmentId: "original", originalStartsAt: "2026-09-04T14:00:00Z",
        practiceId: "practice-1", practiceClientId: "buyer-client", guestEmail: "original-guest@example.invalid" }
      const originalGroup = { id: "original-group", practiceClientId: "buyer-client", status: "CONFIRMED",
        practiceClient: { id: "buyer-client", userId: guest ? null : "buyer", email: replacementSource.guestEmail } }
      const credential = { ...replacementSource, id: replacementSource.originalAppointmentId }
      const token = clientBookingAccess.createClientBookingToken(credential, new Date("2026-09-04T15:00:00Z"), bookingLinkSecret)
      const expectedBookingStatus = guest ? "REQUESTED" : "CONFIRMED"
      const waitlistSelection = { practiceId: "practice-1", primaryServiceVariantId: "primary-60", addOnServiceVariantIds: ["addon-15"],
        requestedPressureLevel: 3, preferredProviderId: "provider-1",
        exactOpening: { startsAt: BOOKING_START, optionKey: BUFFERED_BOOKING_SEQUENCE_KEY } }
      const available = loadBookingCreateAction({
        bookingLinkSecret, sessionUserId: guest ? null : "buyer", requiresPrepayment: !guest, waitlistSelection,
        bookingPaymentExpiresAt: new Date(Date.now() + 3_600_000), squareMerchant: guest ? null : readySquareSeller,
        solverOptions: [{ ...BUFFERED_BOOKING_OPTION, status: expectedBookingStatus }], replacementSource, existingRows: [originalGroup],
      })
      const merchant = appointmentMerchantReviewKey({ originalMerchantPracticeId: "practice-1", originalMerchantLabel: "Square Seller",
        originalSquareMerchantId: "merchant", originalStripeMerchantId: null })
      const input = { waitlistOpeningId: WAITLIST_OPENING_ID, sequenceOptionKey: BUFFERED_BOOKING_SEQUENCE_KEY, expectedBookingStatus,
        replacementRevision: "a".repeat(64), replacementTerms: JSON.stringify([null, [["primary-60", 8000, "usd"], ["addon-15", 2000, "usd"]]]),
        cancellationPolicies: JSON.stringify([["primary-60", null], ["addon-15", null]]),
        ...(guest ? { replacementToken: token } : { replacementAppointmentId: replacementSource.originalAppointmentId,
          prepaymentPolicyVersion: prepaymentPolicy.FULL_PREPAYMENT_POLICY, prepaymentTotal: "10000", merchantTerms: [merchant, merchant] }),
      }
      if (guest) {
        const unrelated = clientBookingAccess.createClientBookingToken({ ...credential, practiceClientId: "different-client" },
          new Date("2026-09-04T15:00:00Z"), bookingLinkSecret)
        const rejected = await available.requestBookingSequence({ status: "IDLE" }, bookingForm({
          ...input, guestEmail: replacementSource.guestEmail, replacementToken: unrelated,
        }))
        assert.equal(rejected.status, "SELECTION_UNAVAILABLE")
        assert.equal(available.bookingRows.length, 1)
      }
      const accepted = await available.requestBookingSequence({ status: "IDLE" }, bookingForm(input))
      assert.equal(accepted.status, "SUCCESS")
      const proposed = available.bookingRows.at(-1)
      assert.equal(proposed.replacement.originalAppointmentId, "original")
      assert.equal(proposed.practiceClientId, "buyer-client")
      assert.equal(originalGroup.status, "CONFIRMED")
      if (guest) assert.equal(proposed.status, "REQUESTED")
      else assert.equal(proposed.prepayment.state, "AWAITING_PAYMENT")
      assert.equal(available.events.filter((event) => event === "opening-claimed").length, 1)
      assert.equal(available.events.includes("timed-hold-transferred"), false)
    })
  }

  for (const card of [false, true]) {
    it(card ? "takes a timed waitlist offer into the ordinary card consent hold"
      : "takes a timed waitlist replacement into full payment without releasing the original", async (t) => {
      t.mock.timers.enable({ apis: ["Date"], now: new Date("2026-09-02T12:00:00Z") })
      const cardReservePractice = card
        ? { cardReserveFeeCents: 1000, cardReserveCancelHours: 24, cardReserveGraceMinutes: 15 } : null
      const option = { ...BUFFERED_BOOKING_OPTION, status: "CONFIRMED" }
      const waitlistSelection = {
        practiceId: "practice-1", primaryServiceVariantId: "primary-60", addOnServiceVariantIds: ["addon-15"],
        requestedPressureLevel: 3, preferredProviderId: "provider-1",
        exactOpening: { startsAt: BOOKING_START, optionKey: BUFFERED_BOOKING_SEQUENCE_KEY, heldNoticeId: WAITLIST_OPENING_ID },
      }
      const timedOffer = { recipientUserId: "buyer", expiresAt: new Date(Date.now() + 12 * 60_000),
        reservations: [
          { sortOrder: 0, ownerUserId: "provider-1", startsAt: new Date("2026-09-02T13:45:00Z"),
            endsAt: new Date("2026-09-02T16:00:00Z"), resourceIds: [] },
          { sortOrder: 1, ownerUserId: "provider-1", startsAt: new Date("2026-09-02T16:00:00Z"),
            endsAt: new Date("2026-09-02T16:15:00Z"), resourceIds: [] },
        ],
      }
      const bookingPaymentExpiresAt = new Date(Date.now() + 60 * 60_000)
      const replacementSource = card ? null : {
        originalAppointmentId: "original", originalStartsAt: "2026-09-04T14:00:00Z",
        practiceId: "practice-1", practiceClientId: "buyer-client", guestEmail: null,
      }
      const originalGroup = { id: "original-group", practiceClientId: "buyer-client",
        practiceClient: { userId: "buyer", email: "account@example.com" }, status: "CONFIRMED" }
      const available = loadBookingCreateAction({
        sessionUserId: "buyer", requiresPrepayment: !card, cardReservePractice, waitlistSelection, timedOffer,
        bookingPaymentExpiresAt, squareMerchant: readySquareSeller, solverOptions: [option],
        replacementSource, existingRows: replacementSource ? [originalGroup] : [],
      })
      const reviewedMerchant = appointmentMerchantReviewKey({ originalMerchantPracticeId: "practice-1", originalMerchantLabel: "Square Seller",
        originalSquareMerchantId: "merchant", originalStripeMerchantId: null })
      const input = {
        waitlistOpeningId: WAITLIST_OPENING_ID, sequenceOptionKey: BUFFERED_BOOKING_SEQUENCE_KEY, expectedBookingStatus: "CONFIRMED",
        prepaymentPolicyVersion: card ? cardPolicy.CARD_RESERVE_POLICY : prepaymentPolicy.FULL_PREPAYMENT_POLICY,
        prepaymentTotal: "10000", merchantTerms: [reviewedMerchant, reviewedMerchant],
        ...(card && { cardReserveTerms: "[1000,24,15,1000,1000]", cardReserveAccepted: "yes" }),
        ...(replacementSource && {
          replacementAppointmentId: replacementSource.originalAppointmentId, replacementRevision: "a".repeat(64),
          replacementTerms: JSON.stringify([null, [["primary-60", 8000, "usd"], ["addon-15", 2000, "usd"]]]),
          cancellationPolicies: JSON.stringify([["primary-60", null], ["addon-15", null]]),
        }),
      }
      const stale = await available.requestBookingSequence({ status: "IDLE" }, bookingForm({ ...input, startsAt: ADD_ON_START }))
      assert.equal(stale.status, "SELECTION_UNAVAILABLE")
      assert.equal(available.bookingRows.length, replacementSource ? 1 : 0)
      const accepted = await available.requestBookingSequence({ status: "IDLE" }, bookingForm(input))
      assert.equal(accepted.status, "SUCCESS")
      assert.match(accepted.redirectTo, /\/calendar\/appointment-payments\?appointment=/)
      const proposed = available.bookingRows.at(-1)
      assert.equal(proposed.prepayment.state, "AWAITING_PAYMENT")
      assert.equal(proposed.prepayment.amountCents, 10000)
      assert.equal(proposed.prepayment.policyVersion, input.prepaymentPolicyVersion)
      if (replacementSource) {
        assert.equal(proposed.replacement.originalAppointmentId, "original")
        assert.equal(proposed.practiceClientId, "buyer-client")
        assert.equal(originalGroup.status, "CONFIRMED")
      }
      if (card) {
        const replay = await available.requestBookingSequence({ status: "IDLE" }, bookingForm(input))
        assert.deepEqual(replay, accepted)
        assert.equal(proposed.prepayment.cardConsent.termsKey, input.cardReserveTerms)
        const changed = await available.requestBookingSequence({ status: "IDLE" }, bookingForm({
          ...input, cardReserveTerms: "[1000,24,15,1000,500]",
        }))
        assert.equal(changed.status, "CONFLICT")
        assert.equal(available.bookingRows.length, 1)
      }
      assert.equal(available.events.filter((event) => event === "opening-claimed").length, 1)
      assert.equal(available.events.filter((event) => event === "timed-hold-transferred").length, 1)
      assert.equal(available.events.filter((event) => event === "timed-advance-cleared").length, 1)
      assert.deepEqual(proposed.prepayment.expiresAt, bookingPaymentExpiresAt)
      assert.ok(proposed.prepayment.expiresAt > timedOffer.expiresAt)
      assert.equal(available.reservedEvents[0].startsAt.toISOString(), "2026-09-02T13:45:00.000Z")
    })
  }

  it("requires exact practitioner policy consent before booking a Square-only payment route", async () => {
    const merchant = { ...readySquareSeller, practiceId: "practitioner-practice", useForNewAppointments: false }
    const merchantTerm = appointmentMerchantReviewKey({ originalMerchantPracticeId: merchant.practiceId,
      originalMerchantLabel: merchant.sellerName, originalSquareMerchantId: merchant.id, originalStripeMerchantId: null })
    const form = bookingForm({ prepaymentPolicyVersion: prepaymentPolicy.FULL_PREPAYMENT_POLICY, prepaymentTotal: "10000",
      merchantTerms: [merchantTerm, merchantTerm] })
    const options = { sessionUserId: "buyer", requiresPrepayment: true, squareMerchant: merchant }
    const unaccepted = loadBookingCreateAction(options)
    assert.equal((await unaccepted.requestBookingSequence({ status: "IDLE" }, form)).status, "SELECTION_UNAVAILABLE")
    assert.equal(unaccepted.bookingRows.length, 0)
    const accepted = loadBookingCreateAction({ ...options, practitionerSquarePolicyKey: squarePolicy.squarePractitionerPolicyKey(merchant) })
    assert.equal((await accepted.requestBookingSequence({ status: "IDLE" }, form)).status, "SUCCESS")
    assert.equal(accepted.bookingRows[0].prepayment.merchantRef, merchant.id)
  })

  it("an ordinary cash booking requires neither a Stripe nor a Square connection", async () => {
    const available = loadBookingCreateAction()
    const result = await available.requestBookingSequence({ status: "IDLE" }, bookingForm())
    assert.equal(result.status, "SUCCESS")
    assert.equal(available.bookingRows[0].prepayment, undefined)
  })

  it("replays an ordinary room-move booking against its accepted key after the room plan changes", async () => {
    const withRoomMove = (roomMoveVersion) => ({ ...BOOKING_OPTION,
      items: [{ ...BOOKING_OPTION.items[0], roomMoveVersion }, BOOKING_OPTION.items[1]] })
    const accepted = withRoomMove("2026-08-01T00:00:00.000Z")
    const changed = withRoomMove("2026-08-02T00:00:00.000Z")
    const acceptedKey = sequenceOptionKey(accepted)
    const submit = (action, key) => action.requestBookingSequence({ status: "IDLE" }, bookingForm({ sequenceOptionKey: key }))
    const initial = loadBookingCreateAction({ solverOptions: [accepted], sessionUserId: "buyer" })
    const booked = await submit(initial, acceptedKey)
    assert.equal(booked.status, "SUCCESS")
    assert.equal(initial.bookingRows[0].roomMoveOptionKey, acceptedKey)

    const retry = loadBookingCreateAction({ solverOptions: [changed], existingRows: initial.bookingRows, sessionUserId: "buyer" })
    assert.deepEqual(await submit(retry, acceptedKey), booked)
    assert.equal((await submit(retry, sequenceOptionKey(changed))).status, "CONFLICT")
    assert.equal((await submit(retry, BOOKING_SEQUENCE_KEY)).status, "CONFLICT")
    assert.equal(retry.bookingRows.length, 1)
    assert.ok(Object.values(retry.durable).every((count) => count === 0))
  })

  it("rejects a stale ordinary provider offer price and accepts the freshly reviewed visit", async () => {
    const quoted = {
      ...BOOKING_OPTION, providerOffer: true,
      items: BOOKING_OPTION.items.map((item, index) => ({ ...item, priceCents: index === 0 ? 8000 : 2000, currency: "usd" })),
    }
    const previous = { ...quoted, items: [{ ...quoted.items[0], priceCents: 7000 }, quoted.items[1]] }
    const available = loadBookingCreateAction({ solverOptions: [quoted] })
    const submit = (option) => available.requestBookingSequence({ status: "IDLE" },
      bookingForm({ sequenceOptionKey: sequenceOptionKey(option) }))

    assert.equal((await submit(previous)).status, "SELECTION_UNAVAILABLE")
    assert.equal(available.durable.appointments, 0)
    assert.equal((await submit(quoted)).status, "SUCCESS")
    assert.equal(available.durable.appointments, 2)
  })

  it("replays the accepted provider offer after a price edit and rejects a changed request", async () => {
    const accepted = {
      ...BOOKING_OPTION, providerOffer: true,
      items: [
        { ...BOOKING_OPTION.items[0], serviceName: "Massage", serviceVariantName: "Provider offer", priceCents: 8000, currency: "usd" },
        { ...BOOKING_OPTION.items[1], serviceName: "Add-on", serviceVariantName: "Aromatherapy", priceCents: 2000, currency: "usd" },
      ],
    }
    const edited = { ...accepted, items: [accepted.items[0], { ...accepted.items[1], priceCents: 2500 }] }
    const stripeMerchant = { id: "practice-stripe", accountId: "acct_practice", practiceId: "practice-1", livemode: false,
      collectionEnabled: true, sellerIdentityKey: "practice-seller", sellerConfirmedById: "practice-owner" }
    const merchantKey = (stripeId, squareId, label) => appointmentMerchantReviewKey({ originalMerchantPracticeId: "practice-1",
      originalMerchantLabel: label, originalStripeMerchantId: stripeId, originalSquareMerchantId: squareId })
    const stripeTerms = merchantKey(stripeMerchant.id, null, "Synthetic Practice")
    const squareTerms = merchantKey(null, readySquareSeller.id, "Square Seller")
    const depositPractice = { bookingDepositFixedCents: 2500, bookingDepositBasisPoints: null }

    for (const payment of [null, { stripeMerchant, terms: stripeTerms }, { squareMerchant: readySquareSeller, terms: squareTerms },
      { stripeMerchant, depositPractice, terms: stripeTerms }]) {
      const paymentFixture = payment ? { sessionUserId: "buyer", requiresPrepayment: true, ...payment }
        : { bookingLinkSecret: "guest-management-test-secret" }
      const paymentForm = payment ? { merchantTerms: [payment.terms, payment.terms], ...(
        payment.depositPractice ? { prepaymentPolicyVersion: prepaymentPolicy.BOOKING_DEPOSIT_POLICY, prepaymentTotal: "2500",
          depositTerms: "fixed:2500:10000:2500" } : { prepaymentPolicyVersion: prepaymentPolicy.FULL_PREPAYMENT_POLICY, prepaymentTotal: "10000" }
      ) } : {}
      const submit = (fixture, option, overrides = {}) => fixture.requestBookingSequence({ status: "IDLE" },
        bookingForm({ ...paymentForm, sequenceOptionKey: sequenceOptionKey(option), ...overrides }))

      const initial = loadBookingCreateAction({ ...paymentFixture, solverOptions: [accepted] })
      const booked = await submit(initial, accepted)
      assert.equal(booked.status, "SUCCESS")
      if (payment) assert.match(booked.redirectTo, /\/calendar\/appointment-payments\?appointment=/)
      else assert.ok(booked.receipt.managementHref)
      assert.equal(initial.durable.appointments, 2)

      const retry = loadBookingCreateAction({ ...paymentFixture, existingRows: initial.bookingRows, solverOptions: [edited] })
      assert.deepEqual(await submit(retry, accepted), booked)
      const wrongProvider = { ...accepted, items: [accepted.items[0], { ...accepted.items[1], providerUserId: "provider-2" }] }
      const wrongService = { ...accepted, items: [accepted.items[0], { ...accepted.items[1], serviceVariantId: "addon-20" }] }
      for (const [option, overrides] of [[edited], [wrongProvider], [wrongService],
        [accepted, { primaryServiceVariantId: "another-primary" }], [accepted, { preferredProviderId: "provider-2" }],
        [accepted, { sequenceOptionKey: BOOKING_SEQUENCE_KEY }]]) {
        assert.deepEqual(await submit(retry, option, overrides), publicBookingStateModule.publicBookingConflict())
      }
      if (payment?.depositPractice) {
        assert.deepEqual(await submit(retry, accepted, { depositTerms: "fixed:2500:10500:2500" }), publicBookingStateModule.publicBookingConflict())
      }
      assert.equal(retry.bookingRows.length, 1)
      assert.equal(retry.durable.appointments, 0)
      assert.doesNotMatch(retry.events.join(","), /solver|group-create|event-create/)
    }
  })

  it("rejects stale merchant authorization after switching the practice default from Stripe to Square", async () => {
    const stripeMerchant = { id: "stripe-connection", accountId: "acct_synthetic" }
    const stripe = loadBookingCreateAction({ stripeMerchant })
    const stripeTerm = appointmentMerchantReviewKey({ originalMerchantPracticeId: "practice-1",
      originalMerchantLabel: "Synthetic Practice", originalStripeMerchantId: stripeMerchant.id })
    const squareTerm = appointmentMerchantReviewKey({ originalMerchantPracticeId: "practice-1",
      originalMerchantLabel: readySquareSeller.sellerName, originalStripeMerchantId: null, originalSquareMerchantId: readySquareSeller.id })
    const submit = (fixture, reviewed) => fixture.requestBookingSequence({ status: "IDLE" },
      bookingForm({ merchantTerms: [reviewed, reviewed] }))
    assert.equal((await submit(stripe, stripeTerm)).status, "SUCCESS")
    const after = loadBookingCreateAction({ stripeMerchant, squareMerchant: readySquareSeller })
    assert.equal((await submit(after, stripeTerm)).status, "SELECTION_UNAVAILABLE")
    assert.equal(after.durable.appointments, 0)
    assert.equal((await submit(after, squareTerm)).status, "SUCCESS")
    assert.deepEqual(stripe.bookingRows[0].appointments.map((row) => row.originalStripeMerchantId), [stripeMerchant.id, stripeMerchant.id])
    assert.deepEqual(after.bookingRows[0].appointments.map((row) => row.originalSquareMerchantId), [readySquareSeller.id, readySquareSeller.id])
  })

  it("freezes one total for a Stripe practice sequence and rejects combined prepayment to separate merchants", async () => {
    const stripeMerchant = { id: "practice-stripe", accountId: "acct_practice", practiceId: "practice-1", livemode: false,
      collectionEnabled: true, sellerIdentityKey: "practice-seller", sellerConfirmedById: "practice-owner" }
    const practitionerMerchant = { ...stripeMerchant, id: "practitioner-stripe", accountId: "acct_independent",
      practiceId: "independent", practice: { name: "Independent Practice" }, sellerConfirmedById: "independent-owner" }
    const common = { sessionUserId: "buyer", requiresPrepayment: true, stripeMerchant, practitionerMerchant,
      practitionerStripePolicyKey: "accepted-practitioner-stripe" }
    const practiceTerms = appointmentMerchantReviewKey({ originalMerchantPracticeId: "practice-1",
      originalMerchantLabel: "Synthetic Practice", originalStripeMerchantId: stripeMerchant.id })
    const practitionerTerms = appointmentMerchantReviewKey({ originalMerchantPracticeId: "independent",
      originalMerchantLabel: "Independent Practice", originalStripeMerchantId: practitionerMerchant.id })
    const submit = (fixture, sequenceOptionKey, merchantTerms) => fixture.requestBookingSequence({ status: "IDLE" }, bookingForm({
      sequenceOptionKey, merchantTerms, prepaymentPolicyVersion: prepaymentPolicy.FULL_PREPAYMENT_POLICY, prepaymentTotal: "10000",
    }))
    const solo = loadBookingCreateAction(common)
    assert.equal((await submit(solo, BOOKING_SEQUENCE_KEY, [practiceTerms, practiceTerms])).status, "SUCCESS")
    assert.equal(solo.bookingRows[0].prepayment.paymentProvider, "STRIPE")
    assert.equal(solo.bookingRows[0].prepayment.amountCents, 10000)
    assert.equal(solo.bookingRows[0].prepayment.merchantAccountId, "acct_practice")
    const shared = loadBookingCreateAction({ ...common, solverOptions: [TEAM_BOOKING_OPTION] })
    const result = await submit(shared, TEAM_BOOKING_SEQUENCE_KEY, [practiceTerms, practitionerTerms])
    assert.equal(result.status, "SELECTION_UNAVAILABLE")
    assert.equal(shared.events.filter((event) => event === "appointment-create").length, 1)
    assert.equal(shared.bookingRows.length, 0)
    assert.equal(shared.durable.appointments, 0)
  })

  it("keeps private pilot booking available only to the separate approved buyer, without a processor", async () => {
    await withAppointmentPilot({ practiceId: "practice-1", ownerId: "pilot-owner", buyerId: "pilot-buyer" }, async () => {
      for (const sessionUserId of [null, "other-buyer", "pilot-owner"]) {
        const denied = loadBookingCreateAction({ sessionUserId })
        assert.equal((await denied.requestBookingSequence({ status: "IDLE" }, bookingForm())).status, "UNAVAILABLE")
        assert.equal(denied.bookingRows.length, 0)
      }

      const approved = loadBookingCreateAction({ sessionUserId: "pilot-buyer" })
      assert.equal((await approved.requestBookingSequence({ status: "IDLE" }, bookingForm())).status, "SUCCESS")
      assert.equal(approved.bookingRows[0].prepayment, undefined)
    })
  })

  it("keeps public cash booking outside the pilot and rejects a direct paid booking in that practice", async () => {
    await withAppointmentPilot({ practiceId: "another-workspace", ownerId: "pilot-owner", buyerId: "pilot-buyer" }, async () => {
      const publicBooking = loadBookingCreateAction()
      assert.equal((await publicBooking.requestBookingSequence({ status: "IDLE" }, bookingForm())).status, "SUCCESS")
      const paidBooking = loadBookingCreateAction({ sessionUserId: "pilot-buyer", requiresPrepayment: true })
      assert.equal((await paidBooking.requestBookingSequence({ status: "IDLE" }, bookingForm())).status, "UNAVAILABLE")
      assert.equal(paidBooking.bookingRows.length, 0)
    })
  })

  it("requires the displayed approval mode for a new booking and preserves replay after approval", async () => {
    const accepted = loadBookingCreateAction({ solverOptions: [{ ...BOOKING_OPTION, status: "CONFIRMED" }] })
    assert.equal((await accepted.requestBookingSequence({ status: "IDLE" }, bookingForm())).status, "SELECTION_UNAVAILABLE")
    assert.equal(accepted.bookingRows.length, 0)
    assert.equal((await accepted.requestBookingSequence({ status: "IDLE" }, bookingForm({ expectedBookingStatus: "CONFIRMED" }))).status, "SUCCESS")

    const approved = loadBookingCreateAction({ existingRows: [{ ...storedBookingRow(), status: "CONFIRMED" }] })
    assert.equal((await approved.requestBookingSequence({ status: "IDLE" }, bookingForm())).status, "SUCCESS")
    assert.deepEqual(approved.limiterCalls, [])
  })

  it("books the selected team at a shared start and refuses to substitute another team", async () => {
    const form = bookingForm({ sequenceOptionKey: TEAM_BOOKING_SEQUENCE_KEY })
    const available = loadBookingCreateAction({ solverOptions: [BOOKING_OPTION, TEAM_BOOKING_OPTION] })
    assert.equal((await available.requestBookingSequence({ status: "IDLE" }, form)).status, "SUCCESS")
    const scheduling = available.events.filter((event) => /prepayment-sweep|schedule-lock/.test(event))
    assert.deepEqual(scheduling, ["prepayment-sweep:provider-1/provider-2", "schedule-lock", "schedule-lock"])
    assert.deepEqual(available.bookingRows[0].appointments.map((item) => item.therapistId), ["provider-1", "provider-2"])
    assert.equal((await available.requestBookingSequence({ status: "IDLE" }, form)).status, "SUCCESS")
    assert.equal((await available.requestBookingSequence({ status: "IDLE" }, bookingForm())).status, "CONFLICT")

    const stale = loadBookingCreateAction()
    assert.equal((await stale.requestBookingSequence({ status: "IDLE" }, form)).status, "SELECTION_UNAVAILABLE")
    assert.equal(stale.bookingRows.length, 0)
    assert.equal(stale.durable.appointments, 0)
  })

  it("requires current displayed charging businesses for both appointments in a public booking", async () => {
    const preferred = loadBookingCreateAction({
      solverOptions: [TEAM_BOOKING_OPTION],
      practitionerMerchant: { id: "solo_connection", accountId: "acct_solo", practiceId: "solo", practice: { name: "Solo Massage" } },
    })
    const practiceTerms = { originalMerchantPracticeId: "practice-1", originalMerchantLabel: "Synthetic Practice", originalStripeMerchantId: null }
    const practitionerTerms = { originalMerchantPracticeId: "solo", originalMerchantLabel: "Solo Massage", originalStripeMerchantId: "solo_connection" }
    const confirm = (terms) => preferred.requestBookingSequence({ status: "IDLE" }, bookingForm({
      sequenceOptionKey: TEAM_BOOKING_SEQUENCE_KEY,
      merchantTerms: terms.map(appointmentMerchantReviewKey),
    }))
    assert.equal((await confirm([])).status, "SELECTION_UNAVAILABLE")
    assert.equal((await confirm([practiceTerms, practiceTerms])).status, "SELECTION_UNAVAILABLE")
    assert.equal(preferred.durable.appointments, 0)
    assert.equal((await confirm([practiceTerms, practitionerTerms])).status, "SUCCESS")
    assert.deepEqual(preferred.bookingRows[0].appointments.map((appointment) => appointment.originalMerchantLabel), ["Synthetic Practice", "Solo Massage"])
  })

  it("pauses new online bookings after the practice loses access and preserves exact replays", async () => {
    const lapsed = loadBookingCreateAction({ clientScheduling: false })
    assert.deepEqual(await lapsed.requestBookingSequence({ status: "IDLE" }, bookingForm()),
      publicBookingStateModule.publicBookingUnavailable())
    assert.equal(lapsed.bookingRows.length, 0)
    assert.equal(lapsed.durable.quotaCharges, 0)
    assert.doesNotMatch(lapsed.events.join(","), /solver|contact-|group-create/)

    const replay = loadBookingCreateAction({ clientScheduling: false, existingRows: [storedBookingRow()] })
    assert.equal((await replay.requestBookingSequence({ status: "IDLE" }, bookingForm())).status, "SUCCESS")
    assert.equal(replay.bookingRows.length, 1)
    assert.deepEqual(replay.limiterCalls, [])
  })

  it("accepts earlier forms only for committed replays", async () => {
    const form = bookingForm()
    form.delete("sequenceOptionKey")
    form.delete("expectedBookingStatus")
    const existing = loadBookingCreateAction({ existingRows: [storedBookingRow()] })
    assert.equal((await existing.requestBookingSequence({ status: "IDLE" }, form)).status, "SUCCESS")
    assert.deepEqual(existing.limiterCalls, [])

    const fresh = loadBookingCreateAction()
    assert.equal((await fresh.requestBookingSequence({ status: "IDLE" }, form)).status, "SELECTION_UNAVAILABLE")
    assert.equal(fresh.bookingRows.length, 0)
    assert.deepEqual(fresh.limiterCalls, [])
  })

  it("requires current cancellation terms for a fresh client booking while preserving an exact replay", async () => {
    const addOnCancellationPolicy = "Contact the practice about changes."
    const staleTerms = '[["primary-60",null],["addon-15","Earlier terms."]]'
    const currentTerms = '[["primary-60",null],["addon-15","Contact the practice about changes."]]'

    for (const sessionUserId of [null, "account-1"]) {
      const action = loadBookingCreateAction({ addOnCancellationPolicy, sessionUserId })
      for (const form of [bookingForm(), bookingForm({ cancellationPolicies: staleTerms })]) {
        assert.deepEqual(await action.requestBookingSequence({ status: "IDLE" }, form),
          publicBookingStateModule.publicBookingSelectionUnavailable())
      }
      assert.equal(action.bookingRows.length, 0)
      assert.equal(action.durable.quotaCharges, 0)
      assert.equal((await action.requestBookingSequence({ status: "IDLE" }, bookingForm({
        cancellationPolicies: currentTerms,
      }))).status, "SUCCESS")
    }

    const replay = loadBookingCreateAction({ addOnCancellationPolicy, existingRows: [storedBookingRow()] })
    assert.equal((await replay.requestBookingSequence({ status: "IDLE" }, bookingForm())).status, "SUCCESS")
    assert.equal(replay.bookingRows.length, 1)
    assert.deepEqual(replay.limiterCalls, [])
  })

  it("validates canonical bounded booking input before replay or quota", async () => {
    for (const formData of [
      bookingForm({ requestId: "not-a-canonical-uuid" }),
      bookingForm({ requestId: ` ${BOOKING_REQUEST_ID}` }),
      bookingForm({ requestId: `${BOOKING_REQUEST_ID} ` }),
      bookingForm({ guestName: "x".repeat(192) }),
      bookingForm({ primaryServiceVariantId: "x".repeat(192) }),
      bookingForm({ startsAt: "not-a-date" }),
    ]) {
      const action = loadBookingCreateAction()
      const result = await action.requestBookingSequence({ status: "IDLE" }, formData)

      assert.deepEqual(result, publicBookingStateModule.publicBookingValidationError())
      assert.deepEqual(action.limiterCalls, [])
      assert.doesNotMatch(action.events.join(","), /replay-|readiness|solver|staff-read|contact-|group-create|event-create|google-push|revalidate/)
    }
  })

  it("returns an authoritative exact guest replay before quota or downstream work", async () => {
    const existing = storedBookingRow()
    const action = loadBookingCreateAction({ existingRows: [existing] })
    const result = await action.requestBookingSequence({ status: "IDLE" }, bookingForm())

    assert.deepEqual(result, publicBookingStateModule.publicBookingSuccess("/book/practice-slug?booking=requested", {
      startsAt: BOOKING_START, endsAt: ADD_ON_END, confirmed: false,
    }))
    assert.deepEqual(action.limiterCalls, [])
    assert.deepEqual(action.events.filter((event) => event === "replay-preflight" || event === "practice-path"), [
      "replay-preflight",
      "practice-path",
    ])
    assert.doesNotMatch(action.events.join(","), /readiness|solver|staff-read|contact-|tx-lock|group-create|event-create|notification-write|google-push|revalidate/)
  })

  it("returns the original receipt when a tagged link changes without changing the saved channel", async () => {
    const secret = "synthetic-first-party-attribution"
    const action = loadBookingCreateAction({ bookingLinkSecret: secret })
    const entryToken = publicBookingEntry.createPublicBookingEntryToken("discovery", "practice-1", secret)
    const result = await action.requestBookingSequence({ status: "IDLE" }, bookingForm({ entryToken }))
    assert.equal(result.status, "SUCCESS")
    assert.equal(action.bookingRows[0].entryChannel, "DISCOVERY")
    for (const token of ["", publicBookingEntry.createPublicBookingEntryToken("social", "practice-1", secret)]) {
      assert.deepEqual(await action.requestBookingSequence({ status: "IDLE" }, bookingForm({ entryToken: token })), result)
    }
    assert.deepEqual(await action.requestBookingSequence({ status: "IDLE" }, bookingForm({ entryToken })), result)
    assert.equal(action.bookingRows.length, 1)
    assert.equal(action.bookingRows[0].entryChannel, "DISCOVERY")
  })

  it("books normally without attributing forged, foreign-practice, or unsupported entry claims", async () => {
    const secret = "synthetic-first-party-attribution"
    for (const [source, channel] of [["discovery", "DISCOVERY"], ["social", "SOCIAL_LINK"]]) {
      const valid = publicBookingEntry.createPublicBookingEntryToken(source, "practice-1", secret)
      for (const entryToken of [
        publicBookingEntry.createPublicBookingEntryToken(source, "practice-2", secret),
        valid.slice(0, -1) + (valid.endsWith("a") ? "b" : "a"),
        valid.slice(0, -1) + "é",
        valid.replace(source, "verified-partner"),
        channel,
      ]) {
        const action = loadBookingCreateAction({ bookingLinkSecret: secret })
        const result = await action.requestBookingSequence({ status: "IDLE" }, bookingForm({ entryToken }))
        assert.equal(result.status, "SUCCESS")
        assert.equal(action.bookingRows[0].entryChannel ?? null, null)
      }
    }
  })

  it("issues and replays a secure guest receipt scoped to its first appointment", async () => {
    const secret = "synthetic-link-signing-secret"
    const action = loadBookingCreateAction({ bookingLinkSecret: secret })
    const result = await action.requestBookingSequence({ status: "IDLE" }, bookingForm())
    assert.equal(result.status, "SUCCESS")
    assert.match(result.receipt.managementHref, /^\/book\/manage\/guest#appointment-/)
    const [group] = action.bookingRows
    const [tokenAppointment] = group.appointments
    const token = result.receipt.managementHref.split("#")[1]
    assert.equal(tokenAppointment.bookingGroupOrder, 0)
    const scopedOwner = {
      id: tokenAppointment.id,
      practiceId: group.practiceId,
      practiceClientId: group.practiceClientId,
    }
    const now = new Date(BOOKING_START)
    assert.equal(clientBookingAccess.verifyClientBookingToken(token, scopedOwner, secret, now, "guest@example.com"), true)
    assert.equal(clientBookingAccess.verifyClientBookingToken(token, scopedOwner, secret, now, "changed@example.com"), false)
    const replay = await action.requestBookingSequence({ status: "IDLE" }, bookingForm())
    assert.deepEqual(replay.receipt, result.receipt)
  })

  it("uses each saved appointment approval when building a replay receipt", async () => {
    for (const status of ["CONFIRMED", "REQUESTED"]) {
      const existing = storedBookingRow()
      existing.appointments[0].status = "CONFIRMED"
      existing.appointments[1].status = status
      existing.appointments[1].endsAt = new Date("2026-09-02T15:15:00.000Z")
      const action = loadBookingCreateAction({ existingRows: [existing] })
      const result = await action.requestBookingSequence({ status: "IDLE" }, bookingForm())
      assert.deepEqual(result.receipt, {
        startsAt: BOOKING_START,
        endsAt: "2026-09-02T15:15:00.000Z",
        confirmed: status === "CONFIRMED",
      })
    }
  })

  it("rejects a declined request replay without issuing an active receipt", async () => {
    const existing = storedBookingRow()
    existing.appointments[0].status = "CANCELLED"
    const action = loadBookingCreateAction({ existingRows: [existing] })
    const result = await action.requestBookingSequence({ status: "IDLE" }, bookingForm())
    assert.equal(result.status, "CONFLICT")
    assert.equal(result.receipt, undefined)
    assert.deepEqual(action.limiterCalls, [])
  })

  it("rejects a delegated mobile booking before looking up or writing a reservation", async () => {
    const action = loadBookingCreateAction({ sessionUserId: "account-1" })
    const result = await action.requestBookingSequence({ status: "IDLE" }, bookingForm({
      addOnServiceVariantIds: [],
      mobilePostalCode: "44101",
      mobileStreet: "123 Synthetic Avenue",
      mobileLocality: "Synthetic City",
      mobileRegion: "OH",
      attendeeKind: "DEPENDENT",
      attendeeName: "Synthetic Attendee",
      attendeePermission: "yes",
    }))
    assert.equal(result.status, "VALIDATION_ERROR")
    assert.equal(action.events.includes("solver"), false)
    assert.equal(action.events.includes("group-create"), false)
  })

  it("accepts signed-in replay only when createdBy and practice-client user mappings agree", async () => {
    const accepted = loadBookingCreateAction({
      sessionUserId: "account-1",
      existingRows: [storedBookingRow({ userId: "account-1" })],
    })
    assert.equal((await accepted.requestBookingSequence({ status: "IDLE" }, bookingForm())).status, "SUCCESS")

    for (const existing of [
      { ...storedBookingRow({ userId: "account-1" }), createdById: "other-account" },
      {
        ...storedBookingRow({ userId: "account-1" }),
        practiceClient: { userId: "other-account", email: "other@example.com" },
      },
    ]) {
      const rejected = loadBookingCreateAction({ sessionUserId: "account-1", existingRows: [existing] })
      assert.deepEqual(
        await rejected.requestBookingSequence({ status: "IDLE" }, bookingForm()),
        publicBookingStateModule.publicBookingConflict(),
      )
      assert.deepEqual(rejected.limiterCalls, [])
      assert.doesNotMatch(rejected.events.join(","), /practice-path|solver|contact-|group-create|google-push|revalidate/)
    }
  })

  it("maps changed selection, owner, practice, or persisted selection evidence to one generic conflict", async () => {
    const cases = [
      { existing: storedBookingRow(), form: bookingForm({ requestedPressureLevel: "4" }) },
      { existing: storedBookingRow({ guestEmail: "other@example.com" }), form: bookingForm() },
      { existing: storedBookingRow({ practiceId: "other-practice" }), form: bookingForm() },
      { existing: storedBookingRow({ requestedPressureLevel: 4 }), form: bookingForm() },
    ]
    for (const input of cases) {
      const action = loadBookingCreateAction({ existingRows: [input.existing] })
      assert.deepEqual(
        await action.requestBookingSequence({ status: "IDLE" }, input.form),
        publicBookingStateModule.publicBookingConflict(),
      )
      assert.deepEqual(action.limiterCalls, [])
      assert.doesNotMatch(action.events.join(","), /practice-path|readiness|solver|contact-|group-create|google-push|revalidate/)
    }
  })

  it("consumes guest owner, practice, and canonical network quota before heavy booking work", async () => {
    const action = loadBookingCreateAction()
    const result = await action.requestBookingSequence({ status: "IDLE" }, bookingForm())

    assert.equal(result.status, "SUCCESS")
    assert.deepEqual(action.limiterCalls, [{
      operation: "BOOKING_CREATE",
      networkIdentifier: "network-1",
      practiceId: "practice-1",
      owner: { kind: "GUEST_EMAIL", value: "guest@example.com" },
    }])
    assert.ok(action.events.indexOf("replay-preflight") < action.events.indexOf("transaction"))
    assert.ok(action.events.indexOf("transaction") < action.events.indexOf("tx-lock"))
    assert.ok(action.events.indexOf("replay-transaction") < action.events.indexOf("limiter"))
    assert.ok(action.events.indexOf("limiter") < action.events.indexOf("solver"))
    assert.ok(action.events.indexOf("limiter") < action.events.indexOf("staff-read"))
    assert.match(action.bookingRows[0].id, /^public-booking-v1:/)
  })

  it("uses the authenticated account owner for quota without storing contact in selection identity", async () => {
    const action = loadBookingCreateAction({ sessionUserId: "account-1" })
    const result = await action.requestBookingSequence({ status: "IDLE" }, bookingForm({
      guestName: "Ignored Guest",
      guestEmail: "ignored@example.com",
      guestPhone: "555-9999",
    }))

    assert.equal(result.status, "SUCCESS")
    assert.deepEqual(action.limiterCalls[0].owner, { kind: "ACCOUNT_ID", value: "account-1" })
    assert.doesNotMatch(action.bookingRows[0].id, /account-1|ignored|example|555/)
  })

  it("maps booking quota denial and outage without creation or downstream work", async () => {
    const inputs = [
      {
        decision: { allowed: false, reason: "RATE_LIMITED", retryAfterSeconds: 47 },
        expected: publicBookingStateModule.publicBookingRateLimited(47),
      },
      {
        decision: { allowed: false, reason: "UNAVAILABLE" },
        expected: publicBookingStateModule.publicBookingUnavailable(),
      },
    ]
    for (const input of inputs) {
      const action = loadBookingCreateAction({ limiterDecision: input.decision })
      assert.deepEqual(
        await action.requestBookingSequence({ status: "IDLE" }, bookingForm()),
        input.expected,
      )
      assert.equal(action.bookingRows.length, 0)
      assert.deepEqual(action.durable, {
        calendarEvents: 0,
        appointments: 0,
        notifications: 0,
        pushes: 0,
        revalidations: 0,
        contactWrites: 0,
        quotaCharges: 0,
      })
      assert.doesNotMatch(action.events.join(","), /solver|staff-read|contact-|group-create|event-create|notification-write|google-push|revalidate/)
    }
  })

  it("reserves the full provider and resource intervals but confirms only the client appointment", async () => {
    const action = loadBookingCreateAction({ solverOptions: [BUFFERED_BOOKING_OPTION] })
    const result = await action.requestBookingSequence({ status: "IDLE" }, bookingForm({ sequenceOptionKey: BUFFERED_BOOKING_SEQUENCE_KEY }))
    const receipt = { startsAt: BOOKING_START, endsAt: "2026-09-02T16:15:00.000Z", confirmed: false }
    assert.equal(result.status, "SUCCESS")
    assert.deepEqual(result.receipt, receipt)
    const occupied = ["2026-09-02T13:45:00.000Z", "2026-09-02T16:00:00.000Z"]
    const isoInterval = ({ startsAt, endsAt }) => [startsAt.toISOString(), endsAt.toISOString()]
    assert.deepEqual(isoInterval(action.reservedEvents[0]), occupied)
    assert.deepEqual(action.resourceReservations.map((reservation) => [
      reservation.resourceId, ...isoInterval(reservation),
    ]), [["room", ...occupied], ["warmer", ...occupied]])
    assert.deepEqual(isoInterval(action.bookingRows[0].appointments[0]), [BOOKING_START, "2026-09-02T15:00:00.000Z"])
    const replay = await action.requestBookingSequence({ status: "IDLE" }, bookingForm({ sequenceOptionKey: BUFFERED_BOOKING_SEQUENCE_KEY }))
    assert.deepEqual(replay.receipt, receipt)
    assert.equal(action.durable.calendarEvents, 2)
  })

  it("returns staff to the waitlist when locked allocation finds the room is taken", async () => {
    const action = loadBookingCreateAction({ staffConversionRoomHeld: true })
    const form = new FormData()
    form.set("waitlistEntryId", "staff-entry")
    form.set("startsAt", "2026-09-02T14:00")
    form.set("preferredProviderId", "provider-1")

    await assert.rejects(action.convertWaitlistEntry(form), {
      message: "/calendar/requests?practice=practice-1&waitlistStatus=conversion-unavailable",
    })
    assert.ok(action.events.includes("locked-resource-conflict"))
    assert.equal(action.durable.appointments, 0)
    assert.equal(action.durable.notifications, 0)
  })

  it("rejects a selected sequence if a provider or either required resource loses its private interval", async () => {
    for (const staleOccupiedConflict of ["provider", "room", "warmer"]) {
      const action = loadBookingCreateAction({ staleOccupiedConflict, solverOptions: [BUFFERED_BOOKING_OPTION] })
      const result = await action.requestBookingSequence({ status: "IDLE" }, bookingForm({ sequenceOptionKey: BUFFERED_BOOKING_SEQUENCE_KEY }))
      assert.equal(result.status, "UNAVAILABLE")
      assert.equal(action.bookingRows.length, 0)
      assert.equal(action.durable.calendarEvents, 0)
    }
  })

  it("locks and rechecks before contact or calendar writes, then runs downstream work only after commit", async () => {
    const action = loadBookingCreateAction()
    const result = await action.requestBookingSequence({ status: "IDLE" }, bookingForm())

    assert.equal(result.status, "SUCCESS")
    const ordered = action.events.filter((event) => [
      "tx-lock",
      "replay-transaction",
      "limiter",
      "solver",
      "staff-read",
      "contact-read",
      "contact-write",
      "group-create",
      "event-create",
      "notification-write",
      "google-push",
      "revalidate",
    ].includes(event))
    assert.deepEqual(ordered, [
      "tx-lock",
      "replay-transaction",
      "limiter",
      "solver",
      "staff-read",
      "contact-read",
      "contact-write",
      "group-create",
      "event-create",
      "notification-write",
      "event-create",
      "notification-write",
      "google-push",
      "google-push",
      "revalidate",
    ])
    assert.equal(action.bookingRows[0].id, publicBookingIdempotencyModule.publicBookingRequestOwner(bookingSelection()).id)
  })

  it("serializes concurrent same and changed selections under one prefix", async () => {
    const same = loadBookingCreateAction()
    const sameResults = await Promise.all([
      same.requestBookingSequence({ status: "IDLE" }, bookingForm()),
      same.requestBookingSequence({ status: "IDLE" }, bookingForm()),
    ])
    assert.deepEqual(sameResults.map((result) => result.status), ["SUCCESS", "SUCCESS"])
    assert.equal(same.bookingRows.length, 1)
    assert.equal(same.durable.calendarEvents, 2)
    assert.equal(same.durable.appointments, 2)
    assert.equal(same.durable.notifications, 2)
    assert.equal(same.durable.pushes, 2)
    assert.equal(same.durable.revalidations, 1)
    assert.equal(same.durable.quotaCharges, 1)
    assert.equal(same.events.filter((event) => event === "transaction").length, 3)

    const changed = loadBookingCreateAction()
    const changedResults = await Promise.all([
      changed.requestBookingSequence({ status: "IDLE" }, bookingForm()),
      changed.requestBookingSequence({ status: "IDLE" }, bookingForm({ requestedPressureLevel: "4" })),
    ])
    assert.deepEqual(changedResults.map((result) => result.status).sort(), ["CONFLICT", "SUCCESS"])
    assert.equal(changed.bookingRows.length, 1)
    assert.equal(changed.durable.calendarEvents, 2)
    assert.equal(changed.durable.revalidations, 1)
    assert.equal(changed.durable.quotaCharges, 1)
    assert.equal(changed.events.filter((event) => event === "transaction").length, 3)
  })

  it("reconciles an expected stale-snapshot P2002 but fails closed on an unrelated unique conflict", async () => {
    const same = loadBookingCreateAction({ staleConflictCode: null })
    const sameResults = await Promise.all([
      same.requestBookingSequence({ status: "IDLE" }, bookingForm()),
      same.requestBookingSequence({ status: "IDLE" }, bookingForm()),
    ])
    assert.deepEqual(sameResults.map((result) => result.status), ["SUCCESS", "SUCCESS"])
    assert.equal(same.bookingRows.length, 1)
    assert.equal(same.durable.quotaCharges, 1)
    assert.equal(same.durable.revalidations, 1)
    assert.equal(same.durable.pushes, 2)
    assert.equal(same.events.filter((event) => event === "group-create").length, 2)
    assert.equal(same.events.filter((event) => event === "transaction").length, 2)

    const changed = loadBookingCreateAction()
    const changedResults = await Promise.all([
      changed.requestBookingSequence({ status: "IDLE" }, bookingForm()),
      changed.requestBookingSequence({ status: "IDLE" }, bookingForm({ requestedPressureLevel: "4" })),
    ])
    assert.deepEqual(changedResults.map((result) => result.status).sort(), ["CONFLICT", "SUCCESS"])
    assert.equal(changed.bookingRows.length, 1)
    assert.equal(changed.durable.quotaCharges, 1)

    const unrelated = loadBookingCreateAction({ failLimiterUniqueWithoutWinner: true })
    assert.deepEqual(
      await unrelated.requestBookingSequence({ status: "IDLE" }, bookingForm()),
      publicBookingStateModule.publicBookingUnavailable(),
    )
    assert.equal(unrelated.bookingRows.length, 0)
    assert.equal(unrelated.durable.quotaCharges, 0)
    assert.equal(unrelated.events.filter((event) => event === "group-create").length, 0)
  })

  it("recovers an exact concurrent replay when the committed booking removes the second solver option", async () => {
    const action = loadBookingCreateAction({ dropSecondSolverOptionAfterCommit: true })
    const results = await Promise.all([
      action.requestBookingSequence({ status: "IDLE" }, bookingForm()),
      action.requestBookingSequence({ status: "IDLE" }, bookingForm()),
    ])
    assert.deepEqual(results.map((result) => result.status), ["SUCCESS", "SUCCESS"])
    assert.equal(action.bookingRows.length, 1)
    assert.deepEqual(action.durable, { calendarEvents: 2, appointments: 2, notifications: 2, pushes: 2, revalidations: 1, contactWrites: 1, quotaCharges: 1 })
    assert.equal(action.events.filter((event) => event === "solver").length, 1)
  })

  it("rolls back a failed transaction so the same request can retry without replaying downstream work", async () => {
    const action = loadBookingCreateAction({ failFirstTransaction: true })
    const first = await action.requestBookingSequence({ status: "IDLE" }, bookingForm())

    assert.deepEqual(first, publicBookingStateModule.publicBookingUnavailable())
    assert.equal(action.bookingRows.length, 0)
    assert.equal(action.durable.contactWrites, 0)
    assert.equal(action.durable.calendarEvents, 0)
    assert.equal(action.durable.pushes, 0)
    assert.equal(action.durable.revalidations, 0)
    assert.equal(action.durable.quotaCharges, 0)

    const second = await action.requestBookingSequence({ status: "IDLE" }, bookingForm())
    assert.equal(second.status, "SUCCESS")
    assert.equal(action.bookingRows.length, 1)
    assert.equal(action.bookingRows[0].id, publicBookingIdempotencyModule.publicBookingRequestOwner(bookingSelection()).id)
    assert.equal(action.durable.calendarEvents, 2)
    assert.equal(action.durable.pushes, 2)
    assert.equal(action.durable.revalidations, 1)
    assert.equal(action.durable.quotaCharges, 1)
  })

  it("rolls limiter persistence failures back with all booking work", async () => {
    const action = loadBookingCreateAction({ failLimiterPersistence: 2, limiterFailureCode: "P1001" })
    const errors = []
    const originalError = console.error
    console.error = (...args) => errors.push(args)

    try {
      assert.deepEqual(
        await action.requestBookingSequence({ status: "IDLE" }, bookingForm()),
        publicBookingStateModule.publicBookingUnavailable(),
      )
      assert.deepEqual(
        await action.requestBookingSequence({ status: "IDLE" }, bookingForm()),
        publicBookingStateModule.publicBookingUnavailable(),
      )
    } finally {
      console.error = originalError
    }
    assert.equal(action.durable.quotaCharges, 0)
    assert.equal(action.bookingRows.length, 0)
    assert.doesNotMatch(action.events.join(","), /solver|contact-|group-create|event-create|google-push|revalidate/)
    assert.deepEqual(errors, [[
      "Public booking action unavailable.",
      { operation: "BOOKING_CREATE", failureClass: "PERSISTENCE", code: "P1001" },
    ]])
    assert.doesNotMatch(JSON.stringify(errors), /injected|request|owner|guest|example|network-1/i)
  })

  it("classifies a known public policy rejection without logging request or error data", async () => {
    const action = loadBookingCreateAction({ allowGuestBooking: false })
    const errors = []
    const originalError = console.error
    console.error = (...args) => errors.push(args)

    try {
      assert.deepEqual(
        await action.requestBookingSequence({ status: "IDLE" }, bookingForm()),
        publicBookingStateModule.publicBookingUnavailable(),
      )
    } finally {
      console.error = originalError
    }

    assert.deepEqual(errors, [[
      "Public booking action unavailable.",
      { operation: "BOOKING_CREATE", failureClass: "POLICY", code: "unexpected_error" },
    ]])
    assert.doesNotMatch(JSON.stringify(errors), /sign in|practice-1|request|owner|guest|example|network-1/i)
  })

  it("retries the complete Serializable unit without double-charging quota or post-commit work", async () => {
    const action = loadBookingCreateAction({ retryFirstSerializableAttempt: true })

    assert.equal((await action.requestBookingSequence({ status: "IDLE" }, bookingForm())).status, "SUCCESS")
    assert.equal(action.events.filter((event) => event === "transaction").length, 2)
    assert.equal(action.limiterCalls.length, 2)
    assert.equal(action.durable.quotaCharges, 1)
    assert.equal(action.bookingRows.length, 1)
    assert.equal(action.durable.pushes, 2)
    assert.equal(action.durable.revalidations, 1)
  })

  it("recovers a post-commit ambiguous result without replaying provider or revalidation work", async () => {
    const action = loadBookingCreateAction({ failFirstRevalidation: true })
    const first = await action.requestBookingSequence({ status: "IDLE" }, bookingForm())

    assert.deepEqual(first, publicBookingStateModule.publicBookingUnavailable())
    assert.equal(action.bookingRows.length, 1)
    assert.equal(action.durable.calendarEvents, 2)
    assert.equal(action.durable.pushes, 2)
    assert.equal(action.durable.revalidations, 1)

    const second = await action.requestBookingSequence({ status: "IDLE" }, bookingForm())
    assert.equal(second.status, "SUCCESS")
    assert.equal(action.bookingRows.length, 1)
    assert.equal(action.durable.calendarEvents, 2)
    assert.equal(action.durable.pushes, 2)
    assert.equal(action.durable.revalidations, 1)
    assert.equal(action.events.filter((event) => event === "solver").length, 1)
  })
})
