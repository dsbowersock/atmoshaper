CREATE TABLE "CalendarResourcePool" (
    "id" TEXT NOT NULL,
    "practiceId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "nameKey" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "CalendarResourcePool_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "CalendarResourcePoolMember" (
    "poolId" TEXT NOT NULL,
    "resourceId" TEXT NOT NULL,
    CONSTRAINT "CalendarResourcePoolMember_pkey" PRIMARY KEY ("poolId", "resourceId")
);

CREATE TABLE "ServiceVariantResourcePool" (
    "serviceVariantId" TEXT NOT NULL,
    "poolId" TEXT NOT NULL,
    CONSTRAINT "ServiceVariantResourcePool_pkey" PRIMARY KEY ("serviceVariantId", "poolId")
);

CREATE UNIQUE INDEX "CalendarResourcePool_practiceId_nameKey_key" ON "CalendarResourcePool"("practiceId", "nameKey");
CREATE INDEX "CalendarResourcePoolMember_resourceId_idx" ON "CalendarResourcePoolMember"("resourceId");
CREATE INDEX "ServiceVariantResourcePool_poolId_idx" ON "ServiceVariantResourcePool"("poolId");

ALTER TABLE "CalendarResourcePool" ADD CONSTRAINT "CalendarResourcePool_practiceId_fkey" FOREIGN KEY ("practiceId") REFERENCES "Practice"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "CalendarResourcePoolMember" ADD CONSTRAINT "CalendarResourcePoolMember_poolId_fkey" FOREIGN KEY ("poolId") REFERENCES "CalendarResourcePool"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "CalendarResourcePoolMember" ADD CONSTRAINT "CalendarResourcePoolMember_resourceId_fkey" FOREIGN KEY ("resourceId") REFERENCES "CalendarResource"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "ServiceVariantResourcePool" ADD CONSTRAINT "ServiceVariantResourcePool_serviceVariantId_fkey" FOREIGN KEY ("serviceVariantId") REFERENCES "ServiceVariant"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "ServiceVariantResourcePool" ADD CONSTRAINT "ServiceVariantResourcePool_poolId_fkey" FOREIGN KEY ("poolId") REFERENCES "CalendarResourcePool"("id") ON DELETE CASCADE ON UPDATE CASCADE;
