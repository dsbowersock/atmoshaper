"use server"

import { redirect } from "next/navigation"
import { getCurrentSession } from "@/auth"
import { calendarPracticeHref } from "@/lib/calendar-practice-navigation"
import { readCreditCancellationPolicy } from "@/lib/practice-payments/booking-credit-cancellation"
import { canAccessAppointmentPilotRecord } from "@/lib/practice-payments/pilot-access"
import { prisma } from "@/lib/prisma"
import { revalidateCalendarRoutes } from "./revalidation"
import { fieldBoolean, fieldString, lockCalendarOperatorAccess } from "./access"

/** Practice owners set the terms offered on future credit redemptions. */
export async function saveBookingCreditCancellationPolicy(data: FormData) {
  const userId = (await getCurrentSession())?.user?.id
  const practiceId = fieldString(data, "practiceId")
  if (!userId || !canAccessAppointmentPilotRecord("owner", userId, practiceId)) return
  const hours = fieldString(data, "cancellationHours")
  const feedbackPath = "/calendar/booking#booking-credit-policy-feedback"
  const policy = readCreditCancellationPolicy({
    cancellationHours: hours ? Number(hours) : NaN,
    ordinary: fieldBoolean(data, "restoreOrdinary"),
    late: fieldBoolean(data, "restoreLate"),
    noShow: fieldBoolean(data, "restoreNoShow"),
  })
  if (!policy) redirect(calendarPracticeHref(feedbackPath, practiceId, { creditCancellation: "invalid" }))

  await prisma.$transaction(async (tx) => {
    await lockCalendarOperatorAccess(tx, practiceId, userId, ["OWNER"])
    await tx.bookingPolicy.upsert({
      where: { practiceId },
      create: { practiceId, enabled: false, creditCancellationPolicy: policy },
      update: { creditCancellationPolicy: policy },
    })
  })
  revalidateCalendarRoutes()
  redirect(calendarPracticeHref(feedbackPath, practiceId, { creditCancellation: "saved" }))
}
