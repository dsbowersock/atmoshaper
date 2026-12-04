ALTER TABLE "BookingWaitlistOpeningNotice"
  ADD COLUMN "withdrawnAt" TIMESTAMP(3),
  ADD COLUMN "withdrawalEmailAttemptedAt" TIMESTAMP(3),
  ADD COLUMN "withdrawalEmailDeliveredAt" TIMESTAMP(3),
  ADD COLUMN "withdrawalSmsAttemptedAt" TIMESTAMP(3),
  ADD COLUMN "withdrawalSmsDeliveredAt" TIMESTAMP(3);

CREATE INDEX "BookingWaitlistOpeningNotice_withdrawnAt_idx"
  ON "BookingWaitlistOpeningNotice"("withdrawnAt");
