ALTER TABLE "BookingPolicy"
    ADD COLUMN "waitlistTimedOffers" BOOLEAN NOT NULL DEFAULT false,
    ADD COLUMN "waitlistOfferMinutes" INTEGER NOT NULL DEFAULT 15,
    ADD CONSTRAINT "BookingPolicy_waitlistOfferMinutes_check" CHECK ("waitlistOfferMinutes" BETWEEN 1 AND 120);

CREATE TABLE "BookingWaitlistTimedOffer" (
    "noticeId" TEXT PRIMARY KEY REFERENCES "BookingWaitlistOpeningNotice"("id") ON DELETE CASCADE ON UPDATE CASCADE,
    "practiceId" TEXT NOT NULL REFERENCES "Practice"("id") ON DELETE CASCADE ON UPDATE CASCADE,
    "recipientUserId" TEXT NOT NULL,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "claimedAt" TIMESTAMP(3)
);

CREATE TABLE "BookingWaitlistTimedReservation" (
    "noticeId" TEXT NOT NULL REFERENCES "BookingWaitlistTimedOffer"("noticeId") ON DELETE CASCADE ON UPDATE CASCADE,
    "sortOrder" INTEGER NOT NULL,
    "ownerUserId" TEXT NOT NULL,
    "startsAt" TIMESTAMP(3) NOT NULL,
    "endsAt" TIMESTAMP(3) NOT NULL,
    "resourceIds" TEXT[] NOT NULL,
    PRIMARY KEY ("noticeId", "sortOrder"),
    CONSTRAINT "BookingWaitlistTimedReservation_interval_check" CHECK ("startsAt" < "endsAt")
);

CREATE INDEX "BookingWaitlistTimedOffer_practiceId_recipientUserId_expiresAt_idx"
    ON "BookingWaitlistTimedOffer"("practiceId", "recipientUserId", "expiresAt");
CREATE INDEX "BookingWaitlistTimedReservation_ownerUserId_startsAt_idx"
    ON "BookingWaitlistTimedReservation"("ownerUserId", "startsAt");
CREATE INDEX "BookingWaitlistTimedReservation_resourceIds_idx"
    ON "BookingWaitlistTimedReservation" USING GIN ("resourceIds");
