ALTER TABLE "Appointment"
  ADD COLUMN "clientConfirmedAt" TIMESTAMP(3),
  ADD COLUMN "serviceCancellationPolicy" TEXT;
