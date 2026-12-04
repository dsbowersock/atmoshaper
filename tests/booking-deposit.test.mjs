import assert from "node:assert/strict"
import test from "node:test"
import * as policy from "../lib/practice-payments/booking-prepayment.js"

test("a fixed deposit applies once to the selected booking, leaving an exact balance", () => {
  const items = [
    { amountCents: 7200, currency: "USD", merchantRef: "synthetic-seller" },
    { amountCents: 1300, currency: "usd", merchantRef: "synthetic-seller" },
  ]
  const terms = policy.bookingDepositPolicy({ bookingDepositFixedCents: 2000 })
  const quote = policy.bookingDepositQuote(items, terms)
  assert.deepEqual(quote, { amountCents: 2000, totalCents: 8500, balanceCents: 6500 })
})

test("a percentage deposit rounds half cents up and rejects an unpayable booking", () => {
  const item = { amountCents: 7501, currency: "usd", merchantRef: "synthetic-seller" }
  const terms = policy.bookingDepositPolicy({ bookingDepositBasisPoints: 5000 })
  assert.deepEqual(policy.bookingDepositQuote([item], terms), { amountCents: 3751, totalCents: 7501, balanceCents: 3750 })
  assert.equal(policy.bookingDepositQuote([{ ...item, amountCents: 99 }], terms)?.amountCents, 50)
  assert.equal(policy.bookingDepositQuote([{ ...item, amountCents: 97 }], terms), null)
  assert.equal(policy.bookingDepositQuote([item, { ...item, merchantRef: "different-seller" }], terms), null)
  assert.equal(policy.bookingDepositQuote([{ ...item, currency: "cad" }], terms), null)
  assert.equal(policy.bookingDepositQuote([item], policy.bookingDepositPolicy({ bookingDepositFixedCents: 7501 })), null)
  assert.equal(policy.bookingDepositPolicy({ bookingDepositBasisPoints: 10_000 }), null)
  assert.equal(policy.bookingDepositPolicy({ bookingDepositBasisPoints: 1000, bookingDepositFixedCents: 500 }), null)
})
