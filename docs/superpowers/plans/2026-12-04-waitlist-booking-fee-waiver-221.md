# Waitlist booking fee waivers (#221)

## Booking and consent

- Add an owner setting to the existing Card to reserve policy. It starts disabled for every practice. Card setup and the appointment price still apply when a waitlist fee is waived.
- Offer the waiver for a recipient's verified, exact waitlist opening. First-come and timed claims use their existing availability and recipient checks. Ordinary bookings can resolve matching entries through the existing flow.
- Recompute the waiver and fee caps from the locked practice settings and exact claim. Reject stale consent in either direction. Freeze the terms and waived opening reference in the original card consent and record the booking's source and waiver in the Calendar audit transaction.

## Review and verification

- Show the fee terms in public booking and the buyer's Stripe or Square card reservation. Staff with access to the original collecting business can see the waiver in Calendar alongside the recorded outcome.
- Use the existing fee review and settlement operations for eligible amounts. Reject new operations for waived bookings. Existing collecting business, Square location, staff grants, and refund permissions apply.
- Verify desktop and mobile claim, an ordinary booking with forged waiver terms, edits before and after booking, buyer receipt, and Calendar authorization. Exercise charge, denial, manual waiver, and replay with inert Stripe and Square fixtures. Replay migrations from empty and with pre-waiver fee receipts and opening notices.

## Local acceptance

Application commit `d2ca5760` includes the integrated room scheduling and ordinary booking approval changes. The desktop and mobile Chromium runs at `a7f62444` passed the verified claim, rejected stale and copied consent, and kept the buyer receipt and Calendar audit after the practice edited its policy and the opening notice was removed. The ordinary booking retained the originally accepted fee. A fee-authorized owner could waive it, and staff without the fee grant could not.

All 225 focused tests and 155 browser harness cases passed. The processor fixtures covered original-merchant charge authorization, denial, verified receipt and replay. Full lint, TypeScript and Prisma validation passed. PostgreSQL replayed all 104 migrations on a clean database. The populated upgrade applied only the waiver migration and preserved the existing paid fee, signed terms, claimed notice and timed reservation. Browser acceptance used a disposable database and synthetic card verification.
