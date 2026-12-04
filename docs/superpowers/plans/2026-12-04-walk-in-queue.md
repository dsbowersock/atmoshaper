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
