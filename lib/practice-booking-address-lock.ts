import type { Prisma } from "@prisma/client"

/** Serializes practice creation and edits that claim a globally unique main booking address. */
export async function lockPracticeSlugAllocation(tx: Prisma.TransactionClient) {
  await tx.$queryRaw`SELECT pg_advisory_xact_lock(${8520}::int, ${1}::int)::text`
}

/** Current and recently retired addresses are unavailable to other practices. */
export function isPracticeBookingAddressHeld(address: { claimableAt: Date | null } | null) {
  return address !== null && (address.claimableAt === null || address.claimableAt > new Date())
}
