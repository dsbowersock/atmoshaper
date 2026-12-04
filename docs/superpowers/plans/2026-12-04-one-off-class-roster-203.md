# One-off class booking and attendance

[Issue #203](https://github.com/dsbowersock/atmoshaper/issues/203) introduces account-backed enrollment for a single class session. Owners and staff publish through Calendar using a class-eligible service, an instructor, an active practice room, and a positive capacity. The legal and branded practice booking pages show upcoming client-facing classes when public access and scheduling entitlement allow it. Staff and the assigned instructor open the roster from its Calendar event and record reserved, checked-in, attended, or no-show status.

## Reservation and admission

- Add a nullable room reference to `CalendarClass` and retain the legacy free-text labels. A class needs a structured room reservation for online enrollment.
- Use the existing provider and resource scheduling locks for class creation. Reserve the instructor, selected room, and the service's named resources across the full session and its buffers. Present attendees with the session time after setup and before teardown.
- Recheck current public practice and instructor access, active booking state, and the displayed session time when a signed-in client submits. Lock the class row while reading enrollment and creating the seat. A unique class/client constraint makes repeated submissions return the original reservation.
- Restrict roster access to current owners, staff, and the assigned instructor. Attendance keeps the participant's seat and writes only an operational status. Moving a class with participants requires a dedicated change workflow.
- Keep recurring schedules, courses, class waitlists, group payment, and attendee communication in their downstream tickets.

## Local verification

Use a disposable database to test the additive migration and the desktop and mobile Chromium journeys. Publish a one-seat class, submit two synchronized requests, and verify one roster entry. Reload the participant receipt and the recorded attendance. Verify an unrelated account cannot view the roster. Attempt both a room-only and an instructor-only scheduling conflict in each direction using the existing public appointment picker and Calendar class form.
