ALTER TABLE "BookingGroup" ADD COLUMN "roomMoveOptionKey" TEXT;

ALTER TABLE "BookingWaitlistOpeningNotice"
  ADD COLUMN "withdrawalEmailRetryAt" TIMESTAMP(3),
  ADD COLUMN "withdrawalSmsRetryAt" TIMESTAMP(3);
