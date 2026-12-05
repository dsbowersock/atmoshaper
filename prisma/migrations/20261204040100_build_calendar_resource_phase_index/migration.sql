-- Run as a standalone statement so writes can continue while the old unique index still guards bookings.
CREATE UNIQUE INDEX CONCURRENTLY "CalendarResourceBooking_eventId_resourceId_startsAt_key"
ON "CalendarResourceBooking"("eventId", "resourceId", "startsAt");
