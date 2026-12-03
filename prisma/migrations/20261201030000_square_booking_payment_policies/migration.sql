-- Keep all existing Stripe booking holds, setup references and fee payments intact.
ALTER TABLE "AppointmentSquarePayment" ADD COLUMN "bookingPrepayment" BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN "expiryCheckAfter" TIMESTAMP(3), ADD COLUMN "expiryDeleteStartedAt" TIMESTAMP(3);
CREATE INDEX "AppointmentSquarePayment_expiry_idx"
  ON "AppointmentSquarePayment"("mode", "bookingPrepayment", "expiryCheckAfter");
ALTER TABLE "BookingPrepayment" ADD COLUMN "paymentProvider" TEXT NOT NULL DEFAULT 'STRIPE';
ALTER TABLE "BookingPrepayment"
  ADD COLUMN "squareLocationId" TEXT,
  ADD COLUMN "squareLocationName" TEXT,
  ADD CONSTRAINT "BookingPrepayment_paymentProvider_check" CHECK (
    ("paymentProvider" = 'STRIPE' AND "squareLocationId" IS NULL AND "squareLocationName" IS NULL)
    OR ("paymentProvider" = 'SQUARE' AND "squareLocationId" IS NOT NULL AND "squareLocationName" IS NOT NULL)
  );
ALTER TABLE "BookingCardConsent" ADD COLUMN "squareSetupRef" TEXT, ADD COLUMN "squareCardId" TEXT;
CREATE UNIQUE INDEX "BookingCardConsent_squareSetupRef_key" ON "BookingCardConsent"("squareSetupRef");
CREATE UNIQUE INDEX "BookingCardConsent_squareCardId_key" ON "BookingCardConsent"("squareCardId");
ALTER TABLE "AppointmentNoShowFee" ADD COLUMN "squarePaymentId" TEXT;
CREATE UNIQUE INDEX "AppointmentNoShowFee_squarePaymentId_key" ON "AppointmentNoShowFee"("squarePaymentId");
ALTER TABLE "PracticeSquareMerchant" ADD COLUMN "oauthCardReserve" BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN "cardReserveAuthorized" BOOLEAN NOT NULL DEFAULT false;
CREATE TABLE "PracticeSquareNoShowGrant" (
  "membershipId" TEXT NOT NULL,
  "merchantId" TEXT NOT NULL,
  CONSTRAINT "PracticeSquareNoShowGrant_pkey" PRIMARY KEY ("membershipId", "merchantId")
);
CREATE INDEX "PracticeSquareNoShowGrant_merchantId_idx" ON "PracticeSquareNoShowGrant"("merchantId");
ALTER TABLE "PracticeSquareNoShowGrant" ADD CONSTRAINT "PracticeSquareNoShowGrant_membershipId_fkey"
  FOREIGN KEY ("membershipId") REFERENCES "PracticeMembership"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "PracticeSquareNoShowGrant" ADD CONSTRAINT "PracticeSquareNoShowGrant_merchantId_fkey"
  FOREIGN KEY ("merchantId") REFERENCES "PracticeSquareMerchant"("id") ON DELETE CASCADE ON UPDATE CASCADE;
