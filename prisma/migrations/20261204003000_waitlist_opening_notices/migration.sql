CREATE TABLE "BookingWaitlistOpeningNotice" (
  "id" TEXT NOT NULL,
  "releaseEventId" TEXT NOT NULL,
  "entryId" TEXT NOT NULL,
  "recipientEmail" TEXT NOT NULL,
  "startsAt" TIMESTAMP(3) NOT NULL,
  "optionKey" TEXT NOT NULL,
  "providerUserId" TEXT NOT NULL,
  "claimedBookingGroupId" TEXT,
  "deliveryAttemptedAt" TIMESTAMP(3),
  "deliveredAt" TIMESTAMP(3),
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "BookingWaitlistOpeningNotice_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "BookingWaitlistOpeningNotice_release_recipient_key"
  ON "BookingWaitlistOpeningNotice"("releaseEventId", "recipientEmail");
CREATE INDEX "BookingWaitlistOpeningNotice_entryId_idx" ON "BookingWaitlistOpeningNotice"("entryId");

ALTER TABLE "BookingWaitlistOpeningNotice" ADD CONSTRAINT "BookingWaitlistOpeningNotice_entryId_fkey"
  FOREIGN KEY ("entryId") REFERENCES "BookingWaitlistEntry"("id") ON DELETE CASCADE ON UPDATE CASCADE;

CREATE UNIQUE INDEX "BookingWaitlistOpeningNotice_claimedBookingGroupId_key"
  ON "BookingWaitlistOpeningNotice"("claimedBookingGroupId");
ALTER TABLE "BookingWaitlistOpeningNotice" ADD CONSTRAINT "BookingWaitlistOpeningNotice_claimedBookingGroupId_fkey"
  FOREIGN KEY ("claimedBookingGroupId") REFERENCES "BookingGroup"("id") ON DELETE SET NULL ON UPDATE CASCADE;
