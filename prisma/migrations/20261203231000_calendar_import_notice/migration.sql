CREATE TABLE "CalendarImportNotice" (
    "eventId" TEXT NOT NULL,
    "importAuditId" TEXT NOT NULL,
    "recipientDigest" TEXT NOT NULL,
    "attemptedAt" TIMESTAMP(3),
    "deliveredAt" TIMESTAMP(3),

    CONSTRAINT "CalendarImportNotice_pkey" PRIMARY KEY ("eventId")
);

CREATE INDEX "CalendarImportNotice_importAuditId_idx" ON "CalendarImportNotice"("importAuditId");

ALTER TABLE "CalendarImportNotice" ADD CONSTRAINT "CalendarImportNotice_eventId_fkey" FOREIGN KEY ("eventId") REFERENCES "CalendarEvent"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "CalendarImportNotice" ADD CONSTRAINT "CalendarImportNotice_importAuditId_fkey" FOREIGN KEY ("importAuditId") REFERENCES "CalendarAuditLog"("id") ON DELETE CASCADE ON UPDATE CASCADE;
