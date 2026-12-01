"use server"

import { redirect } from "next/navigation"
import { APPOINTMENT_PAYMENT_PATH, appointmentStripeCreationConfig } from "@/lib/practice-payments/stripe-appointment-provider"
import { startBookingCardSetup } from "@/lib/practice-payments/booking-card-stripe"
import { currentUserId, fieldString } from "./access"

/** The client explicitly accepts the exact verified seller shown on the setup page. */
export async function beginBookingCardSetup(formData: FormData) {
  const userId = await currentUserId()
  const appointment = fieldString(formData, "appointmentId")
  const config = appointmentStripeCreationConfig()
  if (!config || !appointment || appointment.length > 120 || fieldString(formData, "cardSetupAuthorized") !== "yes") {
    throw new Error("Review and authorize card setup before continuing.")
  }
  const { sellerName, statementDescriptor } = {
    sellerName: fieldString(formData, "sellerName"), statementDescriptor: fieldString(formData, "statementDescriptor"),
  }
  const url = await startBookingCardSetup(userId, appointment, { sellerName, statementDescriptor }, config).catch(() => undefined)
  redirect(url || APPOINTMENT_PAYMENT_PATH + "?appointment=" + encodeURIComponent(appointment)
    + (url === undefined ? "&status=card-setup-unavailable" : ""))
}
