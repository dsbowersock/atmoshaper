# Calendar booking reports

[Issue #225](https://github.com/dsbowersock/atmoshaper/issues/225) adds a read-only report to the selected Practice Calendar. It starts from integrated #211 and #224 at `5b30e93d7d48f45b8c12e81e1314d0ee4223f806`.

## Report rules

- Use an inclusive practice-local date range. Count one appointment occurrence by its client-facing start, with a breakdown by recorded outcome and source. Show future requested and confirmed occurrences by their client-facing times.
- Use the Calendar reservation intervals, with buffers and travel, for provider time. Add completed intervals and active reservations, merge provider overlaps, clip to the selected dates, and compare the overlap with configured provider hours. Resolve named schedules, weekly rules, and overrides through the same rules as booking.
- Apply the current Calendar view grant to every appointment and the history used to identify repeats. Where the full practice is visible, use configured schedules for Calendar providers, including providers who only take staff bookings, for the utilization percentage. Location-limited staff see reserved time in their scope because weekly provider hours do not carry location grants.
- Attribute walk-ins, imports, and explicit waitlist conversions or claims from their existing records. Otherwise preserve the stored client or staff source. Identify repeat bookings from a prior ended confirmed or completed appointment for the same client in scope, using the same eligible outcomes as Book again. Exclude imports, delegated attendees, and replacement groups from the repeat count. The self-service Book again flow opens the same current offer, so this metric describes recorded repeat appointments.
- Render counts, Calendar times, outcomes, and source labels. Keep client and staff identities, free-text titles, contact or clinical data, and appointment identifiers inside the existing Calendar or server boundary.

## Verification

- Exercise the report calculation for date windows, status and source reconciliation, local-day boundaries, overlaps, and bookings outside scheduled hours.
- Start at normal staff Calendar in desktop and mobile Chromium using disposable PostgreSQL. Verify date selection, future rows, recorded outcomes, source counts and utilization. Verify that owner, therapist, view-only staff and unauthorized roles see only their allowed report data.
- Run the scoped report, Calendar, and self-service regressions, lint, TypeScript, and diff checks. Reconcile with the current integration tip and record the verified range before handoff.

## Local verification receipt

The browser run exercised runtime `686b6c6a2c3c45bdaf198dcdded8d8de55644ecd` with `f0d3f9f79532f514a2a8dd0fdd3349203b910cbf` merged. Desktop and mobile Chromium passed against the disposable PostgreSQL fixture. Both devices opened Booking reports from staff Calendar, changed the date range, and verified the upcoming timeline including an appointment whose UTC date fell on the following day.

The owner's nine appointments reconciled to five confirmed, one requested, one completed, one cancelled, and one no-show. Six appeared in the future timeline. Recorded sources reconciled to three client bookings, three staff bookings, one waitlist booking, one walk-in, and one import. The owner saw two rebookings. The east-only staff member saw seven appointments, four future bookings, and one rebooking. That member's view did not count the earlier completed west visit or expose practice-wide schedule minutes. The west-only therapist saw one appointment. Revoking staff visibility took effect on reload, and an owner of a different practice could not open the report.

The owner's 280 reserved minutes included the clipped cross-midnight reservation and wider Calendar reservation windows. Of 300 configured provider minutes, 160 overlapped the reservations for 53.3% utilization. The fixture includes named hours, a holiday closure, an override for a provider who only takes staff bookings, and overlapping intervals. The focused checks independently covered clock changes and preservation of the date window.

The report reconciles appointment records owned by the selected practice. Calendar may also display appointments owned by another practice as a read-only transfer projection for the receiving owner. The projection does not add an appointment, capacity use, or booking source to the receiving practice's report.

The focused suites passed 52/52, the CI lane inventory contract passed, and targeted lint, TypeScript, and diff checks passed. The desktop dev server logged chunk-load messages during context teardown after the final assertion. Both browser projects completed successfully.

The branch reconciled to the current integration tip `51cf1d42e5666c85c45841c092f0824f11dd93e0`, including the separately verified client calendar export. The reconciled code head `7f3dad4f5580c17f9af8290175140900b373d32f` passed 55 focused checks, the browser lane contract, changed-file lint, TypeScript, and diff checks. All report application and test paths match the source that passed both browser projects. Independent browser verification of the combined tree is a separate integration check.

## Independent integration verification

The independent review identified that ordinary appointments can remain confirmed after they end and still qualify for Book again. The correction uses the same eligible outcomes in the report and client booking flow. The report counts repeat appointments only if the earlier appointment ended before the new appointment was booked and remains visible to the staff member.

Exact source `9aa8c888d725cef83e192693d9531382d7ba4f63`, reconciled with verified gift-credit receipt `0d4e343bfc6cf451c257796d89578fb441ff91b2`, passed all four desktop and mobile Chromium cases on disposable PostgreSQL. The staff report cases verified current permissions, the selected local dates, source and outcome totals, and reserved and scheduled minutes. Both client cases booked again after a past confirmed appointment and observed two repeat bookings in the staff report. The combined source passed 82 focused checks, the browser lane contract, changed-file lint, TypeScript, and diff checks.
