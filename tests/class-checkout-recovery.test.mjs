import assert from "node:assert/strict"
import { createHmac } from "node:crypto"
import { readFile } from "node:fs/promises"
import test from "node:test"
import * as checkoutContract from "../lib/practice-payments/class-group-checkout.js"
import * as stripeContract from "../lib/practice-payments/stripe-appointment-checkout.js"
import { createCompiledModuleLoader } from "./helpers/compiled-module.mjs"

const groupId = "3ea5ee31-95d7-4be4-bde5-09865e6222e0"
const shareId = "86b4472b-03fc-44dc-bb6e-afac95210b9c"
const attemptId = "8db4472b-03fc-44dc-bb6e-afac95210b9a"
const account = "acct_SyntheticClassSeller"
const sessionId = "cs_test_SyntheticCheckout"
const checkoutOrigin = "https://booking.example.invalid"
const hostedUrl = "https://checkout.stripe.com/c/pay/" + sessionId
const secret = "synthetic-invitation-key"
const attendee = { name: "Attendee", email: "attendee@example.invalid" }

async function classCheckoutFixture() {
  const startsAt = new Date(Date.now() + 172_800_000)
  const endsAt = new Date(+startsAt + 3_600_000)
  const calendarClass = { event: { practiceId: "practice", startsAt, endsAt }, groupSeatPriceCents: 1500, serviceCurrency: "USD" }
  const observed = { startsAt: startsAt.toISOString(), endsAt: endsAt.toISOString() }
  const merchant = { id: "stripe-merchant", accountId: account, collectionEnabled: true, sellerIdentityKey: "identity" }
  const group = { id: groupId, merchantId: merchant.id, merchantAccountId: account, sellerIdentityKey: "identity",
    livemode: false, seatPriceCents: 1500, checkoutOrigin }
  const share = { id: shareId, classId: "class", payerUserId: "buyer", claimedAt: new Date(), group, calendarClass,
    attendeeName: attendee.name, position: 0, recipientKey: createHmac("sha256", secret)
      .update(JSON.stringify(["class-attendee:v1", "class", attendee.email])).digest("hex") }
  let createdGroups = 0
  const dispatchStartedAt = new Date()
  const attempt = { id: attemptId, shareId, sessionId: null, status: "PENDING", dispatchStartedAt,
    expiresAt: new Date(+dispatchStartedAt + checkoutContract.CLASS_GROUP_CHECKOUT_MS) }
  const order = { ...group, classId: "class", purchaserUserId: "buyer", attendeeNames: [attendee.name],
    seatCount: 1, amountCents: 1500, dispatchStartedAt, sessionId: null, status: "PENDING",
    expiresAt: attempt.expiresAt, calendarClass }

  const session = (receipt, purpose, status = "open", id = sessionId) => ({
    id, mode: "payment", livemode: false, currency: "usd", amount_total: 1500,
    expires_at: Math.floor(+receipt.expiresAt / 1000), client_reference_id: receipt.id,
    metadata: { purpose, attempt_ref: receipt.id }, status, payment_status: "unpaid", payment_intent: null, url: hostedUrl,
  })
  const calls = []
  const checkout = {
    create: async (params, options) => {
      calls.push(["create", params, options])
      assert.equal(options.stripeAccount, account)
      const receipt = params.client_reference_id === attemptId ? attempt : order
      return session(receipt, params.metadata.purpose)
    },
    retrieve: async (id, params, options) => {
      calls.push(["retrieve", id, params, options])
      assert.equal(options.stripeAccount, account)
      return session(attempt, "class_attendee_v1", "open", id)
    },
    expire: async (id, params, options) => {
      calls.push(["expire", id, params, options])
      assert.equal(options.stripeAccount, account)
    },
  }
  const update = (receipt) => async ({ data }) => Object.assign(receipt, data)
  const conditionalUpdate = (receipt) => async ({ where, data }) => {
    if (where.id !== receipt.id || where.status !== receipt.status || where.sessionId !== receipt.sessionId) return { count: 0 }
    assert.ok(receipt.dispatchStartedAt)
    Object.assign(receipt, data)
    return { count: 1 }
  }
  const enrollments = []
  const tx = {
    $queryRaw: async () => [],
    practiceStripeMerchant: { findUnique: async () => merchant, findFirst: async () => merchant },
    bookingPolicy: { findUnique: async () => ({ enabled: true, allowBookingForOthers: true }) },
    providerBookingPolicy: { findUnique: async () => null },
    calendarClass: { findFirst: async () => calendarClass },
    calendarClassAttendeeGroup: {
      findFirst: async () => ({ id: group.id, shares: [share] }),
      create: async () => ({ id: "created-" + ++createdGroups }),
    },
    calendarClassAttendeeShare: {
      findUnique: async () => ({ ...share, attempts: ["PENDING", "PAID"].includes(attempt.status) ? [{ ...attempt }] : [] }),
    },
    calendarClassAttendeeAttempt: {
      findUnique: async ({ where }) => where.id === attemptId ? { ...attempt, share } : null,
      update: update(attempt), updateMany: conditionalUpdate(attempt),
    },
    calendarClassGroupOrder: {
      findFirst: async ({ where }) => where.purchaserUserId === order.purchaserUserId
        && (!where.status || where.status === order.status) ? { ...order } : null,
      findUnique: async ({ where }) => where.id === order.id ? { ...order } : null,
      update: update(order), updateMany: conditionalUpdate(order),
    },
    calendarClassEnrollment: {
      create: async ({ data }) => enrollments.push(data),
      createMany: async ({ data }) => enrollments.push(...data),
    },
  }
  const prisma = { ...tx, $transaction: (run) => run(tx) }
  const config = { origin: checkoutOrigin, livemode: false, stripe: { checkout: { sessions: checkout } } }
  const load = createCompiledModuleLoader(import.meta.url)
  const compile = async (path, dependencies) => load(await readFile(new URL(`../${path}`, import.meta.url), "utf8"), path, dependencies)
  const pilotAccess = { appointmentPilotBookingAccess: async () => "public", isCurrentAppointmentPilotActor: async () => true }
  const common = { "server-only": {}, "@/lib/prisma": { prisma }, "@/lib/practice-scheduling-access": { hasPracticeClientScheduling: async () => true } }
  const classBooking = await compile("lib/class-booking.ts", {
    ...common, "@/lib/practice-payments/booking-credits": {}, "@/lib/practice-payments/class-group-checkout": checkoutContract,
    "@/lib/practice-payments/pilot-access": pilotAccess, "@/lib/booking-policy": { isPublicBookingProvider: () => true },
  })
  const dependencies = {
    ...common, "@/lib/class-booking": classBooking, "./class-group-checkout": checkoutContract,
    "./appointment-stripe-service": { isCurrentStripeSellerConfirmation: async () => true },
    "./pilot-access": pilotAccess, "./stripe-appointment-checkout": stripeContract,
    "./stripe-appointment-provider": {
      appointmentStripeConfig: () => config, appointmentStripeCreationConfig: () => config, stripeHostedUrl: (url) => url,
      verifyStripeMerchant: async () => ({ state: "READY", seller: { sellerName: "Class studio", statementDescriptor: "CLASS" } }),
      stripeSellerIdentityKey: () => merchant.sellerIdentityKey,
    },
  }
  const groupService = await compile("lib/practice-payments/class-group-service.ts", dependencies)
  const attendeeService = await compile("lib/practice-payments/class-attendee-service.ts", {
    ...dependencies, "./class-group-service": groupService,
    "@/lib/auth-env": { getAuthSecret: () => secret }, "@/lib/auth-request": {}, "@/lib/auth-security": {},
  })
  const attendeePayment = await compile("lib/practice-payments/class-attendee-payment.ts", {
    ...dependencies, "./class-group-service": groupService, "./class-attendee-service": attendeeService,
  })
  return { session, groupService, attendeeService, attendeePayment, observed, checkout, calls, attempt, order, calendarClass, enrollments,
    createdGroups: () => createdGroups }
}

test("a pending attendee checkout rejects previously displayed times and prices", async () => {
  const { attendeePayment, calendarClass, observed, calls } = await classCheckoutFixture()
  const pay = (time) => attendeePayment.openClassAttendeeCheckout(shareId, "buyer", time)
  const staleStart = { ...observed, startsAt: new Date(+calendarClass.event.startsAt - 60_000).toISOString() }
  await assert.rejects(pay(staleStart), /The class time or price changed/)
  assert.deepEqual(calls, [])

  calendarClass.groupSeatPriceCents = 2000
  await assert.rejects(pay(observed), /The class time or price changed/)
  assert.deepEqual(calls, [])

  calendarClass.groupSeatPriceCents = 1500
  assert.equal(await pay(observed), hostedUrl)
})

test("an organizer can reopen identical invitations and receives an error for changed attendees", async () => {
  const { attendeeService, observed, createdGroups } = await classCheckoutFixture()
  const invite = (attendees) => attendeeService.reserveClassAttendeeGroup({
    userId: "organizer", practiceId: "practice", classId: "class", seatPriceCents: 1500, ...observed, attendees,
  })
  assert.equal((await invite([attendee]))?.id, groupId)
  await assert.rejects(invite([{ ...attendee, name: "Different attendee" }]), /already have payment invitations/)
  await assert.rejects(invite([{ ...attendee, email: "other@example.invalid" }]), /already have payment invitations/)
  await assert.rejects(invite([attendee, { name: "Second", email: "second@example.invalid" }]), /already have payment invitations/)
  assert.equal(createdGroups(), 0)
})

test("attendee cancellation resolves to the paid receipt when settlement wins the race", async () => {
  const { attendeePayment, session, checkout, attempt, enrollments } = await classCheckoutFixture()
  attempt.sessionId = sessionId
  checkout.retrieve = async () => ({
    ...session(attempt, "class_attendee_v1", "complete"), payment_status: "paid",
    payment_intent: { id: "pi_ClassCheckout", currency: "usd", livemode: false, amount_received: 1500, status: "succeeded" },
  })
  let expiries = 0
  checkout.expire = async () => {
    expiries += 1
    await attendeePayment.reconcileClassAttendeeCheckout({ checkout: { sessions: checkout } }, false, {
      orderId: attemptId, sessionId, merchantAccountId: account, type: "checkout.session.completed",
    })
    throw new Error("Synthetic checkout was paid before expiry")
  }

  assert.equal(await attendeePayment.cancelClassAttendeeCheckout(shareId, "buyer"), true)
  assert.equal(await attendeePayment.cancelClassAttendeeCheckout(shareId, "buyer"), true)
  assert.equal(await attendeePayment.cancelClassAttendeeCheckout(shareId, "different-user"), false)
  assert.deepEqual(enrollments, [{ classId: "class", attendeeShareId: shareId, attendeeName: attendee.name }])
  assert.equal(attempt.status, "PAID")
  assert.equal(expiries, 1)
})

test("class checkouts can cancel the original session after its create succeeds and its first read fails", async (t) => {
  for (const kind of ["organizer", "attendee"]) {
    await t.test(kind, async () => {
      const { groupService, attendeePayment, checkout, calls, session, attempt, order, observed, enrollments } = await classCheckoutFixture()
      const receipt = kind === "organizer" ? order : attempt
      const purpose = kind === "organizer" ? "class_group_v1" : "class_attendee_v1"
      const open = kind === "organizer"
        ? () => groupService.openClassGroupCheckout(groupId, "buyer")
        : () => attendeePayment.openClassAttendeeCheckout(shareId, "buyer", observed)
      const cancel = kind === "organizer"
        ? () => groupService.cancelClassGroupCheckout(groupId, "buyer")
        : () => attendeePayment.cancelClassAttendeeCheckout(shareId, "buyer")
      checkout.retrieve = async () => { throw new Error("Synthetic Stripe read failed") }
      await assert.rejects(open(), /Synthetic Stripe read failed/)
      assert.equal(receipt.status, "PENDING")
      assert.deepEqual(enrollments, [])

      let state = "open"
      checkout.expire = async (id, _params, options) => {
        assert.equal(id, sessionId)
        assert.equal(options.stripeAccount, account)
        state = "expired"
      }
      checkout.retrieve = async (id, _params, options) => {
        assert.equal(id, sessionId)
        assert.equal(options.stripeAccount, account)
        return session(receipt, purpose, state)
      }
      assert.equal(await cancel(), true)
      assert.equal(receipt.status, "EXPIRED")
      assert.equal(state, "expired")
      assert.equal(calls.filter(([method]) => method === "create").length, 1)
      assert.deepEqual(enrollments, [])
    })
  }
})

test("recording a create response preserves a checkout already identified or settled by reconciliation", async (t) => {
  for (const [status, savedId] of [["PENDING", "cs_test_PreviousReceipt"], ["PAID", sessionId]]) {
    await t.test(status, async () => {
      const { groupService, checkout, calls, order } = await classCheckoutFixture()
      const create = checkout.create
      checkout.create = async (...args) => {
        const reply = await create(...args)
        // Another request committed its own result before the create response returned.
        Object.assign(order, { status, sessionId: savedId })
        return reply
      }
      assert.equal(await groupService.openClassGroupCheckout(groupId, "buyer"), "/book/class-group/" + groupId)
      assert.equal(order.status, status)
      assert.equal(order.sessionId, savedId)
      assert.equal(calls.some(([method]) => method === "retrieve"), false)
    })
  }
})

test("a sessionless attendee checkout stops replay at the safe age and can still settle a late payment receipt", async (t) => {
  const { attendeePayment, checkout, calls, attempt, observed, session, enrollments } = await classCheckoutFixture()
  t.mock.timers.enable({ apis: ["Date"], now: attempt.dispatchStartedAt })
  const pay = () => attendeePayment.openClassAttendeeCheckout(shareId, "buyer", observed)
  const create = checkout.create
  checkout.create = async (...args) => {
    await create(...args)
    throw new Error("The provider outcome is unknown")
  }
  await assert.rejects(pay(), /The provider outcome is unknown/)

  t.mock.timers.setTime(+attempt.expiresAt + 60_000)
  await assert.rejects(pay(), /The provider outcome is unknown/)
  assert.equal(calls.length, 2)
  assert.deepEqual(calls[1], calls[0])
  assert.equal(attempt.status, "PENDING")
  assert.equal(attempt.sessionId, null)

  t.mock.timers.setTime(+attempt.dispatchStartedAt + stripeContract.STRIPE_SAFE_REPLAY_MS)
  assert.equal(await pay(), null)
  assert.equal(calls.length, 2)
  assert.equal(attempt.status, "PENDING")
  assert.equal(attempt.sessionId, null)

  // Checkout could have accepted payment before expiry while its receipt was lost.
  checkout.retrieve = async () => ({
    ...session(attempt, "class_attendee_v1", "complete"), payment_status: "paid",
    payment_intent: { id: "pi_ClassCheckout", currency: "usd", livemode: false, amount_received: 1500, status: "succeeded" },
  })
  await attendeePayment.reconcileClassAttendeeCheckout({ checkout: { sessions: checkout } }, false, {
    orderId: attemptId, sessionId, merchantAccountId: account, type: "checkout.session.completed",
  })
  assert.equal(attempt.status, "PAID")
  assert.equal(attempt.sessionId, sessionId)
  assert.deepEqual(enrollments, [{ classId: "class", attendeeShareId: shareId, attendeeName: attendee.name }])
})

test("an expired attendee checkout can recover the original missing session through the connected merchant", async (t) => {
  const { attendeePayment, attendeeService, checkout, calls, attempt, session, enrollments } = await classCheckoutFixture()
  t.mock.timers.enable({ apis: ["Date"], now: attempt.dispatchStartedAt })
  const firstPageId = "cs_test_NotThisShare"
  const pages = []
  checkout.list = async (params, options) => {
    assert.equal(options.stripeAccount, account)
    assert.equal(params.limit, 100)
    assert.deepEqual(params.created, { gte: Math.floor(+attempt.dispatchStartedAt / 1000) - 60, lte: Math.ceil(+attempt.expiresAt / 1000) })
    pages.push(params.starting_after)
    return params.starting_after === firstPageId
      ? { data: [session(attempt, "class_attendee_v1", "expired")], has_more: false }
      : { data: [session(attempt, "class_group_v1", "expired", firstPageId)], has_more: true }
  }
  checkout.retrieve = async (id, params, options) => {
    calls.push(["retrieve", id])
    assert.equal(options.stripeAccount, account)
    assert.deepEqual(params.expand, ["payment_intent"])
    return session(attempt, "class_attendee_v1", "expired", id)
  }
  const refresh = async () => attendeePayment.refreshClassAttendeeShare(await attendeeService.loadClassAttendeeShare(shareId, "buyer"))

  await refresh()
  assert.deepEqual(pages, [])
  t.mock.timers.setTime(+attempt.expiresAt)
  await refresh()
  assert.deepEqual(pages, [undefined, firstPageId])
  assert.deepEqual(calls, [["retrieve", sessionId]])
  assert.equal(attempt.status, "EXPIRED")
  assert.equal(attempt.sessionId, sessionId)
  assert.deepEqual(enrollments, [])
})

test("a missing, ambiguous, or incomplete merchant result holds the attendee seat", async (t) => {
  for (const outcome of ["missing", "ambiguous", "incomplete"]) {
    await t.test(outcome, async (t) => {
      const { attendeePayment, attendeeService, checkout, calls, attempt, session } = await classCheckoutFixture()
      t.mock.timers.enable({ apis: ["Date"], now: attempt.expiresAt })
      const original = session(attempt, "class_attendee_v1", "expired")
      const alternate = session(attempt, "class_attendee_v1", "expired", "cs_test_AnotherSession")
      let reads = 0
      checkout.list = async (params) => {
        reads++
        if (outcome === "missing") return { data: [], has_more: false }
        if (outcome === "ambiguous") return { data: [original, alternate], has_more: false }
        return { data: params.starting_after ? [session(attempt, "class_group_v1", "expired", alternate.id)] : [original], has_more: true }
      }

      await attendeePayment.refreshClassAttendeeShare(await attendeeService.loadClassAttendeeShare(shareId, "buyer"))
      assert.equal(reads, outcome === "incomplete" ? 2 : 1)
      assert.deepEqual(calls, [])
      assert.equal(attempt.status, "PENDING")
      assert.equal(attempt.sessionId, null)
    })
  }
})
