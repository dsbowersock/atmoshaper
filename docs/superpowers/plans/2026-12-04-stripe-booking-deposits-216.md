# Stripe booking deposits (#216)

[Issue #216](https://github.com/dsbowersock/atmoshaper/issues/216) adds the Deposit policy to practice Booking payment settings. Owners choose a fixed USD amount or a percentage with two decimal places. One charge applies to the accepted booking group and uses the existing Stripe route for its collecting business. Percentage amounts round to the nearest cent with half cents rounded up. An online deposit needs a USD charge of at least $0.50 and an amount below the total. The booking picker explains when the selected services cannot use that deposit. An independent Stripe merchant accepts the current deposit terms for their own route.

## Booking and reconciliation

1. Calculate the quote from the selected services and one verified merchant route. Bind the confirmation to the reviewed deposit rule, deposit amount, and total. In the booking transaction, lock the potentially changed policy and recompute the quote from the authoritative service prices and routes.
2. Freeze the accepted total and deposit terms on the existing booking hold. Derive the remaining balance from that total and the collected amount even if the practice later edits prices or payment policy. Manual approval keeps the original terms and starts the existing payment window.
3. Dispatch the Stripe deposit with the existing account-scoped Checkout and idempotency contract. The payment page and Stripe Checkout show the frozen remaining balance. The existing verified receipt settles the booking once. Returning without payment keeps an active hold available for retry. Definitive failure or expiry releases the reservation. A verified late receipt goes to the collecting business for review.
4. Keep the original gross deposit receipt visible after cancellation. Authorized reception can record a refund handoff for up to the deposit amount under the existing merchant and visibility rules. The original merchant issues the refund in Stripe. The balance shown for a canceled booking is the original quoted balance. The client pays the remainder at the appointment.

## Verification

The primary seam is the owner’s Calendar settings and the buyer’s public booking and receipt in desktop and mobile Chromium. The loopback adapter verifies the exact Stripe Checkout body and original account, simulates signed settlement and a lost create response, and leaves refund execution with the existing merchant handoff. Existing focused booking, provider, card reserve, and refund suites exercise adjacent behavior.

Run the desktop and mobile deposit case with the [solo practice browser fixture](2026-12-03-solo-practice-switch.md) and a credential-free, migrated disposable database. Set `ATMO_BOOKING_PREPAYMENT_HOLD_MINUTES=60` in the isolated Playwright environment and select `tests/browser/stripe-booking-deposit.spec.ts`. The deposit case sends no appointment notices.

The local adapter covers application and Stripe SDK request handling. Authentic Stripe sandbox acceptance requires a separately authorized test-mode Connect merchant, signing configuration, and HTTPS test return origin. The [previous appointment-payment sandbox](2026-12-01-appointment-production-decision-168.md#temporary-sandbox-teardown) was dismantled. No active sandbox or provider authority was supplied for this ticket.

## Local verification receipt

- The application candidate at `b45c4948` includes the concurrent-package integration at `ede63167`. Desktop and mobile Chromium both passed the complete deposit case. The $20 fixed deposit retained its $52 balance after the practice changed the policy. The new 33.33% booking charged $24 and showed $48 remaining. The fixture verified exact-key recovery after lost Stripe responses, a canceled Checkout return, duplicate signed failure, a released slot and stale quote rejection.
- Both device cases denied a different buyer and ignored a signed notification for a different merchant. The original Stripe merchant receipt confirmed the booking in Calendar. Client cancellation retained the original $24 deposit receipt and its $48 quoted balance. Reception authorized a $12 refund using the original payment reference and the gross receipt stayed at $24.
- The reconciled branch passed 209 focused tests covering the booking actions, Stripe and Square payment flows, saved-card reservations, receipt access and refund authority. TypeScript, changed-file lint, Prisma validation and diff checks passed.
- Fresh disposable PostgreSQL applied all 110 migrations. The populated upgrade applied the deposit migration to the preceding integrated schema and preserved pay-at-appointment, full prepayment and card-to-reserve modes, practitioner acceptance, saved-card consent, historical holds and the original Stripe merchant receipt.
- The earlier adjacent booking-policy run passed four desktop cases and two mobile cases, including public eligibility and staff waitlist conversion on both devices. The inherited mobile workload case stalled during its save wait and the broader run was interrupted.
- In the combined concurrent-package attempt, the desktop journey reached Calendar Requests. Its text selector matched both the current package and a retained hidden page. The fixture now scopes those assertions to the visible Requests region. The adjacent desktop and mobile rerun is pending independent integration verification.
