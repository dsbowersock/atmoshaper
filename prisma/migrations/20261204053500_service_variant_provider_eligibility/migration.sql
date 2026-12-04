ALTER TABLE "ServiceVariant" ADD COLUMN "eligibleProviderIds" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[];
