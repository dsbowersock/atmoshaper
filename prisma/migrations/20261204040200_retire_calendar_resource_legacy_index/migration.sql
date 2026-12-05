-- The preceding migration establishes phase-aware uniqueness before this standalone drop.
DROP INDEX CONCURRENTLY "CalendarResourceBooking_eventId_resourceId_key";
