ALTER TABLE "BookingPolicy" ADD COLUMN "waitlistMinNoticeMinutes" INTEGER;
ALTER TABLE "BookingPolicy" ADD CONSTRAINT "BookingPolicy_waitlist_minimum_notice_check"
  CHECK ("waitlistMinNoticeMinutes" BETWEEN 0 AND 525600);
