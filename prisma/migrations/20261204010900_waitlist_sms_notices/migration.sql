-- Existing entries and notice receipts retain email delivery.
ALTER TABLE "BookingWaitlistEntry"
  ADD COLUMN "emailNotices" BOOLEAN NOT NULL DEFAULT true,
  ADD COLUMN "smsConsentPhone" TEXT,
  ADD COLUMN "smsConsentedAt" TIMESTAMP(3),
  ADD COLUMN "smsWithdrawnAt" TIMESTAMP(3);

ALTER TABLE "BookingWaitlistOpeningNotice"
  ADD COLUMN "emailSelected" BOOLEAN NOT NULL DEFAULT true,
  ADD COLUMN "recipientSmsPhone" TEXT,
  ADD COLUMN "smsDeliveryAttemptedAt" TIMESTAMP(3),
  ADD COLUMN "smsDeliveredAt" TIMESTAMP(3);

CREATE UNIQUE INDEX "BookingWaitlistOpeningNotice_release_sms_key"
  ON "BookingWaitlistOpeningNotice"("releaseEventId", "recipientSmsPhone");
