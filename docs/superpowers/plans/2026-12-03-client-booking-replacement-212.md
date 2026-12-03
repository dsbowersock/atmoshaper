# Client booking replacement

[Issue #212](https://github.com/dsbowersock/atmoshaper/issues/212) extends My bookings and the existing guest management link. A customer chooses a fresh public booking time and reviews the applicable provider, location, price, cancellation terms and payment terms. The original accepted appointment stays on the Calendar until the replacement is confirmed.

## Implementation

1. Verify the original through the existing signed-in or guest capability read. Keep the guest token in the URL fragment and send it to the server through the existing action boundary. Start a replacement from the original service when it remains public.
2. Reuse the public service and availability picker, reservation rules and checkout. Check the provider and interval selection, quoted service prices, location and cancellation policies at submission. Store the original anchor and bind both appointments to their reviewed schedule and terms.
3. Retain the original for pending staff review or payment. Staff review of a replacement covers the entire group. Recheck the source and release its Calendar rows and resource reservations inside the transaction that confirms the new group. Preserve the source's accepted snapshots and audit the move.
4. Leave the original in place when a time is lost, the practice declines, payment fails or the payment hold expires. If the original or the accepted replacement changes before a successful payment arrives, use payment review for the received payment and release the proposed replacement. Saved-card setup uses its existing release path in this case.
5. Handle source appointments with recorded payment activity or a saved-card authorization through staff. The existing merchant, refund and consent paths govern those records. Guests use their verified guest identity and eligible guest booking rules. Where a practice requires online payment or an account, guests can contact the practice.

## Verification

- Exercise changed provider, location, price and terms from the guest management link on desktop and mobile.
- Exercise a conflicting replacement and multi-service manual decline and approval through My bookings and the staff Calendar.
- Exercise failed and verified payment, replay, and original changes at the synthetic settlement boundary. Preserve receipt attribution and existing ordinary booking behavior.
- Apply the schema update to a disposable localhost fixture. Run Prisma validation, TypeScript, lint and the relevant booking and payment checks.
