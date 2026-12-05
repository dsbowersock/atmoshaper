import "server-only"

import { revalidatePath } from "next/cache"
import { redirect } from "next/navigation"
import { Prisma } from "@prisma/client"
import { assertCalendarDatabaseReady } from "@/lib/calendar-readiness"
import { FEATURE_KEYS, getUserEntitlementState } from "@/lib/membership"
import { prisma } from "@/lib/prisma"
import { readServiceVariantSubmission, ServiceCatalogSaveError } from "@/lib/service-variant-editor"
import {
  FREE_CALENDAR_LIMITS,
  sanitizeServiceClinicalTemplatePayload,
  sanitizeServicePolicyPayload,
} from "@/lib/service-catalog"
import {
  STAFF_ROLES,
  assertPracticeAccess,
  currentUserId,
  lockCalendarOperatorAccess,
  fieldBoolean,
  fieldString,
} from "./access"
import {
  serviceBookingRole,
  serviceCountsTowardCapacity,
} from "./service-catalog"
import { saveServiceRoomMove } from "./service-room-moves"
import { resolveServiceCategory } from "./service-categories"
import { assertCurrentServiceResourceForm, assertServiceResourceRequirements, resolveServiceResources, saveServiceResourcePools, saveServiceResources } from "./service-resources"

function parseBodyRegions(formData: FormData) {
  return fieldString(formData, "bodyRegions")
    .split(",")
    .map((region) => region.trim())
    .filter(Boolean)
    .slice(0, 20)
}

function parseProviderEligibility(formData: FormData) {
  const checked = formData.getAll("eligibleProviderIds")
    .map((value) => (typeof value === "string" ? value.trim() : ""))
    .filter(Boolean)
  if (checked.length > 0) {
    return checked.slice(0, 50)
  }

  return fieldString(formData, "eligibleProviderIds")
    .split(",")
    .map((providerId) => providerId.trim())
    .filter(Boolean)
    .slice(0, 50)
}

function parseTemplateRefs(value: string) {
  return value
    .split(",")
    .map((entry) => entry.trim())
    .filter(Boolean)
    .slice(0, 20)
    .map((label) => ({ id: label.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || label, label }))
}

function parsePromptList(value: string) {
  return value
    .split("\n")
    .map((prompt) => prompt.trim())
    .filter(Boolean)
    .slice(0, 20)
}

/** Rejects incomplete or oversized submissions before any service or variant writes. */
function parseServiceVariants(formData: FormData) {
  const { variants, errors } = readServiceVariantSubmission(formData)
  if (!variants.length) {
    throw new ServiceCatalogSaveError(Object.values(errors)[0] ?? "Add at least one service variant.")
  }
  return variants
}

/** Only current practitioners can be added to an offer. A saved restriction can be retained or removed after departure. */
async function assertOfferProviders(
  tx: Prisma.TransactionClient,
  practiceId: string,
  variants: ReturnType<typeof parseServiceVariants>,
  existingVariants: { id: string; eligibleProviderIds: string[] }[] = [],
) {
  const previous = new Map(existingVariants.map(({ id, eligibleProviderIds }) => [id, eligibleProviderIds]))
  const newIds = [...new Set(variants.flatMap(({ id, eligibleProviderIds }) =>
    eligibleProviderIds.filter((providerId) => !id || !previous.get(id)?.includes(providerId))))]
  if (!newIds.length) return
  const current = await tx.practiceMembership.count({
    where: { practiceId, role: { in: ["OWNER", "THERAPIST"] }, userId: { in: newIds } },
  })
  if (current !== newIds.length) throw new ServiceCatalogSaveError("Choose variant providers in this practice.")
}

/**
 * Enforces the free calendar catalog limits before service writes.
 * Paid scheduling access bypasses these caps through feature-key entitlements,
 * not displayed plan names.
 */
async function assertServiceCatalogLimits({
  practiceId,
  userId,
  resultingActive,
  updatingServiceId,
}: {
  practiceId: string
  userId: string
  resultingActive: boolean
  updatingServiceId?: string
}) {
  const entitlements = await getUserEntitlementState(prisma, userId)
  if (entitlements.hasFeature(FEATURE_KEYS.calendarFullScheduling)) return

  if (resultingActive) {
    const activeServiceCount = await prisma.serviceType.count({
      where: {
        practiceId,
        active: true,
        ...(updatingServiceId ? { id: { not: updatingServiceId } } : {}),
      },
    })
    if (activeServiceCount >= FREE_CALENDAR_LIMITS.activeServices) {
      throw new ServiceCatalogSaveError("Free calendars can keep up to three active services.")
    }
  }
}

export async function createService(formData: FormData) {
  const userId = await currentUserId()
  await assertCalendarDatabaseReady()
  const practiceId = fieldString(formData, "practiceId")
  const name = fieldString(formData, "name")
  const description = fieldString(formData, "description")
  const bookingRole = serviceBookingRole(formData)
  const couplesBooking = bookingRole === "PRIMARY" && fieldBoolean(formData, "couplesBooking")
  const classEligible = fieldBoolean(formData, "classEligible")
  const countsTowardMassageCapacity = serviceCountsTowardCapacity(formData, bookingRole)
  const color = fieldString(formData, "color")
  assertCurrentServiceResourceForm(formData)
  const variants = parseServiceVariants(formData)
  const resultingActive = !fieldBoolean(formData, "inactive")
  const clinicalFields = sanitizeServiceClinicalTemplatePayload({
    modality: fieldString(formData, "modality"),
    bodyRegionFocus: parseBodyRegions(formData),
    documentationTemplateRefs: parseTemplateRefs(fieldString(formData, "documentationTemplateRefs")),
    intakeTemplateRefs: parseTemplateRefs(fieldString(formData, "intakeTemplateRefs")),
    contraindicationPrompts: parsePromptList(fieldString(formData, "contraindicationPrompts")),
  })
  const policyFields = sanitizeServicePolicyPayload({
    supplies: fieldString(formData, "supplies"),
    prepNotes: fieldString(formData, "prepNotes"),
    intakeRequirements: fieldString(formData, "intakeRequirements"),
    contraindicationNotice: fieldString(formData, "contraindicationNotice"),
    cancellationPolicy: fieldString(formData, "cancellationPolicy"),
    noShowPolicy: fieldString(formData, "noShowPolicy"),
    depositPolicy: fieldString(formData, "depositPolicy"),
    taxPolicy: fieldString(formData, "taxPolicy"),
    packagePolicy: fieldString(formData, "packagePolicy"),
  })

  await assertPracticeAccess(practiceId, userId, STAFF_ROLES)
  await assertServiceCatalogLimits({ practiceId, userId, resultingActive })

  if (!name) {
    throw new ServiceCatalogSaveError("Service name is required.")
  }

  const service = await prisma.$transaction(async (tx) => {
    await lockCalendarOperatorAccess(tx, practiceId, userId, STAFF_ROLES)
    const resources = await resolveServiceResources(tx, practiceId, formData)
    const category = await resolveServiceCategory(tx, practiceId, formData)
    await assertOfferProviders(tx, practiceId, variants)
    const createdService = await tx.serviceType.create({
      data: {
        practiceId,
        name,
        description: description || null,
        ...category,
        color: color || null,
        durationMinutes: variants[0].durationMinutes,
        bufferMinutes: variants[0].bufferAfterMinutes,
        clientVisible: fieldBoolean(formData, "clientVisible"),
        bookingRole,
        countsTowardMassageCapacity,
        classEligible,
        couplesBooking,
        supplies: String(policyFields.supplies ?? "") || null,
        prepNotes: String(policyFields.prepNotes ?? "") || null,
        intakeRequirements: String(policyFields.intakeRequirements ?? "") || null,
        contraindicationNotice: String(policyFields.contraindicationNotice ?? "") || null,
        modality: String(clinicalFields.modality ?? "") || null,
        bodyRegions: Array.isArray(clinicalFields.bodyRegionFocus) ? clinicalFields.bodyRegionFocus.map(String) : [],
        eligibleProviderIds: parseProviderEligibility(formData),
        documentationTemplateRefs: (clinicalFields.documentationTemplateRefs ?? []) as Prisma.InputJsonValue,
        intakeTemplateRefs: (clinicalFields.intakeTemplateRefs ?? []) as Prisma.InputJsonValue,
        contraindicationPrompts: (clinicalFields.contraindicationPrompts ?? []) as Prisma.InputJsonValue,
        cancellationPolicy: String(policyFields.cancellationPolicy ?? "") || null,
        noShowPolicy: String(policyFields.noShowPolicy ?? "") || null,
        depositPolicy: String(policyFields.depositPolicy ?? "") || null,
        taxPolicy: String(policyFields.taxPolicy ?? "") || null,
        packagePolicy: String(policyFields.packagePolicy ?? "") || null,
        active: resultingActive,
        variants: {
          create: variants.map((variant) => ({
            name: variant.name,
            durationMinutes: variant.durationMinutes,
            processingMinutes: variant.processingMinutes,
            bufferBeforeMinutes: variant.bufferBeforeMinutes,
            bufferAfterMinutes: variant.bufferAfterMinutes,
            priceCents: variant.priceCents,
            currency: variant.currency,
            active: variant.active,
            clientVisible: variant.clientVisible,
            eligibleProviderIds: variant.eligibleProviderIds,
            sortOrder: variant.sortOrder,
          })),
        },
      },
      include: { variants: true },
    })

    await saveServiceResources(tx, createdService.variants, new Set(), resources)
    await saveServiceResourcePools(tx, practiceId, formData, createdService.variants, new Set())
    await saveServiceRoomMove(tx, practiceId, createdService.id, formData, variants, { classEligible, couplesBooking })
    await assertServiceResourceRequirements(tx, createdService.id, practiceId, couplesBooking)
    // Public availability uses the practice revision to fence stale fallback during an outage.
    await tx.practice.update({ where: { id: practiceId }, data: { updatedAt: new Date() } })

    return createdService
  })

  revalidatePath("/calendar")
  revalidatePath("/calendar/services")
  redirect(`/calendar/services/${service.id}?practice=${encodeURIComponent(practiceId)}`)
}

export async function updateService(formData: FormData) {
  const userId = await currentUserId()
  await assertCalendarDatabaseReady()
  const practiceId = fieldString(formData, "practiceId")
  const serviceId = fieldString(formData, "serviceId")
  const name = fieldString(formData, "name")
  const description = fieldString(formData, "description")
  const bookingRole = serviceBookingRole(formData)
  const couplesBooking = bookingRole === "PRIMARY" && fieldBoolean(formData, "couplesBooking")
  const classEligible = fieldBoolean(formData, "classEligible")
  const countsTowardMassageCapacity = serviceCountsTowardCapacity(formData, bookingRole)
  const color = fieldString(formData, "color")
  assertCurrentServiceResourceForm(formData)
  const variants = parseServiceVariants(formData)
  const resultingActive = !fieldBoolean(formData, "inactive")
  const clinicalFields = sanitizeServiceClinicalTemplatePayload({
    modality: fieldString(formData, "modality"),
    bodyRegionFocus: parseBodyRegions(formData),
    documentationTemplateRefs: parseTemplateRefs(fieldString(formData, "documentationTemplateRefs")),
    intakeTemplateRefs: parseTemplateRefs(fieldString(formData, "intakeTemplateRefs")),
    contraindicationPrompts: parsePromptList(fieldString(formData, "contraindicationPrompts")),
  })
  const policyFields = sanitizeServicePolicyPayload({
    supplies: fieldString(formData, "supplies"),
    prepNotes: fieldString(formData, "prepNotes"),
    intakeRequirements: fieldString(formData, "intakeRequirements"),
    contraindicationNotice: fieldString(formData, "contraindicationNotice"),
    cancellationPolicy: fieldString(formData, "cancellationPolicy"),
    noShowPolicy: fieldString(formData, "noShowPolicy"),
    depositPolicy: fieldString(formData, "depositPolicy"),
    taxPolicy: fieldString(formData, "taxPolicy"),
    packagePolicy: fieldString(formData, "packagePolicy"),
  })

  await assertPracticeAccess(practiceId, userId, STAFF_ROLES)

  if (!serviceId) {
    throw new ServiceCatalogSaveError("Choose a valid service.")
  }
  if (!name) {
    throw new ServiceCatalogSaveError("Service name is required.")
  }
  await assertServiceCatalogLimits({
    practiceId,
    userId,
    resultingActive,
    updatingServiceId: serviceId,
  })

  const existingService = await prisma.serviceType.findFirst({
    where: { id: serviceId, practiceId },
    select: { id: true },
  })

  if (!existingService) {
    throw new ServiceCatalogSaveError("Choose a valid service.")
  }

  await prisma.$transaction(async (tx) => {
    await lockCalendarOperatorAccess(tx, practiceId, userId, STAFF_ROLES)
    const resources = await resolveServiceResources(tx, practiceId, formData)
    const category = await resolveServiceCategory(tx, practiceId, formData)
    const version = fieldString(formData, "roomMoveEditorVersion")
    // Lock the service before testing its editor version so overlapping saves cannot lose a room move.
    await tx.$queryRaw`SELECT id FROM "ServiceType" WHERE id = ${serviceId} AND "practiceId" = ${practiceId} FOR UPDATE`
    const current = await tx.serviceType.findFirst({
      where: { id: serviceId, practiceId }, select: { updatedAt: true, roomMove: { select: { serviceTypeId: true } } },
    })
    if (!current || (version ? current.updatedAt.toISOString() !== version : current.roomMove)) {
      throw new ServiceCatalogSaveError("The service changed. Reopen it before saving the room move.")
    }
    if (current.roomMove && !fieldString(formData, "roomMoveMode")) {
      throw new ServiceCatalogSaveError("Reopen the service to review its room move before saving.")
    }
    await tx.serviceType.update({
      where: { id: serviceId },
      data: {
        name,
        description: description || null,
        ...category,
        color: color || null,
        durationMinutes: variants[0].durationMinutes,
        bufferMinutes: variants[0].bufferAfterMinutes,
        clientVisible: fieldBoolean(formData, "clientVisible"),
        bookingRole,
        countsTowardMassageCapacity,
        classEligible,
        couplesBooking,
        supplies: String(policyFields.supplies ?? "") || null,
        prepNotes: String(policyFields.prepNotes ?? "") || null,
        intakeRequirements: String(policyFields.intakeRequirements ?? "") || null,
        contraindicationNotice: String(policyFields.contraindicationNotice ?? "") || null,
        modality: String(clinicalFields.modality ?? "") || null,
        bodyRegions: Array.isArray(clinicalFields.bodyRegionFocus) ? clinicalFields.bodyRegionFocus.map(String) : [],
        eligibleProviderIds: parseProviderEligibility(formData),
        documentationTemplateRefs: (clinicalFields.documentationTemplateRefs ?? []) as Prisma.InputJsonValue,
        intakeTemplateRefs: (clinicalFields.intakeTemplateRefs ?? []) as Prisma.InputJsonValue,
        contraindicationPrompts: (clinicalFields.contraindicationPrompts ?? []) as Prisma.InputJsonValue,
        cancellationPolicy: String(policyFields.cancellationPolicy ?? "") || null,
        noShowPolicy: String(policyFields.noShowPolicy ?? "") || null,
        depositPolicy: String(policyFields.depositPolicy ?? "") || null,
        taxPolicy: String(policyFields.taxPolicy ?? "") || null,
        packagePolicy: String(policyFields.packagePolicy ?? "") || null,
        active: resultingActive,
      },
    })

    // The service update locks the parent before checking that this editor still has
    // the complete set of saved variants. Keep their identities and historical references.
    const existingVariants = await tx.serviceVariant.findMany({
      where: { serviceTypeId: serviceId },
      select: { id: true, eligibleProviderIds: true },
    })
    const submittedIds = new Set(variants.flatMap((variant) => variant.id ? [variant.id] : []))
    if (existingVariants.length !== submittedIds.size || existingVariants.some(({ id }) => !submittedIds.has(id))) {
      throw new ServiceCatalogSaveError("Saved variants have changed. Reopen this service before saving.")
    }

    await assertOfferProviders(tx, practiceId, variants, existingVariants)
    const savedVariants = []
    for (const variant of variants) {
      if (variant.id) {
        savedVariants.push(await tx.serviceVariant.update({
          where: { id: variant.id },
          data: {
            name: variant.name,
            durationMinutes: variant.durationMinutes,
            processingMinutes: variant.processingMinutes,
            bufferBeforeMinutes: variant.bufferBeforeMinutes,
            bufferAfterMinutes: variant.bufferAfterMinutes,
            priceCents: variant.priceCents,
            currency: variant.currency,
            active: variant.active,
            clientVisible: variant.clientVisible,
            eligibleProviderIds: variant.eligibleProviderIds,
            sortOrder: variant.sortOrder,
          },
        }))
      } else {
        savedVariants.push(await tx.serviceVariant.create({
          data: {
            serviceTypeId: serviceId,
            name: variant.name,
            durationMinutes: variant.durationMinutes,
            processingMinutes: variant.processingMinutes,
            bufferBeforeMinutes: variant.bufferBeforeMinutes,
            bufferAfterMinutes: variant.bufferAfterMinutes,
            priceCents: variant.priceCents,
            currency: variant.currency,
            active: variant.active,
            clientVisible: variant.clientVisible,
            eligibleProviderIds: variant.eligibleProviderIds,
            sortOrder: variant.sortOrder,
          },
        }))
      }
    }

    const existingVariantIds = new Set(variants.flatMap(({ id }) => id ? [id] : []))
    await saveServiceResources(tx, savedVariants, existingVariantIds, resources)
    await saveServiceResourcePools(tx, practiceId, formData, savedVariants, submittedIds)
    await saveServiceRoomMove(tx, practiceId, serviceId, formData, variants, { classEligible, couplesBooking })
    await assertServiceResourceRequirements(tx, serviceId, practiceId, couplesBooking)
    await tx.practice.update({ where: { id: practiceId }, data: { updatedAt: new Date() } })
  })

  revalidatePath("/calendar")
  revalidatePath("/calendar/services")
  revalidatePath(`/calendar/services/${serviceId}`)
  redirect(`/calendar/services/${serviceId}?practice=${encodeURIComponent(practiceId)}`)
}
