CREATE TYPE "BookingClientEligibility" AS ENUM ('ANY_CLIENT', 'NEW_CLIENTS', 'RETURNING_CLIENTS');

ALTER TABLE "BookingPolicy"
  ADD COLUMN "clientEligibility" "BookingClientEligibility" NOT NULL DEFAULT 'ANY_CLIENT';
