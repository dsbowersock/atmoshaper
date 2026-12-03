ALTER TABLE "PracticeInvitation" ADD COLUMN "requiresSupporterSponsorship" BOOLEAN NOT NULL DEFAULT false;

-- CreateEnum
CREATE TYPE "PracticeSupporterSponsorshipState" AS ENUM ('OFFERED', 'ACCEPTED', 'CHECKOUT_PENDING', 'FIRST_PAYMENT_FAILED', 'ACTIVE', 'CANCELED');

-- CreateTable
CREATE TABLE "PracticeSupporterBillingGrant" (
    "membershipId" TEXT NOT NULL,
    "grantedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "PracticeSupporterBillingGrant_pkey" PRIMARY KEY ("membershipId")
);

-- CreateTable
CREATE TABLE "PracticeSupporterSponsorship" (
    "id" TEXT NOT NULL,
    "practiceId" TEXT NOT NULL,
    "invitationId" TEXT,
    "beneficiaryUserId" TEXT,
    "offeredByUserId" TEXT,
    "payerUserId" TEXT,
    "state" "PracticeSupporterSponsorshipState" NOT NULL DEFAULT 'OFFERED',
    "amountChoiceId" TEXT NOT NULL,
    "amountCents" INTEGER NOT NULL,
    "interval" TEXT NOT NULL,
    "priceId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "roleAcceptedAt" TIMESTAMP(3),
    "sponsorshipAcceptedAt" TIMESTAMP(3),
    "payerAuthorizedAt" TIMESTAMP(3),
    "billingAcceptanceId" TEXT,
    "dispatchStartedAt" TIMESTAMP(3),
    "checkoutExpiresAt" TIMESTAMP(3),
    "stripeCustomerId" TEXT,
    "stripeCheckoutSessionId" TEXT,
    "stripeSubscriptionId" TEXT,
    "firstInvoiceId" TEXT,
    "firstPaymentFailedAt" TIMESTAMP(3),
    "firstPaidAt" TIMESTAMP(3),
    "coverageStartsAt" TIMESTAMP(3),
    "paidThrough" TIMESTAMP(3),

    CONSTRAINT "PracticeSupporterSponsorship_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "SupporterFundingClaim" (
    "userId" TEXT NOT NULL,
    "sponsorshipId" TEXT,
    "selfCheckoutUntil" TIMESTAMP(3),

    CONSTRAINT "SupporterFundingClaim_pkey" PRIMARY KEY ("userId")
);

-- CreateIndex
CREATE UNIQUE INDEX "PracticeSupporterSponsorship_stripeCustomerId_key" ON "PracticeSupporterSponsorship"("stripeCustomerId");

-- CreateIndex
CREATE UNIQUE INDEX "PracticeSupporterSponsorship_stripeCheckoutSessionId_key" ON "PracticeSupporterSponsorship"("stripeCheckoutSessionId");

-- CreateIndex
CREATE UNIQUE INDEX "PracticeSupporterSponsorship_stripeSubscriptionId_key" ON "PracticeSupporterSponsorship"("stripeSubscriptionId");

-- CreateIndex
CREATE UNIQUE INDEX "PracticeSupporterSponsorship_firstInvoiceId_key" ON "PracticeSupporterSponsorship"("firstInvoiceId");

-- CreateIndex
CREATE INDEX "PracticeSupporterSponsorship_practiceId_createdAt_idx" ON "PracticeSupporterSponsorship"("practiceId", "createdAt");

-- CreateIndex
CREATE INDEX "PracticeSupporterSponsorship_beneficiaryUserId_state_idx" ON "PracticeSupporterSponsorship"("beneficiaryUserId", "state");

-- CreateIndex
CREATE INDEX "PracticeSupporterSponsorship_invitationId_state_idx" ON "PracticeSupporterSponsorship"("invitationId", "state");

-- CreateIndex
CREATE UNIQUE INDEX "SupporterFundingClaim_sponsorshipId_key" ON "SupporterFundingClaim"("sponsorshipId");

-- AddForeignKey
ALTER TABLE "PracticeSupporterBillingGrant" ADD CONSTRAINT "PracticeSupporterBillingGrant_membershipId_fkey" FOREIGN KEY ("membershipId") REFERENCES "PracticeMembership"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PracticeSupporterSponsorship" ADD CONSTRAINT "PracticeSupporterSponsorship_practiceId_fkey" FOREIGN KEY ("practiceId") REFERENCES "Practice"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PracticeSupporterSponsorship" ADD CONSTRAINT "PracticeSupporterSponsorship_invitationId_fkey" FOREIGN KEY ("invitationId") REFERENCES "PracticeInvitation"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PracticeSupporterSponsorship" ADD CONSTRAINT "PracticeSupporterSponsorship_beneficiaryUserId_fkey" FOREIGN KEY ("beneficiaryUserId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PracticeSupporterSponsorship" ADD CONSTRAINT "PracticeSupporterSponsorship_offeredByUserId_fkey" FOREIGN KEY ("offeredByUserId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PracticeSupporterSponsorship" ADD CONSTRAINT "PracticeSupporterSponsorship_payerUserId_fkey" FOREIGN KEY ("payerUserId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SupporterFundingClaim" ADD CONSTRAINT "SupporterFundingClaim_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SupporterFundingClaim" ADD CONSTRAINT "SupporterFundingClaim_sponsorshipId_fkey" FOREIGN KEY ("sponsorshipId") REFERENCES "PracticeSupporterSponsorship"("id") ON DELETE RESTRICT ON UPDATE CASCADE;


-- Keep one live offer per invite or member in a practice while preserving canceled records.
CREATE UNIQUE INDEX "PracticeSupporterSponsorship_open_invitation" ON "PracticeSupporterSponsorship"("invitationId") WHERE "state" <> 'CANCELED';
CREATE UNIQUE INDEX "PracticeSupporterSponsorship_open_member_offer" ON "PracticeSupporterSponsorship"("practiceId", "beneficiaryUserId") WHERE "state" <> 'CANCELED';
ALTER TABLE "SupporterFundingClaim" ADD CONSTRAINT "SupporterFundingClaim_single_payer" CHECK ("sponsorshipId" IS NULL OR "selfCheckoutUntil" IS NULL);
ALTER TABLE "PracticeSupporterSponsorship"
  ADD CONSTRAINT "PracticeSupporterSponsorship_terms" CHECK ("amountCents" > 0 AND "interval" IN ('month', 'year')),
  ADD CONSTRAINT "PracticeSupporterSponsorship_target" CHECK ("invitationId" IS NOT NULL OR "beneficiaryUserId" IS NOT NULL),
  ADD CONSTRAINT "PracticeSupporterSponsorship_separate_payer" CHECK ("payerUserId" IS NULL OR "payerUserId" <> "beneficiaryUserId"),
  ADD CONSTRAINT "PracticeSupporterSponsorship_confirmed_coverage" CHECK (
    "state" <> 'ACTIVE' OR (
      "beneficiaryUserId" IS NOT NULL AND "sponsorshipAcceptedAt" IS NOT NULL AND
      "payerUserId" IS NOT NULL AND "payerAuthorizedAt" IS NOT NULL AND "billingAcceptanceId" IS NOT NULL AND
      "stripeCustomerId" IS NOT NULL AND "stripeSubscriptionId" IS NOT NULL AND "firstInvoiceId" IS NOT NULL AND
      "firstPaidAt" IS NOT NULL AND "coverageStartsAt" IS NOT NULL AND "paidThrough" IS NOT NULL AND
      "coverageStartsAt" <= "firstPaidAt" AND "firstPaidAt" < "paidThrough" AND
      ("invitationId" IS NULL OR "roleAcceptedAt" IS NOT NULL)
    )
  );
