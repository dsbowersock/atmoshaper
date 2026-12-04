# Walk-in queue (#209)

[Issue #209](https://github.com/dsbowersock/atmoshaper/issues/209) adds a queue to the staff Calendar. The queue records on-site arrival, an optional countdown, and whether a client is waiting, left, or was booked.

1. Exercise the staff Calendar on desktop and mobile Chromium. Add named arrivals with and without countdowns, refresh, adjust or clear the timer, and mark an arrival left.
2. Keep entries scoped to the current workspace and the operator's location permissions. Store the arrival name, location, arrival time, deadline, status, and resulting appointment link. Link a waiting arrival to the current staff appointment composer.
3. Validate the selected provider, venue hours, service eligibility and required resource occupancy in the existing reservation transaction. Record the appointment and mark the walk-in booked together. An elapsed countdown leaves the arrival waiting. A repeated booking submit returns to the queue without creating another appointment.
4. Verify authorization and competing bookings through the real Calendar surfaces, with the public booking route and Requests as privacy boundaries. Replay migrations on disposable fresh and populated PostgreSQL databases. Use existing local synthetic browser infrastructure with provider activity disabled.
