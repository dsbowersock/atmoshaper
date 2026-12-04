# Appointment check-in and service progress

[#210](https://github.com/dsbowersock/atmoshaper/issues/210) adds an appointment-level check-in through Calendar, My bookings and the existing signed guest management link. Calendar operators can select an authorized appointment, record arrival and start service in that order.

## Booking and Calendar behavior

- A confirmed appointment needs a confirmed, blocking Calendar reservation and settled booking requirements. Terminal appointments and visits with unresolved handoffs cannot change active progress. Calendar owners and staff manage visits within the selected practice. Therapists manage progress for their assigned visits. Other-practice commitments remain anonymous busy intervals.
- Check-in opens 30 minutes before the client-facing arrival and closes at the displayed appointment finish. This uses the recorded client interval, which can differ from the full staff and resource reservation. A checked-in visit can start service while it remains an active reservation.
- The migration adds nullable arrival and service-start timestamps to existing appointments. A database constraint enforces their order. A successful transition records an operational audit entry, and concurrent or repeated submissions preserve the first timestamp. A deliberate Calendar time move clears progress for the original interval while retaining its audit entry.
- The secure client path supports individual appointments within an already authorized booking group. Its locked write rechecks the same account ownership or signed guest capability used by the booking management page, compares the displayed booking revision, and leaves booking approval, attendance confirmation, payment, cancellation, Calendar occupancy and room reservations in their existing workflows.

## Integration

- #215 can call `getClientBooking(credential)` and `checkInClientBooking(credential, revision, targetAppointmentId)` in `lib/client-bookings.ts`. Supply a verified credential for the exact eligible booking and restrict the requested appointment to the validated reply. The check-in action revalidates access under lock and returns a successful replay when an authorized appointment already recorded arrival.
- #222 composes its Calendar location write check in `app/calendar/actions/appointment-progress.ts`, after the operator lock and current appointment read. Its workspace view filter controls which appointment is projected, and its change grant controls whether Calendar offers the transition.

## Verification

Replay the migration against the prior integration schema in disposable PostgreSQL. Run the focused progress, Calendar visibility, booking self-service, approval/payment and browser lane checks. The appointment progress browser case exercises account arrival, concurrent signed guest arrivals, staff check-in and service start, role and practice boundaries, and the reserved event and resource readback in both Chromium projects.
