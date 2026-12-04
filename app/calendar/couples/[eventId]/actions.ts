"use server"

import { revalidatePath } from "next/cache"
import { after } from "next/server"
import { getCurrentSession } from "@/auth"
import { parseBookingAttendee } from "@/lib/booking-attendee"
import { dispatchWaitlistCancellationReleases } from "@/lib/booking-waitlist-mail"
import { ExternalCalendarBusyConflictError } from "@/lib/calendar-sync-conflicts"
import { reconcileReassignedGoogleCalendarEvent } from "@/lib/calendar-sync-service"
import { CalendarReservationConflictError, OutsideProviderAvailabilityError } from "../../actions/availability"
import { changeCouplesBooking, CouplesBookingChangeError } from "../../actions/couples-booking"
import { PublicBookingExpectedUnavailableError } from "../../actions/public-booking"
import { revalidateCalendarRoutes } from "../../actions/revalidation"

export type CouplesChangeState = { error?: string; saved?: string }

/** Keep form errors scoped to the selected appointment and retry stale edits from a fresh view. */
export async function submitCouplesBookingChange(
  practiceId: string, eventId: string, revision: string, operation: "attendee" | "therapist",
  _state: CouplesChangeState, form: FormData,
): Promise<CouplesChangeState> {
  const actorId = (await getCurrentSession())?.user?.id
  if (!actorId || !/^[a-f0-9]{64}$/.test(revision) || !practiceId || practiceId.length > 191 || !eventId || eventId.length > 191) {
    return { error: "This couples booking is unavailable for changes." }
  }

  const therapistId = form.get("therapistId")
  if (operation === "therapist" && (typeof therapistId !== "string" || !therapistId.trim() || therapistId.length > 191)) {
    return { error: "Choose an available therapist." }
  }

  let change: Parameters<typeof changeCouplesBooking>[0]["change"]
  if (operation === "therapist" && typeof therapistId === "string") {
    change = { therapistId }
  } else if (operation === "attendee" && form.has("attendeeKind")) {
    try {
      change = { attendee: parseBookingAttendee(form) }
    } catch (error) {
      return { error: error instanceof Error ? error.message : "Check the attendee details and permission." }
    }
  } else {
    return { error: "Choose an attendee or therapist change." }
  }

  let result: Awaited<ReturnType<typeof changeCouplesBooking>>
  try {
    result = await changeCouplesBooking({ practiceId, eventId, actorId, revision, change })
  } catch (error) {
    if (error instanceof ExternalCalendarBusyConflictError) return { error: "That therapist is unavailable for the full reservation." }
    if (error instanceof CouplesBookingChangeError || error instanceof CalendarReservationConflictError
      || error instanceof OutsideProviderAvailabilityError || error instanceof PublicBookingExpectedUnavailableError) {
      return { error: error.message }
    }
    return { error: "The change could not be saved. Check your Calendar permissions and reload the booking." }
  }
  if (result.previousOwnerId) await reconcileReassignedGoogleCalendarEvent(eventId, result.previousOwnerId)
  if (result.releaseId) {
    const releaseId = result.releaseId
    after(() => dispatchWaitlistCancellationReleases([releaseId]))
  }
  revalidateCalendarRoutes(result.practiceSlug)
  revalidatePath("/calendar/my-bookings")
  revalidatePath(`/calendar/couples/${eventId}`)
  return { saved: operation === "attendee" ? "Attendee updated." : "Therapist updated." }
}
