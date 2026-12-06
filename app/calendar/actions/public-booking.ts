import "server-only"

import { cookies, headers } from "next/headers"
import { redirect } from "next/navigation"
import { after } from "next/server"
import { Prisma } from "@prisma/client"
import { isServiceProviderEligible } from "@/lib/service-catalog"
import { getCurrentSession } from "@/auth"
import { publicBookingEntryChannel } from "@/lib/public-booking-entry-channel"
import { getAuthSecret } from "@/lib/auth-env"
import { attendeeBookingAllowed, parseBookingAttendee, type BookingAttendee } from "@/lib/booking-attendee"
import { appointmentNoticeChoice, type AppointmentNoticeChoice } from "@/lib/appointment-notice-preferences"
import { accountClientBookingHref, clientBookingTokenId, guestClientBookingHref, isClientBookingId } from "@/lib/client-booking-access"
import { confirmClientBookingReplacement, createClientBookingReplacement, getBookingReplacementSource } from "@/lib/client-bookings"
import { authRequestNetworkIdentifier } from "@/lib/auth-request"
import { normalizeEmail } from "@/lib/auth-security"
import {
  appointmentMatchesWaitlistRequirements,
  canonicalWaitlistWindows,
  openWaitlistEntryWhere,
  publishedCategoryWaitlistVariants,
  readWaitlistWindows,
  resolveWaitlistWindows,
  waitlistGuestCookieName,
  waitlistGuestTokenHash,
  waitlistLocationChoices,
  waitlistManagementPath,
  waitlistPreferencesFromForm,
  waitlistNoticeSelection,
} from "@/lib/booking-waitlist"
import { readWaitlistGuestBookingProofs, verifiedGuestBookingWaitlistEntries, waitlistGuestBookingCookie, waitlistGuestOpeningCookieName, waitlistGuestReceiptLifetimeSeconds } from "@/lib/booking-waitlist-guest-proof"
import { closeConfirmedBookingWaitlistEntries } from "@/lib/booking-waitlist-resolution"
import { heldWaitlistResources, reservationsForWaitlistOption, sameWaitlistReservations } from "@/lib/booking-waitlist-reservations"
import { activeWaitlistTimedOfferWhere, waitlistClaimDeadline } from "@/lib/waitlist-timed-occupancy.js"
import { dispatchWaitlistCancellationReleases } from "@/lib/booking-waitlist-mail"
import { acceptsWaitlistSmsNumber } from "@/lib/booking-waitlist-sms"
import { readWaitlistOpening, validWaitlistOpeningId, waitlistOpeningMatchesReplacement, waitlistOpeningPath, waitlistOpeningReceiptCookie, waitlistOpeningSelection } from "@/lib/booking-waitlist-openings"
import {
  bookingStatusForApprovalMode,
  capacityAllowsBooking,
  hasRestGapConflict,
  isPublicBookingProvider,
  normalizeBookingPolicy,
  normalizePressureLevel,
  providerAppointmentLimitAllows,
} from "@/lib/booking-policy"
import { dateValue, localDateTimeToUtc } from "@/lib/calendar"
import { assertCalendarDatabaseReady } from "@/lib/calendar-readiness"
import { pushCalendarEventToGoogleBestEffort } from "@/lib/calendar-sync-service"
import { buildCalendarCreationPlan } from "@/lib/calendar-flows"
import { runCommerceTransaction } from "@/lib/commerce/transactions"
import { consumeOperationalRateLimitInTransaction } from "@/lib/operational-rate-limit"
import { prisma } from "@/lib/prisma"
import { lockPractitionerCalendar } from "@/lib/practitioner-calendar-lock"
import { hasPracticeClientScheduling } from "@/lib/practice-scheduling-access"
import { giftCreditAmountDue, readBookingCreditSelection, type BookingCreditReceipt, type BookingCreditSelection } from "@/lib/practice-payments/booking-credit-terms"
import { bookingCreditMerchant, bookingCreditReceipt, BookingCreditUnavailableError, matchesBookingCreditSelection, redeemBookingCredit } from "@/lib/practice-payments/booking-credits"
import {
  BOOKING_DEPOSIT_POLICY, bookingDepositPolicy, bookingDepositQuote, bookingDepositTermsKey,
  FULL_PREPAYMENT_POLICY, fullPrepaymentAmount, requiresOnlineBookingPayment,
} from "@/lib/practice-payments/booking-prepayment"
import { readProviderBookingWorkload } from "@/lib/provider-booking-workload"
import { lockedBookingPaymentMode, practitionerPrepaymentKey, prepaymentDeadline } from "@/lib/practice-payments/booking-prepayment-service"
import { CARD_RESERVE_POLICY, cardReserveQuote, cardReserveTermsKey, practiceCardReserveTerms } from "@/lib/practice-payments/booking-card-reserve"
import { practitionerCardReserveKey } from "@/lib/practice-payments/card-reserve-settings"
import { squareConfig } from "@/lib/practice-payments/square-appointment-provider"
import { squareBookingRouteReady, squareBookingSellerKey, squarePractitionerPolicyKey } from "@/lib/practice-payments/square-booking-policy"
import { APPOINTMENT_PAYMENT_PATH, appointmentStripeCreationConfig } from "@/lib/practice-payments/stripe-appointment-provider"
import { appointmentMerchantReviewKey, snapshotAppointmentOwnership } from "@/lib/practice-appointment-ownership"
import { safeErrorCode } from "@/lib/safe-error-code"
import {
  acquirePublicRequestLock,
  findPublicBookingRequest,
  findPublicWaitlistRequest,
  hasExactPublicRequestSelection,
  publicBookingRequestOwner,
  type PublicBookingRequestSelection,
  publicWaitlistRequestOwner,
  type PublicWaitlistRequestSelection,
} from "@/lib/public-booking-idempotency"
import { ExternalCalendarBusyConflictError } from "@/lib/calendar-sync-conflicts"
import { allowsCalendarLocation, calendarAccessForMember } from "@/lib/calendar-location-permissions"
import { bookedFixedLocation, fixedLocationAvailability } from "@/lib/fixed-practice-locations"
import { MOBILE_VISIT_LABEL, mobileVisitAvailability, mobileVisitKey, readMobileVisitAddress, type MobileVisitAddress } from "@/lib/mobile-practice-visits"
import { sequenceOptionKey } from "@/lib/public-booking-picker"
import { normalizePublicBookingSequenceDescriptor, PUBLIC_SEQUENCE_PICKER_MAX_OPTIONS, PublicBookingCatalogUnavailableError, publicBookingSequenceOptions, type SuccessiveServiceChoice } from "@/lib/public-booking-sequences"
import { publicBookingPathForPractice } from "@/lib/public-booking-url"
import { appointmentPilotBookingAccess, canAccessAppointmentPilotRecord, canStartAppointmentPilotPayment, canStartStripeAppointmentPayment, isAppointmentPilotPractice, isCurrentAppointmentPilotActor } from "@/lib/practice-payments/pilot-access"
import { normalizePublicRequestId } from "@/lib/public-request-id"
import {
  STAFF_ROLES,
  assertCalendarLocationChange,
  assertPracticeAccess,
  currentUserId,
  fieldString,
} from "./access"
import {
  assertNoCalendarEventConflict,
  assertNoResourceWindowConflict,
  assertProviderAvailability,
  CalendarReservationConflictError,
  OutsideProviderAvailabilityError,
  lockAppointmentSchedulingRows,
  lockAppointmentSchedulingBusySources,
  sweepAppointmentSchedulingPrepayments,
} from "./availability"
import { allocateLockedCalendarResourceWindows, lockServiceResourceCatalog } from "./resource-allocation"
import { serviceResourceWindowRequirements } from "@/lib/calendar-resource-allocation.js"
import { writeCalendarAuditAndNotifications } from "./audit"
import { revalidateCalendarRoutes } from "./revalidation"
import {
  selectedAddOnVariantIds,
  serviceSnapshotForCreate,
} from "./service-catalog"
import {
  publicBookingConflict,
  publicBookingCreditUnavailable,
  publicBookingRateLimited,
  publicBookingSelectionUnavailable,
  publicBookingSuccess,
  publicBookingUnavailable,
  publicBookingValidationError,
  type PublicBookingActionState,
  type PublicBookingReceipt,
} from "./public-booking-state"

type BookingClientIdentity = {
  userId: string | null
  guestName?: string
  guestEmail?: string
  guestPhone?: string
  practiceClientId?: string
}

type PublicBookingOwner = ReturnType<typeof publicBookingRequestOwner>
type ExistingPublicBookingRequest = Awaited<ReturnType<typeof findPublicBookingRequest>>
type PublicWaitlistOwner = ReturnType<typeof publicWaitlistRequestOwner>
type ExistingPublicWaitlistRequest = Awaited<ReturnType<typeof findPublicWaitlistRequest>>
type BookingReplacementRequest = {
  originalAppointmentId: string
  originalStartsAt: string
  originalRevision: string
  practiceClientId: string
  terms: string
}

type WaitlistSelection = PublicWaitlistRequestSelection & {
  preferences: ReturnType<typeof waitlistPreferencesFromForm>
  notices: ReturnType<typeof waitlistNoticeSelection>
  guestManagementTokenHash: string | null
}
type SelectedPublicBookingRequest = PublicBookingRequestSelection & {
  mobileVisitAddress?: MobileVisitAddress
  replacement?: BookingReplacementRequest
  attendee: BookingAttendee | null
  couplesBooking: boolean
  successiveServices?: SuccessiveServiceChoice[]
  concurrentServiceVariantIds?: string[]
  waitlistOpeningId: string
  sequenceOptionKey: string
  merchantTerms: string[]
  prepaymentPolicyVersion: string
  prepaymentTotal: string
  depositTerms: string
  cardReserveTerms: string
  credit: BookingCreditSelection | null
}

type PreparedPublicBookingRequest = {
  userId: string | null
  clientIdentity: BookingClientIdentity
  entryChannel: ReturnType<typeof publicBookingEntryChannel>
  noticeChoice: AppointmentNoticeChoice | null
  practiceId: string
  primaryServiceVariantId: string
  addOnServiceVariantIds: string[]
  requestedPressureLevel: number
  startsAt: Date
  preferredProviderId: string
  expectedBookingStatus: "REQUESTED" | "CONFIRMED" | ""
  cancellationPolicies: string
  prepaymentPolicyVersion: string
  prepaymentTotal: string
  depositTerms: string
  cardReserveTerms: string
  selection: SelectedPublicBookingRequest
  owner: PublicBookingOwner
  waitlistOpeningId: string
  limiterOwner:
    | { kind: "ACCOUNT_ID"; value: string }
    | { kind: "GUEST_EMAIL"; value: string }
}

type PreparedPublicWaitlistRequest = {
  userId: string | null
  clientIdentity: BookingClientIdentity
  practiceId: string
  primaryServiceVariantId: string
  addOnServiceVariantIds: string[]
  requestedPressureLevel: number
  preferredProviderId: string
  preferredStartsAt: Date | null
  selection: WaitlistSelection
  owner: PublicWaitlistOwner
  guestManagementToken: string | null
  limiterOwner:
    | { kind: "ACCOUNT_ID"; value: string }
    | { kind: "GUEST_EMAIL"; value: string }
}

type PublicBookingReplayDecision = "MISS" | "REPLAY" | "CONFLICT"
type PublicBookingActionOperation = "BOOKING_CREATE" | "WAITLIST_JOIN"
type PublicBookingExpectedFailureClass = "POLICY" | "SELECTION" | "CAPACITY"
type PublicBookingFailureClass = PublicBookingExpectedFailureClass | "PERSISTENCE" | "UNEXPECTED"

type PublicRequestCallerRow = {
  id: string
  practiceId: string
  createdById: string | null
  practiceClient: { userId: string | null; email: string | null } | null
}

type PreparedPublicRequest<TSelection> = {
  userId: string | null
  clientIdentity: BookingClientIdentity
  practiceId: string
  owner: PublicBookingOwner
  selection: TSelection
}

const emittedPublicBookingFailureDiagnostics = new Set<string>()

class PublicBookingConflictError extends Error {
  constructor() {
    super("Public booking request conflicts with an existing request.")
    this.name = "PublicBookingConflictError"
  }
}

class PublicWaitlistWindowError extends Error {}

export class PublicBookingExpectedUnavailableError extends Error {
  constructor(readonly failureClass: PublicBookingExpectedFailureClass, message: string) {
    super(message)
    this.name = "PublicBookingExpectedUnavailableError"
  }
}

/**
 * Emits one bounded, privacy-safe diagnostic per operation and allowlisted code.
 * Request owners, selections, contact fields, raw errors, and messages never cross
 * this boundary, and a logging failure cannot alter the fixed client response.
 */
function reportPublicBookingFailureOnce(operation: PublicBookingActionOperation, error: unknown): void {
  const code = safeErrorCode(error)
  const failureClass: PublicBookingFailureClass = error instanceof PublicBookingExpectedUnavailableError
    ? error.failureClass
    : code === "unexpected_error" ? "UNEXPECTED" : "PERSISTENCE"
  const diagnosticKey = `${operation}:${failureClass}:${code}`
  if (emittedPublicBookingFailureDiagnostics.has(diagnosticKey)) return
  emittedPublicBookingFailureDiagnostics.add(diagnosticKey)
  try {
    console.error("Public booking action unavailable.", { operation, failureClass, code })
  } catch {
    // Observability must not alter the fail-closed public action result.
  }
}

function boundedPublicBookingIdentifier(value: string): boolean {
  return value.length > 0 && value.length <= 191 && !/[\r\n]/.test(value)
}

function publicBookingIdentityIsBounded(identity: BookingClientIdentity): boolean {
  if (identity.userId) return boundedPublicBookingIdentifier(identity.userId)
  return Boolean(
    identity.guestName
    && identity.guestName.length <= 191
    && !/[\r\n]/.test(identity.guestName)
    && identity.guestEmail
    && identity.guestEmail.length <= 254
    && identity.guestPhone
    && identity.guestPhone.length <= 191
    && !/[\r\n]/.test(identity.guestPhone),
  )
}

/**
 * Canonicalizes only the bounded, non-identifying selection used by the
 * durable booking owner. Contact and account identity remain separate inputs.
 */
function preparePublicBookingRequest(formData: FormData, userId: string | null, replacement?: {
  request: BookingReplacementRequest; guestEmail: string | null
}): PreparedPublicBookingRequest {
  const cancellationPolicies = fieldString(formData, "cancellationPolicies")
  const requestId = normalizePublicRequestId(formData.get("requestId"))
  const practiceId = fieldString(formData, "practiceId")
  const primaryServiceVariantId = fieldString(formData, "primaryServiceVariantId")
  const addOnServiceVariantIds = selectedAddOnVariantIds(formData)
  const requestedPressureLevel = normalizePressureLevel(fieldString(formData, "requestedPressureLevel"))
  const startsAtValue = fieldString(formData, "startsAt")
  const preferredProviderId = fieldString(formData, "preferredProviderId")
  const fixedLocationId = fieldString(formData, "fixedLocationId")
  const mobilePostalCode = fieldString(formData, "mobilePostalCode")
  const mobileVisitAddress = mobilePostalCode ? readMobileVisitAddress({
    postalCode: mobilePostalCode, street: fieldString(formData, "mobileStreet"),
    locality: fieldString(formData, "mobileLocality"), region: fieldString(formData, "mobileRegion"),
  }) : null
  const submittedSequenceKey = formData.get("sequenceOptionKey") ?? ""
  const waitlistOpeningId = fieldString(formData, "waitlistOpeningId")
  const expectedBookingStatus = formData.get("expectedBookingStatus") ?? ""
  const merchantTerms = formData.getAll("merchantTerms")
  const prepaymentPolicyVersion = fieldString(formData, "prepaymentPolicyVersion")
  const prepaymentTotal = fieldString(formData, "prepaymentTotal")
  const depositTerms = fieldString(formData, "depositTerms")
  const cardReserveTerms = fieldString(formData, "cardReserveTerms")
  const cardReserveAccepted = fieldString(formData, "cardReserveAccepted") === "yes"
  const couplesBooking = formData.get("couplesBooking") === "yes"
  const successiveSelection = formData.get("successiveServices")
  let successiveServices: SuccessiveServiceChoice[] | undefined
  if (successiveSelection !== null) {
    if (typeof successiveSelection !== "string" || successiveSelection.length > 4096 || mobilePostalCode || waitlistOpeningId || replacement) {
      throw new Error("Choose a new office booking for successive services.")
    }
    successiveServices = normalizePublicBookingSequenceDescriptor({
      primaryServiceVariantId, addOnServiceVariantIds, requestedPressureLevel, preferredProviderId, couplesBooking,
      successiveServices: JSON.parse(successiveSelection),
    }).successiveServices
  }

  const concurrentSelection = formData.get("concurrentServiceVariantIds")
  let concurrentServiceVariantIds: string[] | undefined
  if (concurrentSelection !== null) {
    if (typeof concurrentSelection !== "string" || concurrentSelection.length > 2048 || waitlistOpeningId || replacement) {
      throw new Error("Choose a new office booking for a concurrent package.")
    }
    concurrentServiceVariantIds = normalizePublicBookingSequenceDescriptor({
      primaryServiceVariantId, addOnServiceVariantIds, requestedPressureLevel, preferredProviderId, couplesBooking,
      successiveServices, mobilePostalCode, concurrentServiceVariantIds: JSON.parse(concurrentSelection),
    }).concurrentServiceVariantIds
  }

  if (!requestId
    || !boundedPublicBookingIdentifier(practiceId)
    || (fixedLocationId && !boundedPublicBookingIdentifier(fixedLocationId))
    || (mobilePostalCode && (!mobileVisitAddress || fixedLocationId || replacement || waitlistOpeningId))
    || (waitlistOpeningId && !validWaitlistOpeningId(waitlistOpeningId))
    || !requestedPressureLevel
    || !startsAtValue
    || typeof submittedSequenceKey !== "string"
    || submittedSequenceKey.length > 4096
    || !["", FULL_PREPAYMENT_POLICY, CARD_RESERVE_POLICY, BOOKING_DEPOSIT_POLICY].includes(prepaymentPolicyVersion)
    || (prepaymentTotal !== "" && !/^\d{1,8}$/.test(prepaymentTotal))
    || (prepaymentPolicyVersion === BOOKING_DEPOSIT_POLICY
      ? !/^(fixed|percent):\d{1,8}:\d{1,8}:\d{1,8}$/.test(depositTerms) : depositTerms !== "")
    || (prepaymentPolicyVersion === CARD_RESERVE_POLICY
      ? !cardReserveAccepted || !/^\[\d+(,\d+)+(,"waitlist-fee-waived")?\]$/.test(cardReserveTerms) || cardReserveTerms.length > 512
      : cardReserveTerms !== "" || cardReserveAccepted)
    || cancellationPolicies.length > 65_536
    || merchantTerms.length > (couplesBooking ? 2 : (concurrentServiceVariantIds ?? successiveServices ?? addOnServiceVariantIds).length + 1)
    || merchantTerms.some((value) => typeof value !== "string" || !/^[a-f0-9]{64}$/.test(value))
    || (expectedBookingStatus !== "" && expectedBookingStatus !== "REQUESTED" && expectedBookingStatus !== "CONFIRMED")) {
    throw new Error("Provide a valid public booking request.")
  }

  const attendee = parseBookingAttendee(formData)
  if (attendee && concurrentServiceVariantIds) throw new Error("Book a concurrent package for yourself.")
  const credit = readBookingCreditSelection(formData.get("bookingCredit"))
  if (credit && (!userId || attendee || couplesBooking || successiveServices || concurrentServiceVariantIds || addOnServiceVariantIds.length
    || replacement || waitlistOpeningId || cardReserveAccepted || merchantTerms.length !== 1
    || prepaymentTotal !== (prepaymentPolicyVersion === FULL_PREPAYMENT_POLICY && giftCreditAmountDue(credit) > 0
      ? String(giftCreditAmountDue(credit)) : ""))) {
    throw new Error("Choose booking credit for a single appointment for yourself.")
  }
  if (attendee && (!userId || replacement || waitlistOpeningId || mobileVisitAddress)) {
    throw new Error("Booking for someone else requires a new at-practice appointment and a purchaser account.")
  }
  if (couplesBooking && (!attendee || addOnServiceVariantIds.length)) {
    throw new Error("Choose another attendee for a couples visit without add-ons.")
  }
  const noticeChannel = formData.get("appointmentNoticeChannel")
  const guestAttendee = !couplesBooking && attendee?.attendeeKind === "GUEST"
  const noticeChoice = guestAttendee ? appointmentNoticeChoice("EMAIL", null, null, acceptsWaitlistSmsNumber)
    : !replacement && noticeChannel !== null ? appointmentNoticeChoice(noticeChannel,
      formData.get("appointmentNoticePhone"), formData.get("appointmentNoticeConsent"), acceptsWaitlistSmsNumber) : null
  if ((guestAttendee && noticeChannel !== null) || (!replacement && noticeChannel !== null && !noticeChoice)) {
    throw new Error("Choose a valid booking message preference.")
  }

  const startsAt = dateValue(startsAtValue)
  const clientIdentity = replacement ? {
    userId, practiceClientId: replacement.request.practiceClientId, guestEmail: normalizeEmail(replacement.guestEmail),
  } : publicBookingClientIdentity(formData, userId)
  if (replacement ? !userId && !clientIdentity.guestEmail : !publicBookingIdentityIsBounded(clientIdentity)) {
    throw new Error("Provide bounded public booking identity fields.")
  }

  const selection: PublicBookingRequestSelection = {
    requestId,
    primaryServiceVariantId,
    addOnServiceVariantIds,
    requestedPressureLevel,
    requestedStartsAt: startsAt.toISOString(),
    preferredProviderId,
    ...(fixedLocationId ? { fixedLocationId } : {}),
    ...(mobileVisitAddress ? { mobilePostalCode: mobileVisitAddress.postalCode } : {}),
  }
  // Entry metadata never participates in booking authority or creates a second request identity.
  const entryChannel = replacement || waitlistOpeningId || isAppointmentPilotPractice(practiceId) ? null
    : publicBookingEntryChannel(formData.get("entryToken"), practiceId, getAuthSecret())
  const owner = publicBookingRequestOwner(selection)
  return {
    userId,
    clientIdentity,
    noticeChoice,
    entryChannel,
    practiceId,
    primaryServiceVariantId,
    addOnServiceVariantIds,
    requestedPressureLevel,
    startsAt,
    preferredProviderId,
    expectedBookingStatus,
    cancellationPolicies,
    prepaymentPolicyVersion,
    prepaymentTotal,
    depositTerms,
    cardReserveTerms,
    waitlistOpeningId,
    selection: { ...selection, ...(mobileVisitAddress ? { mobileVisitAddress } : {}), waitlistOpeningId,
      sequenceOptionKey: submittedSequenceKey, merchantTerms: merchantTerms as string[], prepaymentPolicyVersion,
      prepaymentTotal, depositTerms, cardReserveTerms,
      attendee, couplesBooking, successiveServices, concurrentServiceVariantIds, replacement: replacement?.request, credit },
    owner,
    limiterOwner: userId
      ? { kind: "ACCOUNT_ID", value: userId }
      : { kind: "GUEST_EMAIL", value: clientIdentity.guestEmail ?? "" },
  }
}

/** Canonicalizes the immutable waitlist selection separately from caller identity. */
function preparePublicWaitlistRequest(
  formData: FormData,
  userId: string | null,
): PreparedPublicWaitlistRequest {
  const requestId = normalizePublicRequestId(formData.get("requestId"))
  const practiceId = fieldString(formData, "practiceId")
  const primaryServiceVariantId = fieldString(formData, "primaryServiceVariantId")
  const requestedCategoryId = fieldString(formData, "requestedCategoryId")
  const addOnServiceVariantIds = selectedAddOnVariantIds(formData)
  const requestedPressureLevel = normalizePressureLevel(fieldString(formData, "requestedPressureLevel"))
  const preferredProviderId = fieldString(formData, "preferredProviderId")
  const preferredStartsAtInput = formData.get("preferredStartsAt")
  const preferredStartsAtValue = preferredStartsAtInput === null ? "" : preferredStartsAtInput

  if (!requestId || !boundedPublicBookingIdentifier(practiceId) || !requestedPressureLevel) {
    throw new Error("Provide a valid public waitlist request.")
  }
  if (typeof preferredStartsAtValue !== "string") {
    throw new Error("Provide a canonical preferred waitlist start.")
  }

  let preferredStartsAt: Date | null = null
  if (preferredStartsAtValue) {
    preferredStartsAt = dateValue(preferredStartsAtValue)
    if (preferredStartsAt.toISOString() !== preferredStartsAtValue) {
      throw new Error("Provide a canonical preferred waitlist start.")
    }
  }

  const clientIdentity = publicBookingClientIdentity(formData, userId)
  if (!publicBookingIdentityIsBounded(clientIdentity)) {
    throw new Error("Provide bounded public booking identity fields.")
  }

  const selection: PublicWaitlistRequestSelection = {
    requestId,
    primaryServiceVariantId,
    ...(requestedCategoryId && { requestedCategoryId }),
    addOnServiceVariantIds,
    requestedPressureLevel,
    preferredStartsAt: preferredStartsAtValue,
    preferredProviderId,
  }
  const owner = publicWaitlistRequestOwner(selection)
  const preferences = waitlistPreferencesFromForm(formData, preferredProviderId)
  const notices = waitlistNoticeSelection(formData)
  const guestManagementToken = !userId && preferences ? fieldString(formData, "guestManagementToken") : null
  const guestManagementTokenHash = waitlistGuestTokenHash(guestManagementToken)
  if (((notices.smsConsentPhone || requestedCategoryId) && !preferences)
    || (preferences && (preferredStartsAt || (!userId && !guestManagementTokenHash)))) {
    throw new Error("Provide valid waitlist preferences and a private guest request.")
  }
  return {
    userId,
    clientIdentity,
    practiceId,
    primaryServiceVariantId,
    addOnServiceVariantIds,
    requestedPressureLevel,
    preferredProviderId,
    preferredStartsAt,
    selection: { ...selection, preferences, guestManagementTokenHash, notices },
    owner,
    guestManagementToken,
    limiterOwner: userId
      ? { kind: "ACCOUNT_ID", value: userId }
      : { kind: "GUEST_EMAIL", value: clientIdentity.guestEmail ?? "" },
  }
}

/** Compares the authoritative account or normalized guest owner stored on a public request row. */
function publicRequestCallerOwnsRow(
  existing: PublicRequestCallerRow,
  prepared: Pick<PreparedPublicRequest<unknown>, "userId" | "clientIdentity">,
): boolean {
  if (prepared.userId) {
    return existing.createdById === prepared.userId
      && existing.practiceClient?.userId === prepared.userId
  }
  return existing.createdById === null
    && existing.practiceClient?.userId === null
    && normalizeEmail(existing.practiceClient?.email) === prepared.clientIdentity.guestEmail
}

function prepaymentPath(appointmentId: string) {
  return APPOINTMENT_PAYMENT_PATH + "?appointment=" + encodeURIComponent(appointmentId)
}

function publicBookingPersistedSelectionMatches(
  existing: NonNullable<ExistingPublicBookingRequest>,
  selection: SelectedPublicBookingRequest,
): boolean {
  const replacement = selection.replacement
  if (replacement ? existing.replacement?.originalAppointmentId !== replacement.originalAppointmentId
    || existing.replacement.originalRevision !== replacement.originalRevision
    || existing.practiceClientId !== replacement.practiceClientId : Boolean(existing.replacement)) return false

  const redemption = existing.creditRedemption
  if (selection.credit ? !redemption || !matchesBookingCreditSelection(redemption, selection.credit)
    || redemption.reviewedPaymentPolicy !== selection.prepaymentPolicyVersion : Boolean(redemption)) return false

  if ((existing.waitlistOpeningClaim?.id ?? "") !== selection.waitlistOpeningId
    || (existing.prepayment?.policyVersion ?? redemption?.reviewedPaymentPolicy ?? "") !== selection.prepaymentPolicyVersion
    || (existing.prepayment ? String(existing.prepayment.amountCents) : "") !== selection.prepaymentTotal
    || (existing.prepayment?.depositTermsKey ?? "") !== selection.depositTerms
    || (existing.prepayment?.cardConsent?.termsKey ?? "") !== selection.cardReserveTerms
    || existing.requestedPressureLevel !== selection.requestedPressureLevel
    || Boolean(existing.couplesBooking) !== selection.couplesBooking
    || Boolean(existing.successiveVisitOptionKey) !== Boolean(selection.successiveServices)
    || Boolean(existing.concurrentPackageOptionKey) !== Boolean(selection.concurrentServiceVariantIds)
    || !Array.isArray(existing.appointments)
    || existing.appointments.length !== (selection.couplesBooking ? 2 : (selection.concurrentServiceVariantIds ?? selection.successiveServices ?? selection.addOnServiceVariantIds).length + 1)) {
    return false
  }

  const appointments = existing.appointments
  // Compare private destination and attendee snapshots only after verifying purchaser ownership.
  const savedDestination = readMobileVisitAddress(appointments[0]?.mobileVisitAddress)
  if (JSON.stringify(savedDestination) !== JSON.stringify(selection.mobileVisitAddress ?? null)) return false
  if (appointments.some((row, index) => {
    const attendee = selection.couplesBooking && index === 0 ? null : selection.attendee
    return (row.attendeeKind ?? null) !== (attendee?.attendeeKind ?? null)
      || (row.attendeeName ?? null) !== (attendee?.attendeeName ?? null)
      || (row.attendeeEmail ?? null) !== (attendee?.attendeeEmail ?? null)
  })) return false
  if (replacement && replacement.terms !== JSON.stringify([appointments[0]?.bookingLocation ?? null,
    appointments.map((row) => [row.serviceVariantId, row.servicePriceCents, row.serviceCurrency])])) return false
  if (appointments.some((appointment, index) => appointment.bookingGroupOrder !== index)
    || (appointments[0]?.fixedLocationId ?? "") !== (selection.fixedLocationId ?? "")) {
    return false
  }

  if (selection.concurrentServiceVariantIds) {
    return existing.concurrentPackageOptionKey === selection.sequenceOptionKey
      && appointments[0]?.serviceVariantId === selection.primaryServiceVariantId
      && (!selection.preferredProviderId || appointments[0]?.therapistId === selection.preferredProviderId)
      && originalBookingMerchantTermsMatch(existing, selection)
      && dateValue(appointments[0].startsAt).toISOString() === selection.requestedStartsAt
      && selection.concurrentServiceVariantIds.every((variantId, index) => appointments[index + 1]?.serviceVariantId === variantId)
  }
  if (selection.successiveServices) {
    return originalSuccessiveSelectionMatches(existing, selection, selection.successiveServices)
  }
  // Provider offers bind the original quote, including merchant terms, even after the catalog changes.
  if (existing.providerOfferOptionKey && (existing.providerOfferOptionKey !== selection.sequenceOptionKey
    || !originalBookingMerchantTermsMatch(existing, selection))) return false
  if (appointments[0]?.serviceVariantId !== selection.primaryServiceVariantId
    || (selection.preferredProviderId && appointments[0]?.therapistId !== selection.preferredProviderId)) {
    return false
  }
  try {
    if (dateValue(appointments[0].startsAt).toISOString() !== selection.requestedStartsAt) {
      return false
    }
    // Room-move versions belong to the accepted sequence, regardless of later catalog edits.
    if (existing.roomMoveOptionKey && existing.roomMoveOptionKey !== selection.sequenceOptionKey) return false
    // Older forms without a saved quote still use the original appointment snapshots.
    if (!existing.providerOfferOptionKey && !existing.roomMoveOptionKey && selection.sequenceOptionKey && sequenceOptionKey({
      startsAt: selection.requestedStartsAt,
      fixedLocationId: appointments[0].fixedLocationId ?? undefined,
      fixedLocationVersion: appointments[0].bookingLocationVersion?.toISOString(),
      mobileVisitKey: savedDestination && appointments[0].bookingLocationVersion
        ? mobileVisitKey(savedDestination.postalCode, appointments[0].bookingLocationVersion) : undefined,
      items: appointments.map((appointment) => ({
        providerUserId: appointment.therapistId,
        serviceVariantId: appointment.serviceVariantId,
        startsAt: dateValue(appointment.startsAt).toISOString(),
        endsAt: dateValue(appointment.endsAt).toISOString(),
      })),
    }) !== selection.sequenceOptionKey) {
      return false
    }
  } catch {
    return false
  }

  const actualAddOns = appointments.slice(1).map((appointment) => appointment.serviceVariantId).sort()
  const expectedAddOns = selection.couplesBooking ? [selection.primaryServiceVariantId] : [...selection.addOnServiceVariantIds].sort()
  return actualAddOns.length === expectedAddOns.length
    && actualAddOns.every((value, index) => value === expectedAddOns[index])
}

/** Replay against the accepted quote after an edit has replaced a live service snapshot. */
function originalSuccessiveSelectionMatches(
  existing: NonNullable<ExistingPublicBookingRequest>,
  selection: SelectedPublicBookingRequest,
  successiveServices: SuccessiveServiceChoice[],
) {
  const key = existing.successiveVisitOptionKey
  if (!key || key !== selection.sequenceOptionKey) return false
  let accepted: unknown
  try {
    accepted = JSON.parse(key)
  } catch {
    return false
  }
  if (!Array.isArray(accepted) || accepted[0] !== selection.requestedStartsAt || !Array.isArray(accepted[1])) return false
  const assignments = [{ serviceVariantId: selection.primaryServiceVariantId, providerId: selection.preferredProviderId }, ...successiveServices]
  const acceptedItems = accepted[1]
  if (acceptedItems.length !== assignments.length || !assignments.every(({ serviceVariantId, providerId }, index) => {
    const item = acceptedItems[index]
    return Array.isArray(item) && item[1] === serviceVariantId && item[0] === existing.appointments[index]?.therapistId
      && (!providerId || item[0] === providerId)
  })) return false

  return originalBookingMerchantTermsMatch(existing, selection)
}

/** Grouped booking replay uses the original collecting businesses after any permitted edit. */
function originalBookingMerchantTermsMatch(
  existing: NonNullable<ExistingPublicBookingRequest>,
  selection: SelectedPublicBookingRequest,
) {
  const terms = selection.merchantTerms
  if (!terms.length && !existing.prepayment && !existing.appointments.some((row) => row.originalStripeMerchantId || row.originalSquareMerchantId)) {
    return true
  }
  return terms.length === existing.appointments.length && existing.appointments.every((row, index) =>
    row.originalMerchantPracticeId && row.originalMerchantLabel && terms[index] === appointmentMerchantReviewKey({
      originalMerchantPracticeId: row.originalMerchantPracticeId, originalMerchantLabel: row.originalMerchantLabel,
      originalStripeMerchantId: row.originalStripeMerchantId, originalSquareMerchantId: row.originalSquareMerchantId,
    }))
}

/**
 * Classifies one bounded prefix hit from the shared identity proofs plus a
 * domain-specific immutable-selection comparison.
 */
function publicRequestReplayDecision<TRow extends PublicRequestCallerRow, TSelection>(
  existing: TRow | null,
  prepared: PreparedPublicRequest<TSelection>,
  persistedSelectionMatches: (row: TRow, selection: TSelection) => boolean,
): PublicBookingReplayDecision {
  if (!existing) return "MISS"
  return hasExactPublicRequestSelection(existing, prepared.owner)
    && existing.practiceId === prepared.practiceId
    && publicRequestCallerOwnsRow(existing, prepared)
    && persistedSelectionMatches(existing, prepared.selection)
    ? "REPLAY"
    : "CONFLICT"
}

async function trustedPublicBookingPath(
  practiceId: string,
  db: Pick<Prisma.TransactionClient, "practice"> | typeof prisma = prisma,
): Promise<string> {
  const practice = await db.practice.findUnique({
    where: { id: practiceId },
    select: {
      slug: true,
      publicBookingStateSlug: true,
      primaryBookingSlug: true,
      publicBookingSlug: true,
    },
  })
  if (!practice) throw new PublicBookingExpectedUnavailableError("SELECTION", "Public booking practice is unavailable.")
  const path = publicBookingPathForPractice(practice)
  if (!path) throw new PublicBookingExpectedUnavailableError("SELECTION", "Public booking path is unavailable.")
  return path
}

/** Only a successful insert or an exact, owner-verified replay may mint the receipt link. */
function bookingManagementReceipt(appointmentId: string | undefined, booking: {
  practiceId: string; practiceClientId: string; createdById: string | null
}, endsAt: Date, guestEmail?: string | null) {
  if (!appointmentId || !isClientBookingId(appointmentId)) return {}
  const managementHref = booking.createdById ? accountClientBookingHref(appointmentId)
    : guestClientBookingHref({ id: appointmentId, practiceId: booking.practiceId, practiceClientId: booking.practiceClientId }, endsAt, getAuthSecret(), guestEmail)
  return managementHref ? { managementHref } : {}
}

/** Uses saved client times and appointment approval states for an exact replay. */
function publicBookingReplayReceipt(
  existing: ExistingPublicBookingRequest,
): PublicBookingReceipt | undefined {
  if (!existing) return undefined
  if (existing.appointments.some(({ status }) => status === "CANCELLED")) throw new PublicBookingConflictError()
  const first = existing.appointments[0]
  const last = existing.appointments.at(-1)
  if (!first?.startsAt || !last?.endsAt) return undefined
  // A concurrent itinerary finishes when its longest service ends.
  const endsAt = existing.concurrentPackageOptionKey
    ? new Date(Math.max(...existing.appointments.map((appointment) => +appointment.endsAt))) : last.endsAt
  const location = bookedFixedLocation(first)
  const mobileAddress = readMobileVisitAddress(first.mobileVisitAddress)
  return {
    ...bookingManagementReceipt(first.id, existing, endsAt, existing.practiceClient?.email),
    ...(location ? { location } : {}),
    ...(existing.creditRedemption && { credit: bookingCreditReceipt(existing.creditRedemption) }),
    ...(existing.couplesBooking && { couplesBooking: true as const }),
    ...(existing.successiveVisitOptionKey && { successiveVisit: true as const }),
    ...(existing.concurrentPackageName && { concurrentPackage: existing.concurrentPackageName }),
    ...(mobileAddress && first.bookingTimezone ? { mobileVisit: { address: mobileAddress, timezone: first.bookingTimezone } } : {}),
    startsAt: first.startsAt.toISOString(),
    endsAt: endsAt.toISOString(),
    confirmed: existing.appointments.every(({ status }) => status === "CONFIRMED"),
  }
}

/** Recorded prepayments replay to their payment page, even if publication changed. */
async function publicBookingReplayOutcome(existing: ExistingPublicBookingRequest, practiceId: string, db: typeof prisma | Prisma.TransactionClient = prisma) {
  const prepaymentAppointmentId = existing?.prepayment?.anchorAppointmentId
  if (prepaymentAppointmentId) {
    return { publicBookingPath: prepaymentPath(prepaymentAppointmentId), prepaymentAppointmentId }
  }
  const receipt = publicBookingReplayReceipt(existing)
  return { publicBookingPath: await trustedPublicBookingPath(practiceId, db), receipt }
}

/** Recovers an exact replay that committed after the caller's prefix preflight. */
async function publicBookingReplayIfPresent(
  prepared: PreparedPublicBookingRequest,
) {
  const existing = await findPublicBookingRequest(prisma, prepared.owner)
  const replayDecision = publicRequestReplayDecision(existing, prepared, publicBookingPersistedSelectionMatches)
  if (replayDecision === "CONFLICT") throw new PublicBookingConflictError()
  return replayDecision === "REPLAY"
    ? publicBookingReplayOutcome(existing, prepared.practiceId)
    : null
}

function publicWaitlistPersistedSelectionMatches(
  existing: NonNullable<ExistingPublicWaitlistRequest>,
  selection: WaitlistSelection,
): boolean {
  if (existing.requestedPressureLevel !== selection.requestedPressureLevel
    || (existing.emailNotices ?? true) !== selection.notices.emailNotices
    || (existing.smsConsentPhone ?? null) !== selection.notices.smsConsentPhone
    || existing.primaryServiceVariantId !== (selection.primaryServiceVariantId || null)
    || (existing.requestedCategoryId ?? null) !== (selection.requestedCategoryId ?? null)
    || (existing.preferredProviderId ?? "") !== selection.preferredProviderId) {
    return false
  }

  const actualAddOns = [...existing.addOnServiceVariantIds].sort()
  const expectedAddOns = [...selection.addOnServiceVariantIds].sort()
  if (actualAddOns.length !== expectedAddOns.length
    || actualAddOns.some((value, index) => value !== expectedAddOns[index])) {
    return false
  }

  try {
    const actualPreferredStart = existing.preferredStartsAt
      ? dateValue(existing.preferredStartsAt).toISOString()
      : ""
    if (actualPreferredStart !== selection.preferredStartsAt
      || (existing.guestManagementTokenHash ?? null) !== selection.guestManagementTokenHash) return false
    if (!selection.preferences) return !existing.requestTimeZone && !existing.requestWindows
    const { windows, timeZone, providerPreference, preferredLocationId, locationPreference } = selection.preferences
    return existing.requestTimeZone === timeZone
      && existing.providerPreference === providerPreference
      && existing.preferredLocationId === preferredLocationId
      && existing.locationPreference === locationPreference
      && JSON.stringify(readWaitlistWindows(existing.requestWindows))
        === JSON.stringify(canonicalWaitlistWindows(windows, timeZone))
  } catch {
    return false
  }
}

/** Both inserts and exact replays can hand the original browser its management link. */
async function publicWaitlistSuccess(prepared: PreparedPublicWaitlistRequest, publicBookingPath: string) {
  if (!prepared.selection.preferences) return publicBookingSuccess(`${publicBookingPath}?waitlist=joined`)
  const managementPath = waitlistManagementPath(prepared.owner.id)
  if (prepared.guestManagementToken) {
    const cookieStore = await cookies()
    const guestCookieSettings = {
      httpOnly: true,
      sameSite: "lax" as const,
      secure: process.env.NODE_ENV === "production",
      maxAge: 400 * 24 * 60 * 60,
    }
    cookieStore.set(waitlistGuestCookieName(prepared.owner.id), prepared.guestManagementToken, {
      ...guestCookieSettings, path: managementPath,
    })
    const bookingCookie = waitlistGuestBookingCookie(prepared.owner.id, prepared.guestManagementToken)
    if (bookingCookie) cookieStore.set(bookingCookie)
  }
  return publicBookingSuccess(managementPath)
}

async function publicWaitlistReplayPathIfPresent(
  prepared: PreparedPublicWaitlistRequest,
): Promise<string | null> {
  const existing = await findPublicWaitlistRequest(prisma, prepared.owner)
  const replayDecision = publicRequestReplayDecision(existing, prepared, publicWaitlistPersistedSelectionMatches)
  if (replayDecision === "CONFLICT") throw new PublicBookingConflictError()
  return replayDecision === "REPLAY"
    ? trustedPublicBookingPath(prepared.practiceId)
    : null
}

function publicBookingClientIdentity(formData: FormData, userId: string | null): BookingClientIdentity {
  if (userId) {
    return { userId }
  }

  const guestName = fieldString(formData, "guestName")
  const guestEmail = normalizeEmail(fieldString(formData, "guestEmail"))
  const guestPhone = fieldString(formData, "guestPhone")

  if (!guestName) {
    throw new Error("Enter your name before requesting an appointment.")
  }
  if (!guestEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(guestEmail)) {
    throw new Error("Enter a valid email before requesting an appointment.")
  }
  if (!guestPhone) {
    throw new Error("Enter your phone number before requesting an appointment.")
  }

  return { userId: null, guestName, guestEmail, guestPhone }
}

/**
 * Resolves the canonical practice client for public booking writes without
 * requiring anonymous guests to create account records.
 */
async function ensureBookingPracticeClient(
  tx: Prisma.TransactionClient,
  practiceId: string,
  identity: BookingClientIdentity,
  verifiedGuestClientId?: string,
) {
  if (identity.practiceClientId) {
    const existing = await tx.practiceClient.findFirst({
      where: { id: identity.practiceClientId, practiceId },
      select: { id: true, userId: true },
    })
    if (!existing) {
      throw new Error("Choose an available practice client.")
    }
    return existing
  }

  if (!identity.userId) {
    const existingGuest = await tx.practiceClient.findFirst({
      where: {
        practiceId,
        userId: null,
        ...(verifiedGuestClientId ? { id: verifiedGuestClientId } : { email: identity.guestEmail }),
      },
      orderBy: { updatedAt: "desc" },
    })
    if (verifiedGuestClientId && !existingGuest) {
      throw new PublicBookingExpectedUnavailableError("SELECTION", "This waitlist opening is unavailable.")
    }
    if (existingGuest) {
      return tx.practiceClient.update({
        where: { id: existingGuest.id },
        data: {
          displayName: identity.guestName,
          email: identity.guestEmail,
          phone: identity.guestPhone,
        },
      })
    }

    return tx.practiceClient.create({
      data: {
        practiceId,
        userId: null,
        displayName: identity.guestName,
        email: identity.guestEmail,
        phone: identity.guestPhone,
      },
    })
  }

  const user = await tx.user.findUnique({
    where: { id: identity.userId },
    select: { name: true, email: true },
  })

  return tx.practiceClient.upsert({
    where: {
      practiceId_userId: {
        practiceId,
        userId: identity.userId,
      },
    },
    create: {
      practiceId,
      userId: identity.userId,
      displayName: user?.name ?? null,
      email: user?.email ?? null,
    },
    update: {
      displayName: user?.name ?? undefined,
      email: user?.email ?? undefined,
    },
  })
}

/**
 * Enforces provider booking policy gates for a candidate booking interval.
 * The same transaction context supplies provider limits, existing bookings,
 * capacity rules, and practice-local timezone data; this throws when rest-gap,
 * appointment-count, or massage-capacity constraints no longer allow the slot.
 */
export async function assertProviderBookingPolicyLimits({
  tx,
  practiceId,
  provider,
  policy,
  startsAt,
  endsAt,
  requestedPressureLevel,
  massageCapacityMinutes,
  timeZone,
  excludeAppointmentId,
}: {
  tx: Prisma.TransactionClient
  practiceId: string
  provider: {
    userId: string
    minRestMinutes?: number | null
    dailyAppointmentLimit?: number | null
    weeklyAppointmentLimit?: number | null
  }
  policy: { dailyAppointmentLimit?: number | null }
  startsAt: Date
  endsAt: Date
  requestedPressureLevel: number
  massageCapacityMinutes: number
  timeZone: string
  excludeAppointmentId?: string
}) {
  const existingBookings = await readProviderBookingWorkload(tx, {
    practiceId, providerUserIds: [provider.userId], earliestStart: startsAt, now: new Date(), excludeAppointmentId,
  })
  const capacityRules = await tx.providerBookingCapacityRule.findMany({
    where: { practiceId, providerUserId: provider.userId, active: true },
  })

  if (hasRestGapConflict({
    startsAt,
    endsAt,
    minRestMinutes: provider.minRestMinutes ?? 0,
    existingBookings,
  })) {
    throw new PublicBookingExpectedUnavailableError("CAPACITY", "Provider rest gap is no longer available.")
  }

  const limitState = providerAppointmentLimitAllows({
    providerUserId: provider.userId,
    startsAt,
    dailyAppointmentLimit: provider.dailyAppointmentLimit ?? policy.dailyAppointmentLimit ?? null,
    weeklyAppointmentLimit: provider.weeklyAppointmentLimit ?? null,
    existingBookings,
    timeZone,
  })
  if (!limitState.allowed) {
    throw new PublicBookingExpectedUnavailableError("CAPACITY", "Provider booking limit is no longer available.")
  }

  const capacityState = capacityAllowsBooking({
    providerUserId: provider.userId,
    startsAt,
    requestedPressureLevel,
    massageCapacityMinutes,
    capacityRules,
    existingBookings,
    timeZone,
  })
  if (!capacityState.allowed) {
    throw new PublicBookingExpectedUnavailableError("CAPACITY", "Provider massage capacity is no longer available.")
  }
}

/**
 * Revalidates the selected public sequence, then writes every appointment in
 * one transaction with fresh locking, availability, conflict, and capacity checks.
 */
async function createBookingSequenceMutation({
  userId,
  clientIdentity,
  practiceId,
  primaryServiceVariantId,
  addOnServiceVariantIds,
  requestedPressureLevel,
  startsAt,
  preferredProviderId = "",
  practiceClientId,
  forceStatus,
  waitlistEntryId,
  staffFixedLocationId,
  guestWaitlistProofs,
  guestOpeningToken,
  publicRequest,
  networkIdentifier,
}: {
  userId: string | null
  clientIdentity?: BookingClientIdentity
  practiceId: string
  primaryServiceVariantId: string
  addOnServiceVariantIds: string[]
  requestedPressureLevel: number
  startsAt: Date
  preferredProviderId?: string
  practiceClientId?: string
  forceStatus?: "CONFIRMED"
  waitlistEntryId?: string
  staffFixedLocationId?: string
  guestWaitlistProofs?: ReadonlyMap<string, string>
  guestOpeningToken?: string
  publicRequest?: PreparedPublicBookingRequest
  networkIdentifier?: string
}) {
  const mutate = async (tx: Prisma.TransactionClient) => {
    const privateConversion = !publicRequest && isAppointmentPilotPractice(practiceId)
    const access = publicRequest ? await appointmentPilotBookingAccess(tx, practiceId, userId)
      : privateConversion ? "private" : "public"
    if (access === "denied") throw new PublicBookingExpectedUnavailableError("POLICY", "Client scheduling is unavailable for this practice.")
    if (publicRequest) await acquirePublicRequestLock(tx, publicRequest.owner)
    const openingId = publicRequest?.waitlistOpeningId
    const replacement = publicRequest?.selection.replacement
    const mobileAddress = publicRequest?.selection.mobileVisitAddress
    const notice = openingId ? await readWaitlistOpening(tx, openingId, {
      userId, guestEmail: userId ? undefined : clientIdentity?.guestEmail, guestBrowserToken: guestOpeningToken,
    }) : null
    if (openingId && (!notice || (replacement && !waitlistOpeningMatchesReplacement(notice, { ...replacement, practiceId })))) {
      throw new PublicBookingExpectedUnavailableError("SELECTION", "This waitlist opening is unavailable.")
    }
    if (publicRequest) {
      const existing = await findPublicBookingRequest(tx, publicRequest.owner)
      const replayDecision = publicRequestReplayDecision(
        existing,
        publicRequest,
        publicBookingPersistedSelectionMatches,
      )
      if (replayDecision === "CONFLICT") throw new PublicBookingConflictError()
      if (replayDecision === "REPLAY") {
        return {
          ...await publicBookingReplayOutcome(existing, practiceId, tx),
          outcome: "REPLAY" as const,
          createdEventIds: [] as string[],
        }
      }
      if (!publicRequest.selection.sequenceOptionKey || !publicRequest.expectedBookingStatus) {
        throw new PublicBookingExpectedUnavailableError("SELECTION", "Choose an available booking sequence.")
      }

      const limiterDecision = await consumeOperationalRateLimitInTransaction({
        operation: "BOOKING_CREATE",
        networkIdentifier: networkIdentifier ?? "",
        practiceId,
        owner: publicRequest.limiterOwner,
        transaction: tx,
      })
      if (!limiterDecision.allowed) {
        return { outcome: "LIMITED" as const, limiterDecision }
      }
    }
    if (!(await hasPracticeClientScheduling(tx, practiceId))) {
      throw new PublicBookingExpectedUnavailableError("POLICY", "Client scheduling is unavailable for this practice.")
    }

    // Staff authorize the conversion; the current entry identifies the appointment recipient.
    const staffWaitlistEntry = waitlistEntryId ? await tx.bookingWaitlistEntry.findFirst({
      where: { id: waitlistEntryId, practiceId, practiceClientId, practiceClient: { practiceId }, ...openWaitlistEntryWhere(new Date()) },
      select: {
        practiceClientId: true, practiceClient: { select: { userId: true } },
        preferredLocationId: true, locationPreference: true,
      },
    }) : null
    if (waitlistEntryId && !staffWaitlistEntry) throw new Error("Choose an open waitlist entry.")

    let exactOpening: Parameters<typeof publicBookingSequenceOptions>[0]["exactOpening"]
    if (publicRequest?.waitlistOpeningId) {
      const selection = notice && !notice.claimedBookingGroupId && waitlistOpeningSelection(notice)
      if (!selection || selection.practiceId !== practiceId || selection.primaryServiceVariantId !== primaryServiceVariantId
        || JSON.stringify(selection.addOnServiceVariantIds) !== JSON.stringify(addOnServiceVariantIds)
        || selection.requestedPressureLevel !== requestedPressureLevel || selection.preferredProviderId !== preferredProviderId
        || selection.fixedLocationId !== publicRequest.selection.fixedLocationId
        || selection.exactOpening.startsAt !== startsAt.toISOString()
        || selection.exactOpening.optionKey !== publicRequest.selection.sequenceOptionKey) {
        throw new PublicBookingExpectedUnavailableError("SELECTION", "This waitlist opening is unavailable.")
      }
      exactOpening = {
        ...selection.exactOpening,
        ...heldWaitlistResources(notice?.timedOffer?.reservations),
      }
    }

    // Check the submitted visit even when earlier openings fill the public results.
    const concurrentServiceVariantIds = publicRequest?.selection.concurrentServiceVariantIds
    const successiveServices = publicRequest?.selection.successiveServices
    const verifiedPracticeClientId = notice?.entry.practiceClientId ?? staffWaitlistEntry?.practiceClientId
    const context = await publicBookingSequenceOptions({
      practiceId,
      ...(successiveServices && { successiveServices, successiveStartsAt: startsAt.toISOString() }),
      ...(concurrentServiceVariantIds && { concurrentServiceVariantIds, concurrentStartsAt: startsAt.toISOString() }),
      primaryServiceVariantId,
      addOnServiceVariantIds,
      requestedPressureLevel,
      preferredProviderId,
      viewerUserId: userId,
      verifiedPracticeClientId,
      eligibilityUserId: staffWaitlistEntry ? staffWaitlistEntry.practiceClient.userId : userId,
      maxOptions: PUBLIC_SEQUENCE_PICKER_MAX_OPTIONS,
      exactOpening,
      fixedLocationId: publicRequest?.selection.fixedLocationId ?? staffFixedLocationId,
      couplesBooking: publicRequest?.selection.couplesBooking,
      mobilePostalCode: mobileAddress?.postalCode,
      requireFixedLocation: Boolean(publicRequest && !exactOpening),
      draftPreview: access === "private",
      db: tx,
    })
    if (!userId && !context.allowGuestBooking) {
      throw new PublicBookingExpectedUnavailableError(
        "POLICY",
        "Sign in before requesting an appointment with this practice.",
      )
    }
    const requestedStart = startsAt.toISOString()
    // New bookings preserve both the selected sequence and its displayed approval mode.
    // A committed replay can succeed after the appointment is approved.
    const option = context.options.find((candidate) => candidate.startsAt === requestedStart
      && (!publicRequest || (candidate.status === publicRequest.expectedBookingStatus
        && Boolean(candidate.couplesBooking) === publicRequest.selection.couplesBooking
        && Boolean(candidate.successiveVisit) === Boolean(successiveServices)
        && Boolean(candidate.concurrentPackage) === Boolean(concurrentServiceVariantIds)
        && sequenceOptionKey(candidate) === publicRequest.selection.sequenceOptionKey)))
    if (!option) {
      throw new PublicBookingExpectedUnavailableError("SELECTION", "Choose an available booking sequence.")
    }
    if (notice && !appointmentMatchesWaitlistRequirements(notice.entry, {
      startsAt: option.startsAt, endsAt: option.endsAt, providerId: option.items[0].providerUserId,
      locationId: option.fixedLocationId ?? (context.practice.publicLocationLabel ? practiceId : ""),
    })) {
      throw new PublicBookingExpectedUnavailableError("SELECTION", "This waitlist opening is unavailable.")
    }
    if (notice?.timedOffer && !sameWaitlistReservations(
      notice.timedOffer.reservations, reservationsForWaitlistOption(option),
    )) {
      throw new PublicBookingExpectedUnavailableError("SELECTION", "This waitlist opening is unavailable.")
    }

    await lockPractitionerCalendar(tx, option.items.map((item) => item.providerUserId))

    const paymentMode = await lockedBookingPaymentMode(tx, practiceId)
    // Publication may write only the policy row. Lock it as well as the practice
    // so a client booking can retry against changed admission rules.
    await tx.$queryRaw`SELECT id FROM "BookingPolicy" WHERE "practiceId" = ${practiceId} FOR SHARE`
    const concurrentProviderPolicies = new Map<string, { minRestMinutes: number; dailyAppointmentLimit: number | null; weeklyAppointmentLimit: number | null }>()
    let schedulingPolicy = context.policy
    if (option.concurrentPackage) {
      const providerIds = option.items.map(({ providerUserId }) => providerUserId)
      // Provider preference edits can also update the policy row. Read their
      // current limits in that order after the practice and Calendar locks.
      await tx.$queryRaw(Prisma.sql`
        SELECT "providerUserId" FROM "ProviderBookingPolicy"
        WHERE "practiceId" = ${practiceId} AND "providerUserId" IN (${Prisma.join(providerIds)})
        ORDER BY "providerUserId" FOR SHARE
      `)
      const [policy, rows] = await Promise.all([
        tx.bookingPolicy.findUnique({ where: { practiceId } }),
        tx.providerBookingPolicy.findMany({ where: { practiceId, providerUserId: { in: providerIds } } }),
      ])
      schedulingPolicy = normalizeBookingPolicy(policy)
      const providerPolicies = new Map(rows.map((row) => [row.providerUserId, row]))
      if (policy?.enabled !== true || (!userId && policy.requireClientAccount)
        || (!preferredProviderId && policy.anyProviderEnabled === false)
        || schedulingPolicy.clientEligibility !== context.policy.clientEligibility
        || schedulingPolicy.minNoticeMinutes !== context.policy.minNoticeMinutes
        || schedulingPolicy.maxAdvanceDays !== context.policy.maxAdvanceDays
        || bookingStatusForApprovalMode(policy.approvalMode) !== option.status
        || providerIds.some((id) => !isPublicBookingProvider(schedulingPolicy.publicRosterConfigured, providerPolicies.get(id))
          || (!userId && providerPolicies.get(id)?.requireClientAccount))) {
        throw new PublicBookingExpectedUnavailableError("SELECTION", "The package booking policy changed. Review the available times.")
      }
      for (const [id, row] of providerPolicies) concurrentProviderPolicies.set(id, row)
    }
    const venue = context.fixedLocation
    const mobileVisit = context.mobileVisit
    let admitsMobileVisit: ReturnType<typeof mobileVisitAvailability> | null = null
    if (mobileAddress) {
      // Publication and coverage may have changed while the provider lock was acquired.
      const current = await tx.practiceMobileVisitSettings.findUnique({ where: { practiceId }, include: { practice: { select: { timezone: true } } } })
      if (!current?.published || current.updatedAt.getTime() !== mobileVisit?.updatedAt.getTime()
        || current.travelMinutes !== mobileVisit.travelMinutes || current.practice.timezone !== context.practice.timezone
        || !current.postalCodes.includes(mobileAddress.postalCode) || !current.serviceVariantIds.includes(primaryServiceVariantId)
        || !current.providerIds.includes(option.items[0].providerUserId)) {
        throw new PublicBookingExpectedUnavailableError("SELECTION", "Choose an available mobile visit.")
      }
      admitsMobileVisit = mobileVisitAvailability(context.practice.timezone, current.weeklyHours)
    }
    const attendee = publicRequest?.selection.attendee
    if (attendee && context.policy.clientEligibility !== "ANY_CLIENT") {
      throw new PublicBookingExpectedUnavailableError("SELECTION", "Contact the practice to book for someone else.")
    }
    const couplesBooking = option.couplesBooking === true
    if (attendee) {
      // Practice and provider settings writers take the conflicting practice lock.
      const [currentPolicy, providerPolicies] = await Promise.all([
        tx.bookingPolicy.findUnique({ where: { practiceId }, select: {
          enabled: true, allowBookingForOthers: true, requireClientAccount: true, confirmationDelayMinutes: true, reminderLeadMinutes: true,
        } }),
        tx.providerBookingPolicy.findMany({ where: {
          practiceId, providerUserId: { in: option.items.map(({ providerUserId }) => providerUserId) },
        }, select: { requireClientAccount: true } }),
      ])
      if (access !== "public" || !currentPolicy?.enabled || !attendeeBookingAllowed(userId, currentPolicy, providerPolicies)
        || (attendee.attendeeKind === "GUEST" && currentPolicy.confirmationDelayMinutes === null && currentPolicy.reminderLeadMinutes === null)) {
        throw new PublicBookingExpectedUnavailableError("SELECTION", "Booking for someone else is unavailable for this appointment.")
      }
    }
    if (staffWaitlistEntry && userId) {
      const access = await assertCalendarLocationChange(tx, practiceId, userId, venue?.id ?? null)
      if (access.role === "THERAPIST" && option.items.some((item) => item.providerUserId !== userId)) {
        throw new Error("Therapists can only convert waitlist requests to their own schedule.")
      }
      const preferredLocationId = staffWaitlistEntry.preferredLocationId === practiceId ? null : staffWaitlistEntry.preferredLocationId
      if (!allowsCalendarLocation(access.view, preferredLocationId)
        || !waitlistLocationChoices(staffWaitlistEntry, context.practice).includes(venue?.id ?? null)) {
        throw new Error("Choose an open waitlist entry.")
      }
    }
    const admitsFixedVenue = venue && fixedLocationAvailability(venue)
    if (venue || (publicRequest && !exactOpening && !mobileAddress)) {
      // Locations are edited under the same practice lock. Recheck publication and reviewed terms.
      const current = await tx.practiceFixedLocation.findFirst({
        where: { practiceId, published: true, ...(venue ? { id: venue.id } : {}) },
        select: { updatedAt: true },
      })
      if (venue ? current?.updatedAt.getTime() !== venue.updatedAt.getTime() : current) {
        throw new PublicBookingExpectedUnavailableError("SELECTION", "Choose an available booking location.")
      }
    }
    if (privateConversion && (!userId || !await isCurrentAppointmentPilotActor(tx, "owner", userId, practiceId))) {
      throw new PublicBookingExpectedUnavailableError("POLICY", "Client scheduling is unavailable for this practice.")
    }
    const requiresCardReserve = paymentMode === "CARD_TO_RESERVE"
    const requiresDeposit = paymentMode === "DEPOSIT"
    const policyVersion = requiresCardReserve ? CARD_RESERVE_POLICY : requiresDeposit ? BOOKING_DEPOSIT_POLICY : FULL_PREPAYMENT_POLICY
    const credit = publicRequest?.selection.credit
    if (credit && (!userId || option.items.length !== 1 || (paymentMode != null
      && paymentMode !== "PAY_AT_APPOINTMENT" && paymentMode !== "FULL_PREPAYMENT"))) {
      throw new BookingCreditUnavailableError()
    }
    // A prepaid unit can settle the full service price. Deposit and card policies have separate consent and checkout.
    const publishedPrepayment = requiresOnlineBookingPayment(paymentMode)
    const requiresPrepayment = publishedPrepayment && (!credit || giftCreditAmountDue(credit) > 0)
    if (requiresPrepayment && !canStartStripeAppointmentPayment("buyer", userId, practiceId)) {
      throw new PublicBookingExpectedUnavailableError("POLICY", "Online booking payment is unavailable for this practice.")
    }
    // The transaction holds the practice fence while reading the policy used for the final quote.
    const depositPolicy = requiresDeposit ? bookingDepositPolicy(await tx.practice.findUniqueOrThrow({
      where: { id: practiceId }, select: { bookingDepositFixedCents: true, bookingDepositBasisPoints: true },
    })) : null
    const cardReserveSettings = requiresCardReserve ? await tx.practice.findUniqueOrThrow({ where: { id: practiceId } }) : null
    const cardTerms = cardReserveSettings && practiceCardReserveTerms(cardReserveSettings)
    // Only the recipient's validated exact opening qualifies. Ordinary bookings can resolve
    // matching waitlist entries after confirmation without acquiring a waiver.
    const waitlistFeeWaiverOpeningId = cardReserveSettings?.waiveWaitlistBookingFees && notice ? notice.id : null
    if (publishedPrepayment ? (!publicRequest || !userId || publicRequest.prepaymentPolicyVersion !== policyVersion
      || publicRequest.selection.merchantTerms.length !== option.items.length)
      : Boolean(publicRequest?.prepaymentPolicyVersion)) {
      throw new PublicBookingExpectedUnavailableError("SELECTION", "The practice payment policy changed. Review the current payment terms.")
    }
    const paymentConfig = requiresPrepayment ? appointmentStripeCreationConfig() : null
    const square = requiresPrepayment ? squareConfig() : null
    const status = requiresPrepayment ? "REQUESTED" : forceStatus ?? option.status as "REQUESTED" | "CONFIRMED"
    const groupStatus = status === "CONFIRMED" ? "CONFIRMED" : "REQUESTED"
    const variantById = new Map(context.variants.map((variant) => [variant.id, variant]))
    const providerById = new Map(context.providers.map((provider) => [provider.userId, provider]))
    const scheduledItems = option.items.map((item) => {
      const variant = variantById.get(item.serviceVariantId)
      const provider = providerById.get(item.providerUserId)
      if (!variant) {
        throw new PublicBookingExpectedUnavailableError("SELECTION", "Choose available booking services.")
      }
      if (!provider) {
        throw new PublicBookingExpectedUnavailableError("SELECTION", "Choose an available booking provider.")
      }
      return {
        item, variant, provider, therapistId: item.providerUserId,
        startsAt: dateValue(item.occupiedStartsAt), endsAt: dateValue(item.occupiedEndsAt),
      }
    })
    if (option.concurrentPackage && (scheduledItems.length < 2
      || new Set(scheduledItems.map(({ therapistId }) => therapistId)).size !== scheduledItems.length
      || scheduledItems.some(({ item }) => item.startsAt !== requestedStart))) {
      throw new PublicBookingExpectedUnavailableError("SELECTION", "Choose a time for the whole concurrent package.")
    }
    if (couplesBooking) {
      const [lead, partner] = scheduledItems
      if (!lead || !partner || scheduledItems.length !== 2 || lead.therapistId === partner.therapistId
        || +lead.startsAt !== +partner.startsAt || +lead.endsAt !== +partner.endsAt) {
        throw new PublicBookingExpectedUnavailableError("SELECTION", "Choose an available couples visit.")
      }
    }
    const claimDeadline = notice ? waitlistClaimDeadline({
      startsAt, occupiedStart: scheduledItems[0].startsAt, paid: requiresPrepayment,
      noticeMinutes: context.policy.waitlistMinNoticeMinutes ?? context.policy.minNoticeMinutes,
      manualApproval: option.status === "REQUESTED",
    }) : null
    if (claimDeadline && new Date() >= claimDeadline) {
      throw new PublicBookingExpectedUnavailableError("SELECTION", "This waitlist opening is unavailable.")
    }
    const cancellationPolicies = scheduledItems.map(({ variant }) => [variant.id, variant.serviceType.cancellationPolicy ?? null])
    const hasCancellationTerms = cancellationPolicies.some(([, policy]) => Boolean(policy?.trim()))
    // Client submissions accept the currently published terms. Staff conversions do not use the client form.
    if (publicRequest && (replacement || hasCancellationTerms || publicRequest.cancellationPolicies)
      && publicRequest.cancellationPolicies !== JSON.stringify(cancellationPolicies)) {
      throw new PublicBookingExpectedUnavailableError("SELECTION", "The cancellation policy changed. Review the current booking terms.")
    }
    if (replacement) {
      const { publicLocationLabel } = await tx.practice.findUniqueOrThrow({ where: { id: practiceId }, select: { publicLocationLabel: true } })
      const terms = JSON.stringify([venue?.name ?? publicLocationLabel, scheduledItems.map(({ variant }) => [
        variant.id, variant.priceCents, variant.currency,
      ])])
      if (replacement.terms !== terms) {
        throw new PublicBookingExpectedUnavailableError("SELECTION", "The appointment terms changed. Review the current details.")
      }
    }
    // The hold must expire before any provider starts the package, including prep.
    const firstOccupiedStart = option.concurrentPackage
      ? new Date(Math.min(...scheduledItems.map(({ startsAt }) => +startsAt))) : scheduledItems[0].startsAt
    const expiresAt = requiresPrepayment ? prepaymentDeadline(firstOccupiedStart) : null
    if (requiresPrepayment && ((!paymentConfig && !square?.enabled) || !expiresAt)) {
      throw new PublicBookingExpectedUnavailableError("SELECTION", "This appointment cannot open a complete online payment window.")
    }
    const currentVariants = await lockServiceResourceCatalog(tx, practiceId, [...variantById.keys()])
    if (option.concurrentPackage) {
      const lead = currentVariants.find(({ id }) => id === primaryServiceVariantId)
      if (lead?.concurrentPackageName !== option.concurrentPackage
        || JSON.stringify(lead.concurrentPackageVariantIds) !== JSON.stringify(concurrentServiceVariantIds)) {
        throw new PublicBookingExpectedUnavailableError("SELECTION", "The package changed. Review the current booking details.")
      }
    }
    const requirements = scheduledItems.map(({ variant, startsAt, endsAt, item }) => {
      const current = currentVariants.find(({ id }) => id === variant.id)
      if (!current || +current.updatedAt !== +variant.updatedAt || +current.serviceType.updatedAt !== +variant.serviceType.updatedAt
        || !current.clientVisible || !current.serviceType.clientVisible
        || (couplesBooking && !current.serviceType.couplesBooking)) {
        throw new PublicBookingExpectedUnavailableError("SELECTION", "The service changed. Review the current booking details.")
      }
      const required = serviceResourceWindowRequirements(current, practiceId, { startsAt, endsAt, clientStartsAt: dateValue(item.startsAt) })
      if ((mobileVisit && required.length) || (couplesBooking && required.length !== 1)) {
        throw new PublicBookingExpectedUnavailableError("SELECTION", "Choose an available booking service.")
      }
      return required
    })
    await sweepAppointmentSchedulingPrepayments(tx, scheduledItems.map((scheduled, index) => ({
      ...scheduled, resourceIds: requirements[index].flatMap(({ candidates }) => candidates),
    })))
    await lockAppointmentSchedulingBusySources(tx, scheduledItems.map(({ therapistId }) => therapistId))
    const allocations = await allocateLockedCalendarResourceWindows(tx, practiceId,
      (couplesBooking ? scheduledItems.slice(0, 1) : scheduledItems).map(({ startsAt, endsAt }, index) => ({
        startsAt, endsAt, requirements: requirements[index], heldIds: exactOpening?.heldResourceIds?.[index],
        heldWindows: exactOpening?.heldResourceWindows?.[index],
      })), exactOpening?.heldNoticeId, Boolean(option.concurrentPackage))
    const allocatedItems = scheduledItems.map((scheduled, index) => {
      const resourceBookings = allocations[couplesBooking ? 0 : index]
      return { ...scheduled, resourceBookings, resourceIds: resourceBookings.map(({ resourceId }) => resourceId) }
    })
    const staffRecipients = await tx.practiceMembership.findMany({
      where: {
        practiceId,
        role: { in: ["OWNER", "STAFF"] },
      },
      select: { userId: true, role: true, calendarAccessOverride: true, practice: { select: { calendarRoleDefaults: true } } },
    })
    const staffWithVisibility = staffRecipients.filter((member) => allowsCalendarLocation(calendarAccessForMember(member).view, venue?.id ?? null))
    const createdEventIds: string[] = []
    let couplesLeadEventId: string | undefined
    let receiptAppointmentId: string | undefined
    let creditReceipt: BookingCreditReceipt | undefined
    const prepaidRows: Array<{ appointmentId: string; amountCents: number | null; currency: string | null; merchantRef: string }> = []
    let frozenMerchant: { paymentProvider: "STRIPE" | "SQUARE"; merchantRef: string; merchantAccountId: string;
      sellerIdentityKey: string; livemode: boolean; squareLocationId?: string; squareLocationName?: string } | undefined
    let squareConsentSeller: string | undefined

    // Guest notice claims bind to the entry even when another local client shares the email.
    const verifiedGuestOpening = notice && !userId ? notice : null
    const practiceClient = await ensureBookingPracticeClient(tx, practiceId, clientIdentity ?? { userId, practiceClientId },
      verifiedGuestOpening?.entry.practiceClientId)
    if (attendee?.attendeeEmail && userId) {
      const purchaser = await tx.user.findUnique({ where: { id: userId }, select: { email: true } })
      if (attendee.attendeeEmail === normalizeEmail(purchaser?.email)) {
        throw new PublicBookingExpectedUnavailableError("SELECTION", "Use a separate email for the guest’s attendance notices.")
      }
    }
    const verifiedGuestWaitlistEntryIds = await verifiedGuestBookingWaitlistEntries(tx, practiceId, practiceClient.id, guestWaitlistProofs)
    if (verifiedGuestOpening && !verifiedGuestWaitlistEntryIds.includes(verifiedGuestOpening.entryId)) {
      verifiedGuestWaitlistEntryIds.push(verifiedGuestOpening.entryId)
    }
    const bookingGroup = await tx.bookingGroup.create({
      data: {
        ...(publicRequest ? { id: publicRequest.owner.id } : {}),
        practiceId,
        practiceClientId: practiceClient.id,
        verifiedGuestWaitlistEntryIds,
        createdById: userId,
        requestedPressureLevel,
        status: groupStatus,
        ...(couplesBooking && { couplesBooking: true }),
        ...(publicRequest?.entryChannel && { entryChannel: publicRequest.entryChannel }),
        ...(publicRequest && option.providerOffer && { providerOfferOptionKey: publicRequest.selection.sequenceOptionKey }),
        ...(publicRequest && !option.providerOffer && !option.successiveVisit && !option.concurrentPackage
          && option.items.some(({ roomMoveVersion }) => roomMoveVersion)
          && { roomMoveOptionKey: publicRequest.selection.sequenceOptionKey }),
        ...(option.successiveVisit && { successiveVisitOptionKey: sequenceOptionKey(option) }),
        ...(option.concurrentPackage && { concurrentPackageOptionKey: sequenceOptionKey(option), concurrentPackageName: option.concurrentPackage }),
      },
    })

    if (waitlistEntryId) {
      const activeWaitlist = openWaitlistEntryWhere(new Date())
      const opening = await tx.bookingWaitlistEntry.findFirst({
        where: { ...activeWaitlist, id: waitlistEntryId, practiceId, practiceClientId: practiceClient.id },
        select: { preferredProviderId: true, providerPreference: true,
          preferredLocationId: true, locationPreference: true, requestWindows: true },
      })
      if (!opening || !appointmentMatchesWaitlistRequirements(opening, {
        startsAt: option.startsAt, endsAt: option.endsAt,
        providerId: option.items[0].providerUserId,
        locationId: venue?.id ?? (context.practice.publicLocationLabel ? practiceId : ""),
      })) {
        throw new PublicBookingExpectedUnavailableError("SELECTION", "Choose an open entry and a time that fits its requirements.")
      }
    }

    for (const [index, { item, variant, provider, startsAt: itemStartsAt, endsAt: itemEndsAt, resourceIds, resourceBookings }] of allocatedItems.entries()) {
      const snapshot = serviceSnapshotForCreate(variant)
      await lockAppointmentSchedulingRows(tx, {
        practiceId,
        therapistId: item.providerUserId,
        resourceIds,
        startsAt: itemStartsAt,
        endsAt: itemEndsAt,
        practitionerLocked: true,
        sequenceLocksHeld: true,
        requirePracticeTherapist: true,
      })
      const ownership = await snapshotAppointmentOwnership(tx, practiceId, item.providerUserId)
      // The public opt-in applies only to Stripe. Keep the frozen seller and the Square pilot gate.
      const startPayment = ownership.originalSquareMerchantId ? canStartAppointmentPilotPayment : canStartStripeAppointmentPayment
      if (requiresPrepayment && !startPayment("buyer", userId, practiceId, ownership.originalMerchantPracticeId)) {
        throw new PublicBookingExpectedUnavailableError("POLICY", "Online booking payment is unavailable for this collecting business.")
      }
      // An older form without merchant terms can book only when it requires
      // no online payment and the selected provider still has no processor.
      const merchantTerms = publicRequest?.selection.merchantTerms
      if (merchantTerms && (requiresPrepayment || ownership.originalStripeMerchantId || ownership.originalSquareMerchantId || merchantTerms.length)
        && (merchantTerms.length !== option.items.length || merchantTerms[index] !== appointmentMerchantReviewKey(ownership))) {
        throw new PublicBookingExpectedUnavailableError("SELECTION", "The collecting business changed. Refresh times to review it before booking.")
      }
      if (requiresPrepayment && ownership.originalSquareMerchantId) {
        const merchant = await tx.practiceSquareMerchant.findUnique({ where: { practiceId: ownership.originalMerchantPracticeId } })
        const sellerIdentityKey = merchant && squareBookingSellerKey(merchant)
        if (!merchant || merchant.id !== ownership.originalSquareMerchantId || !merchant.merchantId || !merchant.locationId
          || !merchant.locationName || !merchant.sellerName || merchant.sellerName !== ownership.originalMerchantLabel
          || !sellerIdentityKey || !merchant.confirmedById || !squareBookingRouteReady(merchant, square, requiresCardReserve)) {
          throw new PublicBookingExpectedUnavailableError("SELECTION", "Online payment is unavailable for the selected collecting business.")
        }
        const sellerOwner = await tx.practiceMembership.findFirst({
          where: { practiceId: merchant.practiceId, userId: merchant.confirmedById, role: "OWNER" }, select: { id: true },
        })
        if (!sellerOwner) throw new PublicBookingExpectedUnavailableError("SELECTION", "Online payment is unavailable for the selected collecting business.")
        if (merchant.practiceId !== practiceId) {
          const member = await tx.practiceMembership.findUnique({
            where: { practiceId_userId: { practiceId, userId: item.providerUserId } },
            select: { prepaymentPolicyKey: true, cardReservePolicyKey: true, depositPolicyKey: true },
          })
          const accepted = cardTerms ? member?.cardReservePolicyKey
            : requiresDeposit ? member?.depositPolicyKey : member?.prepaymentPolicyKey
          const currentTerms = cardTerms || depositPolicy || undefined
          if (!accepted || accepted !== squarePractitionerPolicyKey(merchant, currentTerms)) {
            throw new PublicBookingExpectedUnavailableError("SELECTION", "The practitioner has yet to accept the practice payment policy.")
          }
        }
        if (frozenMerchant && (frozenMerchant.paymentProvider !== "SQUARE" || frozenMerchant.merchantRef !== merchant.id
          || frozenMerchant.sellerIdentityKey !== sellerIdentityKey)) {
          throw new PublicBookingExpectedUnavailableError("SELECTION", "Choose services that can be paid to one collecting business.")
        }
        // The held deposit and full prepayment keep the Square location selected when booking.
        frozenMerchant ??= { paymentProvider: "SQUARE", merchantRef: merchant.id, merchantAccountId: merchant.merchantId,
          sellerIdentityKey, livemode: merchant.mode === "production", squareLocationId: merchant.locationId,
          squareLocationName: merchant.locationName }
        squareConsentSeller ??= merchant.sellerName
      } else if (requiresPrepayment) {
        const merchant = await tx.practiceStripeMerchant.findUnique({ where: { practiceId: ownership.originalMerchantPracticeId } })
        if (!merchant?.accountId || !merchant.collectionEnabled || !merchant.sellerIdentityKey
          || !merchant.sellerConfirmedById || !paymentConfig || merchant.livemode !== paymentConfig.livemode
          || merchant.id !== ownership.originalStripeMerchantId) {
          throw new PublicBookingExpectedUnavailableError("SELECTION", "Online payment is unavailable for the selected collecting business.")
        }
        if (merchant.practiceId !== practiceId) {
          const member = await tx.practiceMembership.findUnique({
            where: { practiceId_userId: { practiceId, userId: item.providerUserId } },
            select: { prepaymentPolicyKey: true, cardReservePolicyKey: true, depositPolicyKey: true },
          })
          const policyAccepted = cardTerms
            ? member?.cardReservePolicyKey && member.cardReservePolicyKey === practitionerCardReserveKey(merchant, cardTerms)
            : requiresDeposit
              ? depositPolicy && member?.depositPolicyKey && member.depositPolicyKey === practitionerPrepaymentKey(merchant, depositPolicy)
              : member?.prepaymentPolicyKey && member.prepaymentPolicyKey === practitionerPrepaymentKey(merchant)
          if (!policyAccepted) {
            throw new PublicBookingExpectedUnavailableError("SELECTION", "The practitioner has yet to accept the practice payment policy.")
          }
        }
        const originalOwner = await tx.practiceMembership.findFirst({
          where: { practiceId: merchant.practiceId, role: "OWNER", userId: merchant.sellerConfirmedById },
          select: { id: true },
        })
        if (!originalOwner) throw new PublicBookingExpectedUnavailableError("SELECTION", "Online payment is unavailable for the selected collecting business.")
        frozenMerchant ??= { paymentProvider: "STRIPE", merchantRef: merchant.id, merchantAccountId: merchant.accountId,
          sellerIdentityKey: merchant.sellerIdentityKey, livemode: merchant.livemode }
        if (frozenMerchant.paymentProvider !== "STRIPE" || frozenMerchant.merchantRef !== merchant.id) {
          throw new PublicBookingExpectedUnavailableError("SELECTION", "Choose services that can be paid to one collecting business.")
        }
      }
      await assertProviderBookingPolicyLimits({
        tx,
        practiceId,
        provider: { ...provider, ...concurrentProviderPolicies.get(item.providerUserId) },
        policy: schedulingPolicy,
        startsAt: itemStartsAt,
        endsAt: itemEndsAt,
        requestedPressureLevel,
        massageCapacityMinutes: item.massageCapacityMinutes,
        timeZone: context.practice.timezone,
      })
      if (admitsMobileVisit && !admitsMobileVisit(itemStartsAt, itemEndsAt)) {
        throw new PublicBookingExpectedUnavailableError("SELECTION", "Choose a time inside mobile visit hours.")
      }
      if (admitsFixedVenue && !admitsFixedVenue(itemStartsAt, itemEndsAt)) {
        throw new PublicBookingExpectedUnavailableError("SELECTION", "Choose an available booking location.")
      }
      await assertProviderAvailability({ db: tx, practiceId, therapistId: item.providerUserId, startsAt: itemStartsAt,
        endsAt: itemEndsAt, timezone: context.practice.timezone, spanLocalDays: Boolean(venue || mobileVisit) })
      const heldNoticeId = exactOpening?.heldNoticeId
      await assertNoCalendarEventConflict({ db: tx, ownerUserId: item.providerUserId, startsAt: itemStartsAt, endsAt: itemEndsAt,
        excludeWaitlistNoticeId: heldNoticeId })
      await assertNoResourceWindowConflict({ db: tx, windows: resourceBookings,
        excludeEventId: couplesLeadEventId,
        excludeWaitlistNoticeId: heldNoticeId })

      const plan = buildCalendarCreationPlan({
        flow: "CLIENT_REQUEST",
        practiceId,
        actorUserId: userId,
        targetUserId: item.providerUserId,
        startsAt: itemStartsAt,
        endsAt: itemEndsAt,
        title: snapshot.serviceName,
        timezone: context.practice.timezone,
        visibility: "PRACTICE",
      })
      const event = await tx.calendarEvent.create({
        data: {
          ...(plan.event as Prisma.CalendarEventUncheckedCreateInput),
          status,
        },
      })
      // Both Calendar events keep the same active room interval. Exclude only
      // the sibling created earlier in this transaction from its conflict check.
      if (couplesBooking && index === 0) couplesLeadEventId = event.id
      if (!requiresPrepayment) createdEventIds.push(event.id)

      const attending = couplesBooking && index === 0 ? null : attendee
      const noticeChoice = index === 0 ? publicRequest?.noticeChoice
        : couplesBooking && attending?.attendeeKind === "GUEST" ? { channel: "EMAIL" as const, phone: null } : null
      const appointment = await tx.appointment.create({
        data: {
          eventId: event.id,
          practiceId,
          therapistId: item.providerUserId,
          ...ownership,
          ...(venue ? {
            fixedLocationId: venue.id,
            bookingLocation: venue.name,
            bookingLocationVersion: venue.updatedAt,
            bookingLocationAddress: venue.address,
            bookingLocationHours: venue.weeklyHours,
            bookingTimezone: venue.timezone,
          } : {}),
          ...(mobileAddress && mobileVisit ? {
            mobileVisitAddress: mobileAddress,
            bookingLocation: MOBILE_VISIT_LABEL,
            bookingLocationVersion: mobileVisit.updatedAt,
            bookingTimezone: context.practice.timezone,
          } : {}),
          practiceClientId: practiceClient.id,
          ...(!venue && !mobileAddress && (notice || attending || couplesBooking || option.successiveVisit || option.concurrentPackage || replacement)
            && { bookingLocation: context.practice.publicLocationLabel }),
          ...attending,
          serviceTypeId: variant.serviceTypeId,
          serviceVariantId: variant.id,
          serviceCancellationPolicy: variant.serviceType.cancellationPolicy ?? null,
          bookingGroupId: bookingGroup.id,
          bookingGroupOrder: item.sortOrder,
          ...(noticeChoice?.channel ? {
            noticeChannel: noticeChoice.channel,
            noticeSmsPhone: noticeChoice.phone,
            noticePreferenceAt: new Date(),
          } : {}),
          createdById: userId,
          // The appointment is the client commitment. The event and resource
          // bookings above and below reserve the wider provider interval.
          startsAt: dateValue(item.startsAt),
          endsAt: dateValue(item.endsAt),
          status,
          ...(requiresCardReserve && { cardReserveOriginalStart: dateValue(item.startsAt) }),
          source: "CLIENT_REQUEST",
          requestedPressureLevel,
          massageCapacityMinutes: item.massageCapacityMinutes,
          ...snapshot,
          serviceItems: {
            create: [{
              serviceTypeId: variant.serviceTypeId,
              serviceVariantId: variant.id,
              sortOrder: item.sortOrder,
              requestedPressureLevel,
              massageCapacityMinutes: item.massageCapacityMinutes,
              ...snapshot,
            }],
          },
        },
      })

      receiptAppointmentId ??= appointment.id
      if (credit && userId) {
        creditReceipt = await redeemBookingCredit(tx, {
          practiceId, userId, selection: credit,
          terms: { target: "APPOINTMENT", serviceVariantId: variant.id,
            amountCents: snapshot.servicePriceCents, currency: snapshot.serviceCurrency },
          merchant: await bookingCreditMerchant(tx, ownership),
          commitment: { bookingGroupId: bookingGroup.id, appointmentId: appointment.id,
            reviewedPaymentPolicy: publicRequest?.prepaymentPolicyVersion ?? "", reserveGift: requiresPrepayment },
        })
      }
      if (frozenMerchant) prepaidRows.push({
        appointmentId: appointment.id, amountCents: creditReceipt?.giftState ? giftCreditAmountDue(creditReceipt) : snapshot.servicePriceCents ?? null,
        currency: snapshot.serviceCurrency ?? null, merchantRef: frozenMerchant.merchantRef,
      })

      if (resourceIds.length > 0) {
        await tx.calendarResourceBooking.createMany({
          data: resourceBookings.map((booking) => ({ eventId: event.id, ...booking })),
          skipDuplicates: true,
        })
      }

      await writeCalendarAuditAndNotifications(tx, {
        practiceId,
        eventId: event.id,
        actorUserId: userId,
        action: requiresPrepayment && option.status === "CONFIRMED" ? "calendar.booking_prepayment.reserve"
          : status === "CONFIRMED" ? "calendar.booking_sequence.auto_confirm" : plan.auditAction,
        recipientUserIds: [item.providerUserId, ...staffWithVisibility.map((recipient) => recipient.userId)],
        payload: {
          title: snapshot.serviceName,
          appointmentId: appointment.id,
          serviceTypeId: variant.serviceTypeId,
          serviceVariantId: variant.id,
          therapistId: item.providerUserId,
          practiceClientId: practiceClient.id,
          bookingGroupId: bookingGroup.id,
          requestedPressureLevel,
          resourceIds,
          ...(notice && { waitlistOpeningId: notice.id, waitlistFeeWaived: Boolean(waitlistFeeWaiverOpeningId) }),
        },
      })
    }
    if (notice?.timedOffer) {
      // The offer yields to approval, payment or confirmation only if this
      // transaction commits every ordinary booking record.
      const now = new Date()
      if (claimDeadline && now >= claimDeadline) {
        throw new PublicBookingExpectedUnavailableError("SELECTION", "This waitlist opening is unavailable.")
      }
      const transferred = await tx.bookingWaitlistTimedOffer.updateMany({
        where: { ...activeWaitlistTimedOfferWhere(now), noticeId: notice.id, recipientUserId: notice.timedOffer.recipientUserId },
        data: { claimedAt: now },
      })
      if (transferred.count !== 1) throw new PublicBookingExpectedUnavailableError("SELECTION", "This waitlist opening is unavailable.")
      await tx.bookingWaitlistCancellationRelease.updateMany({
        where: { id: notice.releaseEventId, practiceId, currentOfferNoticeId: notice.id },
        data: { currentOfferNoticeId: null, nextAttemptAt: null },
      })
    }
    if (publicRequest?.waitlistOpeningId) {
      const now = new Date()
      // First-come openings have no timed reservation to fence a claim that has become too late.
      if (!notice?.timedOffer && claimDeadline && now >= claimDeadline) {
        throw new PublicBookingExpectedUnavailableError("SELECTION", "This waitlist opening is unavailable.")
      }
      // Retain the receipt across the refresh after the booking removes the opening.
      const claimed = await tx.bookingWaitlistOpeningNotice.updateMany({
        where: { id: publicRequest.waitlistOpeningId, claimedBookingGroupId: null, withdrawnAt: null,
          entry: { ...openWaitlistEntryWhere(now),
            ...((replacement || waitlistFeeWaiverOpeningId) && { practiceId, practiceClientId: practiceClient.id }) } },
        data: { claimedBookingGroupId: bookingGroup.id },
      })
      if (claimed.count !== 1) throw new PublicBookingExpectedUnavailableError("SELECTION", "This waitlist opening is unavailable.")
    }
    const prepaymentAppointmentId = prepaidRows[0]?.appointmentId
    if (requiresPrepayment) {
      const waitlistFeeWaived = Boolean(waitlistFeeWaiverOpeningId)
      const cardQuote = cardTerms ? cardReserveQuote(prepaidRows, cardTerms, waitlistFeeWaived) : null
      const depositQuote = requiresDeposit ? bookingDepositQuote(prepaidRows, depositPolicy) : null
      const depositTermsKey = depositPolicy && depositQuote ? bookingDepositTermsKey(depositPolicy, depositQuote) : null
      if (requiresDeposit && (!depositTermsKey || depositTermsKey !== publicRequest?.depositTerms)) {
        throw new PublicBookingExpectedUnavailableError("SELECTION", "The deposit or remaining balance changed. Review the current payment terms.")
      }
      const amountCents = cardTerms ? cardQuote?.totalCents ?? null
        : requiresDeposit ? depositQuote?.amountCents ?? null : fullPrepaymentAmount(prepaidRows)
      const termsKey = cardQuote && cardReserveTermsKey(cardTerms, cardQuote, waitlistFeeWaived)
      if (cardTerms && termsKey !== publicRequest?.cardReserveTerms) {
        throw new PublicBookingExpectedUnavailableError("SELECTION", "The appointment fee terms changed. Review the current booking terms.")
      }
      if (!frozenMerchant || !prepaymentAppointmentId || amountCents === null || String(amountCents) !== publicRequest?.prepaymentTotal) {
        throw new PublicBookingExpectedUnavailableError("SELECTION", "The appointment total changed. Review the current price.")
      }
      await tx.bookingPrepayment.create({ data: {
        bookingGroupId: bookingGroup.id, anchorAppointmentId: prepaymentAppointmentId, itemCount: prepaidRows.length,
        policyVersion, amountCents, ...frozenMerchant,
        ...(depositQuote && { depositTotalCents: depositQuote.totalCents, depositTermsKey }),
        state: option.status === "CONFIRMED" ? "AWAITING_PAYMENT" : "AWAITING_APPROVAL",
        expiresAt: option.status === "CONFIRMED" ? expiresAt : null,
        ...(cardTerms && termsKey && { cardConsent: { create: {
          termsKey, feeCents: cardTerms.feeCents!, cancelHours: cardTerms.cancelHours!, graceMinutes: cardTerms.graceMinutes!,
          sellerName: squareConsentSeller,
          waitlistFeeWaiverOpeningId,
        } } }),
      } })
    }
    let replacementReleaseEventIds: string[] = []
    if (replacement) {
      const source = { ...replacement, practiceId }
      if (!await createClientBookingReplacement(tx, bookingGroup.id, source)) {
        throw new PublicBookingExpectedUnavailableError("SELECTION", "The original appointment can no longer be moved.")
      }
      // The source now holds the client row lock. Confirm the notice contact still
      // belongs to this client before allowing the new booking and claim to commit.
      if (openingId && !waitlistOpeningMatchesReplacement(await readWaitlistOpening(tx, openingId, {
        userId, guestEmail: userId ? undefined : clientIdentity?.guestEmail, guestBrowserToken: guestOpeningToken,
      }), source)) {
        throw new PublicBookingExpectedUnavailableError("SELECTION", "This waitlist opening is unavailable.")
      }
      if (status === "CONFIRMED") {
        const releasedEvents = await confirmClientBookingReplacement(tx, bookingGroup.id)
        if (!releasedEvents) throw new PublicBookingExpectedUnavailableError("SELECTION", "The original appointment can no longer be moved.")
        replacementReleaseEventIds = releasedEvents
        createdEventIds.push(...releasedEvents)
      }
    }
    if (status === "CONFIRMED" && receiptAppointmentId) {
      if (waitlistEntryId) {
        const converted = await tx.bookingWaitlistEntry.updateMany({
          where: { ...openWaitlistEntryWhere(new Date()), id: waitlistEntryId, practiceId, practiceClientId: practiceClient.id },
          data: { status: "BOOKED", convertedBookingGroupId: bookingGroup.id },
        })
        if (converted.count !== 1) {
          throw new PublicBookingExpectedUnavailableError("SELECTION", "Choose an open waitlist entry.")
        }
      }
      await closeConfirmedBookingWaitlistEntries(tx, receiptAppointmentId, { staffBooking: Boolean(waitlistEntryId) })
    }
    // Prepayment, replacement, and confirmation writes must also finish before a first-come claim closes.
    if (claimDeadline && !notice?.timedOffer && new Date() >= claimDeadline) {
      throw new PublicBookingExpectedUnavailableError("SELECTION", "This waitlist opening is unavailable.")
    }
    return {
      prepaymentAppointmentId,
      publicBookingPath: publicBookingPathForPractice(context.practice),
      practiceSlug: context.practice.slug,
      outcome: "CREATED" as const,
      receipt: {
        ...(publicRequest ? bookingManagementReceipt(receiptAppointmentId, bookingGroup, dateValue(option.endsAt), clientIdentity?.guestEmail) : {}),
        ...(creditReceipt && { credit: creditReceipt }),
        ...(couplesBooking && { couplesBooking: true as const }),
        ...(option.successiveVisit && { successiveVisit: true as const }),
        ...(option.concurrentPackage && { concurrentPackage: option.concurrentPackage }),
        ...(venue ? { location: { name: venue.name, timezone: venue.timezone, address: venue.address, weeklyHours: venue.weeklyHours } } : {}),
        ...(mobileAddress ? { mobileVisit: { address: mobileAddress, timezone: context.practice.timezone } } : {}),
        startsAt: option.startsAt, endsAt: option.endsAt, confirmed: status === "CONFIRMED",
      },
      createdEventIds,
      replacementReleaseEventIds,
    }
  }

  // Public retries must replay the complete database-only unit; per-attempt
  // state is returned from the successful attempt and never accumulated outside it.
  let result: Awaited<ReturnType<typeof mutate>>
  try {
    result = await runCommerceTransaction(prisma, mutate)
  } catch (error) {
    if (!publicRequest || !isPrismaUniqueConstraintError(error)) throw error
    const replay = await publicBookingReplayIfPresent(publicRequest)
    if (!replay) throw error
    result = { ...replay, outcome: "REPLAY", createdEventIds: [] }
  }

  if (result.outcome === "CREATED") {
    await Promise.all(result.createdEventIds.map((eventId) => pushCalendarEventToGoogleBestEffort(eventId)))
    const releaseEventIds = result.replacementReleaseEventIds
    if (releaseEventIds.length) after(() => dispatchWaitlistCancellationReleases(releaseEventIds))
    revalidateCalendarRoutes(result.practiceSlug, result.publicBookingPath)
  }
  return result
}

function isPrismaUniqueConstraintError(error: unknown): boolean {
  return Boolean(error && typeof error === "object" && "code" in error && error.code === "P2002")
}

export async function requestBookingSequence(
  previousState: PublicBookingActionState,
  formData: FormData,
): Promise<PublicBookingActionState> {
  void previousState
  let userId: string | null
  let requestHeaders: Awaited<ReturnType<typeof headers>>
  try {
    const session = await getCurrentSession()
    userId = session?.user?.id ?? null
    requestHeaders = await headers()
  } catch {
    return publicBookingUnavailable()
  }

  let prepared: PreparedPublicBookingRequest
  try {
    const accountAppointmentId = fieldString(formData, "replacementAppointmentId")
    const token = fieldString(formData, "replacementToken")
    const originalRevision = fieldString(formData, "replacementRevision")
    const terms = fieldString(formData, "replacementTerms")
    let replacement
    if (accountAppointmentId || token || originalRevision || terms) {
      const credential = token && !accountAppointmentId && clientBookingTokenId(token) ? { token }
        : !token && userId && isClientBookingId(accountAppointmentId) ? { userId, appointmentId: accountAppointmentId } : null
      if (!credential || !/^[0-9a-f]{64}$/.test(originalRevision) || !terms || terms.length > 4096) {
        return publicBookingValidationError()
      }
      const source = await getBookingReplacementSource(credential)
      if (!source || source.practiceId !== fieldString(formData, "practiceId")) return publicBookingSelectionUnavailable()
      if (token) userId = null
      replacement = {
        guestEmail: source.guestEmail,
        request: { originalAppointmentId: source.originalAppointmentId, originalStartsAt: source.originalStartsAt,
          originalRevision, practiceClientId: source.practiceClientId, terms },
      }
    }
    prepared = preparePublicBookingRequest(formData, userId, replacement)
  } catch {
    return publicBookingValidationError()
  }

  try {
    if (await appointmentPilotBookingAccess(prisma, prepared.practiceId, userId) === "denied") return publicBookingUnavailable()
    const networkIdentifier = authRequestNetworkIdentifier({ headers: requestHeaders })
    const guestCookies = userId ? null : await cookies()
    const guestOpeningToken = guestCookies && prepared.waitlistOpeningId
      ? guestCookies.get(waitlistGuestOpeningCookieName(prepared.waitlistOpeningId))?.value : undefined
    // A guest replacement takes its email from the signed original booking, including for first-come alerts.
    // Receipt replay uses the same notice and original ownership as the initial move.
    const replacement = prepared.selection.replacement
    if (prepared.waitlistOpeningId && (guestCookies || replacement)) {
      const notice = await readWaitlistOpening(prisma, prepared.waitlistOpeningId, {
        userId, guestEmail: userId ? undefined : prepared.clientIdentity.guestEmail, guestBrowserToken: guestOpeningToken,
      })
      if (!notice || (replacement && !waitlistOpeningMatchesReplacement(notice, { ...replacement, practiceId: prepared.practiceId }))) {
        return publicBookingSelectionUnavailable()
      }
    }
    const replay = await publicBookingReplayIfPresent(prepared)
    if (!replay) await assertCalendarDatabaseReady()
    const mutation = replay ?? await createBookingSequenceMutation({
      userId: prepared.userId,
      clientIdentity: prepared.clientIdentity,
      practiceId: prepared.practiceId,
      primaryServiceVariantId: prepared.primaryServiceVariantId,
      addOnServiceVariantIds: prepared.addOnServiceVariantIds,
      requestedPressureLevel: prepared.requestedPressureLevel,
      startsAt: prepared.startsAt,
      preferredProviderId: prepared.preferredProviderId,
      guestWaitlistProofs: guestCookies ? readWaitlistGuestBookingProofs(guestCookies.getAll()) : undefined,
      guestOpeningToken,
      publicRequest: prepared,
      networkIdentifier,
    })

    if ("outcome" in mutation && mutation.outcome === "LIMITED") {
      return mutation.limiterDecision.reason === "RATE_LIMITED"
        ? publicBookingRateLimited(mutation.limiterDecision.retryAfterSeconds)
        : publicBookingUnavailable()
    }

    if (guestCookies && prepared.waitlistOpeningId && mutation.receipt?.managementHref) {
      guestCookies.set(waitlistOpeningReceiptCookie(prepared.waitlistOpeningId), mutation.receipt.managementHref, {
        httpOnly: true, sameSite: "lax", secure: process.env.NODE_ENV === "production",
        path: waitlistOpeningPath(prepared.waitlistOpeningId), maxAge: waitlistGuestReceiptLifetimeSeconds,
      })
    }
    if ("prepaymentAppointmentId" in mutation && mutation.prepaymentAppointmentId) return publicBookingSuccess(prepaymentPath(mutation.prepaymentAppointmentId))
    return publicBookingSuccess(`${mutation.publicBookingPath}?booking=requested`, mutation.receipt)
  } catch (error) {
    if (error instanceof PublicBookingConflictError) return publicBookingConflict()
    if (error instanceof BookingCreditUnavailableError) return publicBookingCreditUnavailable(prepared.selection.credit?.serviceAmountCents !== undefined)
    if ((error instanceof PublicBookingExpectedUnavailableError && error.failureClass === "SELECTION")
      || error instanceof PublicBookingCatalogUnavailableError || error instanceof CalendarReservationConflictError
      || error instanceof OutsideProviderAvailabilityError || error instanceof ExternalCalendarBusyConflictError) {
      return publicBookingSelectionUnavailable()
    }
    reportPublicBookingFailureOnce("BOOKING_CREATE", error)
    return publicBookingUnavailable()
  }
}

export async function joinBookingWaitlist(
  previousState: PublicBookingActionState,
  formData: FormData,
): Promise<PublicBookingActionState> {
  void previousState
  let userId: string | null
  let requestHeaders: Awaited<ReturnType<typeof headers>>
  try {
    const session = await getCurrentSession()
    userId = session?.user?.id ?? null
    requestHeaders = await headers()
  } catch {
    return publicBookingUnavailable()
  }

  let prepared: PreparedPublicWaitlistRequest
  try {
    prepared = preparePublicWaitlistRequest(formData, userId)
  } catch {
    return publicBookingValidationError()
  }

  try {
    if (await appointmentPilotBookingAccess(prisma, prepared.practiceId, userId) === "denied") return publicBookingUnavailable()
    const networkIdentifier = authRequestNetworkIdentifier({ headers: requestHeaders })
    const replayPath = await publicWaitlistReplayPathIfPresent(prepared)
    if (replayPath) {
      return await publicWaitlistSuccess(prepared, replayPath)
    }

    if (prepared.selection.notices.smsConsentPhone && !acceptsWaitlistSmsNumber(prepared.selection.notices.smsConsentPhone)) {
      return { status: "VALIDATION_ERROR", message: "Text notices are unavailable for this number. Choose Email to join the waitlist." }
    }

    await assertCalendarDatabaseReady()
    const mutate = async (tx: Prisma.TransactionClient) => {
      const access = await appointmentPilotBookingAccess(tx, prepared.practiceId, userId)
      if (access === "denied") throw new PublicBookingExpectedUnavailableError("POLICY", "Client scheduling is unavailable for this practice.")
      await acquirePublicRequestLock(tx, prepared.owner)
      const existing = await findPublicWaitlistRequest(tx, prepared.owner)
      const replayDecision = publicRequestReplayDecision(
        existing,
        prepared,
        publicWaitlistPersistedSelectionMatches,
      )
      if (replayDecision === "CONFLICT") throw new PublicBookingConflictError()
      if (replayDecision === "REPLAY") {
        return {
          publicBookingPath: await trustedPublicBookingPath(prepared.practiceId, tx),
          outcome: "REPLAY" as const,
        }
      }

      const limiterDecision = await consumeOperationalRateLimitInTransaction({
        operation: "WAITLIST_JOIN",
        networkIdentifier,
        practiceId: prepared.practiceId,
        owner: prepared.limiterOwner,
        transaction: tx,
      })
      if (!limiterDecision.allowed) {
        return { outcome: "LIMITED" as const, limiterDecision }
      }
      if (!(await hasPracticeClientScheduling(tx, prepared.practiceId))) {
        throw new PublicBookingExpectedUnavailableError("POLICY", "Client scheduling is unavailable for this practice.")
      }

      const requestedCategoryId = prepared.selection.requestedCategoryId
      const categoryVariants = requestedCategoryId
        ? await publishedCategoryWaitlistVariants(tx, prepared.practiceId, [requestedCategoryId]) : []
      let catalogVariantId = prepared.primaryServiceVariantId
      if (requestedCategoryId) {
        const categoryPolicy = await tx.bookingPolicy.findUnique({
          where: { practiceId: prepared.practiceId }, select: { waitlistCategoryRanking: true },
        })
        if (!categoryPolicy?.waitlistCategoryRanking || !categoryVariants[0]) {
          throw new PublicBookingExpectedUnavailableError("SELECTION", "Choose a published waitlist category.")
        }
        // A representative validates the published catalog and the exact add-ons. It is never saved as the requested service.
        catalogVariantId = categoryVariants[0].id
      }

      const context = await publicBookingSequenceOptions({
        practiceId: prepared.practiceId,
        primaryServiceVariantId: catalogVariantId,
        addOnServiceVariantIds: prepared.addOnServiceVariantIds,
        requestedPressureLevel: prepared.requestedPressureLevel,
        preferredProviderId: prepared.preferredProviderId,
        viewerUserId: prepared.userId,
        maxOptions: 1,
        catalogOnly: true,
        draftPreview: access === "private",
        db: tx,
      })

      // Guest policy is not form validation: return generic UNAVAILABLE and emit only the bounded POLICY diagnostic.
      if (context.policy.enabled === false || (!prepared.userId && !context.allowGuestBooking)) {
        throw new PublicBookingExpectedUnavailableError(
          "POLICY",
          "This practice is not accepting this request.",
        )
      }
      const publicProviders = context.providers.filter((provider) => provider.publiclyBookable)
      if (!publicProviders.length
        || (prepared.preferredProviderId && !publicProviders.some((provider) => provider.userId === prepared.preferredProviderId))) {
        throw new PublicBookingExpectedUnavailableError("SELECTION", "Choose an available provider.")
      }

      const preferences = prepared.selection.preferences
      const primaryOffers = requestedCategoryId ? categoryVariants : context.variants.filter(({ id }) => id === catalogVariantId)
      const addOnOffers = context.variants.filter(({ id }) => id !== catalogVariantId)
      const eligible = (userId: string, offer: { serviceType: { eligibleProviderIds: string[] }; eligibleProviderIds: string[] }) =>
        isServiceProviderEligible(userId, offer.serviceType.eligibleProviderIds, offer.eligibleProviderIds)
      // A preference may use a fallback. A requirement binds the lead provider, and team sequencing can assign add-ons separately.
      if (!primaryOffers.some((offer) => publicProviders.some(({ userId }) => (
        (preferences?.providerPreference !== "REQUIRED" || prepared.preferredProviderId === userId) && eligible(userId, offer)
        && addOnOffers.every((addOn) => context.policy.teamSequencingEnabled
          ? publicProviders.some((provider) => eligible(provider.userId, addOn)) : eligible(userId, addOn))
      )))) {
        throw new PublicBookingExpectedUnavailableError("SELECTION", "Choose services available from eligible providers.")
      }
      const requestedLocation = preferences?.preferredLocationId
      if (requestedLocation && (requestedLocation === context.practice.id
        ? !context.practice.publicLocationLabel || Boolean(context.practice.fixedLocations?.length)
        : !context.practice.fixedLocations?.some(({ id }) => id === requestedLocation))) {
        throw new PublicBookingExpectedUnavailableError("SELECTION", "Choose an available booking location.")
      }
      let requestedWindows: ReturnType<typeof resolveWaitlistWindows> | undefined
      if (preferences) {
        try {
          requestedWindows = resolveWaitlistWindows(preferences, context.practice.timezone, new Date())
        } catch {
          throw new PublicWaitlistWindowError()
        }
      }

      const practiceClient = await ensureBookingPracticeClient(
        tx,
        prepared.practiceId,
        prepared.clientIdentity,
      )
      await tx.bookingWaitlistEntry.create({
        data: {
          id: prepared.owner.id,
          practiceId: prepared.practiceId,
          practiceClientId: practiceClient.id,
          createdById: prepared.userId,
          requestedPressureLevel: prepared.requestedPressureLevel,
          primaryServiceVariantId: prepared.primaryServiceVariantId || null,
          requestedCategoryId,
          addOnServiceVariantIds: prepared.addOnServiceVariantIds,
          preferredProviderId: prepared.preferredProviderId || null,
          preferredStartsAt: prepared.preferredStartsAt,
          ...requestedWindows,
          providerPreference: preferences?.providerPreference,
          preferredLocationId: preferences?.preferredLocationId,
          locationPreference: preferences?.locationPreference,
          guestManagementTokenHash: prepared.selection.guestManagementTokenHash,
          ...prepared.selection.notices,
          smsConsentedAt: prepared.selection.notices.smsConsentPhone ? new Date() : null,
        },
      })
      return {
        publicBookingPath: publicBookingPathForPractice(context.practice),
        practiceSlug: context.practice.slug,
        outcome: "CREATED" as const,
      }
    }
    let mutation: Awaited<ReturnType<typeof mutate>>
    try {
      mutation = await runCommerceTransaction(prisma, mutate)
    } catch (error) {
      if (!isPrismaUniqueConstraintError(error)) throw error
      const recoveredPath = await publicWaitlistReplayPathIfPresent(prepared)
      if (!recoveredPath) throw error
      mutation = { publicBookingPath: recoveredPath, outcome: "REPLAY" }
    }

    if (mutation.outcome === "LIMITED") {
      return mutation.limiterDecision.reason === "RATE_LIMITED"
        ? publicBookingRateLimited(mutation.limiterDecision.retryAfterSeconds)
        : publicBookingUnavailable()
    }
    if (mutation.outcome === "CREATED") {
      revalidateCalendarRoutes(mutation.practiceSlug, mutation.publicBookingPath)
    }
    return await publicWaitlistSuccess(prepared, mutation.publicBookingPath)
  } catch (error) {
    if (error instanceof PublicBookingConflictError) return publicBookingConflict()
    if (error instanceof PublicWaitlistWindowError) {
      return { status: "VALIDATION_ERROR", message: "Review your waitlist window dates and times in the practice time zone." }
    }
    reportPublicBookingFailureOnce("WAITLIST_JOIN", error)
    return publicBookingUnavailable()
  }
}

export async function convertWaitlistEntry(formData: FormData) {
  const userId = await currentUserId()
  await assertCalendarDatabaseReady()
  const waitlistEntryId = fieldString(formData, "waitlistEntryId")
  const startsAtValue = fieldString(formData, "startsAt")
  const preferredProviderId = fieldString(formData, "preferredProviderId")
  const selectedLocationId = formData.has("fixedLocationId") ? fieldString(formData, "fixedLocationId") || null : undefined

  const entry = await prisma.bookingWaitlistEntry.findUnique({
    where: { id: waitlistEntryId },
    include: { practice: { include: { fixedLocations: { where: { published: true }, select: { id: true, timezone: true } } } },
      practiceClient: { select: { userId: true } } },
  })
  if (!entry || entry.status !== "OPEN" || (entry.expiresAt && entry.expiresAt <= new Date()) || !entry.primaryServiceVariantId) {
    throw new Error("Choose an open waitlist entry.")
  }
  if (!canAccessAppointmentPilotRecord("owner", userId, entry.practiceId)
    || (isAppointmentPilotPractice(entry.practiceId)
      && await appointmentPilotBookingAccess(prisma, entry.practiceId, entry.practiceClient.userId) !== "private")) {
    throw new Error("Choose an open waitlist entry.")
  }
  const member = await assertPracticeAccess(entry.practiceId, userId, isAppointmentPilotPractice(entry.practiceId) ? ["OWNER"] : STAFF_ROLES)
  const preferredLocationId = entry.preferredLocationId === entry.practiceId ? null : entry.preferredLocationId
  const fixedLocationId = selectedLocationId === undefined ? preferredLocationId : selectedLocationId
  const access = await assertCalendarLocationChange(prisma, entry.practiceId, userId, fixedLocationId)
  if (!allowsCalendarLocation(access.view, preferredLocationId) || !waitlistLocationChoices(entry, entry.practice).includes(fixedLocationId)) {
    throw new Error("Choose an available booking location.")
  }
  const venue = entry.practice.fixedLocations.find(({ id }) => id === fixedLocationId)
  const startsAt = localDateTimeToUtc(startsAtValue, venue?.timezone ?? entry.practice.timezone)
  if (!startsAt) {
    throw new Error("Choose a valid confirmed start time.")
  }

  if (member.role === "THERAPIST" && preferredProviderId !== userId) {
    throw new Error("Therapists can only convert waitlist requests to their own schedule.")
  }

  const requestsPath = `/calendar/requests?practice=${encodeURIComponent(entry.practiceId)}`
  try {
    await createBookingSequenceMutation({
      userId,
      practiceId: entry.practiceId,
      primaryServiceVariantId: entry.primaryServiceVariantId,
      addOnServiceVariantIds: entry.addOnServiceVariantIds,
      requestedPressureLevel: entry.requestedPressureLevel,
      startsAt,
      preferredProviderId,
      practiceClientId: entry.practiceClientId,
      forceStatus: "CONFIRMED",
      staffFixedLocationId: venue?.id,
      waitlistEntryId,
    })
  } catch (error) {
    // A room can be claimed after matching, while the scheduling rows are being locked.
    if (error instanceof CalendarReservationConflictError
      || (error instanceof PublicBookingExpectedUnavailableError && ["SELECTION", "CAPACITY"].includes(error.failureClass))) {
      redirect(`${requestsPath}&waitlistStatus=conversion-unavailable`)
    }
    throw error
  }

  redirect(requestsPath)
}
