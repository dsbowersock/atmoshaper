CREATE TYPE "BookingAttendeeKind" AS ENUM ('GUEST', 'DEPENDENT');

ALTER TABLE "BookingPolicy" ADD COLUMN "allowBookingForOthers" BOOLEAN NOT NULL DEFAULT false;

ALTER TABLE "Appointment"
  ADD COLUMN "attendeeKind" "BookingAttendeeKind",
  ADD COLUMN "attendeeName" TEXT,
  ADD COLUMN "attendeeEmail" TEXT,
  ADD CONSTRAINT "Appointment_attendee_snapshot_check" CHECK (
    ("attendeeKind" IS NULL AND "attendeeName" IS NULL AND "attendeeEmail" IS NULL)
    OR (
      "attendeeKind" IS NOT NULL AND "attendeeName" IS NOT NULL AND length("attendeeName") BETWEEN 1 AND 191
      AND (
        ("attendeeKind" = 'GUEST' AND "attendeeEmail" IS NOT NULL AND length("attendeeEmail") BETWEEN 1 AND 254)
        OR ("attendeeKind" = 'DEPENDENT' AND "attendeeEmail" IS NULL)
      )
    )
  );
