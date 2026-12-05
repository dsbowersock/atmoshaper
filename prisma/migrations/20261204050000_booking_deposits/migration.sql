ALTER TYPE "PracticeBookingPaymentMode" ADD VALUE 'DEPOSIT';

ALTER TABLE "Practice"
  ADD COLUMN "bookingDepositFixedCents" INTEGER,
  ADD COLUMN "bookingDepositBasisPoints" INTEGER,
  ADD CONSTRAINT "Practice_booking_deposit_terms_check" CHECK (
    ("bookingDepositFixedCents" IS NULL AND "bookingDepositBasisPoints" IS NULL)
    OR ("bookingDepositFixedCents" IS NOT NULL AND "bookingDepositFixedCents" BETWEEN 50 AND 99999998
      AND "bookingDepositBasisPoints" IS NULL)
    OR ("bookingDepositFixedCents" IS NULL AND "bookingDepositBasisPoints" IS NOT NULL
      AND "bookingDepositBasisPoints" BETWEEN 1 AND 9999)
  ) NOT VALID;

ALTER TABLE "PracticeMembership" ADD COLUMN "depositPolicyKey" TEXT;

ALTER TABLE "BookingPrepayment"
  ADD COLUMN "depositTotalCents" INTEGER,
  ADD COLUMN "depositTermsKey" TEXT,
  ADD CONSTRAINT "BookingPrepayment_deposit_snapshot_check" CHECK (
    ("policyVersion" <> 'booking-deposit-v1' AND "depositTotalCents" IS NULL AND "depositTermsKey" IS NULL)
    OR ("policyVersion" = 'booking-deposit-v1' AND "depositTotalCents" IS NOT NULL AND "depositTermsKey" IS NOT NULL
      AND "amountCents" >= 50 AND "depositTotalCents" > "amountCents" AND "depositTotalCents" <= 99999999)
  ) NOT VALID;
