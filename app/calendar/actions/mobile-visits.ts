"use server"

import { redirect } from "next/navigation"
import { assertCalendarDatabaseReady } from "@/lib/calendar-readiness"
import { FIXED_LOCATION_WEEKDAYS, fixedLocationHours } from "@/lib/fixed-practice-locations"
import { MAX_MOBILE_TRAVEL_MINUTES, mobilePostalCode } from "@/lib/mobile-practice-visits"
import { isAppointmentPilotPractice, isCurrentAppointmentPilotActor } from "@/lib/practice-payments/pilot-access"
import { prisma } from "@/lib/prisma"
import { publicBookingPathForPractice } from "@/lib/public-booking-url"
import { currentUserId, fieldInteger, fieldString, lockCalendarOperatorAccess } from "./access"
import { revalidateCalendarRoutes } from "./revalidation"

function wallMinute(value: string) {
  if (!/^(?:[01]\d|2[0-3]):[0-5]\d$|^24:00$/.test(value)) return NaN
  const [hour, minute] = value.split(":").map(Number)
  return hour * 60 + minute
}

function selectedIds(formData: FormData, name: string) {
  return [...new Set(formData.getAll(name).filter((id): id is string => typeof id === "string" && id.length <= 191))]
}

/** Save the current mobile coverage under the same practice lock used to validate a booking. */
export async function saveMobileVisitSettings(formData: FormData) {
  const userId = await currentUserId()
  await assertCalendarDatabaseReady()
  const practiceId = fieldString(formData, "practiceId")
  const settingsHref = `/calendar/booking?practice=${encodeURIComponent(practiceId)}&tab=locations`
  const published = formData.get("published") === "on"
  const postalCodes = [...new Set(fieldString(formData, "postalCodes").split(/[,\s]+/).filter(Boolean))]
  const travelMinutes = fieldInteger(formData, "travelMinutes", 0)
  const providerIds = selectedIds(formData, "providerIds")
  const serviceVariantIds = selectedIds(formData, "serviceVariantIds")
  const hours = FIXED_LOCATION_WEEKDAYS.flatMap((_, dayOfWeek) => {
    const open = fieldString(formData, `open-${dayOfWeek}`)
    const close = fieldString(formData, `close-${dayOfWeek}`)
    return open || close ? [{ dayOfWeek, startMinute: wallMinute(open), endMinute: wallMinute(close) }] : []
  })
  const weeklyHours = fixedLocationHours(hours)

  if (postalCodes.length > 250 || postalCodes.some((code) => !mobilePostalCode(code))
    || travelMinutes < 5 || travelMinutes > MAX_MOBILE_TRAVEL_MINUTES
    || weeklyHours.length !== hours.length
    || (published && !(postalCodes.length && weeklyHours.length && providerIds.length && serviceVariantIds.length))) {
    redirect(`${settingsHref}&mobileStatus=invalid`)
  }

  const practice = await prisma.$transaction(async (tx) => {
    await lockCalendarOperatorAccess(tx, practiceId, userId, ["OWNER"])
    if (isAppointmentPilotPractice(practiceId) && !await isCurrentAppointmentPilotActor(tx, "owner", userId, practiceId)) {
      throw new Error("You do not have access to this practice calendar.")
    }
    const [providers, variants] = await Promise.all([
      tx.practiceMembership.count({ where: { practiceId, userId: { in: providerIds }, role: { in: ["OWNER", "THERAPIST"] } } }),
      tx.serviceVariant.count({ where: {
        id: { in: serviceVariantIds }, active: true, clientVisible: true,
        resourceRequirements: { none: {} },
        resourcePoolRequirements: { none: {} },
        serviceType: { practiceId, active: true, clientVisible: true, bookingRole: "PRIMARY", roomMove: null },
      } }),
    ])
    if (providers !== providerIds.length || variants !== serviceVariantIds.length) {
      redirect(`${settingsHref}&mobileStatus=invalid`)
    }
    const settings = { published, postalCodes, travelMinutes, providerIds, serviceVariantIds, weeklyHours }
    await tx.practiceMobileVisitSettings.upsert({ where: { practiceId }, create: { practiceId, ...settings }, update: settings })
    return tx.practice.findUniqueOrThrow({
      where: { id: practiceId }, select: { slug: true, primaryBookingSlug: true, publicBookingStateSlug: true, publicBookingSlug: true },
    })
  })

  revalidateCalendarRoutes(practice.slug, publicBookingPathForPractice(practice))
  redirect(`${settingsHref}&mobileStatus=saved`)
}
