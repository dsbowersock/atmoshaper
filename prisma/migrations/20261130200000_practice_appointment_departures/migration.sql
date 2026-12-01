CREATE TYPE "AppointmentBookingOwnership" AS ENUM ('PRACTICE', 'PRACTITIONER');
CREATE TYPE "PracticeAppointmentDepartureState" AS ENUM ('OWNER_RESOLUTION', 'PENDING_SETUP', 'AWAITING_CLIENT', 'TRANSFERRED', 'RESOLVED', 'CANCELLED');

ALTER TABLE "Practice" ADD COLUMN "independentOwnerId" TEXT;
UPDATE "Practice" p
SET "independentOwnerId" = p."createdById"
WHERE p."bookingPaymentMode" IS NOT NULL
  AND EXISTS (
    SELECT 1 FROM "PracticeMembership" m
    WHERE m."practiceId" = p.id AND m."userId" = p."createdById" AND m.role = 'OWNER'
  );

ALTER TABLE "PracticeMembership"
  ADD COLUMN "practitionerOwnershipOfferedAt" TIMESTAMP(3),
  ADD COLUMN "practitionerOwnershipAcceptedAt" TIMESTAMP(3);

ALTER TABLE "Appointment"
  ADD COLUMN "bookingOwnership" "AppointmentBookingOwnership" NOT NULL DEFAULT 'PRACTICE',
  ADD COLUMN "bookingLocation" TEXT,
  ADD COLUMN "originalMerchantPracticeId" TEXT,
  ADD COLUMN "originalMerchantLabel" TEXT;

CREATE TABLE "PracticeAppointmentDeparture" (
  "id" TEXT NOT NULL,
  "appointmentId" TEXT NOT NULL,
  "practitionerId" TEXT NOT NULL,
  "independentPracticeId" TEXT,
  "state" "PracticeAppointmentDepartureState" NOT NULL,
  "originalStartsAt" TIMESTAMP(3) NOT NULL,
  "originalEndsAt" TIMESTAMP(3) NOT NULL,
  "originalLocation" TEXT,
  "originalMerchantPracticeId" TEXT,
  "originalMerchantLabel" TEXT,
  "proposedStartsAt" TIMESTAMP(3),
  "proposedEndsAt" TIMESTAMP(3),
  "proposedLocation" TEXT,
  "proposedMerchantPracticeId" TEXT,
  "proposedMerchantLabel" TEXT,
  "clientUserId" TEXT,
  "clientEmail" TEXT,
  "clientName" TEXT,
  "serviceName" TEXT NOT NULL,
  "revision" INTEGER NOT NULL DEFAULT 1,
  "clientConfirmedAt" TIMESTAMP(3),
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "PracticeAppointmentDeparture_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "PracticeAppointmentDepartureNotice" (
  "id" TEXT NOT NULL,
  "departureId" TEXT NOT NULL,
  "revision" INTEGER NOT NULL,
  "state" "PracticeAppointmentDepartureState" NOT NULL,
  "emailAttemptedAt" TIMESTAMP(3),
  "emailDeliveredAt" TIMESTAMP(3),
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "PracticeAppointmentDepartureNotice_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "PracticeAppointmentDeparture_appointmentId_state_idx" ON "PracticeAppointmentDeparture"("appointmentId", "state");
CREATE INDEX "PracticeAppointmentDeparture_practitionerId_state_idx" ON "PracticeAppointmentDeparture"("practitionerId", "state");
CREATE INDEX "PracticeAppointmentDeparture_independentPracticeId_state_idx" ON "PracticeAppointmentDeparture"("independentPracticeId", "state");
CREATE INDEX "PracticeAppointmentDeparture_clientUserId_idx" ON "PracticeAppointmentDeparture"("clientUserId");
CREATE INDEX "PracticeAppointmentDeparture_clientEmail_idx" ON "PracticeAppointmentDeparture"("clientEmail");
CREATE UNIQUE INDEX "PracticeAppointmentDepartureNotice_departureId_revision_key" ON "PracticeAppointmentDepartureNotice"("departureId", "revision");

ALTER TABLE "PracticeAppointmentDeparture"
  ADD CONSTRAINT "PracticeAppointmentDeparture_appointmentId_fkey" FOREIGN KEY ("appointmentId") REFERENCES "Appointment"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  ADD CONSTRAINT "PracticeAppointmentDeparture_independentPracticeId_fkey" FOREIGN KEY ("independentPracticeId") REFERENCES "Practice"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "PracticeAppointmentDepartureNotice"
  ADD CONSTRAINT "PracticeAppointmentDepartureNotice_departureId_fkey" FOREIGN KEY ("departureId") REFERENCES "PracticeAppointmentDeparture"("id") ON DELETE CASCADE ON UPDATE CASCADE;
