# Walk-in queue (#209)

[Issue #209](https://github.com/dsbowersock/atmoshaper/issues/209) adds a queue to the staff Calendar. The queue records on-site arrival, an optional countdown, and whether a client is waiting, left, or was booked.

1. Exercise the staff Calendar on desktop and mobile Chromium. Add named arrivals with and without countdowns, refresh, adjust or clear the timer, and mark an arrival left.
2. Keep entries scoped to the current workspace and the operator's location permissions. Store the arrival name, location, arrival time, deadline, status, and resulting appointment link. Link a waiting arrival to the current staff appointment composer.
3. Validate the selected provider, venue hours, service eligibility and required resource occupancy in the existing reservation transaction. Record the appointment and mark the walk-in booked together. An elapsed countdown leaves the arrival waiting. A repeated booking submit returns to the queue without creating another appointment.
4. Verify authorization and competing bookings through the real Calendar surfaces, with the public booking route and Requests as privacy boundaries. Replay migrations on disposable fresh and populated PostgreSQL databases. Use existing local synthetic browser infrastructure with provider activity disabled.

## Initial verification

Application and browser source `a7c8d38c28dceb26d0939543837138ce7353bdc6` was committed from `ccf7174a341e144d8afac60472ba0ed8e714a5fe`. All four exact-source walk-in cases passed in desktop and mobile Chromium. They covered arrival, countdown persistence and expiry, scoped visibility, provider hours and busy time, occupied resources, venue hours, booking contention, and the separate advance waitlist. Both ordinary Calendar location permission cases also passed. The two refund cases require a separate payment fixture.

The eight focused Calendar suites, 155 browser harness checks, lint, TypeScript, and Prisma generation and validation passed. Fresh PostgreSQL replayed 98 migrations. The populated upgrade applied the walk-in migration and retained the existing appointment, venue and advance waitlist entry. The new queue started empty and accepted a synthetic waiting arrival with a deadline.

The advance waitlist and public booking surfaces did not receive walk-in identity or queue records. The local fixtures used disabled external providers.

## Shared resource verification

Application and browser source `ef503b404bdada0b9df3fcd0becb1cd56175c26f` was reconciled with [#191](https://github.com/dsbowersock/atmoshaper/issues/191) at `886105438ac3d094e8754fc1f1b49757f8c56118`. The booking uses the shared service catalog and resource allocation locks. Calendar reserves the actual items and updates the arrival to Booked in one transaction. The walk-in page is included in the existing server-session authority check.

All six cases passed on the exact application and browser source across desktop and mobile Chromium. The walk-in booking selected the available member of the room pool alongside the required named warmer. Concurrent attempts at different eligible times produced one appointment. The public resource-pool case continued to allocate one remaining room to one contender and show the assigned items on the staff Calendar.

Eleven focused suites passed, including the server-session authority and existing booking and waitlist traffic checks. The 155 browser harness checks verified the combined 43-spec and 86-pair CI manifest. Lint, TypeScript, Prisma generation and schema validation passed. Fresh PostgreSQL replayed 100 migrations. The populated upgrade applied the single walk-in migration and preserved the existing fixed-venue appointment, advance waitlist entry, pool membership and actual resource booking. The new queue accepted a synthetic waiting entry with a deadline after the upgrade.
