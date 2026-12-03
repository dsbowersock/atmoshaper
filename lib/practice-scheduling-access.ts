import type { Prisma } from "@prisma/client"
import { FEATURE_KEYS, getUserEntitlementState } from "./membership.js"

type SchedulingAccessDb = Pick<Prisma.TransactionClient,
  "practice" | "practiceMembership" | "membershipSubscription" | "studentAccess" | "temporaryFeatureGrant" | "userRole"
>

/** Admission follows the currently qualifying member and the existing feature entitlement. */
export async function hasPracticeClientScheduling(db: SchedulingAccessDb, practiceId: string, now = new Date()): Promise<boolean> {
  return hasPracticeSchedulingFeature(db, practiceId, FEATURE_KEYS.calendarClientScheduling, now)
}

/** Team invitations and public bookings use the same account to qualify the workspace. */
export async function hasPracticeSchedulingFeature(
  db: SchedulingAccessDb, practiceId: string,
  feature: typeof FEATURE_KEYS.calendarClientScheduling | typeof FEATURE_KEYS.practiceInvitations, now = new Date(),
): Promise<boolean> {
  const ownerId = await practiceSchedulingOwner(db, practiceId)
  if (!ownerId) return false
  const entitlements = await getUserEntitlementState(db, ownerId, now)
  return entitlements.hasFeature(feature)
}

/** Returns the same qualifying account for booking admission and shared lapse notices. */
export async function practiceSchedulingOwner(db: Pick<SchedulingAccessDb, "practice" | "practiceMembership">, practiceId: string) {
  const practice = await db.practice.findUnique({
    where: { id: practiceId },
    select: {
      createdById: true,
      schedulingSponsorMembershipId: true,
      memberships: { where: { role: "OWNER" }, select: { userId: true } },
    },
  })
  if (!practice) return null

  const { createdById, memberships: owners, schedulingSponsorMembershipId } = practice
  // Administration can move independently of coverage. The pinned account
  // continues to qualify the workspace while it remains a practitioner there.
  const pinnedMember = schedulingSponsorMembershipId ? await db.practiceMembership.findFirst({
    where: { practiceId, id: schedulingSponsorMembershipId, role: { in: ["OWNER", "THERAPIST"] } },
    select: { userId: true },
  }) : null
  if (pinnedMember) return pinnedMember.userId

  // Legacy practices qualify via the current creator or a sole current Owner.
  const creator = owners.find(({ userId }) => userId === createdById)
  return (creator ?? (owners.length === 1 ? owners[0] : null))?.userId ?? null
}
