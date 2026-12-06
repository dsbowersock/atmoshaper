import "server-only"

import { revalidatePath } from "next/cache"
import { redirect } from "next/navigation"
import { after } from "next/server"
import { Prisma } from "@prisma/client"
import { clearAccountSurfaceDataCache } from "@/lib/account-surface-data"
import { dispatchWaitlistCancellationReleases } from "@/lib/booking-waitlist-mail"
import { captureWaitlistWorkingHours, queueWaitlistWorkingHoursRelease } from "@/lib/booking-waitlist-working-hours"
import { lockPractitionerCalendar } from "@/lib/practitioner-calendar-lock"
import { isPracticeBookingAddressHeld, lockPracticeSlugAllocation } from "@/lib/practice-booking-address-lock"
import { reservedPracticeBookingSlug } from "@/lib/public-booking-url"
import { prisma } from "@/lib/prisma"
import { availabilityIntervalBounds, calendarDateParts, dateAtMinute, parseTimeToMinute } from "@/lib/calendar"
import { canChangeCalendarLocation } from "@/lib/calendar-location-permissions"
import { assertCalendarDatabaseReady } from "@/lib/calendar-readiness"
import { selectIndependentSetupPractice } from "@/lib/independent-practice-setup"
import { FEATURE_KEYS, getUserEntitlementState } from "@/lib/membership"
import { FREE_CALENDAR_LIMITS } from "@/lib/service-catalog"
import {
  THERAPIST_ROLES,
  assertCanManageTherapistSchedule,
  assertPracticeTherapist,
  currentUserId,
  fieldString,
  getCalendarLocationAccess,
  getPracticeOrThrow,
  lockCalendarOperatorAccess,
  slugify,
} from "./access"

function parseDayOfWeek(formData: FormData) {
  const value = fieldString(formData, "dayOfWeek").trim()
  return value === "" ? Number.NaN : Number(value)
}

/**
 * Serializes practice quota checks for one owner before creating the nested
 * practice membership. Without this parent-row lock, concurrent free-account
 * submissions could each observe the same pre-create membership count.
 */
async function lockPracticeCreationOwner(tx: Prisma.TransactionClient, userId: string) {
  await tx.$queryRaw`
    SELECT id
    FROM "User"
    WHERE id = ${userId}
    FOR UPDATE
  `
}

/** Availability edits share a provider lock with imports and bookings so a check cannot miss a concurrent shift. */
async function writeTherapistAvailability(
  practiceId: string, userId: string, therapistId: string,
  affected: Parameters<typeof captureWaitlistWorkingHours>[2] | null,
  write: (tx: Prisma.TransactionClient) => Promise<{ id: string }>,
) {
  const releaseId = await prisma.$transaction(async (tx) => {
    await lockPractitionerCalendar(tx, [therapistId])
    const membership = await lockCalendarOperatorAccess(tx, practiceId, userId, THERAPIST_ROLES)
    // These hours apply to the provider across the practice and have no fixed location.
    const access = await getCalendarLocationAccess(tx, practiceId, userId)
    if (!canChangeCalendarLocation(access, null)) {
      throw new Error("You need access to view and change unassigned Calendar items to edit availability.")
    }
    assertCanManageTherapistSchedule(membership.role, userId, therapistId)
    await assertPracticeTherapist(practiceId, therapistId, tx)
    const previous = affected && await captureWaitlistWorkingHours(tx, { practiceId, therapistId }, affected)
    const saved = await write(tx)
    return queueWaitlistWorkingHoursRelease(tx, `hours:${saved.id}`, previous)
  })
  if (releaseId) after(() => dispatchWaitlistCancellationReleases([releaseId]))
}

export async function createAvailabilitySchedule(formData: FormData) {
  const userId = await currentUserId()
  await assertCalendarDatabaseReady()
  const practiceId = fieldString(formData, "practiceId")
  const therapistId = fieldString(formData, "therapistId")
  const name = fieldString(formData, "name") || "Working schedule"
  const dayOfWeek = parseDayOfWeek(formData)
  const startMinute = parseTimeToMinute(fieldString(formData, "startTime"))
  const endMinute = parseTimeToMinute(fieldString(formData, "endTime"))
  const practice = await getPracticeOrThrow(practiceId)

  if (!Number.isInteger(dayOfWeek) || dayOfWeek < 0 || dayOfWeek > 6 || startMinute === null || endMinute === null || endMinute <= startMinute) {
    throw new Error("Use a weekday and valid schedule start/end time.")
  }

  const effectiveFrom = fieldString(formData, "effectiveFrom")
  const effectiveTo = fieldString(formData, "effectiveTo")
  const effectiveFromDate = effectiveFrom ? dateAtMinute(effectiveFrom, 0, practice.timezone) : null
  const effectiveToDate = effectiveTo ? dateAtMinute(effectiveTo, 0, practice.timezone) : null
  if (effectiveFromDate && effectiveToDate && effectiveToDate < effectiveFromDate) {
    throw new Error("Schedule end date must be on or after the start date.")
  }

  await writeTherapistAvailability(practiceId, userId, therapistId, "named-schedule", (tx) => tx.calendarAvailabilitySchedule.create({
    data: {
      practiceId,
      therapistId,
      name,
      effectiveFrom: effectiveFromDate,
      effectiveTo: effectiveToDate,
      timezone: practice.timezone,
      intervals: {
        create: {
          dayOfWeek,
          startMinute,
          endMinute,
        },
      },
    },
  }))

  revalidatePath("/calendar")
  revalidatePath("/calendar/availability")
}

export async function createAvailabilityOverride(formData: FormData) {
  const userId = await currentUserId()
  await assertCalendarDatabaseReady()
  const practiceId = fieldString(formData, "practiceId")
  const therapistId = fieldString(formData, "therapistId")
  const date = fieldString(formData, "date")
  const kind = fieldString(formData, "kind") || "OPEN"
  const reason = fieldString(formData, "reason")
  const startMinute = parseTimeToMinute(fieldString(formData, "startTime"))
  const endMinute = parseTimeToMinute(fieldString(formData, "endTime"))
  const practice = await getPracticeOrThrow(practiceId)

  if (!date || !["OPEN", "CLOSED", "BLACKOUT", "HOLIDAY"].includes(kind)) {
    throw new Error("Choose a date and override type.")
  }
  if (kind === "OPEN" && (startMinute === null || endMinute === null || endMinute <= startMinute)) {
    throw new Error("Open overrides need valid start and end times.")
  }
  // Civil dates can start after midnight. Store the first instant on the selected date.
  const [day] = availabilityIntervalBounds(date, { startMinute: 0, endMinute: 1440 }, practice.timezone)
  if (!day || calendarDateParts(day.startsAt, practice.timezone).date !== date) {
    throw new Error("Choose a valid date for this practice.")
  }

  await writeTherapistAvailability(practiceId, userId, therapistId, kind === "OPEN" ? { date } : null, (tx) => tx.calendarAvailabilityOverride.create({
    data: {
      practiceId,
      therapistId,
      date: day.startsAt,
      kind: kind as "OPEN" | "CLOSED" | "BLACKOUT" | "HOLIDAY",
      reason: reason || null,
      timezone: practice.timezone,
      createdById: userId,
      intervals: kind === "OPEN" && startMinute !== null && endMinute !== null
        ? {
            create: {
              startMinute,
              endMinute,
            },
          }
        : undefined,
    },
  }))

  revalidatePath("/calendar")
  revalidatePath("/calendar/availability")
}

/** Keeps professional metadata on the individual account, including when the practice already exists. */
async function savePracticeSetupProfile(tx: Prisma.TransactionClient, userId: string, profile: { therapistName: string; therapistLocation: string }) {
  await tx.userProfile.upsert({
    where: { userId },
    create: { userId, ...profile },
    update: profile,
  })
}

/** Independent setup reuses an owned workspace under the same lock that serializes its creation. */
export async function createPractice(formData: FormData, { independentSetup = false } = {}) {
  const userId = await currentUserId()
  await assertCalendarDatabaseReady()
  const name = fieldString(formData, "name")
  const profile = independentSetup ? {
    therapistName: fieldString(formData, "therapistName"),
    therapistLocation: fieldString(formData, "therapistLocation"),
  } : null
  const bookingPaymentMode = independentSetup ? "PAY_AT_APPOINTMENT" as const : undefined
  const reusePracticeId = independentSetup ? fieldString(formData, "reusePracticeId") : ""

  if (!independentSetup && !name) {
    throw new Error("Practice name is required.")
  }
  if (profile && (!profile.therapistName || profile.therapistName.length > 120 || profile.therapistLocation.length > 120)) {
    throw new Error("Enter a professional name and use up to 120 characters per profile field.")
  }
  if (independentSetup && fieldString(formData, "bookingPaymentMode") !== bookingPaymentMode) {
    throw new Error("Choose payment at the appointment to complete setup.")
  }

  const baseSlug = slugify(name) || "practice"

  const practice = await prisma.$transaction(async (tx) => {
    await lockPracticeCreationOwner(tx, userId)

    if (profile) {
      const memberships = await tx.practiceMembership.findMany({
        where: { userId, role: "OWNER" },
        orderBy: [{ createdAt: "asc" }, { id: "asc" }],
        select: { role: true, practice: { select: { id: true, createdById: true, bookingPaymentMode: true } } },
      })
      const existing = selectIndependentSetupPractice(memberships, userId)
      if (reusePracticeId) {
        if (!existing || existing.practice.id !== reusePracticeId) {
          throw new Error("The selected workspace is no longer available for setup. Reopen setup to continue.")
        }
        if (existing.requiresConfirmation && fieldString(formData, "confirmLegacyReuse") !== "yes") {
          throw new Error("Confirm the workspace you want to use for independent setup.")
        }
        // Reusing a workspace preserves its name, publication and any configured policy.
        if (existing.practice.bookingPaymentMode === null) {
          await tx.practice.update({
            where: {
              id: reusePracticeId,
              createdById: existing.practice.createdById,
              bookingPaymentMode: null,
              memberships: { some: { userId, role: "OWNER" } },
            },
            data: { bookingPaymentMode, independentOwnerId: userId },
          })
        } else {
          await tx.practice.update({
            where: { id: reusePracticeId, memberships: { some: { userId, role: "OWNER" } } },
            data: { independentOwnerId: userId },
          })
        }
        await savePracticeSetupProfile(tx, userId, profile)
        return existing.practice
      }
      // A concurrent or repeated create can discover a new self-founded workspace.
      // Ask for a fresh preview before turning that submission into a reuse.
      if (existing) throw new Error("A workspace is available. Reopen setup to confirm which workspace to use.")
      if (!name || name.length > 120) {
        throw new Error("Enter a practice name of up to 120 characters.")
      }
    }

    const entitlements = await getUserEntitlementState(tx, userId)
    const hasFullScheduling = entitlements.hasFeature(FEATURE_KEYS.calendarFullScheduling)
    await lockPracticeSlugAllocation(tx)

    if (!hasFullScheduling) {
      const ownedPracticeCount = await tx.practiceMembership.count({
        where: { userId, role: "OWNER" },
      })
      if (ownedPracticeCount >= FREE_CALENDAR_LIMITS.practices) {
        throw new Error("Free calendars include one solo workspace.")
      }
    }

    let bookingSlug = baseSlug
    let suffix = 2

    while (reservedPracticeBookingSlug(bookingSlug) || isPracticeBookingAddressHeld(
      await tx.practiceBookingAddress.findUnique({ where: { slug: bookingSlug }, select: { claimableAt: true } }),
    )) {
      bookingSlug = `${baseSlug}-${suffix}`
      suffix += 1
    }

    // A reusable booking address can still match another practice's internal workspace slug.
    let slug = bookingSlug
    let workspaceSuffix = 2
    while (await tx.practice.findUnique({ where: { slug }, select: { id: true } })) {
      slug = `${bookingSlug}-${workspaceSuffix}`
      workspaceSuffix += 1
    }

    if (profile) await savePracticeSetupProfile(tx, userId, profile)

    return tx.practice.create({
      data: {
        name,
        slug,
        primaryBookingSlug: slug === bookingSlug ? null : bookingSlug,
        createdById: userId,
        bookingPaymentMode,
        independentOwnerId: independentSetup ? userId : undefined,
        bookingPolicy: { create: { enabled: false, publicRosterConfigured: true } },
        memberships: {
          create: {
            userId,
            role: "OWNER",
          },
        },
        serviceTypes: {
          create: {
            name: "Massage Session",
            durationMinutes: 60,
            description: "Default 60-minute appointment.",
            clientVisible: true,
            variants: {
              create: {
                name: "60 minute",
                durationMinutes: 60,
                bufferAfterMinutes: 0,
                clientVisible: true,
                sortOrder: 0,
              },
            },
          },
        },
      },
    })
  })

  if (profile) {
    clearAccountSurfaceDataCache(userId, "profile")
    revalidatePath("/account")
  }
  revalidatePath("/calendar")
  redirect(`/calendar?practice=${practice.id}${independentSetup ? "&setup=complete" : ""}`)
}

export async function createAvailabilityRule(formData: FormData) {
  const userId = await currentUserId()
  await assertCalendarDatabaseReady()
  const practiceId = fieldString(formData, "practiceId")
  const therapistId = fieldString(formData, "therapistId")
  const dayOfWeek = parseDayOfWeek(formData)
  const startMinute = parseTimeToMinute(fieldString(formData, "startTime"))
  const endMinute = parseTimeToMinute(fieldString(formData, "endTime"))

  if (!therapistId || !Number.isInteger(dayOfWeek) || dayOfWeek < 0 || dayOfWeek > 6 || startMinute === null || endMinute === null || endMinute <= startMinute) {
    throw new Error("Use a therapist, weekday, and valid start/end time.")
  }

  await writeTherapistAvailability(practiceId, userId, therapistId, { dayOfWeek }, (tx) => tx.therapistAvailabilityRule.create({
    data: {
      practiceId,
      therapistId,
      dayOfWeek,
      startMinute,
      endMinute,
    },
  }))

  revalidatePath("/calendar")
  revalidatePath("/calendar/availability")
}
