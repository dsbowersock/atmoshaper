ALTER TYPE "MembershipLevel" ADD VALUE 'BACKGROUNDS';

CREATE TABLE "BackgroundSubscriptionCustomer" (
    "userId" TEXT NOT NULL,
    "stripeCustomerId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "BackgroundSubscriptionCustomer_pkey" PRIMARY KEY ("userId"),
    CONSTRAINT "BackgroundSubscriptionCustomer_userId_fkey"
        FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE UNIQUE INDEX "BackgroundSubscriptionCustomer_stripeCustomerId_key"
    ON "BackgroundSubscriptionCustomer"("stripeCustomerId");
