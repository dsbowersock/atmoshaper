# Book for a guest or dependent

[#197](https://github.com/dsbowersock/atmoshaper/issues/197) extends ordinary
appointment booking for a signed-in purchaser. An owner or authorized scheduler
enables it in practice booking settings. A practice or provider that requires the
attendee to have a client account cannot take a delegated booking through this
flow. A guest can be booked when the practice has configured confirmation or
reminder delivery. The purchaser supplies the guest’s email and confirms their
permission to book and share it. For a dependent, the purchaser confirms their
authority and receives appointment messages themselves. The flow collects the
dependent’s scheduling name.

## Identity and access

Keep the authenticated purchaser in the existing PracticeClient relation for
booking ownership, payment, receipt, cancellation, and refunds. Store the
attendee’s name and kind on each appointment. Store the email only for a guest
who can receive attendance notices. The attendee data never provisions or links
an account, even if the address matches an existing account. Staff Calendar and
the appointment request queue show the attendee by name where staff already
have booking access. Appointment staff use the existing private booking and
location scope. Contact and clinical details need no new staff projection.

Use the existing appointment notice queue to issue a purpose-bound guest
attendance link after confirmation and any required settlement. The link
shows only attendance details and expires when the visit ends. The purchaser can
view and manage the booking from My bookings and owns checkout and its receipts.
Dependent messages go through the purchaser’s existing appointment preferences.
A purchaser’s personal waitlist entry cannot be fulfilled by their booking for
someone else. Staff can move a delegated appointment using Calendar, which
retains the attendee. Client self-service replacement currently handles the
purchaser's own visit and delegated appointments direct clients to the practice
for a move.

## Implementation and verification

1. Check purchaser sign-in, explicit permission, and fresh practice and provider
   policy before reserving through the ordinary public booking action. Add the
   attendee snapshot to the existing atomic write and replay comparison.
2. Project attendance information into staff Calendar and My bookings. Maintain
   the existing prepayment, card setup, merchant, and financial receipt scope.
3. Deliver only the guest attendance link to the guest and use the existing
   account channel for dependents. Evaluate the attendance credential separately
   from purchaser and ordinary guest management capabilities.
4. Verify policy, tampered contact, and authorization at the focused contract
   seams. Run the actual public booking, My bookings, attendance link, and staff
   Calendar on desktop and mobile with disposable PostgreSQL and loopback mail.
   Exercise prepayment and merchant routing with inert payment fixtures.

The attendee input and snapshot shape can be reused by #198 for each appointment
in a couples visit and by #207 for each class enrollment. Keep the organizer or
purchaser on the existing group or checkout owner. Apply attendance links only to
the exact intended attendee on future multi-attendee bookings.

No clinical notes, intake content, hosted clinical storage, or live payment and
mail providers are involved in this work.

## Verification

Application source at `dda52e42` passed the new delegated booking journey and
the existing client self-service journey on desktop and mobile Chromium. The
guest received attendance details through loopback email, could open them
without signing in, and lost access when the purchaser cancelled. An existing
account with the guest’s email could not open the purchaser’s booking or
payment page. Staff Calendar displayed the two attendee names.

The focused suites passed 152 checks. They exercised the exact Square
prepayment hold from the booking action with inert provider fixtures, including
merchant review, replay, and denial of changed attendee details. The 162 CI
harness checks covered 38 browser specs and 76 project/spec pairs. TypeScript,
targeted lint, Prisma validation, and the diff check passed. Fresh local
PostgreSQL applied 92 migrations. A populated 91-migration database upgraded
with the original self-booking and purchaser intact. The database rejected a
dependent contact and a guest without a contact.
