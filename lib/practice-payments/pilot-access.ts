import "server-only"
import type { Prisma } from "@prisma/client"

type BookingAccess = "public" | "private" | "denied"
type Actor = "owner" | "buyer"

/** Server-only rollout configuration. A partial configuration cannot authorize electronic activity. */
function appointmentPilot() {
  const practiceId = process.env.ATMO_APPOINTMENT_PILOT_WORKSPACE_ID?.trim()
  const ownerId = process.env.ATMO_APPOINTMENT_PILOT_OWNER_USER_ID?.trim()
  const buyerId = process.env.ATMO_APPOINTMENT_PILOT_BUYER_USER_ID?.trim()
  const configured = [practiceId, ownerId, buyerId].some((value) => value !== undefined)
  const liveCollection = (process.env.ATMO_APPOINTMENT_STRIPE_ENABLED === "1" && process.env.ATMO_APPOINTMENT_STRIPE_MODE === "live")
    || (process.env.ATMO_APPOINTMENT_SQUARE_ENABLED === "1" && process.env.ATMO_APPOINTMENT_SQUARE_MODE === "production")
  const valid = Boolean(practiceId && ownerId && buyerId && ownerId !== buyerId)
  return { practiceId, ownerId, buyerId, restricted: configured || liveCollection, valid }
}

export function isAppointmentPilotPractice(practiceId: string) {
  return appointmentPilot().practiceId === practiceId
}

/** The pilot's existing booking URL is available only to the buyer while the named Owner remains current. */
export async function appointmentPilotBookingAccess(
  db: Pick<Prisma.TransactionClient, "practice">, practiceId: string, userId: string | null,
): Promise<BookingAccess> {
  const pilot = appointmentPilot()
  if (pilot.practiceId !== practiceId) return "public"
  if (!pilot.valid || !pilot.ownerId || !userId || pilot.buyerId !== userId) return "denied"

  return await isCurrentAppointmentPilotActor(db, "buyer", userId, practiceId) ? "private" : "denied"
}

/** Apply to new electronic activity in addition to existing owner, buyer and merchant authorization. */
export function canStartAppointmentPilotPayment(
  actor: Actor, userId: string | null, practiceId: string, merchantPracticeId: string | null = practiceId,
) {
  const pilot = appointmentPilot()
  return !pilot.restricted || (pilot.valid && pilot.practiceId === practiceId && pilot.practiceId === merchantPracticeId
    && (actor === "owner" ? pilot.ownerId : pilot.buyerId) === userId)
}

/** Preserve existing recovery outside the pilot and restrict access to private records within it. */
export function canAccessAppointmentPilotRecord(actor: Actor, userId: string | null, practiceId: string) {
  return !isAppointmentPilotPractice(practiceId) || canStartAppointmentPilotPayment(actor, userId, practiceId)
}

/** For writes on resolved appointments, check the current pilot Owner under the caller's transaction. */
export async function isCurrentAppointmentPilotActor(
  db: Pick<Prisma.TransactionClient, "practice">, actor: Actor, userId: string, practiceId: string,
  merchantPracticeId: string | null = practiceId,
) {
  const pilot = appointmentPilot()
  if (!pilot.restricted) return true
  if (!pilot.ownerId || !canStartAppointmentPilotPayment(actor, userId, practiceId, merchantPracticeId)) return false
  const practice = await db.practice.findFirst({
    where: { id: practiceId, memberships: { some: { userId: pilot.ownerId, role: "OWNER" },
      ...(actor === "buyer" ? { none: { userId } } : {}) } },
    select: { id: true },
  })
  return Boolean(practice)
}

/** Browser returns are identity-bound even when an earlier checkout is settled after the pause. */
export function appointmentPilotReceiptScope(actor: Actor, userId: string): Prisma.AppointmentWhereInput {
  const pilot = appointmentPilot()
  if (!pilot.practiceId) return {}
  const publicPractice = { practiceId: { not: pilot.practiceId } }
  if (!pilot.ownerId || !canStartAppointmentPilotPayment(actor, userId, pilot.practiceId)) return publicPractice
  return { AND: [{ OR: [publicPractice, { practiceId: pilot.practiceId, practice: { memberships: {
    some: { userId: pilot.ownerId, role: "OWNER" }, ...(actor === "buyer" ? { none: { userId } } : {}),
  } } }] }] }
}
