-- Preserve the original request for existing Checkout keys. New attempts opt into
-- the scoped browser return and can record the initial dispatcher before Stripe.
ALTER TABLE "AppointmentStripeCheckoutAttempt"
  ADD COLUMN "firstDispatchToken" TEXT,
  ADD COLUMN "scopedCancelReturn" BOOLEAN NOT NULL DEFAULT false;
