import type { PracticeSupporterSponsorship, Prisma } from "@prisma/client"
import { claimSponsorshipFunding, selfPaidRenewalForTakeover } from "./funding.ts"
import type { SponsorshipTerms } from "./terms.ts"

type Actor = { actorId: string; practiceId: string }
type Choice = { invitationId: string; beneficiaryUserId?: never } | { beneficiaryUserId: string; invitationId?: never }

/** A practitioner remains eligible for sponsorship when they assume workspace administration. */
export function isPracticeSponsorshipPractitioner(role?: string) {
  return role === "THERAPIST" || role === "OWNER"
}

/** Billing authority is granted separately and follows the current practice membership. */
export async function canManageSupporterSponsorship(tx: Prisma.TransactionClient, { practiceId, actorId }: Actor) {
  const membership = await tx.practiceMembership.findUnique({
    where: { practiceId_userId: { practiceId, userId: actorId } },
    select: { role: true, supporterBillingGrant: { select: { membershipId: true } }, practice: { select: { billingDelegatedAt: true } } },
  })
  return Boolean(membership?.supporterBillingGrant || (membership?.role === "OWNER" && !membership.practice?.billingDelegatedAt))
}

/** Creates only a local offer. No payer is charged or authorized by making it. */
export async function offerSupporterSponsorship(
  tx: Prisma.TransactionClient, input: Actor & Choice & { terms: SponsorshipTerms }, now = new Date(),
) {
  if (!(await canManageSupporterSponsorship(tx, input))) return "denied"
  const { practiceId, invitationId, beneficiaryUserId } = input
  if (invitationId) {
    const invite = await tx.practiceInvitation.findUnique({ where: { id: invitationId, practiceId } })
    if (!invite || invite.role !== "THERAPIST" || invite.acceptedAt || invite.revokedAt || invite.expiresAt <= now) {
      return "unavailable"
    }
  } else {
    const member = await tx.practiceMembership.findUnique({
      where: { practiceId_userId: { practiceId, userId: beneficiaryUserId! } },
      select: { role: true, user: { select: { emailVerified: true } } },
    })
    if (!member || !isPracticeSponsorshipPractitioner(member.role) || !member.user.emailVerified || beneficiaryUserId === input.actorId) return "unavailable"
  }

  const existing = await tx.practiceSupporterSponsorship.findFirst({
    where: { practiceId, ...(invitationId ? { invitationId } : { beneficiaryUserId }), state: { not: "CANCELED" }, providerEndedAt: null },
    select: { id: true },
  })
  if (existing) return "already-offered"
  const previous = beneficiaryUserId ? await tx.practiceSupporterSponsorship.findFirst({
    where: { practiceId, beneficiaryUserId, providerEndedAt: { not: null }, firstPaidAt: { not: null } },
    select: { expectedPayerUserId: true }, orderBy: [{ createdAt: "desc" }, { id: "desc" }],
  }) : null
  if (previous?.expectedPayerUserId && previous.expectedPayerUserId !== input.actorId) return "denied"
  if (previous && !previous.expectedPayerUserId) {
    const actor = await tx.practiceMembership.findUnique({
      where: { practiceId_userId: { practiceId, userId: input.actorId } }, select: { role: true },
    })
    if (actor?.role !== "OWNER") return "denied"
  }
  // The replacement still requires beneficiary acceptance and the separately
  // authorized checkout; the offer cannot transfer the outgoing payer's contract.
  await tx.practiceSupporterSponsorship.create({
    data: { practiceId, invitationId, beneficiaryUserId, offeredByUserId: input.actorId,
      expectedPayerUserId: previous?.expectedPayerUserId, ...input.terms },
  })
  if (invitationId) {
    await tx.practiceInvitation.update({ where: { id: invitationId }, data: { requiresSupporterSponsorship: true } })
  }
  return "offered"
}

/** Consents to the invite role without making the membership or authorizing a charge. */
export async function recordSponsoredInvitationRole(
  tx: Prisma.TransactionClient, offer: PracticeSupporterSponsorship, actorId: string, now: Date,
) {
  if (offer.beneficiaryUserId && offer.beneficiaryUserId !== actorId) return "unavailable"
  if (!offer.roleAcceptedAt && offer.state === "OFFERED") {
    await tx.practiceSupporterSponsorship.update({
      where: { id: offer.id }, data: { beneficiaryUserId: actorId, roleAcceptedAt: now },
    })
  }
  return "sponsorship-pending"
}

/** Only the verified practitioner can choose this sponsorship as their funding arrangement. */
export async function acceptSupporterSponsorship(
  tx: Prisma.TransactionClient, { actorId, sponsorshipId, expectedRenewal }: {
    actorId: string; sponsorshipId: string; expectedRenewal?: string
  }, now = new Date(),
) {
  const offer = await tx.practiceSupporterSponsorship.findUnique({
    where: { id: sponsorshipId, beneficiaryUserId: actorId },
    include: { beneficiary: { select: { email: true, emailVerified: true } }, invitation: true },
  })
  if (!offer?.beneficiary?.emailVerified || offer.state === "CANCELED" || !offer.beneficiary.email) return "unavailable"
  if (offer.sponsorshipAcceptedAt) return offer.scheduledStartAt ? "takeover-accepted" : "accepted"
  if (offer.invitation) {
    if (!offer.roleAcceptedAt || offer.invitation.revokedAt || offer.invitation.expiresAt <= now
      || offer.beneficiary.email.trim().toLowerCase() !== offer.invitation.email) return "unavailable"
  } else {
    const membership = await tx.practiceMembership.findUnique({
      where: { practiceId_userId: { practiceId: offer.practiceId, userId: actorId } }, select: { role: true },
    })
    if (!isPracticeSponsorshipPractitioner(membership?.role)) return "unavailable"
  }

  const takeover = expectedRenewal ? await selfPaidRenewalForTakeover(tx, actorId, now) : null
  if (expectedRenewal && takeover?.scheduledStartAt.toISOString() !== expectedRenewal) return "funding-in-use"
  if (!(await claimSponsorshipFunding(tx, actorId, offer.id, now, takeover?.replacesSelfSubscriptionId))) return "funding-in-use"
  await tx.practiceSupporterSponsorship.update({
    where: { id: offer.id }, data: { state: "ACCEPTED", sponsorshipAcceptedAt: now, ...takeover },
  })
  return takeover ? "takeover-accepted" : "accepted"
}

/** A beneficiary or current billing administrator can withdraw before the payer has started Checkout. */
export async function withdrawSupporterSponsorship(
  tx: Prisma.TransactionClient, input: { actorId: string; sponsorshipId: string; practiceId?: string },
) {
  const offer = await tx.practiceSupporterSponsorship.findUnique({ where: { id: input.sponsorshipId } })
  if (!offer || (input.practiceId ? input.practiceId !== offer.practiceId
    || !(await canManageSupporterSponsorship(tx, { actorId: input.actorId, practiceId: input.practiceId }))
    : offer.beneficiaryUserId !== input.actorId)) return "denied"
  if (offer.state !== "OFFERED" && offer.state !== "ACCEPTED") return "unavailable"
  await cancelUnstartedSponsorship(tx, offer.id)
  return "withdrawn"
}

export async function cancelUnstartedSponsorship(tx: Prisma.TransactionClient, sponsorshipId: string) {
  await tx.supporterFundingClaim.deleteMany({ where: { sponsorshipId } })
  await tx.practiceSupporterSponsorship.update({ where: { id: sponsorshipId }, data: { state: "CANCELED" } })
}
