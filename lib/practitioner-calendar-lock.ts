import "server-only"

import type { Prisma } from "@prisma/client"

/**
 * Serializes Calendar writes per account across all practices. The row write also
 * invalidates a stale Serializable snapshot after a concurrent writer commits.
 * Acquire the complete set in sorted order before taking practice-local row locks.
 */
export async function lockPractitionerCalendar(tx: Prisma.TransactionClient, practitionerUserIds: string[]) {
  for (const userId of [...new Set(practitionerUserIds)].sort()) {
    await tx.$executeRaw`
      INSERT INTO "PractitionerCalendarRevision" ("userId") VALUES (${userId})
      ON CONFLICT ("userId") DO UPDATE
      SET "revision" = "PractitionerCalendarRevision"."revision" + 1
    `
  }
}
