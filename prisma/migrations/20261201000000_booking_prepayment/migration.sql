ALTER TYPE "PracticeBookingPaymentMode" ADD VALUE 'FULL_PREPAYMENT';
CREATE TYPE "BookingPrepaymentState" AS ENUM ('AWAITING_APPROVAL', 'AWAITING_PAYMENT', 'CONFIRMED', 'RELEASED', 'PAID_REVIEW');

ALTER TABLE "PracticeMembership" ADD COLUMN "prepaymentPolicyKey" TEXT;
ALTER TABLE "AppointmentStripeCheckoutAttempt" ADD COLUMN "bookingExpiresAt" TIMESTAMP(3);

CREATE TABLE "BookingPrepayment" (
  "bookingGroupId" TEXT NOT NULL,
  "anchorAppointmentId" TEXT NOT NULL,
  "itemCount" INTEGER NOT NULL,
  "policyVersion" TEXT NOT NULL,
  "merchantRef" TEXT NOT NULL,
  "merchantAccountId" TEXT NOT NULL,
  "sellerIdentityKey" TEXT NOT NULL,
  "livemode" BOOLEAN NOT NULL,
  "amountCents" INTEGER NOT NULL,
  "state" "BookingPrepaymentState" NOT NULL,
  "expiresAt" TIMESTAMP(3),

  CONSTRAINT "BookingPrepayment_pkey" PRIMARY KEY ("bookingGroupId"),
  CONSTRAINT "BookingPrepayment_group_fkey" FOREIGN KEY ("bookingGroupId") REFERENCES "BookingGroup"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "BookingPrepayment_anchor_fkey" FOREIGN KEY ("anchorAppointmentId") REFERENCES "Appointment"("id") ON DELETE NO ACTION ON UPDATE CASCADE,
  CONSTRAINT "BookingPrepayment_shape_check" CHECK (
    "amountCents" BETWEEN 50 AND 99999999 AND "itemCount" > 0 AND
    ("state" <> 'AWAITING_PAYMENT' OR "expiresAt" IS NOT NULL)
  )
);

CREATE UNIQUE INDEX "BookingPrepayment_anchorAppointmentId_key" ON "BookingPrepayment"("anchorAppointmentId");
CREATE INDEX "BookingPrepayment_state_expiresAt_idx" ON "BookingPrepayment"("state", "expiresAt");
