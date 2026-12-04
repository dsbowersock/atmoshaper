-- CreateEnum
CREATE TYPE "BookingCreditKind" AS ENUM ('PASS', 'PACKAGE');

-- CreateEnum
CREATE TYPE "BookingCreditTarget" AS ENUM ('APPOINTMENT', 'CLASS');

-- CreateTable
CREATE TABLE "BookingCredit" (
    "id" TEXT NOT NULL,
    "practiceId" TEXT NOT NULL,
    "purchaserUserId" TEXT NOT NULL,
    "recordedById" TEXT,
    "purchaseReference" TEXT NOT NULL,
    "kind" "BookingCreditKind" NOT NULL,
    "target" "BookingCreditTarget" NOT NULL,
    "label" TEXT NOT NULL,
    "serviceVariantId" TEXT NOT NULL,
    "merchantKey" TEXT NOT NULL,
    "merchantProvider" TEXT NOT NULL,
    "merchantRef" TEXT NOT NULL,
    "currency" TEXT NOT NULL,
    "purchasedUnits" INTEGER NOT NULL,
    "remainingUnits" INTEGER NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "BookingCredit_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "BookingCreditRedemption" (
    "id" TEXT NOT NULL,
    "creditId" TEXT NOT NULL,
    "bookingGroupId" TEXT,
    "classEnrollmentId" TEXT,
    "commitmentId" TEXT NOT NULL,
    "targetId" TEXT NOT NULL,
    "target" "BookingCreditTarget" NOT NULL,
    "merchantPracticeId" TEXT NOT NULL,
    "merchantLabel" TEXT NOT NULL,
    "merchantKey" TEXT NOT NULL,
    "merchantProvider" TEXT NOT NULL,
    "merchantRef" TEXT NOT NULL,
    "amountCents" INTEGER NOT NULL,
    "currency" TEXT NOT NULL,
    "remainingUnits" INTEGER NOT NULL,
    "reviewedPaymentPolicy" TEXT NOT NULL DEFAULT '',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "BookingCreditRedemption_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "BookingCredit_practiceId_purchaserUserId_target_idx" ON "BookingCredit"("practiceId", "purchaserUserId", "target");

-- CreateIndex
CREATE UNIQUE INDEX "BookingCredit_practiceId_purchaseReference_key" ON "BookingCredit"("practiceId", "purchaseReference");

-- CreateIndex
CREATE UNIQUE INDEX "BookingCreditRedemption_bookingGroupId_key" ON "BookingCreditRedemption"("bookingGroupId");

-- CreateIndex
CREATE UNIQUE INDEX "BookingCreditRedemption_classEnrollmentId_key" ON "BookingCreditRedemption"("classEnrollmentId");

-- CreateIndex
CREATE UNIQUE INDEX "BookingCreditRedemption_commitmentId_key" ON "BookingCreditRedemption"("commitmentId");

-- CreateIndex
CREATE INDEX "BookingCreditRedemption_creditId_idx" ON "BookingCreditRedemption"("creditId");

-- AddForeignKey
ALTER TABLE "BookingCredit" ADD CONSTRAINT "BookingCredit_practiceId_fkey" FOREIGN KEY ("practiceId") REFERENCES "Practice"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "BookingCredit" ADD CONSTRAINT "BookingCredit_purchaserUserId_fkey" FOREIGN KEY ("purchaserUserId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "BookingCredit" ADD CONSTRAINT "BookingCredit_recordedById_fkey" FOREIGN KEY ("recordedById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "BookingCreditRedemption" ADD CONSTRAINT "BookingCreditRedemption_creditId_fkey" FOREIGN KEY ("creditId") REFERENCES "BookingCredit"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "BookingCreditRedemption" ADD CONSTRAINT "BookingCreditRedemption_bookingGroupId_fkey" FOREIGN KEY ("bookingGroupId") REFERENCES "BookingGroup"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "BookingCreditRedemption" ADD CONSTRAINT "BookingCreditRedemption_classEnrollmentId_fkey" FOREIGN KEY ("classEnrollmentId") REFERENCES "CalendarClassEnrollment"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- Restoration may return units, up to the size of the recorded purchase.
ALTER TABLE "BookingCredit" ADD CONSTRAINT "BookingCredit_valid_units_check"
  CHECK ("purchasedUnits" BETWEEN 1 AND 100 AND "remainingUnits" BETWEEN 0 AND "purchasedUnits");

-- Keep the durable commitment ID when a live Calendar row is removed.
ALTER TABLE "BookingCreditRedemption" ADD CONSTRAINT "BookingCreditRedemption_valid_commitment_check"
  CHECK ("amountCents" > 0 AND "remainingUnits" >= 0 AND (
    ("target" = 'APPOINTMENT' AND "classEnrollmentId" IS NULL AND "targetId" = "commitmentId")
    OR ("target" = 'CLASS' AND "bookingGroupId" IS NULL
      AND ("classEnrollmentId" IS NULL OR "classEnrollmentId" = "commitmentId"))
  ));

ALTER TABLE "BookingCredit" ADD CONSTRAINT "BookingCredit_valid_merchant_check"
  CHECK ("merchantProvider" IN ('PRACTICE', 'STRIPE', 'SQUARE')
    AND ("merchantProvider" <> 'PRACTICE' OR "merchantRef" = "practiceId"));
ALTER TABLE "BookingCreditRedemption" ADD CONSTRAINT "BookingCreditRedemption_valid_merchant_check"
  CHECK ("merchantProvider" IN ('PRACTICE', 'STRIPE', 'SQUARE')
    AND ("merchantProvider" <> 'PRACTICE' OR "merchantRef" = "merchantPracticeId"));
