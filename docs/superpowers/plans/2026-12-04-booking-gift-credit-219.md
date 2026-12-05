# Gift credit when booking

[Issue #219](https://github.com/dsbowersock/atmoshaper/issues/219) builds on the owner-recorded purchases and booking redemption ledger from #218. The integration base was `89221b425f4e3c12279390b796b06faa7095f66d`.

## Purchase and checkout

- Calendar owners record an already-paid USD gift purchase for a client account. The original practice and collecting account are captured at issuance. An exact receipt reference can be retried without adding money.
- A signed-in purchaser can apply one eligible gift balance to their own single appointment. Booking shows the available credit, the amount due, and the balance after booking. The server rechecks the service price, exact balance, purchaser, practice, and seller before reserving the slot and committing the reviewed terms.
- Pay-at-appointment collects the remainder under the booking's original merchant. Ordinary Stripe and Square checkout collect the stored USD remainder if the original seller is still verifiable.
- Full prepayment permits gift-only confirmation and mixed Stripe or Square checkout on an eligible collecting route. Online mixed checkout requires a remainder of at least $0.50. Deposit, card-to-reserve, class, grouped and delegated bookings use their existing payment policies.
- A mixed checkout reserves gift money in its booking transaction. Verified provider settlement commits the reservation. Failure, expiry, or cancellation before payment releases the reservation once. Late external payments follow original-merchant review.
- A mixed request awaiting practice approval expires once it is too late to open the minimum checkout window. The expiry sweep releases its slot and reserved gift balance under the same lock used for payment settlement.
- The ledger keeps the gift amount, original service total, reviewed balance, exact seller, and commitment ID. #220 can restore applied credit under the approved cancellation policy. Reservation release and cancellation-policy restoration are distinct operations.

## Verification

Verify the owner purchase and client checkout from the booking and Calendar screens on desktop and mobile. Use disposable PostgreSQL, an inert Stripe Checkout fixture, and focused Square adapter checks. Cover split payment, a fully covered booking with surplus credit, original seller and customer boundaries, duplicate checkout submission, failed settlement and retry. Replay the migrations on a clean database and a synthetic database containing an existing #218 package.

## Local results

Application head `281c30b7f7c6c673ee85f381bdea11e59b13b183` incorporates the integrated Square deposit head `528592d1`. Both Chromium projects passed the gift journey and the neighboring pass and package journey. The gift journey checked a $50 gift plus a $22 Stripe payment, a $100 gift covering the visit with $28 left, exact booking replay, duplicate payment notifications, and the staff Calendar entry.

A total of 174 focused tests passed across booking, waitlist, card and prepayment, provider ingress, and reception. The Square test verified a single remainder checkout and settlement at the original location. The ordinary Stripe test verified that both buyer and reception see the reduced amount and that a reconnected account cannot charge it. TypeScript, scoped ESLint, Prisma validation, and clean and populated upgrade migrations passed. The upgrade preserved the prior package balance, original merchant, and commitment.

The approval expiry correction at `a33e0f98` restores the balance of obsolete mixed requests. The focused regression races two sweeps and retries, checking one release while future requests, ordinary approvals, and applied credit retain their existing state. Both Chromium projects passed the separate browser case at `1ac58bd1`. Each submitted a manual request, advanced the fixture clock past the approval cutoff, and checked that the $28 balance returned once with zero Stripe Checkout starts. Square mixed checkout now links to the same booking management page as Square deposits.

Processor results come from the controlled Stripe fixture and in-process Square adapter. Any processor sandbox acceptance uses a separately approved test environment.
