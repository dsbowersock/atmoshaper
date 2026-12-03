BEGIN;

CREATE TABLE "ServiceCategory" (
    "id" TEXT NOT NULL,
    "practiceId" TEXT NOT NULL,
    "parentId" TEXT,
    "name" TEXT NOT NULL,
    "nameKey" TEXT NOT NULL,
    CONSTRAINT "ServiceCategory_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "ServiceCategory_name_key_check" CHECK ("nameKey" <> '' AND "nameKey" = lower("name"))
);

CREATE UNIQUE INDEX "ServiceCategory_practiceId_id_key"
    ON "ServiceCategory"("practiceId", "id");
CREATE UNIQUE INDEX "ServiceCategory_practiceId_parentId_nameKey_key"
    ON "ServiceCategory"("practiceId", "parentId", "nameKey");
CREATE UNIQUE INDEX "ServiceCategory_root_name_key"
    ON "ServiceCategory"("practiceId", "nameKey") WHERE "parentId" IS NULL;

ALTER TABLE "ServiceCategory"
    ADD CONSTRAINT "ServiceCategory_practiceId_fkey"
        FOREIGN KEY ("practiceId") REFERENCES "Practice"("id") ON DELETE CASCADE ON UPDATE CASCADE,
    ADD CONSTRAINT "ServiceCategory_practiceId_parentId_fkey"
        FOREIGN KEY ("practiceId", "parentId") REFERENCES "ServiceCategory"("practiceId", "id") ON DELETE NO ACTION ON UPDATE CASCADE;
ALTER TABLE "ServiceType"
    ADD COLUMN "categoryId" TEXT,
    ADD CONSTRAINT "ServiceType_practiceId_categoryId_fkey"
        FOREIGN KEY ("practiceId", "categoryId") REFERENCES "ServiceCategory"("practiceId", "id") ON DELETE NO ACTION ON UPDATE CASCADE;

-- Legacy flat labels remain root categories. Keep the original display text
-- on each service and leave all historical booking snapshots untouched.
WITH legacy AS (
    SELECT
        "id",
        "practiceId",
        regexp_replace("category", '^[[:space:]]+|[[:space:]]+$', '', 'g') AS "name"
    FROM "ServiceType"
    WHERE "category" IS NOT NULL
), canonical AS (
    SELECT DISTINCT ON ("practiceId", lower("name")) "id", "practiceId", "name"
    FROM legacy
    WHERE "name" <> ''
    ORDER BY "practiceId", lower("name"), "id"
)
INSERT INTO "ServiceCategory" ("id", "practiceId", "name", "nameKey")
SELECT 'legacy-' || "id", "practiceId", "name", lower("name")
FROM canonical;

UPDATE "ServiceType" AS service
SET "categoryId" = category."id"
FROM "ServiceCategory" AS category
WHERE service."practiceId" = category."practiceId"
    AND category."parentId" IS NULL
    AND lower(regexp_replace(service."category", '^[[:space:]]+|[[:space:]]+$', '', 'g')) = category."nameKey";

COMMIT;
