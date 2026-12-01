-- AlterTable
ALTER TABLE "PracticeMembership" ADD COLUMN     "practitionerSquareMerchantId" TEXT,
ADD COLUMN     "practitionerSquareOffer" TEXT;

-- AlterTable
ALTER TABLE "Appointment" ADD COLUMN     "originalSquareMerchantId" TEXT;

-- CreateTable
CREATE TABLE "PracticeSquareMerchant" (
    "practiceId" TEXT NOT NULL,
    "id" TEXT NOT NULL,
    "mode" TEXT NOT NULL,
    "applicationId" TEXT NOT NULL,
    "merchantId" TEXT,
    "locationId" TEXT,
    "locationName" TEXT,
    "sellerName" TEXT,
    "confirmedById" TEXT,
    "useForNewAppointments" BOOLEAN NOT NULL DEFAULT false,
    "collectionEnabled" BOOLEAN NOT NULL DEFAULT false,
    "encryptedAccessToken" TEXT,
    "encryptedRefreshToken" TEXT,
    "tokenExpiresAt" TIMESTAMP(3),
    "authorizedAt" TIMESTAMP(3),
    "revokedAt" TIMESTAMP(3),
    "oauthState" TEXT,
    "oauthOwnerId" TEXT,
    "oauthExpiresAt" TIMESTAMP(3),
    "oauthClaimedAt" TIMESTAMP(3),

    CONSTRAINT "PracticeSquareMerchant_pkey" PRIMARY KEY ("practiceId")
);

-- CreateTable
CREATE TABLE "PracticeSquareReceptionGrant" (
    "membershipId" TEXT NOT NULL,
    "merchantId" TEXT NOT NULL,

    CONSTRAINT "PracticeSquareReceptionGrant_pkey" PRIMARY KEY ("membershipId","merchantId")
);

-- CreateTable
CREATE TABLE "AppointmentSquarePayment" (
    "appointmentId" TEXT NOT NULL,
    "id" TEXT NOT NULL,
    "merchantRef" TEXT NOT NULL,
    "merchantId" TEXT NOT NULL,
    "locationId" TEXT NOT NULL,
    "mode" TEXT NOT NULL,
    "amountCents" INTEGER NOT NULL,
    "currency" TEXT NOT NULL,
    "sellerName" TEXT NOT NULL,
    "receptionPracticeId" TEXT,
    "dispatchStartedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "linkId" TEXT,
    "checkoutUrl" TEXT,
    "orderId" TEXT,
    "paymentId" TEXT,
    "paidAt" TIMESTAMP(3),

    CONSTRAINT "AppointmentSquarePayment_pkey" PRIMARY KEY ("appointmentId")
);

-- CreateTable
CREATE TABLE "AppointmentSquareEvent" (
    "mode" TEXT NOT NULL,
    "eventId" TEXT NOT NULL,
    "processedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "AppointmentSquareEvent_pkey" PRIMARY KEY ("mode","eventId")
);

-- CreateIndex
CREATE UNIQUE INDEX "PracticeSquareMerchant_id_key" ON "PracticeSquareMerchant"("id");

-- CreateIndex
CREATE UNIQUE INDEX "PracticeSquareMerchant_oauthState_key" ON "PracticeSquareMerchant"("oauthState");

-- CreateIndex
CREATE UNIQUE INDEX "PracticeSquareMerchant_mode_merchantId_key" ON "PracticeSquareMerchant"("mode", "merchantId");

-- CreateIndex
CREATE INDEX "PracticeSquareReceptionGrant_merchantId_idx" ON "PracticeSquareReceptionGrant"("merchantId");

-- CreateIndex
CREATE UNIQUE INDEX "AppointmentSquarePayment_id_key" ON "AppointmentSquarePayment"("id");

-- CreateIndex
CREATE INDEX "AppointmentSquarePayment_merchantRef_idx" ON "AppointmentSquarePayment"("merchantRef");

-- CreateIndex
CREATE UNIQUE INDEX "AppointmentSquarePayment_mode_orderId_key" ON "AppointmentSquarePayment"("mode", "orderId");

-- CreateIndex
CREATE UNIQUE INDEX "AppointmentSquarePayment_mode_paymentId_key" ON "AppointmentSquarePayment"("mode", "paymentId");

-- CreateIndex
CREATE INDEX "PracticeMembership_practitionerSquareMerchantId_idx" ON "PracticeMembership"("practitionerSquareMerchantId");

-- CreateIndex
CREATE INDEX "Appointment_originalSquareMerchantId_idx" ON "Appointment"("originalSquareMerchantId");

-- AddForeignKey
ALTER TABLE "PracticeMembership" ADD CONSTRAINT "PracticeMembership_practitionerSquareMerchantId_fkey" FOREIGN KEY ("practitionerSquareMerchantId") REFERENCES "PracticeSquareMerchant"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Appointment" ADD CONSTRAINT "Appointment_originalSquareMerchantId_fkey" FOREIGN KEY ("originalSquareMerchantId") REFERENCES "PracticeSquareMerchant"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PracticeSquareMerchant" ADD CONSTRAINT "PracticeSquareMerchant_practiceId_fkey" FOREIGN KEY ("practiceId") REFERENCES "Practice"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PracticeSquareReceptionGrant" ADD CONSTRAINT "PracticeSquareReceptionGrant_membershipId_fkey" FOREIGN KEY ("membershipId") REFERENCES "PracticeMembership"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PracticeSquareReceptionGrant" ADD CONSTRAINT "PracticeSquareReceptionGrant_merchantId_fkey" FOREIGN KEY ("merchantId") REFERENCES "PracticeSquareMerchant"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AppointmentSquarePayment" ADD CONSTRAINT "AppointmentSquarePayment_appointmentId_fkey" FOREIGN KEY ("appointmentId") REFERENCES "Appointment"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AppointmentSquarePayment" ADD CONSTRAINT "AppointmentSquarePayment_merchantRef_fkey" FOREIGN KEY ("merchantRef") REFERENCES "PracticeSquareMerchant"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
-- A snapshot identifies at most one processor. A receipt always carries its verified provider evidence.
ALTER TABLE "Appointment" ADD CONSTRAINT "Appointment_single_recorded_processor"
CHECK ("originalSquareMerchantId" IS NULL OR "originalStripeMerchantId" IS NULL);

ALTER TABLE "AppointmentSquarePayment"
ADD CONSTRAINT "AppointmentSquarePayment_amount"
CHECK ("amountCents" BETWEEN 50 AND 99999999 AND "currency" = 'USD'),
ADD CONSTRAINT "AppointmentSquarePayment_receipt"
CHECK (("paidAt" IS NULL AND "paymentId" IS NULL)
  OR ("paidAt" IS NOT NULL AND "paymentId" IS NOT NULL AND "orderId" IS NOT NULL));
