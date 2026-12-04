import { after } from "next/server"
import { dispatchWaitlistCancellationReleases } from "@/lib/booking-waitlist-mail"
import { revalidatePath } from "next/cache"
import { revalidateCalendarRoutes } from "@/app/calendar/actions/revalidation"
import { applyAppointmentSmsReply } from "@/lib/appointment-sms-replies"
import { controlledAppointmentSmsReplySecret, verifyControlledAppointmentSmsReply } from "@/lib/appointment-sms-reply-adapter"
import { pushCalendarEventToGoogleBestEffort } from "@/lib/calendar-sync-service"

export const runtime = "nodejs"

/** The synthetic transport receives generic reply text, with a scoped link only for eligible rescheduling. */
export async function POST(request: Request) {
  const secret = controlledAppointmentSmsReplySecret()
  const headers = { "cache-control": "no-store" }
  if (!secret) return new Response(null, { status: 404, headers })
  try {
    const input = await verifyControlledAppointmentSmsReply(request, secret)
    if (!input) return new Response(null, { status: 401, headers })
    const result = await applyAppointmentSmsReply(input)
    const releaseId = result.waitlistReleaseEventId
    if (releaseId) after(() => dispatchWaitlistCancellationReleases([releaseId]))
    if (result.changed) {
      // Only this delivery's committed cancellations need outbound synchronization.
      await Promise.all((result.cancelledEventIds ?? []).map((id) => pushCalendarEventToGoogleBestEffort(id)))
      revalidateCalendarRoutes(result.practiceSlug)
      revalidatePath("/calendar/my-bookings")
    }
    return Response.json(result.response, { headers })
  } catch {
    return new Response(null, { status: 503, headers })
  }
}
