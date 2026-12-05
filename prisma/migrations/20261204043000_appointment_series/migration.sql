CREATE TABLE "AppointmentSeries" (
    "id" TEXT NOT NULL,
    "practiceId" TEXT NOT NULL,
    "firstLocalStart" TEXT NOT NULL,
    "timezone" TEXT NOT NULL,
    "intervalWeeks" INTEGER NOT NULL,
    "occurrenceCount" INTEGER NOT NULL,
    "selectedPositions" INTEGER[] NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "AppointmentSeries_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "AppointmentSeries_practiceId_fkey" FOREIGN KEY ("practiceId") REFERENCES "Practice"("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE UNIQUE INDEX "AppointmentSeries_id_practiceId_key" ON "AppointmentSeries"("id", "practiceId");
CREATE INDEX "AppointmentSeries_practiceId_idx" ON "AppointmentSeries"("practiceId");

ALTER TABLE "Appointment" ADD COLUMN "seriesId" TEXT, ADD COLUMN "seriesPosition" INTEGER;
ALTER TABLE "Appointment" ADD CONSTRAINT "Appointment_series_position_check"
    CHECK (("seriesId" IS NULL AND "seriesPosition" IS NULL) OR
           ("seriesId" IS NOT NULL AND "seriesPosition" IS NOT NULL AND "seriesPosition" > 0));
ALTER TABLE "Appointment" ADD CONSTRAINT "Appointment_seriesId_practiceId_fkey"
    FOREIGN KEY ("seriesId", "practiceId") REFERENCES "AppointmentSeries"("id", "practiceId") ON DELETE NO ACTION ON UPDATE CASCADE;
CREATE UNIQUE INDEX "Appointment_seriesId_seriesPosition_key" ON "Appointment"("seriesId", "seriesPosition");
