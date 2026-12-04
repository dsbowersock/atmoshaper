import { createAsyncTtlCache } from "@/lib/async-ttl-cache"
import { prisma } from "@/lib/prisma"

const CALENDAR_MODEL_DELEGATES = [
  "practice",
  "practiceFixedLocation",
  "practiceMobileVisitSettings",
  "practiceMembership",
  "practiceClient",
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

type CalendarReadinessRow = {
  ready: boolean | null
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
      SELECT COALESCE(
        bool_and(to_regclass(format('%I.%I', 'public', table_name)) IS NOT NULL),
        false
      ) AND NOT EXISTS (
        SELECT 1
        FROM (VALUES
          ('Practice', 'independentOwnerId'),
          ('Practice', 'billingDelegatedAt'),
          ('Practice', 'schedulingSponsorMembershipId'),
          ('PracticeAppointmentDeparture', 'handoverKind'),
          ('PracticeSupporterSponsorship', 'expectedPayerUserId'),
          ('PracticeMembership', 'practitionerOwnershipOfferedAt'),
          ('PracticeMembership', 'practitionerOwnershipAcceptedAt'),
          ('PracticeMembership', 'practitionerMerchantOffer'),
          ('PracticeMembership', 'practitionerMerchantId'),
          ('PracticeMembership', 'practitionerSquareMerchantId'),
          ('PracticeMembership', 'practitionerSquareOffer'),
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
      ) AS "ready"
      FROM unnest(ARRAY[
        'Practice',
        'PracticeFixedLocation',
        'PracticeMobileVisitSettings',
        'PracticeMembership',
        'PracticeClient',
        'ServiceType',
        'ServiceTypeRoomMove',
        'ServiceCategory',
        'ServiceVariant',
        'CalendarResource',
        'CalendarResourcePool',
        'CalendarResourcePoolMember',
        'ServiceVariantResourcePool',
        'ServiceVariantResource',
        'CalendarResourceBooking',
        'TherapistAvailabilityRule',
        'CalendarAvailabilitySchedule',
        'CalendarAvailabilityScheduleInterval',
        'CalendarAvailabilityOverride',
        'CalendarAvailabilityOverrideInterval',
        'CalendarEvent',
        'PractitionerCalendarRevision',
        'CalendarBlock',
        'Appointment',
        'AppointmentServiceItem',
        'CalendarClass',
        'CalendarClassSeries',
        'AppointmentSeries',
        'CalendarClassEnrollment',
        'BookingCredit',
        'BookingCreditRedemption',
        'CalendarClassWaitlistEntry',
        'CalendarClassGroupOrder',
        'CalendarClassAttendeeGroup',
        'CalendarClassAttendeeShare',
        'CalendarClassAttendeeAttempt',
        'CalendarReminder',
        'CalendarAuditLog',
        'CalendarNotificationIntent',
        'PracticeHandover',
        'PracticeAppointmentDeparture',
        'PracticeSquareMerchant',
        'PracticeAppointmentDepartureNotice'
      ]) AS required(table_name)
    `

    const ready = rows[0]?.ready === true

    if (!ready && process.env.NODE_ENV !== "production") {
      const missing = await prisma.$queryRaw<Array<{ tableName: string }>>`
        SELECT table_name AS "tableName"
        FROM unnest(ARRAY[
          'Practice',
          'PracticeMembership',
          'PracticeClient',
          'ServiceType',
        'ServiceTypeRoomMove',
          'ServiceCategory',
          'ServiceVariant',
          'CalendarResource',
        'CalendarResourcePool',
        'CalendarResourcePoolMember',
        'ServiceVariantResourcePool',
          'ServiceVariantResource',
          'CalendarResourceBooking',
          'TherapistAvailabilityRule',
          'CalendarAvailabilitySchedule',
          'CalendarAvailabilityScheduleInterval',
          'CalendarAvailabilityOverride',
          'CalendarAvailabilityOverrideInterval',
          'CalendarEvent',
          'PractitionerCalendarRevision',
          'CalendarBlock',
          'Appointment',
          'AppointmentServiceItem',
          'CalendarClass',
          'CalendarClassSeries',
          'AppointmentSeries',
          'CalendarClassEnrollment',
          'BookingCredit',
          'BookingCreditRedemption',
          'CalendarClassWaitlistEntry',
          'CalendarClassGroupOrder',
          'CalendarClassAttendeeGroup',
          'CalendarClassAttendeeShare',
          'CalendarClassAttendeeAttempt',
          'CalendarReminder',
          'CalendarAuditLog',
          'CalendarNotificationIntent',
          'PracticeHandover',
          'PracticeAppointmentDeparture',
          'PracticeSquareMerchant',
        'PracticeAppointmentDepartureNotice'
        ]) AS required(table_name)
        WHERE to_regclass(format('%I.%I', 'public', table_name)) IS NULL
      `
      console.warn("Calendar readiness check failed; missing tables:", missing.map((row) => row.tableName).join(", "))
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
