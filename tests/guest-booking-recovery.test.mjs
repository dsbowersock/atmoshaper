import assert from "node:assert/strict"
import { readFile } from "node:fs/promises"
import { test } from "node:test"
import * as access from "../lib/client-booking-access.ts"
import { resolveOperationalRateLimitRules } from "../lib/operational-rate-limit-policy.ts"
import { createCompiledModuleLoader } from "./helpers/compiled-module.mjs"

const email = "synthetic-guest@example.invalid"
const secret = "synthetic-guest-link-secret"
const now = new Date("2027-01-11T16:00:00Z")
const priorAppointmentEnd = new Date("2027-01-03T16:00:00Z")
const createdAt = new Date("2027-01-01T16:00:00Z")
const appointment = {
  id: "appointment", practiceId: "practice", practiceClientId: "client", createdAt,
  practiceClient: { practiceId: "practice", email, updatedAt: createdAt }, event: { practiceId: "practice" },
}
const network = "192.0.2.12"
const source = await readFile(new URL("../lib/guest-booking-recovery.ts", import.meta.url), "utf8")
const load = createCompiledModuleLoader(import.meta.url)

function harness({ row = appointment, dispatchRow = row, deny, pilotAccess = "public" } = {}) {
  const submissions = []
  const lookups = []
  const operations = []
  const { recoverGuestBookingLink } = load(source, "guest-booking-recovery.ts", {
    "server-only": {},
    "@/lib/auth-env": { getAuthSecret: () => secret, getSiteUrl: () => "https://atmoshaper.example.invalid" },
    "@/lib/auth-mail": { sendGuestBookingRecoveryEmail: async (recipient, href, practiceId, beforeDispatch) => {
      if (await beforeDispatch()) submissions.push([recipient, href, practiceId])
    } },
    "@/lib/auth-request": { isPublicAccountEmail: (value) => value.endsWith("@example.invalid") },
    "@/lib/client-booking-access": access,
    "@/lib/operational-rate-limit": { consumeOperationalRateLimit: async (request) => {
      operations.push(request)
      return { allowed: request.operation !== deny }
    } },
    "@/lib/practice-payments/pilot-access": { appointmentPilotBookingAccess: async () => pilotAccess },
    "@/lib/prisma": { prisma: { appointment: { findFirst: async ({ where }) => {
      lookups.push(where)
      return lookups.length === 1 ? row : dispatchRow
    } } } },
  })
  return { recoverGuestBookingLink, submissions, lookups, operations }
}

function oldLink(owner = appointment, recipient = email) {
  return access.guestClientBookingHref(owner, priorAppointmentEnd, secret, recipient).split("#")[1]
}

test("a moved guest booking can send a fresh scoped link only to its original address", async (t) => {
  t.mock.timers.enable({ apis: ["Date"], now })
  const { recoverGuestBookingLink, lookups, submissions, operations } = harness()
  const expired = oldLink()
  assert.equal(access.verifyClientBookingToken(expired, appointment, secret, now, email), false)
  assert.equal(await recoverGuestBookingLink(expired, network), undefined)
  assert.equal(submissions.length, 1)
  const [recipient, href, practice] = submissions[0]
  assert.equal(recipient, email)
  assert.equal(practice, appointment.practiceId)
  const url = new URL(href)
  assert.equal(url.pathname, "/book/manage/guest")
  assert.equal(url.search, "")
  const fresh = url.hash.slice(1)
  assert.equal(access.verifyClientBookingToken(fresh, appointment, secret, now, email), true)
  assert.equal(access.verifyClientBookingToken(fresh, appointment, secret, now, "different@example.invalid"), false)
  assert.equal(access.verifyClientBookingToken(fresh, { ...appointment, practiceClientId: "other" }, secret, now, email), false)
  assert.equal(access.verifyClientBookingToken(fresh, appointment, secret, new Date(+now + 30 * 60_000), email), false)
  assert.deepEqual(lookups[0], {
    id: appointment.id, source: "CLIENT_REQUEST", createdById: null, startsAt: { gt: now }, status: { in: ["REQUESTED", "CONFIRMED"] },
    event: { kind: "APPOINTMENT", startsAt: { gt: now }, blocksAvailability: true, status: { in: ["REQUESTED", "CONFIRMED"] } },
    practiceClient: { userId: null },
  })
  assert.deepEqual(lookups[1], lookups[0])
  assert.deepEqual(operations.map(({ operation }) => operation), ["BOOKING_GUEST_RECOVERY_INGRESS", "BOOKING_GUEST_RECOVERY_DELIVERY"])
})

test("recovery refuses bad signatures, current links, changed contacts and restricted bookings", async (t) => {
  t.mock.timers.enable({ apis: ["Date"], now })
  const expired = oldLink()
  const [id, expiry, signature] = expired.split(".")
  const cases = [
    { token: `${id}.${expiry}.${signature[0] === "a" ? "b" : "a"}${signature.slice(1)}` },
    { token: `${id}.0000000000000.${signature}` },
    { token: access.guestClientBookingHref(appointment, now, secret, email).split("#")[1] },
    { token: oldLink({ ...appointment, practiceClientId: "other" }) },
    { token: expired, row: { ...appointment, practiceClient: { ...appointment.practiceClient, email: "changed@example.invalid" } } },
    { token: expired, row: { ...appointment, event: { practiceId: "foreign" } } },
    { token: expired, row: null },
    { token: expired, pilotAccess: "denied" },
  ]
  for (const { token, ...input } of cases) {
    const probe = harness(input)
    assert.equal(await probe.recoverGuestBookingLink(token, network), undefined)
    assert.deepEqual(probe.submissions, [])
    assert.equal(probe.operations.length, 1)
  }
})

test("legacy links can recover only when the original recipient is still provable", async (t) => {
  t.mock.timers.enable({ apis: ["Date"], now })
  const legacy = oldLink(appointment, null)
  const unchanged = harness()
  await unchanged.recoverGuestBookingLink(legacy, network)
  assert.equal(unchanged.submissions[0][0], email)

  const updated = harness({ row: {
    ...appointment, practiceClient: { ...appointment.practiceClient, updatedAt: new Date(+createdAt + 1) },
  } })
  await updated.recoverGuestBookingLink(legacy, network)
  assert.deepEqual(updated.submissions, [])
})

test("recovery rechecks the active appointment and original recipient after waiting to send", async (t) => {
  t.mock.timers.enable({ apis: ["Date"], now })
  const changedEmail = { ...appointment, practiceClient: { ...appointment.practiceClient, email: "changed@example.invalid" } }
  const legacyEdit = { ...appointment, practiceClient: { ...appointment.practiceClient, updatedAt: now } }
  for (const [token, dispatchRow] of [[oldLink(), changedEmail], [oldLink(), null], [oldLink(appointment, null), legacyEdit]]) {
    const recovered = harness({ dispatchRow })
    await recovered.recoverGuestBookingLink(token, network)
    assert.equal(recovered.lookups.length, 2)
    assert.deepEqual(recovered.submissions, [])
  }
})

test("ingress and checked appointment rate limits suppress lookup or delivery respectively", async (t) => {
  t.mock.timers.enable({ apis: ["Date"], now })
  const ingress = harness({ deny: "BOOKING_GUEST_RECOVERY_INGRESS" })
  await ingress.recoverGuestBookingLink(oldLink(), network)
  assert.deepEqual(ingress.lookups, [])
  assert.deepEqual(ingress.submissions, [])

  const delivery = harness({ deny: "BOOKING_GUEST_RECOVERY_DELIVERY" })
  await delivery.recoverGuestBookingLink(oldLink(), network)
  assert.equal(delivery.lookups.length, 1)
  assert.deepEqual(delivery.submissions, [])

  assert.deepEqual(resolveOperationalRateLimitRules({ operation: "BOOKING_GUEST_RECOVERY_INGRESS", networkIdentifier: network })
    .map(({ scope, limit }) => [scope, limit]), [["NETWORK", 10]])
  assert.deepEqual(resolveOperationalRateLimitRules({ operation: "BOOKING_GUEST_RECOVERY_DELIVERY", appointmentId: appointment.id })
    .map(({ scope, limit }) => [scope, limit]), [["RESOURCE", 1], ["RESOURCE", 5]])
})

test("the recovery action returns the same acknowledgement and performs delivery out of band", async () => {
  const action = await readFile(new URL("../app/book/manage/guest/actions.ts", import.meta.url), "utf8")
  const tasks = []
  const calls = []
  const { requestGuestBookingRecovery } = load(action, "guest-booking-recovery-actions.ts", {
    "next/headers": { headers: async () => new Headers() },
    "next/server": { after: (task) => tasks.push(task) },
    "@/lib/auth-request": { authRequestNetworkIdentifier: () => network },
    "@/lib/guest-booking-recovery": { recoverGuestBookingLink: async (...arguments_) => {
      calls.push(arguments_)
      throw new Error("synthetic transport failure")
    } },
  })
  const form = new FormData()
  const validForm = new FormData()
  validForm.set("token", oldLink())
  const withToken = await requestGuestBookingRecovery("", validForm)
  assert.equal(await requestGuestBookingRecovery("", form), withToken)
  assert.equal(await requestGuestBookingRecovery("", null), withToken)
  assert.deepEqual(calls, [])
  assert.equal(tasks.length, 1)
  await tasks[0]()
  assert.deepEqual(calls, [[oldLink(), network]])
})
