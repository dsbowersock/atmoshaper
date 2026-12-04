CREATE TABLE "PracticeFixedLocation" (
    "id" TEXT NOT NULL,
    "practiceId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "address" TEXT,
    "timezone" TEXT NOT NULL,
    "weeklyHours" JSONB NOT NULL,
    "published" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "PracticeFixedLocation_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "PracticeFixedLocation_id_practiceId_key" ON "PracticeFixedLocation"("id", "practiceId");
CREATE INDEX "PracticeFixedLocation_practiceId_published_idx" ON "PracticeFixedLocation"("practiceId", "published");
ALTER TABLE "PracticeFixedLocation" ADD CONSTRAINT "PracticeFixedLocation_practiceId_fkey"
    FOREIGN KEY ("practiceId") REFERENCES "Practice"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "Appointment"
    ADD COLUMN "fixedLocationId" TEXT,
    ADD COLUMN "bookingLocationVersion" TIMESTAMP(3),
    ADD COLUMN "bookingTimezone" TEXT,
    ADD COLUMN "bookingLocationAddress" TEXT,
    ADD COLUMN "bookingLocationHours" JSONB,
    ADD CONSTRAINT "Appointment_fixedLocationId_practiceId_fkey"
      FOREIGN KEY ("fixedLocationId", "practiceId") REFERENCES "PracticeFixedLocation"("id", "practiceId")
      ON DELETE NO ACTION ON UPDATE CASCADE;
