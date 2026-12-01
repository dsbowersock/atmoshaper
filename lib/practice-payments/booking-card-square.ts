import "server-only"

import { createHash, randomUUID } from "node:crypto"
import type { BookingPrepayment, PracticeSquareMerchant, Prisma } from "@prisma/client"
import { prisma } from "@/lib/prisma"
import { appointmentPilotReceiptScope, isCurrentAppointmentPilotActor } from "@/lib/practice-payments/pilot-access"
import { pushCalendarEventToGoogleBestEffort } from "@/lib/calendar-sync-service"
import { CARD_RESERVE_POLICY } from "./booking-card-reserve"
import { lockBookingPrepayment, settleBookingCardReserve } from "./booking-prepayment-service"
import { authorizedSquareSeller, lockSquarePractices, verifySquareCollection } from "./square-appointment-merchant"
import { squareCardCustomerAuthorized, squareProviderId, squareSavedCardMatches } from "./square-appointment-contract"
import { SquareCardRejectedError, squareRequest, verifySquareToken, type SquareConfig } from "./square-appointment-provider"
import { originalSquareBookingLocation, squareBookingRouteReady } from "./square-booking-policy"

type Db = Prisma.TransactionClient
type ConsentInput = { termsKey: string; sellerKey: string }
type Card = { id?: string; enabled?: boolean; customer_id?: string; reference_id?: string; merchant_id?: string }
type Customer = { id?: string; reference_id?: string }

function clientSquareCardHold(appointmentId: string, userId: string, db: Db) {
  return db.bookingPrepayment.findFirst({
    where: { anchorAppointmentId: appointmentId, paymentProvider: "SQUARE", policyVersion: CARD_RESERVE_POLICY,
      bookingGroup: { createdById: userId, practiceClient: { userId } },
      anchorAppointment: { ...appointmentPilotReceiptScope("buyer", userId), practiceClient: { userId }, originalSquareMerchantId: { not: null } } },
    include: { cardConsent: true, anchorAppointment: { select: {
      practiceId: true, status: true, originalMerchantPracticeId: true, originalSquareMerchant: true,
    } } },
  })
}

/** Read only the checkout belonging to the frozen seller and original application. */
export function originalSquareCardHold(hold: BookingPrepayment, merchant: PracticeSquareMerchant, config: SquareConfig) {
  return Boolean(hold.policyVersion === CARD_RESERVE_POLICY && hold.state === "AWAITING_PAYMENT"
    && hold.expiresAt && hold.expiresAt > new Date() && originalSquareBookingLocation(hold, merchant)
    && merchant.applicationId === config.applicationId && merchant.mode === config.mode)
}

/** New card setup must still match the business and location shown for consent. */
export function currentSquareCardHold(hold: BookingPrepayment, merchant: PracticeSquareMerchant, config: SquareConfig,
  sellerName: string | null | undefined) {
  return originalSquareCardHold(hold, merchant, config) && squareBookingRouteReady(merchant, config, true)
    && hold.squareLocationId === merchant.locationId && hold.squareLocationName === merchant.locationName
    && sellerName === merchant.sellerName
}

async function withClientSquareHold<T>(appointmentId: string, userId: string, apply: (
  tx: Db, hold: NonNullable<Awaited<ReturnType<typeof clientSquareCardHold>>>, merchant: PracticeSquareMerchant,
) => Promise<T>) {
  const initial = await clientSquareCardHold(appointmentId, userId, prisma)
  const anchor = initial?.anchorAppointment
  if (!initial || !anchor?.originalMerchantPracticeId) throw new Error("Card setup is unavailable.")
  const sellerPracticeId = anchor.originalMerchantPracticeId
  return prisma.$transaction(async (tx) => {
    await lockSquarePractices(tx, anchor.practiceId, sellerPracticeId)
    await lockBookingPrepayment(tx, initial.bookingGroupId)
    const hold = await clientSquareCardHold(appointmentId, userId, tx)
    const seller = hold?.anchorAppointment.originalSquareMerchant
    if (!hold || !seller || seller.practiceId !== sellerPracticeId || hold.anchorAppointment.practiceId !== anchor.practiceId) {
      throw new Error("Card setup is unavailable.")
    }
    return apply(tx, hold, seller)
  }, { timeout: 25_000 })
}

async function cardSetupSeller(tx: Db, merchant: PracticeSquareMerchant, config: SquareConfig) {
  const token = await verifySquareCollection(tx, merchant, config)
  const scopes = await verifySquareToken(config, token, merchant.merchantId!)
  if (!squareCardCustomerAuthorized(scopes)) throw new Error("Square card setup permission is unavailable.")
  return token
}

function verifyActiveConsent(
  hold: NonNullable<Awaited<ReturnType<typeof clientSquareCardHold>>>, merchant: PracticeSquareMerchant,
  config: SquareConfig, consent: ConsentInput,
) {
  const saved = hold.cardConsent
  if (!saved || hold.anchorAppointment.status !== "REQUESTED" || !currentSquareCardHold(hold, merchant, config, saved.sellerName)
    || saved.termsKey !== consent.termsKey || hold.sellerIdentityKey !== consent.sellerKey) {
    throw new Error("Review the current booking and collecting business before saving a card.")
  }
  return saved
}

/** Save a tokenized card after a deliberate buyer action. A lost reply is recovered by the exact card reference. */
export async function saveSquareBookingCard(config: SquareConfig, userId: string, appointmentId: string,
  consent: ConsentInput, nonce: string) {
  const setup = await withClientSquareHold(appointmentId, userId, async (tx, hold, merchant) => {
    if (!await isCurrentAppointmentPilotActor(tx, "buyer", userId, hold.anchorAppointment.practiceId, merchant.practiceId)) {
      throw new Error("Card setup is unavailable.")
    }
    const saved = verifyActiveConsent(hold, merchant, config, consent)
    if (saved.dispatchStartedAt) return null
    const setupRef = saved.squareSetupRef ?? randomUUID()
    if (!saved.squareSetupRef) await tx.bookingCardConsent.update({ where: { bookingGroupId: hold.bookingGroupId }, data: {
      squareSetupRef: setupRef, authorizedAt: new Date(),
    } })
    return setupRef
  })
  if (!setup) return
  const claim = await withClientSquareHold(appointmentId, userId, async (tx, hold, merchant) => {
    if (!await isCurrentAppointmentPilotActor(tx, "buyer", userId, hold.anchorAppointment.practiceId, merchant.practiceId)) {
      throw new Error("Card setup is unavailable.")
    }
    const saved = verifyActiveConsent(hold, merchant, config, consent)
    if (saved.dispatchStartedAt || saved.squareSetupRef !== setup) return null
    const token = await cardSetupSeller(tx, merchant, config)
    // Square requires a name field for customer creation. Keep the entry booking-scoped and neutral.
    const reference = createHash("sha256").update("square-booking-customer:" + hold.bookingGroupId).digest("hex")
    const { customer } = saved.customerId ? { customer: { id: saved.customerId, reference_id: reference } }
      : await squareRequest<{ customer?: Customer }>(config, "/v2/customers", token, {
        idempotency_key: "customer-" + setup, company_name: "AtmoShaper customer", reference_id: reference,
      })
    if (!customer?.id || !squareProviderId(customer.id) || customer.reference_id !== reference) {
      throw new Error("Square could not verify the booking customer.")
    }
    if (!currentSquareCardHold(hold, merchant, config, saved.sellerName)) return null
    const dispatchStartedAt = new Date()
    await tx.bookingCardConsent.update({ where: { bookingGroupId: hold.bookingGroupId }, data: {
      customerId: customer.id, dispatchStartedAt,
    } })
    return { customerId: customer.id, dispatchStartedAt, grantAt: merchant.authorizedAt?.getTime(), token }
  })
  if (!claim) return

  const confirmed = await withClientSquareHold(appointmentId, userId, async (tx, hold, merchant) => {
    const saved = hold.cardConsent
    if (saved?.squareSetupRef !== setup || saved.dispatchStartedAt?.getTime() !== claim.dispatchStartedAt.getTime()) return []
    // No provider write has happened yet if current buyer, authorization or deadline fails this second check.
    if (hold.anchorAppointment.status !== "REQUESTED" || !currentSquareCardHold(hold, merchant, config, saved.sellerName)
      || merchant.authorizedAt?.getTime() !== claim.grantAt) {
      await tx.bookingCardConsent.update({ where: { bookingGroupId: hold.bookingGroupId }, data: { dispatchStartedAt: null } })
      return []
    }
    try {
      const { card } = await squareRequest<{ card?: Card }>(config, "/v2/cards", claim.token, {
        idempotency_key: setup, source_id: nonce, card: { customer_id: claim.customerId, reference_id: setup },
      })
      if (!card?.id || !squareSavedCardMatches(card, claim.customerId, setup, merchant.merchantId)) {
        throw new Error("Square could not verify the saved card.")
      }
      return recordSquareCard(tx, hold, card.id)
    } catch (error) {
      if (!(error instanceof SquareCardRejectedError)) throw error
      await tx.bookingCardConsent.update({ where: { bookingGroupId: hold.bookingGroupId }, data: {
        squareSetupRef: null, dispatchStartedAt: null, authorizedAt: null,
      } })
      return "declined" as const
    }
  })
  if (confirmed === "declined") throw new Error("Square declined to save the card.")
  await Promise.all(confirmed.map((id) => pushCalendarEventToGoogleBestEffort(id)))
}

async function recordSquareCard(tx: Db, hold: BookingPrepayment, cardId: string) {
  const confirmed = await settleBookingCardReserve(tx, hold, "SAVED")
  if (confirmed.length) await tx.bookingCardConsent.update({ where: { bookingGroupId: hold.bookingGroupId }, data: {
    squareCardId: cardId, verifiedAt: new Date(),
  } })
  return confirmed
}

/** Recover a committed provider save by its booking-scoped reference. A missing card never confirms a booking. */
export async function checkSquareBookingCard(config: SquareConfig, userId: string, appointmentId: string) {
  const confirmed = await withClientSquareHold(appointmentId, userId, async (tx, hold, merchant) => {
    const saved = hold.cardConsent
    if (!saved?.customerId || !saved.squareSetupRef || !saved.dispatchStartedAt || saved.verifiedAt
      || !originalSquareCardHold(hold, merchant, config)) return []
    const token = await authorizedSquareSeller(tx, merchant, config)
    const query = new URLSearchParams({ customer_id: saved.customerId, reference_id: saved.squareSetupRef })
    const { cards, cursor } = await squareRequest<{ cards?: Card[]; cursor?: string }>(config, "/v2/cards?" + query, token)
    if (cursor) return []
    const matches = (Array.isArray(cards) ? cards : []).filter((card) =>
      squareSavedCardMatches(card, saved.customerId, saved.squareSetupRef, merchant.merchantId))
    return matches.length === 1 && matches[0].id ? recordSquareCard(tx, hold, matches[0].id) : []
  })
  await Promise.all(confirmed.map((id) => pushCalendarEventToGoogleBestEffort(id)))
}
