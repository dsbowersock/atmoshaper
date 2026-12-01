import { createHash, randomBytes } from "node:crypto"
import type { Prisma } from "@prisma/client"
import { canManageSupporterSponsorship, cancelUnstartedSponsorship, offerSupporterSponsorship, recordSponsoredInvitationRole } from "./supporter-sponsorship/offers.ts"
import type { SponsorshipTerms } from "./supporter-sponsorship/terms.ts"
import { FEATURE_KEYS } from "./membership.js"
import { hasPracticeSchedulingFeature } from "./practice-scheduling-access.ts"

const DEFAULT_LIFETIME_HOURS = 7 * 24
const HOUR_MS = 60 * 60 * 1000
type InvitationRole = "THERAPIST" | "STAFF"
type InvitationDb = Prisma.TransactionClient
type Dependencies<Db = InvitationDb> = { transaction: <T>(run: (tx: Db) => Promise<T>) => Promise<T>; now?: () => Date }
type Delivery = { deliver?: (email: string, token: string) => Promise<boolean>; lifetimeHours?: number }
type ManageInput = { actorId: string; practiceId: string } & (
  | { operation: "send"; email: string; role: string; sponsorship?: SponsorshipTerms }
  | { operation: "resend" | "revoke"; id: string; revision: number }
)

const normalizeEmail = (email: string) => email.trim().toLowerCase()
const digest = (token: string) => createHash("sha256").update(token, "utf8").digest("hex")
const validRole = (role: string): role is InvitationRole => role === "THERAPIST" || role === "STAFF"
export const validPracticeInviteToken = (token: string): boolean => /^[A-Za-z0-9_-]{43}$/.test(token)

function expiration(now: Date, hours?: number) {
  const lifetime = hours !== undefined && Number.isSafeInteger(hours) && hours >= 1 && hours <= 24 * 30
    ? hours : DEFAULT_LIFETIME_HOURS
  return new Date(now.getTime() + lifetime * HOUR_MS)
}

/** Checks the acting owner's current role and paid access before issuing a new link. */
export async function managePracticeInvitation(input: ManageInput, dependencies: Dependencies & Delivery) {
  const result = await dependencies.transaction(async (tx) => {
    const { actorId: userId, practiceId } = input
    // Serialize permission and qualifier reads with Team handovers and member departure.
    const [practice] = await tx.$queryRaw<{ id: string }[]>`SELECT id FROM "Practice" WHERE id = ${practiceId} FOR NO KEY UPDATE`
    if (!practice) return { status: "denied" } as const
    const membership = await tx.practiceMembership.findUnique({
      where: { practiceId_userId: { practiceId, userId } },
      select: { role: true },
    })
    if (membership?.role !== "OWNER") return { status: "denied" } as const
    const now = dependencies.now?.() ?? new Date()
    if (input.operation !== "revoke") {
      if (!await hasPracticeSchedulingFeature(tx, practiceId, FEATURE_KEYS.practiceInvitations, now)) {
        return { status: "featureUnavailable" } as const
      }
    }

    if (input.operation !== "send") {
      const invite = await tx.practiceInvitation.findUnique({ where: { id: input.id, practiceId } })
      if (!invite || invite.acceptedAt || invite.revision !== input.revision) return { status: "unavailable" } as const
      const sponsorship = await findInvitationSponsorship(tx, invite.id)
      if (sponsorship?.state === "CHECKOUT_PENDING" || sponsorship?.state === "FIRST_PAYMENT_FAILED") {
        return { status: "sponsorshipPaymentPending" } as const
      }
      if (input.operation === "revoke") {
        if (invite.revokedAt) return { status: "unavailable" } as const
        if (sponsorship) await cancelUnstartedSponsorship(tx, sponsorship.id)
        await tx.practiceInvitation.update({
          where: { id: invite.id },
          data: { revokedAt: now, revision: { increment: 1 } },
        })
        return { status: "revoked" } as const
      }
      if (!dependencies.deliver) return { status: "deliveryDisabled" } as const
      const token = randomBytes(32).toString("base64url")
      await tx.practiceInvitation.update({
        where: { id: invite.id },
        data: {
          tokenHash: digest(token), expiresAt: expiration(now, dependencies.lifetimeHours),
          revokedAt: null, revision: { increment: 1 },
        },
      })
      return { status: "deliver", email: invite.email, token } as const
    }

    const email = normalizeEmail(input.email)
    if (email.length > 320 || !/^[a-z0-9.!#$%&'*+/=?^_`{|}~-]+@[a-z0-9-]+(?:\.[a-z0-9-]+)+$/.test(email) || !validRole(input.role)) {
      return { status: "invalid" } as const
    }
    if (input.sponsorship && input.role !== "THERAPIST") return { status: "invalid" } as const
    if (input.sponsorship && !await canManageSupporterSponsorship(tx, input)) return { status: "sponsorshipUnavailable" } as const
    if (!dependencies.deliver) return { status: "deliveryDisabled" } as const
    const existingMembership = await tx.practiceMembership.findFirst({
      where: { practiceId, user: { email: { equals: email, mode: "insensitive" } } },
      select: { id: true },
    })
    if (existingMembership) return { status: "unavailable" } as const
    const previous = await tx.practiceInvitation.findUnique({ where: { practiceId_email: { practiceId, email } } })
    if (previous && !previous.acceptedAt && !previous.revokedAt && previous.expiresAt > now) {
      return { status: "alreadyIssued" } as const
    }

    const token = randomBytes(32).toString("base64url")
    const data = {
      role: input.role, tokenHash: digest(token), expiresAt: expiration(now, dependencies.lifetimeHours),
      // A newly issued invitation explicitly chooses ordinary or sponsored enrollment.
      requiresSupporterSponsorship: Boolean(input.sponsorship),
    }
    const previousOffer = previous && await findInvitationSponsorship(tx, previous.id)
    if (previousOffer?.state === "CHECKOUT_PENDING" || previousOffer?.state === "FIRST_PAYMENT_FAILED"
      || previousOffer?.state === "ACTIVE") return { status: "sponsorshipPaymentPending" } as const
    if (previousOffer) await cancelUnstartedSponsorship(tx, previousOffer.id)

    // A new issue after expiration, revocation, or departure always rotates the token.
    const invite = previous
      ? await tx.practiceInvitation.update({
        where: { id: previous.id },
        data: { ...data, acceptedAt: null, revokedAt: null, revision: { increment: 1 } },
      })
      : await tx.practiceInvitation.create({ data: { ...data, practiceId, email } })
    if (input.sponsorship) {
      const status = await offerSupporterSponsorship(tx, { actorId: userId, practiceId, invitationId: invite.id, terms: input.sponsorship }, now)
      // Any failed offer must roll back the invitation as well.
      if (status !== "offered") throw new Error("Could not bind the sponsorship to the invitation.")
    }
    return { status: "deliver", email, token } as const
  })

  if (result.status !== "deliver") return result.status
  // Delivery follows commit. An ambiguous or failed attempt is never retried automatically.
  const delivered = await dependencies.deliver!(result.email, result.token).catch(() => false)
  return delivered ? "sent" : "deliveryFailed"
}

/** Used by both invitation entry points so an offered sponsorship cannot skip the payment hold. */
function findInvitationSponsorship(tx: InvitationDb, invitationId: string) {
  return tx.practiceSupporterSponsorship?.findFirst({
    where: { invitationId, state: { not: "CANCELED" }, providerEndedAt: null },
  })
}

/** Checks the current account address and consumes the token and membership grant atomically. */
export async function acceptPracticeInvitation(input: { actorId: string; token: string }, dependencies: Dependencies) {
  if (!validPracticeInviteToken(input.token)) return { status: "unavailable" } as const
  return dependencies.transaction(async (tx) => {
    const invite = await tx.practiceInvitation.findUnique({ where: { tokenHash: digest(input.token) } })
    const now = dependencies.now?.() ?? new Date()
    if (!invite || invite.revokedAt || invite.expiresAt <= now) return { status: "unavailable" } as const

    const user = await tx.user.findUnique({
      where: { id: input.actorId },
      select: { email: true, emailVerified: true },
    })
    if (!user?.email || !user.emailVerified || normalizeEmail(user.email) !== invite.email) {
      return { status: "unavailable" } as const
    }
    if (invite.acceptedAt) return { status: "duplicate" } as const
    const sponsorship = await findInvitationSponsorship(tx, invite.id)
    if (sponsorship) {
      const status = await recordSponsoredInvitationRole(tx, sponsorship, input.actorId, now)
      return { status } as const
    }
    if (invite.requiresSupporterSponsorship) return { status: "unavailable" } as const

    const where = { practiceId_userId: { practiceId: invite.practiceId, userId: input.actorId } }
    const existing = await tx.practiceMembership.findUnique({ where, select: { id: true } })
    await tx.practiceInvitation.update({ where: { id: invite.id }, data: { acceptedAt: now, revision: { increment: 1 } } })
    if (existing) return { status: "duplicate" } as const

    await tx.practiceMembership.create({ data: { ...where.practiceId_userId, role: invite.role } })
    return { status: "accepted", practiceId: invite.practiceId } as const
  })
}
