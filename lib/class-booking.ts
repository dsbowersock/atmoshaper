import "server-only"

import type { CalendarClassAttendance, CalendarClassGroupStatus, Prisma } from "@prisma/client"
import { bookingCreditReceiptSelect } from "@/lib/practice-payments/booking-credits"
import { validClassGroupSeatPrice } from "@/lib/practice-payments/class-group-checkout"
import { isPublicBookingProvider } from "@/lib/booking-policy"
import { appointmentPilotBookingAccess } from "@/lib/practice-payments/pilot-access"
import { hasPracticeClientScheduling } from "@/lib/practice-scheduling-access"
import { prisma } from "@/lib/prisma"

export const CLASS_ATTENDANCE_LABELS: Record<CalendarClassAttendance, string> = {
  RESERVED: "Reserved",
  CHECKED_IN: "Checked in",
  ATTENDED: "Attended",
  NO_SHOW: "No-show",
}

export type CourseSessionTime = { id: string; startsAt: string; endsAt: string }

export function classRosterPath(eventId: string) {
  return `/calendar/classes/${encodeURIComponent(eventId)}`
}

/** Hold publication and scheduling access steady while a participant's seat decision runs. */
export async function classReservationPolicy(tx: Prisma.TransactionClient, practiceId: string, userId: string) {
  await tx.$queryRaw`SELECT id FROM "Practice" WHERE id = ${practiceId} FOR SHARE`
  const policy = await tx.bookingPolicy.findUnique({
    where: { practiceId }, select: { enabled: true, publicRosterConfigured: true, classWaitlistEnabled: true },
  })
  const access = await appointmentPilotBookingAccess(tx, practiceId, userId)
  if (access === "denied" || (access === "public" && !policy?.enabled)
    || !await hasPracticeClientScheduling(tx, practiceId)) return null
  return { rosterConfigured: policy?.publicRosterConfigured ?? false, classWaitlistEnabled: policy?.classWaitlistEnabled ?? false }
}

/** Paid packages and courses without drop-ins have their own enrollment rules. */
export function offersUnpaidIndividualClassSeats(session: {
  groupSeatPriceCents: number | null
  attendeePaidEnabled: boolean
  series: { courseEnrollmentEnabled: boolean; courseDropInAllowed: boolean } | null
}) {
  return session.groupSeatPriceCents === null && !session.attendeePaidEnabled
    && (!session.series?.courseEnrollmentEnabled || session.series.courseDropInAllowed)
}

/** A priced session may accept an individual prepaid seat without enabling group or attendee checkout. */
export function offersBookingCreditSeat(session: {
  groupSeatPriceCents: number | null
  serviceCurrency: string | null
  serviceVariantId: string | null
  attendeePaidEnabled: boolean
  series: { courseEnrollmentEnabled: boolean; courseDropInAllowed: boolean } | null
}) {
  return Boolean(session.serviceVariantId && session.groupSeatPriceCents !== null && !session.attendeePaidEnabled
    && validClassGroupSeatPrice(session.groupSeatPriceCents, session.serviceCurrency)
    && (!session.series?.courseEnrollmentEnabled || session.series.courseDropInAllowed))
}

/** A legacy free-text room is a display label and cannot admit online seat claims. */
export function publicClassWhere(practiceId: string, now: Date): Prisma.CalendarClassWhereInput {
  return {
    clientVisible: true,
    enrollmentStatus: "OPEN",
    room: { practiceId, active: true },
    event: { practiceId, kind: "CLASS", status: "CONFIRMED", blocksAvailability: true, visibility: "CLIENT_VISIBLE", endsAt: { gt: now } },
    instructor: { practiceMemberships: { some: { practiceId, role: { in: ["OWNER", "THERAPIST"] } } } },
  }
}

export function staffClassScope(userId: string): Prisma.CalendarClassWhereInput {
  return { OR: [
    { event: { practice: { memberships: { some: { userId, role: { in: ["OWNER", "STAFF"] } } } } } },
    { instructorId: userId, event: { practice: { memberships: { some: { userId, role: "THERAPIST" } } } } },
  ] }
}

/** Client-facing time excludes the buffers held by the shared Calendar event. */
export function classAttendanceWindow(calendarClass: {
  serviceBufferBeforeMinutes: number | null
  serviceBufferAfterMinutes: number | null
  event: { startsAt: Date; endsAt: Date }
}) {
  return {
    startsAt: new Date(+calendarClass.event.startsAt + (calendarClass.serviceBufferBeforeMinutes ?? 0) * 60_000),
    endsAt: new Date(+calendarClass.event.endsAt - (calendarClass.serviceBufferAfterMinutes ?? 0) * 60_000),
  }
}

/** Serialize claims on one class while permitting enrollment in other classes. */
export async function lockClassEnrollment(tx: Prisma.TransactionClient, classId: string, practiceId: string) {
  await tx.$queryRaw`
    SELECT c.id FROM "CalendarClass" c
    JOIN "CalendarEvent" e ON e.id = c."eventId"
    WHERE c.id = ${classId} AND e."practiceId" = ${practiceId}
    FOR UPDATE OF c
  `
}

/** Lock the same rows as individual seat claims, always in ID order for a multi-session claim. */
export async function lockCourseEnrollment(tx: Prisma.TransactionClient, seriesId: string, practiceId: string) {
  await tx.$queryRaw`
    SELECT c.id FROM "CalendarClass" c
    JOIN "CalendarEvent" e ON e.id = c."eventId"
    WHERE c."seriesId" = ${seriesId} AND e."practiceId" = ${practiceId}
    ORDER BY c.id
    FOR UPDATE OF c
  `
}

/** An undispatched checkout can lapse locally. A dispatched checkout holds all seats until Stripe settles it. */
export function activeClassGroupHold(now: Date): Prisma.CalendarClassGroupOrderWhereInput {
  return { status: "PENDING", OR: [{ dispatchStartedAt: { not: null } }, { dispatchBy: { gt: now } }] }
}

/** A pending Stripe attempt can only be released by authoritative provider settlement. */
export function activeClassAttendeeHold(now: Date): Prisma.CalendarClassAttendeeShareWhereInput {
  return { OR: [{ holdUntil: { gt: now } }, { attempts: { some: { status: "PENDING" } } }] }
}

export function currentClassAttendeeCommitment(now: Date): Prisma.CalendarClassAttendeeShareWhereInput {
  return { OR: [activeClassAttendeeHold(now), { attempts: { some: { status: "PAID" } } }] }
}

/** The same commitment labels appear on the roster, organizer overview, and payer receipt. */
export function classAttendeeStatus(share: { holdUntil: Date | null; attempts: { status: CalendarClassGroupStatus }[] }, now: Date) {
  if (share.attempts.some(({ status }) => status === "PAID")) return "Paid"
  if ((share.holdUntil && share.holdUntil > now) || share.attempts.some(({ status }) => status === "PENDING")) return "Pending payment"
  return "Expired"
}

/** Call under the class lock before publishing or consuming a public seat commitment. */
export async function countClassSeatCommitments(tx: Prisma.TransactionClient, classId: string) {
  const now = new Date()
  const [enrolled, holds, attendeeHolds] = await Promise.all([
    tx.calendarClassEnrollment.count({ where: { classId } }),
    tx.calendarClassGroupOrder.aggregate({ where: { classId, ...activeClassGroupHold(now) }, _sum: { seatCount: true } }),
    tx.calendarClassAttendeeShare.count({ where: { classId, ...activeClassAttendeeHold(now) } }),
  ])
  return enrolled + (holds._sum.seatCount ?? 0) + attendeeHolds
}

export async function getPublicClasses(practiceId: string, viewerUserId: string, instructorIds: string[]) {
  const now = new Date()
  return prisma.calendarClass.findMany({
    where: { ...publicClassWhere(practiceId, now), instructorId: { in: instructorIds } },
    orderBy: [{ event: { startsAt: "asc" } }, { id: "asc" }],
    select: {
      id: true, instructorId: true, capacity: true, roomResource: true, groupSeatPriceCents: true, attendeePaidEnabled: true,
      seriesPosition: true, waitlistEnabled: true, serviceVariantId: true, serviceCurrency: true,
      series: { select: { id: true, sessionCount: true, courseEnrollmentEnabled: true, courseDropInAllowed: true } },
      serviceBufferBeforeMinutes: true, serviceBufferAfterMinutes: true,
      event: { select: { title: true, startsAt: true, endsAt: true } },
      _count: { select: { enrollments: true, attendeeShares: { where: activeClassAttendeeHold(now) } } },
      attendeeGroups: {
        where: { organizerUserId: viewerUserId, shares: { some: currentClassAttendeeCommitment(now) } },
        select: { id: true },
        orderBy: { createdAt: "desc" },
        take: 1,
      },
      enrollments: { where: { practiceClient: { practiceId, userId: viewerUserId } },
        select: { id: true, courseEnrollment: true, creditRedemption: { select: bookingCreditReceiptSelect } }, take: 1 },
      waitlistEntries: { where: { practiceClient: { practiceId, userId: viewerUserId } }, select: { startsAt: true, endsAt: true }, take: 1 },
      groupOrders: {
        where: { OR: [activeClassGroupHold(now), { purchaserUserId: viewerUserId, status: "PAID" }] },
        select: { id: true, seatCount: true, status: true, purchaserUserId: true },
      },
    },
  })
}

/** Public roster controls apply to an instructor even when enrollment is bound to the class. */
export async function isPublicClassInstructor(tx: Prisma.TransactionClient, practiceId: string, instructorId: string, rosterConfigured: boolean) {
  const policy = await tx.providerBookingPolicy.findUnique({
    where: { practiceId_providerUserId: { practiceId, providerUserId: instructorId } },
    select: { publiclyBookable: true, practitionerSlug: true },
  })
  return isPublicBookingProvider(rosterConfigured, policy ?? undefined)
}
