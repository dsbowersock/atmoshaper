"use server"

import { redirect } from "next/navigation"
import { getCurrentSession } from "@/auth"
import { fieldString } from "@/app/calendar/actions/access"
import { calendarPracticeHref } from "@/lib/calendar-practice-navigation"
import { prisma } from "@/lib/prisma"
import { canStartAppointmentPilotPayment, canStartStripeAppointmentPayment } from "@/lib/practice-payments/pilot-access"
import { startAppointmentCheckout } from "@/lib/practice-payments/appointment-stripe-service"
import { updateReceptionSettings } from "@/lib/practice-payments/reception-settings"
import {
  PRACTICE_RECEPTION_PAYMENT_PATH, PRACTICE_STRIPE_PATH, appointmentStripeCreationConfig,
} from "@/lib/practice-payments/stripe-appointment-provider"

/** Hand off to customer-confirmed, processor-hosted Checkout for the exact displayed balance. */
export async function beginReceptionAppointmentPayment(formData: FormData) {
  const userId = (await getCurrentSession())?.user?.id
  if (!userId) redirect("/login")
  const config = appointmentStripeCreationConfig()
  const practiceId = fieldString(formData, "practiceId")
  const appointmentId = fieldString(formData, "appointmentId")
  if (!practiceId || !appointmentId || practiceId.length > 120 || appointmentId.length > 120) redirect("/calendar")
  if (!config) redirect(calendarPracticeHref(PRACTICE_RECEPTION_PAYMENT_PATH, practiceId, { appointment: appointmentId }))
  const destination = await startAppointmentCheckout(userId, appointmentId, {
    merchantRef: fieldString(formData, "merchantRef"),
    sellerName: fieldString(formData, "sellerName"),
    statementDescriptor: fieldString(formData, "statementDescriptor"),
    sellerIdentityKey: fieldString(formData, "sellerIdentityKey"),
    amountCents: Number(fieldString(formData, "amountCents")),
  }, config, { practiceId }).catch(() => undefined)
  redirect(destination || calendarPracticeHref(PRACTICE_RECEPTION_PAYMENT_PATH, practiceId, {
    appointment: appointmentId, ...(destination === undefined ? { status: "checkout-unavailable" } : {}),
  }))
}

/** Settings writes are authorized against the current booking practice and the specific merchant. */
export async function manageReceptionPaymentSettings(formData: FormData) {
  const actorId = (await getCurrentSession())?.user?.id
  if (!actorId) redirect("/login")
  const config = appointmentStripeCreationConfig()
  const practiceId = fieldString(formData, "practiceId")
  const merchantPracticeId = fieldString(formData, "merchantPracticeId") || practiceId
  const membershipId = fieldString(formData, "membershipId")
  const offer = fieldString(formData, "offer")
  const operation = fieldString(formData, "operation")
  const startPayment = operation === "enable" || operation === "disable" ? canStartStripeAppointmentPayment : canStartAppointmentPilotPayment
  if (!config || !practiceId || [practiceId, merchantPracticeId, membershipId, offer].some((id) => id.length > 120)
    || !startPayment("owner", actorId, practiceId, merchantPracticeId)
    || !["offer", "reset", "accept", "grant", "revoke", "enable", "disable", "no-show-grant", "no-show-revoke"].includes(operation)) redirect("/calendar")
  const saved = await prisma.$transaction((tx) => updateReceptionSettings(tx, {
    actorId, practiceId, merchantPracticeId, membershipId, offer, operation,
  }, config), { timeout: 21_000 }).catch(() => false)
  const path = operation === "enable" || operation === "disable" ? PRACTICE_STRIPE_PATH : PRACTICE_RECEPTION_PAYMENT_PATH
  redirect(calendarPracticeHref(path, practiceId, { status: saved ? "settings-saved" : "settings-unavailable" }))
}
