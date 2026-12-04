# Pass and package redemption in booking

[Native ticket #218](https://github.com/dsbowersock/atmoshaper/issues/218) starts at integration commit `88925cd232cd86eebd09baa19219ee3f1daeb3ee`. The parent specification calls for prepaid passes and packages, a visible balance, and buyer and merchant reconciliation across retries.

## Implementation

1. Record the practice owner's attestation of an already completed purchase for an existing signed-in client. Bind the units to a specific service variant, appointment or class eligibility, currency, and the practice's exact collecting business. Record the operator and an operator-supplied receipt reference. Scope repeat submissions by practice and receipt reference.
2. Offer eligible units at review for a single self-booked appointment or an individually reserved priced class seat. A unit covers the service in full. Retain the full service price and the original collecting business on the receipt. Card-to-reserve, replacement, and group or multi-attendee flows retain their existing payment paths.
3. Recheck the purchaser, scope, current price, collecting business and availability in the existing reservation transaction. Decrement by conditional update, then record separately linked immutable redemption evidence. Reuse the accepted booking or the same class enrollment on a retry.
4. Prevent ordinary Stripe and Square checkout from charging the same service again. Show the pass or package on the buyer receipt and the staff class roster. Preserve redemption history for the later cancellation-policy ticket #220.

## Verification

Use signed-in desktop and mobile booking and staff Calendar. Cover remaining units, retries, contention, ineligible purchases and the original class capacity and payment boundaries. Use a disposable loopback database and inert payment configuration. Verify fresh and populated schema upgrades locally.
