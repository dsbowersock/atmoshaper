import type { BookingWaitlistEntry, Prisma } from "@prisma/client"
import { openWaitlistEntryWhere, validWaitlistEntryId, waitlistGuestTokenHash } from "./booking-waitlist.ts"

type WaitlistCredentials = {
  userId: string | null
  entryId?: string
  guestToken?: string
}

/** Scopes both reads and mutations. Guest proof only authorizes one exact row. */
export function managedWaitlistScope({ userId, entryId, guestToken }: WaitlistCredentials): Prisma.BookingWaitlistEntryWhereInput | null {
  if (entryId !== undefined && !validWaitlistEntryId(entryId)) return null
  const owners: Prisma.BookingWaitlistEntryWhereInput[] = []
  if (userId) owners.push({ createdById: userId, practiceClient: { userId } })
  if (entryId) {
    const guestManagementTokenHash = waitlistGuestTokenHash(guestToken)
    if (guestManagementTokenHash) owners.push({ createdById: null, guestManagementTokenHash })
  }
  return owners.length ? { ...(entryId ? { id: entryId } : {}), OR: owners } : null
}

export function managedWaitlistStatus(entry: Pick<BookingWaitlistEntry, "status" | "expiresAt">, now: Date) {
  return entry.status === "OPEN" && entry.expiresAt && entry.expiresAt <= now ? "EXPIRED" : entry.status
}

/** Status and ownership are part of the write so conversion and leaving cannot both succeed. */
export async function leaveManagedWaitlistEntry(
  database: Pick<Prisma.TransactionClient, "bookingWaitlistEntry">,
  credentials: WaitlistCredentials,
  now = new Date(),
) {
  if (!credentials.entryId) return false
  const scope = managedWaitlistScope(credentials)
  if (!scope) return false
  const result = await database.bookingWaitlistEntry.updateMany({
    where: { AND: [scope, openWaitlistEntryWhere(now)] },
    data: { status: "CANCELLED" },
  })
  return result.count === 1
}

/** Retain the original opt-in for replay and audit; each future delivery checks withdrawal separately. */
export async function withdrawManagedWaitlistSms(
  database: Pick<Prisma.TransactionClient, "bookingWaitlistEntry">,
  credentials: WaitlistCredentials,
  now = new Date(),
) {
  const scope = credentials.entryId && managedWaitlistScope(credentials)
  if (!scope) return false
  const result = await database.bookingWaitlistEntry.updateMany({
    where: { AND: [scope, openWaitlistEntryWhere(now)], smsConsentedAt: { not: null }, smsWithdrawnAt: null },
    data: { smsWithdrawnAt: now },
  })
  return result.count === 1
}
