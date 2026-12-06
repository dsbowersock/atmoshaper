"use server"

import { redirect } from "next/navigation"
import { assertCalendarDatabaseReady } from "@/lib/calendar-readiness"
import { prisma } from "@/lib/prisma"
import { FIXED_LOCATION_WEEKDAYS } from "@/lib/fixed-practice-locations"
import { isCurrentAppointmentPilotActor, isAppointmentPilotPractice } from "@/lib/practice-payments/pilot-access"
import { publicBookingPathForPractice } from "@/lib/public-booking-url"
import { assertCalendarLocationChange, currentUserId, fieldString, getCalendarLocationAccess, lockCalendarOperatorAccess, PRACTICE_SCHEDULING_ROLES } from "./access"
import { revalidateCalendarRoutes } from "./revalidation"

/** Accepts local wall time, including an end-of-day midnight written as 24:00. */
function wallMinute(value: string) {
  if (!/^(?:[01]\d|2[0-3]):[0-5]\d$|^24:00$/.test(value)) return NaN
  const [hour, minute] = value.split(":").map(Number)
  return hour * 60 + minute
}

/** Changes a venue only within the operator's locked workspace. Existing appointments retain their venue snapshot. */
export async function saveFixedPracticeLocation(formData: FormData) {
  const userId = await currentUserId()
  await assertCalendarDatabaseReady()
  const practiceId = fieldString(formData, "practiceId")
  const locationId = fieldString(formData, "locationId")
  const name = fieldString(formData, "name")
  const address = fieldString(formData, "address") || null
  const inputTimezone = fieldString(formData, "timezone")
  const published = formData.get("published") === "on"
  const settingsHref = `/calendar/booking?practice=${encodeURIComponent(practiceId)}&tab=locations`
  let timezone = ""
  try {
    if (inputTimezone && inputTimezone.length <= 100) {
      timezone = new Intl.DateTimeFormat("en-US", { timeZone: inputTimezone }).resolvedOptions().timeZone
    }
  } catch {
    // Invalid identifiers cannot enter either the provider schedule or the public page.
  }
  const weeklyHours = FIXED_LOCATION_WEEKDAYS.flatMap((_, dayOfWeek) => {
    const open = fieldString(formData, `open-${dayOfWeek}`)
    const close = fieldString(formData, `close-${dayOfWeek}`)
    return open || close ? [{ dayOfWeek, startMinute: wallMinute(open), endMinute: wallMinute(close) }] : []
  })
  if (!name || name.length > 120 || (address?.length ?? 0) > 300 || !timezone
    || (published && !weeklyHours.length)
    || weeklyHours.some(({ startMinute, endMinute }) => !(endMinute > startMinute))) {
    redirect(`${settingsHref}&locationStatus=invalid`)
  }

  const practice = await prisma.$transaction(async (tx) => {
    const membership = await lockCalendarOperatorAccess(tx, practiceId, userId, PRACTICE_SCHEDULING_ROLES)
    if (isAppointmentPilotPractice(practiceId) && (membership.role !== "OWNER"
      || !await isCurrentAppointmentPilotActor(tx, "owner", userId, practiceId))) {
      throw new Error("You do not have access to this practice calendar.")
    }
    const data = { name, address, timezone, published, weeklyHours }
    if (locationId) {
      await assertCalendarLocationChange(tx, practiceId, userId, locationId)
      const result = await tx.practiceFixedLocation.updateMany({ where: { id: locationId, practiceId }, data })
      if (result.count !== 1) throw new Error("Choose a location in this practice.")
    } else {
      const scope = await getCalendarLocationAccess(tx, practiceId, userId)
      if (!scope.view.allLocations || !scope.change.allLocations) throw new Error("You do not have permission to add fixed locations.")
      await tx.practiceFixedLocation.create({ data: { practiceId, ...data } })
    }
    // Both availability caches observe the workspace version, including when a venue is unpublished.
    return tx.practice.update({
      where: { id: practiceId }, data: { updatedAt: new Date() },
      select: { slug: true, primaryBookingSlug: true, publicBookingStateSlug: true, publicBookingSlug: true },
    })
  })

  revalidateCalendarRoutes(practice.slug, publicBookingPathForPractice(practice))
  redirect(`${settingsHref}&locationStatus=saved`)
}
