CREATE TYPE "PracticeStripeOnboardingKind" AS ENUM ('HOSTED_V2', 'EXISTING_STANDARD');
CREATE TYPE "AppointmentStripeCheckoutState" AS ENUM ('RESERVED', 'PENDING', 'PAID', 'EXPIRED', 'FAILED');

CREATE TABLE "PracticeStripeMerchant" (
    "practiceId" TEXT NOT NULL,
    "id" TEXT NOT NULL,
    "kind" "PracticeStripeOnboardingKind" NOT NULL,
    "accountId" TEXT,
    "livemode" BOOLEAN NOT NULL,
    "oauthState" TEXT,
    "oauthOwnerId" TEXT,
    "oauthExpiresAt" TIMESTAMP(3),
    "oauthClaimedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "PracticeStripeMerchant_pkey" PRIMARY KEY ("practiceId"),
    CONSTRAINT "PracticeStripeMerchant_practiceId_fkey" FOREIGN KEY ("practiceId") REFERENCES "Practice"("id") ON DELETE RESTRICT ON UPDATE CASCADE
);
CREATE UNIQUE INDEX "PracticeStripeMerchant_id_key" ON "PracticeStripeMerchant"("id");
CREATE UNIQUE INDEX "PracticeStripeMerchant_oauthState_key" ON "PracticeStripeMerchant"("oauthState");
CREATE UNIQUE INDEX "PracticeStripeMerchant_accountId_livemode_key" ON "PracticeStripeMerchant"("accountId", "livemode");

CREATE TABLE "AppointmentStripePayment" (
    "appointmentId" TEXT NOT NULL,
    "merchantAccountId" TEXT NOT NULL,
    "livemode" BOOLEAN NOT NULL,
    "amountCents" INTEGER NOT NULL,
    "currency" TEXT NOT NULL,
    "paymentIntentId" TEXT,
    "paidAt" TIMESTAMP(3),
    CONSTRAINT "AppointmentStripePayment_pkey" PRIMARY KEY ("appointmentId"),
    CONSTRAINT "AppointmentStripePayment_appointmentId_fkey" FOREIGN KEY ("appointmentId") REFERENCES "Appointment"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "AppointmentStripePayment_receipt" CHECK (("paidAt" IS NULL) = ("paymentIntentId" IS NULL)),
    CONSTRAINT "AppointmentStripePayment_amount" CHECK ("amountCents" BETWEEN 50 AND 99999999 AND "currency" = 'usd')
);
CREATE UNIQUE INDEX "AppointmentStripePayment_merchantAccountId_livemode_paymentIntentId_key" ON "AppointmentStripePayment"("merchantAccountId", "livemode", "paymentIntentId");

CREATE TABLE "AppointmentStripeCheckoutAttempt" (
    "id" TEXT NOT NULL,
    "appointmentId" TEXT NOT NULL,
    "state" "AppointmentStripeCheckoutState" NOT NULL DEFAULT 'RESERVED',
    "sessionId" TEXT,
    "sequence" INTEGER NOT NULL DEFAULT 1,
    "returnUrl" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "AppointmentStripeCheckoutAttempt_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "AppointmentStripeCheckoutAttempt_appointmentId_fkey" FOREIGN KEY ("appointmentId") REFERENCES "AppointmentStripePayment"("appointmentId") ON DELETE RESTRICT ON UPDATE CASCADE
);
CREATE UNIQUE INDEX "AppointmentStripeCheckoutAttempt_sessionId_key" ON "AppointmentStripeCheckoutAttempt"("sessionId");
CREATE UNIQUE INDEX "AppointmentStripeCheckoutAttempt_appointmentId_sequence_key" ON "AppointmentStripeCheckoutAttempt"("appointmentId", "sequence");
-- Only one attempt can accept payment at any time.
CREATE UNIQUE INDEX "AppointmentStripeCheckoutAttempt_active" ON "AppointmentStripeCheckoutAttempt"("appointmentId") WHERE "state" IN ('RESERVED', 'PENDING');
