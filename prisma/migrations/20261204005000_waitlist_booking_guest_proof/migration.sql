ALTER TABLE "BookingGroup"
  ADD COLUMN "verifiedGuestWaitlistEntryIds" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[];
