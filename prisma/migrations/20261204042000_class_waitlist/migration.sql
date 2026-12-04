ALTER TABLE "BookingPolicy" ADD COLUMN "classWaitlistEnabled" BOOLEAN NOT NULL DEFAULT false;

ALTER TABLE "CalendarClass" ADD COLUMN "waitlistEnabled" BOOLEAN NOT NULL DEFAULT false;

CREATE TABLE "CalendarClassWaitlistEntry" (
    "id" TEXT NOT NULL,
    "classId" TEXT NOT NULL,
    "practiceClientId" TEXT NOT NULL,
    "startsAt" TIMESTAMP(3) NOT NULL,
    "endsAt" TIMESTAMP(3) NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "CalendarClassWaitlistEntry_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "CalendarClassWaitlistEntry_classId_fkey"
        FOREIGN KEY ("classId") REFERENCES "CalendarClass"("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "CalendarClassWaitlistEntry_practiceClientId_fkey"
        FOREIGN KEY ("practiceClientId") REFERENCES "PracticeClient"("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE UNIQUE INDEX "CalendarClassWaitlistEntry_classId_practiceClientId_key"
    ON "CalendarClassWaitlistEntry"("classId", "practiceClientId");
CREATE INDEX "CalendarClassWaitlistEntry_practiceClientId_idx" ON "CalendarClassWaitlistEntry"("practiceClientId");
