ALTER TABLE "BookingPolicy" ADD COLUMN "publicRosterConfigured" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "ProviderBookingPolicy" ADD COLUMN "practitionerSlug" TEXT;

CREATE UNIQUE INDEX "ProviderBookingPolicy_practiceId_practitionerSlug_key"
  ON "ProviderBookingPolicy"("practiceId", "practitionerSlug");

-- The previously configured branded address is evidence of publication even
-- when the practice used the old implicit policy. Honor those existing links.
INSERT INTO "BookingPolicy" ("id", "practiceId", "enabled", "updatedAt")
SELECT 'legacy-public-booking-' || p."id", p."id", true, now()
FROM "Practice" p
WHERE p."publicBookingStateSlug" IS NOT NULL AND p."publicBookingSlug" IS NOT NULL
AND NOT EXISTS (
  SELECT 1 FROM "BookingPolicy" b WHERE b."practiceId" = p."id"
);
