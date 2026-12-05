import "server-only"

import type { Prisma } from "@prisma/client"
import { ServiceCatalogSaveError } from "@/lib/service-variant-editor"
import { allocateCalendarResources, configuredRoomMove, namedResourceRequirementsSelect, resourcePoolRequirementsSelect, serviceResourceCandidates, serviceRoomMoveSelect } from "@/lib/calendar-resource-allocation.js"
import { resourceNameKey } from "@/lib/calendar-resource-name"

/** Older editors submitted a name list, which cannot identify same-name resources. */
export function assertCurrentServiceResourceForm(formData: FormData) {
  if (formData.has("resourceNames")) {
    throw new ServiceCatalogSaveError("The required resource editor has changed. Reopen this service before saving.")
  }
}

function values(formData: FormData, field: string) {
  return [...new Set(formData.getAll(field).map((value) => {
    if (typeof value !== "string" || !value.trim()) {
      throw new ServiceCatalogSaveError("Choose valid required resources.")
    }
    return value.trim()
  }))]
}

/** Resolve resource identities inside the authorized service save transaction. */
export async function resolveServiceResources(tx: Prisma.TransactionClient, practiceId: string, formData: FormData) {
  const selected = new Set(values(formData, "requiredResourceId"))
  const removed = values(formData, "removeRequiredResourceId")
  const added = new Set(values(formData, "addRequiredResourceId"))
  const newNames = values(formData, "newRequiredResourceName")
  if (newNames.some((name) => name.length > 120)) {
    throw new ServiceCatalogSaveError("Resource names must be 120 characters or fewer.")
  }

  if (newNames.length) {
    // Serialize normalized-name creation without rewriting legacy collisions or their reservations.
    await tx.$queryRaw`SELECT pg_advisory_xact_lock(8521, hashtext(${practiceId}))::text`
  }

  const chosen = [...new Set([...selected, ...removed, ...added])]
  const resources = chosen.length || newNames.length
    ? await tx.calendarResource.findMany({
      where: { practiceId, ...(newNames.length ? {} : { id: { in: chosen } }) },
      orderBy: [{ createdAt: "asc" }, { id: "asc" }],
      select: { id: true, name: true, active: true },
    })
    : []
  const validIds = new Set(resources.map(({ id }) => id))
  if (chosen.some((id) => !validIds.has(id)) || [...added].some((id) => !selected.has(id))) {
    throw new ServiceCatalogSaveError("Choose resources from this practice.")
  }

  const activeIds = new Set(resources.filter(({ active }) => active).map(({ id }) => id))
  if ([...added].some((id) => !activeIds.has(id))) {
    throw new ServiceCatalogSaveError("Choose active required resources.")
  }

  for (const name of newNames) {
    const key = resourceNameKey(name)
    const matches = resources.filter((resource) => resourceNameKey(resource.name) === key)
    const match = matches.find(({ active }) => active)
    if (!match && matches.length) throw new ServiceCatalogSaveError("A resource with that name is inactive.")
    const resource = match ?? await tx.calendarResource.create({
      data: { practiceId, name },
      select: { id: true, name: true, active: true },
    })
    if (!match) resources.push(resource)
    activeIds.add(resource.id)
    selected.add(resource.id)
    added.add(resource.id)
  }
  return { selected: [...selected], inactiveSelected: [...selected].some((id) => !activeIds.has(id)), removed, added }
}

/**
 * Apply only explicit additions/removals to existing variants so an unrelated
 * edit preserves differing legacy requirements. New variants get the full selection.
 */
export async function saveServiceResources(
  tx: Prisma.TransactionClient,
  savedVariants: { id: string }[],
  existingVariantIds: Set<string>,
  { selected, inactiveSelected, removed, added }: Awaited<ReturnType<typeof resolveServiceResources>>,
) {
  const retainedIds = savedVariants.map(({ id }) => id).filter((id) => existingVariantIds.has(id))
  if (inactiveSelected && retainedIds.length !== savedVariants.length) {
    throw new ServiceCatalogSaveError("A required resource is inactive. Remove it or choose an active resource before adding a variant.")
  }
  if (removed.length && retainedIds.length) {
    await tx.serviceVariantResource.deleteMany({
      where: { serviceVariantId: { in: retainedIds }, resourceId: { in: removed } },
    })
  }

  const data = savedVariants.flatMap(({ id }) => [...(existingVariantIds.has(id) ? added : selected)].map((resourceId) => ({
    serviceVariantId: id,
    resourceId,
  })))
  if (data.length) await tx.serviceVariantResource.createMany({ data, skipDuplicates: true })
}

/** Apply explicit pool changes to saved variants and the full selection to new variants. */
export async function saveServiceResourcePools(
  tx: Prisma.TransactionClient,
  practiceId: string,
  formData: FormData,
  variants: { id: string }[],
  existingVariantIds: Set<string>,
) {
  const added = values(formData, "addRequiredPoolId")
  const removed = values(formData, "removeRequiredPoolId")
  const selected = values(formData, "requiredPoolId")
  const chosen = [...new Set([...selected, ...added, ...removed])]
  if (!chosen.length) return
  if (chosen.length > 30 || added.some((id) => !selected.includes(id) || removed.includes(id))) {
    throw new ServiceCatalogSaveError("Choose valid resource pools.")
  }
  const count = await tx.calendarResourcePool.count({ where: { practiceId, id: { in: chosen } } })
  if (count !== chosen.length) throw new ServiceCatalogSaveError("Choose resource pools from this practice.")

  if (removed.length && existingVariantIds.size) {
    await tx.serviceVariantResourcePool.deleteMany({
      where: { serviceVariantId: { in: [...existingVariantIds] }, poolId: { in: removed } },
    })
  }
  const data = variants.flatMap(({ id }) => (existingVariantIds.has(id) ? added : selected)
    .map((poolId) => ({ serviceVariantId: id, poolId })))
  if (data.length) await tx.serviceVariantResourcePool.createMany({ data, skipDuplicates: true })
}

/** A service can only reserve distinct items. Couples still share one physical room. */
export async function assertServiceResourceRequirements(
  tx: Prisma.TransactionClient, serviceTypeId: string, practiceId: string, couplesBooking: boolean,
) {
  const variants = await tx.serviceVariant.findMany({
    where: { serviceTypeId, active: true },
    select: {
      clientVisible: true, serviceType: { select: { roomMove: serviceRoomMoveSelect } },
      resourceRequirements: namedResourceRequirementsSelect, resourcePoolRequirements: resourcePoolRequirementsSelect,
    },
  })
  for (const variant of variants) {
    const requirements = serviceResourceCandidates(variant, practiceId)
    if (couplesBooking && variant.clientVisible && (requirements.length !== 1 || !requirements[0]?.length)) {
      throw new ServiceCatalogSaveError("Choose one active shared room or room pool for each public couples service variant.")
    }
    if (configuredRoomMove(variant) && !allocateCalendarResources(requirements, () => true)) {
      throw new ServiceCatalogSaveError("Use two different active rooms. Leave any room used for a move out of the additional required resources.")
    }
    if (variant.resourcePoolRequirements.length && !allocateCalendarResources(requirements, () => true)) {
      throw new ServiceCatalogSaveError("Each required resource or pool needs a different active item. Change the service requirements or pool members.")
    }
  }
}
