# Change one service on a successive itinerary

[Issue #201](https://github.com/dsbowersock/atmoshaper/issues/201) extends the
signed purchaser’s My bookings details. Start from the confirmed future visit,
select one component and choose a published replacement that its booked provider
can offer. Review the entire resulting visit, with prices, provider labels,
arrival and finish, cancellation terms, payment arrangement and collecting
business. The signed guest management link keeps its existing capabilities.

## Scheduling and preservation

1. Reuse the account booking loader and the existing successive scheduling
   solver inside the booking transaction. Keep the arrival and location. A
   shorter service keeps the original times for subsequent appointments. A
   longer service can shift following appointments when they still fit. Those
   appointments retain their accepted service, price, cancellation terms,
   provider, and actual room allocations.
2. Verify the client’s booking revision and recompute the reviewed schedule,
   including buffered provider and resource windows, current location hours,
   membership and service eligibility, rest, capacity, and private busy blocks.
   Acquire the same practitioner, practice, catalog, event and resource locks
   as Calendar writes. Stage affected event intervals inside the transaction
   to accommodate the database’s immediate provider exclusion constraint.
3. Preserve the appointment, event, service-item, and booking group identities.
   Leave the group’s original acceptance key on the original request. Record
   the previous and accepted terms in Calendar audit history. An exact retry
   uses the stored acceptance receipt and creates no additional change.
4. Confirm edits when the practice allows automatic approval. For pay at
   appointment, the purchaser can accept a changed price. A settled grouped
   Stripe or Square payment can cover a replacement at the same component
   price and currency with the original verified seller and payment anchor.
   Pending, ambiguous, separately paid, mismatched seller, and card-reserve
   visits require practice handling, as do new approvals and price adjustments
   to a settled payment. The edit never charges, refunds, or changes a card
   authorization.

## Verification

- The shared scheduling seam verifies that a shorter replacement can use a
  different room while an unpublished retained item keeps its original slot,
  actual room and amount.
- Run the existing successive browser lane on desktop and mobile. The signed-in
  cases cover ownership, overlapping old and new reservations, a competing
  room, a stale review after price and cancellation policy changes, concurrent
  review revisions, retry, and retained terms and identity. The payment fixture
  uses a synthetic settled receipt with no provider connection.
- Run focused booking, payment and browser-harness tests, TypeScript, changed
  lint, and migration replay on disposable local PostgreSQL.

### Local receipt

Application candidate `fdee0d8d2cb195a639880f87215358f90bf07aa5` includes the
verified #229 integration at `a2d45d29`. All six successive-booking browser
cases passed on desktop and mobile. The signed-in cases detected a competing
room reservation, rejected stale terms and a competing edit, preserved the
earlier accepted policy, and accepted the exact retry without a second write.
A synthetic settled Stripe receipt, its original anchor, and its merchant
relationship remained identical after both failed and successful changes.
The developer server logged closed-stream messages during replay. The browser
assertions and persisted results passed.

The 116 focused booking, scheduling and payment checks passed. They include
the original Square receipt, a mismatched Square location, a changed amount,
and card-reserve and unsettled-payment guards. All 162 pinned browser-harness
checks passed. TypeScript, changed-path lint, Prisma validation, and the diff
check passed. A fresh disposable database applied all 107 existing migrations.

### Original request replay

The independent review found that replay of the original booking form still
compared the original services to the edited appointment rows. Replay now
matches service and provider assignments against the accepted sequence key and
checks the collecting business against the original appointment snapshots.
The unchanged pay-at form returns the existing management link and updated
times. The prepaid form returns the original payment anchor. Changed service,
provider, or seller submissions return a conflict without creating any
reservations or payment work. All 43 public booking create-action tests passed.

### Combined verification with practice booking policy

Application and fixture source `c7f7d1cd1f4c214f74d9e737fbfe061dd3ae8e45`
includes the practice booking policy correction at `88c0ed42`. The shared
workload calculation includes completed visits and counts the original
itinerary only through the proposed appointments. Desktop and mobile passed
all eight cases across the original successive booking, pay-at and settled
Stripe edits, and completed-workload journeys. The replay fixture logged
closed-stream messages in the development server and passed its browser and
persisted-state assertions.

All 159 focused checks and 162 pinned browser-harness checks passed with
TypeScript, changed-path lint, Prisma validation, and the diff check. The
disposable PostgreSQL database replayed all 108 migrations. Fixture cleanup
left zero matching synthetic practices or Stripe receipts.
