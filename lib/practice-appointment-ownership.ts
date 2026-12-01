import type { Prisma } from "@prisma/client"

/**
 * Read under the scheduling transaction lock. A stale listing or operator
 * submission cannot create a booking for a member who has already been removed.
 */
export async function snapshotAppointmentOwnership(tx: Prisma.TransactionClient, practiceId: string, therapistId: string) {
  const member = await tx.practiceMembership.findUnique({
    where: { practiceId_userId: { practiceId, userId: therapistId } },
    select: {
      role: true,
      practitionerOwnershipOfferedAt: true,
      practitionerOwnershipAcceptedAt: true,
      practice: { select: { name: true, publicLocationLabel: true } },
    },
  })
  if (!member || (member.role !== "THERAPIST" && member.role !== "OWNER")) {
    throw new Error("This practitioner is no longer available in this practice.")
  }

  const agreed = member.role === "THERAPIST"
    && member.practitionerOwnershipOfferedAt && member.practitionerOwnershipAcceptedAt
  return {
    bookingOwnership: agreed ? "PRACTITIONER" as const : "PRACTICE" as const,
    bookingLocation: member.practice.publicLocationLabel,
    // This records the charging business. Any online payment separately verifies and freezes its Stripe account.
    originalMerchantPracticeId: practiceId,
    originalMerchantLabel: member.practice.name,
  }
}
