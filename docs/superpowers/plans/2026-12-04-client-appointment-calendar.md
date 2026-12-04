# Client appointment calendar export

[Issue #230](https://github.com/dsbowersock/atmoshaper/issues/230) lets a confirmed client add an appointment to a personal calendar. Booking receipts lead to the existing **Manage booking** flow. Signed-in clients can also open the appointment from **My bookings**. The separately verified guest attendance page gives a delegated guest the same download for their scoped appointment.

## Implementation

1. Offer **Add to calendar** beside the accepted arrival and finish. An appointment in a group has its own file and event identity. Access comes from the account, the guest management link, or the delegated attendance link used to open the page.
2. On download, authorize the current credentials and read the current appointment from the same database snapshot. Require a confirmed appointment and Calendar reservation, including confirmed group and checkout state where applicable. Validate guest credentials in the action body so a download URL carries no capability.
3. Export one iCalendar event using the appointment's accepted arrival and finish as UTC instants. The calendar program can display its own local time even during a daylight-saving transition. Use an opaque, stable UID, fold its content line, and keep the title and description generic. The file carries no service, practice, attendee, address, note, payment, or credential fields. [RFC 5545](https://www.rfc-editor.org/rfc/rfc5545)

## Verification

- Serializer seam. Compare fixed UTC literals at a daylight-saving fallback, inspect line folding and the generic fields, and verify stable identity across changed times and invalid-interval denial.
- Browser seam. Check downloads from **My bookings**, guest management and delegated attendance on desktop and mobile. Use synthetic data that distinguishes client arrival and finish from the practice's wider reservation. Verify a requested booking, expired link, unrelated account, and cancellation while the details page remains open.
- Run the focused booking and browser-harness tests, changed-file lint and TypeScript. Use the disposable loopback database with the existing provider-disabled browser harness.
