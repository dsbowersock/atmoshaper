-- Existing series keep individual session booking and existing seats retain their origin.
ALTER TABLE "CalendarClassSeries"
  ADD COLUMN "courseEnrollmentEnabled" BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN "courseDropInAllowed" BOOLEAN NOT NULL DEFAULT false,
  ADD CONSTRAINT "CalendarClassSeries_drop_in_requires_course_check"
    CHECK (NOT "courseDropInAllowed" OR "courseEnrollmentEnabled");

ALTER TABLE "CalendarClassEnrollment"
  ADD COLUMN "courseEnrollment" BOOLEAN NOT NULL DEFAULT false,
  ADD CONSTRAINT "CalendarClassEnrollment_course_client_check"
    CHECK (NOT "courseEnrollment" OR "practiceClientId" IS NOT NULL);
