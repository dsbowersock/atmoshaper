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
