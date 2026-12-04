# Pass and package redemption in booking

[Native ticket #218](https://github.com/dsbowersock/atmoshaper/issues/218) starts at integration commit `88925cd232cd86eebd09baa19219ee3f1daeb3ee`. The parent specification calls for prepaid passes and packages, a visible balance, and buyer and merchant reconciliation across retries.

## Implementation

1. Record the practice owner's attestation of an already completed purchase for an existing signed-in client. Bind the units to a specific service variant, appointment or class eligibility, currency, and the practice's exact collecting business. Record the operator and an operator-supplied receipt reference. Scope repeat submissions by practice and receipt reference.
2. Offer eligible units at review for a single self-booked appointment or an individually reserved priced class seat. A unit covers the service in full. Retain the full service price and the original collecting business on the receipt. Deposit, card-to-reserve, replacement, and group or multi-attendee flows use their established payment and consent paths.
3. Recheck the purchaser, scope, current price, collecting business and availability in the existing reservation transaction. Decrement by conditional update, then record separately linked immutable redemption evidence. Reuse the accepted booking or the same class enrollment on a retry.
4. Prevent ordinary Stripe and Square checkout from charging the same service again. Show the pass or package on the buyer receipt and the staff class roster. Preserve redemption history for the later cancellation-policy ticket #220.

## Verification

Use signed-in desktop and mobile booking and staff Calendar. Cover remaining units, retries, contention, ineligible purchases and the original class capacity and payment boundaries. Use a disposable loopback database and inert payment configuration. Verify fresh and populated schema upgrades locally.

## Local verification receipt

The implementation reconciles with the concurrent-services integration at `ede63167ad6ae8ea7887b6db287f5edb6e832951`. The purchase and redemption retain the payment provider, immutable merchant reference, seller identity digest, and the exact Calendar commitment. The amount due is zero for an eligible single appointment or individual priced class seat. The recorded service price remains available for reconciliation.

The focused run passed 217 tests across booking, scheduling, class capacity, Stripe, Square, account ownership, and the request-scoped session boundary. TypeScript, changed-file ESLint, Prisma generation and validation, and the browser lane inventory passed. Fresh PostgreSQL applied 110 migrations. A populated upgrade preserved the existing practice and Calendar event and opened empty credit and redemption ledgers.

Pinned desktop and mobile Chromium both passed on the concurrent-services base. The journey recorded purchases from the owner form, replayed the same receipt reference, refused a different purchaser's selection, and raced two distinct appointment openings for the last unit. It recovered a class reply lost after commit, returned the same seat receipt on retry, and verified the staff roster and zero remaining balances.

The Stripe deposit integration retained separate deposit and card consent. The merged flow passed the desktop and mobile cases after preserving the reviewed class selection through a form reset. The lost-response test verifies the committed seat response before returning a synthetic HTTP failure. Retry returns the saved receipt and the staff roster shows one seat. The combined focused run passed all 219 tests. Fresh and populated migration checks passed through 111 migrations.

The final branch also includes the provider-offer integration at `c5393ec4f0b8b6d5d6e8bc9388d6a23095e04773`. The appointment credit review now receives the selected offer's price and currency, and replay requires both the original provider-offer quote and the original redemption. The class action and payment guards are the ones exercised on both devices. The provider-offer merge passed 238 focused tests, TypeScript, changed-file ESLint, and the browser lane inventory. Fresh and populated PostgreSQL checks passed through 112 migrations. The last combined changes to the appointment catalog and offer path are available for the integration browser follow-up.
