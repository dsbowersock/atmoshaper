CREATE TYPE "BookingEntryChannel" AS ENUM ('DISCOVERY', 'SOCIAL_LINK', 'OWNED_ACTION');

ALTER TABLE "BookingPolicy" ADD COLUMN "discoveryEnabled" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "BookingGroup" ADD COLUMN "entryChannel" "BookingEntryChannel";
