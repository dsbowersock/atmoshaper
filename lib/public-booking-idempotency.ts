import "server-only"

import type { Prisma } from "@prisma/client"
import { publicRequestOwner, type PublicRequestOwner } from "./public-request-owner.ts"

const BOOKING_SELECTION_FIELDS = Object.freeze([
  "requestId",
  "primaryServiceVariantId",
  "addOnServiceVariantIds",
  "requestedPressureLevel",
  "requestedStartsAt",
  "preferredProviderId",
])
const WAITLIST_SELECTION_FIELDS = Object.freeze([
  "requestId",
  "primaryServiceVariantId",
  "addOnServiceVariantIds",
  "requestedPressureLevel",
  "preferredStartsAt",
  "preferredProviderId",
])
const PUBLIC_REQUEST_PREFIX = /^public-(?:booking|waitlist)-v1:[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}:$/

export type PublicBookingRequestSelection = Readonly<{
  requestId: string
  primaryServiceVariantId: string
  addOnServiceVariantIds: readonly string[]
  requestedPressureLevel: number
  fixedLocationId?: string
  mobilePostalCode?: string
  requestedStartsAt: string
  preferredProviderId: string
}>

export type PublicWaitlistRequestSelection = Readonly<{
  requestId: string
  primaryServiceVariantId: string
  requestedCategoryId?: string
  addOnServiceVariantIds: readonly string[]
  requestedPressureLevel: number
  preferredStartsAt: string
  preferredProviderId: string
}>

type PublicRequestLockTransaction = {
  $queryRaw<T = unknown>(query: TemplateStringsArray, ...values: unknown[]): Promise<T>
}

/** Builds the booking row owner from immutable selection fields only. */
export function publicBookingRequestOwner(input: PublicBookingRequestSelection): PublicRequestOwner {
  assertExactSelectionFields(input, [
    ...BOOKING_SELECTION_FIELDS, ...(input.fixedLocationId ? ["fixedLocationId"] : []),
    ...(input.mobilePostalCode ? ["mobilePostalCode"] : []),
  ])
  return publicRequestOwner({
    namespace: "public-booking-v1",
    requestId: input.requestId,
    selectionComponents: [...selectionComponents({
      primaryChoice: { label: "serviceVariantId", value: canonicalIdentifier(input.primaryServiceVariantId, "primary service variant") },
      addOnServiceVariantIds: input.addOnServiceVariantIds,
      requestedPressureLevel: input.requestedPressureLevel,
      startsAt: canonicalIso(input.requestedStartsAt, "requested start", false),
      startsAtLabel: "requestedStart",
      preferredProviderId: input.preferredProviderId,
    }), ...(input.fixedLocationId ? [{
      label: "fixedLocationId" as const, value: canonicalIdentifier(input.fixedLocationId, "fixed location"),
    }] : []), ...(input.mobilePostalCode ? [{ label: "mobileVisit" as const, value: "yes" }] : [])],
  })
}

/** Builds the waitlist row owner from immutable selection fields only. */
export function publicWaitlistRequestOwner(input: PublicWaitlistRequestSelection): PublicRequestOwner {
  assertExactSelectionFields(input, input.requestedCategoryId
    ? [...WAITLIST_SELECTION_FIELDS, "requestedCategoryId"] : WAITLIST_SELECTION_FIELDS)
  if (Boolean(input.primaryServiceVariantId) === Boolean(input.requestedCategoryId)) {
    throw new Error("Choose a service variant or category.")
  }
  return publicRequestOwner({
    namespace: "public-waitlist-v1",
    requestId: input.requestId,
    selectionComponents: selectionComponents({
      primaryChoice: input.requestedCategoryId
        ? { label: "serviceCategoryId", value: canonicalIdentifier(input.requestedCategoryId, "service category") }
        : { label: "serviceVariantId", value: canonicalIdentifier(input.primaryServiceVariantId, "primary service variant") },
      addOnServiceVariantIds: input.addOnServiceVariantIds,
      requestedPressureLevel: input.requestedPressureLevel,
      startsAt: canonicalIso(input.preferredStartsAt, "preferred start", true),
      startsAtLabel: "preferredStart",
      preferredProviderId: input.preferredProviderId,
    }),
  })
}

/**
 * Reads only rows owned by the versioned UUID prefix. Callers must compare the
 * returned row's practice and authoritative account/guest owner separately.
 */
export async function findPublicBookingRequest(
  database: Pick<Prisma.TransactionClient, "bookingGroup">,
  owner: PublicRequestOwner,
) {
  assertPublicRequestOwner(owner)
  return database.bookingGroup.findFirst({
    where: { id: { startsWith: owner.prefix } },
    select: {
      id: true,
      practiceId: true,
      practiceClientId: true,
      createdById: true,
      requestedPressureLevel: true,
      couplesBooking: true,
      providerOfferOptionKey: true,
      roomMoveOptionKey: true,
      successiveVisitOptionKey: true,
      concurrentPackageOptionKey: true,
      concurrentPackageName: true,
      practiceClient: { select: { userId: true, email: true } },
      replacement: { select: { originalAppointmentId: true, originalRevision: true } },
      waitlistOpeningClaim: { select: { id: true } },
      creditRedemption: { select: {
        creditId: true, amountCents: true, currency: true, remainingUnits: true, reviewedPaymentPolicy: true,
        remainingCents: true, serviceAmountCents: true, giftState: true,
        cancellationPolicy: true, cancellationOutcome: true, creditRestoredAt: true,
        credit: { select: { label: true, kind: true } },
      } },
      prepayment: { select: { anchorAppointmentId: true, policyVersion: true, amountCents: true, depositTermsKey: true,
        cardConsent: { select: { termsKey: true } } } },
      appointments: {
        orderBy: { bookingGroupOrder: "asc" },
        select: {
          id: true,
          bookingGroupOrder: true,
          attendeeKind: true,
          attendeeName: true,
          attendeeEmail: true,
          bookingLocation: true,
          fixedLocationId: true,
          bookingLocationVersion: true,
          bookingLocationAddress: true,
          mobileVisitAddress: true,
          originalMerchantPracticeId: true,
          originalMerchantLabel: true,
          originalStripeMerchantId: true,
          originalSquareMerchantId: true,
          bookingLocationHours: true,
          bookingTimezone: true,
          servicePriceCents: true,
          serviceCurrency: true,
          serviceVariantId: true,
          therapistId: true,
          startsAt: true,
          endsAt: true,
          status: true,
        },
      },
    },
  })
}

/** Performs the corresponding bounded prefix read for an existing waitlist owner. */
export async function findPublicWaitlistRequest(
  database: Pick<Prisma.TransactionClient, "bookingWaitlistEntry">,
  owner: PublicRequestOwner,
) {
  assertPublicRequestOwner(owner)
  return database.bookingWaitlistEntry.findFirst({
    where: { id: { startsWith: owner.prefix } },
    select: {
      id: true,
      practiceId: true,
      practiceClientId: true,
      createdById: true,
      status: true,
      requestedPressureLevel: true,
      primaryServiceVariantId: true,
      requestedCategoryId: true,
      addOnServiceVariantIds: true,
      preferredProviderId: true,
      preferredStartsAt: true,
      providerPreference: true,
      preferredLocationId: true,
      locationPreference: true,
      requestWindows: true,
      requestTimeZone: true,
      guestManagementTokenHash: true,
      emailNotices: true,
      smsConsentPhone: true,
      convertedBookingGroupId: true,
      practiceClient: { select: { userId: true, email: true } },
    },
  })
}

/**
 * Confirms same-selection replay using the complete digest-bearing row ID.
 * This does not prove caller ownership or practice membership; callers must
 * compare those authoritative row fields before returning replay success.
 */
export function hasExactPublicRequestSelection(
  existing: { id: string } | null | undefined,
  owner: PublicRequestOwner,
): boolean {
  assertPublicRequestOwner(owner)
  return existing?.id === owner.id
}

/**
 * Serializes every concrete selection sharing one UUID. The advisory key uses
 * only the versioned UUID prefix so changed-selection races cannot create two
 * domain rows before the transaction's repeated prefix lookup.
 * Preserve the bigint hash key; cast only the void result for Prisma decoding.
 */
export async function acquirePublicRequestLock(
  transaction: PublicRequestLockTransaction,
  owner: PublicRequestOwner,
): Promise<void> {
  assertPublicRequestOwner(owner)
  await transaction.$queryRaw`SELECT pg_advisory_xact_lock(hashtextextended(${owner.prefix}, 0))::text`
}

function selectionComponents<
  PrimaryLabel extends "serviceVariantId" | "serviceCategoryId",
  StartLabel extends "requestedStart" | "preferredStart",
>(input: {
  primaryChoice: { label: PrimaryLabel; value: string }
  addOnServiceVariantIds: readonly string[]
  requestedPressureLevel: number
  startsAt: string
  startsAtLabel: StartLabel
  preferredProviderId: string
}): ReadonlyArray<Readonly<{
  label: PrimaryLabel | "addOnVariantId" | "pressure" | StartLabel | "preferredProviderId"
  value: string
}>> {
  if (!Array.isArray(input.addOnServiceVariantIds)) {
    throw new Error("Provide valid public request selection fields.")
  }
  const addOnServiceVariantIds = [...new Set(input.addOnServiceVariantIds.map((value) => (
    canonicalIdentifier(value, "add-on service variant")
  )))].sort()
  if (!Number.isInteger(input.requestedPressureLevel)
    || input.requestedPressureLevel < 1
    || input.requestedPressureLevel > 5) {
    throw new Error("Provide valid public request selection fields.")
  }
  const preferredProviderId = optionalCanonicalIdentifier(input.preferredProviderId, "preferred provider")

  return [
    input.primaryChoice,
    ...addOnServiceVariantIds.map((value) => ({ label: "addOnVariantId" as const, value })),
    { label: "pressure" as const, value: String(input.requestedPressureLevel) },
    { label: input.startsAtLabel, value: input.startsAt },
    { label: "preferredProviderId" as const, value: preferredProviderId },
  ]
}

function assertExactSelectionFields(input: object, expectedFields: readonly string[]): void {
  if (!input || Array.isArray(input)) {
    throw new Error("Provide valid public request selection fields.")
  }
  const actualFields = Object.keys(input).sort()
  const expected = [...expectedFields].sort()
  if (actualFields.length !== expected.length
    || actualFields.some((field, index) => field !== expected[index])) {
    throw new Error("Provide only the supported public request selection fields.")
  }
}

function canonicalIdentifier(value: unknown, label: string): string {
  if (typeof value !== "string" || !value || value !== value.trim() || value.length > 191) {
    throw new Error(`Provide a canonical ${label}.`)
  }
  return value
}

function optionalCanonicalIdentifier(value: unknown, label: string): string {
  return value === "" ? "" : canonicalIdentifier(value, label)
}

function canonicalIso(value: unknown, label: string, allowEmpty: boolean): string {
  if (allowEmpty && value === "") return ""
  if (typeof value !== "string") {
    throw new Error(`Provide a canonical ${label}.`)
  }
  const date = new Date(value)
  if (!Number.isFinite(date.getTime()) || date.toISOString() !== value) {
    throw new Error(`Provide a canonical ${label}.`)
  }
  return value
}

function assertPublicRequestOwner(owner: PublicRequestOwner): void {
  if (!owner
    || !PUBLIC_REQUEST_PREFIX.test(owner.prefix)
    || !/^[0-9a-f]{64}$/.test(owner.selectionDigest)
    || owner.id !== `${owner.prefix}${owner.selectionDigest}`) {
    throw new Error("Provide a valid public request owner.")
  }
}
