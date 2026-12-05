-- Existing one-off classes retain their event and enrollment rows.
CREATE TABLE "CalendarClassSeries" (
    "id" TEXT NOT NULL,
    "practiceId" TEXT NOT NULL,
    "firstStartsAt" TIMESTAMP(3) NOT NULL,
    "timezone" TEXT NOT NULL,
    "intervalWeeks" INTEGER NOT NULL,
    "sessionCount" INTEGER NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "CalendarClassSeries_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "CalendarClassSeries_schedule_check" CHECK ("intervalWeeks" IN (1, 2) AND "sessionCount" BETWEEN 2 AND 12),
    CONSTRAINT "CalendarClassSeries_practiceId_fkey" FOREIGN KEY ("practiceId") REFERENCES "Practice"("id") ON DELETE CASCADE ON UPDATE CASCADE
);

ALTER TABLE "CalendarClass"
    ADD COLUMN "seriesId" TEXT,
    ADD COLUMN "seriesPosition" INTEGER,
    ADD CONSTRAINT "CalendarClass_series_position_check" CHECK (
        ("seriesId" IS NULL AND "seriesPosition" IS NULL)
        OR ("seriesId" IS NOT NULL AND "seriesPosition" IS NOT NULL AND "seriesPosition" BETWEEN 1 AND 12)
    ),
    ADD CONSTRAINT "CalendarClass_seriesId_fkey" FOREIGN KEY ("seriesId") REFERENCES "CalendarClassSeries"("id") ON DELETE NO ACTION ON UPDATE CASCADE;

CREATE INDEX "CalendarClassSeries_practiceId_idx" ON "CalendarClassSeries"("practiceId");
CREATE UNIQUE INDEX "CalendarClass_seriesId_seriesPosition_key" ON "CalendarClass"("seriesId", "seriesPosition");
