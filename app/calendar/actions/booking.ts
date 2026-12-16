import "server-only"

import { retireAutomaticWaitlistReleases } from "@/lib/booking-waitlist-release-policy"
import { parseWaitlistCategoryRanking } from "@/lib/booking-waitlist-category-ranking"

import { redirect } from "next/navigation"
import { Prisma } from "@prisma/client"
import {
  PRACTICE_SCHEDULING_ROLES,
  STAFF_ROLES,
  THERAPIST_ROLES,
  assertCanManageTherapistSchedule,
  assertPracticeAccess,
  assertPracticeTherapist,
  currentUserId,
  fieldBoolean,
  fieldInteger,
  fieldString,
  getPracticeOrThrow,
  lockCalendarOperatorAccess,
} from "./access"
import { revalidateCalendarRoutes } from "./revalidation"
import { calendarPracticeHref } from "@/lib/calendar-practice-navigation"
import { assertCalendarDatabaseReady } from "@/lib/calendar-readiness"
import { prisma } from "@/lib/prisma"
import { lockPractitionerCalendar } from "@/lib/practitioner-calendar-lock"
import { appointmentNoticeTiming } from "@/lib/appointment-notice-preferences"
import { BOOKING_POLICY_DEFAULTS, normalizeBookingClientEligibility } from "@/lib/booking-policy"
import {
  normalizePublicBookingSlug,
  normalizePublicBookingStateSlug,
  publicBookingPathForPractice,
} from "@/lib/public-booking-url"

function parseOptionalPositive(formData: FormData, key: string) {
  const value = fieldInteger(formData, key, 0)
  return value > 0 ? value : null
}

function validLatitude(value: string) {
  if (!value) return null
  const number = Number(value)
  return Number.isFinite(number) && number >= -90 && number <= 90 ? number : null
}

function validLongitude(value: string) {
  if (!value) return null
  const number = Number(value)
  return Number.isFinite(number) && number >= -180 && number <= 180 ? number : null
}

/** Saves the selected practice's policy and returns to the form's confirmation. */
export async function saveBookingPolicy(formData: FormData) {
  const userId = await currentUserId()
  await assertCalendarDatabaseReady()
  const practiceId = fieldString(formData, "practiceId")
  await assertPracticeAccess(practiceId, userId, PRACTICE_SCHEDULING_ROLES)
  const approvalMode = fieldString(formData, "approvalMode") === "AUTO_CONFIRM" ? "AUTO_CONFIRM" : "MANUAL"
  const staffVisibility = fieldString(formData, "staffVisibility") === "HIDE_STAFF" ? "HIDE_STAFF" : "PUBLIC_LABELS"
  const practice = await getPracticeOrThrow(practiceId)
  const minNoticeMinutes = Math.max(0, fieldInteger(formData, "minNoticeMinutes", 0))
  const waitlistNotice = fieldString(formData, "waitlistMinNoticeMinutes")
  // An in-flight form from before the settings were added must preserve current choices.
  const waitlistCutoff = formData.has("waitlistMinNoticeMinutes") ? {
    waitlistMinNoticeMinutes: waitlistNotice
      ? Math.min(365 * 24 * 60, minNoticeMinutes, Math.max(0, fieldInteger(formData, "waitlistMinNoticeMinutes", minNoticeMinutes)))
      : null,
  } : {}
  const classWaitlistPolicy = formData.has("classWaitlistSettings") ? {
    classWaitlistEnabled: fieldBoolean(formData, "classWaitlistEnabled"),
  } : {}
  const waitlistMode = fieldString(formData, "waitlistReleaseMode")
  if (formData.has("waitlistReleaseMode") && !["FIRST_COME", "TIMED", "STAFF_ONLY"].includes(waitlistMode)) {
    throw new Error("Choose an appointment waitlist release mode.")
  }
  const waitlistPolicy = formData.has("waitlistOfferMinutes") ? {
    waitlistOfferMinutes: Math.min(120, Math.max(1,
      fieldInteger(formData, "waitlistOfferMinutes", BOOKING_POLICY_DEFAULTS.waitlistOfferMinutes)
        || BOOKING_POLICY_DEFAULTS.waitlistOfferMinutes)),
  } : {}
  const waitlistPriority = formData.has("waitlistTimedPriority") ? {
    waitlistTimedPriority: fieldString(formData, "waitlistTimedPriority") === "HIGHEST_SERVICE_PRICE"
      ? "HIGHEST_SERVICE_PRICE" as const : "LONGEST_WAITING" as const,
  } : {}

  // An older in-flight settings form cannot reset a newer eligibility choice.
  const clientPolicy = formData.has("clientEligibility") ? {
    clientEligibility: normalizeBookingClientEligibility(fieldString(formData, "clientEligibility")),
  } : {}
  const confirmation = formData.get("confirmationDelayMinutes")
  const reminder = formData.get("reminderLeadMinutes")
  const confirmationDelayMinutes = appointmentNoticeTiming(confirmation, 0)
  const reminderLeadMinutes = appointmentNoticeTiming(reminder, 1)
  if ((confirmation !== null && confirmationDelayMinutes === undefined)
    || (reminder !== null && reminderLeadMinutes === undefined)) {
    throw new Error("Enter appointment message times between 0 and 10,080 minutes. A reminder requires at least one minute of notice.")
  }
  const categoryRanking = fieldString(formData, "waitlistCategoryRanking")
  const waitlistCategory = formData.has("waitlistCategoryRanking") ? {
    waitlistCategoryRanking: parseWaitlistCategoryRanking(categoryRanking),
  } : {}
  if (categoryRanking && !waitlistCategory.waitlistCategoryRanking) {
    throw new Error("Choose an available category waitlist ranking.")
  }
  const appointmentNotices = {
    ...(confirmationDelayMinutes !== undefined && { confirmationDelayMinutes }),
    ...(reminderLeadMinutes !== undefined && { reminderLeadMinutes }),
  }

  await prisma.$transaction(async (tx) => {
    const member = await lockCalendarOperatorAccess(tx, practiceId, userId, PRACTICE_SCHEDULING_ROLES)
    const savedWaitlistMode = member.role === "OWNER" ? await tx.bookingPolicy.findUnique({
      where: { practiceId }, select: { waitlistStaffOnly: true },
    }) : null
    const waitlistReleasePolicy = member.role !== "OWNER" ? {}
      : waitlistMode === "STAFF_ONLY" ? { waitlistStaffOnly: true }
      : waitlistMode ? { waitlistStaffOnly: false, waitlistTimedOffers: waitlistMode === "TIMED" }
      // An old form can keep setting the original modes, but cannot exit staff-only mode.
      : formData.has("waitlistOfferMinutes") && !savedWaitlistMode?.waitlistStaffOnly
        ? { waitlistTimedOffers: fieldBoolean(formData, "waitlistTimedOffers") } : {}
    const publicLocationLabel = fieldString(formData, "publicLocationLabel") || null
    const previous = await tx.practice.findUnique({ where: { id: practiceId }, select: { publicLocationLabel: true } })
    if (previous?.publicLocationLabel && previous.publicLocationLabel !== publicLocationLabel) {
      // Older bookings did not freeze a venue. Record what clients were shown
      // before editing the public page, so only client confirmation changes it.
      await tx.appointment.updateMany({
        where: { practiceId, startsAt: { gt: new Date() }, status: { in: ["REQUESTED", "CONFIRMED"] },
          originalMerchantPracticeId: null, bookingLocation: null },
        data: { bookingLocation: previous.publicLocationLabel },
      })
    }
    await tx.practice.update({
      where: { id: practiceId },
      data: {
        publicLocationLabel,
        publicLatitude: validLatitude(fieldString(formData, "publicLatitude")),
        publicLongitude: validLongitude(fieldString(formData, "publicLongitude")),
      },
    })

    await tx.bookingPolicy.upsert({
      where: { practiceId },
      create: {
        practiceId,
        enabled: false,
        approvalMode,
        minNoticeMinutes,
        maxAdvanceDays: Math.max(1, fieldInteger(formData, "maxAdvanceDays", 7)),
        dailyAppointmentLimit: parseOptionalPositive(formData, "dailyAppointmentLimit"),
        anyProviderEnabled: fieldBoolean(formData, "anyProviderEnabled"),
        teamSequencingEnabled: fieldBoolean(formData, "teamSequencingEnabled"),
        staffVisibility,
        dualTimezoneDisplay: fieldBoolean(formData, "dualTimezoneDisplay"),
        proximityNoticeEnabled: fieldBoolean(formData, "proximityNoticeEnabled"),
        proximityRadiusMiles: Math.max(1, fieldInteger(formData, "proximityRadiusMiles", 45)),
        requireClientAccount: fieldBoolean(formData, "requireClientAccount"),
        allowBookingForOthers: fieldBoolean(formData, "allowBookingForOthers"),
        ...clientPolicy,
        ...classWaitlistPolicy,
        ...waitlistPolicy,
        ...waitlistReleasePolicy,
        ...waitlistCutoff,
        ...waitlistPriority,
        ...waitlistCategory,
        ...appointmentNotices,
      },
      update: {
        approvalMode,
        minNoticeMinutes,
        maxAdvanceDays: Math.max(1, fieldInteger(formData, "maxAdvanceDays", 7)),
        dailyAppointmentLimit: parseOptionalPositive(formData, "dailyAppointmentLimit"),
        anyProviderEnabled: fieldBoolean(formData, "anyProviderEnabled"),
        teamSequencingEnabled: fieldBoolean(formData, "teamSequencingEnabled"),
        staffVisibility,
        dualTimezoneDisplay: fieldBoolean(formData, "dualTimezoneDisplay"),
        proximityNoticeEnabled: fieldBoolean(formData, "proximityNoticeEnabled"),
        proximityRadiusMiles: Math.max(1, fieldInteger(formData, "proximityRadiusMiles", 45)),
        requireClientAccount: fieldBoolean(formData, "requireClientAccount"),
        allowBookingForOthers: fieldBoolean(formData, "allowBookingForOthers"),
        ...clientPolicy,
        ...classWaitlistPolicy,
        ...waitlistPolicy,
        ...waitlistReleasePolicy,
        ...waitlistCutoff,
        ...waitlistPriority,
        ...waitlistCategory,
        ...appointmentNotices,
      },
    })
    if (waitlistReleasePolicy.waitlistStaffOnly && !savedWaitlistMode?.waitlistStaffOnly) {
      await retireAutomaticWaitlistReleases(tx, practiceId)
    }
  })

  revalidateCalendarRoutes(practice.slug, publicBookingPathForPractice(practice))
  redirect(calendarPracticeHref("/calendar/booking#practice-booking-policy-feedback", practiceId, { policy: "saved" }))
}

export async function savePublicBookingUrl(formData: FormData) {
  const userId = await currentUserId()
  await assertCalendarDatabaseReady()
  const practiceId = fieldString(formData, "practiceId")
  await assertPracticeAccess(practiceId, userId, STAFF_ROLES)
  const practice = await getPracticeOrThrow(practiceId)

  const requestedStateSlug = fieldString(formData, "publicBookingStateSlug")
  const requestedBookingSlug = fieldString(formData, "publicBookingSlug")
  const publicBookingStateSlug = normalizePublicBookingStateSlug(requestedStateSlug)
  const publicBookingSlug = normalizePublicBookingSlug(requestedBookingSlug)
  const clear = !requestedStateSlug && !requestedBookingSlug

  await prisma.$transaction(async (tx) => {
    const membership = await lockCalendarOperatorAccess(tx, practiceId, userId, STAFF_ROLES)
    if (membership.role === "THERAPIST") {
      const therapistCount = await tx.practiceMembership.count({ where: { practiceId, role: { in: [...THERAPIST_ROLES] } } })
      if (therapistCount !== 1) throw new Error("Only owners and staff can manage public booking links.")
    }

    if (!clear) {
      if (!publicBookingStateSlug) throw new Error("Choose a state before saving a branded booking URL.")
      if (!publicBookingSlug || publicBookingSlug.length < 3) {
        throw new Error("Choose a branded booking URL name with at least three letters or numbers.")
      }
      const existing = await tx.practice.findFirst({
        where: { publicBookingStateSlug, publicBookingSlug, NOT: { id: practiceId } },
        select: { id: true },
      })
      if (existing) throw new Error("That public booking URL is already in use in this state.")
    }

    await tx.practice.update({
      where: { id: practiceId },
      data: {
        publicBookingStateSlug: clear ? null : publicBookingStateSlug,
        publicBookingSlug: clear ? null : publicBookingSlug,
      },
    })
  })

  revalidateCalendarRoutes(practice.slug, clear ? publicBookingPathForPractice(practice) : `/book/${publicBookingStateSlug}/${publicBookingSlug}`)
  redirect(`/calendar/booking?practice=${encodeURIComponent(practiceId)}`)
}

export async function saveProviderBookingPolicy(formData: FormData) {
  const userId = await currentUserId()
  await assertCalendarDatabaseReady()
  const practiceId = fieldString(formData, "practiceId")
  const providerUserId = fieldString(formData, "providerUserId")
  const practice = await getPracticeOrThrow(practiceId)
  const membership = await assertPracticeAccess(practiceId, userId, STAFF_ROLES)
  assertCanManageTherapistSchedule(membership.role, userId, providerUserId)
  await assertPracticeTherapist(practiceId, providerUserId)

  await prisma.$transaction(async (tx) => {
    // Availability caches and in-flight bookings both observe provider policy writes.
    await lockPractitionerCalendar(tx, [providerUserId])
    const member = await lockCalendarOperatorAccess(tx, practiceId, userId, STAFF_ROLES)
    assertCanManageTherapistSchedule(member.role, userId, providerUserId)
    await assertPracticeTherapist(practiceId, providerUserId, tx)
    const settings = {
      ...(formData.has("displayLabel") && { displayLabel: fieldString(formData, "displayLabel") || null }),
      minRestMinutes: Math.max(0, fieldInteger(formData, "minRestMinutes", 0)),
      dailyAppointmentLimit: parseOptionalPositive(formData, "dailyAppointmentLimit"),
      weeklyAppointmentLimit: parseOptionalPositive(formData, "weeklyAppointmentLimit"),
      requireClientAccount: fieldBoolean(formData, "requireClientAccount"),
    }
    await tx.providerBookingPolicy.upsert({
      where: { practiceId_providerUserId: { practiceId, providerUserId } },
      create: { practiceId, providerUserId, ...settings },
      update: settings,
    })
    // A previously cached guest projection can include this provider.
    await tx.bookingPolicy.updateMany({ where: { practiceId }, data: { updatedAt: new Date() } })
  })

  revalidateCalendarRoutes(practice.slug, publicBookingPathForPractice(practice))
  redirect(`/calendar/booking?practice=${encodeURIComponent(practiceId)}`)
}

export async function saveProviderCapacityRules(formData: FormData) {
  const userId = await currentUserId()
  await assertCalendarDatabaseReady()
  const practiceId = fieldString(formData, "practiceId")
  const providerUserId = fieldString(formData, "providerUserId")
  const practice = await getPracticeOrThrow(practiceId)
  const membership = await assertPracticeAccess(practiceId, userId, STAFF_ROLES)
  assertCanManageTherapistSchedule(membership.role, userId, providerUserId)
  await assertPracticeTherapist(practiceId, providerUserId)

  const rows = Array.from({ length: 12 }, (_, index) => {
    const period = fieldString(formData, `capacityPeriod${index}`) === "WEEKLY" ? "WEEKLY" : "DAILY"
    const dayOfWeek = fieldInteger(formData, `capacityDayOfWeek${index}`, -1)
    const pressureLevel = fieldInteger(formData, `capacityPressureLevel${index}`, 0)
    const maxMinutes = fieldInteger(formData, `capacityMaxMinutes${index}`, 0)

    if (maxMinutes <= 0 || pressureLevel < 0 || pressureLevel > 5) {
      return null
    }

    return {
      practiceId,
      providerUserId,
      period,
      dayOfWeek: period === "DAILY" && dayOfWeek >= 0 && dayOfWeek <= 6 ? dayOfWeek : null,
      pressureLevel,
      maxMinutes,
      active: true,
    }
  }).filter(Boolean) as Prisma.ProviderBookingCapacityRuleCreateManyInput[]

  await prisma.$transaction(async (tx) => {
    // Availability caches and in-flight bookings both observe provider policy writes.
    await lockPractitionerCalendar(tx, [providerUserId])
    const member = await lockCalendarOperatorAccess(tx, practiceId, userId, STAFF_ROLES)
    assertCanManageTherapistSchedule(member.role, userId, providerUserId)
    await assertPracticeTherapist(practiceId, providerUserId, tx)
    await tx.providerBookingCapacityRule.deleteMany({
      where: { practiceId, providerUserId },
    })

    if (rows.length > 0) {
      await tx.providerBookingCapacityRule.createMany({ data: rows })
    }
  })

  revalidateCalendarRoutes(practice.slug, publicBookingPathForPractice(practice))
  redirect(`/calendar/booking?practice=${encodeURIComponent(practiceId)}`)
}
