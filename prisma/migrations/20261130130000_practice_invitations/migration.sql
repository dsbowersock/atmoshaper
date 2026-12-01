CREATE TYPE "PracticeInvitationRole" AS ENUM ('THERAPIST', 'STAFF');

CREATE TABLE "PracticeInvitation" (
    "id" TEXT NOT NULL,
    "practiceId" TEXT NOT NULL,
    "email" TEXT NOT NULL,
    "role" "PracticeInvitationRole" NOT NULL,
    "tokenHash" TEXT NOT NULL,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "revokedAt" TIMESTAMP(3),
    "acceptedAt" TIMESTAMP(3),
    "revision" INTEGER NOT NULL DEFAULT 1,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "PracticeInvitation_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "PracticeInvitation_tokenHash_key" ON "PracticeInvitation"("tokenHash");
CREATE UNIQUE INDEX "PracticeInvitation_practiceId_email_key" ON "PracticeInvitation"("practiceId", "email");

ALTER TABLE "PracticeInvitation" ADD CONSTRAINT "PracticeInvitation_practiceId_fkey"
    FOREIGN KEY ("practiceId") REFERENCES "Practice"("id") ON DELETE CASCADE ON UPDATE CASCADE;
