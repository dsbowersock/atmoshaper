CREATE TABLE "ServiceTypeRoomMove" (
    "serviceTypeId" TEXT NOT NULL,
    "minutesAfterStart" INTEGER NOT NULL,
    "retainFirstRoom" BOOLEAN NOT NULL DEFAULT false,
    "firstRoomId" TEXT,
    "secondRoomId" TEXT,
    "firstPoolId" TEXT,
    "secondPoolId" TEXT,

    CONSTRAINT "ServiceTypeRoomMove_pkey" PRIMARY KEY ("serviceTypeId"),
    CONSTRAINT "ServiceTypeRoomMove_minutesAfterStart_check" CHECK ("minutesAfterStart" > 0),
    CONSTRAINT "ServiceTypeRoomMove_first_choice_check" CHECK ("firstRoomId" IS NULL OR "firstPoolId" IS NULL),
    CONSTRAINT "ServiceTypeRoomMove_second_choice_check" CHECK ("secondRoomId" IS NULL OR "secondPoolId" IS NULL),
    CONSTRAINT "ServiceTypeRoomMove_serviceTypeId_fkey" FOREIGN KEY ("serviceTypeId") REFERENCES "ServiceType"("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "ServiceTypeRoomMove_firstRoomId_fkey" FOREIGN KEY ("firstRoomId") REFERENCES "CalendarResource"("id") ON DELETE SET NULL ON UPDATE CASCADE,
    CONSTRAINT "ServiceTypeRoomMove_secondRoomId_fkey" FOREIGN KEY ("secondRoomId") REFERENCES "CalendarResource"("id") ON DELETE SET NULL ON UPDATE CASCADE,
    CONSTRAINT "ServiceTypeRoomMove_firstPoolId_fkey" FOREIGN KEY ("firstPoolId") REFERENCES "CalendarResourcePool"("id") ON DELETE SET NULL ON UPDATE CASCADE,
    CONSTRAINT "ServiceTypeRoomMove_secondPoolId_fkey" FOREIGN KEY ("secondPoolId") REFERENCES "CalendarResourcePool"("id") ON DELETE SET NULL ON UPDATE CASCADE
);

CREATE INDEX "ServiceTypeRoomMove_firstRoomId_idx" ON "ServiceTypeRoomMove"("firstRoomId");
CREATE INDEX "ServiceTypeRoomMove_secondRoomId_idx" ON "ServiceTypeRoomMove"("secondRoomId");
CREATE INDEX "ServiceTypeRoomMove_firstPoolId_idx" ON "ServiceTypeRoomMove"("firstPoolId");
CREATE INDEX "ServiceTypeRoomMove_secondPoolId_idx" ON "ServiceTypeRoomMove"("secondPoolId");

-- Keep legacy offer and booking rows intact. New offers can distinguish their room windows.
ALTER TABLE "BookingWaitlistTimedReservation" ADD COLUMN "resourceWindows" JSONB;
CREATE UNIQUE INDEX "CalendarResourceBooking_eventId_resourceId_startsAt_key" ON "CalendarResourceBooking"("eventId", "resourceId", "startsAt");
DROP INDEX "CalendarResourceBooking_eventId_resourceId_key";
