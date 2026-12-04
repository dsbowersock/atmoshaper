# Waitlist booking fee waivers (#221)

## Booking and consent

- Add an owner setting to the existing Card to reserve policy. It starts disabled for every practice. Card setup and the appointment price still apply when a waitlist fee is waived.
- Offer the waiver for a recipient's verified, exact waitlist opening. First-come and timed claims use their existing availability and recipient checks. Ordinary bookings can resolve matching entries through the existing flow.
- Recompute the waiver and fee caps from the locked practice settings and exact claim. Reject stale consent in either direction. Freeze the terms and waived opening reference in the original card consent and record the booking's source and waiver in the Calendar audit transaction.

## Review and verification

- Show the fee terms in public booking and the buyer's Stripe or Square card reservation. Staff with access to the original collecting business can see the waiver in Calendar alongside the recorded outcome.
- Use the existing fee review and settlement operations for eligible amounts. Reject new operations for waived bookings. Existing collecting business, Square location, staff grants, and refund permissions apply.
- Verify desktop and mobile claim, an ordinary booking with forged waiver terms, edits before and after booking, buyer receipt, and Calendar authorization. Exercise charge, denial, manual waiver, and replay with inert Stripe and Square fixtures. Replay migrations from empty and with pre-waiver fee receipts and opening notices.
