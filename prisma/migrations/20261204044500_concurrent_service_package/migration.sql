ALTER TABLE "ServiceVariant"
ADD COLUMN "concurrentPackageName" TEXT,
ADD COLUMN "concurrentPackageVariantIds" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[];

ALTER TABLE "BookingGroup"
ADD COLUMN "concurrentPackageOptionKey" TEXT,
ADD COLUMN "concurrentPackageName" TEXT;
