import type { PracticeAppointmentDepartureState, Prisma } from "@prisma/client"
import { departureNoticeTokenId, departureNoticeUnexpired, validDepartureAccessToken } from "./practice-departure-capability"
import { appointmentHandoffState, ownsDepartureNotice, type AppointmentHandoffTerms } from "./practice-departure-policy"
import { lockPractitionerCalendar } from "./practitioner-calendar-lock"
import { releasePractitionerPrepaymentHolds } from "./practice-payments/booking-prepayment-service"
import { endSponsorshipOnDeparture } from "./supporter-sponsorship/renewal"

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

  const appointments = await tx.appointment.findMany({
    where: {
      practiceId, therapistId: memberId, status: { in: [...liveAppointments] }, startsAt: { gt: now },
      departures: { none: { state: { notIn: ["RESOLVED", "CANCELLED"] } } },
    },
    select: {
      id: true, startsAt: true, endsAt: true, bookingOwnership: true, bookingLocation: true,
      originalMerchantPracticeId: true, originalMerchantLabel: true, originalSquareMerchantId: true, serviceName: true,
      serviceType: { select: { name: true } },
      practiceClient: { select: { userId: true, email: true, displayName: true } },
    },
  })
  const destination = appointments.some(({ bookingOwnership }) => bookingOwnership === "PRACTITIONER")
    ? await findIndependentPractice(tx, memberId, practiceId)
    : null
  const noticeIds: string[] = []
  let checkoutHandoffPendingCount = 0
  for (const appointment of appointments) {
    const original = {
      startsAt: appointment.startsAt,
      endsAt: appointment.endsAt,
      location: appointment.originalMerchantPracticeId ? appointment.bookingLocation : practice.publicLocationLabel,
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
      ...(checkoutHandoffPendingCount > 0 && { checkoutHandoffPendingCount }) } },
  })
  return { status: operation === "leave" ? "member-left" : "member-removed", noticeIds }
}

const handoffSelect = {
  id: true, practitionerId: true, independentPracticeId: true, state: true, clientUserId: true,
  clientEmail: true, clientName: true, serviceName: true, revision: true, clientConfirmedAt: true,
  originalStartsAt: true, originalEndsAt: true, originalLocation: true, originalMerchantLabel: true,
  originalMerchantPracticeId: true,
  proposedStartsAt: true, proposedEndsAt: true, proposedLocation: true, proposedMerchantLabel: true,
  proposedMerchantPracticeId: true,
  appointment: { select: {
    id: true, eventId: true, practiceId: true, therapistId: true, bookingOwnership: true, status: true,
    originalMerchantPracticeId: true, originalSquareMerchantId: true,
    practice: { select: { name: true, timezone: true } },
    serviceTypeId: true,
    serviceItems: { select: { serviceTypeId: true } },
    event: { select: { status: true, resourceBookings: { select: { resourceId: true } } } },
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
      where: { state: { in: ["OWNER_RESOLUTION", "RESOLVED", "CANCELLED"] }, appointment: { practiceId, bookingOwnership: "PRACTICE" } },
      select: handoffSelect, orderBy: { originalStartsAt: "asc" },
    }) : [],
    tx.practiceAppointmentDeparture.findMany({
      where: {
        practitionerId: actor.id,
        appointment: { bookingOwnership: "PRACTITIONER", therapistId: actor.id },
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
    ...owners.map((row) => displayHandoff(row, "owner")),
    ...practitioners.map((row) => displayHandoff(row, "practitioner")),
    ...clients.map((row) => displayHandoff(row, "client")),
  ]
}

async function verifiedGuestNotice(tx: Db, token: string, secret: string, now: Date) {
  const id = departureNoticeTokenId(token)
  if (!id || !secret) return null
  const notice = await tx.practiceAppointmentDepartureNotice.findUnique({
    where: { id }, include: { departure: { select: handoffSelect } },
  })
  return notice && !notice.departure.clientUserId && validDepartureAccessToken(token, notice, secret, now) ? notice : null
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

type UpdateOperation = "claim" | "refresh" | "confirm" | "approve" | "decline" | "cancel" | "reassign" | "retry-notice"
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
  return handoff.appointment.bookingOwnership === "PRACTITIONER"
    && actorId === handoff.practitionerId && actorId === handoff.appointment.therapistId
}

/** Resolve current authority before acquiring any write-producing lock and again under it. */
async function handoffAuthority(tx: Db, handoff: Handoff, input: HandoffUpdate, now: Date) {
  const { operation, actor, therapistId } = input
  if (handoff.revision !== input.revision) return null
  const assigned = isAssignedPractitioner(handoff, actor?.id)
  if (operation === "retry-notice") {
    const sourceQueue = handoff.appointment.bookingOwnership === "PRACTICE"
      && input.practiceId === handoff.appointment.practiceId && actor && await isSourceOwner(tx, handoff, actor.id)
    const notice = handoff.notices[0]
    return (sourceQueue || assigned) && handoff.clientEmail && notice?.revision === handoff.revision
      && !notice.emailAttemptedAt && !notice.emailDeliveredAt && departureNoticeUnexpired(notice.createdAt, now)
      ? { kind: "retry" as const, noticeId: notice.id } : null
  }
  if (handoff.originalStartsAt <= now || !liveAppointments.some((status) => status === handoff.appointment.status)) return null
  if (assigned && (operation === "claim" && handoff.state === "PENDING_SETUP"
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
export async function updatePracticeAppointmentHandoff(tx: Db, input: HandoffUpdate, now = new Date()) {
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
  if (input.operation === "approve" || input.operation === "decline" || input.operation === "cancel") {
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
    const destination = await findIndependentPractice(tx, handoff.practitionerId, handoff.appointment.practiceId)
    const displayed = proposedTerms(handoff)
    const current = proposal(originalTerms(handoff), destination)
    if (!destination || destination.id !== handoff.independentPracticeId || !displayed
      || appointmentHandoffState("PRACTITIONER", displayed, current) !== "TRANSFERRED") {
      throw new RejectedDepartureWrite("handoff-terms-stale")
    }
    if (displayed.merchantPracticeId !== handoff.originalMerchantPracticeId
      || displayed.merchantLabel !== handoff.originalMerchantLabel) {
      await assertCheckoutAllowsHandoff(tx, handoff.appointment.id)
    }
    if (handoff.appointment.originalSquareMerchantId) await assertSquareCheckoutAllowsHandoff(tx, handoff.appointment.id)
    state = "TRANSFERRED"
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
    state = "RESOLVED"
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
  return { status: status ?? state, noticeIds: notices.map(({ id }) => id), calendarEventId }
}
