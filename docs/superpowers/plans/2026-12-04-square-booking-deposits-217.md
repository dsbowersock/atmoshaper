# Square booking deposits

[Issue #217](https://github.com/dsbowersock/atmoshaper/issues/217) extends the [#216 deposit policy](2026-12-04-stripe-booking-deposits-216.md) to Square under [spec #178](https://github.com/dsbowersock/atmoshaper/issues/178). The work starts from the verified integration commit `6fd0db21171f94a2c2ea8250a136f35ad37416cc`.

## Implementation

1. Calendar offers the same fixed and percentage settings to an Owner with a ready Square collection route. An independent practitioner accepts the exact current deposit terms for their Square seller and location. Existing Stripe deposit availability still applies to Stripe routes.
2. The public booking picker quotes the due deposit and balances in cents. The booking transaction rechecks the reviewed policy and price, then freezes the collecting business, location and amount on the shared booking hold. Square creates one checkout for the deposit through the existing durable dispatch fence.
3. A failed Square tender can retry the original checkout. A terminal unpaid order closes the hold. Expiry checks the original order and seller, and a verified late payment enters merchant review. A verified payment before expiry confirms the booking. The buyer and reception read the same original deposit and balance, including after cancellation. Refund authorization uses the existing merchant handoff and is capped at the gross deposit receipt.

## Verification

Run `tests/browser/square-booking-deposit.spec.ts` on desktop and mobile Chromium through `tests/browser/square-deposit-web.sh`. Supply the disposable Browser QA database fingerprint and loopback application and Square fixture ports. Set `ATMO_BOOKING_PREPAYMENT_HOLD_MINUTES=60`. The fixture exercises the application checkout adapter and signed webhook endpoint against a loopback Square stand-in. Run the existing Square checkout, saved card, Stripe booking, public booking, and refund authorization regressions alongside it.

Authentic Square Sandbox acceptance requires separate authorization for an isolated Sandbox application, a test seller with an active USD card-processing location, and a seller OAuth grant with merchant profile, orders and payments access. It also requires the registered HTTPS checkout return origin, a Square webhook subscription to test payment events at the canonical URL, its signing configuration, a disposable application database, and authorized Square test payment and refund operations. The earlier appointment-payment pilot removed its temporary webhook and revoked its pilot-issued Square token. [Sandbox teardown](2026-12-01-appointment-production-decision-168.md#temporary-sandbox-teardown)
