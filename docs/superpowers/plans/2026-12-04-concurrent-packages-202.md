# Concurrent service packages

[#202](https://github.com/dsbowersock/atmoshaper/issues/202) lets a practice
publish a named combination of primary service variants and lets one buyer
reserve the whole package in one office visit.

1. Publish or withdraw a package through Calendar Services. Choose the lead
   variant and up to three other public primary variants. Check that distinct
   public providers and the configured resource windows can serve the group.
2. Use the existing availability solver with a shared client start, each
   provider's full occupied interval, and one joint room and equipment
   allocation. Respect fixed venue hours and actual room-move windows.
3. Review one itinerary of services, assignments, end times, and prices.
   Recheck the submitted combination and quote in the normal booking
   transaction. Use one booking group and the existing grouped payment,
   merchant, approval, receipt, and cancellation contracts.

## Verification seams

- Public availability covers simultaneous starts, provider eligibility,
  external occupancy, buffered intervals, and a feasible joint assignment
  when an overlapping pool would otherwise take a named resource.
- Public booking action covers shared checkout, stale terms, and rollback on
  the second write. Staff and buyer browsers cover publishing, one booking,
  Calendar approvals and the accepted itinerary on desktop and mobile.

## Local acceptance

Calendar Services supports one published package per lead variant, with two
to four primary variants per package. The public practice picker assigns
distinct eligible providers at a shared client start. The lead can follow
the client's provider preference. Resources are assigned across appointments
by their actual windows. Staff review, cancellation, and checkout use the
whole booking group. Standalone rescheduling and handoffs cannot move only
one of the package's reservations.

Both desktop and mobile Chromium verified publication, rejection when the
services need the same room, and a joint assignment using a room from a pool.
Both devices refreshed a stale price, obtained one staff approval, and saw both
Calendar reservations. The original itinerary and prices stayed available in
Manage booking after staff withdrew the package.

The integration reconciles practice booking limits and client eligibility
with the package solver and preserves exact successive-itinerary replay and
retained reservations. Package replay also checks the accepted collecting
business for each appointment. Focused checks verify one synthetic Square
hold, completed-workload limits for the second provider, and rollback after a
provider conflict or a workload rejection during the write.

Both package browser journeys passed at `52b10c0e4d24c48cd19ea82811bdacf9f38c9262`. The broader run passed ten cases before yielding Chromium. Its desktop client eligibility case timed out and passed unchanged on the reconciled candidate. The broader run also passed the three desktop successive-itinerary cases, both waitlist conversions, and mobile client eligibility.
The exact integration candidate `74c459d6f0f4650bf14ee5c445969e5beb79bdb6` passed 167 focused checks,
two CI lane checks for 51 specs and 102 project and spec pairs, TypeScript,
lint, and Prisma validation. The subsequent #196 correction is confined to
appointment series changes. The package and successive browser source
matches the verified source.

Fresh disposable PostgreSQL applied 109 migrations. The populated upgrade
from 107 preserved catalog variants, booking rules, a successive itinerary
quote, appointments, and two payment holds. Existing package fields are
empty, and existing practices retain their eligibility for new and returning
clients. Payment and email coverage used local fixtures.
