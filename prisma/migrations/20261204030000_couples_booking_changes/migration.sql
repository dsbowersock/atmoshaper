ALTER TABLE "Appointment"
  ADD COLUMN "attendeeRevision" TIMESTAMP(3),
  ADD COLUMN "couplesChangedAt" TIMESTAMP(3);

ALTER TYPE "AppointmentNoticeKind" ADD VALUE 'COUPLES_UPDATE';
