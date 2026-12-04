CREATE TYPE "AppointmentNoticeChannel" AS ENUM ('EMAIL', 'SMS');
CREATE TYPE "AppointmentNoticeKind" AS ENUM ('CONFIRMATION', 'REMINDER');

ALTER TABLE "BookingPolicy"
    ADD COLUMN "confirmationDelayMinutes" INTEGER,
    ADD COLUMN "reminderLeadMinutes" INTEGER,
    ADD CONSTRAINT "BookingPolicy_confirmation_notice_delay" CHECK ("confirmationDelayMinutes" BETWEEN 0 AND 10080),
    ADD CONSTRAINT "BookingPolicy_reminder_notice_lead" CHECK ("reminderLeadMinutes" BETWEEN 1 AND 10080);

ALTER TABLE "Appointment"
    ADD COLUMN "noticeConfirmedAt" TIMESTAMP(3),
    ADD COLUMN "noticeChannel" "AppointmentNoticeChannel",
    ADD COLUMN "noticeSmsPhone" TEXT,
    ADD COLUMN "noticePreferenceAt" TIMESTAMP(3),
    ADD CONSTRAINT "Appointment_notice_contact" CHECK (
        ("noticeChannel" IS NOT DISTINCT FROM 'SMS' AND "noticeSmsPhone" IS NOT NULL AND "noticePreferenceAt" IS NOT NULL)
        OR ("noticeChannel" IS DISTINCT FROM 'SMS' AND "noticeSmsPhone" IS NULL)
    );

-- Each path that confirms an appointment, including processor settlement, uses the same clock.
CREATE FUNCTION "recordAppointmentNoticeConfirmation"() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
    IF NEW."status" = 'CONFIRMED' AND (TG_OP = 'INSERT' OR OLD."status" IS DISTINCT FROM 'CONFIRMED') THEN
        NEW."noticeConfirmedAt" := CURRENT_TIMESTAMP AT TIME ZONE 'UTC';
    END IF;
    RETURN NEW;
END;
$$;

CREATE TRIGGER "Appointment_notice_confirmation"
    BEFORE INSERT OR UPDATE OF "status" ON "Appointment"
    FOR EACH ROW EXECUTE FUNCTION "recordAppointmentNoticeConfirmation"();

CREATE TABLE "AppointmentNoticeDelivery" (
    "appointmentId" TEXT NOT NULL REFERENCES "Appointment"("id") ON DELETE CASCADE ON UPDATE CASCADE,
    "kind" "AppointmentNoticeKind" NOT NULL,
    "occurrenceAt" TIMESTAMP(3) NOT NULL,
    "nextAttemptAt" TIMESTAMP(3),
    "attemptedAt" TIMESTAMP(3),
    "deliveredAt" TIMESTAMP(3),
    PRIMARY KEY ("appointmentId", "kind", "occurrenceAt")
);

CREATE INDEX "Appointment_status_startsAt_idx" ON "Appointment"("status", "startsAt");
