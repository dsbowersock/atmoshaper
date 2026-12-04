"use server"

import { redirect } from "next/navigation"
import { getCurrentSession } from "@/auth"
import { isCalendarDatabaseReady } from "@/lib/calendar-readiness"
import { classAttendeeGroupPath, parseClassAttendeeInvitations, reserveClassAttendeeGroup } from "@/lib/practice-payments/class-attendee-service"
import { ClassGroupError } from "@/lib/practice-payments/class-group-service"
import type { ClassGroupState } from "../class-group/actions"

/** Create email-bound invitations without initiating any payment or sending any email. */
export async function reviewClassAttendees(
  practiceId: string, classId: string, startsAt: string, endsAt: string, seatPriceCents: number,
  _previous: ClassGroupState, formData: FormData,
): Promise<ClassGroupState> {
  const userId = (await getCurrentSession())?.user?.id
  if (!userId) return { message: "Sign in to invite class attendees." }
  const attendees = parseClassAttendeeInvitations(formData)
  if (!attendees) return { message: "Enter a name and a different email address for each attendee, and confirm their permission." }
  if (!await isCalendarDatabaseReady()) return { message: "Class enrollment is temporarily unavailable." }
  let groupId
  try {
    groupId = (await reserveClassAttendeeGroup({ userId, practiceId, classId, startsAt, endsAt, seatPriceCents, attendees }))?.id
  } catch (error) {
    if (error instanceof ClassGroupError) return { message: error.message }
  }
  if (!groupId) return { message: "Attendee-paid enrollment is unavailable. Contact the practice to book." }
  redirect(classAttendeeGroupPath(groupId))
}
