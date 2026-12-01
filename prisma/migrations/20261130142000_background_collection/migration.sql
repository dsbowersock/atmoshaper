ALTER TABLE "CommerceOrderItem"
  ADD COLUMN "collectionOfferRevision" TEXT,
  ADD COLUMN "collectionBackgroundKeys" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
  ADD COLUMN "collectionAccessStatus" "BackgroundOwnershipStatus",
  ADD CONSTRAINT "CommerceOrderItem_collection_manifest_check" CHECK (
    (
      "productType" = 'background_collection'
      AND "productKey" = 'permanent-background-collection'
      AND "collectionOfferRevision" IS NOT NULL
      AND cardinality("collectionBackgroundKeys") > 0
      AND (("collectionAccessStatus" IS NOT NULL) = ("fulfillmentStatus" = 'FULFILLED'))
    ) OR (
      "productType" <> 'background_collection'
      AND "collectionOfferRevision" IS NULL
      AND cardinality("collectionBackgroundKeys") = 0
      AND "collectionAccessStatus" IS NULL
    )
  );

CREATE INDEX "CommerceOrderItem_collection_access_idx"
  ON "CommerceOrderItem" ("userId", "collectionAccessStatus");
