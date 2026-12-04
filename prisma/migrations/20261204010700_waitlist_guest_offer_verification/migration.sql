ALTER TABLE "BookingWaitlistTimedOffer"
    ALTER COLUMN "recipientUserId" DROP NOT NULL,
    ADD COLUMN "guestChallengeIssuedAt" TIMESTAMP(3);

CREATE TABLE "BookingWaitlistGuestVerification" (
    "browserHash" TEXT PRIMARY KEY,
    "noticeId" TEXT NOT NULL REFERENCES "BookingWaitlistTimedOffer"("noticeId") ON DELETE CASCADE ON UPDATE CASCADE,
    "codeHash" TEXT,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "verifiedAt" TIMESTAMP(3)
);

CREATE INDEX "BookingWaitlistGuestVerification_noticeId_idx"
    ON "BookingWaitlistGuestVerification"("noticeId");
