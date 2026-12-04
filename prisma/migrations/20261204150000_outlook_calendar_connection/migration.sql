ALTER TYPE "ExternalCalendarProvider" ADD VALUE 'OUTLOOK';

ALTER TABLE "ExternalCalendarSource" ADD COLUMN "outboundEligible" BOOLEAN NOT NULL DEFAULT false;
