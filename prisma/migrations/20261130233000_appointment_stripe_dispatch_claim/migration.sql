BEGIN;

ALTER TYPE "AppointmentStripeCheckoutState" ADD VALUE 'VOIDED';

ALTER TABLE "AppointmentStripeCheckoutAttempt"
  ADD COLUMN "dispatchStartedAt" TIMESTAMP(3);

-- Any earlier active attempt could have reached Stripe before a response was stored.
UPDATE "AppointmentStripeCheckoutAttempt"
SET "dispatchStartedAt" = "createdAt"
WHERE state IN ('RESERVED', 'PENDING', 'PAID', 'EXPIRED', 'FAILED');

COMMIT;
