-- The first migration enforces the check for new writes. Scan existing rows after that lock commits.
ALTER TABLE "TemporaryFeatureGrant"
  VALIDATE CONSTRAINT "TemporaryFeatureGrant_permanent_feature_check";
