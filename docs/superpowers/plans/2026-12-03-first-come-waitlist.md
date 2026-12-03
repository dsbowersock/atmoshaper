# First-come cancellation email for #180

[Issue #180](https://github.com/dsbowersock/atmoshaper/issues/180) adds the first cancellation release mode for appointment waitlists.

## Release and claim

- The client cancellation and staff request decline paths capture the original Calendar reservations under the scheduling locks. The transaction commits a release record. After commit, the public booking engine matches open entries without extending the cancellation locks. A match uses the saved service and add-ons, the complete client-facing window, required provider and location, the published roster, notice rules, workload checks, and provider and resource occupancy. The preference guides selection among eligible openings.
- Each notice records one exact sequence per recipient and cancellation. The booking engine rechecks that sequence before delivery and when the recipient opens or submits the link. Account recipients sign in as the intended client. Guests use the emailed opening and book with the recipient address.
- The first claimant enters the ordinary booking transaction. It reserves the full Calendar interval and determines the payment or approval state. The durable claim lets the winner see the result after availability refreshes. Appointment management uses the existing account and guest access rules.
- SMTP runs after commit. Transactional uniqueness and a recorded dispatch attempt prevent duplicate mail on repeated cancellation. A definitely unattempted message is eligible for retry when the cancellation is replayed. An ambiguous SMTP attempt retains its dispatch record.

## Verification and follow-up

- Extend the appointment waitlist browser journey with a disposable local database and a loopback SMTP receiver that accepts synthetic addresses. Verify required windows, repeated cancellation, recipient access, two simultaneous claims, the resulting approval request, and its management link on desktop and mobile.
- Exercise the same public booking action with synthetic card-reserve and full-prepayment fixtures. Check that an altered opening fails before reservation and that a valid claim reaches the ordinary payment hold with the reviewed terms.
- Schedule-change releases, timed holds, and matching-booking entry conversion are tracked by #182, #183, and #181.
