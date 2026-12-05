CREATE TYPE "CreditCancellationOutcome" AS ENUM ('ORDINARY_CANCELLATION', 'LATE_CANCELLATION', 'NO_SHOW');

ALTER TABLE "BookingPolicy" ADD COLUMN "creditCancellationPolicy" JSONB;

-- Existing redemptions had no practice credit restoration terms to apply.
ALTER TABLE "BookingCreditRedemption"
  ADD COLUMN "cancellationPolicy" JSONB,
  ADD COLUMN "cancellationOutcome" "CreditCancellationOutcome",
  ADD COLUMN "cancellationRecordedAt" TIMESTAMP(3),
  ADD COLUMN "creditRestoredAt" TIMESTAMP(3),
  ADD CONSTRAINT "BookingCreditRedemption_cancellation_check" CHECK (
    ("cancellationOutcome" IS NULL AND "cancellationRecordedAt" IS NULL AND "creditRestoredAt" IS NULL)
    OR ("cancellationOutcome" IS NOT NULL AND "cancellationRecordedAt" IS NOT NULL
      AND "cancellationPolicy" IS NOT NULL
      AND ("giftState" IS NULL OR "giftState" = 'APPLIED')
      AND ("creditRestoredAt" IS NULL OR "creditRestoredAt" = "cancellationRecordedAt"))
  );
