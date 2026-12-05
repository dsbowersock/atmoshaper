import "server-only"

import { createHash } from "node:crypto"
import type { BookingPrepayment, PracticeSquareMerchant, Prisma } from "@prisma/client"
import { cardReservePolicy } from "./booking-card-reserve"
import { BOOKING_DEPOSIT_POLICY, FULL_PREPAYMENT_POLICY, type bookingDepositPolicy } from "./booking-prepayment"
import { paymentPolicyKey } from "./domain"
import type { SquareConfig } from "./square-appointment-provider"

type SquareBookingMerchant = Pick<PracticeSquareMerchant, "id" | "applicationId" | "mode" | "merchantId" | "locationId"
  | "locationName" | "sellerName">
type ReserveTerms = Parameters<typeof cardReservePolicy>[0]
type DepositTerms = NonNullable<ReturnType<typeof bookingDepositPolicy>>

/** Bind stable seller identity to the location frozen for the original payment. */
export function squareBookingSellerKey(merchant: SquareBookingMerchant, locationId = merchant.locationId) {
  if (!merchant.merchantId || !locationId) return null
  return createHash("sha256").update(JSON.stringify([merchant.id, merchant.applicationId, merchant.mode,
    merchant.merchantId, locationId])).digest("hex")
}

/** Match a frozen payment against its original seller even if the current setup changes. */
export function originalSquareBookingLocation(hold: Pick<BookingPrepayment,
  "paymentProvider" | "merchantRef" | "merchantAccountId" | "sellerIdentityKey" | "livemode" | "squareLocationId">,
  merchant: SquareBookingMerchant) {
  const locationId = hold.squareLocationId
  return hold.paymentProvider === "SQUARE" && hold.merchantRef === merchant.id && hold.merchantAccountId === merchant.merchantId
    && hold.livemode === (merchant.mode === "production") && locationId
    && hold.sellerIdentityKey === squareBookingSellerKey(merchant, locationId) ? locationId : null
}

/** Practice payment consent covers the displayed collector as well as the policy. */
export function squarePractitionerPolicyKey(merchant: SquareBookingMerchant, terms?: ReserveTerms | DepositTerms) {
  const sellerKey = squareBookingSellerKey(merchant)
  const deposit = terms && "kind" in terms ? terms : null
  const policy = terms && !("kind" in terms) ? cardReservePolicy(terms) : null
  if (!sellerKey || !merchant.sellerName || !merchant.locationName || (terms && !deposit && !policy)) return null
  const policyKey = deposit ? [BOOKING_DEPOSIT_POLICY, deposit.kind, deposit.value]
    : policy ? paymentPolicyKey(policy) : FULL_PREPAYMENT_POLICY
  return createHash("sha256").update(JSON.stringify([sellerKey, merchant.sellerName, merchant.locationName, policyKey])).digest("hex")
}

/** A previously authorized seller remains usable for ordinary Checkout after a scope expansion. */
export function squareBookingRouteReady(merchant: PracticeSquareMerchant, config: SquareConfig | null, card: boolean) {
  return Boolean(config?.enabled && merchant.applicationId === config.applicationId && merchant.mode === config.mode
    && merchant.collectionEnabled && !merchant.revokedAt && merchant.confirmedById
    && merchant.merchantId && merchant.locationId && merchant.sellerName && merchant.locationName
    && (!card || (config.cardReserveEnabled && merchant.cardReserveAuthorized)))
}

export const squareBookingPolicyRoute = {
  include: { practice: { select: { independentOwnerId: true,
    memberships: { where: { role: "OWNER" }, select: { userId: true } },
  } } },
} satisfies Prisma.PracticeSquareMerchantDefaultArgs

type PractitionerSquareRoute = {
  userId: string
  role: string
  practitionerSquareMerchant: Prisma.PracticeSquareMerchantGetPayload<typeof squareBookingPolicyRoute> | null
}

function hasPractitionerSquareRoute(practitioners: PractitionerSquareRoute[], square: SquareConfig | null, card: boolean) {
  return practitioners.some(({ userId, role, practitionerSquareMerchant: merchant }) =>
    (role === "OWNER" || role === "THERAPIST") && merchant && merchant.practice.independentOwnerId === userId
    && merchant.practice.memberships.some((owner) => owner.userId === userId)
    && merchant.practice.memberships.some((owner) => owner.userId === merchant.confirmedById)
    && squareBookingRouteReady(merchant, square, card))
}

/** Settings can publish a policy for a ready practitioner route. Each booking still needs the seller's policy consent. */
export function bookingPaymentModeRouteAvailable(practiceSquare: PracticeSquareMerchant | null,
  practitioners: PractitionerSquareRoute[], square: SquareConfig | null, stripeAvailable: boolean, card: boolean) {
  if (practiceSquare?.useForNewAppointments) return squareBookingRouteReady(practiceSquare, square, card)
  return stripeAvailable || hasPractitionerSquareRoute(practitioners, square, card)
}

/** Deposit settings require at least one collecting route confirmed by a current seller owner. */
export async function squareBookingDepositAvailable(db: Prisma.TransactionClient, practiceId: string, square: SquareConfig | null) {
  if (!square?.enabled) return false
  const practice = await db.practice.findUnique({
    where: { id: practiceId },
    select: { squareMerchant: true, memberships: {
      where: { role: { in: ["OWNER", "THERAPIST"] } },
      select: { userId: true, role: true, practitionerMerchantId: true, practitionerSquareMerchant: squareBookingPolicyRoute },
    } },
  })
  if (!practice) return false
  const merchant = practice.squareMerchant
  const hasPracticeRoute = merchant?.useForNewAppointments && squareBookingRouteReady(merchant, square, false)
    && practice.memberships.some(({ userId, role }) => role === "OWNER" && userId === merchant.confirmedById)
    && practice.memberships.some(({ practitionerMerchantId, practitionerSquareMerchant }) => !practitionerMerchantId && !practitionerSquareMerchant)
  return hasPracticeRoute || hasPractitionerSquareRoute(practice.memberships, square, false)
}
