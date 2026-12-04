import assert from "node:assert/strict"
import test from "node:test"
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
