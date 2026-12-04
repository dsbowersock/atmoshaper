ALTER TYPE "BookingCreditKind" ADD VALUE 'GIFT';

CREATE TYPE "BookingGiftCreditState" AS ENUM ('RESERVED', 'APPLIED', 'RELEASED');

ALTER TABLE "BookingCredit"
  ALTER COLUMN "serviceVariantId" DROP NOT NULL,
  ADD COLUMN "purchasedCents" INTEGER,
  ADD COLUMN "remainingCents" INTEGER,
  DROP CONSTRAINT "BookingCredit_valid_units_check",
  ADD CONSTRAINT "BookingCredit_valid_balance_check" CHECK (
    ("kind"::text = 'GIFT' AND "target" = 'APPOINTMENT' AND "serviceVariantId" IS NULL
      AND "purchasedUnits" = 0 AND "remainingUnits" = 0
      AND "purchasedCents" IS NOT NULL AND "purchasedCents" BETWEEN 1 AND 99999999
      AND "remainingCents" IS NOT NULL AND "remainingCents" BETWEEN 0 AND "purchasedCents")
    OR ("kind"::text <> 'GIFT' AND "serviceVariantId" IS NOT NULL AND "purchasedCents" IS NULL AND "remainingCents" IS NULL
      AND "purchasedUnits" BETWEEN 1 AND 100 AND "remainingUnits" BETWEEN 0 AND "purchasedUnits")
  );

-- Keep the reviewed service price, applied amount, and resulting balance even after a failed hold.
ALTER TABLE "BookingCreditRedemption"
  ADD COLUMN "giftState" "BookingGiftCreditState",
  ADD COLUMN "serviceAmountCents" INTEGER,
  ADD COLUMN "remainingCents" INTEGER,
  ADD CONSTRAINT "BookingCreditRedemption_valid_gift_check" CHECK (
    ("giftState" IS NULL AND "serviceAmountCents" IS NULL AND "remainingCents" IS NULL)
    OR ("giftState" IS NOT NULL AND "target" = 'APPOINTMENT' AND "remainingUnits" = 0
      AND "serviceAmountCents" IS NOT NULL AND "serviceAmountCents" BETWEEN "amountCents" AND 99999999
      AND "remainingCents" IS NOT NULL AND "remainingCents" BETWEEN 0 AND 99999999 - "amountCents")
  );
