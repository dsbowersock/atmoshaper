"use client"

import { useActionState, useCallback, useEffect, useId, useMemo, useRef, useState } from "react"
import Link from "next/link"
import { usePathname, useRouter } from "next/navigation"
import { createPortal } from "react-dom"
import { MOBILE_VISIT_LABEL, mobilePostalCode, mobileVisitAddressLabel, type MobileVisitAddress } from "@/lib/mobile-practice-visits"
import type { FixedLocation } from "@/lib/fixed-practice-locations"
import { FixedLocationDetails } from "../fixed-location-details"
import { CalendarDays, Check, ChevronLeft, ChevronRight, Clock, LogIn, MapPin, Plus, SlidersHorizontal, UserPlus, UserRound } from "lucide-react"
import { BookingAttendeeFields } from "@/app/book/booking-attendee-fields"
import { AppointmentNoticeFields } from "../appointment-notice-fields"
import { WaitlistNoticeFields } from "./waitlist-notice-fields"
import { joinBookingWaitlistAction, requestBookingSequenceAction } from "@/app/calendar/actions"
import {
  createBrowserPublicBookingRequestId,
  INITIAL_PUBLIC_BOOKING_ACTION_STATE,
  PUBLIC_BOOKING_RETRY_READY_MESSAGE,
  publicBookingActionAnnouncement,
  publicBookingActionStateForAttempt,
  publicBookingRemainingRetrySeconds,
  publicBookingRetryAfterSeconds,
  publicBookingRetryDelayLabel,
  runPublicBookingActionWithRecovery,
  schedulePublicAvailabilityRequest,
  type PublicBookingActionState,
  type PublicBookingReceipt,
} from "@/app/calendar/actions/public-booking-state"
import { AppSurface } from "@/components/ui/app-surface"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Calendar } from "@/components/ui/calendar"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Dialog, DialogClose, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover"
import { Separator } from "@/components/ui/separator"
import { buildSequenceWeekGrid, practiceLocalDateKey, providerPreferenceModel, publicBookingDayViewCount, sequenceOptionKey, sequenceWeekStartKey, sharedItineraryProviders, visibleSequenceDays } from "@/lib/public-booking-picker"
import { MAX_PUBLIC_ADD_ONS, MAX_PUBLIC_SUCCESSIVE_SERVICES } from "@/lib/public-booking-constants"
import { BookingCreditReceiptSummary, BookingCreditSelectionField } from "../booking-credit-choice"
import type { CreditCancellationPolicy } from "@/lib/practice-payments/booking-credit-cancellation"
import { availableBookingCredits, bookingCreditValue, giftCreditAmountDue, type AvailableBookingCredit } from "@/lib/practice-payments/booking-credit-terms"
import { formatPaymentMoney } from "@/lib/practice-payments/domain"
import { BOOKING_DEPOSIT_POLICY, bookingDepositPolicy, bookingDepositQuote, bookingDepositTermsKey, fullPrepaymentAmount } from "@/lib/practice-payments/booking-prepayment"
import { cardReserveQuote, cardReserveTermsKey } from "@/lib/practice-payments/booking-card-reserve"
import { cn } from "@/lib/utils"
import type { BookingReplacementReview } from "../booking-replacement-picker"

type BookingVariant = {
  id: string
  serviceName: string
  name: string
  durationMinutes: number
  priceCents: number | null
  currency: string
  providerIds: string[]
  providerSpecific?: boolean
  couplesBooking?: boolean
  concurrentPackage?: { name: string; serviceVariantIds: string[] }
}

type BookingService = {
  id: string
  name: string
  description: string | null
  cancellationPolicy?: string | null
  variants: BookingVariant[]
}

type ProviderPreference = {
  id: string
  label: string
}

type SequenceItem = {
  sortOrder: number
  providerUserId: string
  providerLabel: string
  serviceVariantId: string
  serviceName: string
  serviceVariantName: string
  startsAt: string
  endsAt: string
  massageCapacityMinutes: number
  priceCents?: number | null
  currency?: string
}

type SequenceOption = {
  providerOffer?: true
  successiveVisit?: true
  concurrentPackage?: string
  couplesBooking?: true
  fixedLocationId?: string
  fixedLocationVersion?: string
  mobileVisitKey?: string
  startsAt: string
  endsAt: string
  status: string
  totalMassageCapacityMinutes: number
  items: SequenceItem[]
}

export type BookingOptionModel = {
  practiceId: string
  credits?: AvailableBookingCredit[]
  creditCancellationPolicy?: CreditCancellationPolicy | null
  creditMerchants?: Record<string, string | undefined>
  successiveVisit?: { allowsTeam: boolean }
  fixedLocations?: FixedLocation[]
  mobileVisit?: { providers: string[]; services: string[] }
  appointmentNotices?: { smsEnabled: boolean }
  attendeeBooking?: { guestEmailEnabled: boolean; accountRequiredProviderIds: string[] }
  entryToken?: string
  initialService?: string
  initialLocationId?: string
  initialProviderId?: string
  waitlistCategories?: Array<{ id: string; label: string }>
  rebookReturnPath?: string
  waitlistOpening?: {
    id: string
    option: SequenceOption
    expiresAt?: string
    verifiedGuestEmail?: string
    addOnServiceVariantIds: string[]
    requestedPressureLevel: number
    preferredProviderId: string
  }
  practiceSlug: string
  practiceName: string
  timeZone: string
  policy: {
    approvalMode: "MANUAL" | "AUTO_CONFIRM"
    anyProviderEnabled: boolean
    teamSequencingEnabled: boolean
    prepaymentPolicyVersion?: string
    depositPolicy?: ReturnType<typeof bookingDepositPolicy>
    waitlistFeeWaived?: boolean
    cardReserveTerms?: { feeCents: number | null; cancelHours: number | null; graceMinutes: number | null }
    requireClientAccount: boolean
  }
  viewer: {
    isSignedIn: boolean
  }
  primaryServices: BookingService[]
  addOnServices: BookingService[]
  providers: ProviderPreference[]
  locationLabel?: string | null
  merchants?: Record<string, { label: string; reviewKey: string; processor?: "Stripe" | "Square" }>
  proximity: {
    enabled: boolean
    label: string | null
    latitude: number | null
    longitude: number | null
    radiusMiles: number
  }
}

type BookingStep = "services" | "details" | "time"
type SequenceWeekGrid = ReturnType<typeof buildSequenceWeekGrid<SequenceOption>>
type SequenceDay = SequenceWeekGrid["days"][number]
type RejectedSequenceSelection = { descriptorKey: string; optionKey: string; status: string }

// Public availability can serve a cached result for up to one minute during an outage.
const REJECTED_SEQUENCE_CACHE_WINDOW_MS = 60_000

// Initial booking reviews render before hydration and need the same locale on server and browser.
const BOOKING_REVIEW_LOCALE = "en-US"

function moneyLabel(cents: number | null, currency: string, locale?: string) {
  if (cents == null) return null
  return new Intl.NumberFormat(locale, {
    style: "currency",
    currency,
  }).format(cents / 100)
}

function timeLabel(value: string, timeZone: string, showZone = false, locale?: string) {
  return new Intl.DateTimeFormat(locale, {
    timeZone,
    weekday: "short",
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
    ...(showZone ? { timeZoneName: "short" } : {}),
  }).format(new Date(value))
}

function shortTimeLabel(value: string, timeZone: string, showZone = false) {
  return new Intl.DateTimeFormat(undefined, {
    timeZone,
    hour: "numeric",
    minute: "2-digit",
    ...(showZone ? { timeZoneName: "short" } : {}),
  }).format(new Date(value))
}

function minutesLabel(minutes: number) {
  const hours = Math.floor(minutes / 60) % 24
  const remainingMinutes = minutes % 60
  const period = hours >= 12 ? "PM" : "AM"
  const displayHours = hours % 12 || 12
  return `${displayHours}:${remainingMinutes.toString().padStart(2, "0")} ${period}`
}

function visibleDayRangeLabel(days: SequenceDay[], fallback: string) {
  if (days.length === 0) return fallback
  if (days.length === 1) return `${days[0].weekdayShort}, ${days[0].dayLabel}`
  return `${days[0].dayLabel}-${days[days.length - 1].dayLabel}`
}

function dateFromDateKey(dateKey: string) {
  const [year, month, day] = dateKey.split("-").map((part) => Number.parseInt(part, 10))
  if (!year || !month || !day) return new Date()
  return new Date(year, month - 1, day)
}

function dateKeyFromCalendarDate(date: Date) {
  const year = date.getFullYear()
  const month = String(date.getMonth() + 1).padStart(2, "0")
  const day = String(date.getDate()).padStart(2, "0")
  return `${year}-${month}-${day}`
}

function distanceMiles(a: { latitude: number; longitude: number }, b: { latitude: number; longitude: number }) {
  const earthMiles = 3958.8
  const toRadians = (value: number) => (value * Math.PI) / 180
  const dLat = toRadians(b.latitude - a.latitude)
  const dLon = toRadians(b.longitude - a.longitude)
  const lat1 = toRadians(a.latitude)
  const lat2 = toRadians(b.latitude)
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(lat1) * Math.cos(lat2) * Math.sin(dLon / 2) ** 2
  return 2 * earthMiles * Math.asin(Math.sqrt(h))
}

/**
 * Converts the current action state into a nonnegative retry countdown.
 * The retained source identity prevents a stale countdown from crossing action
 * attempts; each new rate-limit state establishes a fresh deadline, while any
 * other state clears the retry window.
 */
function usePublicBookingRetryWindow(state: PublicBookingActionState): number {
  const [retryWindow, setRetryWindow] = useState<{
    source: PublicBookingActionState | null
    deadlineMs: number
    remainingSeconds: number
  }>({ source: null, deadlineMs: 0, remainingSeconds: 0 })

  useEffect(() => {
    if (state.status !== "RATE_LIMITED") {
      setRetryWindow({ source: state, deadlineMs: 0, remainingSeconds: 0 })
      return
    }

    const retryAfterSeconds = Math.max(1, Math.ceil(state.retryAfterSeconds))
    const deadlineMs = Date.now() + retryAfterSeconds * 1_000
    setRetryWindow({ source: state, deadlineMs, remainingSeconds: retryAfterSeconds })
    const intervalId = window.setInterval(() => {
      const remainingSeconds = publicBookingRemainingRetrySeconds(deadlineMs, Date.now())
      setRetryWindow({ source: state, deadlineMs, remainingSeconds })
      if (remainingSeconds === 0) window.clearInterval(intervalId)
    }, 1_000)

    return () => window.clearInterval(intervalId)
  }, [state])

  if (state.status === "RATE_LIMITED" && retryWindow.source !== state) {
    return Math.max(1, Math.ceil(state.retryAfterSeconds))
  }
  return retryWindow.remainingSeconds
}

function PublicBookingActionStatus({
  state,
  retrySeconds,
}: {
  state: PublicBookingActionState
  retrySeconds: number
}) {
  const urgent = state.status === "VALIDATION_ERROR" || state.status === "CONFLICT" || state.status === "SELECTION_UNAVAILABLE"
    || state.status === "CREDIT_UNAVAILABLE"
  return (
    <div className="grid gap-1 text-sm text-muted-foreground">
      <p
        role={urgent ? "alert" : "status"}
        aria-live={urgent ? "assertive" : "polite"}
        aria-atomic="true"
      >
        {publicBookingActionAnnouncement(state, retrySeconds)}
      </p>
      {state.status === "RATE_LIMITED" && retrySeconds > 0 ? (
        <p>{publicBookingRetryDelayLabel(retrySeconds)}</p>
      ) : null}
    </div>
  )
}

export function BookingPicker({
  model,
  previewOptionsAction,
  replacement,
  waitlistSmsEnabled = false,
}: {
  model: BookingOptionModel
  replacement?: BookingReplacementReview
  previewOptionsAction?: (selection: unknown) => Promise<SequenceOption[]>
  waitlistSmsEnabled?: boolean
}) {
  const pathname = usePathname()
  const router = useRouter()
  const [receipt, setReceipt] = useState<PublicBookingReceipt>()
  const presentedBookingRequestId = useRef("")
  const [waitlistResultRequestId, setWaitlistResultRequestId] = useState("")
  const guestWaitlistCredential = useRef<{ requestId: string; token: string } | null>(null)
  const rejectedSequence = useRef<RejectedSequenceSelection | null>(null)
  const suppressedSequence = useRef<(RejectedSequenceSelection & { expiresAt: number }) | null>(null)
  const requestBookingSequenceWithRecovery = useCallback(async (
    previousState: PublicBookingActionState & { resultRequestId: string },
    formData: FormData,
  ) => {
    const requestId = String(formData.get("requestId") ?? "")
    setReceipt(undefined)
    if (replacement) {
      if ("token" in replacement.credential) formData.set("replacementToken", replacement.credential.token)
      else formData.set("replacementAppointmentId", replacement.credential.appointmentId)
      formData.set("replacementRevision", replacement.model.revision)
    }
    const result = await runPublicBookingActionWithRecovery(
      requestBookingSequenceAction,
      previousState,
      formData,
    )
    if (result.status === "SELECTION_UNAVAILABLE") {
      rejectedSequence.current = {
        descriptorKey: JSON.stringify([
          formData.get("practiceId"), formData.get("primaryServiceVariantId"),
          formData.get("preferredProviderId"), formData.get("requestedPressureLevel"), String(formData.get("fixedLocationId") ?? ""),
          String(formData.get("mobilePostalCode") ?? ""), formData.get("couplesBooking") === "yes",
          String(formData.get("successiveServices") ?? ""), String(formData.get("concurrentServiceVariantIds") ?? ""),
          ...formData.getAll("addOnServiceVariantIds"),
        ]),
        optionKey: String(formData.get("sequenceOptionKey") ?? ""),
        status: String(formData.get("expectedBookingStatus") ?? ""),
      }
    }
    // Commit the ID with its result so a prior success cannot be shown for this attempt.
    return { ...result, resultRequestId: requestId }
  }, [replacement])
  const joinBookingWaitlistWithRecovery = useCallback(async (
    previousState: PublicBookingActionState,
    formData: FormData,
  ) => {
    const requestId = String(formData.get("requestId") ?? "")
    if (!model.viewer.isSignedIn) {
      if (guestWaitlistCredential.current?.requestId !== requestId) {
        const bytes = globalThis.crypto.getRandomValues(new Uint8Array(32))
        guestWaitlistCredential.current = {
          requestId,
          token: Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0")).join(""),
        }
      }
      formData.set("guestManagementToken", guestWaitlistCredential.current.token)
    }
    const result = await runPublicBookingActionWithRecovery(
      joinBookingWaitlistAction,
      previousState,
      formData,
    )
    setWaitlistResultRequestId(requestId)
    return result
  }, [model.viewer.isSignedIn])
  const [bookingActionState, bookingFormAction, bookingPending] = useActionState(
    requestBookingSequenceWithRecovery,
    { ...INITIAL_PUBLIC_BOOKING_ACTION_STATE, resultRequestId: "" },
  )
  const [waitlistActionState, waitlistFormAction, waitlistPending] = useActionState(
    joinBookingWaitlistWithRecovery,
    INITIAL_PUBLIC_BOOKING_ACTION_STATE,
  )
  const firstPrimaryVariant = model.primaryServices.flatMap((service) => service.variants)
    .find((variant) => variant.id === model.initialService) ?? model.primaryServices[0]?.variants[0]
  const initialProviderPreference = providerPreferenceModel(model.providers)
  const opening = model.waitlistOpening
  const locationFieldId = useId()
  const [chosenLocationId, setChosenLocationId] = useState(replacement?.model.fixedLocation?.id ?? model.initialLocationId ?? "")
  const canChooseMobile = Boolean(model.mobileVisit && !opening && !replacement)
  const [isMobileVisit, setIsMobileVisit] = useState(false)
  const [mobileZipInput, setMobileZipInput] = useState("")
  const [mobileAddress, setMobileAddress] = useState(emptyMobileAddress)
  const postalCode = isMobileVisit ? mobilePostalCode(mobileZipInput) : ""
  const fixedLocation = isMobileVisit ? undefined
    : model.fixedLocations?.find(({ id }) => id === chosenLocationId) ?? model.fixedLocations?.[0]
  const fixedLocationId = fixedLocation?.id ?? ""
  const timeZone = fixedLocation?.timezone ?? model.timeZone
  const [activeStep, setActiveStep] = useState<BookingStep>(opening
    ? (model.viewer.isSignedIn || replacement ? "time" : "details")
    : "services")
  const [selectedPrimaryVariantId, setSelectedPrimaryVariantId] = useState(firstPrimaryVariant?.id ?? "")
  const [requestedCouplesBooking, setRequestedCouplesBooking] = useState(false)
  const [successiveVariantIds, setSuccessiveVariantIds] = useState<string[]>([])
  const [selectConcurrentPackage, setSelectConcurrentPackage] = useState(false)
  const [nextServiceId, setNextServiceId] = useState("")
  const [visitProviders, setVisitProviders] = useState<Record<string, string>>({})
  const [selectedAddOnVariantIds, setSelectedAddOnVariantIds] = useState<string[]>([])
  const [requestedPressureLevel, setRequestedPressureLevel] = useState(opening?.requestedPressureLevel ?? 3)
  const [preferredProviderId, setPreferredProviderId] = useState(
    opening?.preferredProviderId ?? model.initialProviderId ?? initialProviderPreference.defaultProviderId,
  )
  const [distanceNotice, setDistanceNotice] = useState("")
  const [sequenceOptions, setSequenceOptions] = useState<SequenceOption[]>([])
  const [sequenceLoading, setSequenceLoading] = useState(false)
  const [sequenceError, setSequenceError] = useState("")
  const [sequenceLoaded, setSequenceLoaded] = useState(false)
  const [sequenceHasSuppressedOption, setSequenceHasSuppressedOption] = useState(false)
  const [reloadToken, setReloadToken] = useState(0)
  const [sequenceRetryDeadlineMs, setSequenceRetryDeadlineMs] = useState(0)
  const [sequenceRetryClockMs, setSequenceRetryClockMs] = useState(0)
  const [selectedWeekStartKey, setSelectedWeekStartKey] = useState("")
  const [selectedSequenceKey, setSelectedSequenceKey] = useState("")
  const [creditSelection, setCreditSelection] = useState({ sequenceKey: "", value: "" })
  const [guestName, setGuestName] = useState("")
  const [guestEmail, setGuestEmail] = useState(opening?.verifiedGuestEmail ?? "")
  const [guestPhone, setGuestPhone] = useState("")
  const [bookingRequestId, setBookingRequestId] = useState("")
  const [waitlistRequestId, setWaitlistRequestId] = useState("")
  const [waitlistCategoryId, setWaitlistCategoryId] = useState("")
  const [keepCategoryAddOns, setKeepCategoryAddOns] = useState(true)
  const [waitlistWindows, setWaitlistWindows] = useState([{ startsAt: "", endsAt: "" }])
  const [waitlistProviderChoice, setWaitlistProviderChoice] = useState<string | null>(null)
  const [waitlistProviderPreference, setWaitlistProviderPreference] = useState("PREFERRED")
  const [waitlistLocationChoice, setWaitlistLocationChoice] = useState<string | null>(null)
  const [legacyWaitlistLocationPreference, setLegacyWaitlistLocationPreference] = useState("")
  const hasFixedWaitlistLocations = Boolean(model.fixedLocations?.length)
  const waitlistLocationId = hasFixedWaitlistLocations ? waitlistLocationChoice ?? fixedLocationId
    : legacyWaitlistLocationPreference ? model.practiceId : ""
  const [waitlistLocationPreference, setWaitlistLocationPreference] = useState("PREFERRED")
  const waitlistFieldId = useId()
  const [heroStepIndicatorTarget, setHeroStepIndicatorTarget] = useState<HTMLElement | null>(null)
  const bookingResultRequestId = bookingActionState.resultRequestId
  const visibleBookingActionState = publicBookingActionStateForAttempt(
    bookingActionState,
    bookingResultRequestId,
    bookingRequestId,
  )
  const visibleWaitlistActionState = publicBookingActionStateForAttempt(
    waitlistActionState,
    waitlistResultRequestId,
    waitlistRequestId,
  )
  const bookingRetrySeconds = usePublicBookingRetryWindow(visibleBookingActionState)
  const waitlistRetrySeconds = usePublicBookingRetryWindow(visibleWaitlistActionState)
  const availableProviders = useMemo(() => isMobileVisit
    ? model.providers.filter(({ id }) => !id || model.mobileVisit?.providers.includes(id)) : model.providers,
  [isMobileVisit, model.mobileVisit, model.providers])
  // A fixed-venue share can select a provider that is unavailable for mobile visits.
  const defaultProviderId = (isMobileVisit ? undefined : model.initialProviderId) ?? initialProviderPreference.defaultProviderId
  const bookablePrimaryServices = isMobileVisit ? model.primaryServices.map((service) => ({
    ...service, variants: service.variants.filter(({ id }) => model.mobileVisit?.services.includes(id)),
  })).filter(({ variants }) => variants.length) : model.primaryServices
  const addOnVariants = useMemo(() => model.addOnServices.flatMap(({ variants }) => variants), [model.addOnServices])
  const selectedAddOns = useMemo(() => addOnVariants.filter(({ id }) => selectedAddOnVariantIds.includes(id)),
    [addOnVariants, selectedAddOnVariantIds])
  const primaryVariants = model.primaryServices.flatMap((service) => service.variants)
  const selectedPrimary = primaryVariants.find(({ id }) => id === selectedPrimaryVariantId)
  const packageDefinition = !isMobileVisit && selectedPrimary?.concurrentPackage
  const concurrentPackage = selectConcurrentPackage ? packageDefinition : undefined
  const concurrentSelection = concurrentPackage ? JSON.stringify(concurrentPackage.serviceVariantIds) : ""
  const reservePackage = Boolean(concurrentPackage)
  const successiveVisit = Boolean(model.successiveVisit && !isMobileVisit && !concurrentSelection && successiveVariantIds.length)
  const orderedVisitVariants = [selectedPrimary, ...successiveVariantIds.map((id) => primaryVariants.find((variant) => variant.id === id))]
    .filter((variant): variant is BookingVariant => Boolean(variant))
  const allowsTeamItinerary = model.successiveVisit?.allowsTeam
  const itineraryProviders = allowsTeamItinerary ? model.providers : sharedItineraryProviders(model.providers, orderedVisitVariants)
  const hasIncompatibleSuccessiveServices = successiveVisit && !allowsTeamItinerary && itineraryProviders.length === 0
  const selectedLeadProvider = visitProviders[selectedPrimaryVariantId]
  const sharedLeadProvider = itineraryProviders.some(({ id }) => id === selectedLeadProvider) ? selectedLeadProvider : ""
  function providersForService(variant: BookingVariant) {
    return itineraryProviders.filter(({ id }) => variant.providerIds.includes(id)
      && (allowsTeamItinerary || variant.id === selectedPrimaryVariantId || !sharedLeadProvider || id === sharedLeadProvider))
  }
  const serviceChoices = primaryVariants.filter((variant) =>
    variant.id !== selectedPrimaryVariantId && !successiveVariantIds.includes(variant.id)
      && itineraryProviders.some(({ id }) => variant.providerIds.includes(id)))
  const visitProvidersComplete = !successiveVisit || (orderedVisitVariants.length === successiveVariantIds.length + 1
    && orderedVisitVariants.every((variant) => providersForService(variant).some(({ id }) => id === visitProviders[variant.id])))
  const allowsCouplesBooking = Boolean(!isMobileVisit && !successiveVisit && !concurrentSelection && model.attendeeBooking && selectedPrimary?.couplesBooking && !opening && !replacement && !previewOptionsAction)
  const couplesBooking = allowsCouplesBooking && requestedCouplesBooking
  // Add-ons can use their own eligible providers when the practice allows team sequencing.
  const usesAddOns = !isMobileVisit && !successiveVisit && !reservePackage && !couplesBooking
  const allowsTeam = model.policy.teamSequencingEnabled
  const matchingProviders = (providerIds: string[], addOns: BookingVariant[]) => providerIds.filter((id) =>
    allowsTeam || addOns.every((variant) => variant.providerIds.includes(id)))
  const leadProviderIds = availableProviders.filter(({ id }) => selectedPrimary?.providerIds.includes(id)).map(({ id }) => id)
  const withSelectedAddOns = matchingProviders(leadProviderIds, usesAddOns ? selectedAddOns : [])
  const eligibleAddOns = addOnVariants.filter((variant) =>
    matchingProviders(withSelectedAddOns, [variant]).length)
  const providerChoices = availableProviders.filter(({ id }) => id ? withSelectedAddOns.includes(id) : withSelectedAddOns.length)
  const providerPreference = providerPreferenceModel(providerChoices)
  const currentProviderId = providerChoices.some(({ id }) => id === preferredProviderId)
    ? preferredProviderId : providerPreference.defaultProviderId
  const bookingProviderId = opening ? opening.preferredProviderId
    : successiveVisit ? visitProviders[selectedPrimaryVariantId] ?? "" : currentProviderId
  const waitlistProviderId = waitlistProviderChoice ?? currentProviderId
  const successiveSelection = successiveVisit && visitProvidersComplete
    ? JSON.stringify(successiveVariantIds.map((serviceVariantId) => ({ serviceVariantId, providerId: visitProviders[serviceVariantId] }))) : ""
  const orderedSelectedAddOnVariantIds = useMemo(() => opening?.addOnServiceVariantIds
    ?? (usesAddOns ? selectedAddOns.map(({ id }) => id) : []), [opening, selectedAddOns, usesAddOns])
  const sequenceWeekGrid = useMemo(() => buildSequenceWeekGrid(sequenceOptions, timeZone, selectedWeekStartKey), [timeZone, selectedWeekStartKey, sequenceOptions])
  const selectedSequenceOption = opening?.option ?? sequenceOptions.find((option) => sequenceOptionKey(option) === selectedSequenceKey) ?? null
  const reviewedSequenceKey = opening ? sequenceOptionKey(opening.option) : selectedSequenceKey
  const cancellationTerms = selectedSequenceOption?.items.map(({ serviceVariantId, serviceName }) => {
    const service = [...model.primaryServices, ...model.addOnServices]
      .find((entry) => entry.variants.some((variant) => variant.id === serviceVariantId))
    return { serviceVariantId, serviceName, policy: service?.cancellationPolicy ?? null }
  })
  const awaitsAvailabilityRecheck = sequenceHasSuppressedOption && sequenceOptions.length === 0
  const requiresPrepayment = Boolean(model.policy.prepaymentPolicyVersion)
  const terms = selectedSequenceOption?.items.map((item) => {
    const variant = [...model.primaryServices, ...model.addOnServices].flatMap((service) => service.variants)
      .find((variant) => variant.id === item.serviceVariantId)
    return {
      variant,
      merchant: model.merchants?.[item.providerUserId],
      ...((selectedSequenceOption.successiveVisit || selectedSequenceOption.concurrentPackage || selectedSequenceOption.providerOffer)
        ? { priceCents: item.priceCents, currency: item.currency }
        : { priceCents: variant?.priceCents, currency: variant?.currency }),
    }
  }) ?? []
  // Offline bookings still display the original business. A payment quote also needs a processor.
  const paymentRows = terms.map(({ priceCents, currency, merchant }) => ({
    merchantRef: merchant?.processor ? merchant.reviewKey : undefined, amountCents: priceCents, currency,
  }))
  const { cardReserveTerms: reserveTerms, waitlistFeeWaived, depositPolicy } = model.policy
  const reservationProcessor = selectedSequenceOption && model.merchants?.[selectedSequenceOption.items[0]?.providerUserId]?.processor
  const requiresDeposit = model.policy.prepaymentPolicyVersion === BOOKING_DEPOSIT_POLICY
  const firstItem = selectedSequenceOption?.items[0]
  const creditChoices = !opening && !replacement && !reserveTerms && !requiresDeposit && !selectedSequenceOption?.couplesBooking
    && !selectedSequenceOption?.successiveVisit && !selectedSequenceOption?.concurrentPackage && selectedSequenceOption?.items.length === 1 && firstItem
    ? availableBookingCredits(model.credits ?? [], {
      target: "APPOINTMENT", serviceVariantId: firstItem.serviceVariantId,
      merchantKey: model.creditMerchants?.[firstItem.providerUserId] ?? null,
      amountCents: terms[0]?.priceCents, currency: terms[0]?.currency, cancellationPolicy: model.creditCancellationPolicy,
    }) : []
  const creditOptions = requiresPrepayment ? creditChoices.filter((choice) => {
    const due = giftCreditAmountDue(choice)
    return due === 0 || (due >= 50 && choice.currency === "USD" && Boolean(terms[0]?.merchant?.processor))
  }) : creditChoices
  const reviewedCredit = creditSelection.sequenceKey === reviewedSequenceKey
    ? creditOptions.find((choice) => bookingCreditValue(choice) === creditSelection.value) : undefined
  const cardQuote = reserveTerms ? cardReserveQuote(paymentRows, reserveTerms, waitlistFeeWaived) : null
  const reserveTermsKey = reserveTerms && cardQuote ? cardReserveTermsKey(reserveTerms, cardQuote, waitlistFeeWaived) : ""
  const depositQuote = requiresDeposit ? bookingDepositQuote(paymentRows, depositPolicy) : null
  const prepaidTotal = reserveTerms ? cardQuote?.totalCents ?? null : requiresDeposit ? depositQuote?.amountCents ?? null
    : requiresPrepayment ? fullPrepaymentAmount(paymentRows) : null
  const creditRemainder = reviewedCredit ? giftCreditAmountDue(reviewedCredit) : null
  const onlinePaymentNeeded = requiresPrepayment && creditRemainder !== 0
  const prepaymentUnavailable = onlinePaymentNeeded && selectedSequenceOption && prepaidTotal === null
  const hasGiftCredit = creditOptions.some(({ kind }) => kind === "GIFT")
  const hasPrepaidUnit = creditOptions.some(({ kind }) => kind !== "GIFT")
  const displayedBookingStatus = selectedSequenceOption?.status ?? sequenceOptions[0]?.status
    ?? (model.policy.approvalMode === "AUTO_CONFIRM" ? "CONFIRMED" : "REQUESTED")
  const sequenceRetrySeconds = publicBookingRemainingRetrySeconds(
    sequenceRetryDeadlineMs,
    sequenceRetryClockMs || Date.now(),
  )

  const bookingReturnPath = model.rebookReturnPath ?? (pathname || `/book/${model.practiceSlug}`)
  const loginHref = `/login?callbackUrl=${encodeURIComponent(bookingReturnPath)}`
  const registerHref = `/register?callbackUrl=${encodeURIComponent(bookingReturnPath)}`
  const needsGuestContact = !model.viewer.isSignedIn && !replacement
  const guestContactComplete = !needsGuestContact || (
    guestName.trim().length > 0 &&
    /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(guestEmail.trim()) &&
    guestPhone.trim().length > 0
  )
  const canContinueToTime = guestContactComplete && visitProvidersComplete && Boolean(opening || providerChoices.length)

  useEffect(() => {
    if (!opening) setPreferredProviderId(defaultProviderId)
  }, [opening, defaultProviderId])

  useEffect(() => {
    setHeroStepIndicatorTarget(document.getElementById("public-booking-step-indicators"))
  }, [])

  useEffect(() => {
    setBookingRequestId((current) => current || createBrowserPublicBookingRequestId())
    setWaitlistRequestId((current) => current || createBrowserPublicBookingRequestId())
  }, [])

  useEffect(() => {
    if (visibleBookingActionState.status === "SUCCESS" && presentedBookingRequestId.current !== bookingResultRequestId) {
      presentedBookingRequestId.current = bookingResultRequestId
      setReceipt(visibleBookingActionState.receipt)
      setMobileAddress(emptyMobileAddress)
      setActiveStep("services")
      setSelectedSequenceKey("")
      setReloadToken((value) => value + 1)
      setBookingRequestId(createBrowserPublicBookingRequestId())
      if ((opening || replacement) && visibleBookingActionState.receipt) return
      const redirectTo = visibleBookingActionState.redirectTo
      // The legal and branded routes can both submit a booking. Keep the
      // confirmation mounted on the current route when arriving via an alias.
      router.push(visibleBookingActionState.receipt && pathname && !redirectTo.startsWith(`${pathname}?`)
        && redirectTo.endsWith("?booking=requested") ? `${pathname}?booking=requested` : redirectTo)
    }
  }, [bookingResultRequestId, opening, pathname, replacement, router, visibleBookingActionState])

  useEffect(() => {
    if (visibleWaitlistActionState.status === "SUCCESS") {
      setWaitlistRequestId(createBrowserPublicBookingRequestId())
      router.push(visibleWaitlistActionState.redirectTo)
    }
  }, [router, visibleWaitlistActionState])

  useEffect(() => {
    if (!sequenceRetryDeadlineMs) return
    setSequenceRetryClockMs(Date.now())
    const intervalId = window.setInterval(() => {
      const now = Date.now()
      setSequenceRetryClockMs(now)
      if (publicBookingRemainingRetrySeconds(sequenceRetryDeadlineMs, now) === 0) {
        window.clearInterval(intervalId)
      }
    }, 1_000)

    return () => window.clearInterval(intervalId)
  }, [sequenceRetryDeadlineMs])

  useEffect(() => {
    suppressedSequence.current = null
    setSelectedSequenceKey("")
  }, [couplesBooking, fixedLocationId, isMobileVisit, postalCode, model.practiceId, model.practiceSlug, orderedSelectedAddOnVariantIds, bookingProviderId, requestedPressureLevel, selectedPrimaryVariantId, successiveSelection, concurrentSelection])

  useEffect(() => {
    if (opening) return
    setSequenceHasSuppressedOption(false)
    if (!selectedPrimaryVariantId || (isMobileVisit && !postalCode) || (successiveVisit && !successiveSelection)) {
      setSequenceOptions([])
      setSequenceError("")
      setSequenceLoaded(false)
      setSequenceLoading(false)
      setSequenceRetryDeadlineMs(0)
      return
    }

    setSequenceLoading(true)
    setSequenceError("")
    setSequenceLoaded(false)
    setSequenceOptions([])
    setSequenceRetryDeadlineMs(0)

    return schedulePublicAvailabilityRequest(async (signal) => {
      try {
        const selection = {
          primaryServiceVariantId: selectedPrimaryVariantId,
          addOnServiceVariantIds: orderedSelectedAddOnVariantIds,
          requestedPressureLevel,
          preferredProviderId: bookingProviderId,
          fixedLocationId,
          ...(concurrentSelection && { concurrentServiceVariantIds: JSON.parse(concurrentSelection) }),
          ...(successiveSelection && { successiveServices: JSON.parse(successiveSelection) }),
          ...(couplesBooking && { couplesBooking: true }),
          ...(isMobileVisit ? { mobilePostalCode: postalCode } : {}),
        }
        if (previewOptionsAction) {
          const options = await previewOptionsAction(selection)
          if (signal.aborted) return
          setSequenceOptions(options)
          setSequenceLoaded(true)
          return
        }
        const response = await fetch(`/api/book/${model.practiceSlug}/sequence-options`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(selection),
          signal,
        })
        const payload = await response.json().catch(() => ({}))

        if (signal.aborted) return
        if (response.status === 429) {
          const retryAfterSeconds = publicBookingRetryAfterSeconds(response.headers.get("Retry-After"))
          if (retryAfterSeconds) {
            setSequenceRetryDeadlineMs(Date.now() + retryAfterSeconds * 1_000)
            setSequenceError("Too many availability requests. Please wait before trying again.")
          } else {
            setSequenceError("Unable to load available times. Try again when you're ready.")
          }
          setSequenceLoaded(true)
          return
        }
        if (response.status === 503) {
          setSequenceError("Booking availability is temporarily unavailable. Try again when you're ready.")
          setSequenceLoaded(true)
          return
        }
        if (!response.ok && isMobileVisit && typeof payload.error === "string") {
          setSequenceError(payload.error)
          setSequenceLoaded(true)
          return
        }
        if (!response.ok) {
          throw new Error("Unable to load available times.")
        }

        const options: SequenceOption[] = Array.isArray(payload.options) ? payload.options : []
        const suppressed = suppressedSequence.current
        // Hide only the rejected option while a cached response can still carry it.
        const visibleOptions = suppressed && suppressed.expiresAt > Date.now()
          ? options.filter((option) => option.status !== suppressed.status || sequenceOptionKey(option) !== suppressed.optionKey)
          : options
        const hidRejectedOption = visibleOptions.length < options.length
        if (!hidRejectedOption) suppressedSequence.current = null
        setSequenceHasSuppressedOption(hidRejectedOption)
        setSequenceOptions(visibleOptions)
        setSequenceLoaded(true)
      } catch (error) {
        if (signal.aborted || (error instanceof DOMException && error.name === "AbortError")) {
          return
        }

        setSequenceOptions([])
        setSequenceError("Unable to load available times. Try again when you're ready.")
        setSequenceLoaded(true)
      } finally {
        if (!signal.aborted) {
          setSequenceLoading(false)
        }
      }
    })
  }, [couplesBooking, fixedLocationId, isMobileVisit, postalCode, opening, model.practiceSlug, orderedSelectedAddOnVariantIds, bookingProviderId, previewOptionsAction, reloadToken, requestedPressureLevel, selectedPrimaryVariantId, successiveVisit, successiveSelection, concurrentSelection])

  useEffect(() => {
    if (sequenceWeekGrid.weeks.length === 0) {
      setSelectedWeekStartKey("")
      setSelectedSequenceKey("")
      return
    }

    if (!selectedWeekStartKey || !sequenceWeekGrid.weeks.some((week) => week.weekStartKey === selectedWeekStartKey)) {
      setSelectedWeekStartKey(sequenceWeekGrid.weeks[0].weekStartKey)
      setSelectedSequenceKey("")
    }
  }, [selectedWeekStartKey, sequenceWeekGrid.weeks])

  function toggleAddOn(variantId: string) {
    setSelectedAddOnVariantIds((current) => {
      if (current.includes(variantId)) return current.filter((id) => id !== variantId)
      if (current.length >= MAX_PUBLIC_ADD_ONS) return current
      return [...current, variantId]
    })
  }

  function selectPrimaryVariant(variant?: BookingVariant) {
    const next = variant?.id ?? ""
    if (next === selectedPrimaryVariantId) return
    const retained: BookingVariant[] = []
    if (variant) {
      for (const addOn of selectedAddOns) {
        if (matchingProviders(variant.providerIds, [...retained, addOn]).length) retained.push(addOn)
      }
    }
    setSelectedPrimaryVariantId(next)
    setSelectedAddOnVariantIds(retained.map(({ id }) => id))
    setRequestedCouplesBooking(false)
    setSelectConcurrentPackage(false)
    setSuccessiveVariantIds((ids) => ids.filter((id) => id !== next))
    setNextServiceId("")
  }

  function startNewBookingRequest() {
    // The current request ID must survive until its submitted result can be presented.
    if (bookingPending) return
    setBookingRequestId(createBrowserPublicBookingRequestId())
  }

  /** Refreshes after a rejected submit and scopes suppression to that exact selection. */
  function refreshRejectedSequence() {
    if (bookingPending) return
    if (replacement) {
      window.location.reload()
      return
    }
    if (opening) {
      startNewBookingRequest()
      router.refresh()
      return
    }
    const rejected = rejectedSequence.current
    const descriptorKey = JSON.stringify([
      model.practiceId, selectedPrimaryVariantId, bookingProviderId, String(requestedPressureLevel), fixedLocationId, postalCode, couplesBooking,
      successiveSelection, concurrentSelection, ...orderedSelectedAddOnVariantIds,
    ])
    if (rejected?.descriptorKey === descriptorKey && rejected.optionKey) {
      suppressedSequence.current = { ...rejected, expiresAt: Date.now() + REJECTED_SEQUENCE_CACHE_WINDOW_MS }
    }
    startNewBookingRequest()
    setSelectedSequenceKey("")
    setReloadToken((value) => value + 1)
    router.refresh()
  }

  function startNewWaitlistRequest() {
    setWaitlistRequestId(createBrowserPublicBookingRequestId())
  }

  function updateWaitlistWindow(index: number, field: "startsAt" | "endsAt", value: string) {
    setWaitlistWindows((windows) => windows.map((window, position) => (
      position === index ? { ...window, [field]: value } : window
    )))
  }

  function checkDistance() {
    if (!model.proximity.enabled || typeof model.proximity.latitude !== "number" || typeof model.proximity.longitude !== "number") {
      setDistanceNotice("This practice has not published a location check yet.")
      return
    }
    if (!navigator.geolocation) {
      setDistanceNotice("Your browser cannot check distance. Review the practice location before booking.")
      return
    }

    navigator.geolocation.getCurrentPosition(
      (position) => {
        const miles = distanceMiles(
          { latitude: position.coords.latitude, longitude: position.coords.longitude },
          { latitude: model.proximity.latitude!, longitude: model.proximity.longitude! },
        )
        if (miles > model.proximity.radiusMiles) {
          setDistanceNotice(`This booking page looks about ${Math.round(miles)} miles from you. You can still book if you are traveling or this is intentional; a therapist directory can help with closer options later.`)
        } else {
          setDistanceNotice("")
        }
      },
      () => setDistanceNotice("Distance check was not allowed. You can still book if this is the right practice."),
      { maximumAge: 10 * 60_000, timeout: 10_000 },
    )
  }

  if (!firstPrimaryVariant) {
    return (
      <AppSurface
        title="No online services yet"
        description="This practice has not published client-visible primary services."
      />
    )
  }

  const receiptSummary = receipt && !bookingPending ? (
    <section className="mx-4 rounded-lg border border-border/80 bg-card p-4 sm:mx-6" role="status">
      <h2 className="font-semibold">{replacement
        ? receipt.confirmed ? "Replacement confirmed" : "Replacement requested"
        : receipt.couplesBooking ? receipt.confirmed ? "Couples visit confirmed" : "Couples visit requested"
        : receipt.concurrentPackage ? receipt.confirmed ? "Concurrent package confirmed" : "Concurrent package requested"
        : receipt.successiveVisit ? receipt.confirmed ? "Multi-service visit confirmed" : "Multi-service visit requested"
        : receipt.confirmed ? "Appointment confirmed" : "Appointment request sent"}</h2>
      {replacement && <p className="text-sm">{receipt.confirmed
        ? "Your original appointment was released." : "Your original appointment stays in place while the practice reviews your request."}</p>}
      {receipt.concurrentPackage && <p className="text-sm">{receipt.concurrentPackage}</p>}
      <p className="text-sm">Arrival {timeLabel(receipt.startsAt, receipt.mobileVisit?.timezone ?? receipt.location?.timezone ?? model.timeZone, Boolean(receipt.location || receipt.mobileVisit))}</p>
      <p className="text-sm">Finish {timeLabel(receipt.endsAt, receipt.mobileVisit?.timezone ?? receipt.location?.timezone ?? model.timeZone, Boolean(receipt.location || receipt.mobileVisit))}</p>
      {receipt.credit && <BookingCreditReceiptSummary credit={receipt.credit} />}
      {receipt.location && <FixedLocationDetails location={receipt.location} />}
      {receipt.mobileVisit && <p className="text-sm">{MOBILE_VISIT_LABEL} · {mobileVisitAddressLabel(receipt.mobileVisit.address)}</p>}
      {receipt.managementHref && (
        <Link className="text-sm text-primary underline" prefetch={false} href={receipt.managementHref}>Manage booking</Link>
      )}
    </section>
  ) : null
  if (replacement && receiptSummary) return <div className="grid w-full gap-4">{receiptSummary}</div>

  return (
    <div className="grid w-full gap-4">
      {replacement && !receipt && (
        <section className="mx-4 rounded-lg border border-border/80 bg-card p-4 sm:mx-6">
          <h2 className="font-semibold">Reschedule booking</h2>
          <p className="text-sm">Your original appointment stays in place until a replacement is confirmed.</p>
          <h3 className="mt-3 font-medium">Original appointment</h3>
          <p className="text-sm">{timeLabel(replacement.model.appointments[0].startsAt, replacement.model.timeZone, false, BOOKING_REVIEW_LOCALE)}</p>
          {replacement.model.location && <p className="text-sm">{replacement.model.location}</p>}
          <ul className="space-y-2 text-sm">{replacement.model.appointments.map((item, index) => (
            <li key={index}>
              <p>{item.name}{item.variant && ` · ${item.variant}`}{item.currency && ` · ${moneyLabel(item.priceCents, item.currency, BOOKING_REVIEW_LOCALE)}`}</p>
              {item.cancellationPolicy && <p className="whitespace-pre-line">{item.cancellationPolicy}</p>}
            </li>
          ))}</ul>
        </section>
      )}
      {receiptSummary}
      {!opening && heroStepIndicatorTarget ? createPortal(<BookingStepBadges activeStep={activeStep} />, heroStepIndicatorTarget) : null}
      {!opening && <div className="mx-auto w-full max-w-6xl px-4 sm:px-6 lg:px-8 min-[760px]:hidden">
        <BookingStepBadges activeStep={activeStep} />
      </div>}

      {activeStep === "services" && !opening ? (
        <div className="mx-auto w-full max-w-6xl px-4 sm:px-6 lg:px-8">
          <Card className="w-full border-border/80 bg-card/95 shadow-lg shadow-black/15 backdrop-blur">
            <CardHeader>
              <CardTitle>Services and add-ons</CardTitle>
              <CardDescription>Build one continuous booking request. Add-ons are scheduled after the primary service.</CardDescription>
            </CardHeader>
            <CardContent className="grid gap-4">
            {(canChooseMobile || (model.fixedLocations?.length ?? 0) > 1) && <div className="grid gap-2">
              <Label htmlFor={locationFieldId}>Booking location</Label>
              <select id={locationFieldId} value={isMobileVisit ? "mobile-visit" : fixedLocationId} disabled={bookingPending}
                className="w-full rounded-md border border-input bg-background px-3 py-2 sm:max-w-sm"
                onChange={(event) => {
                  const visit = event.target.value === "mobile-visit"
                  setIsMobileVisit(visit)
                  setMobileAddress(emptyMobileAddress)
                  if (visit) {
                    setSuccessiveVariantIds([])
                    setSelectConcurrentPackage(false)
                  }
                  if (visit && preferredProviderId && !model.mobileVisit?.providers.includes(preferredProviderId)) {
                    const providers = model.providers.filter(({ id }) => !id || model.mobileVisit?.providers.includes(id))
                    setPreferredProviderId(providerPreferenceModel(providers).defaultProviderId)
                  }
                  setChosenLocationId(visit ? "" : event.target.value)
                  setSelectedSequenceKey("")
                  setSelectedWeekStartKey("")
                  const choices = model.primaryServices.flatMap(({ variants }) => variants)
                    .filter(({ id }) => !visit || model.mobileVisit?.services.includes(id))
                  if (!choices.some(({ id }) => id === selectedPrimaryVariantId)) selectPrimaryVariant(choices[0])
                  startNewBookingRequest()
                }}>
                {model.fixedLocations?.length ? model.fixedLocations.map(({ id, name }) => <option key={id} value={id}>{name}</option>)
                  : <option value="">{model.locationLabel ?? "At the practice"}</option>}
                {canChooseMobile && <option value="mobile-visit">{MOBILE_VISIT_LABEL}</option>}
              </select>
            </div>}
            {fixedLocation && <FixedLocationDetails location={fixedLocation} />}
            {isMobileVisit && <div className="grid max-w-xs gap-2">
              <Label htmlFor={`${locationFieldId}-zip`}>Visit ZIP code</Label>
              <Input id={`${locationFieldId}-zip`} type="text" inputMode="numeric" maxLength={5} autoComplete="postal-code"
                value={mobileZipInput} onChange={(event) => {
                  setMobileZipInput(event.target.value)
                  setMobileAddress(emptyMobileAddress)
                }} />
            </div>}
            <div className="grid gap-2">
              <p className="text-sm font-medium">Primary service</p>
              {bookablePrimaryServices.flatMap((service) => service.variants.map((variant) => {
                const price = moneyLabel(variant.priceCents, variant.currency)
                const selected = variant.id === selectedPrimaryVariantId

                return (
                  <button
                    key={variant.id}
                    type="button"
                    aria-pressed={selected}
                    onClick={() => selectPrimaryVariant(variant)}
                    className={cn(
                      "w-full rounded-lg border p-4 text-left transition hover:border-primary/70 hover:bg-primary/5",
                      selected ? "border-primary/70 bg-primary/10" : "border-border/70 bg-background/60",
                    )}
                  >
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <p className="font-medium">{service.name}</p>
                        <p className="mt-1 text-sm text-muted-foreground">
                          {variant.name} · {variant.durationMinutes} min{price ? ` · ${price}` : ""}
                        </p>
                        {variant.providerSpecific && (
                          <p className="mt-1 text-sm text-muted-foreground">
                            {[...new Set(availableProviders.filter(({ id }) => variant.providerIds.includes(id)).map(({ label }) => label))].join(", ")}
                          </p>
                        )}
                        {variant.concurrentPackage && !isMobileVisit && <p className="mt-1 text-sm">{variant.concurrentPackage.name} package available</p>}
                        <p className="mt-1 line-clamp-2 text-sm text-muted-foreground">
                          {service.description ?? "Choose add-ons, pressure preference, and time."}
                        </p>
                      </div>
                      {selected ? <Check data-icon="inline-start" className="mt-0.5 text-brand-orange" /> : null}
                    </div>
                  </button>
                )
              }))}
            </div>

            {packageDefinition && !couplesBooking && !successiveVisit && (
              <div className="grid gap-2 rounded-md border p-3 text-sm">
                <label className="flex items-start gap-2">
                  <input className="mt-1" type="checkbox" checked={Boolean(concurrentPackage)} onChange={(event) => {
                    setSelectConcurrentPackage(event.target.checked)
                    startNewBookingRequest()
                  }} />
                  <span>Book {packageDefinition.name} <span className="block text-muted-foreground">
                    Different providers deliver these services at the same time.
                  </span></span>
                </label>
                {concurrentPackage && <ul className="list-inside list-disc">
                  {[selectedPrimaryVariantId, ...concurrentPackage.serviceVariantIds].map((id) => {
                    const variant = primaryVariants.find((entry) => entry.id === id)
                    return variant && <li key={id}>{variant.serviceName} · {variant.name}</li>
                  })}
                </ul>}
              </div>
            )}
            {allowsCouplesBooking && (
              <label className="grid grid-cols-[auto_1fr] items-start gap-x-2 text-sm">
                <input className="mt-1" type="checkbox" checked={couplesBooking} onChange={(event) => {
                  setRequestedCouplesBooking(event.target.checked)
                  startNewBookingRequest()
                }} />
                <span>Book a couples visit <span className="block text-muted-foreground">Two therapists, one room, and the same start time.{selectedPrimary?.priceCents != null
                  ? ` ${moneyLabel(selectedPrimary.priceCents, selectedPrimary.currency)} per person.` : ""}</span></span>
              </label>
            )}
            {model.successiveVisit && !isMobileVisit && !couplesBooking && !concurrentSelection && (serviceChoices.length > 0 || successiveVisit) && (
              <div className="grid gap-2 border-t pt-4">
                <p className="text-sm font-medium">Successive services</p>
                {hasIncompatibleSuccessiveServices && <p role="status" className="text-sm">
                  No single provider offers all these services. Choose a different primary service or remove a successive service.
                </p>}
                {successiveVisit && <ol className="grid gap-2 text-sm">
                  {orderedVisitVariants.slice(1).map((variant, index) => (
                    <li key={variant.id} className="flex flex-wrap items-center justify-between gap-2">
                      <span>{index + 2}. {variant.serviceName} · {variant.name}</span>
                      <Button type="button" variant="outline" size="sm" aria-label={`Remove ${variant.serviceName} · ${variant.name}`} onClick={() => {
                        setSuccessiveVariantIds((ids) => ids.filter((id) => id !== variant.id))
                        startNewBookingRequest()
                      }}>Remove</Button>
                    </li>
                  ))}
                </ol>}
                {serviceChoices.length > 0 && successiveVariantIds.length < MAX_PUBLIC_SUCCESSIVE_SERVICES && (
                  <div className="grid gap-2 sm:max-w-lg">
                    <label className="grid gap-2 text-sm">
                      Next service
                      <select value={nextServiceId} className="w-full rounded-md border border-input bg-background px-3 py-2"
                        onChange={(event) => setNextServiceId(event.target.value)}>
                        <option value="">Choose a service</option>
                        {serviceChoices.map((variant) => (
                          <option key={variant.id} value={variant.id}>{variant.serviceName} · {variant.name}</option>
                        ))}
                      </select>
                    </label>
                    <Button type="button" variant="outline" className="w-fit"
                      disabled={!serviceChoices.some(({ id }) => id === nextServiceId)} onClick={() => {
                        setSuccessiveVariantIds((ids) => [...ids, nextServiceId])
                        setNextServiceId("")
                        startNewBookingRequest()
                      }}>Add service</Button>
                  </div>
                )}
              </div>
            )}
            {!isMobileVisit && !couplesBooking && !successiveVisit && !concurrentSelection && eligibleAddOns.length > 0 ? (
              <>
                <Separator />
                <div className="grid gap-2">
                  <p className="text-sm font-medium">Add-ons</p>
                  <p className="text-xs text-muted-foreground">Choose up to {MAX_PUBLIC_ADD_ONS} add-ons.</p>
                  {eligibleAddOns.map((variant) => {
                    const price = moneyLabel(variant.priceCents, variant.currency)
                    const selected = selectedAddOnVariantIds.includes(variant.id)
                    const disabled = !selected && selectedAddOnVariantIds.length >= MAX_PUBLIC_ADD_ONS

                    return (
                      <button
                        key={variant.id}
                        type="button"
                        aria-pressed={selected}
                        onClick={() => toggleAddOn(variant.id)}
                        disabled={disabled}
                        className={cn(
                          "flex items-center justify-between gap-3 rounded-md border px-3 py-2 text-left text-sm transition hover:border-primary/70",
                          selected ? "border-primary/70 bg-primary/10" : "border-border/70 bg-background/60",
                          disabled && "cursor-not-allowed opacity-50 hover:border-border/70",
                        )}
                      >
                        <span>
                          {variant.serviceName} · {variant.name}
                          <span className="ml-2 text-muted-foreground">{variant.durationMinutes} min{price ? ` · ${price}` : ""}</span>
                        </span>
                        {selected ? <Check className="size-4 text-brand-orange" /> : <Plus className="size-4 text-muted-foreground" />}
                      </button>
                    )
                  })}
                </div>
              </>
            ) : null}

            <div className="flex justify-end">
              <Button type="button" className="bg-primary hover:bg-brand-orange-glow"
                disabled={!selectedPrimary || hasIncompatibleSuccessiveServices || (isMobileVisit && !postalCode)} onClick={() => setActiveStep("details")}>
                Continue
              </Button>
            </div>
            </CardContent>
          </Card>
        </div>
      ) : null}

      {activeStep === "details" ? (
        <div className="mx-auto grid w-full max-w-6xl gap-4 px-4 sm:px-6 lg:px-8 xl:grid-cols-[minmax(0,0.95fr)_minmax(0,1.05fr)]">
          {opening ? <AppSurface title="Waitlist opening">
            <p>Arrival {timeLabel(opening.option.startsAt, timeZone, true, BOOKING_REVIEW_LOCALE)}</p>
            <p>{opening.verifiedGuestEmail
              ? "Your email is verified. Enter your name and phone to continue."
              : "Enter the email address that received this opening."}</p>
            <Button disabled={!canContinueToTime} onClick={() => setActiveStep("time")}>Review booking</Button>
          </AppSurface> : <Card className="border-border/80 bg-card/95 shadow-lg shadow-black/15 backdrop-blur">
            <CardHeader>
              <CardTitle>Preferences</CardTitle>
              <CardDescription>Set pressure and provider preferences before choosing a time.</CardDescription>
            </CardHeader>
            <CardContent className="grid gap-4">
              <div className="grid gap-3">
                <div className="flex items-center gap-2">
                  <SlidersHorizontal className="size-4 text-brand-orange" />
                  <p className="text-sm font-medium">Preferred pressure</p>
                </div>
                <div className="grid grid-cols-5 gap-2">
                  {[1, 2, 3, 4, 5].map((level) => (
                    <button
                      key={level}
                      type="button"
                      aria-pressed={requestedPressureLevel === level}
                      onClick={() => setRequestedPressureLevel(level)}
                      className={cn(
                        "rounded-md border px-3 py-2 text-sm font-medium transition hover:border-primary/70",
                        requestedPressureLevel === level ? "border-primary/70 bg-primary/10" : "border-border/70 bg-background/60",
                      )}
                    >
                      {level}
                    </button>
                  ))}
                </div>
                <p className="text-xs text-muted-foreground">
                  Pressure is a comfort preference from light to firm. Higher pressure does not necessarily mean deep tissue.
                </p>
              </div>

              {successiveVisit && <fieldset className="grid gap-3 border-t pt-3">
                <legend className="text-sm font-medium">Providers for your itinerary</legend>
                {orderedVisitVariants.map((variant) => {
                  const choices = providersForService(variant)
                  const selected = visitProviders[variant.id]
                  return <label className="grid gap-1 text-sm" key={variant.id}>
                    {variant.serviceName} · {variant.name}
                    <select value={choices.some(({ id }) => id === selected) ? selected : ""}
                      className="w-full rounded-md border border-input bg-background px-3 py-2"
                      onChange={(event) => setVisitProviders((providers) => ({ ...providers, [variant.id]: event.target.value }))}>
                      <option value="">{choices.length ? "Choose a provider" : "No eligible provider"}</option>
                      {choices.map(({ id, label }) => <option key={id} value={id}>{label}</option>)}
                    </select>
                  </label>
                })}
              </fieldset>}
              {!successiveVisit && providerPreference.shouldShowProviderPreference ? (
                <>
                  <Separator />
                  <div className="grid gap-2">
                    <p className="text-sm font-medium">{reservePackage ? "Lead provider preference" : "Provider preference"}</p>
                    <div className="grid gap-2 sm:grid-cols-2">
                      {providerChoices.map((provider) => (
                        <button
                          key={provider.id || "any-provider"}
                          type="button"
                          aria-pressed={provider.id === currentProviderId}
                          onClick={() => setPreferredProviderId(provider.id)}
                          className={cn(
                            "rounded-md border p-3 text-left text-sm transition hover:border-primary/70 hover:bg-primary/5",
                            provider.id === currentProviderId ? "border-primary/70 bg-primary/10" : "border-border/70 bg-background/60",
                          )}
                        >
                          <UserRound className="mb-2 size-4 text-brand-orange" />
                          {provider.label}
                        </button>
                      ))}
                    </div>
                  </div>
                </>
              ) : null}

              <div className="flex flex-wrap justify-between gap-2">
                <Button type="button" variant="outline" disabled={bookingPending} onClick={() => setActiveStep("services")}>Back</Button>
                <div className="grid gap-2 justify-items-end">
                  <Button type="button" className="bg-primary hover:bg-brand-orange-glow" disabled={!canContinueToTime} onClick={() => setActiveStep("time")}>
                    Choose time
                  </Button>
                  {!visitProvidersComplete && <p className="text-xs text-muted-foreground">Choose a provider for every service.</p>}
                  {!guestContactComplete && <p className="text-xs text-muted-foreground">Enter contact details before choosing a time.</p>}
                </div>
              </div>
            </CardContent>
          </Card>}

          {needsGuestContact ? (
            <AccountBenefitsCard
              guestName={guestName}
              guestEmail={guestEmail}
              guestPhone={guestPhone}
              verifiedGuestEmail={Boolean(opening?.verifiedGuestEmail)}
              loginHref={loginHref}
              registerHref={registerHref}
              onGuestNameChange={setGuestName}
              onGuestEmailChange={setGuestEmail}
              onGuestPhoneChange={setGuestPhone}
            />
          ) : null}
        </div>
      ) : null}

      {activeStep === "time" ? (
        <Card className="w-full rounded-none border-x-0 border-border/80 bg-card/95 shadow-lg shadow-black/15 backdrop-blur">
          <CardHeader>
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <CardTitle className="flex items-center gap-2">
                  <CalendarDays data-icon="inline-start" className="text-brand-orange" />
                  {opening ? "Review waitlist opening" : "Choose a time"}
                </CardTitle>
                <CardDescription>
                  {reserveTerms
                    ? (displayedBookingStatus === "CONFIRMED"
                      ? "Save a card to confirm your appointment." : "Save a card after the practice approves your request.")
                    : requiresDeposit
                      ? (displayedBookingStatus === "CONFIRMED"
                        ? "Pay the deposit to confirm your appointment." : "Pay the deposit after the practice approves your request.")
                      : requiresPrepayment
                        ? reviewedCredit
                          ? creditRemainder === 0
                            ? (displayedBookingStatus === "CONFIRMED"
                              ? "Your selected credit covers this booking. This time confirms immediately."
                              : "Your selected credit covers this booking if the practice approves your request.")
                            : (displayedBookingStatus === "CONFIRMED"
                              ? "Pay the remaining balance to confirm your appointment."
                              : "Pay the remaining balance after the practice approves your request.")
                          : (displayedBookingStatus === "CONFIRMED"
                            ? "These times are confirmed after full payment." : "Full payment is required after the practice approves your request.")
                        : displayedBookingStatus === "CONFIRMED" ? "These times confirm immediately." : "These times are sent as appointment requests."}
                </CardDescription>
              </div>
            </div>
          </CardHeader>
          <CardContent className="grid gap-4 p-0 pb-6">
            {fixedLocation && !receipt && <div className="mx-4 sm:mx-6"><FixedLocationDetails location={fixedLocation} /></div>}
            <p role="status" aria-live="polite" aria-atomic="true" className={awaitsAvailabilityRecheck ? "mx-4 text-sm text-muted-foreground sm:mx-6" : "sr-only"}>
              {awaitsAvailabilityRecheck
                ? "Updated times are still pending."
                : sequenceLoading && !sequenceLoaded
                  ? "Loading available times."
                  : sequenceError
                    ? sequenceRetryDeadlineMs > 0 && sequenceRetrySeconds === 0
                      ? PUBLIC_BOOKING_RETRY_READY_MESSAGE
                      : sequenceError
                    : sequenceLoaded
                      ? "Available times are ready."
                      : ""}
            </p>
            {sequenceHasSuppressedOption ? (
              <Button type="button" variant="outline" className="mx-4 w-fit sm:mx-6" disabled={bookingPending} onClick={() => {
                setSelectedSequenceKey("")
                setReloadToken((value) => value + 1)
              }}>
                Check availability again
              </Button>
            ) : null}
            {sequenceLoading && !sequenceLoaded ? (
              <div className="mx-4 rounded-lg border border-border/80 bg-background/50 p-6 sm:mx-6">
                <p className="text-sm text-muted-foreground">Loading available times...</p>
              </div>
            ) : sequenceError ? (
              <div className="mx-4 rounded-lg border border-dashed border-border/80 bg-background/50 p-6 sm:mx-6">
                <p className="text-sm text-muted-foreground">
                  {sequenceError}
                  {sequenceRetrySeconds > 0 ? ` ${publicBookingRetryDelayLabel(sequenceRetrySeconds)}` : ""}
                </p>
                <Button
                  type="button"
                  variant="outline"
                  className="mt-4"
                  disabled={sequenceRetrySeconds > 0}
                  onClick={() => setReloadToken((value) => value + 1)}
                >
                  {sequenceRetrySeconds > 0 ? `Try again in ${sequenceRetrySeconds}s` : "Try again"}
                </Button>
                {(!opening || needsGuestContact) && <Button type="button" variant="outline" className="mt-4 ml-2" disabled={bookingPending} onClick={() => setActiveStep("details")}>Back</Button>}
                {isMobileVisit && <Button type="button" variant="outline" className="mt-4 ml-2" disabled={bookingPending} onClick={() => setActiveStep("services")}>Change ZIP code</Button>}
              </div>
            ) : opening || sequenceWeekGrid.weeks.length > 0 ? (
              <>
                {opening ? (
                  <div className="space-y-1 px-4 text-sm sm:px-6">
                    <p>Arrival {timeLabel(opening.option.startsAt, timeZone, true, BOOKING_REVIEW_LOCALE)}</p>
                    <p>Finish {timeLabel(opening.option.endsAt, timeZone, true, BOOKING_REVIEW_LOCALE)}</p>
                    {opening.expiresAt && <p>Reserved for you until <time dateTime={opening.expiresAt}>
                      {new Intl.DateTimeFormat(BOOKING_REVIEW_LOCALE, { timeZone, month: "short", day: "numeric",
                        hour: "numeric", minute: "2-digit", timeZoneName: "short" }).format(new Date(opening.expiresAt))}
                    </time>.</p>}
                    {model.locationLabel && <p>{model.locationLabel}</p>}
                    <ul className="list-disc pl-5">{opening.option.items.map((item, index) => {
                      const termsRow = terms[index]
                      const price = termsRow?.currency ? moneyLabel(termsRow.priceCents ?? null, termsRow.currency, BOOKING_REVIEW_LOCALE) : null
                      return <li key={item.sortOrder}>
                        {item.serviceName} · {item.serviceVariantName} · {item.providerLabel}{price ? ` · ${price}` : ""}
                      </li>
                    })}</ul>
                  </div>
                ) : <WeeklyAvailabilityPicker
                  grid={sequenceWeekGrid}
                  selectedOption={selectedSequenceOption}
                  selectedSequenceKey={selectedSequenceKey}
                  timeZone={timeZone}
                  onSelectSequence={setSelectedSequenceKey}
                  onSelectWeek={(weekStartKey) => {
                    setSelectedWeekStartKey(weekStartKey)
                    setSelectedSequenceKey("")
                  }}
                />}

                <div className="flex flex-wrap items-center justify-between gap-2 px-4 sm:px-6">
                  {(!opening || needsGuestContact) && <Button type="button" variant="outline" disabled={bookingPending} onClick={() => setActiveStep("details")}>Back</Button>}
                  {previewOptionsAction ? <p className="text-sm text-muted-foreground">Appointment submission is disabled in preview.</p> : (
                  <form action={bookingFormAction} aria-busy={bookingPending} className={isMobileVisit ? "grid w-full gap-3" : undefined}>
                    <input type="hidden" name="requestId" value={bookingRequestId} />
                    {opening && <input type="hidden" name="waitlistOpeningId" value={opening.id} />}
                    <input type="hidden" name="practiceId" value={model.practiceId} />
                    {fixedLocationId && <input type="hidden" name="fixedLocationId" value={fixedLocationId} />}
                    {isMobileVisit && <MobileVisitAddressFields postalCode={postalCode} address={mobileAddress} onChange={setMobileAddress} />}
                    <input type="hidden" name="primaryServiceVariantId" value={selectedPrimaryVariantId} />
                    {couplesBooking && <input type="hidden" name="couplesBooking" value="yes" />}
                    {orderedSelectedAddOnVariantIds.map((variantId) => (
                      <input key={variantId} type="hidden" name="addOnServiceVariantIds" value={variantId} />
                    ))}
                    <input type="hidden" name="requestedPressureLevel" value={requestedPressureLevel} />
                    <input type="hidden" name="preferredProviderId" value={bookingProviderId} />
                    {successiveSelection && <input type="hidden" name="successiveServices" value={successiveSelection} />}
                    {concurrentSelection && <input type="hidden" name="concurrentServiceVariantIds" value={concurrentSelection} />}
                    <input type="hidden" name="startsAt" value={selectedSequenceOption?.startsAt ?? ""} />
                    {model.entryToken && <input type="hidden" name="entryToken" value={model.entryToken} />}
                    <input type="hidden" name="sequenceOptionKey" value={selectedSequenceOption ? reviewedSequenceKey : ""} />
                    <input type="hidden" name="expectedBookingStatus" value={selectedSequenceOption?.status ?? ""} />
                    {replacement && selectedSequenceOption && (
                      <div className="space-y-1 text-sm">
                        <h3 className="font-medium">Replacement terms</h3>
                        {(fixedLocation?.name ?? model.proximity.label) && <p>{fixedLocation?.name ?? model.proximity.label}</p>}
                        {terms.map(({ variant, priceCents, currency }, index) => variant && currency && (
                          <p key={index}>{variant.serviceName} · {moneyLabel(priceCents ?? null, currency, opening ? BOOKING_REVIEW_LOCALE : undefined)}</p>
                        ))}
                        <input type="hidden" name="replacementTerms" value={JSON.stringify([fixedLocation?.name ?? model.proximity.label,
                          terms.map(({ variant, priceCents, currency }) => [variant?.id, priceCents, currency])])} />
                      </div>
                    )}
                    {cancellationTerms && (
                      <input type="hidden" name="cancellationPolicies" value={JSON.stringify(cancellationTerms.map(({ serviceVariantId, policy }) => [serviceVariantId, policy]))} />
                    )}
                    {(couplesBooking ? cancellationTerms?.slice(0, 1) : cancellationTerms)?.map(({ serviceVariantId, serviceName, policy }) => policy && (
                      <p key={serviceVariantId} className="whitespace-pre-line text-sm">{serviceName} cancellation policy. {policy}</p>
                    ))}
                    <BookingCreditSelectionField label={hasGiftCredit ? hasPrepaidUnit ? "Appointment credit" : "Gift credit" : "Appointment pass or package"} choices={creditOptions} value={reviewedCredit ? creditSelection.value : ""}
                      disabled={bookingPending} onChange={(value) => {
                        setCreditSelection({ sequenceKey: reviewedSequenceKey, value })
                        startNewBookingRequest()
                      }} />
                    {requiresPrepayment && <>
                      <input type="hidden" name="prepaymentPolicyVersion" value={model.policy.prepaymentPolicyVersion} />
                      <input type="hidden" name="prepaymentTotal" value={reviewedCredit ? creditRemainder || "" : prepaidTotal ?? ""} />
                      {depositQuote && depositPolicy && <>
                        <input type="hidden" name="depositTerms" value={bookingDepositTermsKey(depositPolicy, depositQuote)} />
                        <p>Deposit {formatPaymentMoney(depositQuote.amountCents)}</p>
                        <p>Remaining balance at the appointment {formatPaymentMoney(depositQuote.balanceCents)}</p>
                      </>}
                      {prepaymentUnavailable ? <p role="status">{requiresDeposit
                        ? "A deposit requires one collecting business with an online payment processor and a USD deposit of at least $0.50 that is below the booking total."
                        : "Online payment needs services priced in USD from one collecting business with a processor."}</p>
                        : !reviewedCredit && prepaidTotal !== null && !reserveTerms && !requiresDeposit && <p>Full prepayment {new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" }).format(prepaidTotal / 100)}</p>}
                      {reserveTerms && cardQuote && <fieldset key={reviewedSequenceKey + reserveTermsKey} className="space-y-2">
                        <legend className="font-semibold">Card to reserve</legend>
                        <input type="hidden" name="cardReserveTerms" value={reserveTermsKey} />
                        <p>You will pay $0 today. {selectedSequenceOption?.status === "REQUESTED"
                          ? "After the practice approves your request, save your card"
                          : "Save your card"} with {reservationProcessor ?? "Stripe"} to confirm your booking.</p>
                        {waitlistFeeWaived
                          ? <p>Late cancellation and no-show fees are waived for this waitlist booking ($0.00).</p>
                          : <>
                            <p>Cancel at least {reserveTerms.cancelHours} hours before an appointment to avoid a late cancellation fee. A no-show can be reviewed after {reserveTerms.graceMinutes} minutes.</p>
                            <ul className="list-disc pl-5">{selectedSequenceOption?.items.map((item, index) => <li key={item.sortOrder}>
                              {item.serviceName} · Fee up to {new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" }).format(cardQuote.feeCaps[index] / 100)}
                            </li>)}</ul>
                          </>}
                        <label className="flex items-start gap-2">
                          <input className="mt-1" type="checkbox" name="cardReserveAccepted" value="yes" required />
                          <span>{waitlistFeeWaived
                            ? "I agree to save my card with the collecting business shown below and accept the waitlist booking terms."
                            : "I agree to save my card with the collecting business shown below and authorize the disclosed late cancellation or no-show fees."}</span>
                        </label>
                      </fieldset>}
                    </>}
                    {selectedSequenceOption?.items.map((item) => {
                      const merchant = model.merchants?.[item.providerUserId]
                      return merchant && <div key={item.sortOrder} className="text-sm">
                        <p>{item.serviceName} · Payment to {merchant.label}</p>
                        <input type="hidden" name="merchantTerms" value={merchant.reviewKey} />
                      </div>
                    })}
                    <GuestHiddenContactInputs isSignedIn={!needsGuestContact} guestName={guestName} guestEmail={guestEmail} guestPhone={guestPhone} />
                    {!replacement && (reviewedCredit
                      ? <div className="my-3 text-sm"><p>{reviewedCredit.kind === "GIFT" ? "Gift credit applies to your appointment with this practice." : "Your pass or package reserves this service for you."}</p>
                        {model.appointmentNotices && <AppointmentNoticeFields smsEnabled={model.appointmentNotices.smsEnabled} />}</div>
                      : <BookingRecipientFields model={model} option={selectedSequenceOption} />)}
                    <PublicBookingActionStatus state={visibleBookingActionState} retrySeconds={bookingRetrySeconds} />
                    {visibleBookingActionState.status === "SELECTION_UNAVAILABLE" ? (
                      <Button type="button" variant="outline" className="mt-2" disabled={bookingPending} onClick={refreshRejectedSequence}>
                        Refresh times
                      </Button>
                    ) : null}
                    {visibleBookingActionState.status === "CREDIT_UNAVAILABLE" && reviewedCredit?.kind === "GIFT" && (
                      <Button type="button" variant="outline" className="mt-2" disabled={bookingPending} onClick={() => {
                        setCreditSelection({ sequenceKey: "", value: "" })
                        startNewBookingRequest()
                        router.refresh()
                      }}>Refresh credit balance</Button>
                    )}
                    {visibleBookingActionState.status === "VALIDATION_ERROR" || visibleBookingActionState.status === "CONFLICT" ? (
                      <Button type="button" variant="outline" className="mt-2" disabled={bookingPending} onClick={startNewBookingRequest}>
                        Start a new booking request
                      </Button>
                    ) : null}
                    <Button
                      type="submit"
                      className="bg-primary hover:bg-brand-orange-glow"
                      disabled={!selectedSequenceOption || Boolean(prepaymentUnavailable) || !guestContactComplete || !bookingRequestId || bookingPending || bookingRetrySeconds > 0 || visibleBookingActionState.status === "SELECTION_UNAVAILABLE"}
                    >
                      {bookingPending
                        ? "Submitting request..."
                        : bookingRetrySeconds > 0
                          ? `Try again in ${bookingRetrySeconds}s`
                          : selectedSequenceOption?.status === "CONFIRMED"
                            ? (reserveTerms ? "Continue to card setup" : onlinePaymentNeeded ? "Continue to payment"
                              : replacement ? "Confirm replacement" : "Book selected time")
                            : replacement ? "Request replacement" : "Request selected time"}
                    </Button>
                  </form>
                  )}
                </div>
              </>
            ) : sequenceLoaded && !awaitsAvailabilityRecheck ? (
              <div className="mx-4 rounded-lg border border-dashed border-border/80 bg-background/50 p-6 sm:mx-6">
                <p className="text-sm text-muted-foreground">No available time fits these services, pressure preference, provider rules, and current capacity.</p>
                {isMobileVisit || replacement || couplesBooking || previewOptionsAction || successiveVisit || concurrentSelection ? (
                  <Button type="button" variant="outline" className="mt-4" disabled={bookingPending} onClick={() => setActiveStep("details")}>Back</Button>
                ) : null}
              </div>
            ) : (
              <div className="mx-4 rounded-lg border border-border/80 bg-background/50 p-6 sm:mx-6">
                {awaitsAvailabilityRecheck ? (
                  <Button type="button" variant="outline" disabled={bookingPending} onClick={() => setActiveStep("details")}>Back</Button>
                ) : <p className="text-sm text-muted-foreground">Loading available times...</p>}
              </div>
            )}
            {!isMobileVisit && !opening && !replacement && !couplesBooking && !successiveVisit && !concurrentSelection && !previewOptionsAction && sequenceLoaded && !awaitsAvailabilityRecheck ? (
              <div className="mx-4 grid gap-3 rounded-lg border border-border/80 bg-background/50 p-4 sm:mx-6 sm:p-6">
                <div>
                  <h3 className="font-medium">Waitlist</h3>
                  <p className="text-sm text-muted-foreground">Choose when you could attend in {model.timeZone}.</p>
                </div>
                <form action={waitlistFormAction} aria-busy={waitlistPending} className="grid gap-4">
                  <input type="hidden" name="requestId" value={waitlistRequestId} />
                  <input type="hidden" name="practiceId" value={model.practiceId} />
                  <input type="hidden" name="primaryServiceVariantId" value={waitlistCategoryId ? "" : selectedPrimaryVariantId} />
                  {(!waitlistCategoryId || keepCategoryAddOns) && orderedSelectedAddOnVariantIds.map((variantId) => (
                    <input key={variantId} type="hidden" name="addOnServiceVariantIds" value={variantId} />
                  ))}
                  <input type="hidden" name="requestedPressureLevel" value={requestedPressureLevel} />
                  <input type="hidden" name="windowTimeZone" value={model.timeZone} />
                  <fieldset disabled={waitlistPending} className="grid min-w-0 gap-3">
                    <legend className="sr-only">Waitlist preferences</legend>
                    {Boolean(model.waitlistCategories?.length) && (
                      <div className="grid gap-2">
                        <Label htmlFor={`${waitlistFieldId}-category`}>Waitlist service</Label>
                        <select id={`${waitlistFieldId}-category`} name="requestedCategoryId" value={waitlistCategoryId}
                          onChange={(event) => setWaitlistCategoryId(event.target.value)}
                          className="h-10 rounded-md border border-input bg-background px-3">
                          <option value="">Selected service</option>
                          {model.waitlistCategories?.map(({ id, label }) => (
                            <option key={id} value={id}>Any service in {label}</option>
                          ))}
                        </select>
                        {waitlistCategoryId && selectedAddOns.length > 0 && (
                          <label className="flex items-start gap-2 text-sm">
                            <input type="checkbox" className="mt-1" checked={keepCategoryAddOns}
                              onChange={(event) => setKeepCategoryAddOns(event.target.checked)} />
                            <span>Include selected add-ons <span className="block text-muted-foreground">
                              {selectedAddOns.map(({ serviceName, name }) => name === serviceName ? name : `${serviceName} · ${name}`).join(", ")}
                            </span></span>
                          </label>
                        )}
                      </div>
                    )}
                    {waitlistWindows.map(({ startsAt, endsAt }, index) => (
                      <div key={index} className="grid gap-3 sm:grid-cols-2">
                        <Label className="grid min-w-0 gap-2">
                          <span>Window {index + 1} starts</span>
                          <Input name="windowStartsAt" type="datetime-local" value={startsAt} onChange={(event) => updateWaitlistWindow(index, "startsAt", event.target.value)} required />
                        </Label>
                        <Label className="grid min-w-0 gap-2">
                          <span>Window {index + 1} ends</span>
                          <Input name="windowEndsAt" type="datetime-local" value={endsAt} onChange={(event) => updateWaitlistWindow(index, "endsAt", event.target.value)} required />
                        </Label>
                      </div>
                    ))}
                    <div className="flex flex-wrap gap-2">
                      {waitlistWindows.length < 5 ? (
                        <Button type="button" variant="outline" size="sm" onClick={() => setWaitlistWindows((windows) => [...windows, { startsAt: "", endsAt: "" }])}>
                          Add a window
                        </Button>
                      ) : null}
                      {waitlistWindows.length > 1 ? (
                        <Button type="button" variant="outline" size="sm" onClick={() => setWaitlistWindows((windows) => windows.slice(0, -1))}>
                          Remove last window
                        </Button>
                      ) : null}
                    </div>
                    <div className="grid gap-3 sm:grid-cols-2">
                      <div className="grid min-w-0 gap-2">
                        <Label htmlFor={`${waitlistFieldId}-provider`}>Waitlist provider</Label>
                        <select id={`${waitlistFieldId}-provider`} name="preferredProviderId" value={waitlistProviderId} onChange={(event) => setWaitlistProviderChoice(event.target.value)} className="h-10 rounded-md border border-input bg-background px-3">
                          {(model.policy.anyProviderEnabled ? model.providers : model.providers.filter(({ id }) => id)).map(({ id, label }) => (
                            <option key={id} value={id}>{label}</option>
                          ))}
                        </select>
                      </div>
                      {waitlistProviderId ? (
                        <div className="grid min-w-0 gap-2">
                          <Label htmlFor={`${waitlistFieldId}-provider-preference`}>Provider preference</Label>
                          <select id={`${waitlistFieldId}-provider-preference`} name="providerPreference" value={waitlistProviderPreference} onChange={(event) => setWaitlistProviderPreference(event.target.value)} className="h-10 rounded-md border border-input bg-background px-3">
                            <option value="PREFERRED">Preferred</option>
                            <option value="REQUIRED">Required</option>
                          </select>
                        </div>
                      ) : null}
                      {hasFixedWaitlistLocations ? (
                        <div className="grid min-w-0 gap-2">
                          <Label htmlFor={`${waitlistFieldId}-venue`}>Waitlist location</Label>
                          <select id={`${waitlistFieldId}-venue`} value={waitlistLocationId} onChange={(event) => setWaitlistLocationChoice(event.target.value)} className="h-10 rounded-md border border-input bg-background px-3">
                            <option value="">Any location</option>
                            {model.fixedLocations?.map(({ id, name }) => <option key={id} value={id}>{name}</option>)}
                          </select>
                        </div>
                      ) : null}
                      {waitlistLocationId || (!hasFixedWaitlistLocations && model.locationLabel) ? (
                        <div className="grid min-w-0 gap-2">
                          <Label htmlFor={`${waitlistFieldId}-location`}>Location preference</Label>
                          <select id={`${waitlistFieldId}-location`} name="locationPreference" value={hasFixedWaitlistLocations ? waitlistLocationPreference : legacyWaitlistLocationPreference} onChange={(event) => {
                            if (hasFixedWaitlistLocations) setWaitlistLocationPreference(event.target.value)
                            else setLegacyWaitlistLocationPreference(event.target.value)
                          }} className="h-10 rounded-md border border-input bg-background px-3">
                            {!hasFixedWaitlistLocations && <option value="">Any location</option>}
                            <option value="PREFERRED">{hasFixedWaitlistLocations ? "Preferred" : `Prefer ${model.locationLabel}`}</option>
                            <option value="REQUIRED">{hasFixedWaitlistLocations ? "Required" : `Require ${model.locationLabel}`}</option>
                          </select>
                        </div>
                      ) : null}
                      {waitlistLocationId ? <input type="hidden" name="preferredLocationId" value={waitlistLocationId} /> : null}
                    </div>
                  </fieldset>
                  <GuestHiddenContactInputs isSignedIn={model.viewer.isSignedIn} guestName={guestName} guestEmail={guestEmail} guestPhone={guestPhone} />
                  <WaitlistNoticeFields smsEnabled={waitlistSmsEnabled} disabled={waitlistPending} />
                  <PublicBookingActionStatus state={visibleWaitlistActionState} retrySeconds={waitlistRetrySeconds} />
                  {visibleWaitlistActionState.status === "VALIDATION_ERROR" || visibleWaitlistActionState.status === "CONFLICT" ? (
                    <Button type="button" variant="outline" className="mt-2" disabled={waitlistPending} onClick={startNewWaitlistRequest}>
                      Start a new waitlist request
                    </Button>
                  ) : null}
                  <div className="flex flex-wrap gap-2">
                    <Button type="button" variant="outline" disabled={bookingPending} onClick={() => setActiveStep("details")}>Back</Button>
                    <Button
                      type="submit"
                      variant="outline"
                      disabled={!guestContactComplete || !waitlistRequestId || waitlistPending || waitlistRetrySeconds > 0}
                    >
                      {waitlistPending
                        ? "Joining waitlist..."
                        : waitlistRetrySeconds > 0
                          ? `Try again in ${waitlistRetrySeconds}s`
                          : "Join waitlist"}
                    </Button>
                  </div>
                </form>
              </div>
            ) : null}
          </CardContent>
        </Card>
      ) : null}

      {model.proximity.enabled && !fixedLocation && !isMobileVisit ? (
        <div className="mx-auto w-full max-w-6xl px-4 sm:px-6 lg:px-8">
          <AppSurface
            title="Practice location"
            description={model.proximity.label ?? model.practiceName}
            icon={<MapPin className="size-4" aria-hidden="true" />}
            contentClassName="gap-3"
          >
              <Button type="button" variant="outline" size="sm" onClick={checkDistance}>Check distance</Button>
              {distanceNotice ? <p className="text-sm text-muted-foreground">{distanceNotice}</p> : null}
          </AppSurface>
        </div>
      ) : null}
    </div>
  )
}

function BookingRecipientFields({ model, option }: { model: BookingOptionModel; option?: SequenceOption | null }) {
  const notices = model.appointmentNotices && <AppointmentNoticeFields smsEnabled={model.appointmentNotices.smsEnabled} />
  const attendeeBooking = model.attendeeBooking
  const eligible = option && !option.mobileVisitKey && !option.concurrentPackage && attendeeBooking && option.items.every(({ providerUserId }) =>
    !attendeeBooking.accountRequiredProviderIds.includes(providerUserId))
  return eligible
    ? <BookingAttendeeFields key={String(Boolean(option.couplesBooking))} requireOther={option.couplesBooking}
      guestEmailEnabled={attendeeBooking.guestEmailEnabled}>{notices}</BookingAttendeeFields>
    : notices && <div className="my-3">{notices}</div>
}

function GuestHiddenContactInputs({
  isSignedIn,
  guestName,
  guestEmail,
  guestPhone,
}: {
  isSignedIn: boolean
  guestName: string
  guestEmail: string
  guestPhone: string
}) {
  if (isSignedIn) return null
  return (
    <>
      <input type="hidden" name="guestName" value={guestName} />
      <input type="hidden" name="guestEmail" value={guestEmail} />
      <input type="hidden" name="guestPhone" value={guestPhone} />
    </>
  )
}

function WeeklyAvailabilityPicker({
  grid,
  selectedOption,
  selectedSequenceKey,
  timeZone,
  onSelectSequence,
  onSelectWeek,
}: {
  grid: SequenceWeekGrid
  selectedOption: SequenceOption | null
  selectedSequenceKey: string
  timeZone: string
  onSelectSequence: (sequenceKey: string) => void
  onSelectWeek: (weekStartKey: string) => void
}) {
  const containerRef = useRef<HTMLDivElement | null>(null)
  const [containerWidth, setContainerWidth] = useState(0)
  const [dayStartIndex, setDayStartIndex] = useState(0)
  const [focusedDateKey, setFocusedDateKey] = useState("")
  const [datePickerOpen, setDatePickerOpen] = useState(false)
  const selectedWeekIndex = Math.max(0, grid.weeks.findIndex((week) => week.weekStartKey === grid.selectedWeekStartKey))
  const previousWeek = grid.weeks[selectedWeekIndex - 1]
  const nextWeek = grid.weeks[selectedWeekIndex + 1]
  const startMinute = grid.startHour * 60
  const hourHeight = 116
  const gridHeight = Math.max(360, (grid.endHour - grid.startHour) * hourHeight)
  const dayViewCount = publicBookingDayViewCount(containerWidth)
  const visibleDayView = visibleSequenceDays(grid.days, dayViewCount, dayStartIndex)
  const visibleDays = visibleDayView.days
  const columnTemplate = `4.5rem repeat(${Math.max(1, visibleDays.length)}, minmax(0, 1fr))`
  const rangeLabel = dayViewCount === 7
    ? (grid.weeks[selectedWeekIndex]?.label ?? "Available week")
    : visibleDayRangeLabel(visibleDays, grid.weeks[selectedWeekIndex]?.label ?? "Available week")
  const selectedCalendarDate = dateFromDateKey(visibleDays[0]?.dateKey ?? grid.selectedWeekStartKey)

  useEffect(() => {
    const node = containerRef.current
    if (!node) return

    const updateWidth = () => setContainerWidth(node.getBoundingClientRect().width)
    updateWidth()

    if (typeof ResizeObserver === "undefined") {
      window.addEventListener("resize", updateWidth)
      return () => window.removeEventListener("resize", updateWidth)
    }

    const observer = new ResizeObserver(updateWidth)
    observer.observe(node)
    return () => observer.disconnect()
  }, [])

  useEffect(() => {
    if (!focusedDateKey) {
      setDayStartIndex(0)
      return
    }

    const focusedIndex = grid.days.findIndex((day) => day.dateKey === focusedDateKey)
    setDayStartIndex(focusedIndex >= 0 ? focusedIndex : 0)
  }, [focusedDateKey, grid.days, grid.selectedWeekStartKey])

  useEffect(() => {
    setDayStartIndex(visibleDayView.startIndex)
  }, [visibleDayView.startIndex])

  function percentForMinute(minutes: number) {
    return `${((minutes - startMinute) / grid.totalMinutes) * 100}%`
  }

  function goToDateKey(dateKey: string) {
    const weekStartKey = sequenceWeekStartKey(dateKey, timeZone)
    setFocusedDateKey(dateKey)
    setDatePickerOpen(false)

    if (weekStartKey === grid.selectedWeekStartKey) {
      const focusedIndex = grid.days.findIndex((day) => day.dateKey === dateKey)
      if (focusedIndex >= 0) {
        setDayStartIndex(focusedIndex)
      }
      return
    }

    onSelectWeek(weekStartKey)
  }

  function goToDate(date: Date | undefined) {
    if (!date) return
    goToDateKey(dateKeyFromCalendarDate(date))
  }

  function goToToday() {
    goToDateKey(practiceLocalDateKey(new Date(), timeZone))
  }

  function goToPreviousRange() {
    if (visibleDayView.canPageBackward) {
      setDayStartIndex(Math.max(0, visibleDayView.startIndex - visibleDayView.viewCount))
      return
    }

    if (previousWeek) {
      onSelectWeek(previousWeek.weekStartKey)
    }
  }

  function goToNextRange() {
    if (visibleDayView.canPageForward) {
      setDayStartIndex(visibleDayView.startIndex + visibleDayView.viewCount)
      return
    }

    if (nextWeek) {
      onSelectWeek(nextWeek.weekStartKey)
    }
  }

  return (
    <div className="grid gap-4" ref={containerRef}>
      <div className="overflow-hidden border-y border-border/80 bg-background/50">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border/80 p-4 sm:p-6">
          <div>
            <p className="text-sm font-medium">Weekly availability</p>
            <p className="text-xs text-muted-foreground">Choose one of the available start times below.</p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Button
              type="button"
              variant="outline"
              size="icon"
              aria-label="Previous available dates"
              disabled={!visibleDayView.canPageBackward && !previousWeek}
              onClick={goToPreviousRange}
            >
              <ChevronLeft data-icon="inline-start" />
            </Button>
            <Popover open={datePickerOpen} onOpenChange={setDatePickerOpen}>
              <PopoverTrigger asChild>
                <Button type="button" variant="outline" size="sm" aria-label="Choose availability date" className="max-w-full gap-2">
                  <CalendarDays data-icon="inline-start" className="size-4" />
                  {rangeLabel}
                </Button>
              </PopoverTrigger>
              <PopoverContent align="center" className="w-auto p-0">
                <Calendar mode="single" selected={selectedCalendarDate} onSelect={goToDate} />
              </PopoverContent>
            </Popover>
            <Button type="button" variant="outline" size="sm" onClick={goToToday}>Today</Button>
            <Button
              type="button"
              variant="outline"
              size="icon"
              aria-label="Next available dates"
              disabled={!visibleDayView.canPageForward && !nextWeek}
              onClick={goToNextRange}
            >
              <ChevronRight data-icon="inline-start" />
            </Button>
          </div>
        </div>

        <div className="overflow-hidden">
          <div className="w-full">
            <div className="grid border-b border-border/80" style={{ gridTemplateColumns: columnTemplate }}>
              <div className="border-r border-border/80 bg-muted/20" />
              {visibleDays.map((day) => (
                <div key={day.dateKey} data-public-booking-day={day.dateKey} className="border-r border-border/80 px-2 py-3 text-center last:border-r-0 sm:px-3">
                  <p className="text-sm font-medium">
                    <span className="hidden lg:inline">{day.weekday}</span>
                    <span className="lg:hidden">{day.weekdayShort}</span>
                  </p>
                  <p className="text-xs text-muted-foreground">{day.dayLabel}</p>
                </div>
              ))}
            </div>

            <div className="grid" style={{ gridTemplateColumns: columnTemplate }}>
              <div className="relative border-r border-border/80 bg-muted/10" style={{ height: gridHeight }}>
                {grid.hourTicks.map((tick) => (
                  <div
                    key={tick}
                    className="absolute right-2 text-right text-xs text-muted-foreground"
                    style={{ top: percentForMinute(tick), transform: "translateY(-50%)" }}
                  >
                    {minutesLabel(tick)}
                  </div>
                ))}
              </div>

              {visibleDays.map((day) => (
                <div key={day.dateKey} data-public-booking-times={day.dateKey} className="relative border-r border-border/80 last:border-r-0" style={{ height: gridHeight }}>
                  <div className="pointer-events-none absolute inset-0">
                    {grid.hourTicks.slice(0, -1).map((tick) => (
                      <div
                        key={tick}
                        className="absolute left-0 right-0 border-t border-dashed border-border/70"
                        style={{ top: percentForMinute(tick) }}
                      />
                    ))}
                  </div>

                  {day.slots.length === 0 ? (
                    <div
                      aria-hidden="true"
                      className="pointer-events-none absolute inset-0 bg-muted/20"
                      style={{
                        backgroundImage: "repeating-linear-gradient(45deg, transparent, transparent 6px, rgb(128 128 128 / 12%) 6px, rgb(128 128 128 / 12%) 12px)",
                      }}
                    />
                  ) : null}

                  {day.slots.map((slot) => {
                    const optionKey = sequenceOptionKey(slot.option)
                    const selected = optionKey === selectedSequenceKey
                    const wallTimeIndex = slot.repeatedStartIndex
                    const isRepeated = wallTimeIndex !== undefined

                    return (
                      <button
                        key={optionKey}
                        type="button"
                        aria-pressed={selected}
                        onClick={() => onSelectSequence(optionKey)}
                        className={cn(
                          "absolute flex h-7 items-center justify-center rounded border px-1 text-xs font-medium shadow-sm transition hover:border-primary/80 hover:bg-primary/15",
                          isRepeated ? "text-[10px] leading-none" : "left-1 right-1",
                          selected ? "border-primary bg-primary text-primary-foreground" : "border-border/70 bg-background/90",
                        )}
                        style={{
                          top: percentForMinute(slot.startMinutes),
                          ...(isRepeated ? { left: `calc(${wallTimeIndex * 50}% + 2px)`, width: "calc(50% - 4px)" } : {}),
                        }}
                      >
                        {isRepeated
                          ? shortTimeLabel(slot.option.startsAt, timeZone, true)
                          : `${shortTimeLabel(slot.option.startsAt, timeZone)}–${shortTimeLabel(slot.option.endsAt, timeZone)}`}
                      </button>
                    )
                  })}
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>

      {selectedOption ? (
        <div className="rounded-lg border border-border/80 bg-background/50 p-4">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <p className="flex items-center gap-2 font-medium">
                <Clock data-icon="inline-start" className="text-brand-orange" />
                Arrival {timeLabel(selectedOption.startsAt, timeZone, Boolean(selectedOption.fixedLocationId || selectedOption.mobileVisitKey))}
              </p>
            </div>
            <Badge variant="outline">Finish {timeLabel(selectedOption.endsAt, timeZone, Boolean(selectedOption.fixedLocationId || selectedOption.mobileVisitKey))}</Badge>
          </div>
          {selectedOption.concurrentPackage && <p className="mt-2 font-medium">{selectedOption.concurrentPackage}</p>}
          <div className="mt-3 grid gap-2">
            {selectedOption.items.map((item) => (
              <div key={`${item.sortOrder}-${item.serviceVariantId}`} className="rounded-md border border-border/60 bg-card/70 px-3 py-2 text-sm">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span>{selectedOption.couplesBooking && (item.sortOrder === 0 ? "Your appointment · " : "Companion appointment · ")}{item.serviceName} · {item.serviceVariantName}</span>
                  <span className="text-muted-foreground">{shortTimeLabel(item.startsAt, timeZone)}-{shortTimeLabel(item.endsAt, timeZone)}</span>
                </div>
                <p className="mt-1 text-xs text-muted-foreground">{item.providerLabel}{(selectedOption.successiveVisit || selectedOption.concurrentPackage || selectedOption.providerOffer) && (
                  <> · {item.currency && moneyLabel(item.priceCents ?? null, item.currency) || "Price on request"}</>
                )}</p>
              </div>
            ))}
          </div>
          {(selectedOption.successiveVisit || selectedOption.concurrentPackage || selectedOption.providerOffer) && <VisitTotal items={selectedOption.items} />}
        </div>
      ) : (
        <p className="text-sm text-muted-foreground">Select an available start time to continue.</p>
      )}
    </div>
  )
}

/** Present a subtotal for each currency without adding unlike amounts. */
function VisitTotal({ items }: { items: SequenceItem[] }) {
  const totals = new Map<string, number>()
  for (const { priceCents, currency } of items) {
    if (priceCents == null || !currency) return <p className="mt-3 text-sm">Visit total available from the practice.</p>
    totals.set(currency, (totals.get(currency) ?? 0) + priceCents)
  }
  const prices = [...totals].map(([currency, cents]) => moneyLabel(cents, currency)).join(" + ")
  return <p className="mt-3 text-sm font-medium">Visit total {prices}</p>
}

function BookingStepBadges({ activeStep }: { activeStep: BookingStep }) {
  const steps: Array<{ id: BookingStep; label: string }> = [
    { id: "services", label: "1. Services" },
    { id: "details", label: "2. Details" },
    { id: "time", label: "3. Time" },
  ]

  return (
    <div className="flex flex-wrap items-center gap-2">
        {steps.map((step) => (
          <Badge key={step.id} variant={step.id === activeStep ? "secondary" : "outline"}>{step.label}</Badge>
        ))}
    </div>
  )
}

function AccountBenefitsCard({
  guestName,
  guestEmail,
  guestPhone,
  verifiedGuestEmail,
  loginHref,
  registerHref,
  onGuestNameChange,
  onGuestEmailChange,
  onGuestPhoneChange,
}: {
  guestName: string
  guestEmail: string
  guestPhone: string
  verifiedGuestEmail: boolean
  loginHref: string
  registerHref: string
  onGuestNameChange: (value: string) => void
  onGuestEmailChange: (value: string) => void
  onGuestPhoneChange: (value: string) => void
}) {
  return (
    <AppSurface
      className="border-border/80"
      contentClassName="grid gap-3"
    >
      <div>
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0">
            <h2 className="text-base font-semibold">Your contact information</h2>
            {!verifiedGuestEmail && <p className="mt-2 text-sm text-muted-foreground">
              You can book as a guest. A free account can save these details and make request status easier to track later.
            </p>}
          </div>
          {!verifiedGuestEmail && <Dialog>
            <DialogTrigger asChild>
              <Button type="button" variant="outline" size="sm">
                <UserPlus data-icon="inline-start" />
                Sign in or create account
              </Button>
            </DialogTrigger>
            <DialogContent>
              <DialogHeader>
                <DialogTitle>Save time with a free AtmoShaper account</DialogTitle>
                <DialogDescription>
                  Guest booking stays available here. Signing in or creating an account can save your contact details and make request status easier to find later.
                </DialogDescription>
              </DialogHeader>
              <div className="grid gap-3 text-sm text-muted-foreground">
                <p>Use an account if you want saved profile details, easier status tracking, and a smoother next booking.</p>
                <p>Continue as guest if you only want to request this appointment right now.</p>
              </div>
              <DialogFooter className="gap-2 sm:justify-start">
                <Button asChild className="bg-primary hover:bg-brand-orange-glow">
                  <Link href={registerHref}>
                    <UserPlus data-icon="inline-start" />
                    Create free account
                  </Link>
                </Button>
                <Button asChild variant="outline">
                  <Link href={loginHref}>
                    <LogIn data-icon="inline-start" />
                    Sign in
                  </Link>
                </Button>
                <DialogClose asChild>
                  <Button type="button" variant="ghost">Continue as guest</Button>
                </DialogClose>
              </DialogFooter>
            </DialogContent>
          </Dialog>}
        </div>
      </div>
        <div className="space-y-2">
          <Label htmlFor="guestName">Name</Label>
          <Input id="guestName" name="guestName" value={guestName} onChange={(event) => onGuestNameChange(event.target.value)} autoComplete="name" required />
        </div>
        <div className="space-y-2">
          <Label htmlFor="guestEmail">Email</Label>
          <Input id="guestEmail" name="guestEmail" type="email" value={guestEmail} readOnly={verifiedGuestEmail} onChange={(event) => onGuestEmailChange(event.target.value)} autoComplete="email" required />
        </div>
        <div className="space-y-2">
          <Label htmlFor="guestPhone">Phone</Label>
          <Input id="guestPhone" name="guestPhone" type="tel" value={guestPhone} onChange={(event) => onGuestPhoneChange(event.target.value)} autoComplete="tel" required />
        </div>
    </AppSurface>
  )
}

type MobileAddressDraft = Omit<MobileVisitAddress, "postalCode">
const emptyMobileAddress: MobileAddressDraft = { street: "", locality: "", region: "" }

function MobileVisitAddressFields({ postalCode, address, onChange }: {
  postalCode: string
  address: MobileAddressDraft
  onChange: (address: MobileAddressDraft) => void
}) {
  return (
    <fieldset className="grid gap-3 rounded-md border border-border p-3 sm:grid-cols-2">
      <legend className="px-1 font-medium">Visit address</legend>
      <input type="hidden" name="mobilePostalCode" value={postalCode} />
      <Label className="grid gap-2 sm:col-span-2">Street address and unit
        <Input name="mobileStreet" autoComplete="street-address" maxLength={150} required
          value={address.street} onChange={(event) => onChange({ ...address, street: event.target.value })} />
      </Label>
      <Label className="grid gap-2">City
        <Input name="mobileLocality" autoComplete="address-level2" maxLength={80} required
          value={address.locality} onChange={(event) => onChange({ ...address, locality: event.target.value })} />
      </Label>
      <Label className="grid gap-2">State abbreviation
        <Input name="mobileRegion" autoComplete="address-level1" maxLength={2} pattern="[A-Za-z]{2}" required
          value={address.region} onChange={(event) => onChange({ ...address, region: event.target.value })} />
      </Label>
      <p className="text-sm text-muted-foreground sm:col-span-2">ZIP code {postalCode}</p>
    </fieldset>
  )
}
