BEGIN;

ALTER TABLE "PracticeFixedLocation" ADD COLUMN "bookingSlug" TEXT NOT NULL DEFAULT '';

-- A location keeps its assigned address when staff rename or unpublish it.
CREATE FUNCTION "allocateFixedLocationBookingSlug"("practiceId" TEXT, "locationName" TEXT)
RETURNS TEXT LANGUAGE plpgsql AS $$
DECLARE
    base TEXT;
    candidate TEXT;
    suffix INTEGER := 2;
BEGIN
    base := trim(BOTH '-' FROM left(trim(BOTH '-' FROM regexp_replace(
        lower(replace("locationName", '&', ' and ')), '[^a-z0-9]+', '-', 'g'
    )), 70));
    IF base = '' THEN base := 'location'; END IF;
    IF base IN ('therapists', 'providers') THEN base := base || '-location'; END IF;

    candidate := base;
    WHILE EXISTS (
        SELECT 1 FROM "PracticeFixedLocation" loc
        WHERE loc."practiceId" = "allocateFixedLocationBookingSlug"."practiceId" AND loc."bookingSlug" = candidate
    ) LOOP
        candidate := base || '-' || suffix;
        suffix := suffix + 1;
    END LOOP;
    RETURN candidate;
END;
$$;

DO $$
DECLARE
    location RECORD;
BEGIN
    FOR location IN SELECT "id", "practiceId", "name" FROM "PracticeFixedLocation" ORDER BY "practiceId", "createdAt", "id"
    LOOP
        UPDATE "PracticeFixedLocation" SET "bookingSlug" = "allocateFixedLocationBookingSlug"(location."practiceId", location."name")
        WHERE "id" = location."id";
    END LOOP;
END;
$$;

CREATE UNIQUE INDEX "PracticeFixedLocation_practiceId_bookingSlug_key" ON "PracticeFixedLocation"("practiceId", "bookingSlug");

CREATE FUNCTION "assignFixedLocationBookingSlug"() RETURNS TRIGGER LANGUAGE plpgsql AS $$
BEGIN
    PERFORM "id" FROM "Practice" WHERE "id" = NEW."practiceId" FOR NO KEY UPDATE;
    NEW."bookingSlug" := "allocateFixedLocationBookingSlug"(NEW."practiceId", NEW."name");
    RETURN NEW;
END;
$$;

CREATE TRIGGER "assignFixedLocationBookingSlug"
BEFORE INSERT ON "PracticeFixedLocation"
FOR EACH ROW EXECUTE FUNCTION "assignFixedLocationBookingSlug"();

COMMIT;
