CREATE TYPE "CalendarClassGroupStatus" AS ENUM ('PENDING', 'PAID', 'EXPIRED');

ALTER TABLE "CalendarClass" ADD COLUMN "groupSeatPriceCents" INTEGER;

CREATE TABLE "CalendarClassGroupOrder" (
    "id" TEXT NOT NULL,
    "classId" TEXT NOT NULL,
    "purchaserUserId" TEXT,
    "attendeeNames" TEXT[] NOT NULL,
    "status" "CalendarClassGroupStatus" NOT NULL DEFAULT 'PENDING',
    "seatCount" INTEGER NOT NULL,
    "seatPriceCents" INTEGER NOT NULL,
    "amountCents" INTEGER NOT NULL,
    "merchantId" TEXT NOT NULL,
    "merchantAccountId" TEXT NOT NULL,
    "sellerIdentityKey" TEXT NOT NULL,
    "sellerName" TEXT NOT NULL,
    "statementDescriptor" TEXT NOT NULL,
    "livemode" BOOLEAN NOT NULL,
    "checkoutOrigin" TEXT NOT NULL,
    "dispatchBy" TIMESTAMP(3) NOT NULL,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "dispatchStartedAt" TIMESTAMP(3),
    "sessionId" TEXT,
    "paymentIntentId" TEXT,
    "paidAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "CalendarClassGroupOrder_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "CalendarClassGroupOrder_complete_amount" CHECK (
      "seatCount" BETWEEN 1 AND 12 AND "seatCount" = cardinality("attendeeNames")
      AND "seatPriceCents" BETWEEN 50 AND 8333333 AND "amountCents" = "seatCount" * "seatPriceCents"
    ),
    CONSTRAINT "CalendarClassGroupOrder_paid_receipt" CHECK (
      ("status" = 'PAID') = ("paidAt" IS NOT NULL AND "paymentIntentId" IS NOT NULL)
    )
);

CREATE UNIQUE INDEX "CalendarClassGroupOrder_sessionId_key" ON "CalendarClassGroupOrder"("sessionId");
CREATE UNIQUE INDEX "CalendarClassGroupOrder_paymentIntentId_key" ON "CalendarClassGroupOrder"("paymentIntentId");
CREATE UNIQUE INDEX "CalendarClassGroupOrder_classId_id_key" ON "CalendarClassGroupOrder"("classId", "id");
CREATE INDEX "CalendarClassGroupOrder_classId_status_idx" ON "CalendarClassGroupOrder"("classId", "status");
CREATE INDEX "CalendarClassGroupOrder_purchaserUserId_classId_idx" ON "CalendarClassGroupOrder"("purchaserUserId", "classId");

ALTER TABLE "CalendarClassGroupOrder"
  ADD CONSTRAINT "CalendarClassGroupOrder_classId_fkey" FOREIGN KEY ("classId") REFERENCES "CalendarClass"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  ADD CONSTRAINT "CalendarClassGroupOrder_purchaserUserId_fkey" FOREIGN KEY ("purchaserUserId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "CalendarClassEnrollment"
  ALTER COLUMN "practiceClientId" DROP NOT NULL,
  ADD COLUMN "groupOrderId" TEXT,
  ADD COLUMN "groupPosition" INTEGER,
  ADD COLUMN "attendeeName" TEXT,
  ADD CONSTRAINT "CalendarClassEnrollment_attendee_scope" CHECK (
    ("practiceClientId" IS NOT NULL AND "groupOrderId" IS NULL AND "groupPosition" IS NULL AND "attendeeName" IS NULL)
    OR ("practiceClientId" IS NULL AND "groupOrderId" IS NOT NULL AND "groupPosition" IS NOT NULL AND "attendeeName" IS NOT NULL)
  ),
  ADD CONSTRAINT "CalendarClassEnrollment_classId_groupOrderId_fkey"
    FOREIGN KEY ("classId", "groupOrderId") REFERENCES "CalendarClassGroupOrder"("classId", "id") ON DELETE CASCADE ON UPDATE CASCADE;

CREATE UNIQUE INDEX "CalendarClassEnrollment_group_seat_key" ON "CalendarClassEnrollment"("classId", "groupOrderId", "groupPosition");
