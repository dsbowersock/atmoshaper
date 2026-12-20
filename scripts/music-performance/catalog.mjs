import { readFileSync } from 'node:fs'
import { getPlayableAtmosphereStations } from '../../lib/atmosphere/stations.js'
import { ATMOSPHERE_STATION_GROUP_DEFINITIONS } from '../../lib/atmosphere/station-groups.js'
import { hasNativeStationPlayer } from '../../lib/native-station-catalog.js'

/** Read the shipped playable catalog and exact pinned individual generator versions. */
export function stationInventory() {
  const packages = JSON.parse(readFileSync(new URL('../../package.json', import.meta.url), 'utf8')).dependencies
  return getPlayableAtmosphereStations().map(station => {
    const runtime = station.runtime
    const pieceId = runtime.pieceId ?? null
    const nativeAndroid = hasNativeStationPlayer(station)
    return {
      id: station.id, title: station.title,
      category: ATMOSPHERE_STATION_GROUP_DEFINITIONS.find(group => group.stationIds.includes(station.id))?.title,
      pieceId, generatorVersion: pieceId ? packages[`@generative-music/piece-${pieceId}`] ?? null : packages.tone,
      web: '/music', nativeAndroid,
      nativeDelivery: nativeAndroid ? ['Music connected Opus', 'Downloads verified Opus'] : [],
      sourceType: station.sourceType,
      sampleGroups: runtime.sampleNameGroups ?? [],
      sampleIndexes: pieceId ? { wav: runtime.hostedSampleIndexUrl, ...runtime.hostedSampleIndexFormatUrls } : {},
      downloadManifests: pieceId ? { wav: runtime.hostedManifestUrl, ...runtime.hostedManifestFormatUrls } : {},
    }
  })
}
