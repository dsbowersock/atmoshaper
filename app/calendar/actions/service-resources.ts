import "server-only"

import type { Prisma } from "@prisma/client"
import { ServiceCatalogSaveError } from "@/lib/service-variant-editor"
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
