CREATE TYPE "ServicePublicEntryAction" AS ENUM ('BOOK', 'REQUEST', 'CALL');

ALTER TABLE "ServiceType"
ADD COLUMN "publicEntryAction" "ServicePublicEntryAction",
ADD COLUMN "publicCallPhone" TEXT;
