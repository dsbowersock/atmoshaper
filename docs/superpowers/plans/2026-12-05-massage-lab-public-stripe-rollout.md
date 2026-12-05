# Massage Lab public Stripe rollout

The owner approved making Full prepayment, Deposit, and Card to reserve available in Massage Lab's Booking settings while keeping Pay at the appointment selected. The reviewed source currently in production is `8d5b574`. Production readback found one confirmed live Stripe connection for the published practice, with no Square routing or separate practitioner collecting business. The existing-seller Stripe sandbox passed all three booking journeys on that release.

## Application scope

1. Read a single public Stripe workspace opt-in on the server. Require the practice and collecting business to match, a signed-in actor, and live Stripe appointment collection. Preserve the private pilot path and give its settings precedence. Keep the public booking page and existing signed receipt and recovery paths available.
2. In Booking settings and the save action, require a confirmed, active live account owned by that practice and a valid hold duration. Verify the current Stripe seller identity and current Owner confirmation. A Square default, a practitioner Square route, or a different collecting practice makes the public Stripe policies unavailable. The public rollout leaves the saved default untouched.
3. Admit only the opted-in practice's payment-required appointment Checkout, card setup, and related explicit fee review. Keep class, Square, cross-business collection and ordinary post-booking Stripe Checkout outside that opt-in. The individual checkout, card consent and fee paths retain their existing actor, booking and merchant authorization.
4. Run focused authorization and payment regressions, then complete the repository's exact-source Codex and CodeRabbit review and CI. The application change uses existing database records and requires no migration.

## Release and readback

Verify the live seller's card and payout readiness and the existing signed Connect destination for successful, expired and failed Stripe Checkout, including card setup. Confirm the Stripe expiry flow using the signed event and the app's existing scoped hold sweep. The separate Square expiry job belongs to Square. Review the existing case for abandoned or interrupted Stripe booking holds before activation.

Before staging, verify all three Production pilot settings are absent: `ATMO_APPOINTMENT_PILOT_WORKSPACE_ID`, `ATMO_APPOINTMENT_PILOT_OWNER_USER_ID`, and `ATMO_APPOINTMENT_PILOT_BUYER_USER_ID`. Blank values still mark the pilot as configured. Confirm the practice has no competing payment routes. Stage the reviewed source with the approved Stripe booking hold duration and the exact Massage Lab workspace binding. Confirm that Booking settings show the three choices for the current practice Owner, with Pay at the appointment selected. Confirm the public page while signed out and verify the other-practice, Square and class boundaries. Use no live card, charge, email, or production database migration for acceptance.

Read back the published state and saved Pay at the appointment policy after activation. To stop new public Stripe appointment activity, first have the Owner save Pay at the appointment if an online policy is selected, or explicitly pause public booking. Then remove the single public-workspace setting and roll out that configuration. Preserve the Stripe signing setup and receipt and settlement access for all issued sessions.
