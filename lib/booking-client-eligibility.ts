import type { BookingClientEligibility, Prisma } from "@prisma/client"

/**
 * Check practice history for the attendee. A guest client ID must come from a
 * verified opening or a staff-authorized entry, never from a public descriptor.
 */
export async function bookingClientIsEligible(
  db: Pick<Prisma.TransactionClient, "appointment" | "user">,
  practiceId: string,
  eligibility: BookingClientEligibility,
  { userId, verifiedPracticeClientId }: { userId?: string | null; verifiedPracticeClientId?: string },
  now = new Date(),
) {
  if (eligibility === "ANY_CLIENT") return true
  const account = userId && await db.user.findUnique({ where: { id: userId }, select: { email: true, emailVerified: true } })
  if (!account && !verifiedPracticeClientId) return false
  const verifiedEmail = account && account.emailVerified ? account.email : null
  const identity: Prisma.AppointmentWhereInput[] = []
  if (account) identity.push({ attendeeKind: null, practiceClient: { userId } })
  if (verifiedPracticeClientId) identity.push({ attendeeKind: null, practiceClientId: verifiedPracticeClientId })
  if (verifiedEmail) {
    // Older guest records and delegated attendance can establish client history
    // only through the signed-in attendee's own verified email address.
    const email = { equals: verifiedEmail, mode: "insensitive" } as const
    identity.push({ attendeeKind: null, practiceClient: { userId: null, email } }, { attendeeKind: "GUEST", attendeeEmail: email })
  }
  const priorVisit = await db.appointment.findFirst({
    where: { practiceId, endsAt: { lte: now }, status: { in: ["CONFIRMED", "COMPLETED"] }, OR: identity },
    select: { id: true },
  })
  return eligibility === "RETURNING_CLIENTS" ? Boolean(priorVisit) : !priorVisit
}
