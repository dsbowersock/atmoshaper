ALTER TABLE "CalendarImportNotice" ADD COLUMN "nextAttemptAt" TIMESTAMP(3);

CREATE INDEX "CalendarImportNotice_attemptedAt_nextAttemptAt_idx"
ON "CalendarImportNotice"("attemptedAt", "nextAttemptAt");
