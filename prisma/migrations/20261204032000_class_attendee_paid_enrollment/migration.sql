ALTER TABLE "CalendarClass"
  ADD COLUMN "attendeePaidEnabled" BOOLEAN NOT NULL DEFAULT false,
  ADD CONSTRAINT "CalendarClass_attendee_price" CHECK (NOT "attendeePaidEnabled" OR "groupSeatPriceCents" IS NOT NULL);

CREATE TABLE "CalendarClassAttendeeGroup" (
  "id" TEXT NOT NULL,
  "classId" TEXT NOT NULL,
  "organizerUserId" TEXT,
  "seatPriceCents" INTEGER NOT NULL,
  "merchantId" TEXT NOT NULL,
  "merchantAccountId" TEXT NOT NULL,
  "sellerIdentityKey" TEXT NOT NULL,
  "sellerName" TEXT NOT NULL,
  "statementDescriptor" TEXT NOT NULL,
  "livemode" BOOLEAN NOT NULL,
  "checkoutOrigin" TEXT NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "CalendarClassAttendeeGroup_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "CalendarClassAttendeeGroup_price" CHECK ("seatPriceCents" BETWEEN 50 AND 8333333),
  CONSTRAINT "CalendarClassAttendeeGroup_classId_fkey"
    FOREIGN KEY ("classId") REFERENCES "CalendarClass"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "CalendarClassAttendeeGroup_organizerUserId_fkey"
    FOREIGN KEY ("organizerUserId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE
);
CREATE UNIQUE INDEX "CalendarClassAttendeeGroup_classId_id_key" ON "CalendarClassAttendeeGroup"("classId", "id");
CREATE INDEX "CalendarClassAttendeeGroup_organizerUserId_classId_idx" ON "CalendarClassAttendeeGroup"("organizerUserId", "classId");

CREATE TABLE "CalendarClassAttendeeShare" (
  "id" TEXT NOT NULL,
  "classId" TEXT NOT NULL,
  "groupId" TEXT NOT NULL,
  "attendeeName" TEXT NOT NULL,
  "recipientKey" TEXT NOT NULL,
  "position" INTEGER NOT NULL,
  "holdUntil" TIMESTAMP(3),
  "claimedAt" TIMESTAMP(3),
  "payerUserId" TEXT,
  CONSTRAINT "CalendarClassAttendeeShare_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "CalendarClassAttendeeShare_buyer_claim" CHECK (
    "claimedAt" IS NOT NULL OR "payerUserId" IS NULL
  ),
  CONSTRAINT "CalendarClassAttendeeShare_classId_groupId_fkey"
    FOREIGN KEY ("classId", "groupId") REFERENCES "CalendarClassAttendeeGroup"("classId", "id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "CalendarClassAttendeeShare_classId_fkey"
    FOREIGN KEY ("classId") REFERENCES "CalendarClass"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "CalendarClassAttendeeShare_payerUserId_fkey"
    FOREIGN KEY ("payerUserId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE
);
CREATE UNIQUE INDEX "CalendarClassAttendeeShare_classId_id_key" ON "CalendarClassAttendeeShare"("classId", "id");
CREATE UNIQUE INDEX "CalendarClassAttendeeShare_groupId_position_key" ON "CalendarClassAttendeeShare"("groupId", "position");
CREATE UNIQUE INDEX "CalendarClassAttendeeShare_groupId_recipientKey_key" ON "CalendarClassAttendeeShare"("groupId", "recipientKey");
CREATE INDEX "CalendarClassAttendeeShare_classId_recipientKey_idx" ON "CalendarClassAttendeeShare"("classId", "recipientKey");
CREATE INDEX "CalendarClassAttendeeShare_payerUserId_classId_idx" ON "CalendarClassAttendeeShare"("payerUserId", "classId");

CREATE TABLE "CalendarClassAttendeeAttempt" (
  "id" TEXT NOT NULL,
  "shareId" TEXT NOT NULL,
  "status" "CalendarClassGroupStatus" NOT NULL DEFAULT 'PENDING',
  "expiresAt" TIMESTAMP(3) NOT NULL,
  "dispatchStartedAt" TIMESTAMP(3) NOT NULL,
  "sessionId" TEXT,
  "paymentIntentId" TEXT,
  "paidAt" TIMESTAMP(3),
  CONSTRAINT "CalendarClassAttendeeAttempt_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "CalendarClassAttendeeAttempt_paid_receipt" CHECK (
    ("status" = 'PAID') = ("paidAt" IS NOT NULL AND "paymentIntentId" IS NOT NULL)
    AND ("status" = 'PENDING' OR "sessionId" IS NOT NULL)
  ),
  CONSTRAINT "CalendarClassAttendeeAttempt_shareId_fkey"
    FOREIGN KEY ("shareId") REFERENCES "CalendarClassAttendeeShare"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE UNIQUE INDEX "CalendarClassAttendeeAttempt_sessionId_key" ON "CalendarClassAttendeeAttempt"("sessionId");
CREATE UNIQUE INDEX "CalendarClassAttendeeAttempt_paymentIntentId_key" ON "CalendarClassAttendeeAttempt"("paymentIntentId");
CREATE UNIQUE INDEX "CalendarClassAttendeeAttempt_current_share_key" ON "CalendarClassAttendeeAttempt"("shareId") WHERE "status" <> 'EXPIRED';
CREATE INDEX "CalendarClassAttendeeAttempt_shareId_status_idx" ON "CalendarClassAttendeeAttempt"("shareId", "status");

ALTER TABLE "CalendarClassEnrollment"
  ADD COLUMN "attendeeShareId" TEXT,
  DROP CONSTRAINT "CalendarClassEnrollment_attendee_scope",
  ADD CONSTRAINT "CalendarClassEnrollment_attendee_scope" CHECK (
    ("practiceClientId" IS NOT NULL AND "groupOrderId" IS NULL AND "groupPosition" IS NULL AND "attendeeName" IS NULL AND "attendeeShareId" IS NULL)
    OR ("practiceClientId" IS NULL AND "groupOrderId" IS NOT NULL AND "groupPosition" IS NOT NULL AND "attendeeName" IS NOT NULL AND "attendeeShareId" IS NULL)
    OR ("practiceClientId" IS NULL AND "groupOrderId" IS NULL AND "groupPosition" IS NULL AND "attendeeName" IS NOT NULL AND "attendeeShareId" IS NOT NULL)
  ),
  ADD CONSTRAINT "CalendarClassEnrollment_classId_attendeeShareId_fkey"
    FOREIGN KEY ("classId", "attendeeShareId") REFERENCES "CalendarClassAttendeeShare"("classId", "id") ON DELETE RESTRICT ON UPDATE CASCADE;
CREATE UNIQUE INDEX "CalendarClassEnrollment_classId_attendeeShareId_key" ON "CalendarClassEnrollment"("classId", "attendeeShareId");
