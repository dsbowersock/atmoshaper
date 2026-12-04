"use server"

import { after } from "next/server"
import { dispatchWaitlistCancellationReleases } from "@/lib/booking-waitlist-mail"
import { revalidatePath } from "next/cache"
import { getCurrentSession } from "@/auth"
import { revalidateCalendarRoutes } from "@/app/calendar/actions/revalidation"
import { isClientBookingId } from "@/lib/client-booking-access"
import { changeClientItinerary, clientItineraryChangeMessage, listClientItineraryAlternatives, reviewClientItineraryChange } from "@/lib/client-itinerary-change"
import { pushCalendarEventToGoogleBestEffort } from "@/lib/calendar-sync-service"

type Edit = { appointmentId: string; targetId: string; revision: string }
type Selection = Edit & { serviceVariantId: string }
const versionPattern = /^[a-f0-9]{64}$/

/** Resolve the purchaser from the session. Guest-link capabilities cannot submit an itinerary edit. */
async function itineraryCredential(input: Edit) {
  if (!input || typeof input.appointmentId !== "string" || !isClientBookingId(input.appointmentId)
    || typeof input.targetId !== "string" || !isClientBookingId(input.targetId)
    || typeof input.revision !== "string" || !versionPattern.test(input.revision)) return null
  const userId = (await getCurrentSession())?.user?.id
  return userId ? { userId, appointmentId: input.appointmentId } : null
}

function validSelection(input: Selection) {
  return input && typeof input.serviceVariantId === "string" && /^[\w-]{1,191}$/.test(input.serviceVariantId)
}

export async function getItineraryAlternatives(input: Edit) {
  try {
    const credential = await itineraryCredential(input)
    return credential ? { alternatives: await listClientItineraryAlternatives(credential, input) }
      : { error: "This booking is unavailable." }
  } catch (error) {
    return { error: clientItineraryChangeMessage(error) }
  }
}

export async function reviewItineraryChange(input: Selection) {
  try {
    const credential = validSelection(input) && await itineraryCredential(input)
    return credential ? { review: await reviewClientItineraryChange(credential, input) }
      : { error: "This booking is unavailable." }
  } catch (error) {
    return { error: clientItineraryChangeMessage(error) }
  }
}

/** Commit only the revision shown in the review and refresh scheduling after a successful edit. */
export async function submitItineraryChange(input: Selection & { version: string }) {
  try {
    const credential = validSelection(input) && typeof input.version === "string" && versionPattern.test(input.version)
      && await itineraryCredential(input)
    if (!credential) return { error: "This booking is unavailable." }

    const result = await changeClientItinerary(credential, input)
    if (result.releaseId) {
      const releaseId = result.releaseId
      after(() => dispatchWaitlistCancellationReleases([releaseId]))
    }
    if (result.eventIds.length) {
      revalidateCalendarRoutes(result.practiceSlug)
      revalidatePath("/calendar/my-bookings")
      await Promise.all(result.eventIds.map((id) => pushCalendarEventToGoogleBestEffort(id)))
    }
    return { model: result.model }
  } catch (error) {
    return { error: clientItineraryChangeMessage(error) }
  }
}
