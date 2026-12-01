"use server"

import { redirect } from "next/navigation"
import { prisma } from "@/lib/prisma"
import { practitionerPrepaymentKey, prepaymentDeadline } from "@/lib/practice-payments/booking-prepayment-service"
import { appointmentStripeCreationConfig } from "@/lib/practice-payments/stripe-appointment-provider"
import { currentUserId, fieldString, lockCalendarOperatorAccess } from "./access"
import { revalidateCalendarRoutes } from "./revalidation"

/** Only a practice Owner can change the default offered to new public bookings. */
export async function savePracticeBookingPaymentMode(formData: FormData) {
  const userId = await currentUserId()
  const practiceId = fieldString(formData, "practiceId")
  const mode = fieldString(formData, "bookingPaymentMode")
  if (mode !== "PAY_AT_APPOINTMENT" && mode !== "FULL_PREPAYMENT") throw new Error("Choose a booking payment policy.")
  if (mode === "FULL_PREPAYMENT" && (!appointmentStripeCreationConfig()
    || !prepaymentDeadline(new Date(Date.now() + 86_400_000)))) throw new Error("Full prepayment is not configured.")
  const practice = await prisma.$transaction(async (tx) => {
    await lockCalendarOperatorAccess(tx, practiceId, userId, ["OWNER"])
    return tx.practice.update({ where: { id: practiceId }, data: { bookingPaymentMode: mode } })
  })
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
