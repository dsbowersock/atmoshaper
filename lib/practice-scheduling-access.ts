import type { Prisma } from "@prisma/client"
import { FEATURE_KEYS, getUserEntitlementState } from "./membership.js"

type SchedulingAccessDb = Pick<Prisma.TransactionClient,
  "practice" | "membershipSubscription" | "studentAccess" | "temporaryFeatureGrant" | "userRole"
>

/**
 * Shared client scheduling follows the practice's owner. Until billing authority
 * can be assigned explicitly, use the creating member while they still own the
 * practice, or its sole current owner when legacy data has no current creator.
 * Where neither identifies one authority, leave new client bookings unavailable.
 */
export async function hasPracticeClientScheduling(db: SchedulingAccessDb, practiceId: string): Promise<boolean> {
  const ownerId = await practiceSchedulingOwner(db, practiceId)
  if (!ownerId) return false
  const entitlements = await getUserEntitlementState(db, ownerId)
  return entitlements.hasFeature(FEATURE_KEYS.calendarClientScheduling)
}

/** Returns the same qualifying account for booking admission and shared lapse notices. */
export async function practiceSchedulingOwner(db: Pick<SchedulingAccessDb, "practice">, practiceId: string) {
  const practice = await db.practice.findUnique({
    where: { id: practiceId },
    select: {
      createdById: true,
      memberships: { where: { role: "OWNER" }, select: { userId: true } },
    },
  })
  if (!practice) return null

  const { createdById, memberships: owners } = practice
  const creator = owners.find(({ userId }) => userId === createdById)
  return (creator ?? (owners.length === 1 ? owners[0] : null))?.userId ?? null
}
