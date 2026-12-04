"use server"

import { revalidatePath } from "next/cache"
import { after } from "next/server"
import { dispatchWaitlistCancellationReleases } from "@/lib/booking-waitlist-mail"
import { getCurrentSession } from "@/auth"
import { getBookingReplacementSource, getClientBooking, setClientAppointmentNoticeChoice, updateClientBooking } from "@/lib/client-bookings"
import { appointmentNoticeChoice } from "@/lib/appointment-notice-preferences"
import { acceptsWaitlistSmsNumber } from "@/lib/booking-waitlist-sms"
import { pushCalendarEventToGoogleBestEffort } from "@/lib/calendar-sync-service"
import { revalidateCalendarRoutes } from "@/app/calendar/actions/revalidation"

/** Guest links are opened with a POST so the capability is absent from the URL sent to the server. */
export async function openGuestClientBooking(token: string) {
  if (typeof token !== "string" || token.length > 138) return null
  try {
    return await getClientBooking({ token })
  } catch {
    return null
  }
}

export async function submitClientBookingAction(input: {
  appointmentId?: string
  token?: string
  revision: string
  action: "confirm" | "cancel"
}) {
  if (!input || (input.action !== "confirm" && input.action !== "cancel")
    || typeof input.revision !== "string" || !/^[0-9a-f]{64}$/.test(input.revision)) return null
  try {
    const session = input.token === undefined ? await getCurrentSession() : null
    const userId = session?.user?.id
    const credential = typeof input.token === "string" && input.token.length <= 138
      ? { token: input.token }
      : userId && typeof input.appointmentId === "string" && input.appointmentId.length <= 80
        ? { userId, appointmentId: input.appointmentId }
        : null
    if (!credential) return null
    const result = await updateClientBooking(credential, input.revision, input.action)
    const releaseId = result?.waitlistReleaseEventId
    if (releaseId) after(() => dispatchWaitlistCancellationReleases([releaseId]))
    if (result?.changed) {
      await Promise.all(result.cancelledEventIds.map((id) => pushCalendarEventToGoogleBestEffort(id)))
      revalidateCalendarRoutes(result.practiceSlug)
      revalidatePath("/calendar/my-bookings")
    }
    return result && { model: result.model, changed: result.changed }
  } catch {
    return null
  }
}


/** Save contact choices only after authorizing the same scoped booking as the management page. */
export async function submitAppointmentNoticePreferences(input: { token?: string; appointmentId?: string }, form: FormData) {
  if (!input || !(form instanceof FormData)) return false
  const choice = appointmentNoticeChoice(form.get("appointmentNoticeChannel"), form.get("appointmentNoticePhone"),
    form.get("appointmentNoticeConsent"), acceptsWaitlistSmsNumber)
  if (!choice) return false
  try {
    const session = input.token === undefined ? await getCurrentSession() : null
    const userId = session?.user?.id
    const credential = typeof input.token === "string" && input.token.length <= 138 ? { token: input.token }
      : userId && typeof input.appointmentId === "string" && input.appointmentId.length <= 80
        ? { userId, appointmentId: input.appointmentId } : null
    return credential ? await setClientAppointmentNoticeChoice(credential, choice) : false
  } catch {
    return false
  }
}

/** Resolve the original through the same access policy as My bookings. */
export async function openClientBookingReplacement(input: { practiceId: string; appointmentId?: string; token?: string }) {
  if (!input || typeof input.practiceId !== "string" || input.practiceId.length > 191) return null
  try {
    const session = input.token === undefined ? await getCurrentSession() : null
    const userId = session?.user?.id
    const credential = typeof input.token === "string" && input.token.length <= 138
      ? { token: input.token }
      : userId && typeof input.appointmentId === "string" && input.appointmentId.length <= 80
        ? { userId, appointmentId: input.appointmentId }
        : null
    const source = credential && await getBookingReplacementSource(credential)
    return source && source.practiceId === input.practiceId && source.model.reschedulePath ? source.model : null
  } catch {
    return null
  }
}
