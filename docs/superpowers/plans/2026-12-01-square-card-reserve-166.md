# Square card reservation acceptance

[Issue #166](https://github.com/dsbowersock/atmoshaper/issues/166) verifies Square's embedded card fields, the $0 initial reservation, and the separate reviewed no-show fee.

## Hosted verification sequence

1. In the approved isolated pilot, deploy the integrated correction and set `ATMO_APPOINTMENT_SQUARE_CARD_RESERVE_ENABLED=1` alongside the existing Sandbox settings. Verify the guarded Neon project identity and the deployment revision. In the synthetic Owner's Square settings, choose **Authorize Square card reservations** and reconnect the original seller. Read back both added customer permissions and the unchanged active USD card-capable location. Ordinary Square checkout uses its existing permission set. [Square Cards API permissions](https://developer.squareup.com/docs/cards-api/overview)
2. Coordinate a shared booking-settings window. Preserve the departure settings, booking payment mode, approval mode, and owner's existing policy acceptance. Use the synthetic buyer to create separate automatic and manual requests. Verify the automatic request is still held before card setup and the manual request offers setup only after the Owner approves it.
3. Load each booking's secure document in a browser. Verify the response has a fresh script nonce, the Square Sandbox origin is limited to the documented directives, and the card inputs belong to Square's frames. Confirm the original seller, location, and fee terms are visible and that leaving consent unchecked cannot submit. Use documented Sandbox values in Square's fields. Verify both bookings remain pending until the exact provider card is returned and matched. Compare the Square payment list and the app's receipts before and after each setup to verify $0. Record only counts and state transitions. [Square CSP requirements](https://developer.squareup.com/docs/web-payments/content-security-policy) · [Sandbox test cards](https://developer.squareup.com/docs/devtools/sandbox/payments)
4. Once both booking paths are recorded, restore and verify the synthetic settings. After the fixture's grace interval has elapsed, record a no-show and verify that action alone creates no charge. In the original Owner's review, explicitly charge one booking and waive the other. Independently verify the charged amount, USD, seller, original location, booking-scoped card, and operation. Recheck the waiver generated zero provider charges. Keep the saved-card verification and later fee evidence separate.
5. Clean up the synthetic OAuth grant and card/customer fixtures under the parent pilot cleanup. Keep any fee receipt needed by another pilot case until that case completes.

## Case evidence

| Case | Execution mode | Result |
| --- | --- | --- |
| Required Square CSP and OAuth permissions | Simulation | The buyer's card document uses a new nonce and the configured Square environment. Ordinary detail and reception requests use their original document policy. The card-reserve grant requests both customer scopes and setup rejects a grant missing either scope. |
| Approval, stale terms, decline, verification required, abandonment and expiry | Simulation | Manual setup cannot dispatch before approval. Stale terms and elapsed holds cannot save a card. An explicit decline clears the setup claim for a fresh buyer action, and ambiguous failures preserve the original claim for recovery. An abandoned hold has no submitted card, confirmation or payment. |
| Fee review and reconciliation | Simulation | The original grant and verified consent govern the app's fee decision. A confirmed decline remains unpaid and permits waiver. Concurrent decisions produce one terminal state and at most one provider charge. Duplicate or ambiguous charge responses remain tied to the original payment. |
| Embedded card save at $0 and later fee | Hosted provider sandbox | Pending the corrected isolated deployment, card-scope authorization and shared booking-settings window. |
