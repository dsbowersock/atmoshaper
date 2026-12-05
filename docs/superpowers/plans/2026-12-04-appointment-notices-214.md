# Appointment confirmations and reminders

[Issue #214](https://github.com/dsbowersock/atmoshaper/issues/214) builds on verified client self-service and the controlled waitlist SMS adapter.

## Practice settings and client consent

- Calendar → Booking settings → Booking rules defines the delay after confirmation and the lead time before arrival. A blank value disables that notice, and zero sends a confirmation on the first eligible scheduler poll. Reminders can run from one minute to seven days before arrival. The notice window ends when Calendar preparation begins.
- Public checkout and the scoped management page let the client choose no messages, email, or opt-in SMS when the adapter is available. Staff calendar bookings and imported appointments need the client's explicit selection before delivery. They can set their preference from an existing account booking or guest management link.
- A client can change or withdraw their preference in Manage booking. Consent is specific to the booking and exact SMS number. A successful self-service replacement takes the latest preference from the original booking when the replacement is confirmed.
- Account messages use the account booking link and verified account email. Guest messages use the existing expiring guest capability. Links use the existing confirm, cancel, reschedule, and rebook eligibility rules. Message copy omits the client name, practice, appointment time, service, location, payment details, and clinical data.

## Delivery and activation

- The authenticated `POST /api/appointments/notices/deliver` endpoint is disabled until its dedicated secret is set. The scheduler receives only delivery counts. A run reads the current practice timing, Calendar and booking state, and consent, then claims bounded work in PostgreSQL before it can enter a transport.
- Confirmation timing is recorded when an appointment becomes confirmed. Completed, cancelled, withdrawn, or unpaid bookings are ineligible. An occurrence is keyed by booking anchor and confirmation timestamp or reminder arrival time. A retry after proof that transport never started becomes eligible after 15 minutes. An ambiguous attempt stays claimed to prevent duplicate delivery. A consent change that commits before the claim takes effect on that attempt. A transport already in progress may finish.
- Email uses the existing SMTP boundary and operational delivery budget. SMS uses only the existing loopback capture adapter and reserved synthetic numbers. Hosted scheduling, secret provisioning, deployment, hosted migrations, and any carrier activation each require the applicable approval. Inbound SMS replies and check-in belong to #215 and #210.
- The same scheduler retries committed import notices left pending after the import response. These generic notices require the operator's per-import opt-in and the existing import email admission. The scheduler retains the reviewed recipient digest and defers a notice for 15 minutes when no transport started, so later notices can advance.

## Verification

Use the approved disposable PostgreSQL fixture and browser lanes on desktop and mobile. Exercise the practice timing controls, no early delivery, guest email and opted-in account SMS, scoped booking actions, concurrent scheduler attempts, and withdrawal before a reminder. Keep raw contact details and message bodies in the disposable fixtures. Apply the migration both from a clean database and from the integration baseline.

The exact desktop and mobile retry passed all four notice and account waitlist-move cases on source `0fbccf98eba15e7942336fa0cc8f689c3e962852`. The reordered booking fixture first reproduced the missing SMS selection. With the stable booking anchor, the saved SMS selection remained visible after reordering, the client withdrew it, and the scheduler sent no SMS reminder. The earlier combined browser run passed nine cases and failed the desktop waitlist-move assertion because it matched a hidden duplicate status. The exact retry scoped that assertion to the visible receipt and passed on both devices.

The adjacent browser cases also passed on both devices, including guest waitlist approval and decline, client self-service, and ordinary guest and account rescheduling. The focused Node suite passed 114 checks and the browser CI harness passed 155 checks with 64 project/spec assignments. TypeScript, lint, Prisma validation, and both fresh and upgrade migrations passed on the disposable fixtures.
