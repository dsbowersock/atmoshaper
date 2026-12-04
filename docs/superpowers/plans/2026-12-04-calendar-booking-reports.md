# Calendar booking reports

[Issue #225](https://github.com/dsbowersock/atmoshaper/issues/225) adds a read-only report to the selected Practice Calendar. It starts from integrated #211 and #224 at `5b30e93d7d48f45b8c12e81e1314d0ee4223f806`.

## Report rules

- Use an inclusive practice-local date range. Count one appointment occurrence by its client-facing start, with a breakdown by recorded outcome and source. Show future requested and confirmed occurrences by their client-facing times.
- Use the Calendar reservation intervals, with buffers and travel, for provider time. Add completed intervals and active reservations, merge provider overlaps, clip to the selected dates, and compare the overlap with configured provider hours. Resolve named schedules, weekly rules, and overrides through the same rules as booking.
- Apply the current Calendar view grant to every appointment and the history used to identify repeats. Where the full practice is visible, use configured schedules for Calendar providers, including providers who only take staff bookings, for the utilization percentage. Location-limited staff see reserved time in their scope because weekly provider hours do not carry location grants.
- Attribute walk-ins, imports, and explicit waitlist conversions or claims from their existing records. Otherwise preserve the stored client or staff source. Identify repeat bookings from a prior completed visit for the same client in scope. Exclude imports, delegated attendees, and replacement groups from the repeat count. The self-service Book again flow opens the same current offer, so this metric describes recorded repeat appointments.
- Render counts, Calendar times, outcomes, and source labels. Keep client and staff identities, free-text titles, contact or clinical data, and appointment identifiers inside the existing Calendar or server boundary.

## Verification

- Exercise the report calculation for date windows, status and source reconciliation, local-day boundaries, overlaps, and bookings outside scheduled hours.
- Start at normal staff Calendar in desktop and mobile Chromium using disposable PostgreSQL. Verify date selection, future rows, recorded outcomes, source counts and utilization. Verify that owner, therapist, view-only staff and unauthorized roles see only their allowed report data.
- Run the scoped report, Calendar, and self-service regressions, lint, TypeScript, and diff checks. Reconcile with the current integration tip and record the verified range before handoff.
