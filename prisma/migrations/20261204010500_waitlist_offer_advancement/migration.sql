CREATE TYPE "BookingWaitlistTimedPriority" AS ENUM ('LONGEST_WAITING', 'HIGHEST_SERVICE_PRICE');

ALTER TABLE "BookingPolicy"
    ADD COLUMN "waitlistTimedPriority" "BookingWaitlistTimedPriority" NOT NULL DEFAULT 'LONGEST_WAITING';

ALTER TABLE "BookingWaitlistCancellationRelease"
    ADD COLUMN "nextAttemptAt" TIMESTAMP(3),
    ADD COLUMN "currentOfferNoticeId" TEXT;

ALTER TABLE "BookingWaitlistTimedOffer"
    ADD COLUMN "declinedAt" TIMESTAMP(3);

-- Earlier timed releases have at most one offer. Resume unclaimed ones at their existing deadline.
UPDATE "BookingWaitlistCancellationRelease" AS release
    SET "nextAttemptAt" = offer."expiresAt", "currentOfferNoticeId" = offer."noticeId"
    FROM "BookingWaitlistOpeningNotice" AS notice, "BookingWaitlistTimedOffer" AS offer
    WHERE release."id" = notice."releaseEventId"
        AND offer."noticeId" = notice."id"
        AND offer."practiceId" = release."practiceId"
        AND offer."claimedAt" IS NULL
        AND notice."claimedBookingGroupId" IS NULL
        AND release."expiresAt" > CURRENT_TIMESTAMP;

CREATE INDEX "BookingWaitlistCancellationRelease_nextAttemptAt_idx"
    ON "BookingWaitlistCancellationRelease"("nextAttemptAt");
