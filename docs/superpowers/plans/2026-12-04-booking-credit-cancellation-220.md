# Credit restoration after cancellation or no-show

[Issue #220](https://github.com/dsbowersock/atmoshaper/issues/220) uses the applied pass, package, and gift redemptions from #218 and #219.

1. Let practice owners set the ordinary-cancellation notice and whether each cancellation or no-show returns credit.
2. Show the terms alongside the reviewed credit at checkout. Save the accepted terms on the exact redemption. At the exact cutoff, cancellation is ordinary. After the cutoff it is late. Use the client-facing start time.
3. Record the reason, time and restoration on the original redemption in the cancellation or attendance transaction. An eligible outcome returns one unit or the applied gift amount to the purchaser's original credit. An unpaid gift hold continues to use the existing release flow.
4. Keep the original Stripe or Square remainder, merchant, and refund authority on the current payment records. Credit restoration calls neither processor.
5. Verify on disposable PostgreSQL and in desktop and mobile Chromium through public appointment booking, My bookings, the Calendar appointment dialog, the class schedule and roster. Include policy changes after booking, retries, a settled mixed payment, a lapsed gift reservation, and an ordinary class-seat cancellation.

The policy applies to individually redeemed appointments and class seats. Gift credit is available for appointments. Legacy redemptions retain their prior treatment because they have no accepted credit-restoration terms. Calendar no-shows require the client-facing start to have arrived and the client to have no recorded check-in. A class no-show remains on the roster as attendance history.


## Local verification

The fresh migration replay and a populated upgrade preserved the prior gift and package balances, sale destination, and the external $22 remainder. Six concurrent attempts against one applied gift recorded one restoration. An incorrect purchaser or booking was refused. Retrying a reserved or released gift did not record an applied-credit outcome.

Desktop and mobile Chromium completed the class release, expired gift hold, late cancellation, and no-show cases at `d941a397`. Mobile also completed the mixed Stripe fixture there. The desktop mixed case passed alone at `7936f489` after the reconciliation with first-party discovery. The test returned the $50 gift once, preserved the $22 payment and seller, and repeated both the cancellation and provider notification. Earlier desktop mixed attempts encountered two host Chromium compositor traps. The browser fixture limits simultaneous pages and checks Calendar outcomes separately within normal booking limits.

The reconciled application passed 267 focused booking, Calendar, payment, and renderer tests, TypeScript, scoped lint, Prisma validation, and the complete 116-migration replay.
