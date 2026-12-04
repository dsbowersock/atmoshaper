# Change one appointment in a couples booking

[Issue #199](https://github.com/dsbowersock/atmoshaper/issues/199) starts from
`ee0b8be81b82e6d109deff25c2408610fe53ae87`. Select the couples appointment in
Calendar and review its current attendee and therapist before submitting one
change. A practice Owner or Staff member can reassign the therapist with the
current location grant. An assigned therapist can change the attendee for their
own appointment with that grant. Coverage after a team departure uses the same
editor.

## Reservation and approval

- The editor accepts future confirmed visits and requests without a payment
  hold. A pending hold needs its original approval and settlement. Attendance
  and service progress end the editing window.
- Each form binds to both appointment and Calendar revisions. The action
  rechecks active practice membership, location rights, current group status,
  the payment hold, and both reservations inside one transaction. One update
  can commit from a shared revision.
- The resulting therapists must be current eligible practice providers with
  hours and capacity for the full reservation, including preparation and
  cleanup. The same active room must still fit, with both linked room rows
  excluded from their own conflict check. A fixed venue must still cover the
  reservation in its local hours.
- Both appointments retain the original group, purchaser, service time, room,
  venue, and recorded seller and payment terms. A therapist change reconciles
  the former and new Google Calendar ownership after commit. The existing
  waitlist release path can evaluate the freed therapist capacity.

## Attendees and handoffs

Changing either attendee leaves the purchaser in control of the group receipt.
An attendee edit rotates the guest attendance capability even if the email
address is reused. The current guest's durable update notice opens just their
appointment. The purchaser sees the changed appointment on the group receipt.
The original capability format still works for an attendee who has never been
replaced.

Team removal ends the member's access and preserves confirmed linked
reservations for practice coverage. The standalone handoff workflow cannot
split a couples booking through a venue proposal, membership lapse,
practitioner transfer, cancellation, or reassignment. Existing whole-visit
approval and purchaser cancellation continue to apply.

## Verification

- Desktop and mobile passed the couples journey on
  `c81363429cbac56115fabbf0601a6187c8f628ef` after merging the class attendee
  payment checkpoint. That journey covers a revoked Staff grant, an inactive
  room, a therapist ineligible for the service, a prep-only conflict, concurrent
  submissions, team removal, and guest links for either appointment. It also
  checks the companion row and original merchant terms after reassignment.
- Both device projects passed the fixed-venue and couples reruns at `16e3a133`
  after the browser assertions were scoped to the visible receipt and waitlist.
  The earlier combined run at `d5b95988` passed ten device cases for couples,
  delegated booking, appointment notices, and fixed-location scheduling.
- The final source passed 194 focused tests, all 162 CI harness tests,
  TypeScript, changed-file ESLint, and Prisma schema validation. All 98
  migrations applied to a fresh disposable database. A populated #198
  database retained the linked confirmed appointments, room, guest contact,
  and seller snapshot through the combined upgrade. Both device runs used
  disposable PostgreSQL and loopback message capture.
