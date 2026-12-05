"use client"

import { useCallback, useEffect, useMemo, useRef, useState, useTransition, type ComponentType, type CSSProperties } from "react"
import { useRouter } from "next/navigation"
import Link from "next/link"
import FullCalendar from "@fullcalendar/react"
import dayGridPlugin from "@fullcalendar/daygrid"
import timeGridPlugin from "@fullcalendar/timegrid"
import interactionPlugin from "@fullcalendar/interaction"
import type { DateClickArg } from "@fullcalendar/interaction"
import type { EventDropArg } from "@fullcalendar/core"
import {
  CalendarDays,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Columns3,
  Layers,
  ListFilter,
  Settings2,
  UserRound,
} from "lucide-react"
import { rescheduleCalendarEventAction, saveCalendarPreferencesAction } from "@/app/calendar/actions"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Calendar } from "@/components/ui/calendar"
import { Card, CardContent } from "@/components/ui/card"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { ToggleControl } from "@/components/ui/toggle-control"
import { usePrivateCalendarLayer } from "@/components/wellness/use-private-calendar-layer"
import { PrivateCalendarRecordDetails } from "@/components/wellness/private-calendar-record-details"
import { buildPrivateCalendarEvents, isPrivateCalendarEvent } from "@/lib/private-calendar-layer"
import { appointmentProgressLabel } from "@/lib/appointment-progress"
import { AppointmentProgressDialog, type CalendarAppointmentProgress } from "./appointment-progress-dialog"
import { MobileVisitCalendarDetails, type CalendarMobileVisit } from "./mobile-visit-calendar-details"
import { CalendarSourceControls } from "./calendar-source-controls"
import { SavedCalendarViews, type SavedCalendarViewsState } from "./saved-calendar-views"
import { matchesCalendarView } from "@/lib/calendar-saved-views"
import {
  deriveCalendarVisibleBounds,
  minuteToCalendarTime,
  minuteToTimeInput,
  scrollMinuteForCalendarBounds,
  slotHeightForDensity,
  timeInputToMinute,
} from "@/lib/calendar-display"
import { cn } from "@/lib/utils"

type WorkspaceProvider = {
  id: string
  label: string
}

type ProviderAvailabilityInterval = {
  providerId: string
  startMinute: number
  endMinute: number
}

type WorkspaceEvent = {
  id: string
  title: string
  start: string
  end: string
  url?: string
  backgroundColor?: string
  borderColor?: string
  editable?: boolean
  durationEditable?: boolean
  extendedProps: {
    kind?: string
    status?: string
    statusBadge?: string | null
    providerLabel?: string | null
    clientLabel?: string | null
    couplesBooking?: boolean
    concurrentPackage?: string
    couplesChangeHref?: string
    appointmentSeriesHref?: string
    couplesNeedsCoverage?: boolean
    locationLabel?: string | null
    fixedLocationId?: string | null
    resourceIds?: string[]
    resourceNames?: string[]
    bookingCreditApplied?: string
    mobileVisit?: CalendarMobileVisit
    clientConfirmed?: boolean
    ownerUserId?: string | null
    appointmentId?: string | null
    appointmentProgress?: CalendarAppointmentProgress
    personalRecordId?: string
  }
}

type CalendarPreferences = {
  defaultRange: string
  providerViewMode: string
  selectedProviderId: string | null
  showCancelledEvents: boolean
  showStatusBadges: boolean
  colorMode: string
  showStaffPhotos: boolean
  calendarDayStartMinute: number | null
  calendarDayEndMinute: number | null
  calendarSlotDensity: string
  appointmentAttributes: Record<string, boolean>
  noticeDismissals: Record<string, { dismissed: boolean; views: number }>
}

const VIEW_NAMES: Record<string, string> = {
  day: "timeGridDay",
  week: "timeGridWeek",
  "five-day": "timeGridFiveDay",
  month: "dayGridMonth",
  agenda: "calendarAgenda",
}

const RANGE_LABELS = [
  ["day", "Day"],
  ["week", "Week"],
  ["five-day", "5-day"],
  ["month", "Month"],
  ["agenda", "Agenda"],
] as const

const PROVIDER_VIEW_LABELS = [
  ["only-me", "Only me"],
  ["combined", "Combined"],
  ["split", "Split"],
] as const

/** Preserve the viewed local day across choices in the practice and saved view selectors. */
function localCalendarDate(date: Date) {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`
}

function renderDayHeader(date: Date) {
  const weekday = new Intl.DateTimeFormat(undefined, { weekday: "short" }).format(date)
  const monthDay = new Intl.DateTimeFormat(undefined, { month: "numeric", day: "numeric" }).format(date)

  return (
    <div className="flex flex-col items-center gap-0.5 py-1">
      <span className="text-xs font-medium uppercase tracking-normal text-muted-foreground">{weekday}</span>
      <span className="text-sm font-semibold text-foreground">{monthDay}</span>
    </div>
  )
}

export function CalendarWorkspace({
  events,
  providers,
  providerAvailability,
  preferences,
  currentUserId,
  initialDate,
  initialScope = "practice",
  hasPractice = true,
  practiceOptions = [],
  selectedPracticeId,
  practiceUnavailable = false,
  loadedPracticeWindow,
  savedViews,
}: {
  events: WorkspaceEvent[]
  providers: WorkspaceProvider[]
  providerAvailability: ProviderAvailabilityInterval[]
  preferences: CalendarPreferences
  currentUserId: string
  initialDate?: string
  initialScope?: "personal" | "practice" | "together"
  hasPractice?: boolean
  practiceOptions?: Array<{ id: string; name: string }>
  selectedPracticeId?: string
  practiceUnavailable?: boolean
  loadedPracticeWindow?: { start: string; end: string }
  savedViews?: SavedCalendarViewsState
}) {
  const router = useRouter()
  const calendarRef = useRef<FullCalendar | null>(null)
  const splitRefs = useRef<Record<string, FullCalendar | null>>({})
  const surfaceRef = useRef<HTMLDivElement | null>(null)
  const [selectedDate, setSelectedDate] = useState<Date | undefined>()
  const [viewTitle, setViewTitle] = useState("")
  const [scope, setScope] = useState(hasPractice ? initialScope : "personal")
  const showPersonal = scope !== "practice", showPractice = hasPractice && scope !== "personal"
  const activeSavedView = scope === "practice" ? savedViews?.active : null
  const unavailableSavedView = scope === "practice" && (savedViews?.missing || (activeSavedView && "unavailable" in activeSavedView))
  const [visibleWindow, setVisibleWindow] = useState({ start: "", end: "" })
  const requestedPracticeRange = useRef("")
  const dateIntent = useRef(0)
  const scopeIntent = useRef(0)
  const pendingRouteIntent = useRef<{ key: string; date: number; scope: number } | null>(null)
  const routeNavigationPending = useRef(false)
  // All navigation paths report their complete visible range through datesSet.
  // Never display a bookable practice grid outside the server-read snapshot.
  const practiceRangePending = Boolean(showPractice && !unavailableSavedView && loadedPracticeWindow && visibleWindow.start
    && !(Date.parse(visibleWindow.start) >= Date.parse(loadedPracticeWindow.start)
      && Date.parse(visibleWindow.end) <= Date.parse(loadedPracticeWindow.end)))
  const appointmentProgressTrigger = useRef<HTMLElement | null>(null)
  const calendarTodayButton = useRef<HTMLButtonElement | null>(null)
  const [openedAppointmentId, setOpenedAppointmentId] = useState<string | null>(null)
  const [openedPersonal, setOpenedPersonal] = useState<{ id: string; key: string } | null>(null)
  const personal = usePrivateCalendarLayer({ enabled: showPersonal, ownerKey: currentUserId, ...visibleWindow })
  const [range, setRange] = useState(savedViews?.active?.range ?? (initialScope === "personal" ? "month" : preferences.defaultRange))
  const [providerViewMode, setProviderViewMode] = useState(preferences.providerViewMode)
  const [selectedProviderId, setSelectedProviderId] = useState(preferences.selectedProviderId ?? currentUserId)
  const [showCancelledEvents, setShowCancelledEvents] = useState(preferences.showCancelledEvents)
  const [showStatusBadges, setShowStatusBadges] = useState(preferences.showStatusBadges)
  const [colorMode, setColorMode] = useState(preferences.colorMode)
  const [calendarDayStartMinute, setCalendarDayStartMinute] = useState(preferences.calendarDayStartMinute)
  const [calendarDayEndMinute, setCalendarDayEndMinute] = useState(preferences.calendarDayEndMinute)
  const [calendarSlotDensity, setCalendarSlotDensity] = useState(preferences.calendarSlotDensity)
  const [message, setMessage] = useState("")
  const [isPending, startTransition] = useTransition()

  const hasMultipleProviders = providers.length > 1
  // Show the private layer once, never in each provider's split column.
  const effectiveProviderViewMode = activeSavedView ? "combined" : showPersonal && (!showPractice || providerViewMode === "split") ? "combined" : hasMultipleProviders ? providerViewMode : "only-me"
  const selectedProvider = providers.find((provider) => provider.id === selectedProviderId) ?? providers[0]
  const visibleProviders = effectiveProviderViewMode === "split" ? providers : [selectedProvider].filter(Boolean)
  const viewName = VIEW_NAMES[range] ?? VIEW_NAMES.week
  const visibleProviderIds = useMemo(() => (
    effectiveProviderViewMode === "combined" || effectiveProviderViewMode === "split"
      ? providers.map((provider) => provider.id)
      : [selectedProvider?.id].filter(Boolean)
  ), [effectiveProviderViewMode, providers, selectedProvider?.id])
  const visibleBounds = useMemo(() => deriveCalendarVisibleBounds({
    preferences: showPersonal ? { calendarDayStartMinute: 0, calendarDayEndMinute: 1440 } : { calendarDayStartMinute, calendarDayEndMinute },
    providerAvailability,
    providerIds: visibleProviderIds,
  }), [calendarDayEndMinute, calendarDayStartMinute, providerAvailability, visibleProviderIds, showPersonal])
  const now = new Date()
  const scrollMinute = scrollMinuteForCalendarBounds({
    startMinute: visibleBounds.startMinute,
    endMinute: visibleBounds.endMinute,
    nowMinute: now.getHours() * 60 + now.getMinutes(),
  })
  const scrollTime = minuteToCalendarTime(scrollMinute)
  const slotHeight = slotHeightForDensity(calendarSlotDensity)
  const calendarSurfaceStyle = { "--ml-calendar-slot-height": slotHeight } as CSSProperties

  const filteredEvents = useMemo(() => {
    return (showPractice ? events : []).filter((event) => {
      if (!showCancelledEvents && event.extendedProps.status === "CANCELLED") return false
      if (unavailableSavedView) return false
      if (activeSavedView) return matchesCalendarView(activeSavedView, event.extendedProps)
      if (effectiveProviderViewMode === "combined" || effectiveProviderViewMode === "split") return true
      return event.extendedProps.ownerUserId === selectedProvider?.id
    })
  }, [activeSavedView, effectiveProviderViewMode, events, selectedProvider?.id, showCancelledEvents, showPractice, unavailableSavedView])
  const privateEvents = useMemo(() => buildPrivateCalendarEvents(personal.data, {
    ...visibleWindow, showCancelledEvents,
    practiceAppointmentIds: filteredEvents.flatMap((event) => event.extendedProps.appointmentId ? [event.extendedProps.appointmentId] : []),
  }), [personal.data, visibleWindow, showCancelledEvents, filteredEvents])
  const openedAppointment = filteredEvents.find((event) => event.id === openedAppointmentId)
  const openedProgress = openedAppointment?.extendedProps.appointmentProgress
  const privateEntry = showPersonal && openedPersonal?.key === personal.key
    ? personal.data?.records.find((record) => record.id === openedPersonal.id) ?? null : null

  const calendarApis = useCallback(() => (
    [calendarRef.current, ...Object.values(splitRefs.current)]
      .map((calendar) => calendar?.getApi())
      .filter(Boolean)
  ), [])

  const updateCalendarLayout = useCallback(() => {
    window.requestAnimationFrame(() => {
      for (const api of calendarApis()) {
        api?.updateSize()
      }

      window.requestAnimationFrame(() => {
        for (const api of calendarApis()) {
          api?.scrollToTime(scrollTime)
        }
      })
    })
  }, [calendarApis, scrollTime])

  const scrollCalendarsToUsefulTime = useCallback(() => {
    updateCalendarLayout()
  }, [updateCalendarLayout])

  useEffect(() => {
    const surface = surfaceRef.current
    if (!surface || typeof ResizeObserver === "undefined") {
      window.addEventListener("resize", updateCalendarLayout)
      return () => window.removeEventListener("resize", updateCalendarLayout)
    }

    const resizeObserver = new ResizeObserver(updateCalendarLayout)
    resizeObserver.observe(surface)
    window.addEventListener("resize", updateCalendarLayout)

    return () => {
      resizeObserver.disconnect()
      window.removeEventListener("resize", updateCalendarLayout)
    }
  }, [updateCalendarLayout])

  useEffect(() => {
    const animationFrame = window.requestAnimationFrame(() => {
      for (const api of calendarApis()) {
        api?.updateSize()
      }
    })
    return () => window.cancelAnimationFrame(animationFrame)
  }, [calendarApis, effectiveProviderViewMode, range, visibleBounds.slotMaxTime, visibleBounds.slotMinTime])

  const persistPreferencePatch = useCallback((patch: Partial<CalendarPreferences>) => {
    // Personal choices may still be visible after switching sources. Send only
    // the explicit change to the server's locked merge, never that display state.
    if (!showPractice) return
    startTransition(async () => {
      await saveCalendarPreferencesAction(patch)
    })
  }, [showPractice])

  const setCalendarRange = useCallback((nextRange: string) => {
    setRange(nextRange)
    persistPreferencePatch({ defaultRange: nextRange })
    const nextView = VIEW_NAMES[nextRange] ?? VIEW_NAMES.week
    calendarApis().forEach((api) => api?.changeView(nextView))
    scrollCalendarsToUsefulTime()
  }, [calendarApis, persistPreferencePatch, scrollCalendarsToUsefulTime])

  const navigate = useCallback((direction: "prev" | "next" | "today") => {
    dateIntent.current += 1
    for (const api of calendarApis()) {
      if (direction === "today") api?.today()
      if (direction === "prev") api?.prev()
      if (direction === "next") api?.next()
      setSelectedDate(api?.getDate())
    }
    scrollCalendarsToUsefulTime()
  }, [calendarApis, scrollCalendarsToUsefulTime])

  const gotoDate = useCallback((value: string | Date | undefined) => {
    if (!value) return
    dateIntent.current += 1
    for (const api of calendarApis()) {
      api?.gotoDate(value)
      setSelectedDate(api?.getDate())
    }
    scrollCalendarsToUsefulTime()
  }, [calendarApis, scrollCalendarsToUsefulTime])

  useEffect(() => {
    routeNavigationPending.current = false
    const requestKey = `${initialScope}:${initialDate ?? ""}`
    const requestedIntent = pendingRouteIntent.current?.key === requestKey ? pendingRouteIntent.current : null
    pendingRouteIntent.current = null
    // Explicit route changes still select their source; an automatic response
    // must retain any newer local source choice, just as it retains its date.
    if (!requestedIntent || requestedIntent.scope === scopeIntent.current) setScope(hasPractice ? initialScope : "personal")
    if (!initialDate) return
    // A replacement owns its original date intent, not a newer local choice
    // that happened to fit the old snapshot and therefore issued no request.
    if (requestedIntent && requestedIntent.date !== dateIntent.current) return
    const intent = dateIntent.current
    routeNavigationPending.current = true

    // This is a route-date change, not a layout effect. Replacing split columns
    // must keep the viewed date rather than replaying the original route date.
    const animationFrame = window.requestAnimationFrame(() => {
      routeNavigationPending.current = false
      if (intent !== dateIntent.current) return
      for (const api of calendarApis()) {
        api?.gotoDate(initialDate)
        setSelectedDate(api?.getDate())
      }
    })
    return () => { window.cancelAnimationFrame(animationFrame); routeNavigationPending.current = false }
  }, [calendarApis, initialDate, initialScope, hasPractice])

  useEffect(() => {
    // Apply the incoming route before comparing its new snapshot with the old
    // visible grid. Otherwise an external date change can request itself back.
    if (routeNavigationPending.current) return
    if (!practiceRangePending) { requestedPracticeRange.current = ""; return }
    if (!selectedDate || !selectedPracticeId) return
    const requestKey = `${selectedPracticeId}:${scope}:${visibleWindow.start}:${visibleWindow.end}`
    if (requestedPracticeRange.current === requestKey) return
    requestedPracticeRange.current = requestKey
    const date = localCalendarDate(selectedDate)
    const query = new URLSearchParams({ practice: selectedPracticeId, view: scope, date })
    if (activeSavedView) query.set("savedView", activeSavedView.id)
    // Next replaces the previous navigation transition. Retain only its active
    // owner so an abandoned request cannot intercept a later explicit route.
    pendingRouteIntent.current = { key: `${scope}:${date}`, date: dateIntent.current, scope: scopeIntent.current }
    router.replace(`/calendar?${query}`, { scroll: false })
  }, [activeSavedView, practiceRangePending, selectedDate, selectedPracticeId, scope, router, visibleWindow.start, visibleWindow.end])

  const updateProviderViewMode = useCallback((value: string) => {
    const nextMode = hasMultipleProviders ? value : "only-me"
    setProviderViewMode(nextMode)
    persistPreferencePatch({ providerViewMode: nextMode })
  }, [hasMultipleProviders, persistPreferencePatch])

  const updateSelectedProvider = useCallback((value: string) => {
    setSelectedProviderId(value)
    persistPreferencePatch({ selectedProviderId: value })
  }, [persistPreferencePatch])

  const updateShowCancelledEvents = useCallback((checked: boolean) => {
    setShowCancelledEvents(checked)
    persistPreferencePatch({ showCancelledEvents: checked })
  }, [persistPreferencePatch])

  const updateShowStatusBadges = useCallback((checked: boolean) => {
    setShowStatusBadges(checked)
    persistPreferencePatch({ showStatusBadges: checked })
  }, [persistPreferencePatch])

  const updateColorMode = useCallback((checked: boolean) => {
    const nextMode = checked ? "service" : "status"
    setColorMode(nextMode)
    persistPreferencePatch({ colorMode: nextMode })
  }, [persistPreferencePatch])

  const updateDayBounds = useCallback((startMinute: number | null, endMinute: number | null) => {
    // Personal layers require full-day bounds; these controls must not save hidden changes.
    if (showPersonal) return
    setCalendarDayStartMinute(startMinute)
    setCalendarDayEndMinute(endMinute)
    persistPreferencePatch({ calendarDayStartMinute: startMinute, calendarDayEndMinute: endMinute })
  }, [persistPreferencePatch, showPersonal])

  const updateSlotDensity = useCallback((value: string) => {
    setCalendarSlotDensity(value)
    persistPreferencePatch({ calendarSlotDensity: value })
  }, [persistPreferencePatch])

  async function persistEventChange(eventId: string, startsAt: string | null, endsAt: string | null, revert: () => void) {
    if (practiceRangePending) { revert(); return }
    if (isPrivateCalendarEvent(eventId) || !showPractice || !startsAt || !endsAt) {
      revert()
      return
    }

    setMessage("Saving schedule change...")
    try {
      await rescheduleCalendarEventAction({ eventId, startsAt, endsAt, allowOutsideAvailability: "false" })
      setMessage("Schedule updated.")
    } catch (error) {
      const message = error instanceof Error ? error.message : "Schedule change failed."
      if (message.includes("outside the provider's availability")) {
        const confirmed = window.confirm(`${message} Move this manual calendar item anyway?`)
        if (confirmed) {
          try {
            await rescheduleCalendarEventAction({ eventId, startsAt, endsAt, allowOutsideAvailability: "true" })
            setMessage("Schedule updated outside availability.")
            return
          } catch (retryError) {
            revert()
            setMessage(retryError instanceof Error ? retryError.message : "Schedule change failed.")
            return
          }
        }
      }
      revert()
      setMessage(message)
    }
  }

  function handleDateClick(info: DateClickArg) {
    if (practiceRangePending || unavailableSavedView) return
    if (!showPractice) { gotoDate(info.date); setCalendarRange("day"); return }
    const startsAt = info.dateStr.slice(0, 16)
    // eslint-disable-next-line @next/next/no-location-assign-relative-destination -- Preserve the established full-document transition from FullCalendar during this dependency upgrade.
    window.location.href = `/calendar/new?startsAt=${encodeURIComponent(startsAt)}${selectedPracticeId ? `&practice=${encodeURIComponent(selectedPracticeId)}` : ""}`
  }

  function appointmentControlLabel(event: Pick<WorkspaceEvent, "title" | "extendedProps">) {
    if (event.extendedProps.appointmentProgress) return `Appointment progress for ${event.title}`
    if (event.extendedProps.appointmentSeriesHref || event.extendedProps.couplesChangeHref || event.extendedProps.mobileVisit) {
      return `Appointment details for ${event.title}`
    }
  }

  function renderEventDetails(event: Pick<WorkspaceEvent, "id" | "title" | "extendedProps">, interactive: boolean) {
    return (
      <div className="flex min-w-0 flex-col gap-1 px-1 py-0.5 text-[11px] leading-tight">
        <div className="flex min-w-0 items-baseline gap-1">
          {interactive && event.extendedProps.appointmentProgress ? (
            <button type="button" aria-label={`Appointment progress for ${event.title}`}
              data-calendar-appointment={event.id}
              className="min-w-0 flex-1 truncate text-left font-semibold underline underline-offset-2 focus-visible:outline-2"
              onClick={(click) => {
                click.stopPropagation()
                appointmentProgressTrigger.current = click.currentTarget
                setOpenedAppointmentId(event.id)
              }}>
              {event.title}
            </button>
          ) : <div className={cn("min-w-0 flex-1 truncate font-semibold", !interactive && appointmentControlLabel(event) && "underline underline-offset-2")}>{event.title}</div>}
          {interactive && event.extendedProps.appointmentSeriesHref ? (
            <Link href={event.extendedProps.appointmentSeriesHref} aria-label="Appointment series"
              className="shrink-0 underline underline-offset-2 focus-visible:outline-2" onClick={(event) => event.stopPropagation()}>
              Series
            </Link>
          ) : event.extendedProps.appointmentSeriesHref && <span className="shrink-0">Series</span>}
        </div>
        {event.extendedProps.appointmentProgress && event.extendedProps.appointmentProgress.state !== "SCHEDULED" && (
          <Badge variant="secondary" className="w-fit max-w-full truncate px-1 py-0 text-[10px] leading-4">
            {appointmentProgressLabel(event.extendedProps.appointmentProgress.state)}
          </Badge>
        )}
        {(showStatusBadges || isPrivateCalendarEvent(event.id)) && event.extendedProps.statusBadge ? (
          <Badge variant="secondary" className="w-fit max-w-full truncate px-1 py-0 text-[10px] leading-4">
            {event.extendedProps.statusBadge}
          </Badge>
        ) : null}
        {event.extendedProps.clientConfirmed && (
          <div className="truncate opacity-80">Client confirmed attendance</div>
        )}
        {event.extendedProps.bookingCreditApplied && (
          <div className="truncate font-medium">{event.extendedProps.bookingCreditApplied}</div>
        )}
        {interactive && event.extendedProps.mobileVisit ? <MobileVisitCalendarDetails visit={event.extendedProps.mobileVisit} />
          : event.extendedProps.locationLabel && <div className="truncate opacity-80">{event.extendedProps.locationLabel}</div>}
        {event.extendedProps.resourceNames?.length ? (
          <div className="truncate opacity-80" title={event.extendedProps.resourceNames.join(", ")}>
            {event.extendedProps.resourceNames.join(", ")}
          </div>
        ) : null}
        {event.extendedProps.clientLabel ? (
          <div className="truncate opacity-80">{event.extendedProps.clientLabel}</div>
        ) : null}
        {interactive && event.extendedProps.couplesChangeHref ? (
          <Link href={event.extendedProps.couplesChangeHref}
            aria-label={`Change couples booking for ${event.extendedProps.clientLabel || "attendee"}`}
            className="truncate underline underline-offset-2 focus-visible:outline-2" onClick={(event) => event.stopPropagation()}>
            Couples visit
          </Link>
        ) : event.extendedProps.couplesBooking && <div className="truncate">Couples visit</div>}
        {event.extendedProps.concurrentPackage && <div className="truncate">{event.extendedProps.concurrentPackage}</div>}
        {event.extendedProps.couplesNeedsCoverage && <div className="truncate">Coverage needed</div>}
      </div>
    )
  }

  /** Agenda shares FullCalendar's navigation and complete visible-window checks. */
  function renderAgenda(calendarEvents: WorkspaceEvent[]) {
    const formatter = new Intl.DateTimeFormat(undefined, { weekday: "short", month: "short", day: "numeric", hour: "numeric", minute: "2-digit" })
    const start = Date.parse(visibleWindow.start), end = Date.parse(visibleWindow.end)
    const visible = calendarEvents.filter((event) => Date.parse(event.start) < end && Date.parse(event.end) > start)
      .sort((a, b) => Date.parse(a.start) - Date.parse(b.start) || a.id.localeCompare(b.id))
    return (
      <div className="p-2 sm:p-4">
        <ul aria-label="Calendar agenda" className="divide-y divide-border rounded-md border border-border">
          {visible.map((event) => (
            <li key={event.id} className="grid min-w-0 gap-1 p-2 sm:grid-cols-[12rem_minmax(0,1fr)]">
              <time dateTime={event.start} className="text-xs text-muted-foreground">{formatter.format(new Date(event.start))}</time>
              <div className="min-w-0">
                {renderEventDetails(event, true)}
                {event.url && <Link className="underline" href={event.url}>Open {event.title}</Link>}
                {event.extendedProps.personalRecordId && (
                  <button type="button" className="underline" onClick={() => setOpenedPersonal({ id: event.extendedProps.personalRecordId!, key: personal.key })}>
                    View recording
                  </button>
                )}
              </div>
            </li>
          ))}
        </ul>
        {visible.length === 0 && <p className="p-2 text-sm text-muted-foreground">No events in this range.</p>}
      </div>
    )
  }

  function renderCalendar(provider?: WorkspaceProvider) {
    const calendarEvents = effectiveProviderViewMode === "split" && provider
      ? filteredEvents.filter((event) => event.extendedProps.ownerUserId === provider.id)
      : [...filteredEvents, ...privateEvents]

    return (
      <div key={provider?.id ?? "combined"} className="min-h-0 h-full min-w-0">
        {effectiveProviderViewMode === "split" && provider ? (
          <div className="mb-2 flex items-center gap-2 text-sm font-medium">
            <UserRound data-icon="inline-start" className="text-brand-orange" />
            {provider.label}
          </div>
        ) : null}
        <FullCalendar
          ref={(instance) => {
            if (effectiveProviderViewMode === "split" && provider) {
              splitRefs.current[provider.id] = instance
            } else {
              calendarRef.current = instance
            }
          }}
          plugins={[dayGridPlugin, timeGridPlugin, interactionPlugin]}
          initialView={viewName}
          initialDate={selectedDate ?? initialDate}
          views={{
            calendarAgenda: { duration: { weeks: 1 }, classNames: "overflow-y-auto", content: () => renderAgenda(calendarEvents) },
            timeGridFiveDay: {
              type: "timeGrid",
              duration: { days: 5 },
              buttonText: "5-day",
            },
          }}
          headerToolbar={false}
          height="100%"
          stickyHeaderDates
          expandRows={false}
          allDaySlot
          nowIndicator
          editable
          eventStartEditable
          eventDurationEditable={false}
          selectable
          slotMinTime={visibleBounds.slotMinTime}
          slotMaxTime={visibleBounds.slotMaxTime}
          slotDuration="00:15:00"
          scrollTime={scrollTime}
          scrollTimeReset={false}
          events={calendarEvents}
          // Month headers use FullCalendar's weekday text; its placeholder dates
          // are not real dates in the displayed month and must not be formatted.
          dayHeaderContent={(arg) => arg.view.type === "dayGridMonth" ? arg.text : renderDayHeader(arg.date)}
          datesSet={(arg) => {
            const start = arg.start.toISOString(), end = arg.end.toISOString()
            setVisibleWindow((current) => current.start === start && current.end === end ? current : { start, end })
            setViewTitle(arg.view.title)
            setSelectedDate(arg.view.calendar.getDate())
            scrollCalendarsToUsefulTime()
          }}
          dateClick={handleDateClick}
          eventDrop={(info: EventDropArg) => {
            void persistEventChange(info.event.id, info.event.start?.toISOString() ?? null, info.event.end?.toISOString() ?? null, info.revert)
          }}
          eventClick={(info) => {
            if (info.event.extendedProps.kind === "personal-record" && typeof info.event.extendedProps.personalRecordId === "string") setOpenedPersonal({ id: info.event.extendedProps.personalRecordId, key: personal.key })
            if (appointmentControlLabel(info.event)) {
              info.jsEvent.preventDefault()
              appointmentProgressTrigger.current = info.el
              setOpenedAppointmentId(info.event.id)
            }
          }}
          eventDidMount={({ el, event }) => {
            const label = appointmentControlLabel(event)
            if (label) {
              el.setAttribute("role", "button")
              el.setAttribute("aria-label", label)
              el.setAttribute("aria-haspopup", "dialog")
              el.setAttribute("data-calendar-appointment", event.id)
            }
          }}
          // FullCalendar owns the grid event anchor. Put its controls in the event dialog.
          eventContent={({ event }) => renderEventDetails(event, false)}
        />
      </div>
    )
  }

  const toolbarControls = useMemo(() => (
    <CalendarToolbarControls
      todayButton={calendarTodayButton}
      range={range}
      viewTitle={viewTitle}
      selectedDate={selectedDate}
      providerViewMode={effectiveProviderViewMode}
      selectedProviderId={selectedProvider?.id ?? ""}
      providers={providers}
      showProviderControls={hasMultipleProviders && showPractice && !activeSavedView}
      dayBoundsDisabled={showPersonal}
      showCancelledEvents={showCancelledEvents}
      showStatusBadges={showStatusBadges}
      colorMode={colorMode}
      calendarDayStartMinute={calendarDayStartMinute}
      calendarDayEndMinute={calendarDayEndMinute}
      calendarSlotDensity={calendarSlotDensity}
      visibleBounds={visibleBounds}
      onNavigate={navigate}
      onGotoDate={gotoDate}
      onRangeChange={setCalendarRange}
      onProviderViewModeChange={updateProviderViewMode}
      onSelectedProviderChange={updateSelectedProvider}
      onShowCancelledEventsChange={updateShowCancelledEvents}
      onShowStatusBadgesChange={updateShowStatusBadges}
      onColorModeChange={updateColorMode}
      onDayBoundsChange={updateDayBounds}
      onSlotDensityChange={updateSlotDensity}
      savedViewControls={scope === "practice" && savedViews && selectedPracticeId && (
        <SavedCalendarViews data={savedViews} practiceId={selectedPracticeId} date={selectedDate ? localCalendarDate(selectedDate) : initialDate} range={range} />
      )}
    />
  ), [
    activeSavedView,
    calendarDayEndMinute,
    calendarDayStartMinute,
    calendarSlotDensity,
    colorMode,
    effectiveProviderViewMode,
    gotoDate,
    hasMultipleProviders,
    initialDate,
    showPractice,
    showPersonal,
    navigate,
    providers,
    range,
    savedViews,
    scope,
    selectedDate,
    selectedPracticeId,
    selectedProvider?.id,
    setCalendarRange,
    showCancelledEvents,
    showStatusBadges,
    updateColorMode,
    updateDayBounds,
    updateProviderViewMode,
    updateSelectedProvider,
    updateShowCancelledEvents,
    updateShowStatusBadges,
    updateSlotDensity,
    viewTitle,
    visibleBounds,
  ])

  useEffect(() => {
    scrollCalendarsToUsefulTime()
  }, [scrollCalendarsToUsefulTime])

  return (
    <Card
      ref={surfaceRef}
      className="ml-calendar-surface flex min-h-0 flex-1 flex-col overflow-hidden rounded-none border-x-0 border-b-0 border-border/80 bg-card/95 shadow-none"
      style={calendarSurfaceStyle}
    >
      <CardContent className="flex h-full flex-col p-0">
        <CalendarSourceControls scope={scope} changeScope={(next) => { scopeIntent.current += 1; setOpenedPersonal(null); setOpenedAppointmentId(null); setScope(next) }} hasPractice={hasPractice}
          practices={practiceOptions} practiceId={selectedPracticeId} changePractice={(id) => {
            const query = new URLSearchParams({ practice: id, view: scope })
            // Keep the viewed local day; UTC serialization can change its date.
            if (selectedDate) query.set("date", localCalendarDate(selectedDate))
            router.push(`/calendar?${query}`)
          }}
          practiceUnavailable={practiceUnavailable} loading={personal.loading || showPersonal && !visibleWindow.start} error={personal.error} refresh={personal.refresh}
          recordCursor={personal.data?.recordCursor} appointmentCursor={personal.data?.appointmentCursor} more={personal.more} />
        <div className="flex shrink-0 items-center border-b border-border/70 bg-background/95 px-3 py-2 backdrop-blur sm:px-4">
          {toolbarControls}
        </div>
        {unavailableSavedView && (
          <p role="status" className="px-3 py-2 text-sm text-muted-foreground">
            {activeSavedView ? "Some filters in this saved view are no longer available." : "This saved view is unavailable."}
          </p>
        )}
        <p className={cn("border-b border-border/60 px-3 py-1.5 text-xs text-muted-foreground", !(message || isPending) && "sr-only")}>
          {isPending ? "Saving preferences..." : message || (showPractice ? "Click a time to create. Drag existing practice items to reschedule. Personal items are read-only here." : "Your personal calendar is private. Select a recording to view it.")}
        </p>
        {practiceRangePending ? <p role="status" className="p-4 text-sm text-muted-foreground">Loading practice schedule for this date…</p> : null}
        <div aria-busy={practiceRangePending} aria-hidden={practiceRangePending || unavailableSavedView || undefined} inert={practiceRangePending || unavailableSavedView || undefined} className={cn("min-h-0 flex-1 p-1 sm:p-2", (practiceRangePending || unavailableSavedView) && "invisible", effectiveProviderViewMode === "split" && "grid gap-3 xl:grid-cols-2")}>
          {effectiveProviderViewMode === "split"
            ? visibleProviders.map((provider) => renderCalendar(provider))
            : renderCalendar()}
        </div>
        {openedAppointment && selectedPracticeId && !practiceRangePending && appointmentControlLabel(openedAppointment) && (
          <AppointmentProgressDialog key={openedAppointment.id} eventId={openedAppointment.id} practiceId={selectedPracticeId}
            title={openedAppointment.title} progress={openedProgress}
            seriesHref={openedAppointment.extendedProps.appointmentSeriesHref}
            couplesChangeHref={openedAppointment.extendedProps.couplesChangeHref}
            couplesClient={openedAppointment.extendedProps.clientLabel}
            mobileVisit={openedAppointment.extendedProps.mobileVisit}
            close={() => setOpenedAppointmentId((current) => current === openedAppointment.id ? null : current)}
            restoreFocus={(cancelled) => {
              const trigger = appointmentProgressTrigger.current
              if (!cancelled || showCancelledEvents) {
                // FullCalendar can replace the anchor while closing the dialog.
                const target = trigger?.isConnected ? trigger : surfaceRef.current?.querySelector<HTMLElement>(
                  `[data-calendar-appointment="${CSS.escape(openedAppointment.id)}"]`,
                )
                if (target) {
                  target.focus()
                  return
                }
              }
              calendarTodayButton.current?.focus()
            }} />
        )}
        <PrivateCalendarRecordDetails entry={privateEntry} close={() => setOpenedPersonal(null)} />
      </CardContent>
    </Card>
  )
}

function CalendarToolbarControls({
  todayButton,
  range,
  viewTitle,
  selectedDate,
  providerViewMode,
  selectedProviderId,
  providers,
  showProviderControls,
  dayBoundsDisabled,
  showCancelledEvents,
  showStatusBadges,
  colorMode,
  calendarDayStartMinute,
  calendarDayEndMinute,
  calendarSlotDensity,
  visibleBounds,
  onNavigate,
  onGotoDate,
  onRangeChange,
  onProviderViewModeChange,
  onSelectedProviderChange,
  onShowCancelledEventsChange,
  onShowStatusBadgesChange,
  onColorModeChange,
  onDayBoundsChange,
  onSlotDensityChange,
  savedViewControls,
}: {
  todayButton: React.RefObject<HTMLButtonElement | null>
  range: string
  viewTitle: string
  selectedDate?: Date
  providerViewMode: string
  selectedProviderId: string
  providers: WorkspaceProvider[]
  showProviderControls: boolean
  dayBoundsDisabled: boolean
  showCancelledEvents: boolean
  showStatusBadges: boolean
  colorMode: string
  calendarDayStartMinute: number | null
  calendarDayEndMinute: number | null
  calendarSlotDensity: string
  visibleBounds: ReturnType<typeof deriveCalendarVisibleBounds>
  onNavigate: (direction: "prev" | "next" | "today") => void
  onGotoDate: (date: Date | string | undefined) => void
  onRangeChange: (range: string) => void
  onProviderViewModeChange: (mode: string) => void
  onSelectedProviderChange: (providerId: string) => void
  onShowCancelledEventsChange: (checked: boolean) => void
  onShowStatusBadgesChange: (checked: boolean) => void
  onColorModeChange: (checked: boolean) => void
  onDayBoundsChange: (startMinute: number | null, endMinute: number | null) => void
  onSlotDensityChange: (density: string) => void
  savedViewControls?: React.ReactNode
}) {
  const rangeLabel = RANGE_LABELS.find(([value]) => value === range)?.[1] ?? "Week"
  const providerViewLabel = PROVIDER_VIEW_LABELS.find(([value]) => value === providerViewMode)?.[1] ?? "Only me"
  const settingsProps = {
    dayBoundsDisabled,
    showCancelledEvents,
    showStatusBadges,
    colorMode,
    calendarDayStartMinute,
    calendarDayEndMinute,
    calendarSlotDensity,
    visibleBounds,
    onShowCancelledEventsChange,
    onShowStatusBadgesChange,
    onColorModeChange,
    onDayBoundsChange,
    onSlotDensityChange,
  }

  return (
    <div className="flex min-w-0 flex-1 flex-wrap items-center gap-2">
      <Button type="button" variant="calendar" size="icon" className="h-10 w-10 shrink-0" onClick={() => onNavigate("prev")} aria-label="Previous range">
        <ChevronLeft data-icon="inline-start" />
      </Button>
      <DatePickerControl
        viewTitle={viewTitle}
        selectedDate={selectedDate}
        onGotoDate={onGotoDate}
        className="min-w-0 flex-[1_1_13rem] justify-between"
      />
      <Button type="button" variant="calendar" size="icon" className="h-10 w-10 shrink-0" onClick={() => onNavigate("next")} aria-label="Next range">
        <ChevronRight data-icon="inline-start" />
      </Button>
      <Button ref={todayButton} type="button" variant="calendar" size="sm" className="h-10 shrink-0 px-3" onClick={() => onNavigate("today")}>Today</Button>
      <DropdownControl label="Range" value={rangeLabel}>
        {RANGE_LABELS.map(([value, label]) => (
          <DropdownMenuItem key={value} onClick={() => onRangeChange(value)}>
            {label}
          </DropdownMenuItem>
        ))}
      </DropdownControl>
      {showProviderControls ? (
        <>
          <DropdownControl label="View" value={providerViewLabel}>
            {PROVIDER_VIEW_LABELS.map(([value, label]) => (
              <DropdownMenuItem key={value} onClick={() => onProviderViewModeChange(value)}>
                {label}
              </DropdownMenuItem>
            ))}
          </DropdownControl>
          <Select value={selectedProviderId} onValueChange={onSelectedProviderChange}>
            <SelectTrigger className="h-10 w-44 max-w-full shrink-0 bg-background/70">
              <SelectValue placeholder="Provider" />
            </SelectTrigger>
            <SelectContent>
              {providers.map((provider) => (
                <SelectItem key={provider.id} value={provider.id}>{provider.label}</SelectItem>
              ))}
            </SelectContent>
          </Select>
        </>
      ) : null}
      <CalendarDisplaySettings {...settingsProps} />
      {savedViewControls}
    </div>
  )
}

function DatePickerControl({
  viewTitle,
  selectedDate,
  onGotoDate,
  className,
}: {
  viewTitle: string
  selectedDate?: Date
  onGotoDate: (date: Date | string | undefined) => void
  className?: string
}) {
  return (
    <Popover>
      <PopoverTrigger asChild>
        <Button type="button" variant="calendar" size="sm" className={cn("h-10 gap-2", className)}>
          <CalendarDays data-icon="inline-start" />
          <span className="ml-calendar-control-label">Date</span>
          <span className="max-w-40 truncate font-semibold">{viewTitle || "Today"}</span>
          <ChevronDown data-icon="inline-end" />
        </Button>
      </PopoverTrigger>
      <PopoverContent className="w-auto border-border bg-card p-0" align="start">
        <Calendar mode="single" selected={selectedDate} onSelect={onGotoDate} />
      </PopoverContent>
    </Popover>
  )
}

function DropdownControl({ label, value, children }: { label: string; value: string; children: React.ReactNode }) {
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button type="button" variant="calendar" size="sm" className="h-10 shrink-0 gap-2">
          <span className="ml-calendar-control-label">{label}</span>
          <span className="font-semibold">{value}</span>
          <ChevronDown data-icon="inline-end" />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start" className="border-border bg-card">
        <DropdownMenuLabel>{label}</DropdownMenuLabel>
        <DropdownMenuSeparator />
        {children}
      </DropdownMenuContent>
    </DropdownMenu>
  )
}

function ToolbarSelect({
  label,
  value,
  options,
  onValueChange,
}: {
  label: string
  value: string
  options: ReadonlyArray<readonly [string, string]>
  onValueChange: (value: string) => void
}) {
  return (
    <div className="grid gap-2">
      <Label>{label}</Label>
      <Select value={value} onValueChange={onValueChange}>
        <SelectTrigger><SelectValue /></SelectTrigger>
        <SelectContent>
          {options.map(([optionValue, optionLabel]) => (
            <SelectItem key={optionValue} value={optionValue}>{optionLabel}</SelectItem>
          ))}
        </SelectContent>
      </Select>
    </div>
  )
}

function CalendarDisplaySettings({
  dayBoundsDisabled,
  showCancelledEvents,
  showStatusBadges,
  colorMode,
  calendarDayStartMinute,
  calendarDayEndMinute,
  calendarSlotDensity,
  visibleBounds,
  onShowCancelledEventsChange,
  onShowStatusBadgesChange,
  onColorModeChange,
  onDayBoundsChange,
  onSlotDensityChange,
}: {
  dayBoundsDisabled: boolean
  showCancelledEvents: boolean
  showStatusBadges: boolean
  colorMode: string
  calendarDayStartMinute: number | null
  calendarDayEndMinute: number | null
  calendarSlotDensity: string
  visibleBounds: ReturnType<typeof deriveCalendarVisibleBounds>
  onShowCancelledEventsChange: (checked: boolean) => void
  onShowStatusBadgesChange: (checked: boolean) => void
  onColorModeChange: (checked: boolean) => void
  onDayBoundsChange: (startMinute: number | null, endMinute: number | null) => void
  onSlotDensityChange: (density: string) => void
}) {
  const startValue = minuteToTimeInput(calendarDayStartMinute ?? visibleBounds.startMinute)
  const endValue = minuteToTimeInput(calendarDayEndMinute ?? Math.min(visibleBounds.endMinute, 24 * 60 - 1))

  function updateStart(value: string) {
    const nextStart = timeInputToMinute(value)
    if (nextStart == null) return
    const nextEnd = calendarDayEndMinute ?? visibleBounds.endMinute
    onDayBoundsChange(Math.min(nextStart, nextEnd - 15), nextEnd)
  }

  function updateEnd(value: string) {
    const nextEnd = timeInputToMinute(value)
    if (nextEnd == null) return
    const nextStart = calendarDayStartMinute ?? visibleBounds.startMinute
    onDayBoundsChange(nextStart, Math.max(nextEnd, nextStart + 15))
  }

  return (
    <Popover>
      <PopoverTrigger asChild>
        <Button type="button" variant="calendar" size="icon" className="ml-auto h-10 w-10 shrink-0" aria-label="Calendar settings">
          <Settings2 data-icon="inline-start" />
        </Button>
      </PopoverTrigger>
      <PopoverContent className="w-80 border-border bg-card" align="end">
        <div className="grid gap-4">
          <div>
            <p className="font-semibold">Calendar settings</p>
            <p className="text-sm text-muted-foreground">Display preferences for this schedule view.</p>
          </div>
          <div className="grid gap-3">
            <SettingSwitch icon={ListFilter} label="Cancelled" checked={showCancelledEvents} onCheckedChange={onShowCancelledEventsChange} />
            <SettingSwitch label="Badges" checked={showStatusBadges} onCheckedChange={onShowStatusBadgesChange} />
            <SettingSwitch
              icon={colorMode === "service" ? Layers : Columns3}
              label="Service color"
              checked={colorMode === "service"}
              onCheckedChange={onColorModeChange}
            />
          </div>
          <div className="grid gap-3">
            <div className="grid grid-cols-2 gap-3">
              <div className="grid gap-2">
                <Label htmlFor="calendarDayStart">Day starts</Label>
                <Input id="calendarDayStart" type="time" disabled={dayBoundsDisabled} value={startValue} onChange={(event) => updateStart(event.currentTarget.value)} />
              </div>
              <div className="grid gap-2">
                <Label htmlFor="calendarDayEnd">Day ends</Label>
                <Input id="calendarDayEnd" type="time" disabled={dayBoundsDisabled} value={endValue} onChange={(event) => updateEnd(event.currentTarget.value)} />
              </div>
            </div>
            <Button type="button" variant="calendar" size="sm" disabled={dayBoundsDisabled} onClick={() => onDayBoundsChange(null, null)}>
              Use availability hours
            </Button>
          </div>
          {dayBoundsDisabled ? <p className="text-xs text-muted-foreground">Personal items use the full day. Switch to Practice to change its displayed hours.</p> : null}
          <ToolbarSelect
            label="Cell height"
            value={calendarSlotDensity}
            onValueChange={onSlotDensityChange}
            options={[
              ["compact", "Compact"],
              ["comfortable", "Comfortable"],
              ["spacious", "Spacious"],
            ]}
          />
        </div>
      </PopoverContent>
    </Popover>
  )
}

function SettingSwitch({
  icon: Icon,
  label,
  checked,
  onCheckedChange,
}: {
  icon?: ComponentType<{ className?: string }>
  label: string
  checked: boolean
  onCheckedChange: (checked: boolean) => void
}) {
  return (
    <ToggleControl
      label={label}
      icon={Icon ? <Icon className="h-4 w-4" aria-hidden="true" /> : undefined}
      checked={checked}
      onCheckedChange={onCheckedChange}
      density="dense"
      tone="leaf"
    />
  )
}
