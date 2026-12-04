# Gift credit when booking

[Issue #219](https://github.com/dsbowersock/atmoshaper/issues/219) builds on the owner-recorded purchases and booking redemption ledger from #218. The integration base was `89221b425f4e3c12279390b796b06faa7095f66d`.

## Purchase and checkout

- Calendar owners record an already-paid USD gift purchase for a client account. The original practice and collecting account are captured at issuance. An exact receipt reference can be retried without adding money.
- A signed-in purchaser can apply one eligible gift balance to their own single appointment. Booking shows the available credit, the amount due, and the balance after booking. The server rechecks the service price, exact balance, purchaser, practice, and seller before reserving the slot and committing the reviewed terms.
- Pay-at-appointment collects the remainder under the booking's original merchant. Ordinary Stripe and Square checkout collect the stored USD remainder if the original seller is still verifiable.
- Full prepayment permits gift-only confirmation and mixed Stripe or Square checkout on an eligible collecting route. Online mixed checkout requires a remainder of at least $0.50. Deposit, card-to-reserve, class, grouped and delegated bookings use their existing payment policies.
- A mixed checkout reserves gift money in its booking transaction. Verified provider settlement commits the reservation. Failure, expiry, or cancellation before payment releases the reservation once. Late external payments follow original-merchant review.
- The ledger keeps the gift amount, original service total, reviewed balance, exact seller, and commitment ID. #220 can restore applied credit under the approved cancellation policy. Reservation release and cancellation-policy restoration are distinct operations.

## Verification

Verify the owner purchase and client checkout from the booking and Calendar screens on desktop and mobile. Use disposable PostgreSQL, an inert Stripe Checkout fixture, and focused Square adapter checks. Cover split payment, a fully covered booking with surplus credit, original seller and customer boundaries, duplicate checkout submission, failed settlement and retry. Replay the migrations on a clean database and a synthetic database containing an existing #218 package.
