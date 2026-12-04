ALTER TABLE "Appointment"
  ADD COLUMN "checkedInAt" TIMESTAMP(3),
  ADD COLUMN "serviceStartedAt" TIMESTAMP(3),
  ADD CONSTRAINT "Appointment_serviceStartedAt_requires_checkIn"
    CHECK ("serviceStartedAt" IS NULL OR ("checkedInAt" IS NOT NULL AND "serviceStartedAt" >= "checkedInAt"));
