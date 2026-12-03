CREATE TABLE "BookingWaitlistCancellationRelease" (
  "id" TEXT NOT NULL,
  "practiceId" TEXT NOT NULL,
  "reservations" JSONB NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "expiresAt" TIMESTAMP(3) NOT NULL,
  "processedAt" TIMESTAMP(3),
  CONSTRAINT "BookingWaitlistCancellationRelease_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "BookingWaitlistCancellationRelease_practiceId_idx"
  ON "BookingWaitlistCancellationRelease"("practiceId");
ALTER TABLE "BookingWaitlistCancellationRelease" ADD CONSTRAINT "BookingWaitlistCancellationRelease_practiceId_fkey"
  FOREIGN KEY ("practiceId") REFERENCES "Practice"("id") ON DELETE CASCADE ON UPDATE CASCADE;
