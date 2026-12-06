import { createAsyncTtlCache } from "@/lib/async-ttl-cache"
import { prisma } from "@/lib/prisma"

const CALENDAR_MODEL_DELEGATES = [
  "practice",
  "practiceBookingAddress",
  "practitionerBookingAddress",
  "practiceFixedLocation",
  "practiceMobileVisitSettings",
  "practiceMembership",
  "practiceClient",
  "practiceWalkIn",
  "serviceType",
  "serviceTypeRoomMove",
  "serviceCategory",
  "serviceVariant",
  "calendarResource",
  "calendarResourcePool",
  "calendarResourcePoolMember",
  "serviceVariantResourcePool",
  "serviceVariantResource",
  "calendarResourceBooking",
  "therapistAvailabilityRule",
  "calendarAvailabilitySchedule",
  "calendarAvailabilityScheduleInterval",
  "calendarAvailabilityOverride",
  "calendarAvailabilityOverrideInterval",
  "calendarEvent",
  "practitionerCalendarRevision",
  "calendarBlock",
  "appointment",
  "appointmentServiceItem",
  "calendarClass",
  "calendarClassSeries",
  "appointmentSeries",
  "calendarClassEnrollment",
  "calendarClassWaitlistEntry",
  "calendarClassGroupOrder",
  "calendarClassAttendeeGroup",
  "calendarClassAttendeeShare",
  "calendarClassAttendeeAttempt",
  "calendarReminder",
  "calendarAuditLog",
  "calendarNotificationIntent",
  "practiceHandover",
  "practiceAppointmentDeparture",
  "practiceAppointmentDepartureNotice",
] as const

type CalendarModelDelegate = (typeof CALENDAR_MODEL_DELEGATES)[number]

type CalendarPrismaClient = typeof prisma & Partial<Record<CalendarModelDelegate, unknown>>

// Keep the readiness predicate and its diagnostics on the same schema inventory.
const CALENDAR_REQUIRED_TABLES = [
  "Practice",
  "PracticeBookingAddress",
  "PractitionerBookingAddress",
  "PracticeFixedLocation",
  "PracticeMobileVisitSettings",
  "PracticeMembership",
  "PracticeClient",
  "PracticeWalkIn",
  "ServiceType",
  "ServiceTypeRoomMove",
  "ServiceCategory",
  "ServiceVariant",
  "CalendarResource",
  "CalendarResourcePool",
  "CalendarResourcePoolMember",
  "ServiceVariantResourcePool",
  "ServiceVariantResource",
  "CalendarResourceBooking",
  "TherapistAvailabilityRule",
  "CalendarAvailabilitySchedule",
  "CalendarAvailabilityScheduleInterval",
  "CalendarAvailabilityOverride",
  "CalendarAvailabilityOverrideInterval",
  "CalendarEvent",
  "PractitionerCalendarRevision",
  "CalendarBlock",
  "Appointment",
  "AppointmentServiceItem",
  "CalendarClass",
  "CalendarClassSeries",
  "AppointmentSeries",
  "CalendarClassEnrollment",
  "BookingCredit",
  "BookingCreditRedemption",
  "CalendarClassWaitlistEntry",
  "CalendarClassGroupOrder",
  "CalendarClassAttendeeGroup",
  "CalendarClassAttendeeShare",
  "CalendarClassAttendeeAttempt",
  "CalendarReminder",
  "CalendarAuditLog",
  "CalendarNotificationIntent",
  "PracticeHandover",
  "PracticeAppointmentDeparture",
  "PracticeSquareMerchant",
  "PracticeAppointmentDepartureNotice",
]

type CalendarReadinessRow = {
  ready: boolean | null
  missingTables: string[]
  missingColumns: string[]
}

export const CALENDAR_UNAVAILABLE_MESSAGE = "Calendar is temporarily unavailable. Please try again later."
const CALENDAR_READINESS_CACHE_TTL_MS = 60_000

function calendarClientReady() {
  try {
    const client = prisma as CalendarPrismaClient

    return CALENDAR_MODEL_DELEGATES.every((delegate) => Boolean(client[delegate]))
  } catch {
    return false
  }
}

async function loadCalendarDatabaseReadiness() {
  if (!calendarClientReady()) {
    return false
  }

  try {
    const rows = await prisma.$queryRaw<CalendarReadinessRow[]>`
      WITH missing_tables AS (
        SELECT table_name
        FROM unnest(${CALENDAR_REQUIRED_TABLES}::text[]) AS required(table_name)
        WHERE to_regclass(format('%I.%I', 'public', table_name)) IS NULL
      ), missing_columns AS (
        SELECT table_name, column_name
        FROM (VALUES
          ('Practice', 'independentOwnerId'),
          ('Practice', 'primaryBookingSlug'),
          ('PracticeFixedLocation', 'bookingSlug'),
          ('Practice', 'billingDelegatedAt'),
          ('Practice', 'schedulingSponsorMembershipId'),
          ('Practice', 'calendarRoleDefaults'),
          ('Practice', 'calendarAccessRevision'),
          ('PracticeAppointmentDeparture', 'handoverKind'),
          ('PracticeSupporterSponsorship', 'expectedPayerUserId'),
          ('PracticeMembership', 'practitionerOwnershipOfferedAt'),
          ('PracticeMembership', 'practitionerOwnershipAcceptedAt'),
          ('PracticeMembership', 'practitionerMerchantOffer'),
          ('PracticeMembership', 'practitionerMerchantId'),
          ('PracticeMembership', 'practitionerSquareMerchantId'),
          ('PracticeMembership', 'practitionerSquareOffer'),
          ('PracticeMembership', 'calendarAccessOverride'),
          ('PracticeMembership', 'savedCalendarViews'),
          ('Appointment', 'bookingOwnership'),
          ('Appointment', 'seriesId'),
          ('Appointment', 'seriesPosition'),
          ('Appointment', 'bookingLocation'),
          ('Appointment', 'fixedLocationId'),
          ('Appointment', 'bookingLocationVersion'),
          ('Appointment', 'bookingTimezone'),
          ('Appointment', 'bookingLocationAddress'),
          ('Appointment', 'mobileVisitAddress'),
          ('Appointment', 'bookingLocationHours'),
          ('Appointment', 'clientConfirmedAt'),
          ('Appointment', 'checkedInAt'),
          ('Appointment', 'serviceStartedAt'),
          ('CalendarClass', 'roomResourceId'),
          ('BookingWaitlistTimedReservation', 'resourceWindows'),
          ('CalendarClass', 'seriesId'),
          ('CalendarClass', 'seriesPosition'),
          ('CalendarClass', 'groupSeatPriceCents'),
          ('CalendarClass', 'attendeePaidEnabled'),
          ('CalendarClass', 'waitlistEnabled'),
          ('BookingPolicy', 'classWaitlistEnabled'),
          ('BookingPolicy', 'discoveryEnabled'),
          ('BookingGroup', 'entryChannel'),
          ('BookingGroup', 'couplesBooking'),
          ('ServiceType', 'couplesBooking'),
          ('CalendarClassSeries', 'courseEnrollmentEnabled'),
          ('CalendarClassSeries', 'courseDropInAllowed'),
          ('CalendarClassEnrollment', 'courseEnrollment'),
          ('CalendarClassEnrollment', 'attendeeShareId'),
          ('CalendarClassEnrollment', 'groupOrderId'),
          ('Appointment', 'serviceCancellationPolicy'),
          ('Appointment', 'originalMerchantPracticeId'),
          ('Appointment', 'originalMerchantLabel'),
          ('Appointment', 'originalStripeMerchantId'),
          ('Appointment', 'originalSquareMerchantId'),
          ('PracticeAppointmentDepartureNotice', 'guestConfirmedAt')
        ) AS ownership_columns(table_name, column_name)
        WHERE NOT EXISTS (
          SELECT 1 FROM pg_attribute a
          WHERE a.attrelid = to_regclass(format('%I.%I', 'public', ownership_columns.table_name))
            AND a.attname = ownership_columns.column_name
            AND a.attnum > 0 AND NOT a.attisdropped
        )
      )
      SELECT NOT EXISTS (SELECT 1 FROM missing_tables)
        AND NOT EXISTS (SELECT 1 FROM missing_columns) AS "ready",
        ARRAY(SELECT table_name FROM missing_tables ORDER BY table_name) AS "missingTables",
        ARRAY(SELECT table_name || '.' || column_name FROM missing_columns ORDER BY table_name, column_name) AS "missingColumns"
    `

    const [schema] = rows
    const ready = schema?.ready === true

    if (!ready && schema && process.env.NODE_ENV !== "production") {
      console.warn("Calendar readiness check failed.", {
        missingTables: schema.missingTables,
        missingColumns: schema.missingColumns,
      })
    }

    return ready
  } catch (error) {
    if (process.env.NODE_ENV !== "production") {
      console.warn("Calendar readiness check failed:", error)
    }
    return false
  }
}

const calendarReadinessCache = createAsyncTtlCache<boolean>({
  ttlMs: CALENDAR_READINESS_CACHE_TTL_MS,
  load: loadCalendarDatabaseReadiness,
})

export async function isCalendarDatabaseReady() {
  return calendarReadinessCache.get()
}

export function clearCalendarDatabaseReadinessCache() {
  calendarReadinessCache.clear()
}

export async function assertCalendarDatabaseReady() {
  if (!(await isCalendarDatabaseReady())) {
    throw new Error(CALENDAR_UNAVAILABLE_MESSAGE)
  }
}
