import * as mobilePracticeVisits from "../lib/mobile-practice-visits.ts"
import * as calendarPermissions from "../lib/calendar-location-permissions.js"
import * as fixedPracticeLocations from "../lib/fixed-practice-locations.ts"
import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import test from "node:test"
import * as stripeCheckout from "../lib/practice-payments/stripe-appointment-checkout.js"
import * as prepaymentPolicy from "../lib/practice-payments/booking-prepayment.js"
import * as calendarImportNotices from "../lib/calendar-import-notices.ts"
import * as clientBookingAccess from "../lib/client-booking-access.ts"
import * as publicBookingUrl from "../lib/public-booking-url.js"
import * as cardPolicy from "../lib/practice-payments/booking-card-reserve.js"
import * as bookingWaitlistResolution from "../lib/booking-waitlist-resolution.ts"
import { createAppointmentPilotModuleLoader, withAppointmentPilot } from "./helpers/appointment-pilot.mjs"

const { bookingPrepaymentCheckoutStartBy, bookingPrepaymentDeadline, bookingPrepaymentOutcome, canDispatchPrepayment, fullPrepaymentAmount } = prepaymentPolicy
const { appointmentCheckoutState, buildAppointmentCheckout } = stripeCheckout
const loadCompiled = createAppointmentPilotModuleLoader(import.meta.url)
const clientBookingSource = readFileSync(new URL("../lib/client-bookings.ts", import.meta.url), "utf8")
const serviceSource = readFileSync(new URL("../lib/practice-payments/booking-prepayment-service.ts", import.meta.url), "utf8")

function prepaymentServiceFixture({ dispatched = false, busy = false, paymentProvider = "STRIPE", stripe = { livemode: false }, square = null, policyVersion = prepaymentPolicy.FULL_PREPAYMENT_POLICY } = {}) {
  const hold = { bookingGroupId: "group", anchorAppointmentId: "anchor", state: "AWAITING_PAYMENT", itemCount: 1,
    expiresAt: new Date(Date.now() + 15 * 60_000), policyVersion, paymentProvider, livemode: false }
  const appointment = {
    id: "anchor", eventId: "event", status: "REQUESTED", practiceId: "team", therapistId: "provider",
    startsAt: new Date(Date.now() + 60 * 60_000), endsAt: new Date(Date.now() + 120 * 60_000),
    event: { status: "REQUESTED", blocksAvailability: true,
      startsAt: new Date(Date.now() + 45 * 60_000), endsAt: new Date(Date.now() + 150 * 60_000) }, departures: [], practiceClient: { userId: "buyer" },
  }
  const operations = []
  const tx = {
    async $queryRaw(strings) {
      operations.push((strings.sql ?? strings.join("")).includes('FROM "BookingPrepayment"') ? "lock-hold" : "lock-rows")
      return []
    },
    bookingPrepayment: {
      findMany: async ({ orderBy }) => {
        assert.deepEqual(orderBy, { bookingGroupId: "asc" })
        return [{ bookingGroupId: hold.bookingGroupId }]
      },
      findUnique: async () => hold,
      async findFirst({ where }) {
        operations.push("check-dispatch")
        const [deadline, early] = where.OR[0].OR
        const proof = early.anchorAppointment.OR[1].stripePayment.attempts.none.OR
        assert.deepEqual(proof, [{ dispatchStartedAt: { not: null } }, { sessionId: { not: null } }])
        return hold.expiresAt <= deadline.expiresAt.lte
          || (hold.expiresAt <= early.expiresAt.lte && !dispatched) ? hold : null
      },
      update: async ({ data }) => Object.assign(hold, data),
    },
    appointment: { findUnique: async () => null, findMany: async () => [appointment], updateMany: async ({ data }) => Object.assign(appointment, data) },
    calendarEvent: { updateMany: async ({ data }) => Object.assign(appointment.event, data) },
    calendarResourceBooking: { deleteMany: async () => operations.push("release-resources") },
    bookingGroup: { update: async () => {} },
    bookingCreditRedemption: { updateManyAndReturn: async () => [] },
    bookingReplacement: { findUnique: async () => null },
    practiceMembership: { findMany: async () => [] },
    practiceStripeMerchant: { findFirst: async () => null },
    externalCalendarBusyBlock: { findFirst: async ({ where }) => {
      assert.deepEqual(where.OR[0], {
        ownerUserId: appointment.therapistId, startsAt: appointment.event.startsAt, endsAt: appointment.event.endsAt,
      })
      return busy ? { id: "busy" } : null
    } },
  }
  const clientBookings = loadCompiled(clientBookingSource, "lib/client-bookings.ts", {
    "@/lib/practice-payments/booking-credits": {},
    "server-only": {},
    "@/lib/prisma": { prisma: tx },
    "@/lib/calendar-import-notices": calendarImportNotices,
    "@/lib/appointment-progress": {},
    "@/lib/appointment-progress-write": {},
    "@/lib/fixed-practice-locations": fixedPracticeLocations,
    "@/lib/mobile-practice-visits": mobilePracticeVisits,
    "@/lib/auth-env": {},
    "@/lib/booking-waitlist-openings": {
      captureWaitlistCancellationRelease: async () => [],
      queueWaitlistCancellationRelease: async () => null,
    },
    "@/lib/practitioner-calendar-lock": {},
    "@/lib/public-booking-url": publicBookingUrl,
    "@/lib/practice-payments/booking-card-reserve": cardPolicy,
    "@/app/calendar/actions/audit": { writeCalendarAuditAndNotifications: async () => {} },
    "./client-booking-access": clientBookingAccess,
  })
  const actions = loadCompiled(serviceSource, "lib/practice-payments/booking-prepayment-service.ts", {
    "server-only": {},
    "@/lib/prisma": { prisma: {} },
    "@/lib/booking-waitlist-resolution": bookingWaitlistResolution,
    "@/lib/client-bookings": clientBookings,
    "@/app/calendar/actions/audit": { writeCalendarAuditAndNotifications: async () => {} },
    "@/lib/calendar-sync-conflicts": { externalBusyBlocksWhere: (slot) => slot },
    "./booking-prepayment": prepaymentPolicy,
    "./booking-card-reserve": cardPolicy,
    "./square-appointment-provider": { squareConfig: () => square },
    "./stripe-appointment-provider": { appointmentStripeCreationConfig: () => stripe },
  })
  return { actions, clientBookings, appointment, hold, operations, tx }
}

test("public Stripe policies require consistent routes throughout the practice", async () => {
  const { actions, tx } = prepaymentServiceFixture()
  const seller = {
    practiceId: "team", accountId: "acct_test", collectionEnabled: true, livemode: true,
    sellerIdentityKey: "confirmed-seller", sellerConfirmedById: "owner", practice: { memberships: [{ userId: "owner" }] },
  }
  const practice = {
    stripeMerchant: seller, squareMerchant: { useForNewAppointments: false },
    memberships: [{ practitionerMerchant: null }, { practitionerMerchant: seller }],
  }
  tx.practice = { findUnique: async () => practice }
  const available = (publicStripe = true) => actions.stripeBookingDepositAvailable(tx, "team", true, publicStripe)
  assert.equal(await available(), true)
  practice.squareMerchant.useForNewAppointments = true
  assert.equal(await available(), false)
  assert.equal(await available(false), true)
  practice.squareMerchant.useForNewAppointments = false
  practice.memberships[1] = { practitionerSquareMerchantId: "square-route" }
  assert.equal(await available(), false)
  assert.equal(await available(false), true)
  practice.memberships[1] = { practitionerMerchant: { ...seller, practiceId: "another-practice" } }
  assert.equal(await available(), false)
  assert.equal(await available(false), true)
})

test("a failed mixed payment releases the gift once, while a confirmed charge commits it once", async () => {
  for (const outcome of ["FAILED", "PAID"]) {
    const { actions, appointment, hold, tx } = prepaymentServiceFixture()
    let giftState = "RESERVED"
    let availableCents = 0
    tx.bookingCreditRedemption.updateManyAndReturn = async ({ where, data }) => {
      assert.equal(where.bookingGroupId, hold.bookingGroupId)
      if (giftState !== where.giftState) return []
      giftState = data.giftState
      return [{ creditId: "gift", amountCents: 5500 }]
    }
    tx.bookingCredit = { update: async ({ where, data }) => {
      assert.equal(where.id, "gift")
      availableCents += data.remainingCents.increment
    } }

    await actions.settleBookingPrepayment(tx, hold, outcome)
    await actions.settleBookingPrepayment(tx, hold, outcome)
    assert.equal(appointment.status, outcome === "PAID" ? "CONFIRMED" : "CANCELLED")
    assert.equal(giftState, outcome === "PAID" ? "APPLIED" : "RELEASED")
    assert.equal(availableCents, outcome === "PAID" ? 0 : 5500)

    if (outcome === "FAILED") {
      await actions.settleBookingPrepayment(tx, hold, "PAID")
      assert.equal(hold.state, "PAID_REVIEW")
      assert.equal(availableCents, 5500)
    }
  }
})

test("a replacement only releases the original after verified payment confirms the new booking", async (t) => {
  const now = new Date("2026-11-30T12:00:00Z")
  t.mock.timers.enable({ apis: ["Date"], now })
  for (const outcome of ["FAILED", "PAID", "PAID_AFTER_ORIGINAL_CHANGED", "PAID_AFTER_PROPOSAL_CHANGED",
    "PAID_AFTER_SOURCE_LOCK_DEADLINE", "CARD_SAVED_AFTER_SOURCE_LOCK_DEADLINE"]) {
    t.mock.timers.setTime(+now)
    const cardReserve = outcome === "CARD_SAVED_AFTER_SOURCE_LOCK_DEADLINE"
    const { actions, clientBookings, appointment, hold, tx } = prepaymentServiceFixture(cardReserve
      ? { policyVersion: cardPolicy.CARD_RESERVE_POLICY } : {})
    const practiceClientId = "existing-client"
    const original = {
      ...appointment, id: "original", eventId: "original-event", practiceClientId, status: "CONFIRMED",
      updatedAt: new Date(), serviceCancellationPolicy: "Original accepted terms",
      event: { ...appointment.event, status: "CONFIRMED", timezone: "UTC", updatedAt: new Date() },
      practice: { id: "team", name: "Practice", slug: "practice", bookingPolicy: { enabled: true } },
      practiceClient: { userId: "buyer", practiceId: "team" },
      serviceName: "Massage",
    }
    tx.appointment.findFirst = async ({ where }) => where.id === original.id ? original : null
    tx.calendarEvent.updateMany = async ({ where, data }) => {
      for (const row of [original, appointment].filter((item) => where.id.in.includes(item.eventId))) {
        Object.assign(row.event, data)
      }
    }
    tx.appointment.updateMany = async ({ where, data }) => {
      for (const row of [original, appointment].filter((item) => where.id?.in.includes(item.id) || where.eventId?.in.includes(item.eventId))) {
        Object.assign(row, data)
      }
    }
    const credential = { userId: "buyer", appointmentId: original.id }
    const source = await clientBookings.getBookingReplacementSource(credential)
    let move
    tx.bookingReplacement.findFirst = async () => null
    tx.bookingReplacement.create = async ({ data }) => { move = data }
    assert.equal(await clientBookings.createClientBookingReplacement(tx, hold.bookingGroupId, {
      originalAppointmentId: source.originalAppointmentId, originalRevision: source.model.revision, practiceId: "team", practiceClientId,
    }), true)
    tx.bookingReplacement.findUnique = async () => ({
      ...move, bookingGroup: { practiceId: "team", practiceClientId, createdById: "buyer" },
    })

    if (outcome === "PAID_AFTER_PROPOSAL_CHANGED") appointment.startsAt = new Date(+appointment.startsAt + 15 * 60_000)
    if (outcome === "PAID_AFTER_ORIGINAL_CHANGED") original.event.startsAt = new Date(+original.event.startsAt + 15 * 60_000)
    if (outcome.endsWith("AFTER_SOURCE_LOCK_DEADLINE")) {
      const query = tx.$queryRaw.bind(tx)
      tx.$queryRaw = async (strings, ...values) => {
        const result = await query(strings, ...values)
        if ((strings.sql ?? strings.join("")).includes('FROM "PracticeClient"')) {
          assert.ok(new Date() < hold.expiresAt, outcome)
          t.mock.timers.setTime(+hold.expiresAt)
        }
        return result
      }
    }
    const changedEvents = cardReserve ? await actions.settleBookingCardReserve(tx, hold, "SAVED")
      : await actions.settleBookingPrepayment(tx, hold, outcome === "FAILED" ? "FAILED" : "PAID")
    const booking = await clientBookings.getClientBooking(credential)
    assert.equal(booking.appointments[0].cancellationPolicy, "Original accepted terms")
    assert.equal(booking.appointments[0].status, outcome === "PAID" ? "CANCELLED" : "CONFIRMED", outcome)
    assert.equal(appointment.status, outcome === "PAID" ? "CONFIRMED" : "CANCELLED")
    assert.equal(hold.state, outcome === "PAID" ? "CONFIRMED" : outcome === "FAILED" || cardReserve ? "RELEASED" : "PAID_REVIEW")
    assert.deepEqual(changedEvents, outcome === "PAID" ? ["event", "original-event"] : [])
    if (outcome === "PAID") assert.deepEqual(await actions.settleBookingPrepayment(tx, hold, "PAID"), [])
  }
})

test("matching exact and category waitlist entries close after verified payment and stay open on release", async () => {
  for (const outcome of ["PAID", "FAILED"]) {
    const { actions, appointment, hold, tx } = prepaymentServiceFixture()
    Object.assign(appointment, {
      practiceClientId: "client", bookingGroupId: hold.bookingGroupId, source: "CLIENT_REQUEST",
      serviceVariantId: "massage", serviceItems: [{ serviceVariantId: "massage" }], serviceType: { categoryId: "bodywork" },
      practice: { id: appointment.practiceId, publicLocationLabel: null },
    })
    tx.appointment.findUnique = async () => appointment
    tx.bookingGroup.findUnique = async () => ({
      practiceId: appointment.practiceId, practiceClientId: "client", createdById: "buyer",
      verifiedGuestWaitlistEntryIds: [], waitlistOpeningClaim: null, appointments: [appointment],
    })
    let status = "OPEN"
    let readScope
    tx.bookingWaitlistEntry = {
      findMany: async ({ where }) => {
        readScope = where
        assert.equal(where.practiceId, appointment.practiceId)
        assert.equal(where.practiceClientId, "client")
        const [active, services, owner] = where.AND
        assert.equal(active.status, "OPEN")
        const [withoutExpiry, withExpiry] = active.OR
        assert.deepEqual(withoutExpiry, { expiresAt: null })
        assert.ok(withExpiry.expiresAt.gt instanceof Date)
        assert.deepEqual(services.OR, [{ primaryServiceVariantId: "massage" }, { requestedCategoryId: "bodywork" }])
        assert.deepEqual(owner, { createdById: "buyer", practiceClient: { userId: "buyer" } })
        return ["waiting-client", "waiting-category"].map((id) => ({ id, addOnServiceVariantIds: [], requestWindows: null }))
      },
      updateMany: async ({ where, data }) => {
        assert.deepEqual(where.AND[0], readScope)
        assert.deepEqual(where.AND[1].id.in, ["waiting-client", "waiting-category"])
        status = data.status
        return { count: 1 }
      },
    }

    await actions.settleBookingPrepayment(tx, hold, outcome)
    assert.equal(status, outcome === "PAID" ? "BOOKED" : "OPEN")
  }
})

test("card setup success cannot bypass manual approval or revive a released slot", async () => {
  const card = prepaymentServiceFixture({ policyVersion: cardPolicy.CARD_RESERVE_POLICY })
  card.hold.state = "AWAITING_APPROVAL"
  assert.deepEqual(await card.actions.settleBookingCardReserve(card.tx, card.hold, "SAVED"), [])
  assert.equal(card.appointment.status, "REQUESTED")

  card.hold.state = "AWAITING_PAYMENT"
  assert.deepEqual(await card.actions.settleBookingCardReserve(card.tx, card.hold, "SAVED"), ["event"])
  assert.equal(card.appointment.status, "CONFIRMED")
  assert.deepEqual(await card.actions.settleBookingCardReserve(card.tx, card.hold, "SAVED"), [])

  const late = prepaymentServiceFixture({ policyVersion: cardPolicy.CARD_RESERVE_POLICY })
  late.hold.expiresAt = new Date(0)
  assert.deepEqual(await late.actions.settleBookingCardReserve(late.tx, late.hold, "SAVED"), [])
  assert.equal(late.hold.state, "RELEASED")
  assert.equal(late.appointment.status, "CANCELLED")
  assert.ok(late.operations.includes("release-resources"))
})

test("the write sweep releases only a hold still undispatched after taking its lock", async () => {
  const unopened = prepaymentServiceFixture()
  await unopened.actions.sweepExpiredBookingPrepayments(unopened.tx)
  assert.deepEqual(unopened.operations.slice(0, 2), ["lock-hold", "check-dispatch"])
  assert.equal(unopened.hold.state, "RELEASED")
  assert.equal(unopened.appointment.status, "CANCELLED")
  assert.ok(unopened.operations.includes("release-resources"))

  const uncertain = prepaymentServiceFixture({ dispatched: true })
  await uncertain.actions.sweepExpiredBookingPrepayments(uncertain.tx)
  assert.deepEqual(uncertain.operations, ["lock-hold", "check-dispatch"])
  assert.equal(uncertain.hold.state, "AWAITING_PAYMENT")
  assert.equal(uncertain.appointment.status, "REQUESTED")
  uncertain.hold.expiresAt = new Date(0)
  await uncertain.actions.sweepExpiredBookingPrepayments(uncertain.tx)
  assert.equal(uncertain.hold.state, "RELEASED")
})

test("concurrent sweeps release a mixed gift once when approval can no longer open checkout", async (t) => {
  const now = Date.parse("2026-12-04T14:00:00Z")
  t.mock.timers.enable({ apis: ["Date"], now })
  const { actions, appointment, hold, operations, tx } = prepaymentServiceFixture()
  hold.state = "AWAITING_APPROVAL"
  hold.expiresAt = null
  appointment.event.startsAt = new Date(now + 35 * 60_000)
  let giftState = "RESERVED"
  let returnedCents = 0
  let snapshots = 0
  let nextLock = Promise.resolve()

  const expiredApproval = (filter) => {
    const approval = filter.OR.find(({ state }) => state === "AWAITING_APPROVAL")
    if (!approval) return false
    const cutoff = approval.anchorAppointment.event.startsAt.lt
    assert.equal(+prepaymentPolicy.bookingPrepaymentClaimCutoff(cutoff), +filter.OR[0].OR[0].expiresAt.lte)
    return hold.state === approval.state && hold.policyVersion === approval.policyVersion
      && giftState === approval.bookingGroup.creditRedemption.giftState && appointment.event.startsAt < cutoff
  }
  tx.bookingPrepayment.findMany = async ({ where }) => {
    if (!expiredApproval(where.AND[1])) return []
    snapshots++
    return [{ bookingGroupId: hold.bookingGroupId }]
  }
  tx.bookingPrepayment.findFirst = async ({ where }) => expiredApproval(where) ? hold : null
  tx.bookingCreditRedemption.updateManyAndReturn = async ({ where, data }) => {
    assert.equal(where.bookingGroupId, hold.bookingGroupId)
    if (where.giftState !== giftState) return []
    giftState = data.giftState
    return [{ creditId: "gift", amountCents: 5500 }]
  }
  tx.bookingCredit = { update: async ({ where, data }) => {
    assert.equal(where.id, "gift")
    returnedCents += data.remainingCents.increment
  } }

  // Both transactions can see the same candidate before PostgreSQL grants either row lock.
  async function sweep() {
    let releaseLock
    try {
      await actions.sweepExpiredBookingPrepayments({ ...tx, async $queryRaw(strings) {
        const result = await tx.$queryRaw(strings)
        if ((strings.sql ?? strings.join("")).includes('FROM "BookingPrepayment"')) {
          const previousLock = nextLock
          nextLock = new Promise((resolve) => { releaseLock = resolve })
          await previousLock
        }
        return result
      } })
    } finally {
      releaseLock?.()
    }
  }

  giftState = "APPLIED"
  await sweep()
  giftState = null
  await sweep()
  giftState = "RESERVED"
  appointment.event.startsAt = new Date(now + 37 * 60_000)
  await sweep()
  assert.equal(snapshots, 0)
  assert.equal(hold.state, "AWAITING_APPROVAL")
  assert.equal(returnedCents, 0)

  appointment.event.startsAt = new Date(now + 35 * 60_000)
  await Promise.all([sweep(), sweep()])
  assert.equal(snapshots, 2)
  assert.equal(hold.state, "RELEASED")
  assert.equal(appointment.status, "CANCELLED")
  assert.equal(giftState, "RELEASED")
  assert.equal(returnedCents, 5500)
  await sweep()
  assert.equal(operations.filter((action) => action === "release-resources").length, 1)
  assert.equal(returnedCents, 5500)
})

test("a locally synced busy block prevents opening or confirming a prepayment hold", async () => {
  const manual = prepaymentServiceFixture({ busy: true })
  manual.hold.state = "AWAITING_APPROVAL"
  await assert.rejects(manual.actions.reviewBookingPrepayment(manual.tx, "group", "team", "owner", "OWNER", true), /busy/)
  assert.equal(manual.hold.state, "AWAITING_APPROVAL")

  const paid = prepaymentServiceFixture({ busy: true })
  assert.deepEqual(await paid.actions.settleBookingPrepayment(paid.tx, paid.hold, "PAID"), [])
  assert.equal(paid.hold.state, "PAID_REVIEW")
  assert.equal(paid.appointment.status, "CANCELLED")
})

test("manual approval checks the frozen provider and payment policy, and declining still releases the hold", async () => {
  const key = "ATMO_BOOKING_PREPAYMENT_HOLD_MINUTES"
  const previous = process.env[key]
  process.env[key] = "45"
  try {
    for (const policyVersion of [prepaymentPolicy.FULL_PREPAYMENT_POLICY, cardPolicy.CARD_RESERVE_POLICY]) {
      const fixture = prepaymentServiceFixture({ paymentProvider: "SQUARE", stripe: null, policyVersion,
        square: { enabled: true, mode: "sandbox", cardReserveEnabled: true } })
      fixture.hold.state = "AWAITING_APPROVAL"
      await fixture.actions.reviewBookingPrepayment(fixture.tx, "group", "team", "owner", "OWNER", true)
      assert.equal(fixture.hold.state, "AWAITING_PAYMENT")
      assert.equal(fixture.appointment.status, "REQUESTED")
    }
    for (const options of [
      { paymentProvider: "SQUARE", square: null },
      { paymentProvider: "SQUARE", square: { enabled: true, mode: "production" } },
      { paymentProvider: "SQUARE", policyVersion: cardPolicy.CARD_RESERVE_POLICY,
        square: { enabled: true, mode: "sandbox", cardReserveEnabled: false } },
      { paymentProvider: "STRIPE", stripe: null, square: { enabled: true, mode: "sandbox" } },
    ]) {
      const fixture = prepaymentServiceFixture(options)
      fixture.hold.state = "AWAITING_APPROVAL"
      await assert.rejects(fixture.actions.reviewBookingPrepayment(fixture.tx, "group", "team", "owner", "OWNER", true),
        /Online payment setup is unavailable/)
      assert.equal(fixture.hold.state, "AWAITING_APPROVAL")
      await fixture.actions.reviewBookingPrepayment(fixture.tx, "group", "team", "owner", "OWNER", false)
      assert.equal(fixture.hold.state, "RELEASED")
    }
  } finally {
    if (previous === undefined) delete process.env[key]
    else process.env[key] = previous
  }
})

test("settlement sends a receipt to review when time elapses during the local busy lookup", async (t) => {
  const now = new Date("2026-11-30T12:00:00Z")
  t.mock.timers.enable({ apis: ["Date"], now })
  for (const deadline of ["hold", "appointment"]) {
    t.mock.timers.setTime(now.getTime())
    const paid = prepaymentServiceFixture()
    const cutoff = new Date(now.getTime() + 1_000)
    if (deadline === "hold") paid.hold.expiresAt = cutoff
    else paid.appointment.event.startsAt = cutoff
    paid.tx.externalCalendarBusyBlock.findFirst = async () => {
      await Promise.resolve()
      t.mock.timers.setTime(cutoff.getTime())
      return null
    }

    assert.deepEqual(await paid.actions.settleBookingPrepayment(paid.tx, paid.hold, "PAID"), [], deadline)
    assert.equal(paid.hold.state, "PAID_REVIEW", deadline)
    assert.equal(paid.appointment.status, "CANCELLED", deadline)
  }
})

test("a prepayment hold needs explicit duration and enough Stripe checkout time before the visit", () => {
  const now = new Date("2026-11-30T12:00:00.000Z")
  const visit = new Date("2026-11-30T13:00:00.000Z")
  assert.equal(bookingPrepaymentDeadline(undefined, visit, now), null)
  assert.equal(bookingPrepaymentDeadline("35", visit, now), null)
  assert.equal(bookingPrepaymentDeadline("1441", visit, now), null)
  assert.equal(bookingPrepaymentDeadline("45", visit, now)?.toISOString(), "2026-11-30T12:45:00.000Z")
  assert.equal(bookingPrepaymentDeadline("90", visit, now)?.toISOString(), "2026-11-30T13:00:00.000Z")
  assert.equal(bookingPrepaymentDeadline("45", new Date("2026-11-30T12:31:00.000Z"), now), null)
})

test("a new Checkout has a cutoff before the final booking hold deadline", () => {
  const expiresAt = new Date("2026-11-30T13:00:00.000Z")
  const startBy = bookingPrepaymentCheckoutStartBy(expiresAt)
  assert.equal(startBy.toISOString(), "2026-11-30T12:29:00.000Z")
  assert.equal(canDispatchPrepayment(expiresAt, new Date("2026-11-30T12:28:59.999Z")), true)
  assert.equal(canDispatchPrepayment(expiresAt, startBy), false)
})

test("a same-merchant sequence pays the full recorded total and mixed business terms cannot charge", () => {
  const first = { amountCents: 7500, currency: "usd", merchantRef: "synthetic-one" }
  const second = { amountCents: 2500, currency: "USD", merchantRef: "synthetic-one" }
  assert.equal(fullPrepaymentAmount([first, second]), 10000)
  assert.equal(fullPrepaymentAmount([first, { ...second, merchantRef: "synthetic-two" }]), null)
  assert.equal(fullPrepaymentAmount([first, { ...second, amountCents: null }]), null)
})

test("one verified Stripe payment confirms both held services for the original merchant", async (t) => {
  const now = new Date("2026-11-30T12:00:00.000Z")
  t.mock.timers.enable({ apis: ["Date"], now })
  const { actions, appointment, hold, tx } = prepaymentServiceFixture()
  Object.assign(hold, { itemCount: 2, amountCents: 10000, merchantAccountId: "acct_original",
    expiresAt: new Date("2026-11-30T12:45:00.000Z") })
  const companion = { ...appointment, id: "companion", eventId: "second-event", event: { ...appointment.event },
    startsAt: appointment.endsAt, endsAt: new Date("2026-11-30T14:15:00.000Z") }
  const rows = [appointment, companion]
  tx.appointment.findMany = async () => rows
  tx.appointment.updateMany = async ({ where, data }) => {
    for (const row of rows.filter(({ id }) => where.id.in.includes(id))) Object.assign(row, data)
  }
  tx.calendarEvent.updateMany = async ({ where, data }) => {
    for (const row of rows.filter(({ eventId }) => where.id.in.includes(eventId))) Object.assign(row.event, data)
  }
  const scope = {
    id: "b1996376-c9f6-4976-aa02-65fd172f9718", merchantAccountId: hold.merchantAccountId,
    amountCents: hold.amountCents, currency: "usd", livemode: false, bookingExpiresAt: hold.expiresAt,
  }
  const checkout = buildAppointmentCheckout(scope, "https://synthetic.example/calendar/appointment-payments", true)
  assert.equal(checkout.options.stripeAccount, "acct_original")
  assert.equal(checkout.params.line_items.length, 1)
  assert.equal(checkout.params.line_items[0].price_data.unit_amount, 10000)
  const receipt = appointmentCheckoutState(scope, {
    id: "cs_test_sequence", expires_at: 1796042700, mode: "payment", livemode: false,
    status: "complete", payment_status: "paid", amount_total: 10000, currency: "usd", client_reference_id: scope.id,
    metadata: { purpose: "appointment_v1", attempt_ref: scope.id },
    payment_intent: { id: "pi_sequence", status: "succeeded", amount_received: 10000, currency: "usd", livemode: false },
  })
  assert.deepEqual(receipt, { state: "PAID", paymentIntentId: "pi_sequence" })
  assert.deepEqual(await actions.settleBookingPrepayment(tx, hold, receipt.state), ["event", "second-event"])
  assert.equal(hold.state, "CONFIRMED")
  assert.ok(rows.every((row) => row.status === "CONFIRMED" && row.event.status === "CONFIRMED"))
  assert.deepEqual(await actions.settleBookingPrepayment(tx, hold, receipt.state), [])
})

test("only verified payment before a still-active deadline confirms, and late funds go to review", () => {
  const deadline = new Date("2026-11-30T13:00:00.000Z")
  const before = new Date("2026-11-30T12:59:59.000Z")
  assert.equal(bookingPrepaymentOutcome("AWAITING_PAYMENT", deadline, "PAID", before), "CONFIRMED")
  assert.equal(bookingPrepaymentOutcome("AWAITING_PAYMENT", deadline, "PENDING", before), "AWAITING_PAYMENT")
  assert.equal(bookingPrepaymentOutcome("AWAITING_PAYMENT", deadline, "FAILED", before), "RELEASED")
  assert.equal(bookingPrepaymentOutcome("AWAITING_PAYMENT", deadline, "EXPIRED", before), "RELEASED")
  assert.equal(bookingPrepaymentOutcome("AWAITING_PAYMENT", deadline, "PENDING", deadline), "RELEASED")
  assert.equal(bookingPrepaymentOutcome("AWAITING_PAYMENT", deadline, "PAID", deadline), "PAID_REVIEW")
  assert.equal(bookingPrepaymentOutcome("RELEASED", deadline, "PAID", before), "PAID_REVIEW")
  assert.equal(bookingPrepaymentOutcome("AWAITING_APPROVAL", null, "PENDING", before), "AWAITING_APPROVAL")
  assert.equal(bookingPrepaymentOutcome("CONFIRMED", deadline, "EXPIRED", before), "CONFIRMED")
})

test("a delayed Stripe payment stays with the original merchant after another buyer reuses the released slot", async (t) => {
  const deadline = new Date("2026-11-30T13:00:00Z")
  t.mock.timers.enable({ apis: ["Date"], now: new Date("2026-11-30T12:59:59Z") })
  const { actions, appointment, hold, tx } = prepaymentServiceFixture({ dispatched: true })
  Object.assign(hold, { expiresAt: deadline, merchantRef: "merchant_original", merchantAccountId: "acct_original", amountCents: 150 })
  appointment.startsAt = new Date("2026-11-30T14:00:00Z")
  appointment.endsAt = new Date("2026-11-30T14:30:00Z")

  const receipts = [{ appointmentId: appointment.id, merchantAccountId: "acct_original", livemode: false,
    currency: "usd", amountCents: 150, paidAt: null, paymentIntentId: null }]
  const attempt = { id: "b1996376-c9f6-4976-aa02-65fd172f9718", appointmentId: appointment.id, bookingExpiresAt: deadline,
    sessionId: "cs_test_original", state: "PENDING", dispatchStartedAt: new Date(), payment: receipts[0],
    sellerName: "Original seller", statementDescriptor: "ORIGINAL SELLER" }
  const paidWrites = []
  tx.$transaction = (run) => run(tx)
  tx.appointmentStripeCheckoutAttempt = {
    findUnique: async () => attempt, findUniqueOrThrow: async () => attempt,
    update: async ({ data }) => Object.assign(attempt, data),
  }
  tx.appointmentStripePayment = { update: async ({ where, data }) => {
    const receipt = receipts.find(({ appointmentId }) => appointmentId === where.appointmentId)
    paidWrites.push(Object.assign(receipt, data))
  } }
  const stripeService = "../lib/practice-payments/appointment-stripe-service.ts"
  const { reconcileAppointmentCheckout } = loadCompiled(readFileSync(new URL(stripeService, import.meta.url), "utf8"), stripeService, {
    "server-only": {}, "@/lib/calendar-location-permissions": calendarPermissions, "@/lib/prisma": { prisma: tx },
    "@/lib/calendar-sync-service": { pushCalendarEventToGoogleBestEffort: async () => assert.fail("released booking cannot sync a confirmation") },
    "./booking-prepayment": prepaymentPolicy, "./booking-prepayment-service": actions, "./booking-card-reserve": cardPolicy,
    "./stripe-appointment-checkout": stripeCheckout, "./stripe-appointment-provider": {},
  })
  let session = { id: attempt.sessionId, expires_at: 1796043600, mode: "payment", livemode: false,
    client_reference_id: attempt.id, metadata: { purpose: "appointment_v1", attempt_ref: attempt.id },
    currency: "usd", amount_total: 150, status: "complete", payment_status: "unpaid",
    payment_intent: { id: "pi_original", status: "processing", amount_received: 0, currency: "usd", livemode: false } }
  const stripe = { checkout: { sessions: { retrieve: async (id, _params, options) => {
    assert.equal(id, "cs_test_original")
    assert.equal(options.stripeAccount, "acct_original")
    return session
  } } } }
  const signal = { attemptId: attempt.id, sessionId: attempt.sessionId, merchantAccountId: "acct_original", type: "checkout.session.completed" }
  await reconcileAppointmentCheckout(stripe, false, signal)
  assert.equal(appointment.status, "REQUESTED")
  assert.equal(paidWrites.length, 0)

  t.mock.timers.setTime(deadline.getTime())
  await actions.sweepExpiredBookingPrepayments(tx)
  assert.equal(hold.state, "RELEASED")
  assert.equal(appointment.status, "CANCELLED")
  assert.equal(appointment.event.status, "CANCELLED")

  const replacement = { ...appointment, id: "replacement", eventId: "replacement-event", status: "CONFIRMED",
    event: { status: "CONFIRMED", blocksAvailability: true }, practiceClient: { userId: "other-buyer" } }
  const appointmentsByGroup = { group: [appointment], "replacement-group": [replacement] }
  tx.appointment.findMany = async ({ where }) => appointmentsByGroup[where.bookingGroupId]
  tx.appointment.updateMany = async ({ where, data }) => {
    for (const row of [appointment, replacement].filter(({ id }) => where.id.in.includes(id))) Object.assign(row, data)
  }
  tx.calendarEvent.updateMany = async ({ where, data }) => {
    for (const row of [appointment, replacement].filter(({ eventId }) => where.id.in.includes(eventId))) Object.assign(row.event, data)
  }
  session = { ...session, payment_status: "paid", payment_intent: {
    ...session.payment_intent, status: "succeeded", amount_received: 150,
  } }
  await reconcileAppointmentCheckout(stripe, false, { ...signal, type: "checkout.session.async_payment_succeeded" })
  await reconcileAppointmentCheckout(stripe, false, signal)
  assert.equal(paidWrites.length, 1)
  assert.equal(paidWrites[0].appointmentId, appointment.id)
  assert.equal(paidWrites[0].merchantAccountId, "acct_original")
  assert.equal(paidWrites[0].paymentIntentId, "pi_original")
  assert.equal(paidWrites[0].sellerName, "Original seller")
  assert.equal(paidWrites[0].statementDescriptor, "ORIGINAL SELLER")
  assert.equal(hold.state, "PAID_REVIEW")
  assert.equal(appointment.status, "CANCELLED")
  assert.equal(appointment.event.status, "CANCELLED")
  assert.equal(replacement.status, "CONFIRMED")
  assert.equal(replacement.event.status, "CONFIRMED")
  assert.equal(+replacement.startsAt, +appointment.startsAt)
})

test("prepayment fixes the hosted card deadline in the idempotent request and in receipt verification", () => {
  const bookingExpiresAt = new Date("2026-11-30T13:00:00.000Z")
  const scope = {
    id: "b1996376-c9f6-4976-aa02-65fd172f9718",
    merchantAccountId: "acct_synthetic",
    currency: "usd",
    amountCents: 12000,
    livemode: false,
    bookingExpiresAt,
  }
  const returnUrl = "https://synthetic.example/calendar/appointment-payments"
  const first = buildAppointmentCheckout(scope, returnUrl, true)
  assert.equal(first.params.expires_at, 1796043600)
  assert.deepEqual(first.params.payment_method_types, ["card"])
  assert.deepEqual(buildAppointmentCheckout(scope, returnUrl, true), first)
  const matching = {
    id: "cs_test_synthetic", expires_at: 1796043600, mode: "payment", livemode: false,
    status: "expired", payment_status: "unpaid", amount_total: 12000, currency: "usd",
    client_reference_id: scope.id, metadata: { purpose: "appointment_v1", attempt_ref: scope.id },
  }
  assert.deepEqual(appointmentCheckoutState(scope, matching), { state: "EXPIRED" })
  assert.deepEqual(appointmentCheckoutState(scope, {
    ...matching, status: "open", payment_intent: { id: "pi_declined", status: "requires_payment_method" },
  }), { state: "PENDING" })
  assert.throws(() => appointmentCheckoutState(scope, { ...matching, expires_at: matching.expires_at + 1 }), /does not match/)
})

test("independent merchant receipt lookup checks the private appointment workspace in its query", async () => {
  const { actions, tx } = prepaymentServiceFixture()
  tx.$queryRaw = async (strings, ...values) => {
    const privateScope = values.find((value) => value?.values?.includes("private-workspace"))
    assert.match(privateScope?.sql || "", /anchor\."practiceId"/)
    assert.deepEqual(privateScope.values, ["private-workspace", null])
    return []
  }
  await withAppointmentPilot({ practiceId: "private-workspace", ownerId: "private-owner", buyerId: "private-buyer" }, async () => {
    assert.deepEqual(await actions.listIndependentMerchantReviewReceipts("another-owner", "independent", false, 1, tx),
      { receipts: [], hasOlder: false })
  })
})

test("a successive edit reuses only the settled Square receipt on the accepted anchor", () => {
  const { clientBookings } = prepaymentServiceFixture({ paymentProvider: "SQUARE" })
  const hold = { state: "CONFIRMED", policyVersion: prepaymentPolicy.FULL_PREPAYMENT_POLICY, paymentProvider: "SQUARE",
    anchorAppointmentId: "lead", amountCents: 10_000, itemCount: 2, merchantRef: "original-seller",
    merchantAccountId: "seller-account", squareLocationId: "original-location" }
  const receipt = { bookingPrepayment: true, amountCents: 10_000, currency: "USD", paidAt: new Date(),
    merchantRef: "original-seller", merchantId: "seller-account", locationId: "original-location" }
  const lead = { id: "lead", practice: { bookingPaymentMode: "FULL_PREPAYMENT" }, bookingGroup: { prepayment: hold },
    servicePriceCents: 6500, serviceCurrency: "USD", originalSquareMerchantId: "original-seller", squarePayment: receipt }
  const retained = { id: "retained", servicePriceCents: 3500, serviceCurrency: "USD", originalSquareMerchantId: "original-seller" }
  const editPayment = (selected = lead, remaining = retained) => clientBookings.clientItineraryPayment([selected, remaining])

  assert.equal(editPayment(), "FULL_PREPAYMENT")
  assert.equal(editPayment({ ...lead, squarePayment: { ...receipt, locationId: "other-location" } }), null)
  assert.equal(editPayment({ ...lead, squarePayment: { ...receipt, paidAt: null } }), null)
  assert.equal(editPayment(lead, { ...retained, originalSquareMerchantId: "other-seller" }), null)
  assert.equal(editPayment(lead, { ...retained, servicePriceCents: 4000 }), null)
  assert.equal(editPayment({ ...lead, cardReserveOriginalStart: new Date() }), null)
  assert.equal(editPayment({ ...lead, bookingGroup: { prepayment: { ...hold, cardConsent: { feeCents: 3000 } } } }), null)
})
