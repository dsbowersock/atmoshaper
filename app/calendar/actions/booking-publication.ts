"use server"

import { notFound, redirect } from "next/navigation"
import { Prisma } from "@prisma/client"
import { isPublicBookingProvider, normalizeBookingPolicy } from "@/lib/booking-policy"
import { publicServiceCallPhone, publicServiceCanSchedule } from "@/lib/public-service-entry"
import { isServiceProviderEligible } from "@/lib/service-catalog"
import { assertCalendarDatabaseReady } from "@/lib/calendar-readiness"
import { prisma } from "@/lib/prisma"
import { canEnablePublicPracticeDiscovery } from "@/lib/public-practice-discovery"
import { hasPracticeClientScheduling } from "@/lib/practice-scheduling-access"
import { canAccessAppointmentPilotRecord, isAppointmentPilotPractice } from "@/lib/practice-payments/pilot-access"
import {
  normalizePublicBookingSequenceDescriptor,
  publicBookingSequenceOptions,
  PUBLIC_SEQUENCE_PICKER_MAX_OPTIONS,
} from "@/lib/public-booking-sequences"
import { editableBookingSlug, legalPublicBookingPath, mainPracticeBookingSlug, normalizePublicBookingSlug, practitionerPublicName, publicBookingPathForPractice, reservedPracticeBookingSlug } from "@/lib/public-booking-url"
import { isPracticeBookingAddressHeld, lockPracticeSlugAllocation } from "@/lib/practice-booking-address-lock"
import { lockPractitionerCalendar } from "@/lib/practitioner-calendar-lock"
import { assertPracticeTherapist, currentUserId, fieldString } from "./access"
import { revalidateCalendarRoutes } from "./revalidation"

/** All publication mutations use one owner-scoped transaction and stable practice address. */
async function lockOwnedPractice(tx: Prisma.TransactionClient, practiceId: string, userId: string) {
  if (!canAccessAppointmentPilotRecord("owner", userId, practiceId)) notFound()
  const owned = await tx.$queryRaw<{ id: string }[]>`
    SELECT p."id" FROM "Practice" p
    JOIN "PracticeMembership" m ON m."practiceId" = p."id"
    WHERE p."id" = ${practiceId} AND m."userId" = ${userId} AND m."role" = 'OWNER'
    FOR NO KEY UPDATE OF p
    FOR UPDATE OF m
  `
  if (owned.length === 0) notFound()
  const practice = await tx.practice.findUnique({
    where: { id: practiceId, memberships: { some: { userId, role: "OWNER" } } },
    select: {
      id: true,
      slug: true,
      primaryBookingSlug: true,
      publicBookingSlug: true,
      publicBookingStateSlug: true,
      bookingPolicy: { select: { enabled: true, publicRosterConfigured: true, approvalMode: true } },
    },
  })
  if (!practice) notFound()
  return practice
}

/** Read only the current roster members who can appear on the public page. */
async function publicPracticeProviderIds(tx: Prisma.TransactionClient, practiceId: string, rosterConfigured: boolean) {
  const [members, providerPolicies] = await Promise.all([
    tx.practiceMembership.findMany({ where: { practiceId, role: { in: ["OWNER", "THERAPIST"] } }, select: { userId: true } }),
    tx.providerBookingPolicy.findMany({ where: { practiceId }, select: { providerUserId: true, publiclyBookable: true, practitionerSlug: true } }),
  ])
  const policiesByProvider = new Map(providerPolicies.map((row) => [row.providerUserId, row]))
  return members.map(({ userId }) => userId)
    .filter((userId) => isPublicBookingProvider(rosterConfigured, policiesByProvider.get(userId)))
}

function finishPublication(practice: Awaited<ReturnType<typeof lockOwnedPractice>>, status: string) {
  revalidateCalendarRoutes(practice.slug, publicBookingPathForPractice(practice))
  redirect(`/calendar/booking?practice=${encodeURIComponent(practice.id)}&tab=public-page&publication=${status}`)
}

export type BookingIdentityResult = { status: "idle" } | { status: "saved" | "error"; message: string }

/** Changes the customer-facing business name and address on the existing practice. */
export async function savePracticeBookingIdentity(_previous: BookingIdentityResult, formData: FormData): Promise<BookingIdentityResult> {
  const userId = await currentUserId()
  await assertCalendarDatabaseReady()
  const practiceId = fieldString(formData, "practiceId")
  const name = fieldString(formData, "name")
  const slug = fieldString(formData, "bookingSlug")
  if (!name || name.length > 120) return { status: "error", message: "Enter a business name of up to 120 characters." }

  const conflict = "That booking address is in use or still in the 90-day hold after a change."
  try {
    const result = await prisma.$transaction(async (tx) => {
      await lockPracticeSlugAllocation(tx)
      const practice = await lockOwnedPractice(tx, practiceId, userId)
      if (!slug || (slug !== mainPracticeBookingSlug(practice) && !editableBookingSlug(slug))) {
        return { error: "Use 3 to 80 lowercase letters, numbers, and single hyphens for the URL name." }
      }
      if (slug !== mainPracticeBookingSlug(practice) && reservedPracticeBookingSlug(slug)) {
        return { error: "That URL name is reserved. Choose another name." }
      }
      const address = await tx.practiceBookingAddress.findUnique({ where: { slug }, select: { practiceId: true, claimableAt: true } })
      if (address?.practiceId !== practiceId && isPracticeBookingAddressHeld(address)) return { error: conflict }

      const updated = await tx.practice.update({
        where: { id: practiceId },
        data: { name, primaryBookingSlug: slug === practice.slug ? null : slug },
        select: { slug: true, primaryBookingSlug: true },
      })
      return { updated }
    })
    if (result.error !== undefined) return { status: "error", message: result.error }
    revalidateCalendarRoutes(result.updated.slug, legalPublicBookingPath(result.updated))
    return { status: "saved", message: "Practice details saved." }
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") return { status: "error", message: conflict }
    throw error
  }
}

/** Updates one practice membership’s public identity while preserving its booking policy and roster selection. */
export async function savePractitionerBookingIdentity(_previous: BookingIdentityResult, formData: FormData): Promise<BookingIdentityResult> {
  const userId = await currentUserId()
  await assertCalendarDatabaseReady()
  const practiceId = fieldString(formData, "practiceId")
  const providerUserId = fieldString(formData, "providerUserId")
  const displayLabel = fieldString(formData, "name")
  const slug = fieldString(formData, "bookingSlug")
  if (!displayLabel || displayLabel.length > 120) return { status: "error", message: "Enter a public name of up to 120 characters." }

  const conflict = "That URL name is already in use or reserved by another practitioner in this practice."
  try {
    const result = await prisma.$transaction(async (tx) => {
      await lockPractitionerCalendar(tx, [providerUserId])
      const practice = await lockOwnedPractice(tx, practiceId, userId)
      await assertPracticeTherapist(practiceId, providerUserId, tx)
      const where = { practiceId_providerUserId: { practiceId, providerUserId } }
      const existing = await tx.providerBookingPolicy.findUnique({ where, select: { practitionerSlug: true } })
      if ((!slug && existing?.practitionerSlug) || (slug && slug !== existing?.practitionerSlug && !editableBookingSlug(slug))) {
        return { error: "Use 3 to 80 lowercase letters, numbers, and single hyphens for the URL name." }
      }
      const address = slug && await tx.practitionerBookingAddress.findUnique({
        where: { practiceId_slug: { practiceId, slug } }, select: { providerUserId: true },
      })
      if (address && address.providerUserId !== providerUserId) return { error: conflict }

      const identity = { displayLabel, practitionerSlug: slug || null }
      const publiclyBookable = !practice.bookingPolicy?.publicRosterConfigured
      await tx.providerBookingPolicy.upsert({
        where,
        create: { practiceId, providerUserId, publiclyBookable, ...identity },
        update: { ...identity, ...(!existing?.practitionerSlug && !publiclyBookable && { publiclyBookable: false }) },
      })
      await tx.bookingPolicy.updateMany({ where: { practiceId }, data: { updatedAt: new Date() } })
      return { practice }
    })
    if (result.error !== undefined) return { status: "error", message: result.error }
    revalidateCalendarRoutes(result.practice.slug, legalPublicBookingPath(result.practice))
    return { status: "saved", message: "Practitioner details saved." }
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") return { status: "error", message: conflict }
    throw error
  }
}

/** Allocate each address once, even if the owner later removes and relists the provider. */
export async function savePublicBookingRoster(formData: FormData) {
  const userId = await currentUserId()
  await assertCalendarDatabaseReady()
  const practiceId = fieldString(formData, "practiceId")
  const practice = await prisma.$transaction(async (tx) => {
    const practice = await lockOwnedPractice(tx, practiceId, userId)
    const providers = await tx.practiceMembership.findMany({
      where: { practiceId, role: { in: ["OWNER", "THERAPIST"] } },
      select: {
        userId: true,
        user: { select: { name: true, profile: { select: { therapistName: true } } } },
      },
      orderBy: [{ createdAt: "asc" }, { id: "asc" }],
    })
    const requested = new Set(formData.getAll("providerUserIds"))
    const selected = providers.filter((provider) => requested.has(provider.userId))
    if (selected.length !== requested.size) throw new Error("Choose practitioners in this practice.")

    const existing = await tx.providerBookingPolicy.findMany({
      where: { practiceId },
      select: { providerUserId: true, practitionerSlug: true, displayLabel: true },
    })
    const policiesByProvider = new Map(existing.map((policy) => [policy.providerUserId, policy]))
    const addresses = await tx.practitionerBookingAddress.findMany({
      where: { practiceId }, select: { slug: true, providerUserId: true },
    })
    const addressOwnerBySlug = new Map(addresses.map(({ slug, providerUserId }) => [slug, providerUserId]))

    await tx.providerBookingPolicy.updateMany({
      where: { practiceId, providerUserId: { notIn: selected.map((provider) => provider.userId) }, publiclyBookable: true },
      data: { publiclyBookable: false },
    })
    for (const provider of selected) {
      const policy = policiesByProvider.get(provider.userId)
      let practitionerSlug = policy?.practitionerSlug
      if (!practitionerSlug) {
        const base = normalizePublicBookingSlug(practitionerPublicName(policy?.displayLabel, provider.user)).slice(0, 70).replace(/-+$/, "") || "therapist"
        practitionerSlug = base
        for (let suffix = 2; addressOwnerBySlug.has(practitionerSlug) && addressOwnerBySlug.get(practitionerSlug) !== provider.userId; suffix += 1) {
          practitionerSlug = `${base}-${suffix}`
        }
        addressOwnerBySlug.set(practitionerSlug, provider.userId)
      }
      await tx.providerBookingPolicy.upsert({
        where: { practiceId_providerUserId: { practiceId, providerUserId: provider.userId } },
        create: { practiceId, providerUserId: provider.userId, practitionerSlug, publiclyBookable: true },
        update: { practitionerSlug, publiclyBookable: true },
      })
    }

    await tx.bookingPolicy.upsert({
      where: { practiceId },
      create: { practiceId, enabled: false, publicRosterConfigured: true },
      update: { publicRosterConfigured: true, updatedAt: new Date() },
    })
    return practice
  })
  finishPublication(practice, "saved")
}

/** Publish a page with a currently eligible public contact or real Calendar availability. */
export async function setPublicBookingPublication(formData: FormData) {
  const userId = await currentUserId()
  await assertCalendarDatabaseReady()
  const practiceId = fieldString(formData, "practiceId")
  const publish = fieldString(formData, "publish") === "yes"
  if (publish && isAppointmentPilotPractice(practiceId)) notFound()

  const result = await prisma.$transaction(async (tx) => {
    const practice = await lockOwnedPractice(tx, practiceId, userId)
    if (publish) {
      if (!(await hasPracticeClientScheduling(tx, practiceId))) {
        return { practice, status: "scheduling-unavailable" }
      }
      const variants = await tx.serviceVariant.findMany({
        where: {
          active: true,
          clientVisible: true,
          serviceType: { practiceId, active: true, clientVisible: true, bookingRole: "PRIMARY" },
        },
        select: {
          id: true, eligibleProviderIds: true,
          serviceType: { select: { publicEntryAction: true, publicCallPhone: true, eligibleProviderIds: true } },
        },
      })
      if (variants.length === 0) return { practice, status: "needs-service" }
      // Legacy live pages keep their roster fallback. New publications require
      // the owner to save the roster that assigns stable practitioner addresses.
      if (!practice.bookingPolicy?.enabled && !practice.bookingPolicy?.publicRosterConfigured) {
        return { practice, status: "needs-roster" }
      }

      const policy = normalizeBookingPolicy(practice.bookingPolicy)
      const callOffers = variants.filter(({ serviceType }) =>
        serviceType.publicEntryAction === "CALL" && publicServiceCallPhone(serviceType.publicCallPhone))
      // A Call-only page can be published with a valid contact and a current
      // listed practitioner. Call never creates synthetic online availability.
      const callProviders = callOffers.length
        ? await publicPracticeProviderIds(tx, practiceId, policy.publicRosterConfigured) : []
      const canOfferCall = callOffers.some((offer) => callProviders.some((id) =>
        isServiceProviderEligible(id, offer.serviceType.eligibleProviderIds, offer.eligibleProviderIds)))
      if (!canOfferCall) {
        const venues = await tx.practiceFixedLocation.findMany({
          where: { practiceId, published: true }, select: { id: true },
        })
        let hasAvailableTime = false
        for (const fixedLocationId of venues.length ? venues.map(({ id }) => id) : [undefined]) {
          for (const { id, serviceType } of variants) {
            if (!publicServiceCanSchedule(serviceType.publicEntryAction, policy.approvalMode)) continue
            const { options } = await publicBookingSequenceOptions({
              practiceId, fixedLocationId, primaryServiceVariantId: id, requestedPressureLevel: 3,
              viewerUserId: userId, maxOptions: 1, draftPreview: true, publicationCheck: true, db: tx,
            })
            if (options.length > 0) {
              hasAvailableTime = true
              break
            }
          }
          if (hasAvailableTime) break
        }
        if (!hasAvailableTime) return { practice, status: "needs-time" }
      }
    }

    await tx.bookingPolicy.upsert({
      where: { practiceId },
      create: { practiceId, enabled: publish },
      update: { enabled: publish, ...(!publish && { discoveryEnabled: false }) },
    })
    return { practice, status: publish ? "published" : "draft" }
  }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable, timeout: 30_000 })
  finishPublication(result.practice, result.status)
}

/** Save a primary-service action for a live page or a draft with a saved roster. */
export async function savePublicServiceEntryAction(formData: FormData) {
  const userId = await currentUserId()
  await assertCalendarDatabaseReady()
  const practiceId = fieldString(formData, "practiceId")
  const serviceId = fieldString(formData, "serviceId")
  const choice = fieldString(formData, "publicEntryAction")
  if (isAppointmentPilotPractice(practiceId) || !["DEFAULT", "BOOK", "REQUEST", "CALL"].includes(choice)) notFound()

  const result = await prisma.$transaction(async (tx) => {
    const practice = await lockOwnedPractice(tx, practiceId, userId)
    const publicEntryAction = choice === "BOOK" || choice === "REQUEST" || choice === "CALL" ? choice : null
    const publicCallPhone = publicEntryAction === "CALL" ? publicServiceCallPhone(formData.get("publicCallPhone")) : null
    if (publicEntryAction === "CALL" && !publicCallPhone) return { practice, status: "service-action-phone" }
    const policy = normalizeBookingPolicy(practice.bookingPolicy)
    if (publicEntryAction === "REQUEST" && policy.approvalMode !== "MANUAL") return { practice, status: "service-action-approval" }
    if ((!practice.bookingPolicy?.enabled && !policy.publicRosterConfigured)
      || !await hasPracticeClientScheduling(tx, practiceId)) {
      return { practice, status: "service-action-unavailable" }
    }

    const service = await tx.serviceType.findFirst({
      where: { id: serviceId, practiceId },
      select: {
        active: true, clientVisible: true, bookingRole: true, eligibleProviderIds: true,
        variants: { where: { active: true, clientVisible: true }, select: { eligibleProviderIds: true } },
      },
    })
    if (!service) notFound()
    if (publicEntryAction) {
      const providerIds = await publicPracticeProviderIds(tx, practiceId, policy.publicRosterConfigured)
      const eligible = service.active && service.clientVisible && service.bookingRole === "PRIMARY"
        && providerIds.some((id) => service.variants.some((variant) =>
          isServiceProviderEligible(id, service.eligibleProviderIds, variant.eligibleProviderIds)))
      if (!eligible) return { practice, status: "service-action-unavailable" }
    }

    await tx.serviceType.update({ where: { id: serviceId, practiceId }, data: { publicEntryAction, publicCallPhone } })
    // Fence stale availability fallback entries from before this publication change.
    await tx.practice.update({ where: { id: practiceId }, data: { updatedAt: new Date() } })
    return { practice, status: "service-action-saved" }
  }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable })
  finishPublication(result.practice, result.status)
}

/** Discovery is a separate owner opt-in and is cleared when the booking page returns to draft. */
export async function setPublicPracticeDiscovery(formData: FormData) {
  const userId = await currentUserId()
  await assertCalendarDatabaseReady()
  const practiceId = fieldString(formData, "practiceId")
  const choice = fieldString(formData, "discover")
  if (choice !== "yes" && choice !== "no") notFound()
  const enabled = choice === "yes"

  const result = await prisma.$transaction(async (tx) => {
    const practice = await lockOwnedPractice(tx, practiceId, userId)
    if (enabled && !await canEnablePublicPracticeDiscovery(tx, practiceId)) {
      return { practice, status: "discovery-unavailable" }
    }
    await tx.bookingPolicy.updateMany({ where: { practiceId }, data: { discoveryEnabled: enabled } })
    return { practice, status: enabled ? "discovery-enabled" : "discovery-disabled" }
  }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable })
  finishPublication(result.practice, result.status)
}

/** Draft availability is only returned to a current owner of the exact practice. */
export async function previewBookingSequenceOptions(practiceId: string, selection: unknown) {
  const userId = await currentUserId()
  if (!canAccessAppointmentPilotRecord("owner", userId, practiceId)) notFound()
  await assertCalendarDatabaseReady()
  const descriptor = normalizePublicBookingSequenceDescriptor(selection)
  return prisma.$transaction(async (tx) => {
    const owner = await tx.practiceMembership.findFirst({
      where: { practiceId, userId, role: "OWNER" },
      select: { id: true },
    })
    if (!owner) notFound()
    const { options } = await publicBookingSequenceOptions({
      practiceId,
      ...descriptor,
      viewerUserId: userId,
      maxOptions: PUBLIC_SEQUENCE_PICKER_MAX_OPTIONS,
      draftPreview: true,
      eligibilityPreview: true,
      db: tx,
    })
    return options
  }, { isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead })
}
