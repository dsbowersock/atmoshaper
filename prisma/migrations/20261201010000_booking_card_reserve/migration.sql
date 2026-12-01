ALTER TYPE "PracticeBookingPaymentMode" ADD VALUE 'CARD_TO_RESERVE';
ALTER TABLE "Practice" ADD COLUMN "cardReserveFeeCents" INTEGER,
  ADD COLUMN "cardReserveCancelHours" INTEGER, ADD COLUMN "cardReserveGraceMinutes" INTEGER;
ALTER TABLE "PracticeMembership" ADD COLUMN "cardReservePolicyKey" TEXT;
ALTER TABLE "Appointment" ADD COLUMN "cardReserveCancelledAt" TIMESTAMP(3),
  ADD COLUMN "cardReserveOriginalStart" TIMESTAMP(3),
  ADD COLUMN "cardReserveFeeRevokedAt" TIMESTAMP(3);
CREATE TABLE "PracticeStripeNoShowGrant" (
  "membershipId" TEXT NOT NULL REFERENCES "PracticeMembership"(id) ON DELETE CASCADE ON UPDATE CASCADE,
  "merchantId" TEXT NOT NULL REFERENCES "PracticeStripeMerchant"(id) ON DELETE CASCADE ON UPDATE CASCADE,
  PRIMARY KEY ("membershipId", "merchantId")
);
CREATE INDEX "PracticeStripeNoShowGrant_merchantId_idx" ON "PracticeStripeNoShowGrant"("merchantId");
CREATE TABLE "BookingCardConsent" (
  "bookingGroupId" TEXT PRIMARY KEY REFERENCES "BookingPrepayment"("bookingGroupId") ON DELETE CASCADE ON UPDATE CASCADE,
  "termsKey" TEXT NOT NULL,
  "feeCents" INTEGER NOT NULL CHECK ("feeCents" BETWEEN 50 AND 99999999),
  "cancelHours" INTEGER NOT NULL CHECK ("cancelHours" BETWEEN 0 AND 720),
  "graceMinutes" INTEGER NOT NULL CHECK ("graceMinutes" BETWEEN 0 AND 1440),
  "acceptedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "sellerName" TEXT,
  "statementDescriptor" TEXT,
  "authorizedAt" TIMESTAMP(3),
  "returnOrigin" TEXT,
  "dispatchStartedAt" TIMESTAMP(3),
  "customerId" TEXT,
  "sessionId" TEXT,
  "setupIntentId" TEXT,
  "paymentMethodId" TEXT,
  "verifiedAt" TIMESTAMP(3)
);
CREATE UNIQUE INDEX "BookingCardConsent_sessionId_key" ON "BookingCardConsent"("sessionId");
CREATE UNIQUE INDEX "BookingCardConsent_setupIntentId_key" ON "BookingCardConsent"("setupIntentId");
CREATE TYPE "AppointmentNoShowFeeState" AS ENUM ('RESERVED', 'RECOVERY_REQUIRED', 'RECOVERY_READY', 'PAID', 'WAIVED');
CREATE TABLE "AppointmentNoShowFee" (
  "appointmentId" TEXT PRIMARY KEY REFERENCES "Appointment"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  "operationId" TEXT NOT NULL,
  "actorUserId" TEXT NOT NULL,
  "outcome" "AppointmentStatus" NOT NULL CHECK ("outcome" IN ('NO_SHOW', 'CANCELLED')),
  "amountCents" INTEGER NOT NULL CHECK ("amountCents" BETWEEN 0 AND 99999999),
  "state" "AppointmentNoShowFeeState" NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "dispatchStartedAt" TIMESTAMP(3),
  "paymentIntentId" TEXT,
  "recoveryStartedAt" TIMESTAMP(3),
  "recoverySequence" INTEGER NOT NULL DEFAULT 1 CHECK ("recoverySequence" > 0),
  "recoveryOrigin" TEXT,
  "recoverySessionId" TEXT,
  "recoveryPaymentIntentId" TEXT,
  "paidAt" TIMESTAMP(3)
);
CREATE UNIQUE INDEX "AppointmentNoShowFee_operationId_key" ON "AppointmentNoShowFee"("operationId");
CREATE UNIQUE INDEX "AppointmentNoShowFee_paymentIntentId_key" ON "AppointmentNoShowFee"("paymentIntentId");
CREATE UNIQUE INDEX "AppointmentNoShowFee_recoverySessionId_key" ON "AppointmentNoShowFee"("recoverySessionId");
CREATE UNIQUE INDEX "AppointmentNoShowFee_recoveryPaymentIntentId_key" ON "AppointmentNoShowFee"("recoveryPaymentIntentId");
