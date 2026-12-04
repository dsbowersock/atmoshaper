CREATE TYPE "BookingWaitlistCategoryRanking" AS ENUM ('HIGHEST_PRICE', 'LOWEST_PRICE', 'SHORTEST_DURATION', 'LONGEST_DURATION');

ALTER TABLE "BookingPolicy" ADD COLUMN "waitlistCategoryRanking" "BookingWaitlistCategoryRanking";
ALTER TABLE "BookingWaitlistEntry" ADD COLUMN "requestedCategoryId" TEXT;
ALTER TABLE "BookingWaitlistOpeningNotice" ADD COLUMN "primaryServiceVariantId" TEXT;

-- Category entries defer choosing a primary variant. Legacy entries may have neither value.
ALTER TABLE "BookingWaitlistEntry"
  ADD CONSTRAINT "BookingWaitlistEntry_single_primary_choice_check"
  CHECK ("requestedCategoryId" IS NULL OR "primaryServiceVariantId" IS NULL);

CREATE INDEX "BookingWaitlistEntry_practiceId_requestedCategoryId_idx" ON "BookingWaitlistEntry"("practiceId", "requestedCategoryId");
ALTER TABLE "BookingWaitlistEntry" ADD CONSTRAINT "BookingWaitlistEntry_practiceId_requestedCategoryId_fkey"
  FOREIGN KEY ("practiceId", "requestedCategoryId") REFERENCES "ServiceCategory"("practiceId", "id") ON DELETE NO ACTION ON UPDATE CASCADE;
