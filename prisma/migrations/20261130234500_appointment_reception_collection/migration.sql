ALTER TABLE "PracticeMembership"
    ADD COLUMN "practitionerMerchantOffer" TEXT,
    ADD COLUMN "practitionerMerchantId" TEXT,
    ADD CONSTRAINT "PracticeMembership_practitionerMerchantId_fkey"
      FOREIGN KEY ("practitionerMerchantId") REFERENCES "PracticeStripeMerchant"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
CREATE INDEX "PracticeMembership_practitionerMerchantId_idx" ON "PracticeMembership"("practitionerMerchantId");

ALTER TABLE "Appointment" ADD COLUMN "originalStripeMerchantId" TEXT;
ALTER TABLE "PracticeStripeMerchant" ADD COLUMN "collectionEnabled" BOOLEAN NOT NULL DEFAULT true;

CREATE TABLE "PracticeStripeReceptionGrant" (
    "membershipId" TEXT NOT NULL,
    "merchantId" TEXT NOT NULL,
    CONSTRAINT "PracticeStripeReceptionGrant_pkey" PRIMARY KEY ("membershipId", "merchantId"),
    CONSTRAINT "PracticeStripeReceptionGrant_membershipId_fkey" FOREIGN KEY ("membershipId") REFERENCES "PracticeMembership"("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "PracticeStripeReceptionGrant_merchantId_fkey" FOREIGN KEY ("merchantId") REFERENCES "PracticeStripeMerchant"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE INDEX "PracticeStripeReceptionGrant_merchantId_idx" ON "PracticeStripeReceptionGrant"("merchantId");
