-- New writes were checked when the constraints were installed. Validate existing rows after those locks commit.
ALTER TABLE "Practice" VALIDATE CONSTRAINT "Practice_booking_deposit_terms_check";
ALTER TABLE "BookingPrepayment" VALIDATE CONSTRAINT "BookingPrepayment_deposit_snapshot_check";
