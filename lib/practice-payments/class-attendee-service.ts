import "server-only"

import { createHmac } from "node:crypto"
import type { CalendarClassAttendeeShare, Prisma } from "@prisma/client"
import { getAuthSecret } from "@/lib/auth-env"
import { isPublicAccountEmail } from "@/lib/auth-request"
import { normalizeEmail } from "@/lib/auth-security"
import {
  classAttendanceWindow, countClassSeatCommitments, currentClassAttendeeCommitment,
  isPublicClassInstructor, lockClassEnrollment, publicClassWhere,
} from "@/lib/class-booking"
import { hasPracticeClientScheduling } from "@/lib/practice-scheduling-access"
import { prisma } from "@/lib/prisma"
import { isCurrentStripeSellerConfirmation } from "./appointment-stripe-service"
import { CLASS_GROUP_CHECKOUT_MS, parseClassGroupAttendees, validClassGroupSeatPrice } from "./class-group-checkout"
import { ClassGroupError, verifiedClassSeller } from "./class-group-service"
import { appointmentPilotBookingAccess, isCurrentAppointmentPilotActor } from "./pilot-access"
import { appointmentCheckoutAttemptId } from "./stripe-appointment-checkout"
import { appointmentStripeCreationConfig } from "./stripe-appointment-provider"

const INVITATION_HOLD_MS = 30 * 60_000

export const classAttendeeGroupPath = (id: string) => "/book/class-attendees/" + id
export const classAttendeeSharePath = (id: string) => "/book/class-share/" + id

const classScope = {
  include: { event: { select: { practiceId: true, title: true, startsAt: true, endsAt: true, timezone: true,
    practice: { select: { slug: true, primaryBookingSlug: true } } } } },
} as const

const currentAttempt = { where: { status: { in: ["PENDING", "PAID"] } }, take: 1 } satisfies Prisma.CalendarClassAttendeeAttemptFindManyArgs

/** Class-scoped proofs avoid retaining invite emails or making them enumerable across classes. */
function recipientKey(classId: string, email: string, secret: string) {
  return createHmac("sha256", secret).update(JSON.stringify(["class-attendee:v1", classId, email])).digest("hex")
}

export function parseClassAttendeeInvitations(form: FormData) {
  const names = parseClassGroupAttendees(form.getAll("attendeeName"), form.get("permission") === "on")
  const emails = form.getAll("attendeeEmail").map(normalizeEmail)
  if (!names || emails.length !== names.length || !emails.every(isPublicAccountEmail) || new Set(emails).size !== emails.length) return null
  return names.map((name: string, position: number) => ({ name, email: emails[position] }))
}

export async function verifiedClassAttendeeEmail(db: Prisma.TransactionClient, userId: string) {
  const user = await db.user.findUnique({ where: { id: userId }, select: { email: true, emailVerified: true } })
  return user?.emailVerified ? normalizeEmail(user.email) : ""
}

/** Claimed shares are permanently bound to the first payer account, even after email change or account deletion. */
export async function isClassShareRecipient(
  db: Prisma.TransactionClient, share: Pick<CalendarClassAttendeeShare, "classId" | "recipientKey" | "claimedAt" | "payerUserId">, userId: string,
) {
  if (share.claimedAt) return share.payerUserId === userId
  const secret = getAuthSecret()
  const email = secret && await verifiedClassAttendeeEmail(db, userId)
  return Boolean(secret && email && recipientKey(share.classId, email, secret) === share.recipientKey)
}

export async function attendeePaidClassForBuyer(tx: Prisma.TransactionClient, practiceId: string, classId: string, userId: string, now: Date) {
  const policy = await tx.bookingPolicy.findUnique({ where: { practiceId },
    select: { enabled: true, allowBookingForOthers: true, publicRosterConfigured: true } })
  const access = await appointmentPilotBookingAccess(tx, practiceId, userId)
  if (!policy?.allowBookingForOthers || access === "denied" || (access === "public" && !policy.enabled)
    || !await isCurrentAppointmentPilotActor(tx, "buyer", userId, practiceId) || !await hasPracticeClientScheduling(tx, practiceId)) return null

  const calendarClass = await tx.calendarClass.findFirst({
    where: { id: classId, attendeePaidEnabled: true, ...publicClassWhere(practiceId, now) },
    select: { capacity: true, instructorId: true, groupSeatPriceCents: true, serviceCurrency: true,
      serviceBufferBeforeMinutes: true, serviceBufferAfterMinutes: true, event: { select: { startsAt: true, endsAt: true } } },
  })
  if (!calendarClass || !await isPublicClassInstructor(tx, practiceId, calendarClass.instructorId, policy.publicRosterConfigured)) return null
  return calendarClass
}

export async function currentClassAttendeeSeller(tx: Prisma.TransactionClient, practiceId: string, scope: {
  merchantId: string; merchantAccountId: string; livemode: boolean; sellerIdentityKey: string
}) {
  const merchant = await tx.practiceStripeMerchant.findFirst({
    where: { practiceId, id: scope.merchantId, accountId: scope.merchantAccountId, livemode: scope.livemode, collectionEnabled: true },
  })
  return merchant && await isCurrentStripeSellerConfirmation(tx, merchant, scope.sellerIdentityKey)
}

/** The initial invitation holds all its named shares under the same lock used by other seat writers. */
export async function reserveClassAttendeeGroup(input: {
  userId: string; practiceId: string; classId: string; startsAt: string; endsAt: string; seatPriceCents: number
  attendees: { name: string; email: string }[]
}) {
  const { userId, practiceId, classId } = input
  const secret = getAuthSecret()
  const config = appointmentStripeCreationConfig()
  if (!config || !secret || !await isCurrentAppointmentPilotActor(prisma, "buyer", userId, practiceId)) return null
  const merchant = await prisma.practiceStripeMerchant.findUnique({ where: { practiceId } })
  const seller = merchant && await verifiedClassSeller(config, merchant)
  if (!merchant?.accountId || !seller) return null
  const scope = { merchantId: merchant.id, merchantAccountId: merchant.accountId, livemode: config.livemode,
    sellerIdentityKey: seller.identityKey }
  const shares = input.attendees.map(({ name, email }, position) => ({ attendeeName: name, position, recipientKey: recipientKey(classId, email, secret) }))

  return prisma.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT id FROM "Practice" WHERE id = ${practiceId} FOR SHARE`
    await lockClassEnrollment(tx, classId, practiceId)
    const now = new Date()
    const calendarClass = await attendeePaidClassForBuyer(tx, practiceId, classId, userId, now)
    if (!calendarClass || !await currentClassAttendeeSeller(tx, practiceId, scope)) return null
    const window = classAttendanceWindow(calendarClass)
    const holdUntil = new Date(Math.min(+now + INVITATION_HOLD_MS, +window.startsAt - CLASS_GROUP_CHECKOUT_MS))
    if (holdUntil <= now) throw new ClassGroupError("Online checkout has closed for this class.")
    if (window.startsAt.toISOString() !== input.startsAt || window.endsAt.toISOString() !== input.endsAt
      || calendarClass.groupSeatPriceCents !== input.seatPriceCents
      || !validClassGroupSeatPrice(input.seatPriceCents, calendarClass.serviceCurrency)) {
      throw new ClassGroupError("The class time or price changed. Refresh and review the class before booking.")
    }
    const commitment = currentClassAttendeeCommitment(now)
    const existing = await tx.calendarClassAttendeeGroup.findFirst({
      where: { classId, organizerUserId: userId, shares: { some: commitment } },
      select: { id: true, shares: { orderBy: { position: "asc" }, select: { attendeeName: true, recipientKey: true } } },
    })
    if (existing) {
      // A resume preserves the links already bound to the original recipients.
      if (existing.shares.length !== shares.length || shares.some(({ attendeeName, recipientKey }, index) =>
        existing.shares[index].attendeeName !== attendeeName || existing.shares[index].recipientKey !== recipientKey)) {
        throw new ClassGroupError("You already have payment invitations for this class. Use the original attendee names and emails to reopen them.")
      }
      return { id: existing.id }
    }
    if (await countClassSeatCommitments(tx, classId) + shares.length > calendarClass.capacity) {
      throw new ClassGroupError("There are not enough seats for this group. No seats were reserved and no payment was collected.")
    }
    const duplicate = await tx.calendarClassAttendeeShare.findFirst({
      where: { classId, recipientKey: { in: shares.map((share) => share.recipientKey) }, ...commitment }, select: { id: true },
    })
    if (duplicate) throw new ClassGroupError("An attendee email already has a commitment for this class. Check the addresses before retrying.")

    return tx.calendarClassAttendeeGroup.create({
      data: {
        classId, organizerUserId: userId, seatPriceCents: input.seatPriceCents, ...scope,
        sellerName: seller.sellerName, statementDescriptor: seller.statementDescriptor, checkoutOrigin: config.origin,
        shares: { createMany: { data: shares.map((share) => ({ ...share, holdUntil })) } },
      },
      select: { id: true },
    })
  })
}

/** Organizers see names, isolated invitation links and payment status for their own group. */
export async function loadClassAttendeeGroup(groupId: string, userId: string) {
  if (!appointmentCheckoutAttemptId(groupId)) return null
  return prisma.calendarClassAttendeeGroup.findFirst({
    where: { id: groupId, organizerUserId: userId },
    select: { checkoutOrigin: true, seatPriceCents: true, sellerName: true, calendarClass: classScope,
      shares: { orderBy: { position: "asc" }, select: { id: true, attendeeName: true, holdUntil: true,
        attempts: { ...currentAttempt, select: { status: true } } } },
    },
  })
}

/** A share page never resolves its organizer, sibling shares, or another buyer's receipt. */
export async function loadClassAttendeeShare(shareId: string, userId: string) {
  if (!appointmentCheckoutAttemptId(shareId)) return null
  const share = await prisma.calendarClassAttendeeShare.findUnique({
    where: { id: shareId },
    include: { group: true, calendarClass: classScope, attempts: currentAttempt },
  })
  return share && await isClassShareRecipient(prisma, share, userId) ? share : null
}
