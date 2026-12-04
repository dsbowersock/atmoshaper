ALTER TABLE "ServiceVariant" ADD COLUMN "eligibleProviderIds" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[];
ALTER TABLE "BookingGroup" ADD COLUMN "providerOfferOptionKey" TEXT;
