# Square booking deposits

[Issue #217](https://github.com/dsbowersock/atmoshaper/issues/217) extends the [#216 deposit policy](2026-12-04-stripe-booking-deposits-216.md) to Square under [spec #178](https://github.com/dsbowersock/atmoshaper/issues/178). The work starts from the verified integration commit `6fd0db21171f94a2c2ea8250a136f35ad37416cc`.

## Implementation

1. Calendar offers the same fixed and percentage settings to an Owner with a ready Square collection route. An independent practitioner accepts the exact current deposit terms for their Square seller and location. Existing Stripe deposit availability still applies to Stripe routes.
2. The public booking picker quotes the due deposit and balances in cents. The booking transaction rechecks the reviewed policy and price, then freezes the collecting business, location and amount on the shared booking hold. Square creates one checkout for the deposit through the existing durable dispatch fence.
3. A failed Square tender can retry the original checkout. A terminal unpaid order closes the hold. Expiry checks the original order and seller, and a verified late payment enters merchant review. A verified payment before expiry confirms the booking. The buyer and reception read the same original deposit and balance, including after cancellation. Refund authorization uses the existing merchant handoff and is capped at the gross deposit receipt.

## Verification

Run `tests/browser/square-booking-deposit.spec.ts` on desktop and mobile Chromium through `tests/browser/square-deposit-web.sh`. Supply the disposable Browser QA database fingerprint and loopback application and Square fixture ports. Set `ATMO_BOOKING_PREPAYMENT_HOLD_MINUTES=60`. The fixture exercises the application checkout adapter and signed webhook endpoint against a loopback Square stand-in. Run the existing Square checkout, saved card, Stripe booking, public booking, and refund authorization regressions alongside it.

Authentic Square Sandbox acceptance requires separate authorization for an isolated Sandbox application, a test seller with an active USD card-processing location, and a seller OAuth grant with merchant profile, orders and payments access. It also requires the registered HTTPS checkout return origin, a Square webhook subscription to test payment events at the canonical URL, its signing configuration, a disposable application database, and authorized Square test payment and refund operations. The earlier appointment-payment pilot removed its temporary webhook and revoked its pilot-issued Square token. [Sandbox teardown](2026-12-01-appointment-production-decision-168.md#temporary-sandbox-teardown)

## Local verification receipt

- The reconciled application at `4be755fefa0f3d388b20418546c367f1a8ba5258` passed the complete journey on desktop and mobile Chromium. The buyer saw a $20 deposit and $52 balance for a $72 appointment. Changing the policy to 33.33% preserved that hold and offered a new $24 deposit with $48 remaining. Staff saw the awaiting-deposit status. The booking rejected a stale quote and another buyer could not open the receipt.
- Both devices recovered the original Square checkout after a lost response, retried after duplicate failed tender notifications, and reopened the slot only after Square verified a terminal unpaid order. A different merchant and location could not settle the second hold. Duplicate signed completion produced one receipt for the original location and seller after the practice changed those settings. Calendar confirmed the booking. Cancellation preserved the $24 receipt and $48 quoted balance. Reception authorized $12 using the original Square payment reference.
- The 183 focused checks passed, including the expiry worker and verified late-payment review. TypeScript, changed-file ESLint, Prisma generation and validation, and the diff check passed. The disposable database applied 110 fresh migrations and the provider-eligibility migration from the reconciled integration.
- The Square and Stripe deposit suites appear in both hosted device lanes. The lane inventory and resolver checks passed with 53 suites and 106 device and suite pairs. The hosted workflow currently lacks the disposable database and provider fixtures needed for these journeys. Both device results came from the local fixture.

## Combined booking credit verification

- After reconciling #218, desktop and mobile Chromium passed the Square deposit journey and the appointment package and class pass journey at `6374adc745553af129e28df6ee1e4a1657fd96e3`. The focused Square checkout test also verifies that a booking paid with a credit cannot open another checkout. The later Calendar test fixture changes no application or browser fixture files.
- All 227 focused checks, TypeScript, changed-file ESLint, Prisma generation and validation, and the diff check passed. A fresh disposable database applied all 112 migrations. The combined lane inventory contains 54 suites and 108 device and suite pairs. Playwright discovered the Square deposit, Stripe deposit and booking credit suites in desktop lane 1 and mobile lane 2.
