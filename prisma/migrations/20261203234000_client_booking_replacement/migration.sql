-- Keep the original appointment intact until the replacement is confirmed.
CREATE TABLE "BookingReplacement" (
    "bookingGroupId" TEXT NOT NULL,
    "originalAppointmentId" TEXT,
    "originalRevision" TEXT NOT NULL,
    "replacementRevision" TEXT NOT NULL,

    CONSTRAINT "BookingReplacement_pkey" PRIMARY KEY ("bookingGroupId")
);

CREATE INDEX "BookingReplacement_originalAppointmentId_idx" ON "BookingReplacement"("originalAppointmentId");

ALTER TABLE "BookingReplacement" ADD CONSTRAINT "BookingReplacement_bookingGroupId_fkey"
    FOREIGN KEY ("bookingGroupId") REFERENCES "BookingGroup"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "BookingReplacement" ADD CONSTRAINT "BookingReplacement_originalAppointmentId_fkey"
    FOREIGN KEY ("originalAppointmentId") REFERENCES "Appointment"("id") ON DELETE SET NULL ON UPDATE CASCADE;
