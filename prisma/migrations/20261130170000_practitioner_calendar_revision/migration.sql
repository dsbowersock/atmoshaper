-- A per-user write fence across all practice calendars, including existing accounts.
CREATE TABLE "PractitionerCalendarRevision" (
    "userId" TEXT NOT NULL,
    "revision" BIGINT NOT NULL DEFAULT 0,
    CONSTRAINT "PractitionerCalendarRevision_pkey" PRIMARY KEY ("userId"),
    CONSTRAINT "PractitionerCalendarRevision_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
