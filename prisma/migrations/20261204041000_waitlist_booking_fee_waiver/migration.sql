ALTER TABLE "Practice" ADD COLUMN "waiveWaitlistBookingFees" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "BookingCardConsent" ADD COLUMN "waitlistFeeWaiverOpeningId" TEXT;
