# ADR 0005: Shared availability across appointment and class bookings

Status: Proposed

Appointments, couples bookings, classes, and timed waitlist offers compete for the same staff, rooms, and equipment. Use shared scheduling checks and reservation rules across these workflows so a room already held for a class cannot also be promised for a massage. Keep each workflow's client terms, participant capacity, and payment rules in its own booking flow.

The existing Calendar distinguishes client appointment times from occupied time. Check occupancy for each therapist and resource, including prep, processing, cleanup, or travel when applicable. Honor a therapist's existing unavailable time and reserve the therapist for the full service, including unattended phases. When a service moves the client to another room, the practice can choose whether to release the vacated room or keep it reserved. A service can ask for named resources or eligible resources from a pool. The course roster and appointment participants own their respective attendance records while provider and resource occupancy is checked together. Preserve historical bookings and the existing practice visibility and privacy boundaries.

Implementation remains open. Verify the decision through concurrent appointment, couples, class, and waitlist operations that contend for the same staff or resources, plus the fixed-location and mobile-visit travel cases. [Parity design decisions](../audits/2026-12-03-scheduling-booking-parity.md#agreed-direction)
