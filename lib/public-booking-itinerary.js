/**
 * @typedef {{
 *   serviceVariantId: string, providerId: string, serviceName: string, serviceVariantName: string,
 *   startsAt: Date, endsAt: Date, occupiedStartsAt: Date, occupiedEndsAt: Date,
 *   priceCents: number | null, currency: string | null, massageCapacityMinutes: number,
 *   resourceBookings: import("./calendar-resource-allocation.js").ResourceBookingWindow[],
 * }} RetainedItineraryItem
 *
 * @typedef {{ excludeEventIds: string[], retained: RetainedItineraryItem[] }} ItinerarySchedulingChange
 */

const minutes = (start, end) => (+end - +start) / 60_000

/** Present an accepted service to the shared solver without repricing or relabeling it from the catalog. */
export function retainedItineraryVariant(/** @type {RetainedItineraryItem} */ item) {
  return {
    id: item.serviceVariantId,
    name: item.serviceVariantName,
    priceCents: item.priceCents,
    currency: item.currency,
    durationMinutes: minutes(item.startsAt, item.endsAt),
    processingMinutes: 0,
    bufferBeforeMinutes: minutes(item.occupiedStartsAt, item.startsAt),
    bufferAfterMinutes: minutes(item.endsAt, item.occupiedEndsAt),
    serviceType: {
      name: item.serviceName,
      bookingRole: "PRIMARY",
      eligibleProviderIds: [item.providerId],
      countsTowardMassageCapacity: item.massageCapacityMinutes > 0,
    },
  }
}

/** Keep each actual resource and its relative phase, even if pool membership has since changed. */
export function retainedItineraryRequirements(/** @type {RetainedItineraryItem} */ item, startsAt, activeIds) {
  const offset = +startsAt - +item.occupiedStartsAt
  return item.resourceBookings.map((window) => ({
    candidates: activeIds.has(window.resourceId) ? [window.resourceId] : [],
    startsAt: new Date(+window.startsAt + offset),
    endsAt: new Date(+window.endsAt + offset),
  }))
}
