// @ts-check

/** Shared catalog projection for preview, locked allocation, and availability cache invalidation. */
export const resourcePoolRequirementsSelect = /** @type {const} */ ({
  select: {
    poolId: true,
    pool: { select: {
      practiceId: true,
      updatedAt: true,
      members: {
        orderBy: { resourceId: "asc" },
        select: { resourceId: true, resource: { select: { practiceId: true, active: true, updatedAt: true } } },
      },
    } },
  },
  orderBy: { poolId: "asc" },
})

export const namedResourceRequirementsSelect = /** @type {const} */ ({
  select: { resourceId: true, resource: { select: { practiceId: true, active: true, updatedAt: true } } },
  orderBy: { resourceId: "asc" },
})

/**
 * Each named item is a singleton requirement. Each pool supplies a separate
 * item; only active resources from this practice can satisfy it.
 * @param {{ resourceRequirements?: ResourceMember[], resourcePoolRequirements?: PoolRequirement[] }} variant
 * @param {string} practiceId
 * @returns {string[][]}
 */
export function serviceResourceRequirements(variant, practiceId) {
  /** @param {ResourceMember} member */
  const usable = ({ resourceId, resource }) =>
    resourceId && resource?.active !== false && (!resource?.practiceId || resource.practiceId === practiceId)
  return [
    ...(variant.resourceRequirements ?? []).map((member) => usable(member) ? [member.resourceId] : []),
    ...(variant.resourcePoolRequirements ?? []).map(({ pool }) => pool.practiceId === practiceId
      ? [...new Set(pool.members.filter(usable).map(({ resourceId }) => resourceId))].sort() : []),
  ]
}

/** @typedef {{ resourceId: string, resource?: { practiceId?: string, active?: boolean | null } | null }} ResourceMember */
/** @typedef {{ poolId: string, pool: { practiceId: string, members: ResourceMember[] } }} PoolRequirement */

/**
 * Find a complete assignment, moving a previous flexible choice when necessary.
 * A named item and a pool, or two overlapping pools, cannot use the same item.
 * @param {ReadonlyArray<readonly string[]>} requirements
 * @param {(resourceId: string) => boolean} available
 * @param {readonly string[]} [heldIds] Required actual identities for an exact timed offer.
 * @returns {string[] | null}
 */
export function allocateCalendarResources(requirements, available, heldIds) {
  if (heldIds && (heldIds.length !== requirements.length || new Set(heldIds).size !== heldIds.length)) return null
  const held = heldIds && new Set(heldIds)
  const candidates = requirements.map((members) => members.filter((id) => (!held || held.has(id)) && available(id)))
  /** @type {Map<string, number>} */
  const assigned = new Map()

  /** @param {number} index @param {Set<string>} visited @returns {boolean} */
  function assign(index, visited) {
    for (const id of candidates[index]) {
      if (visited.has(id)) continue
      visited.add(id)
      const current = assigned.get(id)
      if (current === undefined || assign(current, visited)) {
        assigned.set(id, index)
        return true
      }
    }
    return false
  }

  return candidates.every((_, index) => assign(index, new Set())) ? [...assigned.keys()].sort() : null
}
