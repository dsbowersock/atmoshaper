// @ts-check

// #285 baseline: these stations had median render allocations >=128 MiB or
// sampled browser RSS >=2 GiB. Do not run two live schedules during handoff.
const HEAVY_STATIONS = new Set([
  "animalia-chordata", "pulse-code-modulation", "stream-of-consciousness", "stratospheric",
  "soundtrack", "western-medicine", "substrate", "a-viable-system", "agua-ravine",
  "documentary-films", "townsend", "moment", "lullaby", "ritual", "expand-collapse", "bhairav",
].map((id) => `generative-fm-${id}`))

/**
 * A device without affirmative memory and CPU capacity information uses the
 * exclusive schedule path. Preparation still benefits from the #286 leases.
 * @param {{ memoryGiB?: number, hardwareConcurrency?: number, incumbentId: string, candidateId: string }} inputs
 */
export function canOverlapStationHandoff({ memoryGiB, hardwareConcurrency, incumbentId, candidateId }) {
  return Number(memoryGiB) > 4 && Number(hardwareConcurrency) >= 4
    && !HEAVY_STATIONS.has(incumbentId) && !HEAVY_STATIONS.has(candidateId)
}
