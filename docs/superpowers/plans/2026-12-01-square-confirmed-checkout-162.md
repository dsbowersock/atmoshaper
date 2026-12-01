# Square confirmed appointment checkout acceptance

[Issue #162](https://github.com/dsbowersock/atmoshaper/issues/162) verifies the existing Square checkout flow on the isolated appointment pilot. The hosted payment candidate is `7dd347d4`. The synthetic Square practice and application use the separately approved Vercel, Neon, and Square Sandbox resources in the [pilot plan](2026-12-01-private-appointment-pilot-158.md).

## Verification sequence

1. Use the actual signed-in Owner and Square Sandbox consent to authorize the intended test seller. Read the seller's locations through the OAuth token and use the Owner's location confirmation form. Verify that Square reports the chosen location active, USD, and card-capable and that AtmoShaper encrypted both tokens.
2. Open Checkout for one confirmed appointment as the buyer. Repeat the submission against the same appointment and verify that the original app operation, Square link, and Square order are reused. Complete the Square Sandbox payment and observe the automatic app receipt without invoking status recovery.
3. Grant collection to synthetic reception for the original Square merchant. Verify that an ungranted staff member cannot access the same collection path. For a separate confirmed appointment, open Checkout as authorized reception. Temporarily pause the dedicated Sandbox subscription and confirm the same Square order completes while the app has zero paid receipts. Invoke the reception status action, verify one receipt and one provider transaction, then restore and read back the dedicated subscription.
4. Use separate appointments for provider-backed decline and abandonment. A test card decline must leave the confirmed appointment unpaid. Opening a checkout and leaving it unpaid must preserve the booking without a paid receipt.
5. Request revocation of only the exact OAuth access token issued to this run. Verify Square refuses that token. Backdate only the synthetic connection's cached token expiry and exercise app-initiated refresh using the still-valid refresh grant. Confirm the original location remains available. Use deterministic simulation for the broader authorization revocation notification, which would otherwise invalidate all grants for the shared test seller and application.

Square Sandbox's hosted **Test Payment** control can simulate completed orders and provider events. Square says the hosted Sandbox page does not accept test-card details. If its provider control is unavailable, capture or decline only the verified Hosted Checkout order using documented Sandbox Payments API test sources and record that path. This authorization covers Sandbox only. [Square's hosted Sandbox guidance](https://developer.squareup.com/forums/t/unable-to-test-payment-flow-in-sandbox-for-square-hosted-checkout-page/27682) · [Square Sandbox Payments](https://developer.squareup.com/docs/devtools/sandbox/payments) · [Square single-token revocation](https://developer.squareup.com/reference/square/o-auth/revoke-token)

## Evidence

| Case | Execution mode | Result |
| --- | --- | --- |
| OAuth callback expiry | Simulation | Expired state cannot start exchange, and a state from another private workspace is denied. |
| Decline and timeout behavior | Simulation | Unpaid tenders leave no receipt. A lost checkout response creates at most one link and requires recovery of the original order. |
| Duplicate submission, replay, and reordered notification | Simulation | Concurrent submission makes one checkout request. Reopening keeps the same link. A delayed event and a replay preserve the confirmed appointment's one verified receipt. |
| Full authorization revocation notification | Simulation | An older signed revocation leaves the newer grant usable. A current valid revocation disables collection and clears both encrypted tokens and the expiry. |
| Hosted deployment and authorization start | Hosted provider sandbox | The isolated payment deployment served the Square route and rejected an unsigned request. The synthetic Owner signed in and opened Square OAuth. The app recorded a pending attempt. The Sandbox consent flow requires the approved seller dashboard session. |

The focused Square appointment and booking-policy suites passed 45 tests. The ticket still requires hosted authorization completion and settlement evidence.
