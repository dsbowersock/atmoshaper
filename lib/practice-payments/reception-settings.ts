import "server-only"
import { randomUUID } from "node:crypto"
import type { Prisma } from "@prisma/client"
import { isCurrentStripeSellerConfirmation } from "./appointment-stripe-service"
import { stripeSellerIdentityKey, verifyStripeMerchant, type appointmentStripeCreationConfig } from "./stripe-appointment-provider"

type SettingsInput = {
  actorId: string
  practiceId: string
  merchantPracticeId: string
  membershipId: string
  offer: string
  operation: string
}

/** Serialize consent and merchant grants with booking creation, checkout and member removal. */
export async function updateReceptionSettings(
  tx: Prisma.TransactionClient, input: SettingsInput, config: NonNullable<ReturnType<typeof appointmentStripeCreationConfig>>,
) {
  const { actorId, practiceId, merchantPracticeId, membershipId, offer, operation } = input
  await tx.$queryRaw`SELECT id FROM "Practice" WHERE id IN (${practiceId}, ${merchantPracticeId}) ORDER BY id FOR NO KEY UPDATE`

  const membership = await tx.practiceMembership.findFirst({
    where: { id: membershipId, practiceId },
    select: { id: true, userId: true, role: true, practitionerMerchantOffer: true, practitionerMerchantId: true, practitionerSquareMerchantId: true },
  })
  const actor = await tx.practiceMembership.findUnique({
    where: { practiceId_userId: { practiceId, userId: actorId } }, select: { role: true },
  })
  if (operation === "offer" || operation === "reset") {
    if (actor?.role !== "OWNER" || membership?.role !== "THERAPIST") return false
    if (operation === "offer" && (membership.practitionerMerchantId || membership.practitionerSquareMerchantId)) return false
    await tx.practiceMembership.update({
      where: { id: membership.id },
      data: operation === "offer"
        ? { practitionerMerchantOffer: randomUUID() }
        : { practitionerMerchantOffer: null, practitionerMerchantId: null },
    })
    return true
  }

  const merchant = await tx.practiceStripeMerchant.findFirst({
    where: { practiceId: merchantPracticeId, livemode: config.livemode, accountId: { not: null },
      practice: { memberships: { some: { userId: actorId, role: "OWNER" } },
        ...(practiceId !== merchantPracticeId ? { independentOwnerId: actorId } : {}) } },
  })
  if (!merchant) return false
  if (operation === "enable" || operation === "disable") {
    if (practiceId !== merchantPracticeId) return false
    await tx.practiceStripeMerchant.update({ where: { practiceId }, data: { collectionEnabled: operation === "enable" } })
    return true
  }

  if (operation === "accept") {
    if (practiceId === merchantPracticeId || membership?.role !== "THERAPIST" || membership.userId !== actorId
      || membership.practitionerMerchantId || membership.practitionerSquareMerchantId || !offer || membership.practitionerMerchantOffer !== offer || !merchant.accountId
      || !merchant.collectionEnabled) return false
    const verified = await verifyStripeMerchant(config.stripe, merchant, config.livemode)
    if (verified.state !== "READY"
      || !await isCurrentStripeSellerConfirmation(tx, merchant, stripeSellerIdentityKey(merchant.accountId, verified.seller))) return false
    await tx.practiceMembership.update({
      where: { id: membership.id }, data: { practitionerMerchantOffer: null, practitionerMerchantId: merchant.id },
    })
    return true
  }

  const feeGrant = operation === "no-show-grant" || operation === "no-show-revoke"
  if ((!feeGrant && operation !== "grant" && operation !== "revoke")
    || (membership?.role !== "OWNER" && membership?.role !== "STAFF")) return false
  const key = { membershipId: membership.id, merchantId: merchant.id }
  if (!feeGrant && operation === "revoke") {
    await tx.practiceStripeReceptionGrant.deleteMany({ where: key })
    return true
  }

  if (practiceId !== merchantPracticeId) {
    if (actor?.role !== "THERAPIST" && actor?.role !== "OWNER") return false
    const routed = await tx.practiceMembership.findFirst({
      where: { practiceId, userId: actorId, practitionerMerchantId: merchant.id },
      select: { id: true },
    })
    const alreadyBooked = routed || await tx.appointment.findFirst({
      where: { practiceId, therapistId: actorId, originalMerchantPracticeId: merchantPracticeId, originalStripeMerchantId: merchant.id },
      select: { id: true },
    })
    if (!alreadyBooked) return false
  }
  if (feeGrant) {
    if (operation === "no-show-revoke") await tx.practiceStripeNoShowGrant.deleteMany({ where: key })
    else await tx.practiceStripeNoShowGrant.upsert({ where: { membershipId_merchantId: key }, create: key, update: {} })
    return true
  }
  await tx.practiceStripeReceptionGrant.upsert({ where: { membershipId_merchantId: key }, create: key, update: {} })
  return true
}
