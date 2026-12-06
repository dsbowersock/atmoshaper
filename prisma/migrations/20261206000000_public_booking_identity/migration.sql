BEGIN;

ALTER TABLE "Practice" ADD COLUMN "primaryBookingSlug" TEXT;
LOCK TABLE "ProviderBookingPolicy" IN SHARE ROW EXCLUSIVE MODE;

CREATE TABLE "PracticeBookingAddress" (
    "slug" TEXT PRIMARY KEY,
    "practiceId" TEXT NOT NULL REFERENCES "Practice"("id") ON DELETE CASCADE ON UPDATE CASCADE,
    "claimableAt" TIMESTAMP(3)
);
CREATE INDEX "PracticeBookingAddress_practiceId_idx" ON "PracticeBookingAddress"("practiceId");

CREATE TABLE "PractitionerBookingAddress" (
    "practiceId" TEXT NOT NULL REFERENCES "Practice"("id") ON DELETE CASCADE ON UPDATE CASCADE,
    "slug" TEXT NOT NULL,
    "providerUserId" TEXT NOT NULL,
    PRIMARY KEY ("practiceId", "slug")
);

INSERT INTO "PracticeBookingAddress" ("slug", "practiceId")
SELECT "slug", "id" FROM "Practice";

INSERT INTO "PractitionerBookingAddress" ("practiceId", "slug", "providerUserId")
SELECT "practiceId", "practitionerSlug", "providerUserId"
FROM "ProviderBookingPolicy" WHERE "practitionerSlug" IS NOT NULL;

-- Retain the professional name already shown by addressed practitioner pages.
UPDATE "ProviderBookingPolicy" AS policy
SET "displayLabel" = profile."therapistName"
FROM "UserProfile" AS profile
WHERE profile."userId" = policy."providerUserId"
    AND policy."practitionerSlug" IS NOT NULL
    AND (policy."displayLabel" IS NULL OR policy."displayLabel" = '')
    AND NULLIF(profile."therapistName", '') IS NOT NULL;

-- The address registry serializes claims across practice creation and address edits.
CREATE FUNCTION "registerPracticeBookingAddress"() RETURNS TRIGGER LANGUAGE plpgsql AS $$
DECLARE
    address TEXT := COALESCE(NEW."primaryBookingSlug", NEW."slug");
    previous_address TEXT;
    changed_at TIMESTAMP(3) := clock_timestamp() AT TIME ZONE 'UTC';
BEGIN
    IF TG_OP = 'UPDATE' THEN
        previous_address := COALESCE(OLD."primaryBookingSlug", OLD."slug");
        IF address = previous_address THEN RETURN NEW; END IF;
    END IF;

    INSERT INTO "PracticeBookingAddress" ("slug", "practiceId") VALUES (address, NEW."id")
    ON CONFLICT ("slug") DO UPDATE SET "practiceId" = EXCLUDED."practiceId", "claimableAt" = NULL
    WHERE "PracticeBookingAddress"."practiceId" = EXCLUDED."practiceId"
        OR "PracticeBookingAddress"."claimableAt" <= changed_at;

    IF NOT FOUND THEN
        RAISE unique_violation USING CONSTRAINT = 'PracticeBookingAddress_pkey',
            MESSAGE = 'Main booking address is in use or in its retirement hold';
    END IF;

    -- Keep redirecting during the hold and after it until another practice claims the address.
    UPDATE "PracticeBookingAddress" SET "claimableAt" = changed_at + INTERVAL '90 days'
    WHERE "slug" = previous_address AND "practiceId" = NEW."id";
    RETURN NEW;
END;
$$;

CREATE TRIGGER "registerPracticeBookingAddress"
AFTER INSERT OR UPDATE OF "slug", "primaryBookingSlug" ON "Practice"
FOR EACH ROW EXECUTE FUNCTION "registerPracticeBookingAddress"();

CREATE FUNCTION "registerPractitionerBookingAddress"() RETURNS TRIGGER LANGUAGE plpgsql AS $$
BEGIN
    IF NEW."practitionerSlug" IS NULL THEN RETURN NEW; END IF;

    INSERT INTO "PractitionerBookingAddress" ("practiceId", "slug", "providerUserId")
    VALUES (NEW."practiceId", NEW."practitionerSlug", NEW."providerUserId")
    ON CONFLICT ("practiceId", "slug") DO UPDATE SET "providerUserId" = EXCLUDED."providerUserId"
    WHERE "PractitionerBookingAddress"."providerUserId" = EXCLUDED."providerUserId";

    IF NOT FOUND THEN
        RAISE unique_violation USING CONSTRAINT = 'PractitionerBookingAddress_pkey',
            MESSAGE = 'Practitioner booking address belongs to another practitioner';
    END IF;
    RETURN NEW;
END;
$$;

CREATE TRIGGER "registerPractitionerBookingAddress"
AFTER INSERT OR UPDATE OF "practitionerSlug", "providerUserId", "practiceId" ON "ProviderBookingPolicy"
FOR EACH ROW EXECUTE FUNCTION "registerPractitionerBookingAddress"();

COMMIT;
