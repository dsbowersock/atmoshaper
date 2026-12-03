-- Preserve the operation and the dispatch marker when Square verifies terminal cancellation.
ALTER TABLE "AppointmentSquarePayment"
  ADD COLUMN "checkoutSearchCursor" TEXT,
  ADD COLUMN "checkoutSearchOffset" INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN "orderCanceledAt" TIMESTAMP(3);
