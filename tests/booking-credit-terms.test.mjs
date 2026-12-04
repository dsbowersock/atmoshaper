import assert from "node:assert/strict"
import test from "node:test"
import { availableBookingCredits } from "../lib/practice-payments/booking-credit-terms.ts"

test("a package applies to the exact covered service, merchant and currency and shows the next balance", () => {
  const owned = {
    id: "credit-1", label: "Massage package", kind: "PACKAGE", remainingUnits: 2,
    target: "APPOINTMENT", serviceVariantId: "massage-60", merchantKey: "owner-business", currency: "USD",
  }
  const booking = {
    target: "APPOINTMENT", serviceVariantId: "massage-60", merchantKey: "owner-business",
    amountCents: 8400, currency: "USD",
  }

  assert.deepEqual(availableBookingCredits([owned], booking), [{
    id: "credit-1", label: "Massage package", kind: "PACKAGE", remainingUnits: 2,
    amountCents: 8400, currency: "USD",
  }])
  assert.deepEqual(availableBookingCredits([owned], { ...booking, serviceVariantId: "massage-90" }), [])
  assert.deepEqual(availableBookingCredits([owned], { ...booking, merchantKey: "independent-merchant" }), [])
  assert.deepEqual(availableBookingCredits([owned], { ...booking, target: "CLASS" }), [])
  assert.deepEqual(availableBookingCredits([owned], { ...booking, currency: "CAD" }), [])
  assert.deepEqual(availableBookingCredits([owned], { ...booking, currency: "usd" }), availableBookingCredits([owned], booking))
  assert.deepEqual(availableBookingCredits([{ ...owned, remainingUnits: 0 }], booking), [])
  assert.deepEqual(availableBookingCredits([owned], { ...booking, amountCents: 0 }), [])
})
