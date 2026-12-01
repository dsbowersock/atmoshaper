import type { PracticeHandoverScope, Prisma } from "@prisma/client"
import { FEATURE_KEYS, getUserEntitlementState } from "./membership.js"
import { practiceSchedulingOwner } from "./practice-scheduling-access.ts"
import { recordRenewalEnd } from "./supporter-sponsorship/renewal.ts"

type Decision = { operation: "accept" | "revoke"; offerId: string }
type Offer = { operation: "offer"; successorId: string; scope: PracticeHandoverScope }
type Input = (Decision | Offer) & { practiceId: string; actorId: string }

/** A delegated practice can recover billing after its last granted membership is gone. */
export async function hasUnassignedPracticeBilling(
  tx: Pick<Prisma.TransactionClient, "practiceMembership">, practiceId: string,
) {
  return !await tx.practiceMembership.findFirst({
    where: { practiceId, supporterBillingGrant: { isNot: null } }, select: { id: true },
  })
}

/** The practice lock orders handovers against member removal and workspace settings writes. */
export async function managePracticeHandover(tx: Prisma.TransactionClient, input: Input, now = new Date()) {
  const { practiceId, actorId, operation } = input
  const [lockedPractice] = await tx.$queryRaw<{ id: string }[]>`SELECT id FROM "Practice" WHERE id = ${practiceId} FOR NO KEY UPDATE`
  if (!lockedPractice) return "unavailable"
  const membership = (userId: string) => tx.practiceMembership.findUnique({
    where: { practiceId_userId: { practiceId, userId } },
    include: { user: { select: { emailVerified: true } }, supporterBillingGrant: true },
  })
  const pendingOffer = await tx.practiceHandover.findFirst({ where: { practiceId, acceptedAt: null, revokedAt: null } })
  const actor = await membership(actorId)
  if (!actor?.user.emailVerified) return "unavailable"

  if (operation === "revoke") {
    if (pendingOffer?.id !== input.offerId || (actorId !== pendingOffer.offeredByUserId
      && actorId !== pendingOffer.successorUserId && actor.role !== "OWNER")) return "unavailable"
    await tx.practiceHandover.update({ where: { id: pendingOffer.id }, data: { revokedAt: now } })
    return "revoked"
  }

  const practice = await tx.practice.findUnique({ where: { id: practiceId }, select: { billingDelegatedAt: true } })
  if (!practice) return "unavailable"
  async function transferAuthority(grantor: NonNullable<typeof actor>, successor: NonNullable<typeof actor>, scope: PracticeHandoverScope) {
    if (grantor.userId === successor.userId || !grantor.user.emailVerified || !successor.user.emailVerified) return false
    if (scope !== "BILLING" && (grantor.role !== "OWNER" || successor.role === "OWNER")) return false
    if (scope === "ADMINISTRATION" || grantor.supporterBillingGrant || (!practice?.billingDelegatedAt && grantor.role === "OWNER")) return "transfer"
    return grantor.role === "OWNER" && await hasUnassignedPracticeBilling(tx, practiceId) ? "recovery" : false
  }

  if (operation === "offer") {
    const successor = await membership(input.successorId)
    if (!successor || !await transferAuthority(actor, successor, input.scope)) return "unavailable"
    if (pendingOffer) return "already-offered"
    await tx.practiceHandover.create({
      data: { practiceId, offeredByUserId: actorId, successorUserId: input.successorId,
        grantorMembershipId: actor.id, successorMembershipId: successor.id, scope: input.scope },
    })
    return "offered"
  }

  if (!pendingOffer || pendingOffer.id !== input.offerId || pendingOffer.successorUserId !== actorId) return "unavailable"
  const { scope, offeredByUserId } = pendingOffer
  const grantor = await membership(offeredByUserId)
  if (!grantor || grantor.id !== pendingOffer.grantorMembershipId || actor.id !== pendingOffer.successorMembershipId) return "unavailable"
  const authority = await transferAuthority(grantor, actor, scope)
  if (!authority) return "unavailable"

  // Once any authority has transferred, retain legacy owners' billing explicitly.
  // Newly promoted Owners receive workspace authority without recurring billing authority.
  if (!practice.billingDelegatedAt) {
    const owners = await tx.practiceMembership.findMany({ where: { practiceId, role: "OWNER" }, select: { id: true } })
    for (const owner of owners) {
      await tx.practiceSupporterBillingGrant.upsert({ where: { membershipId: owner.id }, create: { membershipId: owner.id }, update: {} })
    }
  }
  // Administration can change without changing the qualifying entitlement.
  // The preserved feature still expires at its paid-through boundary.
  const previousQualifier = scope !== "BILLING" ? await practiceSchedulingOwner(tx, practiceId) : null
  const qualifyingMembership = previousQualifier
    && (await getUserEntitlementState(tx, previousQualifier, now)).hasFeature(FEATURE_KEYS.calendarClientScheduling)
    ? await tx.practiceMembership.findUnique({
      where: { practiceId_userId: { practiceId, userId: previousQualifier } }, select: { id: true },
    }) : null
  const schedulingSponsorMembershipId = qualifyingMembership?.id
  if (!practice.billingDelegatedAt || schedulingSponsorMembershipId) {
    await tx.practice.update({ where: { id: practiceId }, data: {
      ...(!practice.billingDelegatedAt && { billingDelegatedAt: now }), schedulingSponsorMembershipId,
    } })
  }

  if (scope !== "ADMINISTRATION") {
    await tx.practiceSupporterBillingGrant.upsert({ where: { membershipId: actor.id }, create: { membershipId: actor.id }, update: {} })
    await tx.practiceSupporterBillingGrant.deleteMany({ where: { membershipId: grantor.id } })
    // With no remaining grantee, every payer designation is orphaned.
    const funding = authority === "recovery" ? { practiceId } : { practiceId, OR: [
      { expectedPayerUserId: offeredByUserId },
      { expectedPayerUserId: null, payerUserId: offeredByUserId },
      { expectedPayerUserId: null, payerUserId: null, offeredByUserId },
    ] }
    const outgoing = await tx.practiceSupporterSponsorship.findMany({
      where: { ...funding, state: { not: "CANCELED" }, providerEndedAt: null },
    })
    for (const offer of outgoing) await recordRenewalEnd(tx, offer, now)
    // Track the next authorized payer independently of the original payer,
    // including when a second handover happens before coverage is replaced.
    await tx.practiceSupporterSponsorship.updateMany({
      where: { AND: [funding, { OR: [{ firstPaidAt: { not: null } }, { id: { in: outgoing.map(({ id }) => id) } }] }] },
      data: { expectedPayerUserId: actorId },
    })
  }

  if (scope !== "BILLING") {
    await tx.practiceMembership.update({ where: { id: grantor.id }, data: { role: "THERAPIST" } })
    await tx.practiceMembership.update({ where: { id: actor.id }, data: { role: "OWNER" } })
    await tx.bookingPolicy.updateMany({ where: { practiceId }, data: { updatedAt: now } })
  }

  await tx.practiceHandover.update({ where: { id: pendingOffer.id }, data: { acceptedAt: now } })
  await tx.calendarAuditLog.create({
    data: { practiceId, actorUserId: actorId, action: "calendar.practice.handover.accept", metadata: { scope, handoverId: pendingOffer.id } },
  })
  return "accepted"
}
