import type { Prisma } from "@prisma/client"

export const SELF_PAID_LAPSE_STATUSES = ["past_due", "unpaid", "canceled", "incomplete_expired", "paused"]

/** The same verified paid boundary counts before and after the notice worker consumes it. */
export function selfPaidLapseEvidence(now: Date): Prisma.MembershipSubscriptionWhereInput {
  return {
    membershipLevel: "SUPPORTER",
    status: { in: SELF_PAID_LAPSE_STATUSES },
    OR: [{ selfPaidCoverageEnd: { lte: now } }, { selfPaidLapseBoundary: { lte: now } }],
  }
}
