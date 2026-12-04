# Schedule changes that open appointments

[Issue #182](https://github.com/dsbowersock/atmoshaper/issues/182) extends the exact waitlist opening flow from #180 and #183.

## Mutation and offer

- Snapshot displaced provider and resource intervals in the locked Calendar move or block cancellation. Give each committed staff move its own release identity. A client replacement releases its original reservation only when the replacement is confirmed, including approval and processor confirmation.
- Capture affected working dates and their resolved intervals before creating weekly hours, a named schedule, or an open override. Compare the result after the edit under the same provider lock. The pre-edit intervals let matching distinguish newly available times from times already on the booking grid, including prep time, add-ons, and changes to the grid itself.
- Commit release intents with the scheduling write. Dispatch after commit using the existing first-come or timed release mode. Use the public sequence solver and the existing exact-opening claim and reservation authority. The dispatch path checks current service eligibility, provider hours and workload, required rooms, resource and provider conflicts, and applicable booking policy.

## Waitlist notice

The nullable minimum notice uses the normal public booking notice when blank. A saved shorter value applies at release, exact-link display, timed offer expiry, and booking submission. The ordinary public availability search keeps its existing notice rule.

A waitlist claim must leave 15 minutes for manual approval before the first occupied interval. When approval precedes card setup or payment, the existing 36-minute checkout minimum follows the approval period. The payment flow still uses its existing configured hold duration and replay rules. An imminent timed offer ends by the same effective claim deadline.

## Verification

- Run the schedule-change and client replacement browser specs in desktop and mobile Chromium with the disposable database and loopback SMTP. Observe the exact link after new hours, removed blocks and confirmed moves. Verify that an occupied room and the normal notice suppress notices, and that a short-notice claim does not change the ordinary availability search.
- Run the existing first-come and timed offer suites as regression coverage. Exercise deadline boundaries and ordinary payment and card-setup handoff through the focused synthetic booking and payment tests.
- Apply the nullable cutoff migration on both an existing disposable fixture and a fresh database. Verify typechecking, lint, and the exact browser lane inventory.
