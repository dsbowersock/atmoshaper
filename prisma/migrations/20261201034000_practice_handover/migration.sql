CREATE TYPE "PracticeHandoverScope" AS ENUM ('ADMINISTRATION', 'BILLING', 'BOTH');

ALTER TABLE "Practice"
    ADD COLUMN "billingDelegatedAt" TIMESTAMP(3),
    ADD COLUMN "schedulingSponsorMembershipId" TEXT;

CREATE TABLE "PracticeHandover" (
    "id" TEXT NOT NULL,
    "practiceId" TEXT NOT NULL,
    "offeredByUserId" TEXT NOT NULL,
    "successorUserId" TEXT NOT NULL,
    "grantorMembershipId" TEXT NOT NULL,
    "successorMembershipId" TEXT NOT NULL,
    "scope" "PracticeHandoverScope" NOT NULL,
    "offeredAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "acceptedAt" TIMESTAMP(3),
    "revokedAt" TIMESTAMP(3),
    CONSTRAINT "PracticeHandover_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "PracticeHandover_distinct_users" CHECK ("offeredByUserId" <> "successorUserId"),
    CONSTRAINT "PracticeHandover_single_decision" CHECK ("acceptedAt" IS NULL OR "revokedAt" IS NULL)
);

CREATE INDEX "PracticeHandover_practiceId_acceptedAt_revokedAt_idx" ON "PracticeHandover"("practiceId", "acceptedAt", "revokedAt");
CREATE UNIQUE INDEX "PracticeHandover_pending_key" ON "PracticeHandover"("practiceId")
    WHERE "acceptedAt" IS NULL AND "revokedAt" IS NULL;

ALTER TABLE "PracticeHandover" ADD CONSTRAINT "PracticeHandover_practiceId_fkey"
    FOREIGN KEY ("practiceId") REFERENCES "Practice"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "PracticeSupporterSponsorship" ADD COLUMN "expectedPayerUserId" TEXT;

CREATE TYPE "PracticeAppointmentHandoverKind" AS ENUM ('VENUE', 'LAPSE');
ALTER TABLE "PracticeAppointmentDeparture" ADD COLUMN "handoverKind" "PracticeAppointmentHandoverKind";
