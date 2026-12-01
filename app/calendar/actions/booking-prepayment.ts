"use server"

import { redirect } from "next/navigation"
import { prisma } from "@/lib/prisma"
import { practitionerPrepaymentKey, prepaymentDeadline } from "@/lib/practice-payments/booking-prepayment-service"
import { appointmentStripeCreationConfig } from "@/lib/practice-payments/stripe-appointment-provider"
import { cardReservePolicy, practiceCardReserveTerms } from "@/lib/practice-payments/booking-card-reserve"
import { practitionerCardReserveKey } from "@/lib/practice-payments/card-reserve-settings"
import { hasSquareBookingRoutes } from "@/lib/practice-payments/square-reception-settings"
import { parseMoneyCents } from "@/lib/practice-payments/domain"
import { currentUserId, fieldString, lockCalendarOperatorAccess } from "./access"
import { revalidateCalendarRoutes } from "./revalidation"

/** Only a practice Owner can change the default offered to new public bookings. */
export async function savePracticeBookingPaymentMode(formData: FormData) {
  const userId = await currentUserId()
  const practiceId = fieldString(formData, "practiceId")
  const mode = fieldString(formData, "bookingPaymentMode")
  if (mode !== "PAY_AT_APPOINTMENT" && mode !== "FULL_PREPAYMENT" && mode !== "CARD_TO_RESERVE") {
    throw new Error("Choose a booking payment policy.")
  }
  if (mode !== "PAY_AT_APPOINTMENT" && (!appointmentStripeCreationConfig()
    || !prepaymentDeadline(new Date(Date.now() + 86_400_000)))) throw new Error("Online booking payment is not configured.")
  const numberField = (name: string) => {
    const value = fieldString(formData, name)
    return /^\d{1,4}$/.test(value) ? Number(value) : Number.NaN
  }
  const terms = mode === "CARD_TO_RESERVE" ? {
    feeCents: parseMoneyCents(fieldString(formData, "cardReserveFee")),
    cancelHours: numberField("cardReserveCancelHours"), graceMinutes: numberField("cardReserveGraceMinutes"),
  } : null
  if (terms && !cardReservePolicy(terms)) throw new Error("Enter a fee of at least $0.50 and valid notice and grace periods.")
  const practice = await prisma.$transaction(async (tx) => {
    await lockCalendarOperatorAccess(tx, practiceId, userId, ["OWNER"])
    if (mode !== "PAY_AT_APPOINTMENT" && await hasSquareBookingRoutes(tx, practiceId)) return null
    return tx.practice.update({ where: { id: practiceId }, data: {
      bookingPaymentMode: mode,
      ...(terms && { cardReserveFeeCents: terms.feeCents, cardReserveCancelHours: terms.cancelHours,
        cardReserveGraceMinutes: terms.graceMinutes }),
    } })
  })
  if (!practice) redirect("/calendar/booking?practice=" + encodeURIComponent(practiceId) + "&payment=square-routes")
  revalidateCalendarRoutes(practice.slug)
  redirect("/calendar/booking?practice=" + encodeURIComponent(practiceId))
}

/** Only the routed practitioner can accept prepayment terms for their own collecting business. */
export async function acceptPractitionerPrepaymentPolicy(formData: FormData) {
  const userId = await currentUserId()
  const practiceId = fieldString(formData, "practiceId")
  const displayedPolicyKey = fieldString(formData, "policyKey")
  await prisma.$transaction(async (tx) => {
    await lockCalendarOperatorAccess(tx, practiceId, userId, ["THERAPIST", "OWNER"])
    const where = { practiceId_userId: { practiceId, userId } }
    const member = await tx.practiceMembership.findUnique({ where, include: {
      practitionerMerchant: { include: { practice: { select: { memberships: {
        where: { userId, role: "OWNER" }, select: { id: true },
      } } } } },
    } })
    const merchant = member?.practitionerMerchant
    const currentPolicyKey = merchant && practitionerPrepaymentKey(merchant)
    if (!merchant?.practice.memberships.length || !currentPolicyKey || currentPolicyKey !== displayedPolicyKey) {
      throw new Error("Review the current collecting business and payment policy.")
    }
    await tx.practiceMembership.update({ where, data: { prepaymentPolicyKey: currentPolicyKey } })
  })
  redirect("/calendar/booking?practice=" + encodeURIComponent(practiceId))
}

/** A practice Owner cannot accept the proposed fee terms on the independent seller's behalf. */
export async function acceptPractitionerCardReservePolicy(formData: FormData) {
  const userId = await currentUserId()
  const practiceId = fieldString(formData, "practiceId")
  const displayedKey = fieldString(formData, "policyKey")
  await prisma.$transaction(async (tx) => {
    const where = { practiceId_userId: { practiceId, userId } }
    const route = await tx.practiceMembership.findUnique({ where, select: {
      practitionerMerchant: { select: { practiceId: true } },
    } })
    const sellerPracticeId = route?.practitionerMerchant?.practiceId
    if (!sellerPracticeId) throw new Error("Review the collecting business and its card reserve terms.")
    await tx.$queryRaw`SELECT id FROM "Practice" WHERE id IN (${practiceId}, ${sellerPracticeId}) ORDER BY id FOR NO KEY UPDATE`
    await lockCalendarOperatorAccess(tx, practiceId, userId, ["THERAPIST", "OWNER"])
    const member = await tx.practiceMembership.findUnique({ where, include: {
      practice: true,
      practitionerMerchant: { include: { practice: { include: { memberships: {
        where: { userId, role: "OWNER" }, select: { id: true },
      } } } } },
    } })
    const merchant = member?.practitionerMerchant
    const key = merchant && practitionerCardReserveKey(merchant, practiceCardReserveTerms(member.practice))
    if (!merchant || merchant.practiceId !== sellerPracticeId || merchant.practice.independentOwnerId !== userId
      || !merchant.practice.memberships.length || !key || key !== displayedKey || member.practice.bookingPaymentMode !== "CARD_TO_RESERVE") {
      throw new Error("Review the current collecting business and its card reserve terms.")
    }
    await tx.practiceMembership.update({ where, data: { cardReservePolicyKey: key } })
  })
  redirect("/calendar/booking?practice=" + encodeURIComponent(practiceId))
}
