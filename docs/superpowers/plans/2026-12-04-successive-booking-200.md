# Successive multi-service visits

[#200](https://github.com/dsbowersock/atmoshaper/issues/200) adds a multi-service
visit to the public practice booking page. A client chooses a first service
and up to three distinct successive primary variants, in order. Each service
requires an explicit eligible public provider. With team sequences disabled,
the same provider must serve the complete visit. The group shares one office
location, purchaser, approval and checkout. Existing add-on, couples, mobile,
and exact waitlist forms keep their original descriptors. The public
practitioner landing page keeps its single-practitioner entry.

## Implementation

1. Carry the ordered service and provider selections through the public picker,
   the existing bounded availability route and both of its caches. The shared
   solver places each reservation after the previous reservation, including
   prep, processing and cleanup. The arrival uses the normal slot grid.
   Later services can start off that grid when their actual intervals fit.
2. Show the client-facing start and finish, provider and current price for each
   service and the total. The selected itinerary key binds the price and
   currency per item, the ordered assignments, client times and location.
   Existing ordinary option keys retain their format.
3. Re-solve the submitted arrival in the booking transaction and reuse the
   scheduling locks, resource allocator, appointment snapshots and grouped
   merchant checks. Pay-at-appointment and the existing online payment modes
   follow the practice's rules. Online checkout requires one collecting
   business. The group snapshots the accepted successive option key. A replay
   compares the original key and every provider assignment. Existing booked
   rows require no backfill.
4. Staff see each provider's reservation in Calendar. A manual request is
   approved or declined as one visit by staff with access to its appointments.
   The visitor can see each service and its accepted price in Manage booking.
   The ordinary replacement and Calendar drag paths exclude successive visits
   so they cannot move only part of the itinerary. [#201](https://github.com/dsbowersock/atmoshaper/issues/201)
   owns itinerary changes. [#202](https://github.com/dsbowersock/atmoshaper/issues/202)
   owns concurrent packages.

## Verification seams

- Public availability and booking action cover the exact assignments, per-item
  times and prices, staff and room conflicts, stale terms, idempotent replay,
  and rollback on the second reservation.
- Public booking, Manage booking and staff Calendar on desktop and mobile use
  disposable PostgreSQL. The online checkout test uses the inert Square
  fixture and its recorded hold.
- Fresh migration replay and an upgrade with an existing booking verify
  persistence compatibility.

## Local verification

Application candidate `1d88e972fc458477c12911388e2459de93586dbf` passed desktop
and mobile Chromium. On each device the buyer selected the two eligible
providers, reviewed the buffered schedule and the $100 itinerary, received
a stale-quote rejection after the second service price changed, and accepted
the new $105 itinerary at the original arrival. One staff action confirmed
both appointments. The guest management link showed their accepted client
times and prices, and Combined Calendar showed both room reservations.

The 130 focused cases passed, including private room availability, provider
eligibility and cache scope, a synthetic Square hold with one frozen total,
replay, and complete rollback after the later provider conflicted. The lane
inventory verifies 48 specs across 96 device and spec pairs. TypeScript,
changed-file lint, Prisma validation, and the diff check passed. Fresh
PostgreSQL replayed all 107 migrations, and an upgrade from 106 preserved the
existing booking-group, appointment, and prepayment snapshots.
