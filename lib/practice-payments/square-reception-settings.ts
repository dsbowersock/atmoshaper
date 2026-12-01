import "server-only"
import { randomUUID } from "node:crypto"
import { prisma } from "@/lib/prisma"
import { currentSquareOwner, lockSquarePractices, verifySquareCollection } from "./square-appointment-merchant"
import type { SquareConfig } from "./square-appointment-provider"

type Settings = { practiceId: string; merchantPracticeId: string; actorId: string; membershipId: string; operation: string; offer: string }

/** Match the merchant authority and enrollment scope used for existing reception collection. */
export async function changeSquareReception(config: SquareConfig, input: Settings) {
  const { practiceId, merchantPracticeId, actorId, membershipId, operation, offer } = input
  return prisma.$transaction(async (tx) => {
    await lockSquarePractices(tx, practiceId, merchantPracticeId)
    const practice = await tx.practice.findUnique({ where: { id: practiceId }, select: { bookingPaymentMode: true } })
    const actor = await tx.practiceMembership.findUnique({ where: { practiceId_userId: { practiceId, userId: actorId } } })
    if (!practice || !actor) return false
    const ordinary = !practice.bookingPaymentMode || practice.bookingPaymentMode === "PAY_AT_APPOINTMENT"
    const member = membershipId ? await tx.practiceMembership.findFirst({ where: { id: membershipId, practiceId } }) : null
    if (operation === "offer" || operation === "reset") {
      if (actor.role !== "OWNER" || member?.role !== "THERAPIST") return false
      if (operation === "offer" && (!ordinary || member.practitionerMerchantId || member.practitionerSquareMerchantId)) return false
      await tx.practiceMembership.update({ where: { id: member.id }, data: operation === "offer"
        ? { practitionerSquareOffer: randomUUID() }
        : { practitionerSquareOffer: null, practitionerSquareMerchantId: null } })
      return true
    }

    const merchant = await tx.practiceSquareMerchant.findFirst({
      where: { practiceId: merchantPracticeId, mode: config.mode, applicationId: config.applicationId, locationId: { not: null },
        practice: { ...(practiceId === merchantPracticeId ? {} : { independentOwnerId: actorId }) } },
    })
    if (!merchant || !await currentSquareOwner(tx, merchantPracticeId, actorId)) return false
    if (["enable", "disable", "default", "clear-default"].includes(operation)) {
      if (practiceId !== merchantPracticeId || (operation === "default" && (!ordinary || !merchant.collectionEnabled))) return false
      if (operation === "default" || operation === "enable") {
        await verifySquareCollection(tx, { ...merchant, collectionEnabled: true }, config)
      }
      const data = operation === "enable" || operation === "disable"
        ? { collectionEnabled: operation === "enable" }
        : { useForNewAppointments: operation === "default" }
      await tx.practiceSquareMerchant.update({ where: { practiceId }, data })
      return true
    }

    if (operation === "accept") {
      if (!ordinary || practiceId === merchantPracticeId || member?.role !== "THERAPIST" || member.userId !== actorId
        || member.practitionerMerchantId || member.practitionerSquareMerchantId || !offer || member.practitionerSquareOffer !== offer) return false
      await verifySquareCollection(tx, merchant, config)
      await tx.practiceMembership.update({ where: { id: member.id },
        data: { practitionerSquareOffer: null, practitionerSquareMerchantId: merchant.id } })
      return true
    }

    if ((operation !== "grant" && operation !== "revoke") || (member?.role !== "OWNER" && member?.role !== "STAFF")) return false
    const key = { membershipId: member.id, merchantId: merchant.id }
    if (operation === "revoke") {
      await tx.practiceSquareReceptionGrant.deleteMany({ where: key })
      return true
    }
    if (practiceId !== merchantPracticeId && !await tx.practiceMembership.findFirst({
      where: { practiceId, userId: actorId, role: { in: ["OWNER", "THERAPIST"] }, OR: [
        { practitionerSquareMerchantId: merchant.id },
        { practice: { appointments: { some: { therapistId: actorId, originalSquareMerchantId: merchant.id,
          originalMerchantPracticeId: merchantPracticeId } } } },
      ] }, select: { id: true },
    })) return false
    await tx.practiceSquareReceptionGrant.upsert({ where: { membershipId_merchantId: key }, create: key, update: {} })
    return true
  }, { timeout: 25_000 })
}
