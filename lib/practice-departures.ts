import { recordBookingCreditCancellation } from "@/lib/practice-payments/booking-credit-cancellation-write"
import { Prisma, type PracticeAppointmentDepartureState, type PracticeAppointmentHandoverKind } from "@prisma/client"
import { departureNoticeTokenId, departureNoticeUnexpired, validDepartureAccessToken } from "./practice-departure-capability"
import { appointmentHandoffState, ownsDepartureNotice, type AppointmentHandoffTerms } from "./practice-departure-policy"
import { lockPractitionerCalendar } from "./practitioner-calendar-lock"
import { releasePractitionerPrepaymentHolds } from "./practice-payments/booking-prepayment-service"
import { FEATURE_KEYS, getUserEntitlementState } from "./membership.js"
import { practiceSchedulingOwner } from "./practice-scheduling-access"
import { endSponsorshipOnDeparture } from "./supporter-sponsorship/renewal"
import { selfPaidLapseEvidence } from "./supporter-sponsorship/lapse-evidence"

type Db = Prisma.TransactionClient
export type DepartureActor = { id: string; email: string | null; emailVerified: boolean }
const liveAppointments = ["REQUESTED", "CONFIRMED"] as const

const independentSelect = {
  id: true,
  name: true,
  publicLocationLabel: true,
} satisfies Prisma.PracticeSelect

/** A destination is usable only while setup and the same practitioner's Owner role are both current. */
async function findIndependentPractice(tx: Db, practitionerId: string, sourcePracticeId: string) {
  return tx.practice.findFirst({
    where: {
      id: { not: sourcePracticeId },
      independentOwnerId: practitionerId,
      bookingPaymentMode: "PAY_AT_APPOINTMENT",
      memberships: { some: {
        userId: practitionerId,
        role: "OWNER",
        user: { profile: { is: { therapistName: { not: null } } } },
      } },
    },
    select: independentSelect,
    orderBy: [{ createdAt: "asc" }, { id: "asc" }],
  })
}

function proposal(original: AppointmentHandoffTerms, destination: Awaited<ReturnType<typeof findIndependentPractice>>) {
  if (!destination || (original.location && !destination.publicLocationLabel)) return null
  return {
    startsAt: original.startsAt,
    endsAt: original.endsAt,
    location: destination.publicLocationLabel,
    merchantPracticeId: destination.id,
    merchantLabel: destination.name,
  }
}

function proposalData(destination: Awaited<ReturnType<typeof findIndependentPractice>>, proposed: AppointmentHandoffTerms | null) {
  return {
    independentPracticeId: destination?.id ?? null,
    proposedStartsAt: proposed?.startsAt ?? null,
    proposedEndsAt: proposed?.endsAt ?? null,
    proposedLocation: proposed?.location ?? null,
    proposedMerchantPracticeId: proposed?.merchantPracticeId ?? null,
    proposedMerchantLabel: proposed?.merchantLabel ?? null,
  }
}

function noticeRelation(state: PracticeAppointmentDepartureState, revision = 1) {
  return { create: { revision, state } }
}

function withLatestNotice(revision: number) {
  return {
    notices: { where: { revision }, select: { id: true }, take: 1 },
  } satisfies Prisma.PracticeAppointmentDepartureSelect
}

export type DepartureMemberOperation = "offer" | "accept" | "reset" | "remove" | "leave"

/** Rejected rechecks abort the transaction so it cannot retain a write fence bump. */
export class RejectedDepartureWrite extends Error {
  constructor(readonly status: string) {
    super(status)
  }
}

/** Serialize future booking ownership and member removal against appointment creation. */
export async function managePracticeDepartureMember(tx: Db, input: {
  practiceId: string
  memberId: string
  actorId: string
  operation: DepartureMemberOperation
  offerVersion?: string
}, now = new Date()) {
  const { practiceId, memberId, actorId, operation } = input
  const memberWhere = { practiceId_userId: { practiceId, userId: memberId } }
  const ownerWhere = { id: practiceId, memberships: { some: { userId: actorId, role: "OWNER" as const } } }
  const getMember = () => tx.practiceMembership.findUnique({ where: memberWhere })
  const getOwnedPractice = () => tx.practice.findFirst({ where: ownerWhere, select: { name: true, publicLocationLabel: true } })
  function canManageMember(member: Awaited<ReturnType<typeof getMember>>) {
    if (!member || member.role === "OWNER") return false
    if (operation === "remove" || operation === "leave") return true
    if (member.role !== "THERAPIST") return false
    return operation !== "accept" || (actorId === memberId && !member.practitionerOwnershipAcceptedAt
      && input.offerVersion === member.practitionerOwnershipOfferedAt?.toISOString() && Boolean(member.practitionerOwnershipOfferedAt))
  }
  if (operation === "leave" ? actorId !== memberId : operation !== "accept" && !await getOwnedPractice()) {
    return { status: "member-denied", noticeIds: [] }
  }
  if (!canManageMember(await getMember())) return { status: "member-unavailable", noticeIds: [] }

  // Public roster changes also lock the practice before its membership/policy rows.
  await lockPractitionerCalendar(tx, [memberId])
  await tx.$queryRaw`SELECT id FROM "Practice" WHERE id = ${practiceId} FOR NO KEY UPDATE`
  const member = await getMember()
  if (!member || !canManageMember(member)) throw new RejectedDepartureWrite("member-unavailable")

  if (operation === "accept") {
    await tx.practiceMembership.update({
      where: { id: member.id },
      data: { practitionerOwnershipAcceptedAt: now },
    })
    return { status: "ownership-accepted", noticeIds: [] }
  }

  const practice = operation === "leave" ? await tx.practice.findUnique({ where: { id: practiceId },
    select: { name: true, publicLocationLabel: true } }) : await getOwnedPractice()
  if (!practice) throw new RejectedDepartureWrite("member-denied")

  if (operation === "offer" || operation === "reset") {
    if (operation === "offer" && member.practitionerOwnershipOfferedAt) {
      throw new RejectedDepartureWrite("ownership-offered")
    }
    await tx.practiceMembership.update({
      where: { id: member.id },
      data: {
        practitionerOwnershipOfferedAt: operation === "offer" ? now : null,
        practitionerOwnershipAcceptedAt: null,
      },
    })
    return { status: operation === "offer" ? "ownership-offered" : "ownership-reset", noticeIds: [] }
  }

  await releasePractitionerPrepaymentHolds(tx, practiceId, memberId)
  await endSponsorshipOnDeparture(tx, practiceId, memberId, now)
  await tx.practiceMembership.delete({ where: { id: member.id } })
  await tx.providerBookingPolicy.updateMany({
    where: { practiceId, providerUserId: memberId },
    data: { publiclyBookable: false },
  })
  // Retain the stable therapist slug and invalidate public availability snapshots.
  await tx.bookingPolicy.updateMany({ where: { practiceId }, data: { updatedAt: now } })

  // A venue proposal alone cannot take the place of a departure. Expire its
  // client capability before the existing practitioner/owner handoff is created.
  await tx.practiceAppointmentDeparture.updateMany({
    where: { handoverKind: "VENUE", state: "AWAITING_CLIENT", appointment: { practiceId, therapistId: memberId } },
    data: { state: "CANCELLED", revision: { increment: 1 } },
  })
  const appointments = await tx.appointment.findMany({
    where: {
      practiceId, therapistId: memberId, status: { in: [...liveAppointments] }, startsAt: { gt: now },
      departures: { none: { state: { notIn: ["RESOLVED", "CANCELLED"] } } },
    },
    select: {
      id: true, startsAt: true, endsAt: true, bookingOwnership: true, bookingLocation: true,
      bookingGroup: { select: { couplesBooking: true, concurrentPackageOptionKey: true } },
      originalMerchantPracticeId: true, originalMerchantLabel: true, originalSquareMerchantId: true, serviceName: true,
      serviceType: { select: { name: true } },
      practiceClient: { select: { userId: true, email: true, displayName: true } },
    },
  })
  const standalone = appointments.filter(({ bookingGroup }) => !linkedCoverageVisit(bookingGroup))
  const couplesCoverageCount = appointments.filter(({ bookingGroup }) => bookingGroup?.couplesBooking).length
  const concurrentPackageCoverageCount = appointments.length - standalone.length - couplesCoverageCount
  const destination = standalone.some(({ bookingOwnership }) => bookingOwnership === "PRACTITIONER")
    ? await findIndependentPractice(tx, memberId, practiceId)
    : null
  const noticeIds: string[] = []
  let checkoutHandoffPendingCount = 0
  // Keep a departed therapist's linked reservation for practice coverage.
  // Standalone departures can transfer attendance and its room independently.
  for (const appointment of standalone) {
    const original = {
      startsAt: appointment.startsAt,
      endsAt: appointment.endsAt,
      // Venue edits may freeze a legacy booking without creating a merchant snapshot.
      location: appointment.bookingLocation ?? (appointment.originalMerchantPracticeId ? null : practice.publicLocationLabel),
      merchantPracticeId: appointment.originalMerchantPracticeId ?? practiceId,
      merchantLabel: appointment.originalMerchantLabel ?? practice.name,
    }
    const target = appointment.bookingOwnership === "PRACTITIONER" ? destination : null
    const proposed = proposal(original, target)
    const proposedState = appointmentHandoffState(appointment.bookingOwnership, original, proposed)
    // Roster access ends immediately. Keep the scheduling transfer pending if the
    // appointment's old collecting business might still receive a payment.
    const paymentPending = proposedState === "TRANSFERRED" && appointment.originalSquareMerchantId
      && await squareCheckoutBlocksHandoff(tx, appointment.id)
    if (paymentPending) checkoutHandoffPendingCount++
    const state = paymentPending ? "PENDING_SETUP" : proposedState
    const { notices } = await tx.practiceAppointmentDeparture.create({
      data: {
        appointmentId: appointment.id,
        practitionerId: memberId,
        state,
        originalStartsAt: original.startsAt,
        originalEndsAt: original.endsAt,
        originalLocation: original.location,
        originalMerchantPracticeId: original.merchantPracticeId,
        originalMerchantLabel: original.merchantLabel,
        ...proposalData(target, proposed),
        clientUserId: appointment.practiceClient.userId,
        clientEmail: appointment.practiceClient.email?.trim().toLowerCase() || null,
        clientName: appointment.practiceClient.displayName,
        serviceName: appointment.serviceName ?? appointment.serviceType.name,
        notices: noticeRelation(state),
      },
      select: withLatestNotice(1),
    })
    noticeIds.push(...notices.map(({ id }) => id))
  }
  await tx.calendarAuditLog.create({
    data: { practiceId, actorUserId: actorId, action: "calendar.practice.member.remove", metadata: { practitionerId: memberId, appointmentCount: appointments.length,
      ...(checkoutHandoffPendingCount > 0 && { checkoutHandoffPendingCount }),
      ...(concurrentPackageCoverageCount > 0 && { concurrentPackageCoverageCount }),
      ...(couplesCoverageCount > 0 && { couplesCoverageCount }) } },
  })
  const removalStatus = concurrentPackageCoverageCount ? "member-removed-package"
    : couplesCoverageCount ? "member-removed-couples" : "member-removed"
  return { status: operation === "leave" ? "member-left" : removalStatus, noticeIds }
}

/** A linked simultaneous visit stays with the practice for coordinated coverage. */
function linkedCoverageVisit(group?: { couplesBooking: boolean; concurrentPackageOptionKey?: string | null } | null) {
  return Boolean(group?.couplesBooking || group?.concurrentPackageOptionKey)
}

const handoffSelect = {
  id: true, practitionerId: true, independentPracticeId: true, state: true, handoverKind: true, clientUserId: true,
  clientEmail: true, clientName: true, serviceName: true, revision: true, clientConfirmedAt: true,
  originalStartsAt: true, originalEndsAt: true, originalLocation: true, originalMerchantLabel: true,
  originalMerchantPracticeId: true,
  proposedStartsAt: true, proposedEndsAt: true, proposedLocation: true, proposedMerchantLabel: true,
  proposedMerchantPracticeId: true,
  appointment: { select: {
    id: true, eventId: true, practiceId: true, therapistId: true, bookingOwnership: true, status: true,
    startsAt: true, endsAt: true, bookingLocation: true, fixedLocationId: true, bookingGroupId: true,
    bookingGroup: { select: { couplesBooking: true, concurrentPackageOptionKey: true,
      prepayment: { select: { state: true } },
      creditRedemption: { select: { cancellationPolicy: true, credit: { select: { purchaserUserId: true } } } } } },
    originalMerchantPracticeId: true, originalSquareMerchantId: true,
    practice: { select: { name: true, timezone: true, publicLocationLabel: true } },
    serviceTypeId: true,
    serviceItems: { select: { serviceTypeId: true } },
    event: { select: { ownerUserId: true, status: true, startsAt: true, endsAt: true,
      resourceBookings: { select: { resourceId: true, startsAt: true, endsAt: true } } } },
  } },
  notices: {
    select: { id: true, revision: true, createdAt: true, emailAttemptedAt: true, emailDeliveredAt: true },
    orderBy: { revision: "desc" },
    take: 1,
  },
} satisfies Prisma.PracticeAppointmentDepartureSelect

type Handoff = Prisma.PracticeAppointmentDepartureGetPayload<{ select: typeof handoffSelect }>

function originalTerms(handoff: Handoff): AppointmentHandoffTerms {
  return {
    startsAt: handoff.originalStartsAt, endsAt: handoff.originalEndsAt, location: handoff.originalLocation,
    merchantPracticeId: handoff.originalMerchantPracticeId, merchantLabel: handoff.originalMerchantLabel,
  }
}

function proposedTerms(handoff: Handoff): AppointmentHandoffTerms | null {
  if (!handoff.proposedStartsAt || !handoff.proposedEndsAt) return null
  return {
    startsAt: handoff.proposedStartsAt, endsAt: handoff.proposedEndsAt, location: handoff.proposedLocation,
    merchantPracticeId: handoff.proposedMerchantPracticeId, merchantLabel: handoff.proposedMerchantLabel,
  }
}

/** Pages receive operational appointment details and capabilities, with no underlying appointment payload. */
function displayHandoff(handoff: Handoff, role: "owner" | "practitioner" | "client") {
  return {
    id: handoff.id,
    revision: handoff.revision,
    state: handoff.state,
    kind: handoff.handoverKind,
    role,
    appointmentStatus: handoff.appointment.status,
    independentPracticeId: role === "practitioner" ? handoff.independentPracticeId : null,
    sourceName: handoff.appointment.practice.name,
    timeZone: handoff.appointment.practice.timezone,
    serviceName: handoff.serviceName,
    clientName: role === "client" ? null : handoff.clientName,
    original: originalTerms(handoff),
    proposed: proposedTerms(handoff),
    notice: role === "client" ? null : {
      account: Boolean(handoff.clientUserId),
      hasEmail: Boolean(handoff.clientEmail),
      attempted: Boolean(handoff.notices[0]?.emailAttemptedAt),
      delivered: Boolean(handoff.notices[0]?.emailDeliveredAt),
      unexpired: Boolean(handoff.notices[0] && departureNoticeUnexpired(handoff.notices[0].createdAt, new Date())),
    },
  }
}

/** Scopes all lists to an active owner, the assigned departing practitioner, or the original client. */
export async function listPracticeAppointmentHandoffs(tx: Db, actor: DepartureActor, practiceId?: string) {
  const isOwner = practiceId && await tx.practiceMembership.findFirst({
    where: { practiceId, userId: actor.id, role: "OWNER" },
    select: { id: true },
  })
  const [owners, practitioners, clients] = await Promise.all([
    isOwner ? tx.practiceAppointmentDeparture.findMany({
      where: { appointment: { practiceId }, OR: [
        { handoverKind: { not: null } },
        { state: { in: ["OWNER_RESOLUTION", "RESOLVED", "CANCELLED"] }, appointment: { bookingOwnership: "PRACTICE" } },
      ] },
      select: handoffSelect, orderBy: { originalStartsAt: "asc" },
    }) : [],
    tx.practiceAppointmentDeparture.findMany({
      where: {
        practitionerId: actor.id,
        OR: [{ handoverKind: "LAPSE" }, { handoverKind: null, appointment: { bookingOwnership: "PRACTITIONER" } }],
        appointment: { therapistId: actor.id },
        ...(practiceId ? {
          independentPracticeId: practiceId,
          independentPractice: { independentOwnerId: actor.id, memberships: { some: { userId: actor.id, role: "OWNER" } } },
        } : {}),
      },
      select: handoffSelect, orderBy: { originalStartsAt: "asc" },
    }),
    tx.practiceAppointmentDeparture.findMany({
      where: { OR: [
        { clientUserId: actor.id },
        ...(actor.emailVerified && actor.email ? [{ clientUserId: null, clientEmail: actor.email.trim().toLowerCase() }] : []),
      ] },
      select: handoffSelect, orderBy: { originalStartsAt: "asc" },
    }),
  ])
  return [
    ...owners.filter((row) => !linkedCoverageVisit(row.appointment.bookingGroup)).map((row) => displayHandoff(row, "owner")),
    ...practitioners.filter((row) => !linkedCoverageVisit(row.appointment.bookingGroup)).map((row) => displayHandoff(row, "practitioner")),
    ...clients.filter((row) => !linkedCoverageVisit(row.appointment.bookingGroup)).map((row) => displayHandoff(row, "client")),
  ]
}

async function verifiedGuestNotice(tx: Db, token: string, secret: string, now: Date) {
  const id = departureNoticeTokenId(token)
  if (!id || !secret) return null
  const notice = await tx.practiceAppointmentDepartureNotice.findUnique({
    where: { id }, include: { departure: { select: handoffSelect } },
  })
  return notice && !linkedCoverageVisit(notice.departure.appointment.bookingGroup) && !notice.departure.clientUserId && validDepartureAccessToken(token, notice, secret, now) ? notice : null
}

/** A consumed capability shows only its own confirmation, even after the appointment advances. */
export async function readGuestDepartureNotice(tx: Db, token: string, secret: string, now = new Date()) {
  const notice = await verifiedGuestNotice(tx, token, secret, now)
  if (!notice) return null
  if (notice.guestConfirmedAt) {
    const { departure } = notice
    const accepted = proposedTerms(departure)
    if (!accepted) return null
    // Once transferred, these fields are frozen. Later status changes only annotate the receipt.
    const { startsAt, endsAt, location, merchantLabel } = accepted
    return {
      kind: "confirmation" as const,
      cancelled: departure.appointment.status === "CANCELLED",
      terms: { startsAt, endsAt, location, merchantLabel },
    }
  }
  return notice.departure.revision === notice.revision
    ? { kind: "notice" as const, handoff: displayHandoff(notice.departure, "client") }
    : null
}

type UpdateOperation = "claim" | "refresh" | "confirm" | "approve" | "decline" | "cancel" | "reassign" | "retry-notice" | "revoke-proposal"
type ReassignmentCheck = (tx: Db, handoff: Handoff, therapistId: string) => Promise<void>

type HandoffUpdate = {
  id: string
  revision: number
  operation: UpdateOperation
  actor: DepartureActor | null
  practiceId?: string
  guestToken?: string
  guestSecret?: string
  therapistId?: string
  checkReassignment?: ReassignmentCheck
  checkTransferredApproval?: (tx: Db, handoff: Handoff) => Promise<void>
}

async function isSourceOwner(tx: Db, handoff: Handoff, actorId: string) {
  return Boolean(await tx.practiceMembership.findFirst({
    where: { practiceId: handoff.appointment.practiceId, userId: actorId, role: "OWNER" },
    select: { id: true },
  }))
}

function isAssignedPractitioner(handoff: Handoff, actorId?: string) {
  return (handoff.appointment.bookingOwnership === "PRACTITIONER" || handoff.handoverKind === "LAPSE")
    && actorId === handoff.practitionerId && actorId === handoff.appointment.therapistId
}

/** Resolve current authority before acquiring any write-producing lock and again under it. */
async function handoffAuthority(tx: Db, handoff: Handoff, input: HandoffUpdate, now: Date) {
  const { operation, actor, therapistId } = input
  if (linkedCoverageVisit(handoff.appointment.bookingGroup) || handoff.revision !== input.revision) return null
  const assigned = isAssignedPractitioner(handoff, actor?.id)
  if (operation === "retry-notice") {
    const sourceQueue = (handoff.appointment.bookingOwnership === "PRACTICE" || handoff.handoverKind != null)
      && input.practiceId === handoff.appointment.practiceId && actor && await isSourceOwner(tx, handoff, actor.id)
    const notice = handoff.notices[0]
    return (sourceQueue || assigned) && handoff.clientEmail && notice?.revision === handoff.revision
      && !notice.emailAttemptedAt && !notice.emailDeliveredAt && departureNoticeUnexpired(notice.createdAt, now)
      ? { kind: "retry" as const, noticeId: notice.id } : null
  }
  if (operation === "revoke-proposal" && handoff.handoverKind && handoff.state === "AWAITING_CLIENT"
    && actor && input.practiceId === handoff.appointment.practiceId
    && (await isSourceOwner(tx, handoff, actor.id) || (handoff.handoverKind === "LAPSE" && assigned
      && handoff.appointment.bookingOwnership === "PRACTITIONER"))) return { kind: "revoke-proposal" as const }
  if (handoff.originalStartsAt <= now || !liveAppointments.some((status) => status === handoff.appointment.status)) return null
  if (assigned && handoff.handoverKind == null && (operation === "claim" && handoff.state === "PENDING_SETUP"
    || operation === "refresh" && handoff.state === "AWAITING_CLIENT")) return { kind: "practitioner" as const }
  if (operation === "confirm" && handoff.state === "AWAITING_CLIENT") {
    if (input.guestToken && input.guestSecret) {
      const notice = await verifiedGuestNotice(tx, input.guestToken, input.guestSecret, now)
      return notice && !notice.guestConfirmedAt && notice.revision === handoff.revision && notice.departure.id === handoff.id
        ? { kind: "guest" as const, noticeId: notice.id } : null
    }
    return actor && ownsDepartureNotice(handoff, actor) ? { kind: "client" as const } : null
  }
  if (handoff.state === "TRANSFERRED" && actor && assigned && input.practiceId && input.practiceId === handoff.independentPracticeId
    && input.practiceId !== handoff.appointment.practiceId && handoff.appointment.event.status === handoff.appointment.status
    && ((operation === "approve" || operation === "decline") && handoff.appointment.status === "REQUESTED"
      || operation === "cancel" && handoff.appointment.status === "CONFIRMED")) {
    const destination = await tx.practice.findFirst({
      where: { id: input.practiceId, independentOwnerId: actor.id, memberships: { some: { userId: actor.id, role: "OWNER" } } },
      select: { id: true },
    })
    return destination ? { kind: "destination" as const } : null
  }
  if (handoff.state === "OWNER_RESOLUTION" && handoff.appointment.bookingOwnership === "PRACTICE" && actor
    && (operation === "cancel" || operation === "reassign") && await isSourceOwner(tx, handoff, actor.id)) {
    if (operation === "cancel") return { kind: "owner" as const }
    const target = therapistId && input.checkReassignment && await tx.practiceMembership.findFirst({
      where: { practiceId: handoff.appointment.practiceId, userId: therapistId, role: { in: ["OWNER", "THERAPIST"] } },
      select: { id: true },
    })
    return target && therapistId ? { kind: "reassign" as const, therapistId } : null
  }
  return null
}

/** The source practice lock serializes this with the checkout claim, even when collection is paused. */
async function squareCheckoutBlocksHandoff(tx: Db, appointmentId: string) {
  await tx.$queryRaw`SELECT id FROM "Appointment" WHERE id = ${appointmentId} FOR UPDATE`
  return Boolean(await tx.appointmentSquarePayment.findFirst({
    where: { appointmentId, dispatchStartedAt: { not: null }, paidAt: null, orderCanceledAt: null }, select: { id: true },
  }))
}

async function assertSquareCheckoutAllowsHandoff(tx: Db, appointmentId: string) {
  if (await squareCheckoutBlocksHandoff(tx, appointmentId)) throw new RejectedDepartureWrite("handoff-square-payment-pending")
}

/** Under the source Practice lock, fence dispatched Checkout and void any unclaimed preparation. */
async function assertCheckoutAllowsHandoff(tx: Db, appointmentId: string) {
  await tx.$queryRaw`SELECT id FROM "Appointment" WHERE id = ${appointmentId} FOR UPDATE`
  // Check installation inside the transaction without invoking a missing relation.
  // Issued attempts still matter when the payment creation flag is off.
  const [catalog] = await tx.$queryRaw<{ installed: boolean; claimsInstalled: boolean }[]>`
    SELECT to_regclass('"AppointmentStripeCheckoutAttempt"') IS NOT NULL AS installed,
      EXISTS (
        SELECT 1 FROM pg_attribute
        WHERE attrelid = to_regclass('"AppointmentStripeCheckoutAttempt"')
          AND attname = 'dispatchStartedAt' AND NOT attisdropped
      ) AS "claimsInstalled"
  `
  if (!catalog?.installed) return
  const [checkout] = await tx.$queryRaw<{ active: boolean }[]>`
    SELECT EXISTS (
      SELECT 1 FROM "AppointmentStripeCheckoutAttempt" AS attempt
      WHERE "appointmentId" = ${appointmentId} AND (
        state = 'PENDING'
        OR (state = 'RESERVED' AND (
          NOT ${catalog.claimsInstalled} OR to_jsonb(attempt)->>'dispatchStartedAt' IS NOT NULL
        ))
      )
    ) AS active
  `
  if (checkout?.active) throw new RejectedDepartureWrite("handoff-payment-pending")
  if (catalog.claimsInstalled) {
    await tx.appointmentStripeCheckoutAttempt.updateMany({
      where: { appointmentId, state: "RESERVED", dispatchStartedAt: null },
      data: { state: "VOIDED" },
    })
  }
}

/** Applies only the displayed revision, after rechecking both authority and destination. */
export async function updatePracticeAppointmentHandoff(tx: Db, input: HandoffUpdate, now = new Date()): Promise<{
  status: string
  noticeIds: string[]
  calendarEventId?: string
  previousCalendarOwnerId?: string
}> {
  const getHandoff = () => tx.practiceAppointmentDeparture.findUnique({ where: { id: input.id }, select: handoffSelect })
  const snapshot = await getHandoff()
  const initialAuthority = snapshot && await handoffAuthority(tx, snapshot, input, now)
  if (!snapshot || !initialAuthority) return { status: "handoff-unavailable", noticeIds: [] }
  if (initialAuthority.kind === "retry") return { status: "notice-retry", noticeIds: [initialAuthority.noticeId] }

  await lockPractitionerCalendar(tx, [snapshot.practitionerId, ...(initialAuthority.kind === "reassign" ? [initialAuthority.therapistId] : [])])
  // Match roster removal's practitioner → practice order. Event locks also cover source history changes.
  const practiceIds = new Set([snapshot.appointment.practiceId, snapshot.independentPracticeId, snapshot.appointment.originalMerchantPracticeId])
  for (const practiceId of [...practiceIds].filter((id): id is string => Boolean(id)).sort()) {
    await tx.$queryRaw`SELECT id FROM "Practice" WHERE id = ${practiceId} FOR NO KEY UPDATE`
  }
  if (input.operation === "approve" || input.operation === "decline" || input.operation === "cancel"
    || input.operation === "reassign" || snapshot.handoverKind) {
    await tx.$queryRaw`SELECT id FROM "CalendarEvent" WHERE id = ${snapshot.appointment.eventId} FOR UPDATE`
  }
  const handoff = await getHandoff()
  const authority = handoff && await handoffAuthority(tx, handoff, input, now)
  if (!handoff || !authority || handoff.practitionerId !== snapshot.practitionerId
    || handoff.independentPracticeId !== snapshot.independentPracticeId
    || handoff.appointment.originalMerchantPracticeId !== snapshot.appointment.originalMerchantPracticeId) throw new RejectedDepartureWrite("handoff-unavailable")

  let state: PracticeAppointmentDepartureState
  let data: Prisma.PracticeAppointmentDepartureUpdateInput = {}
  let status: string | undefined
  let calendarEventId: string | undefined
  let previousCalendarOwnerId: string | null | undefined
  if (authority.kind === "practitioner") {
    const destination = await findIndependentPractice(tx, handoff.practitionerId, handoff.appointment.practiceId)
    const proposed = proposal(originalTerms(handoff), destination)
    if (!proposed && input.operation === "claim") throw new RejectedDepartureWrite("handoff-needs-setup")
    const displayed = proposedTerms(handoff)
    if (input.operation === "refresh" && displayed && appointmentHandoffState("PRACTITIONER", displayed, proposed) === "TRANSFERRED") {
      throw new RejectedDepartureWrite("handoff-terms-current")
    }
    state = appointmentHandoffState("PRACTITIONER", originalTerms(handoff), proposed)
    if (state === "TRANSFERRED" && handoff.appointment.originalSquareMerchantId) {
      await assertSquareCheckoutAllowsHandoff(tx, handoff.appointment.id)
    }
    const { independentPracticeId, ...terms } = proposalData(destination, proposed)
    data = { ...terms, independentPractice: independentPracticeId ? { connect: { id: independentPracticeId } } : { disconnect: true } }
  } else if (authority.kind === "guest" || authority.kind === "client") {
    const displayed = proposedTerms(handoff)
    const venueChange = handoff.handoverKind === "VENUE"
    const destination = venueChange ? null : await findIndependentPractice(tx, handoff.practitionerId, handoff.appointment.practiceId)
    const current = venueChange
      ? { ...originalTerms(handoff), location: handoff.appointment.practice.publicLocationLabel }
      : proposal(originalTerms(handoff), destination)
    if (!displayed || (!venueChange && (!destination || destination.id !== handoff.independentPracticeId))
      || (handoff.handoverKind && (handoff.appointment.startsAt.getTime() !== displayed.startsAt.getTime()
        || handoff.appointment.endsAt.getTime() !== displayed.endsAt.getTime()
        || (venueChange && handoff.appointment.bookingLocation !== handoff.originalLocation)))
      || appointmentHandoffState("PRACTITIONER", displayed, current) !== "TRANSFERRED") {
      throw new RejectedDepartureWrite("handoff-terms-stale")
    }
    const paymentHold = handoff.appointment.bookingGroup?.prepayment
    if (handoff.handoverKind && paymentHold && paymentHold.state !== "CONFIRMED") {
      throw new RejectedDepartureWrite("handoff-unavailable")
    }
    if (handoff.handoverKind === "LAPSE" && !await hasUnresolvedAppointmentLapse(tx, handoff.appointment, now)) {
      throw new RejectedDepartureWrite("handoff-unavailable")
    }
    if (venueChange) {
      // Preserve the earlier venue on this notice and apply only the client's accepted venue.
      await tx.appointment.update({ where: { id: handoff.appointment.id }, data: { bookingLocation: displayed.location } })
      state = "RESOLVED"
      status = "venue-confirmed"
    } else {
      if (displayed.merchantPracticeId !== handoff.originalMerchantPracticeId
        || displayed.merchantLabel !== handoff.originalMerchantLabel) {
        await assertCheckoutAllowsHandoff(tx, handoff.appointment.id)
      }
      if (handoff.appointment.originalSquareMerchantId) await assertSquareCheckoutAllowsHandoff(tx, handoff.appointment.id)
      state = "TRANSFERRED"
    }
    data = { clientConfirmedAt: now }
    if (authority.kind === "guest") {
      await tx.practiceAppointmentDepartureNotice.update({ where: { id: authority.noticeId }, data: { guestConfirmedAt: now } })
    }
  } else if (authority.kind === "destination") {
    if (input.operation === "approve") {
      await input.checkTransferredApproval?.(tx, handoff)
      await tx.calendarEvent.update({ where: { id: handoff.appointment.eventId }, data: { status: "CONFIRMED" } })
      await tx.appointment.update({ where: { id: handoff.appointment.id }, data: { status: "CONFIRMED" } })
      state = "TRANSFERRED"
      status = "appointment-approved"
    } else {
      await assertCheckoutAllowsHandoff(tx, handoff.appointment.id)
      if (handoff.appointment.originalSquareMerchantId) await assertSquareCheckoutAllowsHandoff(tx, handoff.appointment.id)
      await tx.calendarEvent.update({ where: { id: handoff.appointment.eventId }, data: { status: "CANCELLED" } })
      await tx.appointment.update({ where: { id: handoff.appointment.id }, data: { status: "CANCELLED" } })
      calendarEventId = handoff.appointment.eventId
      state = "CANCELLED"
      status = input.operation === "decline" ? "appointment-declined" : undefined
    }
  } else if (authority.kind === "reassign" && input.checkReassignment) {
    const { therapistId } = authority
    const { serviceTypeId, serviceItems, practiceId } = handoff.appointment
    // Evaluate the current allowlist for each surviving service. A retired variant or
    // removed add-on link does not undo the service and duration snapshots.
    const serviceIds = [...new Set([serviceTypeId, ...serviceItems.flatMap((item) => item.serviceTypeId ?? [])])].sort()
    for (const serviceId of serviceIds) {
      await tx.$queryRaw`SELECT id FROM "ServiceType" WHERE id = ${serviceId} AND "practiceId" = ${practiceId} FOR SHARE`
    }
    const blockedService = await tx.serviceType.findFirst({
      where: { id: { in: serviceIds }, practiceId, NOT: { OR: [
        { eligibleProviderIds: { isEmpty: true } }, { eligibleProviderIds: { has: therapistId } },
      ] } },
      select: { id: true },
    })
    if (blockedService) throw new RejectedDepartureWrite("reassignment-unavailable")
    await input.checkReassignment(tx, handoff, therapistId)
    await tx.calendarEvent.update({ where: { id: handoff.appointment.eventId }, data: { ownerUserId: therapistId } })
    await tx.appointment.update({ where: { id: handoff.appointment.id }, data: { therapistId } })
    calendarEventId = handoff.appointment.eventId
    previousCalendarOwnerId = handoff.appointment.event.ownerUserId
    state = "RESOLVED"
  } else if (authority.kind === "revoke-proposal") {
    const { practiceId, therapistId, bookingOwnership } = handoff.appointment
    const stillOnRoster = bookingOwnership !== "PRACTICE" || await tx.practiceMembership.findFirst({
      where: { practiceId, userId: therapistId, role: { in: ["OWNER", "THERAPIST"] } }, select: { id: true },
    })
    // If the proposal replaced a departing member's owner-resolution item,
    // send it back to the practice's queue for reassignment or cancellation.
    state = stillOnRoster ? "CANCELLED" : "OWNER_RESOLUTION"
    if (state === "OWNER_RESOLUTION") {
      data = { handoverKind: null, independentPractice: { disconnect: true }, proposedStartsAt: null,
        proposedEndsAt: null, proposedLocation: null, proposedMerchantLabel: null, proposedMerchantPracticeId: null }
    }
    status = "proposal-withdrawn"
  } else if (authority.kind === "owner") {
    await assertCheckoutAllowsHandoff(tx, handoff.appointment.id)
    if (handoff.appointment.originalSquareMerchantId) await assertSquareCheckoutAllowsHandoff(tx, handoff.appointment.id)
    await tx.calendarEvent.update({ where: { id: handoff.appointment.eventId }, data: { status: "CANCELLED" } })
    await tx.appointment.update({ where: { id: handoff.appointment.id }, data: { status: "CANCELLED" } })
    calendarEventId = handoff.appointment.eventId
    state = "CANCELLED"
  } else {
    throw new RejectedDepartureWrite("handoff-unavailable")
  }

  // A transferred provider can end the visit but the source booking owns the credit.
  const appointment = handoff.appointment
  const redemption = appointment.bookingGroup?.creditRedemption
  if (state === "CANCELLED" && calendarEventId && redemption?.cancellationPolicy) {
    await recordBookingCreditCancellation(tx, {
      practiceId: appointment.practiceId, purchaserUserId: redemption.credit.purchaserUserId, startsAt: appointment.startsAt,
      recordedAt: now, commitment: { appointmentId: appointment.id, bookingGroupId: appointment.bookingGroupId }, reason: "cancel",
    })
  }

  const revision = handoff.revision + 1
  const { notices } = await tx.practiceAppointmentDeparture.update({
    where: { id: handoff.id },
    data: { ...data, state, revision, notices: noticeRelation(state, revision) },
    select: withLatestNotice(revision),
  })
  if ((handoff.state !== "TRANSFERRED" && state === "TRANSFERRED") || state === "CANCELLED") {
    // The departed provider no longer contributes to the source practice's cache signature.
    await tx.bookingPolicy.updateMany({ where: { practiceId: handoff.appointment.practiceId }, data: { updatedAt: now } })
  }
  return {
    status: status ?? state,
    noticeIds: notices.map(({ id }) => id),
    calendarEventId,
    ...(previousCalendarOwnerId ? { previousCalendarOwnerId } : {}),
  }
}

/** Evaluate previously verified coverage from either funding source against the current feature state. */
async function unresolvedPractitionerLapses(tx: Db, scope: Prisma.UserWhereInput, now: Date) {
  const candidates = await tx.user.findMany({
    where: { AND: [scope, { OR: [
      { supporterSponsorships: { some: { accessEndedAt: { lte: now } } } },
      { membershipSubscriptions: { some: selfPaidLapseEvidence(now) } },
    ] }] },
    select: { id: true },
  })
  const snapshots = await Promise.all(candidates.map(async ({ id }) =>
    (await getUserEntitlementState(tx, id, now)).hasFeature(FEATURE_KEYS.calendarClientScheduling) ? [] : [id],
  ))
  return new Set(snapshots.flat())
}

/** A lapse may disable the assigned therapist's account or the workspace's shared bookings. */
async function hasUnresolvedAppointmentLapse(tx: Db, appointment: { practiceId: string; therapistId: string }, now: Date) {
  const qualifyingOwner = await practiceSchedulingOwner(tx, appointment.practiceId)
  const ids = qualifyingOwner ? [appointment.therapistId, qualifyingOwner] : [appointment.therapistId]
  return (await unresolvedPractitionerLapses(tx, { id: { in: ids } }, now)).size > 0
}

const laterAppointmentSelect = {
  id: true, eventId: true, practiceId: true, therapistId: true, bookingOwnership: true, startsAt: true, endsAt: true, bookingLocation: true,
  originalMerchantPracticeId: true, originalMerchantLabel: true, serviceName: true,
  serviceType: { select: { name: true } },
  practiceClient: { select: { userId: true, email: true, displayName: true } },
  practice: { select: { name: true, publicLocationLabel: true } },
  departures: { where: { state: "OWNER_RESOLUTION" }, select: { id: true, revision: true }, take: 1 },
} satisfies Prisma.AppointmentSelect

function upcomingForHandover(practiceId: string, now: Date, kind?: PracticeAppointmentHandoverKind) {
  return {
    practiceId, startsAt: { gt: now }, status: { in: [...liveAppointments] },
    ...(kind === "VENUE" ? { fixedLocationId: null, mobileVisitAddress: { equals: Prisma.DbNull } } : {}),
    OR: [{ bookingGroupId: null }, { bookingGroup: { couplesBooking: false, concurrentPackageOptionKey: null, prepayment: { is: null } } },
      { bookingGroup: { couplesBooking: false, concurrentPackageOptionKey: null, prepayment: { state: "CONFIRMED" } } }],
    departures: { none: { state: { notIn: kind === "VENUE" ? ["RESOLVED", "CANCELLED"] : ["OWNER_RESOLUTION", "RESOLVED", "CANCELLED"] } } },
  } satisfies Prisma.AppointmentWhereInput
}

/** Find reviewable appointments without exposing provider or billing records in the Owner's queue. */
export async function listPracticeAppointmentChanges(tx: Db, practiceId: string, actorId: string, now = new Date()) {
  const practice = await tx.practice.findFirst({
    where: { id: practiceId, memberships: { some: { userId: actorId } } },
    select: { publicLocationLabel: true, timezone: true, memberships: { where: { userId: actorId }, select: { role: true } } },
  })
  if (!practice) return []
  const isOwner = practice.memberships[0]?.role === "OWNER"
  const visible = {
    ...upcomingForHandover(practiceId, now),
    ...(isOwner ? {} : { therapistId: actorId, bookingOwnership: "PRACTITIONER" as const }),
  }
  const qualifyingOwner = await practiceSchedulingOwner(tx, practiceId)
  const unresolved = await unresolvedPractitionerLapses(tx, { OR: [
    { appointmentsAsTherapist: { some: visible } },
    ...(qualifyingOwner ? [{ id: qualifyingOwner }] : []),
  ] }, now)
  const sharedLapse = Boolean(qualifyingOwner && unresolved.has(qualifyingOwner))
  const venueLabel = isOwner ? practice.publicLocationLabel : null
  const eligible: Prisma.AppointmentWhereInput[] = []
  if (venueLabel) eligible.push({
    AND: [
      upcomingForHandover(practiceId, now, "VENUE"),
      { OR: [{ bookingLocation: { not: venueLabel } }, { bookingLocation: null }] },
    ],
  })
  if (sharedLapse || unresolved.size) eligible.push({
    ...(sharedLapse ? {} : { therapistId: { in: [...unresolved] } }),
  })
  // Apply the eligibility predicates before the display cap so unrelated bookings cannot hide a later action.
  if (!eligible.length) return []
  const appointments = await tx.appointment.findMany({
    where: { AND: [visible, { OR: eligible }] },
    select: { id: true, therapistId: true, startsAt: true, bookingLocation: true, fixedLocationId: true, mobileVisitAddress: true,
      departures: { where: { state: "OWNER_RESOLUTION" }, select: { id: true }, take: 1 },
      serviceName: true, serviceType: { select: { name: true } },
      practiceClient: { select: { displayName: true } } },
    orderBy: [{ startsAt: "asc" }, { id: "asc" }], take: 100,
  })
  return appointments.map((row) => {
    const venue = !row.fixedLocationId && !row.mobileVisitAddress && !row.departures.length && venueLabel !== row.bookingLocation ? venueLabel : null
    const canTransfer = sharedLapse || unresolved.has(row.therapistId)
    return { id: row.id, startsAt: row.startsAt.toISOString(), timezone: practice.timezone, venue, canTransfer,
      serviceName: row.serviceName ?? row.serviceType.name, clientName: row.practiceClient.displayName }
  })
}

/** Make a revision-bound, source-Owner-approved proposal using the original booking and current destination. */
export async function proposePracticeAppointmentChange(tx: Db, input: {
  practiceId: string; actorId: string; appointmentId: string; kind: PracticeAppointmentHandoverKind; expectedVenue?: string; expectedStartsAt?: string
}, now = new Date()) {
  const { practiceId, actorId, appointmentId, kind } = input
  const owned = () => tx.practiceMembership.findFirst({
    where: { practiceId, userId: actorId, role: "OWNER" }, select: { id: true },
  })
  const appointment = () => tx.appointment.findFirst({
    where: { id: appointmentId, ...upcomingForHandover(practiceId, now, kind) },
    select: laterAppointmentSelect,
  })
  const rejected = { status: "handoff-unavailable", noticeIds: [] }
  const snapshot = await appointment()
  const selfHandoff = (row: NonNullable<typeof snapshot>) => kind === "LAPSE"
    && row.bookingOwnership === "PRACTITIONER" && row.therapistId === actorId
  if (!snapshot || (!selfHandoff(snapshot) && !await owned())) return rejected

  await lockPractitionerCalendar(tx, [snapshot.therapistId])
  const destination = kind === "LAPSE" ? await findIndependentPractice(tx, snapshot.therapistId, practiceId) : null
  for (const id of [practiceId, ...(destination ? [destination.id] : [])].sort()) {
    await tx.$queryRaw`SELECT id FROM "Practice" WHERE id = ${id} FOR NO KEY UPDATE`
  }
  await tx.$queryRaw`SELECT id FROM "CalendarEvent" WHERE id = ${snapshot.eventId} FOR UPDATE`
  const booking = await appointment()
  if (!booking || booking.therapistId !== snapshot.therapistId || (!selfHandoff(booking) && !await owned())
    || (input.expectedStartsAt && booking.startsAt.toISOString() !== input.expectedStartsAt)) {
    throw new RejectedDepartureWrite("handoff-unavailable")
  }

  const original: AppointmentHandoffTerms = {
    startsAt: booking.startsAt, endsAt: booking.endsAt, location: booking.bookingLocation,
    merchantPracticeId: booking.originalMerchantPracticeId ?? practiceId,
    merchantLabel: booking.originalMerchantLabel ?? booking.practice.name,
  }
  const currentVenue = booking.practice.publicLocationLabel
  if (kind === "VENUE" && (!currentVenue || currentVenue !== input.expectedVenue || currentVenue === original.location)) {
    throw new RejectedDepartureWrite("handoff-terms-stale")
  }
  let currentDestination: typeof destination = null
  if (kind === "LAPSE") {
    if (!await hasUnresolvedAppointmentLapse(tx, booking, now)) throw new RejectedDepartureWrite("handoff-unavailable")
    currentDestination = await findIndependentPractice(tx, booking.therapistId, practiceId)
    if (!destination || !currentDestination || currentDestination.id !== destination.id) throw new RejectedDepartureWrite("handoff-needs-setup")
  }
  const terms = kind === "VENUE" ? { ...original, location: currentVenue } : proposal(original, currentDestination)
  if (!terms) throw new RejectedDepartureWrite("handoff-needs-setup")
  if (!booking.practiceClient.userId && !booking.practiceClient.email) throw new RejectedDepartureWrite("handoff-client-unavailable")

  // Practice-owned moves always require client consent. Practitioner-owned moves
  // only bypass that step when all previously accepted terms carry forward.
  const state: PracticeAppointmentDepartureState = kind === "VENUE" ? "AWAITING_CLIENT" : appointmentHandoffState(booking.bookingOwnership, original, terms, "LAPSE")
  if (state === "TRANSFERRED") {
    await assertCheckoutAllowsHandoff(tx, booking.id)
    await assertSquareCheckoutAllowsHandoff(tx, booking.id)
  }
  const prior = booking.departures[0]
  const revision = prior ? prior.revision + 1 : 1
  const data = {
    appointmentId: booking.id, practitionerId: booking.therapistId, state, handoverKind: kind,
    originalStartsAt: original.startsAt, originalEndsAt: original.endsAt, originalLocation: original.location,
    originalMerchantPracticeId: original.merchantPracticeId, originalMerchantLabel: original.merchantLabel,
    ...proposalData(currentDestination, terms),
    clientUserId: booking.practiceClient.userId, clientEmail: booking.practiceClient.email?.trim().toLowerCase() || null,
    clientName: booking.practiceClient.displayName, serviceName: booking.serviceName ?? booking.serviceType.name,
    revision, notices: noticeRelation(state, revision),
  }
  const select = withLatestNotice(revision)
  const { notices } = prior
    ? await tx.practiceAppointmentDeparture.update({ where: { id: prior.id }, data, select })
    : await tx.practiceAppointmentDeparture.create({ data, select })
  if (state === "TRANSFERRED") await tx.bookingPolicy.updateMany({ where: { practiceId }, data: { updatedAt: now } })
  return { status: state, noticeIds: notices.map(({ id }) => id) }
}
