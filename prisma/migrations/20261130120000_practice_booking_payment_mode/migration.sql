-- Existing workspaces retain an unconfigured payment mode until setup is explicitly completed.
CREATE TYPE "PracticeBookingPaymentMode" AS ENUM ('PAY_AT_APPOINTMENT');

ALTER TABLE "Practice" ADD COLUMN "bookingPaymentMode" "PracticeBookingPaymentMode";
