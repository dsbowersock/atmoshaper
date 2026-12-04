# Appointment actions by SMS

[Issue #215](https://github.com/dsbowersock/atmoshaper/issues/215) uses the opt-in appointment notices from #214 and the shared booking and arrival operations from #210, #211, and #212.

## Reply and booking rules

An eligible SMS confirmation or reminder includes a random reply code and the existing Manage booking link. Clients can send CONFIRM, CANCEL, RESCHEDULE, or ARRIVED followed by the code. The same phone may receive different codes for different bookings. A bundle's reply checks in its first client-facing appointment. The scoped booking page provides individual check-in controls for later appointments.

The callback verifies the provider event before reading the booking. It checks the exact delivered notice, current SMS consent generation and sender, client and practice ownership, and the schedule in the notice. Changes to that scope invalidate its code. The code expires at the first appointment's client-facing end. The existing booking transaction checks eligibility and consumes the provider event with the action. Repeated actions and unavailable or unsupported replies receive generic feedback without appointment details.

A RESCHEDULE reply returns the existing scoped Manage booking link when a replacement is eligible. Clients use it to choose a replacement and review its current terms. The original remains confirmed until the normal replacement flow confirms the new appointment. Cancellation uses the existing release and audit transaction, including its durable waitlist work.

## Controlled acceptance and carrier activation

The synthetic callback is `POST /api/appointments/notices/sms-reply`. It requires the development-only loopback SMS sink and `ATMO_APPOINTMENT_SMS_REPLY_TEST_SECRET`. It checks a bounded JSON body and a timestamped HMAC over the original bytes. The test adapter accepts reserved fictional numbers and returns generic reply text with a scoped link for eligible rescheduling. Delivery records store code and scope digests. Reply receipts store a provider-event digest. They do not store the incoming message body or sender number.

Live use requires a separately approved SMS provider and sender, provider credentials and signature contract, durable outbound and inbound delivery integration, carrier opt-out and help handling, and the applicable deployment and migration approval. Production acceptance must verify signed callbacks, retry behavior, carrier suppression, and post-cancellation provider sync and notice dispatch. Controlled tests exercise database and Calendar changes without contacting external services.

## Verification

Use the designated disposable loopback PostgreSQL and desktop and mobile Chromium. Sweep opted-in account and guest notices and send signed synthetic replies. Verify account and Calendar pages after confirmation and check-in. Follow the guest reschedule link, then verify cancellation through the same scoped guest page. Check sender and booking correlation with multiple notices to one fictional number, simultaneous delivery of a provider event, repeated commands, consent withdrawal and renewal, modified or expired booking scope, and rejected signatures.
