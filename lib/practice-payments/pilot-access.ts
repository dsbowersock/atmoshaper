import "server-only"
import type { Prisma } from "@prisma/client"

type BookingAccess = "public" | "private" | "denied"
type Actor = "owner" | "buyer"

/** Enrollment takes precedence over collection if both Stripe switches are set. */
export function stripeAppointmentSetupOnly() {
  return process.env.ATMO_APPOINTMENT_STRIPE_SETUP_ONLY === "1"
}

export function stripeAppointmentCollectionEnabled() {
  return !stripeAppointmentSetupOnly() && process.env.ATMO_APPOINTMENT_STRIPE_ENABLED === "1"
}

function pilotMemberships(ownerId: string, buyerId?: string) {
  return { some: { userId: ownerId, role: "OWNER" as const }, ...(buyerId ? { none: { userId: buyerId } } : {}) }
}

/** Server-only rollout configuration. A partial configuration cannot authorize electronic activity. */
function appointmentPilot() {
  const practiceId = process.env.ATMO_APPOINTMENT_PILOT_WORKSPACE_ID?.trim()
  const ownerId = process.env.ATMO_APPOINTMENT_PILOT_OWNER_USER_ID?.trim()
  const buyerId = process.env.ATMO_APPOINTMENT_PILOT_BUYER_USER_ID?.trim()
  const configured = [practiceId, ownerId, buyerId].some((value) => value !== undefined)
  const liveCollection = (stripeAppointmentCollectionEnabled() && process.env.ATMO_APPOINTMENT_STRIPE_MODE === "live")
    || (process.env.ATMO_APPOINTMENT_SQUARE_ENABLED === "1" && process.env.ATMO_APPOINTMENT_SQUARE_MODE === "production")
  const valid = Boolean(practiceId && ownerId && buyerId && ownerId !== buyerId)
  return { practiceId, ownerId, buyerId, configured, restricted: configured || stripeAppointmentSetupOnly() || liveCollection, valid }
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
  if (stripeAppointmentSetupOnly() || !pilot.valid || !pilot.ownerId || !userId || pilot.buyerId !== userId) return "denied"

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

/** Opt in one public practice to Stripe appointments without admitting a different collecting business. */
export function canStartPublicStripeAppointmentPayment(
  userId: string | null, practiceId: string, merchantPracticeId: string | null = practiceId,
) {
  const publicPracticeId = process.env.ATMO_APPOINTMENT_STRIPE_PUBLIC_WORKSPACE_ID?.trim()
  return Boolean(userId && publicPracticeId && publicPracticeId === practiceId && merchantPracticeId === practiceId
    && !appointmentPilot().configured && stripeAppointmentCollectionEnabled()
    && process.env.ATMO_APPOINTMENT_STRIPE_MODE === "live")
}

/** Use at Stripe appointment entry points that already check booking or owner authorization. */
export function canStartStripeAppointmentPayment(
  actor: Actor, userId: string | null, practiceId: string, merchantPracticeId: string | null = practiceId,
) {
  return canStartAppointmentPilotPayment(actor, userId, practiceId, merchantPracticeId)
    || canStartPublicStripeAppointmentPayment(userId, practiceId, merchantPracticeId)
}

/** Preserve existing recovery outside the pilot and restrict access to private records within it. */
export function canAccessAppointmentPilotRecord(actor: Actor, userId: string | null, practiceId: string) {
  return !isAppointmentPilotPractice(practiceId) || canStartAppointmentPilotPayment(actor, userId, practiceId)
}

/** For writes on resolved appointments, check the current pilot Owner under the caller's transaction. */
export async function isCurrentAppointmentPilotActor(
  db: Pick<Prisma.TransactionClient, "practice">, actor: Actor, userId: string, practiceId: string,
  merchantPracticeId: string | null = practiceId, appointmentBuyer?: { userId: string | null },
) {
  const pilot = appointmentPilot()
  if (!pilot.restricted) return true
  if (!pilot.ownerId || !canStartAppointmentPilotPayment(actor, userId, practiceId, merchantPracticeId)) return false
  // Owner-initiated collection must bind the linked client as well as the acting Owner.
  if (appointmentBuyer && (!appointmentBuyer.userId || appointmentBuyer.userId !== pilot.buyerId)) return false
  const buyerId = actor === "buyer" ? userId : appointmentBuyer?.userId ?? undefined
  const practice = await db.practice.findFirst({
    where: { id: practiceId, memberships: pilotMemberships(pilot.ownerId, buyerId) },
    select: { id: true },
  })
  return Boolean(practice)
}

/** Preserve private-pilot membership checks. Public callers must still authorize the specific booking or fee. */
export async function isCurrentStripeAppointmentActor(
  db: Pick<Prisma.TransactionClient, "practice">, actor: Actor, userId: string, practiceId: string,
  merchantPracticeId: string | null = practiceId, appointmentBuyer?: { userId: string | null },
) {
  return canStartPublicStripeAppointmentPayment(userId, practiceId, merchantPracticeId)
    || await isCurrentAppointmentPilotActor(db, actor, userId, practiceId, merchantPracticeId, appointmentBuyer)
}

/** Browser returns are identity-bound even when an earlier checkout is settled after the pause. */
export function appointmentPilotReceiptScope(actor: Actor, userId: string): Prisma.AppointmentWhereInput {
  const { practiceId, ownerId } = appointmentPilotReceiptPractice(actor, userId)
  if (!practiceId) return {}
  const publicPractice = { practiceId: { not: practiceId } }
  if (!ownerId) return publicPractice
  return { AND: [{ OR: [publicPractice, { practiceId, practice: { memberships: pilotMemberships(ownerId, actor === "buyer" ? userId : undefined) } }] }] }
}

/** Raw receipt queries use the same private workspace and approved Owner as Prisma queries. */
export function appointmentPilotReceiptPractice(actor: Actor, userId: string) {
  const { practiceId, ownerId } = appointmentPilot()
  return { practiceId, ownerId: practiceId && canStartAppointmentPilotPayment(actor, userId, practiceId) ? ownerId : undefined }
}
