import assert from "node:assert/strict"
import { readFile } from "node:fs/promises"
import { test } from "node:test"
import {
  clientBookingActions,
  createClientBookingToken,
  verifyClientBookingToken,
} from "../lib/client-booking-access.ts"
import { createCompiledModuleLoader, findElement } from "./helpers/compiled-module.mjs"

const startsAt = new Date("2027-01-02T16:00:00Z")
const occupiedFrom = new Date("2027-01-02T15:45:00Z")
const now = new Date("2027-01-01T16:00:00Z")
const slot = { startsAt, occupiedFrom, status: "CONFIRMED", clientConfirmed: false }
const booking = { id: "appointment-1", practiceId: "practice-1", practiceClientId: "client-1" }

async function loadClientBookings(prisma, overrides = {}) {
  const source = await readFile(new URL("../lib/client-bookings.ts", import.meta.url), "utf8")
  return createCompiledModuleLoader(import.meta.url)(source, "client-bookings.ts", {
    "server-only": {}, "@/lib/prisma": { prisma },
    "@/lib/appointment-progress": { appointmentProgress: () => null }, "@/lib/appointment-progress-write": {},
    "@/lib/booking-waitlist-sms": { hasWaitlistSmsDelivery: () => true },
    "@/lib/calendar-import-notices": {},
    "@/lib/mobile-practice-visits": { readMobileVisitAddress: () => null },
    "@/lib/fixed-practice-locations": { bookedFixedLocation: () => null },
    "@/lib/auth-env": {}, "@/lib/practitioner-calendar-lock": { lockPractitionerCalendar: async () => {} },
    "@/lib/booking-waitlist-openings": {
      captureWaitlistCancellationRelease: async () => [], queueWaitlistCancellationRelease: async () => null,
    },
    "@/lib/public-booking-url": { publicBookingPathForPractice: () => "/book/synthetic" },
    "@/lib/practice-payments/pilot-access": { appointmentPilotBookingAccess: async () => "public" },
    "@/lib/practice-payments/booking-prepayment.js": {},
    "@/lib/practice-payments/booking-card-reserve": { CARD_RESERVE_POLICY: "card-reserve-v1" },
    "@/app/calendar/actions/audit": { writeCalendarAuditAndNotifications: async () => {} },
    "./client-booking-access": { clientBookingActions, isClientBookingId: Boolean, PAST_VISIT_STATUSES: ["CONFIRMED", "COMPLETED"] },
    "@/lib/practice-payments/booking-credit-cancellation-write": {},
    "@/lib/practice-payments/booking-credits": { bookingCreditReceipt: () => ({}) },
    ...overrides,
  })
}

async function loadItineraryChange(tx, dependencies) {
  const source = await readFile(new URL("../lib/client-itinerary-change.ts", import.meta.url), "utf8")
  return createCompiledModuleLoader(import.meta.url)(source, "client-itinerary-change.ts", {
    "server-only": {}, "@/app/calendar/actions/availability": {}, "@/app/calendar/actions/audit": {},
    "@/app/calendar/actions/resource-allocation": {}, "@/lib/calendar-resource-allocation": {},
    "@/lib/booking-waitlist-openings": {}, "@/lib/practice-payments/square-booking-policy": {},
    "@/lib/practitioner-calendar-lock": { lockPractitionerCalendar: async () => {} },
    "@/lib/practice-appointment-ownership": {}, "@/lib/public-booking-picker": {},
    "@/lib/public-booking-sequences": {}, "@/lib/service-catalog": {},
    "@/lib/prisma": { prisma: { $transaction: async (work) => work(tx), serviceVariant: tx.serviceVariant } },
    ...dependencies,
  })
}

test("a guest capability grants access to one booking and expires at its deadline", () => {
  const secret = "synthetic-test-secret"
  const token = createClientBookingToken(booking, startsAt, secret)
  assert.equal(verifyClientBookingToken(token, booking, secret, now), true)
  assert.equal(verifyClientBookingToken(token, { ...booking, id: "appointment-2" }, secret, now), false)
  assert.equal(verifyClientBookingToken(token, { ...booking, practiceId: "practice-2" }, secret, now), false)
  assert.equal(verifyClientBookingToken(token, { ...booking, practiceClientId: "client-2" }, secret, now), false)
  assert.equal(verifyClientBookingToken(token + "x", booking, secret, now), false)
  assert.equal(verifyClientBookingToken(token, booking, secret, startsAt), false)
})

test("clients acknowledge approved visits and respect reserved time and accepted notice", () => {
  const acceptedCardDeadline = clientBookingActions([slot], { now, cancelHours: 24 })
  assert.equal(acceptedCardDeadline.canConfirm, true)
  assert.equal(acceptedCardDeadline.canCancel, true)
  assert.equal(acceptedCardDeadline.cancelBy.toISOString(), "2027-01-01T16:00:00.000Z")
  assert.equal(clientBookingActions([slot], { now: new Date(+now + 1), cancelHours: 24 }).canCancel, false)
  assert.equal(clientBookingActions([slot], { now: occupiedFrom, cancelHours: null }).canCancel, false)
  assert.equal(clientBookingActions([slot], { now: startsAt, cancelHours: null }).canConfirm, false)
  assert.equal(clientBookingActions([{ ...slot, status: "REQUESTED" }], { now, cancelHours: null }).canConfirm, false)
  assert.equal(clientBookingActions([{ ...slot, status: "REQUESTED" }], { now, cancelHours: null }).canCancel, true)
  assert.equal(clientBookingActions([{ ...slot, clientConfirmed: true }], { now, cancelHours: null }).canConfirm, false)
})

test("revoked card terms on one item leave a second item's notice in effect", () => {
  const secondSlot = { ...slot, startsAt: new Date("2027-01-02T17:00:00Z") }
  assert.equal(clientBookingActions([{ ...slot, cardNoticeApplies: false }, secondSlot], {
    now: new Date("2027-01-01T16:30:00Z"), cancelHours: 24,
  }).canCancel, true)
  const actions = clientBookingActions([{ ...slot, cardNoticeApplies: false }, secondSlot], {
    now: new Date("2027-01-01T17:00:01Z"), cancelHours: 24,
  })
  assert.equal(actions.cancelBy.toISOString(), "2027-01-01T17:00:00.000Z")
  assert.equal(actions.canCancel, false)
})

test("ordinary booking keeps the approved remainder exportable and cancels only its active reservation", async (t) => {
  const declinedStart = new Date("2027-01-02T14:00:00Z")
  const current = new Date("2027-01-02T15:00:00Z")
  t.mock.timers.enable({ apis: ["Date"], now: current })
  const group = { practiceId: "practice-1", practiceClientId: "client-1", status: "REQUESTED" }
  const practice = { id: "practice-1", slug: "synthetic", name: "Synthetic practice" }
  const client = { practiceId: practice.id, userId: "buyer" }
  const base = { bookingGroupId: "group", bookingGroup: group, practiceId: practice.id, practice, practiceClientId: "client-1",
    practiceClient: client, therapistId: "provider", departures: [], updatedAt: now, serviceType: { name: "Synthetic service" } }
  function item(id, status, startsAt, endsAt, bookingGroupOrder) {
    return { ...base, id, status, startsAt, endsAt, bookingGroupOrder, eventId: `event-${id}`,
      event: { kind: "APPOINTMENT", practiceId: practice.id, status, startsAt, endsAt, timezone: "UTC", blocksAvailability: true, updatedAt: now } }
  }
  const declined = item("declined", "CANCELLED", declinedStart, new Date(+declinedStart + 30 * 60_000), 1)
  const approved = item("approved", "CONFIRMED", occupiedFrom, startsAt, 0)
  const rows = [declined, approved]
  const writes = []
  const audit = []
  const tx = {
    $queryRaw: async () => [],
    appointment: { findFirst: async ({ where }) => rows.find(({ id }) => id === where.id && client.userId === where.practiceClient.userId),
      findMany: async () => rows,
      update: async ({ where, data }) => {
        writes.push(["appointment", where.id])
        Object.assign(rows.find(({ id }) => id === where.id), data)
      },
    },
    calendarEvent: { updateMany: async ({ where, data }) => {
      writes.push(["events", where.id.in])
      for (const row of rows.filter(({ eventId }) => where.id.in.includes(eventId))) Object.assign(row.event, data)
    } },
    calendarResourceBooking: { deleteMany: async ({ where }) => writes.push(["resources", where.eventId.in]) },
    bookingGroup: { update: async ({ data }) => Object.assign(group, data) },
    practiceMembership: { findMany: async () => [] },
  }
  const { bookingModel, readClientBookingCalendarAppointment, updateClientBooking } = await loadClientBookings({ $transaction: (work) => work(tx) }, {
    "@/lib/booking-waitlist-openings": {
      captureWaitlistCancellationRelease: async (_tx, eventIds) => { writes.push(["release", eventIds]); return eventIds },
      queueWaitlistCancellationRelease: async (_tx, eventIds) => eventIds[0],
    },
    "@/app/calendar/actions/audit": { writeCalendarAuditAndNotifications: async (_tx, value) => audit.push(value.eventId) },
  })
  const credential = { userId: "buyer", appointmentId: approved.id }
  const model = bookingModel(rows, current)
  assert.equal(model.canCancel, true)
  assert.equal(model.cancelBy, occupiedFrom.toISOString())
  assert.deepEqual(model.appointments.map(({ canAddToCalendar }) => canAddToCalendar), [false, true])
  assert.equal((await readClientBookingCalendarAppointment(tx, credential, approved.id)).id, approved.id)
  assert.equal(await readClientBookingCalendarAppointment(tx, credential, declined.id), null)
  assert.equal(await readClientBookingCalendarAppointment(tx, { ...credential, userId: "other" }, approved.id), null)

  for (const linked of [{ couplesBooking: true }, { successiveVisitOptionKey: "pair" }, { concurrentPackageOptionKey: "team" },
    { prepayment: { state: "AWAITING_APPROVAL" } }, { creditRedemption: {} }, { replacement: { bookingGroupId: "group" } }]) {
    Object.assign(group, linked)
    assert.equal(bookingModel(rows, current).canCancel, false)
    assert.equal(await readClientBookingCalendarAppointment(tx, credential, approved.id), null)
    for (const key of Object.keys(linked)) delete group[key]
  }
  declined.stripePayment = { paidAt: current, attempts: [] }
  assert.equal(bookingModel(rows, current).canCancel, false)
  assert.equal(await readClientBookingCalendarAppointment(tx, credential, approved.id), null)
  delete declined.stripePayment
  assert.equal((await updateClientBooking(credential, "stale", "cancel")).changed, false)
  assert.deepEqual(writes, [])
  const result = await updateClientBooking(credential, model.revision, "cancel")
  assert.equal(result.changed, true)
  assert.deepEqual(result.cancelledEventIds, [approved.eventId])
  assert.equal(result.waitlistReleaseEventId, approved.eventId)
  assert.deepEqual(writes, [["release", [approved.eventId]], ["events", [approved.eventId]],
    ["resources", [approved.eventId]], ["appointment", approved.id]])
  assert.deepEqual(audit, [approved.eventId])
  assert.equal(group.status, "CANCELLED")
  assert.equal(result.model.canCancel, false)
  assert.equal(await readClientBookingCalendarAppointment(tx, credential, approved.id), null)
})

test("My bookings lists a visit once and moves it to Recent only when all appointments end", async (t) => {
  const firstEnds = new Date("2027-01-02T16:30:00Z")
  const lastEnds = new Date("2027-01-02T17:00:00Z")
  t.mock.timers.enable({ apis: ["Date"], now: firstEnds })
  const practice = { id: "practice-1" }
  const first = { id: "first", bookingGroupId: "group", bookingGroupOrder: 0, endsAt: firstEnds, practice }
  const last = { id: "last", bookingGroupId: "group", bookingGroupOrder: 1, endsAt: lastEnds, practice }
  const standalone = { id: "standalone", bookingGroupId: null, endsAt: firstEnds, practice }
  const rows = [first, last, standalone]
  const { listClientBookings } = await loadClientBookings({ appointment: { findMany: async ({ where }) => {
    assert.deepEqual(where.practiceClient, { userId: "buyer" })
    const [single, group] = where.OR
    const matchesEnd = (row, endsAt) => !endsAt || (endsAt.gt ? row.endsAt > endsAt.gt : row.endsAt <= endsAt.lte)
    return rows.filter((row) => {
      if (!matchesEnd(row, where.endsAt)) return false
      if (row.bookingGroupId === null) return matchesEnd(row, single.endsAt)
      if (row.bookingGroupOrder !== group.bookingGroupOrder) return false
      const visits = group.bookingGroup?.appointments
      if (!visits) return true
      if (visits.some) return [first, last].some((item) => matchesEnd(item, visits.some.endsAt))
      return [first, last].every((item) => !matchesEnd(item, visits.none.endsAt))
    })
  } } })

  assert.deepEqual(await listClientBookings("buyer"), { upcoming: [first], recent: [standalone] })
  t.mock.timers.setTime(+lastEnds)
  assert.deepEqual(await listClientBookings("buyer"), { upcoming: [], recent: [first, standalone] })
})

test("an eligible waitlist replacement stays visible after a full page of mobile visits", async (t) => {
  t.mock.timers.enable({ apis: ["Date"], now })
  const scope = { practiceId: booking.practiceId, practiceClientId: booking.practiceClientId, userId: "buyer", startsAt: now }
  const eligible = {
    id: "office-visit", startsAt, status: "CONFIRMED", serviceName: "Office visit", departures: [],
    practice: { bookingPolicy: { enabled: true } }, event: { startsAt: occupiedFrom, status: "CONFIRMED", blocksAvailability: true, timezone: "UTC" },
  }
  const queries = []
  const { listWaitlistReplacementBookings } = await loadClientBookings({ appointment: { findMany: async ({ where, cursor, skip, take }) => {
    assert.deepEqual([where.practiceId, where.practiceClientId, where.practiceClient.userId], [scope.practiceId, scope.practiceClientId, scope.userId])
    queries.push({ cursor, skip })
    return cursor ? [eligible] : Array.from({ length: take }, (_, index) => ({ ...eligible, id: `mobile-${index}`, mobileVisitAddress: {} }))
  } } })
  assert.deepEqual(await listWaitlistReplacementBookings(scope), [{ id: "office-visit", name: "Office visit", startsAt, timeZone: "UTC" }])
  assert.deepEqual(queries, [{ cursor: undefined, skip: undefined }, { cursor: { id: "mobile-19" }, skip: 1 }])
})

test("a pending replacement preserves the newest consent and keeps a source that has started", async (t) => {
  t.mock.timers.enable({ apis: ["Date"], now })
  const practice = { id: booking.practiceId, bookingPolicy: { enabled: true } }
  const row = { ...booking, startsAt, endsAt: new Date(+startsAt + 30 * 60_000), practice, therapistId: "provider",
    practiceClient: { practiceId: practice.id, userId: "buyer" }, serviceName: "Service", status: "CONFIRMED", departures: [],
    event: { startsAt: occupiedFrom, endsAt: new Date(+startsAt + 30 * 60_000), status: "CONFIRMED", blocksAvailability: true, timezone: "UTC" },
  }
  const source = { ...row, eventId: "source-event", noticeChannel: "SMS", noticeSmsPhone: "+12025550101", noticePreferenceAt: now }
  const group = { practiceId: practice.id, practiceClientId: booking.practiceClientId, createdById: "buyer" }
  const replacement = { ...row, id: "replacement", eventId: "replacement-event", bookingGroupId: "pending", bookingGroupOrder: 0, bookingGroup: group,
    noticeChannel: "NONE", noticeSmsPhone: null, noticePreferenceAt: new Date(+now + 1000) }
  const updatedPreferences = []
  const eventUpdates = []
  const move = { originalAppointmentId: source.id, bookingGroup: group }
  const db = {
    $transaction: async (work) => work(db),
    $queryRaw: async () => [], appointment: {
      findFirst: async ({ where }) => where.id === source.id ? source : replacement,
      findMany: async () => [replacement],
      aggregate: async ({ where }) => {
        assert.deepEqual(where, { practiceId: booking.practiceId, practiceClientId: booking.practiceClientId })
        return { _max: { noticePreferenceAt: new Date(Math.max(+source.noticePreferenceAt, +replacement.noticePreferenceAt)) } }
      },
      update: async ({ where, data }) => {
        Object.assign(where.id === source.id ? source : replacement, data)
        updatedPreferences.push(data)
      },
      updateMany: async () => {},
    },
    bookingReplacement: { findUnique: async () => move }, calendarEvent: { updateMany: async ({ where }) => eventUpdates.push(where) },
    calendarResourceBooking: { deleteMany: async () => {} }, practiceMembership: { findMany: async () => [] },
  }
  const { confirmClientBookingReplacement, getBookingReplacementSource, setClientAppointmentNoticeChoice } = await loadClientBookings(db)
  const revision = async (appointmentId) => (await getBookingReplacementSource({ appointmentId, userId: "buyer" })).model.revision
  move.originalRevision = await revision(source.id)
  move.replacementRevision = await revision(replacement.id)

  assert.deepEqual(await confirmClientBookingReplacement(db, "pending"), [source.eventId])
  assert.deepEqual(updatedPreferences, [])
  Object.assign(source, { noticeChannel: "NONE", noticeSmsPhone: null, noticePreferenceAt: new Date(+now + 2000) })
  Object.assign(replacement, { noticeChannel: "SMS", noticeSmsPhone: "+12025550101" })
  assert.deepEqual(await confirmClientBookingReplacement(db, "pending"), [source.eventId])
  assert.deepEqual(updatedPreferences, [{ noticeChannel: "NONE", noticeSmsPhone: null, noticePreferenceAt: source.noticePreferenceAt }])

  // Two replacement writes can advance its generation in a single clock tick.
  // The chronologically later withdrawal on the source must still win.
  t.mock.timers.setTime(+now + 3000)
  const sms = { channel: "SMS", phone: "+12025550101" }
  for (const choice of [{ channel: "EMAIL", phone: null }, sms]) {
    assert.equal(await setClientAppointmentNoticeChoice({ userId: "buyer", appointmentId: replacement.id }, choice), true)
  }
  assert.equal(await setClientAppointmentNoticeChoice({ userId: "buyer", appointmentId: source.id }, { channel: "NONE", phone: null }), true)
  assert.ok(source.noticePreferenceAt > replacement.noticePreferenceAt)
  assert.deepEqual(await confirmClientBookingReplacement(db, "pending"), [source.eventId])
  assert.equal(replacement.noticeChannel, "NONE")
  assert.equal(replacement.noticeSmsPhone, null)

  assert.equal(await setClientAppointmentNoticeChoice({ userId: "buyer", appointmentId: replacement.id }, sms), true)
  assert.ok(replacement.noticePreferenceAt > source.noticePreferenceAt)
  assert.deepEqual(await confirmClientBookingReplacement(db, "pending"), [source.eventId])
  assert.equal(replacement.noticeChannel, "SMS")

  const earlierWrites = eventUpdates.length
  assert.equal(await confirmClientBookingReplacement(db, "pending", {
    authorizeSource: async () => t.mock.timers.setTime(+occupiedFrom),
  }), null)
  assert.equal(eventUpdates.length, earlierWrites)
})

test("an accepted itinerary replay returns the current visit events for Calendar synchronization", async () => {
  const rows = [
    { id: "first", eventId: "event-first", practiceId: "practice", therapistId: "provider", practice: { slug: "office" } },
    { id: "second", eventId: "event-second", practiceId: "practice", therapistId: "provider" },
  ]
  const model = { revision: "accepted" }
  const tx = {
    $queryRaw: async () => [], calendarAuditLog: { findFirst: async ({ where }) => {
      assert.equal(where.eventId, "event-first")
      assert.equal(where.actorUserId, "buyer")
      assert.deepEqual(where.metadata, { path: ["acceptedVersion"], equals: "accepted" })
      return { id: "existing-audit" }
    } },
  }
  const { changeClientItinerary } = await loadItineraryChange(tx, {
    "@/lib/client-bookings": { readBooking: async () => rows, bookingModel: () => model },
  })

  const result = await changeClientItinerary({ userId: "buyer", appointmentId: "first" }, { targetId: "first", version: "accepted" })
  assert.deepEqual(result, { model, eventIds: ["event-first", "event-second"], practiceSlug: "office", releaseId: null })
})

test("an itinerary leaves all reservations in place when the first occupied interval starts during validation", async (t) => {
  const deadline = new Date(+now + 1000)
  t.mock.timers.enable({ apis: ["Date"], now })
  const practice = { id: "practice", bookingPaymentMode: "PAY_AT_APPOINTMENT", bookingPolicy: { enabled: true, approvalMode: "AUTO_CONFIRM" } }
  const rows = [0, 1].map((index) => {
    const startsAt = new Date(+deadline + index * 30 * 60_000)
    const endsAt = new Date(+startsAt + 30 * 60_000)
    return {
      id: `appointment-${index}`, eventId: `event-${index}`, practiceId: practice.id, practice, practiceClientId: "client",
      therapistId: "provider", bookingGroupOrder: index, bookingGroupId: "group", serviceVariantId: `service-${index}`,
      bookingGroup: { successiveVisitOptionKey: "successive", status: "CONFIRMED" }, serviceName: "Service",
      originalMerchantPracticeId: practice.id, originalMerchantLabel: "Seller", bookingOwnership: "PRACTICE",
      startsAt, endsAt, updatedAt: now, status: "CONFIRMED", departures: [],
      event: { startsAt, endsAt, updatedAt: now, kind: "APPOINTMENT", status: "CONFIRMED", blocksAvailability: true,
        ownerUserId: "provider", practiceId: practice.id, timezone: "UTC", resourceBookings: [] },
    }
  })
  const variant = { id: "alternative", serviceType: {}, updatedAt: now }
  const items = rows.map((row) => ({ startsAt: row.startsAt.toISOString(), endsAt: row.endsAt.toISOString(),
    occupiedStartsAt: row.startsAt.toISOString(), occupiedEndsAt: row.endsAt.toISOString() }))
  const writeEvents = t.mock.fn(() => { throw new Error("An expired edit attempted a Calendar write") })
  const tx = {
    $queryRaw: async () => [], calendarAuditLog: { findFirst: async () => null },
    serviceVariant: { findFirst: async () => variant }, calendarEvent: { updateMany: writeEvents },
  }
  const bookingFunctions = await loadClientBookings({})
  const { reviewClientItineraryChange, changeClientItinerary } = await loadItineraryChange(tx, {
    "@/app/calendar/actions/availability": {
      assertNoCalendarEventConflict: async () => {}, assertNoResourceWindowConflict: async () => {}, assertProviderAvailability: async () => {},
      lockAppointmentSchedulingBusySources: async () => {}, lockAppointmentSchedulingRows: async () => {}, lockCalendarResourceRows: async () => {},
      sweepAppointmentSchedulingPrepayments: async () => {},
    },
    "@/app/calendar/actions/resource-allocation": { lockServiceResourceCatalog: async () => {} },
    "@/lib/calendar-resource-allocation": { serviceResourceWindowRequirements: () => [] },
    "@/lib/client-bookings": { ...bookingFunctions, readBooking: async () => rows },
    "@/lib/booking-waitlist-openings": { captureWaitlistCancellationRelease: async () => { t.mock.timers.setTime(+deadline); return [] } },
    "@/lib/practice-appointment-ownership": {
      appointmentMerchantReviewKey: () => "same-seller", snapshotAppointmentOwnership: async () => ({ bookingOwnership: "PRACTICE" }),
    },
    "@/lib/public-booking-picker": { sequenceOptionKey: () => "same-option" },
    "@/lib/public-booking-sequences": { publicBookingSequenceOptions: async () => ({ practice: { timezone: "UTC" }, options: [{ status: "CONFIRMED", items }] }) },
    "@/lib/service-catalog": { buildServiceSnapshot: () => ({}) },
  })
  const credential = { userId: "buyer", appointmentId: rows[0].id }
  const input = { targetId: rows[0].id, serviceVariantId: variant.id, revision: bookingFunctions.bookingRevision(rows) }
  const { version } = await reviewClientItineraryChange(credential, input)

  await assert.rejects(changeClientItinerary(credential, { ...input, version }), /current booking has been kept/)
  assert.equal(writeEvents.mock.callCount(), 0)
})

test("a direct My bookings link and the booking lists recover independently", async () => {
  const load = createCompiledModuleLoader(import.meta.url)
  const source = await readFile(new URL("../app/calendar/my-bookings/page.tsx", import.meta.url), "utf8")
  let listFails = true
  let detailsFail = false
  const { default: MyBookingsPage } = load(source, "my-bookings-page.tsx", {
    "@/components/ui/app-surface": { AppSurface: "app-surface" },
    "@/lib/rsc-session": { getCurrentRscSession: async () => ({ user: { id: "client-account" } }) },
    "@/lib/client-booking-access": {},
    "@/lib/client-bookings": {
      async listClientBookings(userId) {
        assert.equal(userId, "client-account")
        if (listFails) throw new Error("list failed")
        return { upcoming: [], recent: [] }
      },
      async getClientBooking(credential) {
        assert.deepEqual(credential, { userId: "client-account", appointmentId: booking.id })
        if (detailsFail) throw new Error("details failed")
        return booking
      },
    },
    "./client-booking-details": { ClientBookingDetails: "booking-details" },
    "./display": {},
  })
  const render = () => MyBookingsPage({ searchParams: Promise.resolve({ appointment: booking.id }) })
  const detailsOnly = await render()
  assert.equal(findElement(detailsOnly, ({ type }) => type === "booking-details")?.props.booking, booking)
  assert.ok(findElement(detailsOnly, ({ props }) => props.title === "Bookings are temporarily unavailable"))

  listFails = false
  detailsFail = true
  const listsOnly = await render()
  assert.ok(findElement(listsOnly, ({ props }) => props.title === "Upcoming bookings"))
  assert.ok(findElement(listsOnly, ({ props }) => props.title === "Recent bookings"))
  assert.ok(findElement(listsOnly, ({ props }) => props.title === "This booking is temporarily unavailable"))
})

test("returning to a guest link hides the past result before the current lookup effect", async () => {
  const storedStates = []
  const requests = []
  let stateIndex
  let effect
  let cleanup
  let unsubscribe
  const guestWindow = new EventTarget()
  guestWindow.location = { hash: "#first" }
  const previousWindow = globalThis.window
  globalThis.window = guestWindow
  try {
    const load = createCompiledModuleLoader(import.meta.url)
    const source = await readFile(new URL("../app/book/manage/guest/guest-booking.tsx", import.meta.url), "utf8")
    const { GuestBooking } = load(source, "guest-booking.tsx", {
      react: {
        useState(initial) {
          const index = stateIndex++
          if (!(index in storedStates)) storedStates[index] = typeof initial === "function" ? initial() : initial
          return [storedStates[index], (value) => { storedStates[index] = value }]
        },
        useSyncExternalStore(subscribe, snapshot) {
          unsubscribe ??= subscribe(snapshot)
          return snapshot()
        },
        useEffect(callback) { effect = callback },
      },
      "@/components/ui/app-surface": {},
      "@/components/ui/button": {},
      "./actions": {},
      "@/app/calendar/my-bookings/client-booking-details": { ClientBookingDetails: "booking-details" },
      "@/app/calendar/my-bookings/actions": {
        openGuestClientBooking: (token) => new Promise((resolve) => requests.push({ token, resolve })),
      },
    })
    const render = () => {
      stateIndex = 0
      return GuestBooking()
    }
    const navigate = (token) => {
      guestWindow.location.hash = `#${token}`
      guestWindow.dispatchEvent(Object.assign(new Event("hashchange"), {
        newURL: `https://booking.example/book/manage/guest#${token}`,
      }))
    }
    const finishEffects = () => {
      cleanup?.()
      cleanup = effect()
    }
    const details = (page) => findElement(page, ({ type }) => type === "booking-details")

    assert.equal(details(render()), null)
    finishEffects()
    assert.equal(requests[0].token, "first")
    requests[0].resolve({ id: "previous-details" })
    await Promise.resolve()
    assert.equal(details(render()).props.booking.id, "previous-details")

    navigate("second")
    assert.equal(details(render()), null)
    finishEffects()
    assert.equal(requests[1].token, "second")
    navigate("first")
    assert.equal(details(render()), null)
    finishEffects()
    assert.equal(requests[2].token, "first")

    requests[1].resolve({ id: "other-booking" })
    await Promise.resolve()
    assert.equal(details(render()), null)
    requests[2].resolve({ id: "current-details" })
    await Promise.resolve()
    assert.equal(details(render()).props.booking.id, "current-details")
  } finally {
    cleanup?.()
    unsubscribe?.()
    if (previousWindow === undefined) delete globalThis.window
    else globalThis.window = previousWindow
  }
})
