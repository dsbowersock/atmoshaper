import { createHash } from "node:crypto"
import type { Prisma } from "@prisma/client"

export const practitionerMerchantSelection = {
  select: { id: true, practiceId: true, accountId: true, practice: { select: { name: true } } },
} satisfies Prisma.PracticeStripeMerchantDefaultArgs

export const squareMerchantSelection = {
  select: { id: true, practiceId: true, sellerName: true, useForNewAppointments: true },
} satisfies Prisma.PracticeSquareMerchantDefaultArgs

export const practiceStripeMerchantSelection = {
  select: { id: true, accountId: true },
} satisfies Prisma.PracticeStripeMerchantDefaultArgs

type SquareRoute = { id: string; practiceId: string; sellerName: string | null; useForNewAppointments: boolean }

/** Use the accepted business even when its connection cannot currently collect. */
export function appointmentMerchantTerms(
  practice: { id: string; name: string; squareMerchant?: SquareRoute | null; stripeMerchant?: { id: string; accountId: string | null } | null },
  route: { id: string; practiceId: string; accountId: string | null; practice: { name: string } } | null | undefined,
  square?: SquareRoute | null,
) {
  const squareRoute = square ?? (!route && practice.squareMerchant?.useForNewAppointments ? practice.squareMerchant : null)
  // Stripe reserves a row before an account exists. Only an attached account is a destination.
  const stripeRoute = route ?? practice.stripeMerchant
  return {
    originalMerchantPracticeId: squareRoute?.practiceId ?? route?.practiceId ?? practice.id,
    originalMerchantLabel: squareRoute?.sellerName ?? route?.practice.name ?? practice.name,
    originalStripeMerchantId: !squareRoute && stripeRoute?.accountId ? stripeRoute.id : null,
    originalSquareMerchantId: squareRoute?.id ?? null,
  }
}

/** Bind the rendered charging business without exposing private connection identifiers. */
export function appointmentMerchantReviewKey(terms: ReturnType<typeof appointmentMerchantTerms>) {
  const original = [terms.originalMerchantPracticeId, terms.originalMerchantLabel, terms.originalStripeMerchantId]
  if (terms.originalSquareMerchantId) original.push(terms.originalSquareMerchantId)
  return createHash("sha256").update(JSON.stringify(original)).digest("hex")
}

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
      practitionerMerchant: practitionerMerchantSelection,
      practitionerSquareMerchant: squareMerchantSelection,
      practice: { select: { name: true, publicLocationLabel: true, squareMerchant: squareMerchantSelection, stripeMerchant: practiceStripeMerchantSelection } },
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
    ...appointmentMerchantTerms({ id: practiceId, ...member.practice }, member.practitionerMerchant, member.practitionerSquareMerchant),
  }
}
