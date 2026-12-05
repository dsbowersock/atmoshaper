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
    resourceId && resource?.active === true && (!resource?.practiceId || resource.practiceId === practiceId)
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
  return matchCalendarResources(requirements, available, heldIds)?.sort() ?? null
}

/**
 * @param {ReadonlyArray<readonly string[]>} requirements
 * @param {(resourceId: string, index: number) => boolean} available
 * @param {readonly string[]} [heldIds]
 * @returns {string[] | null} The resource ID for each requirement, in requirement order.
 */
function matchCalendarResources(requirements, available, heldIds) {
  if (heldIds && (heldIds.length !== requirements.length || new Set(heldIds).size !== heldIds.length)) return null
  const held = heldIds && new Set(heldIds)
  const candidates = requirements.map((members, index) => members.filter((id) => (!held || held.has(id)) && available(id, index)))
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

  if (!candidates.every((_, index) => assign(index, new Set()))) return null
  const result = new Array(requirements.length)
  for (const [id, index] of assigned) result[index] = id
  return result
}

const roomResourceSelect = /** @type {const} */ ({ id: true, practiceId: true, active: true, updatedAt: true })
const roomPoolSelect = resourcePoolRequirementsSelect.select.pool.select

/** Include both phase choices in scheduling reads and the availability cache signature. */
export const serviceRoomMoveSelect = /** @type {const} */ ({
  select: {
    minutesAfterStart: true, retainFirstRoom: true,
    firstRoom: { select: roomResourceSelect }, secondRoom: { select: roomResourceSelect },
    firstPool: { select: roomPoolSelect }, secondPool: { select: roomPoolSelect },
  },
})

/** @typedef {{ resourceId: string; startsAt: Date; endsAt: Date }} ResourceBookingWindow */
/** @typedef {{ candidates: string[]; startsAt: Date; endsAt: Date }} ResourceWindowRequirement */
/** @typedef {{ firstRoom?: Room, secondRoom?: Room, firstPool?: Pool, secondPool?: Pool, minutesAfterStart: number, retainFirstRoom: boolean }} RoomMove */
/** @typedef {{ id: string, practiceId: string, active: boolean } | null} Room */
/** @typedef {PoolRequirement["pool"] | null} Pool */
/** @typedef {Parameters<typeof serviceResourceRequirements>[0] & { roomMove?: RoomMove | null, serviceType?: { roomMove?: RoomMove | null } }} ResourceCatalog */

/** @param {ResourceCatalog} variant */
export function configuredRoomMove(variant) {
  return variant.serviceType?.roomMove ?? variant.roomMove
}

/**
 * @param {ResourceCatalog} variant
 * @param {string} practiceId
 */
export function serviceResourceCandidates(variant, practiceId) {
  const alwaysRequired = serviceResourceRequirements(variant, practiceId)
  const move = configuredRoomMove(variant)
  return move ? [...alwaysRequired, roomCandidates(move.firstRoom, move.firstPool, practiceId),
    roomCandidates(move.secondRoom, move.secondPool, practiceId)] : alwaysRequired
}

/**
 * The first room covers prep. The second room covers any passive processing and
 * cleanup. Keeping the first room holds it through the end of the reservation.
 * Additional named resources and equipment pools use the full occupied time.
 * @param {ResourceCatalog} variant
 * @param {string} practiceId
 * @param {{ startsAt: Date; endsAt: Date; clientStartsAt: Date }} interval
 * @returns {ResourceWindowRequirement[]}
 */
export function serviceResourceWindowRequirements(variant, practiceId, { startsAt, endsAt, clientStartsAt }) {
  const candidates = serviceResourceCandidates(variant, practiceId)
  const move = configuredRoomMove(variant)
  if (!move) return candidates.map((candidates) => ({ candidates, startsAt, endsAt }))

  const transition = new Date(+clientStartsAt + move.minutesAfterStart * 60_000)
  if (!(startsAt < transition && transition < endsAt)) return [{ candidates: [], startsAt, endsAt }]
  return [
    ...candidates.slice(0, -2).map((candidates) => ({ candidates, startsAt, endsAt })),
    { candidates: candidates.at(-2) ?? [], startsAt, endsAt: move.retainFirstRoom ? endsAt : transition },
    { candidates: candidates.at(-1) ?? [], startsAt: transition, endsAt },
  ]
}

/** @param {Room | undefined} room @param {Pool | undefined} pool @param {string} practiceId */
function roomCandidates(room, pool, practiceId) {
  return serviceResourceRequirements({
    ...(room ? { resourceRequirements: [{ resourceId: room.id, resource: room }] } : {}),
    ...(pool ? { resourcePoolRequirements: [{ poolId: "", pool }] } : {}),
  }, practiceId)[0] ?? []
}

/**
 * Match each requirement to its actual window, including a distinct item for
 * each phase even when their half-open intervals touch. Exact claims can only
 * use assignments whose identities and actual intervals match the held plan.
 * @param {ResourceWindowRequirement[]} requirements
 * @param {(window: ResourceBookingWindow) => boolean} available
 * @param {readonly string[]} [heldIds]
 * @param {ResourceBookingWindow[]} [heldWindows]
 * @returns {ResourceBookingWindow[] | null}
 */
export function allocateCalendarResourceWindows(requirements, available, heldIds, heldWindows) {
  const ids = matchCalendarResources(requirements.map(({ candidates }) => candidates), (resourceId, index) => {
    const { startsAt, endsAt } = requirements[index]
    return (!heldWindows || heldWindows.some((held) =>
      held.resourceId === resourceId && +held.startsAt === +startsAt && +held.endsAt === +endsAt))
      && available({ resourceId, startsAt, endsAt })
  }, heldIds)
  if (!ids) return null
  return ids.map((resourceId, index) => {
    const { startsAt, endsAt } = requirements[index]
    return { resourceId, startsAt, endsAt }
  }).sort((a, b) => a.resourceId < b.resourceId ? -1 : Number(a.resourceId > b.resourceId))
}

/**
 * Jointly allocate simultaneous appointments, preserving the distinct-item
 * requirement within each appointment. Different appointments can use the
 * same resource when their actual half-open windows are disjoint.
 * @param {ResourceWindowRequirement[][]} groups
 * @param {(window: ResourceBookingWindow) => boolean} available
 * @returns {ResourceBookingWindow[][] | null}
 */
export function allocateConcurrentResourceWindows(groups, available) {
  const requests = groups.flatMap((requirements, group) =>
    requirements.map(({ candidates, startsAt, endsAt }) => ({
      group, startsAt, endsAt, candidates: candidates.map((resourceId) => ({ resourceId, startsAt, endsAt })).filter(available),
    })))
    .sort((a, b) => a.candidates.length - b.candidates.length)
  /** @type {Array<Array<ResourceBookingWindow>>} */
  const result = groups.map(() => [])
  const latestStart = Math.max(...requests.map(({ startsAt }) => +startsAt))
  const earliestEnd = Math.min(...requests.map(({ endsAt }) => +endsAt))
  if (latestStart < earliestEnd) {
    // All windows overlap, so a plain distinct-item match is sufficient.
    const ids = matchCalendarResources(requests.map(({ candidates }) => candidates.map(({ resourceId }) => resourceId)), () => true)
    if (!ids) return null
    requests.forEach(({ group, startsAt, endsAt }, i) => result[group].push({ resourceId: ids[i], startsAt, endsAt }))
    return result.map((windows) => windows.sort((a, b) => a.resourceId.localeCompare(b.resourceId)))
  }

  // A fully occupied instant with too few distinct items makes the entire
  // itinerary impossible. Eliminate these cases before trying phased reuse.
  for (const { startsAt } of requests) {
    const active = requests.filter((request) => request.startsAt <= startsAt && request.endsAt > startsAt)
    if (!matchCalendarResources(active.map(({ candidates }) => candidates.map(({ resourceId }) => resourceId)), () => true)) return null
  }

  /** @type {Map<string, Array<ResourceBookingWindow & { group: number }>>} */
  const used = new Map()
  /** @param {number} index @returns {boolean} */
  function assign(index) {
    const request = requests[index]
    if (!request) return true
    const { group } = request
    for (const window of request.candidates) {
      const { resourceId, startsAt, endsAt } = window
      const blocks = used.get(resourceId) ?? []
      if (blocks.some((block) => block.group === group || (block.startsAt < endsAt && block.endsAt > startsAt))) continue
      if (!used.has(resourceId)) used.set(resourceId, blocks)
      blocks.push({ ...window, group })
      result[group].push(window)
      if (assign(index + 1)) return true
      result[group].pop()
      blocks.pop()
    }
    return false
  }

  return assign(0) ? result.map((windows) => windows.sort((a, b) => a.resourceId.localeCompare(b.resourceId))) : null
}

/**
 * Legacy timed reservations stored the same full interval for every resource.
 * Phased reservations retain the provider interval separately from these rooms.
 * @param {{ resourceIds: string[]; startsAt: Date; endsAt: Date; resourceWindows?: unknown }} reservation
 * @returns {ResourceBookingWindow[]}
 */
export function timedResourceWindows({ resourceIds, startsAt, endsAt, resourceWindows }) {
  if (Array.isArray(resourceWindows) && resourceWindows.length === resourceIds.length) {
    const windows = resourceWindows.map((item) => ({
      resourceId: item?.resourceId, startsAt: new Date(item?.startsAt), endsAt: new Date(item?.endsAt),
    }))
    if (windows.every((window, index) => window.resourceId === resourceIds[index]
      && startsAt <= window.startsAt && window.startsAt < window.endsAt && window.endsAt <= endsAt)) return windows
  }
  return resourceIds.map((resourceId) => ({ resourceId, startsAt, endsAt }))
}
