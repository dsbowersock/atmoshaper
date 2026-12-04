CREATE TYPE "PracticeWalkInStatus" AS ENUM ('WAITING', 'LEFT', 'BOOKED');

CREATE TABLE "PracticeWalkIn" (
    "id" TEXT NOT NULL,
    "practiceId" TEXT NOT NULL,
    "fixedLocationId" TEXT,
    "clientName" VARCHAR(80) NOT NULL,
    "arrivedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "countdownEndsAt" TIMESTAMP(3),
    "status" "PracticeWalkInStatus" NOT NULL DEFAULT 'WAITING',
    "appointmentId" TEXT,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "PracticeWalkIn_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "PracticeWalkIn_appointmentId_key" ON "PracticeWalkIn"("appointmentId");
CREATE INDEX "PracticeWalkIn_queue_idx" ON "PracticeWalkIn"("practiceId", "fixedLocationId", "status", "arrivedAt");

ALTER TABLE "PracticeWalkIn" ADD CONSTRAINT "PracticeWalkIn_practiceId_fkey"
    FOREIGN KEY ("practiceId") REFERENCES "Practice"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "PracticeWalkIn" ADD CONSTRAINT "PracticeWalkIn_fixedLocationId_practiceId_fkey"
    FOREIGN KEY ("fixedLocationId", "practiceId") REFERENCES "PracticeFixedLocation"("id", "practiceId") ON DELETE NO ACTION ON UPDATE CASCADE;
ALTER TABLE "PracticeWalkIn" ADD CONSTRAINT "PracticeWalkIn_appointmentId_fkey"
    FOREIGN KEY ("appointmentId") REFERENCES "Appointment"("id") ON DELETE SET NULL ON UPDATE CASCADE;
