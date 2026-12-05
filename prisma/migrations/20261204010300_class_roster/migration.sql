CREATE TYPE "CalendarClassAttendance" AS ENUM ('RESERVED', 'CHECKED_IN', 'ATTENDED', 'NO_SHOW');

-- Existing free-text room labels remain intact. Only explicitly assigned rooms can be enrolled in online.
ALTER TABLE "CalendarClass" ADD COLUMN "roomResourceId" TEXT;
ALTER TABLE "CalendarClass" ADD CONSTRAINT "CalendarClass_roomResourceId_fkey"
    FOREIGN KEY ("roomResourceId") REFERENCES "CalendarResource"("id") ON DELETE SET NULL ON UPDATE CASCADE;
CREATE INDEX "CalendarClass_roomResourceId_idx" ON "CalendarClass"("roomResourceId");

CREATE TABLE "CalendarClassEnrollment" (
    "id" TEXT NOT NULL,
    "classId" TEXT NOT NULL,
    "practiceClientId" TEXT NOT NULL,
    "attendance" "CalendarClassAttendance" NOT NULL DEFAULT 'RESERVED',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "CalendarClassEnrollment_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "CalendarClassEnrollment_classId_fkey"
        FOREIGN KEY ("classId") REFERENCES "CalendarClass"("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "CalendarClassEnrollment_practiceClientId_fkey"
        FOREIGN KEY ("practiceClientId") REFERENCES "PracticeClient"("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE UNIQUE INDEX "CalendarClassEnrollment_classId_practiceClientId_key"
    ON "CalendarClassEnrollment"("classId", "practiceClientId");
CREATE INDEX "CalendarClassEnrollment_practiceClientId_idx" ON "CalendarClassEnrollment"("practiceClientId");
