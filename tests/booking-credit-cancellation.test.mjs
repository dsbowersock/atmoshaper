import assert from "node:assert/strict"
import { readFile } from "node:fs/promises"
import test from "node:test"
import { createCompiledModuleLoader } from "./helpers/compiled-module.mjs"
import { bookingCreditValue, readBookingCreditSelection } from "../lib/practice-payments/booking-credit-terms.ts"
import {
  creditCancellationOutcome,
  readCreditCancellationPolicy,
  restoresBookingCredit,
} from "../lib/practice-payments/booking-credit-cancellation.ts"

const startsAt = new Date("2027-01-02T16:00:00Z")
const cutoff = new Date("2027-01-01T16:00:00Z")
const policy = { cancellationHours: 24, ordinary: true, late: false, noShow: true }

test("accepted credit terms include the exact cutoff and retain credit just after it", () => {
  const accepted = readCreditCancellationPolicy(policy)
  assert.equal(creditCancellationOutcome(accepted, startsAt, cutoff), "ORDINARY_CANCELLATION")
  assert.equal(restoresBookingCredit(accepted, "ORDINARY_CANCELLATION"), true)
  assert.equal(creditCancellationOutcome(accepted, startsAt, new Date(+cutoff + 1)), "LATE_CANCELLATION")
  assert.equal(restoresBookingCredit(accepted, "LATE_CANCELLATION"), false)
  assert.equal(restoresBookingCredit({ ...policy, late: true }, "LATE_CANCELLATION"), true)
  assert.equal(restoresBookingCredit(accepted, "NO_SHOW"), true)
})

test("legacy credit and malformed terms keep their historical treatment", () => {
  assert.equal(readCreditCancellationPolicy(null), null)
  assert.equal(readCreditCancellationPolicy({ ...policy, cancellationHours: -1 }), null)
  assert.equal(readCreditCancellationPolicy({ ...policy, ordinary: "true" }), null)
  assert.equal(restoresBookingCredit(null, "ORDINARY_CANCELLATION"), false)
})


test("credit selection carries the accepted cancellation options alongside the original payment terms", () => {
  const gift = {
    id: "synthetic-gift", label: "Gift", kind: "GIFT", currency: "USD",
    remainingUnits: 0, amountCents: 5000, remainingCents: 5000, serviceAmountCents: 7200,
  }
  assert.deepEqual(readBookingCreditSelection(bookingCreditValue({ ...gift, cancellationPolicy: policy })), {
    id: "synthetic-gift", currency: "USD", amountCents: 5000, remainingCents: 5000, serviceAmountCents: 7200,
    cancellationPolicyKey: "24:101",
  })
  assert.deepEqual(readBookingCreditSelection(bookingCreditValue(gift)), {
    id: "synthetic-gift", currency: "USD", amountCents: 5000, remainingCents: 5000, serviceAmountCents: 7200,
  })
  assert.throws(() => readBookingCreditSelection('["synthetic-gift",5000,"USD",7200,5000,"24:yes"]'))
})

test("live class credit cancellation samples the clock after the seat read and preserves terminal receipt replay", async (t) => {
  const endsAt = new Date("2027-01-02T17:00:00Z")
  const beforeStart = new Date(+startsAt - 1)
  t.mock.timers.enable({ apis: ["Date"], now: beforeStart })
  let finishReadAt = startsAt
  let seat = { id: "seat", practiceClient: { userId: "participant" }, creditRedemption: { cancellationPolicy: policy } }
  let prior
  const recorded = []
  const tx = {
    calendarClass: { findFirst: async () => ({ eventId: "event" }) },
    calendarClassEnrollment: {
      findFirst: async () => { t.mock.timers.setTime(+finishReadAt); return seat },
      delete: async () => { seat = null },
    },
    calendarAuditLog: { create: async () => {} },
    bookingCreditRedemption: { findFirst: async () => prior },
  }
  const path = "app/calendar/actions/class-roster.ts"
  const source = await readFile(new URL(`../${path}`, import.meta.url), "utf8")
  const load = createCompiledModuleLoader(import.meta.url)
  const { cancelCreditClassSeat } = load(source, path, {
    "next/cache": { revalidatePath() {} }, "next/navigation": {},
    "@/auth": { getCurrentSession: async () => ({ user: { id: "operator" } }) },
    "@/lib/class-booking": {
      classAttendanceWindow: () => ({ startsAt, endsAt }), lockClassEnrollment: async () => {},
      staffClassScope: () => ({}), classRosterPath: () => "/calendar/classes/event",
    },
    "@/lib/calendar-readiness": { isCalendarDatabaseReady: async () => true },
    "@/lib/class-recurrence": {}, "@/lib/calendar-sync-conflicts": {}, "@/lib/practice-payments/pilot-access": {},
    "@/lib/practice-payments/booking-credit-cancellation": { readCreditCancellationPolicy },
    "@/lib/practice-payments/booking-credit-cancellation-write": { recordBookingCreditCancellation: async (_tx, input) => {
      recorded.push(input)
      prior = { creditRestoredAt: null }
      return { outcome: "LATE_CANCELLATION", restored: false }
    } },
    "@/lib/practice-payments/booking-credit-terms": {}, "@/lib/practice-payments/booking-credits": {},
    "@/lib/prisma": { prisma: { $transaction: (work) => work(tx) } },
    "./access": { assertCalendarLocationChange: async () => {}, lockCalendarOperatorAccess: async () => {}, STAFF_ROLES: ["OWNER"] },
    "./availability": {}, "./reschedule": {},
  })
  const cancel = () => cancelCreditClassSeat("practice", "class", "seat", startsAt.toISOString(), endsAt.toISOString(), "event")
  assert.equal((await cancel()).status, "error")
  assert.deepEqual(recorded, [])

  t.mock.timers.setTime(+beforeStart)
  finishReadAt = beforeStart
  const success = await cancel()
  assert.equal(success.status, "saved")
  assert.equal(+recorded[0].recordedAt, +beforeStart)
  assert.equal(seat, null)

  finishReadAt = startsAt
  assert.deepEqual(await cancel(), success)
  assert.equal(recorded.length, 1)
})
