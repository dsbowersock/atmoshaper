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

Both desktop and mobile Chromium verified the journey through publication,
including the rejection of an overlapping named room and the use of a
different room from a pool. Both devices also verified stale-price recovery,
a single staff approval, both reservations in Calendar, withdrawal from the
public picker, and retention of the accepted price and name in Manage booking.
The subsequent exact-replay and handoff protection changes passed their
focused checks. A combined desktop and mobile rerun of the final application
revision remains open before integration.

Application commit `b52de88b`, reconciled at `e6b5d34e` with integration
checkpoint `a2d45d29`, passed 164 focused checks with zero failures and skips.
These checks include a single synthetic Square payment hold, rollback on a
conflicting second provider, hidden provider rejection, exact unpaid receipt
replay, half-open room phase reuse, and both CI browser lanes. Changed-file
lint, TypeScript, Prisma validation, and the diff check also passed.

Fresh disposable PostgreSQL applied 108 migrations. An upgrade from 107
preserved existing catalog variants, a stored successive itinerary quote,
appointments, and two payment holds. Payment coverage used inert fixtures.
