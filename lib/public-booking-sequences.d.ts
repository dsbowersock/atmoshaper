import type { ResourceBookingWindow } from "./calendar-resource-allocation.js"
import type { MobileVisitSettings } from "./mobile-practice-visits.ts"
import type { ItinerarySchedulingChange } from "./public-booking-itinerary.js"
import type { FixedLocation } from "./fixed-practice-locations.ts"

export const MAX_PUBLIC_ADD_ONS: 3
export const PUBLIC_SEQUENCE_PICKER_MAX_OPTIONS: 240
export class PublicBookingCatalogUnavailableError extends Error {}
export class MobileVisitOutsideServiceAreaError extends PublicBookingCatalogUnavailableError {}

export type SuccessiveServiceChoice = { serviceVariantId: string; providerId: string }

export type PublicBookingSequenceDescriptor = {
  primaryServiceVariantId: string
  addOnServiceVariantIds: string[]
  successiveServices?: SuccessiveServiceChoice[]
  concurrentServiceVariantIds?: string[]
  requestedPressureLevel: number
  preferredProviderId: string
  fixedLocationId?: string
  couplesBooking?: boolean
  mobilePostalCode?: string
}

export type PublicBookingSequenceProvider = {
  userId: string
  label?: string
  publiclyBookable?: boolean
  minRestMinutes?: number | null
  dailyAppointmentLimit?: number | null
  weeklyAppointmentLimit?: number | null
  requireClientAccount?: boolean | null
}

export type PublicBookingSequenceItem = {
  sortOrder: number
  providerUserId: string
  providerLabel: string
  roomMoveVersion?: string
  serviceVariantId: string
  serviceName: string
  serviceVariantName: string
  startsAt: string
  endsAt: string
  massageCapacityMinutes: number
  priceCents?: number | null
  currency?: string
}

export type PublicBookingSequenceOption = {
  providerOffer?: true
  successiveVisit?: true
  concurrentPackage?: string
  couplesBooking?: true
  fixedLocationId?: string
  mobileVisitKey?: string
  fixedLocationVersion?: string
  startsAt: string
  endsAt: string
  status: string
  totalMassageCapacityMinutes: number
  items: PublicBookingSequenceItem[]
}

export type ScheduledPublicBookingSequenceOption = Omit<PublicBookingSequenceOption, "items"> & {
  items: Array<PublicBookingSequenceItem & { occupiedStartsAt: string; occupiedEndsAt: string; resourceIds: string[]; resourceBookings?: ResourceBookingWindow[] }>
}

export type PublicBookingSequenceContext = {
  practice: {
    id: string
    slug: string
    primaryBookingSlug?: string | null
    timezone: string
    publicLocationLabel?: string | null
    fixedLocations?: Array<Pick<FixedLocation, "id">>
    bookingPaymentMode?: "PAY_AT_APPOINTMENT" | "FULL_PREPAYMENT" | "CARD_TO_RESERVE" | "DEPOSIT" | null
  }
  fixedLocation?: FixedLocation & { updatedAt: Date }
  mobileVisit?: MobileVisitSettings | null
  policy: {
    enabled: boolean
    publicRosterConfigured: boolean
    teamSequencingEnabled: boolean
    dailyAppointmentLimit?: number | null
    minNoticeMinutes: number
    maxAdvanceDays: number
    clientEligibility: import("@prisma/client").BookingClientEligibility
    waitlistTimedOffers: boolean
    waitlistOfferMinutes: number
    waitlistMinNoticeMinutes: number | null
  }
  variants: any[]
  selections: any[]
  providers: PublicBookingSequenceProvider[]
  options: ScheduledPublicBookingSequenceOption[]
  allowGuestBooking: boolean
  accountMode: string
}

export function nextBookingDates(count: number, timeZone?: string, now?: Date): string[]

export function normalizeConcurrentPackageVariants(raw: unknown, primaryId: string): string[] | undefined

export function normalizePublicBookingSequenceDescriptor(input: unknown): PublicBookingSequenceDescriptor

export function buildPublicBookingSequenceCacheKey(input: {
  practiceId: string
  primaryServiceVariantId: string
  addOnServiceVariantIds: string[]
  successiveServices?: SuccessiveServiceChoice[]
  concurrentServiceVariantIds?: string[]
  requestedPressureLevel: number
  fixedLocationId?: string
  couplesBooking?: boolean
  preferredProviderId?: string | null
  maxOptions?: number
  accountMode?: string
  policySignature: string
  serviceSignature: string
  providerSignature: string
  schedulingSignature?: string
}): string

export function publicBookingSequenceOptions(input: {
  practiceId: string
  primaryServiceVariantId: string
  addOnServiceVariantIds?: string[]
  successiveServices?: SuccessiveServiceChoice[]
  concurrentServiceVariantIds?: string[]
  requestedPressureLevel: number
  fixedLocationId?: string
  couplesBooking?: boolean
  mobilePostalCode?: string
  preferredProviderId?: string
  viewerUserId?: string | null
  verifiedPracticeClientId?: string
  eligibilityUserId?: string | null
  eligibilityPreview?: boolean
  now?: Date
  maxOptions?: number
  draftPreview?: boolean
  publicationCheck?: boolean
  catalogOnly?: boolean
  requireFixedLocation?: boolean
  successiveStartsAt?: string
  concurrentStartsAt?: string
  itineraryChange?: ItinerarySchedulingChange
  exactOpening?: { startsAt: string; optionKey: string; heldNoticeId?: string; heldResourceIds?: string[][]; heldResourceWindows?: ResourceBookingWindow[][] }
  release?: { startsAt: Date; endsAt: Date; heldResourceIds?: string[][]; heldResourceWindows?: ResourceBookingWindow[][]; matches: (option: ScheduledPublicBookingSequenceOption) => boolean }
  db?: any
}): Promise<PublicBookingSequenceContext>

export function cachedPublicBookingSequenceOptions(input: {
  practiceId: string
  primaryServiceVariantId: string
  addOnServiceVariantIds?: string[]
  successiveServices?: SuccessiveServiceChoice[]
  concurrentServiceVariantIds?: string[]
  requestedPressureLevel: number
  fixedLocationId?: string
  couplesBooking?: boolean
  preferredProviderId?: string
  viewerUserId?: string | null
  maxOptions?: number
}): Promise<PublicBookingSequenceContext>

export function clearPublicBookingSequenceOptionsCache(): void
