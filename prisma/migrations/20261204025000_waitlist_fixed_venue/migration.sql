-- Existing opening keys refer to unassigned bookings. New notices bind the exact
-- venue as well as the publication version already recorded in the sequence key.
ALTER TABLE "BookingWaitlistOpeningNotice" ADD COLUMN "fixedLocationId" TEXT;
