"use server"

import { redirect } from "next/navigation"
import { getCurrentSession } from "@/auth"
import { isCalendarDatabaseReady } from "@/lib/calendar-readiness"
import { cancelClassAttendeeCheckout, openClassAttendeeCheckout } from "@/lib/practice-payments/class-attendee-payment"
import { classAttendeeSharePath } from "@/lib/practice-payments/class-attendee-service"
import { ClassGroupError } from "@/lib/practice-payments/class-group-service"
import type { ClassGroupState } from "../class-group/actions"

/** Start, resume, or expire only a checkout authorized by the signed-in attendee. */
export async function manageClassAttendeeCheckout(
  shareId: string, startsAt: string, endsAt: string, _previous: ClassGroupState, formData: FormData,
): Promise<ClassGroupState> {
  const userId = (await getCurrentSession())?.user?.id
  if (!userId || !await isCalendarDatabaseReady()) return { message: "Class share unavailable." }
  let destination
  try {
    if (formData.get("intent") === "checkout") destination = await openClassAttendeeCheckout(shareId, userId, { startsAt, endsAt })
    if (formData.get("intent") === "cancel" && await cancelClassAttendeeCheckout(shareId, userId)) destination = classAttendeeSharePath(shareId)
  } catch (error) {
    if (error instanceof ClassGroupError) return { message: error.message }
    return { message: "Stripe could not verify the checkout. Refresh this page or try again." }
  }
  if (!destination) return { message: "This checkout could not continue. Refresh the page to check its status." }
  redirect(destination)
}
