"use server"

import { redirect } from "next/navigation"
import { revalidatePath } from "next/cache"
import { calendarPracticeHref } from "@/lib/calendar-practice-navigation"
import { findFeeAppointment, NO_SHOW_FEE_PATH, recordCardReserveOutcome } from "@/lib/practice-payments/no-show-fee-review"
import { checkSquareFeeStatus, decideSquareAppointmentFee } from "@/lib/practice-payments/no-show-fee-square"
import { squareConfig } from "@/lib/practice-payments/square-appointment-provider"
import { decideAppointmentFee } from "@/lib/practice-payments/no-show-fee-stripe"
import { feeRecoveryPath, startClientFeeRecovery } from "@/lib/practice-payments/no-show-fee-recovery"
import { appointmentStripeConfig, appointmentStripeCreationConfig } from "@/lib/practice-payments/stripe-appointment-provider"
import { currentUserId, fieldString } from "./access"

function reviewIds(formData: FormData) {
  const practiceId = fieldString(formData, "practiceId")
  const appointmentId = fieldString(formData, "appointmentId")
  if (!practiceId || !appointmentId || practiceId.length > 120 || appointmentId.length > 120) redirect("/calendar")
  return { practiceId, appointmentId }
}

function displayedFee(formData: FormData) {
  const amount = fieldString(formData, "amountCents")
  return /^\d{1,8}$/.test(amount) ? Number(amount) : -1
}

/** Scheduling staff can record the booking outcome without exercising merchant authority. */
export async function recordCardReserveAppointmentOutcome(formData: FormData) {
  const userId = await currentUserId()
  const { practiceId, appointmentId } = reviewIds(formData)
  const outcome = fieldString(formData, "outcome")
  if (outcome !== "NO_SHOW" && outcome !== "CANCELLED") redirect(calendarPracticeHref(NO_SHOW_FEE_PATH, practiceId))
  const status = await recordCardReserveOutcome(userId, practiceId, appointmentId, outcome,
    fieldString(formData, "cancellationTime")).catch(() => "unavailable")
  if (status === "outcome-saved") revalidatePath("/calendar")
  redirect(calendarPracticeHref(NO_SHOW_FEE_PATH, practiceId, { appointment: appointmentId, status }))
}

/** An explicit reviewed amount and decision are required for either charge or waiver. */
export async function reviewAppointmentNoShowFee(formData: FormData) {
  const userId = await currentUserId()
  const { practiceId, appointmentId } = reviewIds(formData)
  const decision = fieldString(formData, "decision")
  if (decision !== "charge" && decision !== "waive") redirect(calendarPracticeHref(NO_SHOW_FEE_PATH, practiceId, { appointment: appointmentId }))
  const appointment = await findFeeAppointment({ id: appointmentId, practiceId })
  const amount = displayedFee(formData)
  const saved = await (appointment?.bookingGroup?.prepayment?.paymentProvider === "SQUARE"
    ? decideSquareAppointmentFee(userId, practiceId, appointmentId, decision, amount, squareConfig())
    : decideAppointmentFee(userId, practiceId, appointmentId, decision, amount,
      decision === "waive" ? appointmentStripeConfig() : appointmentStripeCreationConfig())).then(() => true, () => false)
  redirect(calendarPracticeHref(NO_SHOW_FEE_PATH, practiceId, { appointment: appointmentId, ...(saved ? {} : { status: "unavailable" }) }))
}

/** Read the original Square fee without granting a new charge decision. */
export async function checkAppointmentSquareFee(formData: FormData) {
  const userId = await currentUserId()
  const { practiceId, appointmentId } = reviewIds(formData)
  const config = squareConfig()
  const checked = config && await checkSquareFeeStatus(config, userId, practiceId, appointmentId).then(() => true, () => false)
  redirect(calendarPracticeHref(NO_SHOW_FEE_PATH, practiceId, { appointment: appointmentId, ...(checked ? {} : { status: "unavailable" }) }))
}

export async function beginNoShowFeeRecovery(formData: FormData) {
  const userId = await currentUserId()
  const config = appointmentStripeCreationConfig()
  const appointment = fieldString(formData, "appointmentId")
  if (!appointment || appointment.length > 120) redirect("/calendar")
  const url = config && await startClientFeeRecovery(userId, appointment, displayedFee(formData), config).catch(() => undefined)
  redirect(url || feeRecoveryPath(appointment) + (url === undefined ? "&status=unavailable" : ""))
}
