ALTER TABLE "Practice" ADD COLUMN "calendarRoleDefaults" JSONB,
ADD COLUMN "calendarAccessRevision" INTEGER NOT NULL DEFAULT 0;
ALTER TABLE "PracticeMembership" ADD COLUMN "calendarAccessOverride" JSONB;
