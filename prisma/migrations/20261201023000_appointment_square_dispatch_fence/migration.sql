-- Keep all existing dispatch markers: a request may already have reached Square.
-- New operations start unclaimed until preflight succeeds under the practice locks.
ALTER TABLE "AppointmentSquarePayment"
  ALTER COLUMN "dispatchStartedAt" DROP DEFAULT,
  ALTER COLUMN "dispatchStartedAt" DROP NOT NULL;
