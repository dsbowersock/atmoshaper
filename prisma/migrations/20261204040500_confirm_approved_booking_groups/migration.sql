-- Repair ordinary bookings approved before Calendar synchronized the group.
-- Appointment, event, payment and delivery records retain their original history.
UPDATE "BookingGroup" AS g
SET "status" = 'CONFIRMED', "updatedAt" = CURRENT_TIMESTAMP
WHERE g."status" = 'REQUESTED'
  AND NOT g."couplesBooking"
  AND NOT EXISTS (SELECT 1 FROM "BookingPrepayment" AS p WHERE p."bookingGroupId" = g."id")
  AND NOT EXISTS (SELECT 1 FROM "BookingReplacement" AS r WHERE r."bookingGroupId" = g."id")
  AND EXISTS (SELECT 1 FROM "Appointment" AS a WHERE a."bookingGroupId" = g."id")
  AND NOT EXISTS (
    SELECT 1
    FROM "Appointment" AS a
    JOIN "CalendarEvent" AS e ON e."id" = a."eventId"
    WHERE a."bookingGroupId" = g."id"
      AND (
        a."practiceId" <> g."practiceId"
        OR a."practiceClientId" <> g."practiceClientId"
        OR a."status" <> 'CONFIRMED'
        OR e."practiceId" <> g."practiceId"
        OR e."kind" <> 'APPOINTMENT'
        OR e."status" <> 'CONFIRMED'
        OR NOT e."blocksAvailability"
      )
  );
