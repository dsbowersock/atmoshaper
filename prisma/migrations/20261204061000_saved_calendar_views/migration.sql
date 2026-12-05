-- Views are private scheduling preferences of one practice membership.
ALTER TABLE "PracticeMembership" ADD COLUMN "savedCalendarViews" JSONB NOT NULL DEFAULT '[]';
