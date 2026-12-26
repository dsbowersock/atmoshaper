// @ts-check

import { createGenerativeFmStations } from "./generative-fm-catalog.js"
import { ATMOSPHERE_PUBLIC_LABELS } from "./public-labels.js"
import { PUBLIC_PRODUCT_IDENTITY } from "../public-product-identity.js"

/**
 * @typedef {object} AtmosphereAttribution
 * @property {string} artist
 * @property {string} license
 * @property {string} sourceUrl
 * @property {string} notice
 *
 * @typedef {object} AtmosphereStation
 * @property {string} id
 * @property {string} title
 * @property {string} artist
 * @property {string} sourceType
 * @property {boolean} enabled
 * @property {string} description
 * @property {string} [disabledReason]
 * @property {string[]} tags
 * @property {AtmosphereAttribution} attribution
 * @property {Record<string, any>} runtime
 */

const generativeFmStations = createGenerativeFmStations()

export const ATMOSPHERE_STATION_IDS = Object.freeze([
  "mlab-proof-drone",
  ...generativeFmStations.map((station) => station.id),
])

/** @type {ReadonlyArray<AtmosphereStation>} */
const atmosphereStations = Object.freeze([
  {
    id: "mlab-proof-drone",
    title: "Drone",
    artist: PUBLIC_PRODUCT_IDENTITY.name,
    sourceType: "tone-generator",
    enabled: true,
    description:
      "A soft, steady drone with gentle beating tones for a simple calm-room bed.",
    tags: ["massage room", "soft drone", "calm"],
    attribution: {
      artist: "MassageLab",
      license: "MassageLab internal proof",
      sourceUrl: "/music",
      notice: "",
    },
    runtime: {
      adapterId: "tone-proof-drone",
      defaultOptions: {
        baseFrequency: 110,
        detuneCents: 7,
        fadeSeconds: 1.2,
      },
    },
  },
  ...generativeFmStations,
])

const stationsById = new Map(atmosphereStations.map((station) => [station.id, station]))

/** @returns {AtmosphereStation[]} */
export function listAtmosphereStations() {
  return atmosphereStations.map(cloneStation)
}

/** @returns {AtmosphereStation[]} */
export function getVisibleAtmosphereStations() {
  return listAtmosphereStations()
}

/** @returns {AtmosphereStation[]} */
export function getPlayableAtmosphereStations() {
  return atmosphereStations.filter((station) => station.enabled).map(cloneStation)
}

/**
 * @param {string} stationId
 * @returns {AtmosphereStation}
 */
export function getAtmosphereStationById(stationId) {
  const station = stationsById.get(stationId)
  if (!station) {
    throw new Error(`Unknown ${ATMOSPHERE_PUBLIC_LABELS.name} station: ${stationId}`)
  }
  return cloneStation(station)
}

/**
 * @param {AtmosphereStation} station
 * @returns {AtmosphereStation}
 */
function cloneStation(station) {
  const runtime = { ...station.runtime }
  if (runtime.defaultOptions && typeof runtime.defaultOptions === "object") {
    runtime.defaultOptions = { ...runtime.defaultOptions }
  }
  if (runtime.optimizedOfflineMedia) {
    const release = runtime.optimizedOfflineMedia
    runtime.optimizedOfflineMedia = { ...release, sampleIndex: { ...release.sampleIndex }, manifest: { ...release.manifest } }
  }
  if (Array.isArray(runtime.sampleNames)) {
    runtime.sampleNames = [...runtime.sampleNames]
  }
  if (Array.isArray(runtime.sampleNameGroups)) {
    runtime.sampleNameGroups = runtime.sampleNameGroups.map((group) => Array.isArray(group) ? [...group] : group)
  }
  if (Array.isArray(runtime.samplePlan)) {
    runtime.samplePlan = runtime.samplePlan.map((entry) => ({ ...entry }))
  }
  if (Array.isArray(runtime.missingSampleGroups)) {
    runtime.missingSampleGroups = runtime.missingSampleGroups.map((group) => Array.isArray(group) ? [...group] : group)
  }

  return {
    ...station,
    tags: [...station.tags],
    attribution: { ...station.attribution },
    runtime,
  }
}
