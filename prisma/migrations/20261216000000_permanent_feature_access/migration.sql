-- A null expiry is reserved for explicitly approved permanent catalog access.
ALTER TABLE "TemporaryFeatureGrant" ALTER COLUMN "expiresAt" DROP NOT NULL;
ALTER TABLE "TemporaryFeatureGrant"
  ADD CONSTRAINT "TemporaryFeatureGrant_permanent_feature_check"
  CHECK ("expiresAt" IS NOT NULL OR "featureKey" = 'premium_backgrounds');
