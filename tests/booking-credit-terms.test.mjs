import assert from "node:assert/strict"
import { readFile } from "node:fs/promises"
import test from "node:test"
import * as cancellation from "../lib/practice-payments/booking-credit-cancellation.ts"
import * as termsModule from "../lib/practice-payments/booking-credit-terms.ts"
import { createCompiledModuleLoader } from "./helpers/compiled-module.mjs"

const { availableBookingCredits } = termsModule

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

test("a same-merchant gift credit quotes the amount due and the balance after booking", () => {
  const gift = {
    id: "gift-1", label: "Gift credit", kind: "GIFT", remainingUnits: 0, remainingCents: 5000,
    target: "APPOINTMENT", serviceVariantId: null, merchantKey: "owner-business", currency: "USD",
  }
  const booking = {
    target: "APPOINTMENT", serviceVariantId: "massage-60", merchantKey: "owner-business",
    amountCents: 8400, currency: "USD",
  }
  assert.deepEqual(availableBookingCredits([gift], booking), [{
    id: "gift-1", label: "Gift credit", kind: "GIFT", remainingUnits: 0, remainingCents: 5000,
    amountCents: 5000, serviceAmountCents: 8400, currency: "USD",
  }])
  assert.equal(availableBookingCredits([{ ...gift, remainingCents: 10000 }], booking)[0].amountCents, 8400)
  assert.deepEqual(availableBookingCredits([gift], { ...booking, merchantKey: "another-seller" }), [])
  assert.deepEqual(availableBookingCredits([gift], { ...booking, currency: "CAD" }), [])
})

test("gift redemption enforces the payment minimum only for online prepayment", async () => {
  const path = "lib/practice-payments/booking-credits.ts"
  const load = createCompiledModuleLoader(import.meta.url)
  const { BookingCreditUnavailableError, redeemBookingCredit } = load(
    await readFile(new URL(`../${path}`, import.meta.url), "utf8"), path, {
      "server-only": {}, "@/lib/practice-appointment-ownership": {}, "@/lib/prisma": {},
      "./square-booking-policy": {}, "./booking-credit-cancellation": cancellation, "./booking-credit-terms": termsModule,
    },
  )
  let balance = 0
  const tx = {
    $queryRaw: async () => [],
    bookingPolicy: { findUnique: async () => null },
    bookingCredit: { updateManyAndReturn: async ({ data }) => {
      balance -= data.remainingCents.decrement
      return [{ id: "gift-1", remainingUnits: 0, remainingCents: balance }]
    } },
    bookingCreditRedemption: { create: async ({ data }) => ({
      ...data, credit: { label: "Gift credit", kind: "GIFT" },
    }) },
  }
  const redeem = (remainingCents, reserveGift = true) => {
    balance = remainingCents
    return redeemBookingCredit(tx, {
      practiceId: "practice", userId: "client",
      merchant: { practiceId: "practice", label: "Studio", provider: "STRIPE", key: "key", ref: "merchant" },
      terms: { target: "APPOINTMENT", serviceVariantId: "massage", amountCents: 5000, currency: "USD" },
      selection: { id: "gift-1", amountCents: Math.min(5000, remainingCents), remainingCents, serviceAmountCents: 5000, currency: "USD" },
      commitment: { bookingGroupId: "booking", appointmentId: "appointment",
        reviewedPaymentPolicy: reserveGift ? "full-prepayment" : "pay-at-appointment", reserveGift },
    })
  }

  await assert.rejects(redeem(4951), BookingCreditUnavailableError)
  assert.equal(balance, 4951)
  const inPerson = await redeem(4951, false)
  assert.deepEqual([inPerson.amountCents, inPerson.serviceAmountCents, inPerson.giftState, balance], [4951, 5000, "APPLIED", 0])
  assert.equal((await redeem(4950)).amountCents, 4950)
  assert.equal((await redeem(5000)).amountCents, 5000)
})
