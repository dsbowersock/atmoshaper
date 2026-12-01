import { createHash, randomBytes } from "node:crypto"
import type { Prisma } from "@prisma/client"
import { FEATURE_KEYS, getUserEntitlementState } from "./membership.js"

const DEFAULT_LIFETIME_HOURS = 7 * 24
const HOUR_MS = 60 * 60 * 1000
type InvitationRole = "THERAPIST" | "STAFF"
type InvitationDb = Pick<Prisma.TransactionClient, "practiceInvitation" | "practiceMembership" | "user">
type EntitlementDb = Pick<Prisma.TransactionClient, "membershipSubscription" | "studentAccess" | "temporaryFeatureGrant" | "userRole">
type Dependencies<Db = InvitationDb> = { transaction: <T>(run: (tx: Db) => Promise<T>) => Promise<T>; now?: () => Date }
type Delivery = { deliver?: (email: string, token: string) => Promise<boolean>; lifetimeHours?: number }
type ManageInput = { actorId: string; practiceId: string } & (
  | { operation: "send"; email: string; role: string }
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
export async function managePracticeInvitation(input: ManageInput, dependencies: Dependencies<InvitationDb & EntitlementDb> & Delivery) {
  const result = await dependencies.transaction(async (tx) => {
    const { actorId: userId, practiceId } = input
    const membership = await tx.practiceMembership.findUnique({
      where: { practiceId_userId: { practiceId, userId } },
      select: { role: true },
    })
    if (membership?.role !== "OWNER") return { status: "denied" } as const
    const now = dependencies.now?.() ?? new Date()
    if (input.operation !== "revoke") {
      const entitlements = await getUserEntitlementState(tx, userId, now)
      if (!entitlements.hasFeature(FEATURE_KEYS.practiceInvitations)) return { status: "featureUnavailable" } as const
    }

    if (input.operation !== "send") {
      const invite = await tx.practiceInvitation.findUnique({ where: { id: input.id, practiceId } })
      if (!invite || invite.acceptedAt || invite.revision !== input.revision) return { status: "unavailable" } as const
      if (input.operation === "revoke") {
        if (invite.revokedAt) return { status: "unavailable" } as const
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
    const data = { role: input.role, tokenHash: digest(token), expiresAt: expiration(now, dependencies.lifetimeHours) }
    if (previous) {
      // A new issue after expiration, revocation, or departure always rotates the token.
      await tx.practiceInvitation.update({
        where: { id: previous.id },
        data: { ...data, acceptedAt: null, revokedAt: null, revision: { increment: 1 } },
      })
    } else {
      await tx.practiceInvitation.create({ data: { ...data, practiceId, email } })
    }
    return { status: "deliver", email, token } as const
  })

  if (result.status !== "deliver") return result.status
  // Delivery follows commit. An ambiguous or failed attempt is never retried automatically.
  const delivered = await dependencies.deliver!(result.email, result.token).catch(() => false)
  return delivered ? "sent" : "deliveryFailed"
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

    const where = { practiceId_userId: { practiceId: invite.practiceId, userId: input.actorId } }
    const existing = await tx.practiceMembership.findUnique({ where, select: { id: true } })
    await tx.practiceInvitation.update({ where: { id: invite.id }, data: { acceptedAt: now, revision: { increment: 1 } } })
    if (existing) return { status: "duplicate" } as const

    await tx.practiceMembership.create({ data: { ...where.practiceId_userId, role: invite.role } })
    return { status: "accepted", practiceId: invite.practiceId } as const
  })
}
