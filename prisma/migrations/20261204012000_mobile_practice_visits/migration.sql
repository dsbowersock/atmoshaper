CREATE TABLE "PracticeMobileVisitSettings" (
    "practiceId" TEXT NOT NULL,
    "published" BOOLEAN NOT NULL DEFAULT false,
    "postalCodes" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
    "providerIds" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
    "serviceVariantIds" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
    "weeklyHours" JSONB NOT NULL,
    "travelMinutes" INTEGER NOT NULL,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "PracticeMobileVisitSettings_pkey" PRIMARY KEY ("practiceId"),
    CONSTRAINT "PracticeMobileVisitSettings_practiceId_fkey" FOREIGN KEY ("practiceId")
        REFERENCES "Practice"("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "PracticeMobileVisitSettings_travelMinutes_check" CHECK ("travelMinutes" BETWEEN 5 AND 180)
);

ALTER TABLE "Appointment" ADD COLUMN "mobileVisitAddress" JSONB;
