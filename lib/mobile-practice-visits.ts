import { availabilityInTimeZone, fixedLocationHours, fixedLocationRulesForDate } from "./fixed-practice-locations.ts"

export const MOBILE_VISIT_LABEL = "Mobile visit"
export const MAX_MOBILE_TRAVEL_MINUTES = 180

export type MobileVisitAddress = {
  street: string
  locality: string
  region: string
  postalCode: string
}

export type MobileVisitSettings = {
  published: boolean
  postalCodes: string[]
  providerIds: string[]
  serviceVariantIds: string[]
  weeklyHours: unknown
  travelMinutes: number
  updatedAt: Date
}

/** A practice publishes exact five-digit US ZIP codes. No address or geolocation is needed to check a zone. */
export function mobilePostalCode(value: unknown): string {
  const code = typeof value === "string" ? value.trim() : ""
  return /^\d{5}$/.test(code) ? code : ""
}

function addressLine(value: unknown, limit: number): string {
  const line = typeof value === "string" ? value.trim() : ""
  return line.length <= limit && !/[\x00-\x1f\x7f]/.test(line) ? line : ""
}

/** Validate and keep only the private fields needed to find the visit destination. */
export function readMobileVisitAddress(value: unknown): MobileVisitAddress | null {
  if (!value || typeof value !== "object") return null
  const fields = value as Record<string, unknown>
  const street = addressLine(fields.street, 150)
  const locality = addressLine(fields.locality, 80)
  const region = addressLine(fields.region, 2).toUpperCase()
  const postalCode = mobilePostalCode(fields.postalCode)
  return street && locality && /^[A-Z]{2}$/.test(region) && postalCode ? { street, locality, region, postalCode } : null
}

export function mobileVisitAddressLabel(address: MobileVisitAddress): string {
  return `${address.street}, ${address.locality}, ${address.region} ${address.postalCode}`
}

/** Bind the selected ZIP and published settings revision without exposing the visit address. */
export function mobileVisitKey(postalCode: string, version: Date) {
  return `${postalCode}:${version.toISOString()}`
}

/** The provider's trip, prep, service and cleanup must fit inside published mobile hours. */
export function mobileVisitAvailability(timezone: string, weeklyHours: unknown) {
  const hours = fixedLocationHours(weeklyHours)
  return availabilityInTimeZone(timezone, (date) => fixedLocationRulesForDate(hours, date))
}
