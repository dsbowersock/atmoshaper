-- Existing requests keep their provider choice and lack of automatic expiry.
CREATE TYPE "BookingWaitlistPreference" AS ENUM ('REQUIRED', 'PREFERRED');

ALTER TABLE "BookingWaitlistEntry"
  ADD COLUMN "providerPreference" "BookingWaitlistPreference",
  ADD COLUMN "preferredLocationId" TEXT,
  ADD COLUMN "locationPreference" "BookingWaitlistPreference",
  ADD COLUMN "requestWindows" JSONB,
  ADD COLUMN "requestTimeZone" TEXT,
  ADD COLUMN "expiresAt" TIMESTAMP(3),
  ADD COLUMN "guestManagementTokenHash" TEXT;

CREATE INDEX "BookingWaitlistEntry_createdById_createdAt_idx"
  ON "BookingWaitlistEntry"("createdById", "createdAt");
