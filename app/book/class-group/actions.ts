"use server"

import { redirect } from "next/navigation"
import { getCurrentSession } from "@/auth"
import { isCalendarDatabaseReady } from "@/lib/calendar-readiness"
import { parseClassGroupAttendees } from "@/lib/practice-payments/class-group-checkout"
import {
  cancelClassGroupCheckout, ClassGroupError, classGroupPath, openClassGroupCheckout, reserveClassGroup,
} from "@/lib/practice-payments/class-group-service"

export type ClassGroupState = { message?: string }

/** A signed-in organizer names and holds the group before reviewing the payment. */
export async function reviewClassGroup(
  practiceId: string, classId: string, startsAt: string, endsAt: string, seatPriceCents: number,
  _previous: ClassGroupState, formData: FormData,
): Promise<ClassGroupState> {
  const userId = (await getCurrentSession())?.user?.id
  if (!userId) return { message: "Sign in to book class seats." }
  const attendeeNames = parseClassGroupAttendees(formData.getAll("attendeeName"), formData.get("permission") === "on")
  if (!attendeeNames) return { message: "Enter each attendee’s name and confirm you have permission to book for them." }
  if (!await isCalendarDatabaseReady()) return { message: "Class checkout is temporarily unavailable." }
  let orderId
  try {
    orderId = (await reserveClassGroup({ userId, practiceId, classId, startsAt, endsAt, seatPriceCents, attendeeNames }))?.id
  } catch (error) {
    if (error instanceof ClassGroupError) return { message: error.message }
  }
  if (!orderId) return { message: "Class checkout is unavailable. Contact the practice to book." }
  redirect(classGroupPath(orderId))
}

export async function manageClassGroupCheckout(
  orderId: string, _previous: ClassGroupState, formData: FormData,
): Promise<ClassGroupState> {
  const userId = (await getCurrentSession())?.user?.id
  if (!userId) return { message: "Sign in as the purchaser to manage this checkout." }
  let destination
  try {
    if (formData.get("intent") === "checkout") destination = await openClassGroupCheckout(orderId, userId)
    if (formData.get("intent") === "cancel" && await cancelClassGroupCheckout(orderId, userId)) destination = classGroupPath(orderId)
  } catch {
    return { message: "Stripe could not verify the checkout. Refresh this receipt or try again." }
  }
  if (!destination) return { message: "This checkout could not continue. Refresh the page to check its status." }
  redirect(destination)
}
