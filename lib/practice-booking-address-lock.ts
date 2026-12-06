import type { Prisma } from "@prisma/client"

/** Serializes practice creation and edits that claim a globally unique main booking address. */
export async function lockPracticeSlugAllocation(tx: Prisma.TransactionClient) {
  await tx.$queryRaw`SELECT pg_advisory_xact_lock(${8520}::int, ${1}::int)::text`
}

/** Check the hold against the same database clock used by the address registry trigger. */
export async function isPracticeBookingAddressHeld(tx: Prisma.TransactionClient, slug: string, claimingPracticeId: string | null = null) {
  const [{ held }] = await tx.$queryRaw<{ held: boolean }[]>`
    SELECT EXISTS (
      SELECT 1 FROM "PracticeBookingAddress"
      WHERE "slug" = ${slug}
        AND "practiceId" IS DISTINCT FROM ${claimingPracticeId}::text
        AND ("claimableAt" IS NULL OR "claimableAt" > clock_timestamp() AT TIME ZONE 'UTC')
    ) AS held
  `
  return held
}
