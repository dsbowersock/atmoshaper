import type { PracticeAppointmentDepartureState, Prisma } from "@prisma/client"
import { departureNoticeTokenId, validDepartureAccessToken } from "./practice-departure-capability"
import { appointmentHandoffState, ownsDepartureNotice, type AppointmentHandoffTerms } from "./practice-departure-policy"
import { lockPractitionerCalendar } from "./practitioner-calendar-lock"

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
  if (!destination) return null
  return {
    startsAt: original.startsAt,
    endsAt: original.endsAt,
    // A missing destination location is not a confirmed change of venue.
    location: destination.publicLocationLabel ?? original.location,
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

export type DepartureMemberOperation = "offer" | "accept" | "reset" | "remove"

/** Serialize future booking ownership and member removal against appointment creation. */
export async function managePracticeDepartureMember(tx: Db, input: {
  practiceId: string
  memberId: string
  actorId: string
  operation: DepartureMemberOperation
  offerVersion?: string
}, now = new Date()) {
  const { practiceId, memberId, actorId, operation } = input
  // Public roster changes also lock the practice before its membership/policy rows.
  await lockPractitionerCalendar(tx, [memberId])
  await tx.$queryRaw`SELECT id FROM "Practice" WHERE id = ${practiceId} FOR NO KEY UPDATE`
  const member = await tx.practiceMembership.findUnique({
    where: { practiceId_userId: { practiceId, userId: memberId } },
  })
  if (!member || member.role === "OWNER") return { status: "member-unavailable", noticeIds: [] }

  if (operation === "accept") {
    const currentOffer = member.practitionerOwnershipOfferedAt
    if (actorId !== memberId || member.role !== "THERAPIST" || !currentOffer
      || input.offerVersion !== currentOffer.toISOString() || member.practitionerOwnershipAcceptedAt) {
      return { status: "member-unavailable", noticeIds: [] }
    }
    await tx.practiceMembership.update({
      where: { id: member.id },
      data: { practitionerOwnershipAcceptedAt: now },
    })
    return { status: "ownership-accepted", noticeIds: [] }
  }

  const practice = await tx.practice.findFirst({
    where: { id: practiceId, memberships: { some: { userId: actorId, role: "OWNER" } } },
    select: { name: true, publicLocationLabel: true },
  })
  if (!practice) return { status: "member-denied", noticeIds: [] }

  if (operation === "offer" || operation === "reset") {
    if (member.role !== "THERAPIST") return { status: "member-unavailable", noticeIds: [] }
    if (operation === "offer" && member.practitionerOwnershipOfferedAt) {
      return { status: "ownership-offered", noticeIds: [] }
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
      originalMerchantPracticeId: true, originalMerchantLabel: true, serviceName: true,
      serviceType: { select: { name: true } },
      practiceClient: { select: { userId: true, email: true, displayName: true } },
    },
  })
  const destination = appointments.some(({ bookingOwnership }) => bookingOwnership === "PRACTITIONER")
    ? await findIndependentPractice(tx, memberId, practiceId)
    : null
  const noticeIds: string[] = []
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
    const state = appointmentHandoffState(appointment.bookingOwnership, original, proposed)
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
    data: { practiceId, actorUserId: actorId, action: "calendar.practice.member.remove", metadata: { practitionerId: memberId, appointmentCount: appointments.length } },
  })
  return { status: "member-removed", noticeIds }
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
    practice: { select: { name: true, timezone: true } },
    event: { select: { resourceBookings: { select: { resourceId: true } } } },
  } },
  notices: {
    select: { id: true, revision: true, emailAttemptedAt: true, emailDeliveredAt: true },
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
        appointment: { bookingOwnership: "PRACTITIONER" },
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
  return notice && !notice.departure.clientUserId && notice.departure.revision === notice.revision
    && validDepartureAccessToken(token, notice, secret, now) ? notice.departure : null
}

/** A guest notice link authorizes only reading that booking's latest operational terms. */
export async function readGuestDepartureNotice(tx: Db, token: string, secret: string, now = new Date()) {
  const handoff = await verifiedGuestNotice(tx, token, secret, now)
  return handoff ? displayHandoff(handoff, "client") : null
}

type UpdateOperation = "claim" | "refresh" | "confirm" | "cancel" | "reassign"
type ReassignmentCheck = (tx: Db, handoff: Handoff, therapistId: string) => Promise<void>

/** Applies only the displayed revision, after rechecking both authority and destination. */
export async function updatePracticeAppointmentHandoff(tx: Db, input: {
  id: string
  revision: number
  operation: UpdateOperation
  actor: DepartureActor | null
  guestToken?: string
  guestSecret?: string
  therapistId?: string
  checkReassignment?: ReassignmentCheck
}, now = new Date()) {
  const snapshot = await tx.practiceAppointmentDeparture.findUnique({
    where: { id: input.id }, select: { practitionerId: true },
  })
  if (!snapshot) return { status: "handoff-unavailable", noticeIds: [] }
  await lockPractitionerCalendar(tx, [snapshot.practitionerId, ...(input.therapistId ? [input.therapistId] : [])])
  const handoff = await tx.practiceAppointmentDeparture.findUnique({ where: { id: input.id }, select: handoffSelect })
  if (!handoff || handoff.revision !== input.revision || handoff.originalStartsAt <= now
    || !liveAppointments.some((status) => status === handoff.appointment.status)) {
    return { status: "handoff-unavailable", noticeIds: [] }
  }

  let state: PracticeAppointmentDepartureState
  let data: Prisma.PracticeAppointmentDepartureUpdateInput = {}
  if ((input.operation === "claim" && handoff.state === "PENDING_SETUP"
    || input.operation === "refresh" && handoff.state === "AWAITING_CLIENT")
    && input.actor?.id === handoff.practitionerId) {
    const destination = await findIndependentPractice(tx, handoff.practitionerId, handoff.appointment.practiceId)
    if (!destination && input.operation === "claim") return { status: "handoff-needs-setup", noticeIds: [] }
    const proposed = proposal(originalTerms(handoff), destination)
    const displayed = proposedTerms(handoff)
    if (input.operation === "refresh" && displayed && appointmentHandoffState("PRACTITIONER", displayed, proposed) === "TRANSFERRED") {
      return { status: "handoff-terms-current", noticeIds: [] }
    }
    state = appointmentHandoffState("PRACTITIONER", originalTerms(handoff), proposed)
    const { independentPracticeId, ...terms } = proposalData(destination, proposed)
    data = { ...terms, independentPractice: independentPracticeId ? { connect: { id: independentPracticeId } } : { disconnect: true } }
  } else if (input.operation === "confirm" && handoff.state === "AWAITING_CLIENT") {
    const isClient = input.actor && ownsDepartureNotice(handoff, input.actor)
    const guestHandoff = !isClient && input.guestToken && input.guestSecret
      ? await verifiedGuestNotice(tx, input.guestToken, input.guestSecret, now)
      : null
    if (!isClient && guestHandoff?.id !== handoff.id) return { status: "handoff-unavailable", noticeIds: [] }

    const destination = await findIndependentPractice(tx, handoff.practitionerId, handoff.appointment.practiceId)
    const displayed = proposedTerms(handoff)
    const current = proposal(originalTerms(handoff), destination)
    if (!destination || destination.id !== handoff.independentPracticeId || !displayed
      || appointmentHandoffState("PRACTITIONER", displayed, current) !== "TRANSFERRED") {
      return { status: "handoff-terms-stale", noticeIds: [] }
    }
    state = "TRANSFERRED"
    data = { clientConfirmedAt: now }
  } else if (handoff.state === "OWNER_RESOLUTION" && input.actor
    && (input.operation === "cancel" || input.operation === "reassign")
    && await tx.practiceMembership.findFirst({
      where: { practiceId: handoff.appointment.practiceId, userId: input.actor.id, role: "OWNER" },
      select: { id: true },
    })) {
    if (input.operation === "reassign") {
      const therapistId = input.therapistId
      if (!therapistId || !input.checkReassignment) return { status: "handoff-unavailable", noticeIds: [] }
      await input.checkReassignment(tx, handoff, therapistId)
      await tx.calendarEvent.update({ where: { id: handoff.appointment.eventId }, data: { ownerUserId: therapistId } })
      await tx.appointment.update({ where: { id: handoff.appointment.id }, data: { therapistId } })
      state = "RESOLVED"
    } else {
      await tx.calendarEvent.update({ where: { id: handoff.appointment.eventId }, data: { status: "CANCELLED" } })
      await tx.appointment.update({ where: { id: handoff.appointment.id }, data: { status: "CANCELLED" } })
      state = "CANCELLED"
    }
  } else {
    return { status: "handoff-unavailable", noticeIds: [] }
  }

  const revision = handoff.revision + 1
  const { notices } = await tx.practiceAppointmentDeparture.update({
    where: { id: handoff.id },
    data: { ...data, state, revision, notices: noticeRelation(state, revision) },
    select: withLatestNotice(revision),
  })
  return { status: state, noticeIds: notices.map(({ id }) => id) }
}
