# Scheduling and booking parity delivery plan

December 3, 2026. Goal is to cover the booking, scheduling, and calendar workflows offered across MassageBook, Mindbody, Square Appointments, and Booker, including what directly affects attendance, payment, and switching systems. The [competitive inventory and decisions](../../audits/2026-12-03-scheduling-booking-parity.md) are the source for scope. The agreed delivery tracks can advance in parallel, with a solo practice switch as the first complete acceptance journey.

## Shared scheduling work

1. Verify the current booking, class, and practice Calendar paths against the [shared availability decision](../../decisions/0005-shared-scheduling-availability.md). Map existing locks, occupancy intervals, service snapshots, and calendar sync before extending them. Keep client-visible times and accepted terms intact.
2. Define availability for named resources, pools, quantities, and combinations. Check intersections across staff, rooms, and equipment for simultaneous or successive services. Honor a therapist's recorded unavailable time and reserve them through unattended service phases. Let the practice decide whether a vacated room becomes available after the client moves to another room or stays reserved through the appointment.
3. Add location-aware availability for fixed locations and mobile visits, with service areas, hours, travel time, and cross-location provider conflicts. Verify practice time zones, midnight, and daylight-saving changes.
4. Define recurring appointment previews and selective booking. Verify individual edits and cancellation, edits from the selected occurrence forward, and full-series edits. Recheck each affected occurrence before applying changes.

These contracts are shared by the workflows below. Each workflow can be designed and tested independently with explicit staff, resource, and time requirements while common availability work is underway.

## Booking workflows

| Workflow | Agreed outcome | First end-to-end acceptance scenario |
| --- | --- | --- |
| Solo and small practice | A practice can switch and run its normal day through staff Calendar and client booking. Include service setup, availability, booking, changes, payment, and rebooking. | Import a small practice, publish two services, take a booking through its owned link, and verify the same appointment through confirmation, rescheduling, and rebooking. |
| Appointment waitlist | Deliver the [approved waitlist design](2026-12-03-appointment-waitlist.md) as the first improvement. | A cancellation releases the exact opening, a matching client claims it under the existing booking terms, and a competing request respects the same reservation. |
| Couples and team appointments | Support simultaneous appointments with linked attendees, providers, and shared space. Allow partial changes after rechecking staffing and resources. | Reserve a couples room and two therapists. Replace one therapist without changing the other participant's booking or colliding with an existing reservation. |
| Multi-service visits | Provide one itinerary and checkout, choose eligible staff per service, and support individual changes that fit the remaining itinerary. | Book sequential services with different providers, then adjust one service and confirm the resulting times and any changed terms. |
| Classes and courses | Publish one-off and recurring classes and courses. Support full-course enrollment, eligible drop-ins, organizer or attendee payment, and rosters and attendance per session. | Enroll one participant in the course and another in a drop-in seat. Verify both group payment options. Enforce each session's capacity and prevent the room from being double-booked by an appointment. |
| Guests and dependents | Track purchaser and attendee separately. Respect the practice's guest policy and use the right confirmation, access, and attendance identity. | A purchaser pays for a dependent, and the booking shows the correct attendee to staff without conflating the two profiles. |
| Walk-in queue | Track clients who are already on site using an optional countdown, arrival status, and staff controls. | Staff add an arriving client, track the wait, and book an eligible opening that respects current staff and resources. |

## Practice operations and switching

- Design a preview-first import for clients, services, staff schedules, and upcoming appointments. Report duplicate identities and conflicts before applying it. Preserve imported appointment times and membership in the intended practice. Require explicit control over client notices. Keep clinical data in the local-first workflows.
- Extend booking payment contracts to cover pay at appointment, deposits, full prepayment, card-to-reserve, passes, packages, and gift credits. Define the practice's ordinary cancellation, late cancellation, and no-show treatment for each. Preserve collecting-party and receipt history during races, retries, refunds, and reschedules.
- Prioritize practice and practitioner links, site embeds, and QR codes. Keep Reserve with Google, social booking, and marketplace discovery in scope with a separate evidence trail for partner eligibility and requirements.
- Add client confirmation, cancellation, rescheduling, and rebooking from the booking site and secure reminder links. Show applicable cutoffs and changed price or terms before the client commits.
- Add configurable confirmation and reminder timing, client email and SMS preferences, and supported SMS-reply actions. Use the same appointment policies and permissions across links and replies.
- Extend provider calendar connections to Outlook and Apple alongside Google. Use generic outbound event details and private busy-time imports. Client add-to-calendar links work separately from the practice's provider connections.
- Deliver saved day, week, month, and agenda views filtered by staff, location, and resource, plus reports for future bookings, utilization, cancellations, no-shows, and rebooking.
- Use role defaults and explicit granted permissions to control calendar visibility, editing, capacity overrides, refunds, and cross-location access.
- Use the [capability inventory](../../audits/2026-12-03-scheduling-booking-parity.md#capability-inventory) to break the feature families into acceptance cases. Capture plan and booking-channel differences and note where provider dependencies affect order.

## Verify the first delivery scope

- For every parity capability, record the competitor product, plan and channel, observable workflow, existing AtmoShaper behavior, and the end-to-end acceptance result. Include paid-tier functions and track Booker separately from Mindbody. Decide AtmoShaper's feature access and pricing separately. Record gaps that depend on partner access or a later subsystem.
- Cover at least one solo practice, one team with shared resources, one outcall practitioner, and one practice running appointments and classes together. Test both desktop and mobile and check cross-workspace isolation.
- Use synthetic data for booking, payment, communication, import, calendar, and contention tests. Keep production operations tied to their existing approval and verification steps.
