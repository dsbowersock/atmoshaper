ALTER TABLE "AppointmentNoticeDelivery"
    ADD COLUMN "smsReplyDigest" TEXT,
    ADD COLUMN "smsReplyScope" TEXT,
    ADD COLUMN "smsReplyExpiresAt" TIMESTAMP(3);

CREATE UNIQUE INDEX "AppointmentNoticeDelivery_smsReplyDigest_key"
    ON "AppointmentNoticeDelivery"("smsReplyDigest");

CREATE TABLE "AppointmentSmsReplyReceipt" (
    "providerEventDigest" TEXT NOT NULL,
    "appointmentId" TEXT NOT NULL,
    "kind" "AppointmentNoticeKind" NOT NULL,
    "occurrenceAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "AppointmentSmsReplyReceipt_pkey" PRIMARY KEY ("providerEventDigest")
);

CREATE INDEX "AppointmentSmsReplyReceipt_delivery_idx"
    ON "AppointmentSmsReplyReceipt"("appointmentId", "kind", "occurrenceAt");

ALTER TABLE "AppointmentSmsReplyReceipt" ADD CONSTRAINT "AppointmentSmsReplyReceipt_delivery_fkey"
    FOREIGN KEY ("appointmentId", "kind", "occurrenceAt")
    REFERENCES "AppointmentNoticeDelivery"("appointmentId", "kind", "occurrenceAt")
    ON DELETE CASCADE ON UPDATE CASCADE;
