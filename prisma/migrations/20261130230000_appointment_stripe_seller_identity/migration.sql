-- A current owner approves the public terms of one exact connected account.
ALTER TABLE "PracticeStripeMerchant"
  ADD COLUMN "sellerIdentityKey" TEXT,
  ADD COLUMN "sellerConfirmedById" TEXT;

-- Copy the paid attempt's public terms to the durable receipt on settlement.
-- Existing Stripe operations keep their recorded scope and receipt history.
ALTER TABLE "AppointmentStripeCheckoutAttempt"
  ADD COLUMN "sellerName" TEXT,
  ADD COLUMN "statementDescriptor" TEXT;

ALTER TABLE "AppointmentStripePayment"
  ADD COLUMN "sellerName" TEXT,
  ADD COLUMN "statementDescriptor" TEXT;
