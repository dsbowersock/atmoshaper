ALTER TABLE "PracticeSupporterSponsorship"
  ADD COLUMN "renewalInvoiceId" TEXT,
  ADD COLUMN "recoveryUntil" TIMESTAMP(3),
  ADD COLUMN "renewalStopRequestedAt" TIMESTAMP(3),
  ADD COLUMN "renewalStopConfirmedAt" TIMESTAMP(3),
  ADD COLUMN "providerEndedAt" TIMESTAMP(3),
  ADD COLUMN "accessEndedAt" TIMESTAMP(3),
  ADD COLUMN "scheduledStartAt" TIMESTAMP(3),
  ADD COLUMN "replacesSelfSubscriptionId" TEXT,
  ADD COLUMN "replacesSelfCustomerId" TEXT,
  ADD COLUMN "replacesSelfPriceId" TEXT,
  ADD COLUMN "scheduledCardReadyAt" TIMESTAMP(3),
  ADD COLUMN "scheduledSelfStopAuthorizedAt" TIMESTAMP(3),
  ADD COLUMN "scheduledDispatchAt" TIMESTAMP(3),
  ADD COLUMN "renewalCheckedAt" TIMESTAMP(3);

-- Terminal funding stays available as history without preventing an authorized replacement.
DROP INDEX "PracticeSupporterSponsorship_open_member_offer";
CREATE UNIQUE INDEX "PracticeSupporterSponsorship_open_member_offer" ON "PracticeSupporterSponsorship"("practiceId", "beneficiaryUserId")
  WHERE "state" <> 'CANCELED' AND "providerEndedAt" IS NULL;

CREATE UNIQUE INDEX "PracticeSupporterSponsorship_renewalInvoiceId_key" ON "PracticeSupporterSponsorship"("renewalInvoiceId");
CREATE INDEX "PracticeSupporterSponsorship_state_paidThrough_idx" ON "PracticeSupporterSponsorship"("state", "paidThrough");

-- Only newly verified active personal coverage is eligible for lapse recovery and notices.
ALTER TABLE "MembershipSubscription" ADD COLUMN "selfPaidCoverageEnd" TIMESTAMP(3);
ALTER TABLE "MembershipSubscription" ADD COLUMN "selfPaidLapseBoundary" TIMESTAMP(3);
CREATE INDEX "MembershipSubscription_selfPaidCoverageEnd_idx" ON "MembershipSubscription"("selfPaidCoverageEnd");

CREATE TYPE "SupporterSponsorshipNoticeKind" AS ENUM ('FIRST_PAYMENT_RECOVERY', 'PAYMENT_RECOVERY', 'RENEWAL_ENDING', 'ACCESS_PAUSED', 'TEAM_ACCESS_PAUSED');

CREATE TABLE "SupporterSponsorshipNotice" (
  "id" TEXT NOT NULL,
  "sponsorshipId" TEXT,
  "membershipSubscriptionId" TEXT,
  "coverageUserId" TEXT,
  "recipientUserId" TEXT NOT NULL,
  "kind" "SupporterSponsorshipNoticeKind" NOT NULL,
  "coverageBoundary" TIMESTAMP(3) NOT NULL,
  "practiceId" TEXT NOT NULL DEFAULT '',
  "attemptedAt" TIMESTAMP(3),
  "deliveredAt" TIMESTAMP(3),
  CONSTRAINT "SupporterSponsorshipNotice_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "SupporterSponsorshipNotice_sponsorshipId_fkey" FOREIGN KEY ("sponsorshipId") REFERENCES "PracticeSupporterSponsorship"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "SupporterSponsorshipNotice_membershipSubscriptionId_fkey" FOREIGN KEY ("membershipSubscriptionId") REFERENCES "MembershipSubscription"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "SupporterSponsorshipNotice_source_check" CHECK (
    ("sponsorshipId" IS NOT NULL AND "membershipSubscriptionId" IS NULL)
    OR ("sponsorshipId" IS NULL AND "membershipSubscriptionId" IS NOT NULL AND "kind" = 'TEAM_ACCESS_PAUSED')
  )
);

CREATE UNIQUE INDEX "SupporterSponsorshipNotice_delivery_key" ON "SupporterSponsorshipNotice"("sponsorshipId", "recipientUserId", "kind", "coverageBoundary", "practiceId");
CREATE INDEX "SupporterSponsorshipNotice_attemptedAt_idx" ON "SupporterSponsorshipNotice"("attemptedAt");
CREATE INDEX "SupporterSponsorshipNotice_membershipSubscriptionId_idx" ON "SupporterSponsorshipNotice"("membershipSubscriptionId");
CREATE UNIQUE INDEX "SupporterSponsorshipNotice_team_boundary_key"
  ON "SupporterSponsorshipNotice"("practiceId", "recipientUserId", "coverageUserId", "coverageBoundary") WHERE "kind" = 'TEAM_ACCESS_PAUSED';
