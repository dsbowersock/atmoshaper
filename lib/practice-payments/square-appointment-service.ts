import "server-only"

import { after } from "next/server"
import { dispatchWaitlistCancellationReleases } from "@/lib/booking-waitlist-mail"
import { randomUUID } from "node:crypto"
import type { AppointmentSquarePayment, Prisma, PracticeSquareMerchant } from "@prisma/client"
import { calendarAccessForMember, calendarRequestLocationWhere } from "@/lib/calendar-location-permissions"
import { prisma } from "@/lib/prisma"
import { appointmentPilotReceiptScope, canAccessAppointmentPilotRecord, isCurrentAppointmentPilotActor } from "@/lib/practice-payments/pilot-access"
import { appointmentStripeAmount } from "./appointment-stripe-service"
import { lockBookingPrepayment, settleBookingPrepayment } from "./booking-prepayment-service"
import { bookingCreditPaymentSelect, bookingCreditReceiptSelect, giftCreditPaymentRemainder, squareBookingCreditMerchantKey } from "./booking-credits"
import { BOOKING_DEPOSIT_POLICY, FULL_PREPAYMENT_POLICY } from "./booking-prepayment"
import { CARD_RESERVE_POLICY } from "./booking-card-reserve"
import { originalSquareBookingLocation } from "./square-booking-policy"
import { pushCalendarEventToGoogleBestEffort } from "@/lib/calendar-sync-service"
import { authorizedSquareSeller, currentSquareOwner, lockSquarePractices, verifySquareCollection } from "./square-appointment-merchant"
import { readSquareEvent, squareCheckoutRequest, squareOrderMatches, squarePaymentOutcome, squareProviderId } from "./square-appointment-contract"
import { deleteSquarePaymentLink, SQUARE_PAYMENT_PATH, SquareInvalidCursorError, squareHostedUrl, squareRequest, type SquareConfig } from "./square-appointment-provider"

const appointmentSelect = {
  fixedLocationId: true, bookingLocation: true, bookingTimezone: true, bookingLocationAddress: true, bookingLocationHours: true,
  id: true, practiceId: true, status: true, startsAt: true, serviceName: true,
  originalMerchantPracticeId: true, originalMerchantLabel: true, originalSquareMerchantId: true, originalStripeMerchantId: true,
  servicePriceCents: true, serviceCurrency: true, bookingGroupId: true,
  serviceItems: { select: { servicePriceCents: true, serviceCurrency: true } },
  practice: { select: { timezone: true } },
  practiceClient: { select: { displayName: true, userId: true } },
  bookingGroup: { select: { practiceId: true, prepayment: true, creditRedemption: { select: { ...bookingCreditReceiptSelect, ...bookingCreditPaymentSelect } } } },
  departures: { where: { state: { notIn: ["RESOLVED", "CANCELLED"] } },
    select: { state: true, proposedMerchantPracticeId: true, proposedMerchantLabel: true } },
  stripePayment: { select: { appointmentId: true } },
  squarePayment: true,
} satisfies Prisma.AppointmentSelect

type Appointment = Prisma.AppointmentGetPayload<{ select: typeof appointmentSelect }>
type Consent = { merchantRef: string; amountCents: number; sellerName: string; locationName: string }
type Scope = { userId: string; practiceId?: string }
type VerifiedMerchant = PracticeSquareMerchant & { merchantId: string; locationId: string; sellerName: string; locationName: string }
type PaymentLink = { id?: string; order_id?: string; url?: string }
const PAYMENT_LINKS = "/v2/online-checkout/payment-links"
// Both policies charge a held amount through the same Square order and receipt.
const squareCheckoutHoldPolicies = [FULL_PREPAYMENT_POLICY, BOOKING_DEPOSIT_POLICY]
type SquareMoney = { amount?: number; currency?: string }
type Order = { state?: string; id?: string; reference_id?: string; location_id?: string; total_money?: SquareMoney; tenders?: { payment_id?: string }[] }
type Payment = { id?: string; order_id?: string; location_id?: string; status?: string; amount_money?: SquareMoney; total_money?: SquareMoney }

/** Current membership and the exact Square grant are checked in the appointment read. */
function squareAppointmentScope(scope: Scope, config: SquareConfig): Prisma.AppointmentWhereInput {
  const seller = { mode: config.mode, applicationId: config.applicationId }
  const base = { ...appointmentPilotReceiptScope(scope.practiceId ? "owner" : "buyer", scope.userId), originalStripeMerchantId: null }
  if (!scope.practiceId) return { ...base, practiceClient: { userId: scope.userId }, originalSquareMerchant: seller }
  const { userId, practiceId } = scope
  return { ...base, practiceId, OR: [
    { originalMerchantPracticeId: practiceId, originalSquareMerchant: { ...seller, practiceId,
      practice: { memberships: { some: { userId, role: "OWNER" } } } } },
    { originalSquareMerchant: { ...seller, grants: { some: { membership: {
      userId, practiceId, role: { in: ["OWNER", "STAFF"] },
    } } } } },
  ] }
}

/** Intersect the merchant's receipt authority with current Calendar visibility for reception reads. */
async function squareReceptionCalendarScope(db: Prisma.TransactionClient, scope: Scope): Promise<Prisma.AppointmentWhereInput> {
  if (!scope.practiceId) return {}
  const member = await db.practiceMembership.findUnique({
    where: { practiceId_userId: { practiceId: scope.practiceId, userId: scope.userId } },
    select: { role: true, calendarAccessOverride: true, practice: { select: { calendarRoleDefaults: true } } },
  })
  return calendarRequestLocationWhere(calendarAccessForMember(member ?? { role: "" }).view)
}

export async function loadSquareAppointment(scope: Scope, appointmentId: string, config: SquareConfig, db: Prisma.TransactionClient = prisma) {
  if (scope.practiceId && !canAccessAppointmentPilotRecord("owner", scope.userId, scope.practiceId)) return null
  const receiptScope = squareAppointmentScope(scope, config)
  // Both receipt and location authorization can require their own conjunction.
  const where = scope.practiceId
    ? { id: appointmentId, AND: [receiptScope, await squareReceptionCalendarScope(db, scope)] }
    : { id: appointmentId, ...receiptScope }
  const current = await db.appointment.findFirst({
    where,
    select: { ...appointmentSelect, originalSquareMerchant: true },
  })
  if (!current) return null
  const { originalSquareMerchant: merchant, ...appointment } = current
  return merchant && merchant.practiceId === appointment.originalMerchantPracticeId ? { appointment, merchant } : null
}

/** Independent merchants retain their overdue receipt references without seeing a departed practice's booking metadata. */
export async function listSquareMerchantReviewReceipts(userId: string, practiceId: string, config: SquareConfig, page = 1) {
  const pageSize = 30
  const rows = await prisma.appointmentSquarePayment.findMany({
    where: {
      bookingPrepayment: true, mode: config.mode, paidAt: { not: null }, paymentId: { not: null },
      merchant: { practiceId, applicationId: config.applicationId, practice: {
        independentOwnerId: userId, memberships: { some: { userId, role: "OWNER" } },
      } },
      appointment: { AND: [appointmentPilotReceiptScope("owner", userId), { practiceId: { not: practiceId } }],
        originalMerchantPracticeId: practiceId,
        bookingPrepaymentAnchor: { paymentProvider: "SQUARE", state: "PAID_REVIEW" } },
    },
    select: { id: true, paymentId: true, amountCents: true, paidAt: true },
    orderBy: [{ paidAt: "desc" }, { id: "desc" }], skip: (page - 1) * pageSize, take: pageSize + 1,
  })
  return { rows: rows.slice(0, pageSize), hasOlder: rows.length > pageSize }
}

/** The list includes only the recorded seller's balances and verified receipts. */
export async function listSquareAppointments(scope: Scope, config: SquareConfig, page = 1) {
  if (scope.practiceId && !canAccessAppointmentPilotRecord("owner", scope.userId, scope.practiceId)) return { rows: [], hasOlder: false }
  const pageSize = 30
  const rows = await prisma.appointment.findMany({
    where: { AND: [squareAppointmentScope(scope, config), await squareReceptionCalendarScope(prisma, scope), { OR: [
      { status: { in: scope.practiceId ? ["CONFIRMED", "COMPLETED"] : ["CONFIRMED"] },
        departures: { none: { state: "TRANSFERRED" } },
        OR: [{ bookingGroupId: null }, { bookingGroup: { prepayment: { is: null }, OR: [{ creditRedemption: { is: null } }, { creditRedemption: { giftState: "APPLIED", serviceAmountCents: { gt: prisma.bookingCreditRedemption.fields.amountCents } } }] } },
          { bookingGroup: { prepayment: { paymentProvider: "SQUARE", policyVersion: CARD_RESERVE_POLICY, state: "CONFIRMED" } } }] },
      ...(!scope.practiceId ? [{ bookingPrepaymentAnchor: { is: { paymentProvider: "SQUARE" } } }] : []),
      { squarePayment: { isNot: null } },
    ] }] },
    select: { id: true, startsAt: true, bookingTimezone: true, originalMerchantLabel: true, serviceName: true,
      practiceClient: { select: { displayName: true } }, practice: { select: { timezone: true } },
      squarePayment: { select: { paidAt: true, orderCanceledAt: true } } },
    orderBy: [{ startsAt: "desc" }, { id: "desc" }], skip: (page - 1) * pageSize, take: pageSize + 1,
  })
  return { rows: rows.slice(0, pageSize), hasOlder: rows.length > pageSize }
}

export function squareAppointmentQuote(appointment: Appointment, merchant: PracticeSquareMerchant, reception: boolean, allowIssuedCheckout = true) {
  const hold = appointment.bookingGroup?.prepayment
  const originalLocation = hold && originalSquareBookingLocation(hold, merchant)
  const squareScope = hold && originalLocation && originalLocation === merchant.locationId && hold.squareLocationName === merchant.locationName
  const activeHold = squareScope && squareCheckoutHoldPolicies.includes(hold.policyVersion)
    && !reception && hold.anchorAppointmentId === appointment.id && appointment.status === "REQUESTED"
    && hold.state === "AWAITING_PAYMENT" && hold.expiresAt && hold.expiresAt > new Date()
  const ordinary = (!hold || (squareScope && hold.policyVersion === CARD_RESERVE_POLICY && hold.state === "CONFIRMED"))
    && (appointment.status === "CONFIRMED" || (reception && appointment.status === "COMPLETED"))
  if ((!activeHold && !ordinary) || appointment.stripePayment
    || appointment.squarePayment?.paidAt || appointment.squarePayment?.orderCanceledAt
    || !appointment.originalMerchantLabel || !merchant.collectionEnabled || merchant.revokedAt
    || !merchant.merchantId || !merchant.locationId || !merchant.sellerName || !merchant.locationName
    || appointment.originalMerchantLabel !== merchant.sellerName
    || appointment.departures.some((departure) => departure.state === "TRANSFERRED"
      || ((!allowIssuedCheckout || !appointment.squarePayment?.dispatchStartedAt)
        && ((departure.proposedMerchantPracticeId && departure.proposedMerchantPracticeId !== appointment.originalMerchantPracticeId)
          || (departure.proposedMerchantLabel && departure.proposedMerchantLabel !== appointment.originalMerchantLabel))))) return null
  const credit = appointment.bookingGroup?.creditRedemption
  const serviceAmount = appointmentStripeAmount(appointment)
  const amountCents = credit
    ? giftCreditPaymentRemainder(credit, appointment.id, "SQUARE", merchant, squareBookingCreditMerchantKey(merchant))
    : activeHold ? hold.amountCents : serviceAmount
  if (credit && (credit.serviceAmountCents !== serviceAmount || (activeHold && hold.amountCents !== amountCents))) return null
  return amountCents === null ? null : { amountCents, merchant: merchant as VerifiedMerchant }
}

type CheckoutLockScope = Pick<Appointment, "practiceId" | "originalMerchantPracticeId" | "bookingGroupId">

async function lockSquareAppointment(tx: Prisma.TransactionClient, scope: Scope, appointmentId: string, config: SquareConfig,
  known?: CheckoutLockScope) {
  const initial = known ?? await tx.appointment.findFirst({ where: { id: appointmentId, ...squareAppointmentScope(scope, config) },
    select: { practiceId: true, originalMerchantPracticeId: true, bookingGroupId: true } })
  if (!initial?.originalMerchantPracticeId) return null
  await lockSquarePractices(tx, initial.practiceId, initial.originalMerchantPracticeId)
  if (initial.bookingGroupId) await lockBookingPrepayment(tx, initial.bookingGroupId)
  await tx.$queryRaw`SELECT id FROM "Appointment" WHERE id = ${appointmentId} FOR UPDATE`
  const current = await loadSquareAppointment(scope, appointmentId, config, tx)
  return current?.appointment.practiceId === initial.practiceId
    && current.appointment.originalMerchantPracticeId === initial.originalMerchantPracticeId
    && current.appointment.bookingGroupId === initial.bookingGroupId ? current : null
}

function quoteForConsent(current: Awaited<ReturnType<typeof loadSquareAppointment>>, consent: Consent, reception: boolean, allowIssuedCheckout = true) {
  if (!current) return null
  const quote = squareAppointmentQuote(current.appointment, current.merchant, reception, allowIssuedCheckout)
  return quote && quote.amountCents === consent.amountCents && quote.merchant.id === consent.merchantRef
    && quote.merchant.sellerName === consent.sellerName && quote.merchant.locationName === consent.locationName ? quote : null
}

function checkoutReturn(config: SquareConfig, id: string) {
  return config.origin + SQUARE_PAYMENT_PATH + "?operation=" + encodeURIComponent(id)
}

function operationMatches(existing: AppointmentSquarePayment, quote: NonNullable<ReturnType<typeof quoteForConsent>>, config: SquareConfig) {
  const { merchant, amountCents } = quote
  return existing.mode === config.mode && existing.merchantRef === merchant.id && existing.merchantId === merchant.merchantId
    && existing.locationId === merchant.locationId && existing.amountCents === amountCents && existing.currency === "USD"
    && existing.sellerName === merchant.sellerName
}

function getSquareOrder(config: SquareConfig, token: string, orderId: string) {
  return squareRequest<{ order?: Order }>(config, "/v2/orders/" + encodeURIComponent(orderId), token)
}

function getSquarePayment(config: SquareConfig, token: string, paymentId: string) {
  return squareRequest<{ payment?: Payment }>(config, "/v2/payments/" + encodeURIComponent(paymentId), token)
}

function linkDetails(config: SquareConfig, link?: PaymentLink) {
  const checkoutUrl = squareHostedUrl(config, link?.url)
  return link?.id && squareProviderId(link.id) && link.order_id && squareProviderId(link.order_id) && checkoutUrl
    ? { linkId: link.id, orderId: link.order_id, checkoutUrl } : null
}

const clearedSearch = { checkoutSearchCursor: null, checkoutSearchOffset: 0 }

/** Record a terminal canceled order after checking its tender evidence. */
async function closeCanceledSquareOrder(tx: Prisma.TransactionClient, operation: AppointmentSquarePayment, order: Order, verifiedUnpaid = false) {
  if (order.state !== "CANCELED" || !order.id
    || (!verifiedUnpaid && order.tenders !== undefined && (!Array.isArray(order.tenders) || order.tenders.length !== 0))) return false
  await tx.appointmentSquarePayment.update({ where: { id: operation.id }, data: {
    orderId: order.id, orderCanceledAt: new Date(), ...clearedSearch,
  } })
  if (operation.bookingPrepayment) await applySquareBookingReceipt(tx, operation, "EXPIRED")
  return true
}

/** Preflight is retryable. Only the request that commits the durable dispatch fence can send the POST. */
export async function openSquareAppointmentCheckout(config: SquareConfig, scope: Scope, appointmentId: string, consent: Consent) {
  if (!config.enabled) return null
  const reception = Boolean(scope.practiceId)
  const claim = await prisma.$transaction(async (tx) => {
    const current = await lockSquareAppointment(tx, scope, appointmentId, config)
    if (!current || !await isCurrentAppointmentPilotActor(tx, reception ? "owner" : "buyer", scope.userId,
      current.appointment.practiceId, current.merchant.practiceId,
      reception && !current.appointment.squarePayment?.dispatchStartedAt ? current.appointment.practiceClient : undefined)) return null
    const quote = quoteForConsent(current, consent, reception)
    if (!quote) return null
    const { merchant, amountCents } = quote
    const existing = current.appointment.squarePayment
    if (existing && !operationMatches(existing, quote, config)) return null
    const expiresAt = current.appointment.bookingGroup?.prepayment?.expiresAt
    const isPrepayment = squareCheckoutHoldPolicies.includes(current.appointment.bookingGroup?.prepayment?.policyVersion ?? "")
    if (existing?.dispatchStartedAt) {
      if (!existing.checkoutUrl || !existing.linkId || !existing.orderId) return null
      const token = await verifySquareCollection(tx, merchant, config)
      const { order } = await getSquareOrder(config, token, existing.orderId)
      if (!order || !squareOrderMatches(existing, order)) return null
      if (order.state === "CANCELED") {
        await closeCanceledSquareOrder(tx, existing, order)
        return null
      }
      if (isPrepayment && (!expiresAt || expiresAt <= new Date())) return null
      return { checkoutUrl: squareHostedUrl(config, existing.checkoutUrl) }
    }
    const prepared = existing ?? await tx.appointmentSquarePayment.create({ data: {
      id: randomUUID(), appointmentId, merchantRef: merchant.id, merchantId: merchant.merchantId,
      locationId: merchant.locationId, mode: config.mode, sellerName: merchant.sellerName,
      amountCents, currency: "USD", receptionPracticeId: scope.practiceId,
      bookingPrepayment: isPrepayment,
    } })
    const body = squareCheckoutRequest(prepared, checkoutReturn(config, prepared.id))
    const token = await verifySquareCollection(tx, merchant, config).catch(() => null)
    if (!token) return null
    const dispatchStartedAt = new Date()
    const fence = await tx.appointmentSquarePayment.updateMany({
      where: { id: prepared.id, dispatchStartedAt: null, linkId: null, orderId: null, paidAt: null },
      data: { dispatchStartedAt, receptionPracticeId: scope.practiceId ?? null },
    })
    return fence.count === 1 ? { prepared, body, token, dispatchStartedAt, lockScope: current.appointment, authorizedAt: merchant.authorizedAt, confirmedById: merchant.confirmedById } : null
  }, { timeout: 25_000 })
  if (!claim) return null
  if ("checkoutUrl" in claim) return claim.checkoutUrl

  // Recheck authority under the same locks after committing the fence. From the POST
  // onward, a rollback or lost reply leaves that fence intact for reconciliation.
  const { prepared, body, token, dispatchStartedAt, lockScope, authorizedAt, confirmedById } = claim
  return prisma.$transaction(async (tx) => {
    const current = await lockSquareAppointment(tx, scope, appointmentId, config, lockScope)
    const quote = quoteForConsent(current, consent, reception, false)
    const existing = current?.appointment.squarePayment
      ?? await tx.appointmentSquarePayment.findUnique({ where: { appointmentId } })
    const ownsFence = existing?.id === prepared.id && existing.dispatchStartedAt?.getTime() === dispatchStartedAt.getTime()
      && !existing.orderId && !existing.paidAt && !existing.linkId
    if (!ownsFence) return null
    if (!current || !quote || !await isCurrentAppointmentPilotActor(tx, reception ? "owner" : "buyer", scope.userId,
      current.appointment.practiceId, current.merchant.practiceId,
      reception ? current.appointment.practiceClient : undefined) || !operationMatches(existing, quote, config)
      || quote.merchant.authorizedAt?.getTime() !== authorizedAt?.getTime()
      || quote.merchant.confirmedById !== confirmedById
      || !confirmedById || !await currentSquareOwner(tx, quote.merchant.practiceId, confirmedById)) {
      // This request still owns the fence and has not called Square Checkout.
      await tx.appointmentSquarePayment.update({ where: { id: prepared.id }, data: { dispatchStartedAt: null } })
      return null
    }
    const { payment_link: link } = await squareRequest<{ payment_link?: PaymentLink }>(config, PAYMENT_LINKS, token, body)
    const details = linkDetails(config, link)
    if (!details) return null
    const { order } = await getSquareOrder(config, token, details.orderId)
    if (order?.id !== details.orderId || !squareOrderMatches(prepared, order)) return null
    await tx.appointmentSquarePayment.update({ where: { id: prepared.id }, data: details })
    if (order.state === "CANCELED") {
      await closeCanceledSquareOrder(tx, prepared, order)
      return null
    }
    const expiresAt = current?.appointment.bookingGroup?.prepayment?.expiresAt
    if (prepared.bookingPrepayment && (!expiresAt || expiresAt <= new Date())) return null
    return details.checkoutUrl
  }, { timeout: 25_000 })
}

/** A failed tender can be followed by payment using the original link. Only exact completion settles it. */
async function persistSquareOutcome(tx: Prisma.TransactionClient, operation: AppointmentSquarePayment,
  orderId: string, paymentId: string, outcome: "paid" | "unpaid") {
  await tx.appointmentSquarePayment.update({ where: { id: operation.id }, data: {
    orderId, ...((!operation.orderId || outcome === "paid") && clearedSearch),
    ...(outcome === "paid" && { paymentId, paidAt: new Date() }),
  } })
  return operation.bookingPrepayment && outcome === "paid" ? applySquareBookingReceipt(tx, operation, "PAID") : []
}

/** The booking group and its original receipt settle together. Failed link tenders can still be retried. */
async function applySquareBookingReceipt(tx: Prisma.TransactionClient, operation: AppointmentSquarePayment, outcome: "PAID" | "EXPIRED") {
  const hold = await tx.bookingPrepayment.findUnique({ where: { anchorAppointmentId: operation.appointmentId } })
  if (hold?.paymentProvider !== "SQUARE" || !squareCheckoutHoldPolicies.includes(hold.policyVersion)
    || hold.merchantRef !== operation.merchantRef || hold.merchantAccountId !== operation.merchantId
    || (hold.policyVersion === BOOKING_DEPOSIT_POLICY && hold.squareLocationId !== operation.locationId)
    || hold.livemode !== (operation.mode === "production") || hold.amountCents !== operation.amountCents) return []
  return settleBookingPrepayment(tx, await lockBookingPrepayment(tx, hold.bookingGroupId) ?? hold, outcome)
}

/** Bound each check to two pages and two order batches, resuming the provider cursor or an oversized page. */
async function findSquareCheckoutLink(tx: Prisma.TransactionClient, config: SquareConfig, token: string, operation: AppointmentSquarePayment) {
  let cursor = operation.checkoutSearchCursor
  let offset = operation.checkoutSearchOffset
  let batchesLeft = 2
  const seen = new Set([cursor])
  for (let page = 0; page < 2 && batchesLeft > 0; page++) {
    const params = new URLSearchParams({ limit: "100", ...(cursor ? { cursor } : {}) })
    const reply: { payment_links?: PaymentLink[]; cursor?: string } | null = await squareRequest<{
      payment_links?: PaymentLink[]; cursor?: string
    }>(config, PAYMENT_LINKS + "?" + params, token).catch((error: unknown) => {
      if (cursor && error instanceof SquareInvalidCursorError) return null
      throw error
    })
    const details = (Array.isArray(reply?.payment_links) ? reply.payment_links : [])
      .flatMap((link) => linkDetails(config, link) ?? [])
      .filter((link) => (!operation.orderId || link.orderId === operation.orderId)
        && (!operation.linkId || link.linkId === operation.linkId))
    while (batchesLeft > 0 && offset < details.length) {
      const batch = details.slice(offset, offset + 100)
      // The provider's order retrieval is a read and accepts at most 100 IDs.
      const { orders } = await squareRequest<{ orders?: Order[] }>(config, "/v2/orders/batch-retrieve", token,
        { location_id: operation.locationId, order_ids: [...new Set(batch.map((link) => link.orderId))] })
      const matches = batch.flatMap((link) => {
        const order = Array.isArray(orders) && orders.find((order) => order?.id === link.orderId && squareOrderMatches(operation, order))
        return order ? [{ link, order }] : []
      })
      if (matches.length > 1) return null
      if (matches.length === 1) {
        const [found] = matches
        await tx.appointmentSquarePayment.update({ where: { id: operation.id }, data: { ...found.link, ...clearedSearch } })
        return found
      }
      offset += batch.length
      batchesLeft--
    }
    if (offset < details.length) break
    const next = typeof reply?.cursor === "string" && reply.cursor && !seen.has(reply.cursor) ? reply.cursor : null
    cursor = next
    offset = 0
    if (!next) break
    seen.add(next)
  }
  if (cursor !== operation.checkoutSearchCursor || offset !== operation.checkoutSearchOffset) {
    await tx.appointmentSquarePayment.update({ where: { id: operation.id }, data: {
      checkoutSearchCursor: cursor, checkoutSearchOffset: offset,
    } })
  }
  return null
}

const expiryBatchSize = 3
const expiryRetryMs = 5 * 60_000
type ExpiryCandidate = { id: string; appointmentId: string; appointment: CheckoutLockScope }
type ExpiryResult = "closed" | "paidReview" | "pending" | "manualReview" | "skipped"

/** The job derives both lock scopes from the frozen booking and original seller. */
async function lockSquareExpiry(tx: Prisma.TransactionClient, config: SquareConfig, candidate: ExpiryCandidate) {
  const { appointmentId, appointment: { practiceId, originalMerchantPracticeId, bookingGroupId } } = candidate
  if (!originalMerchantPracticeId || !bookingGroupId) return null
  await lockSquarePractices(tx, practiceId, originalMerchantPracticeId)
  const hold = await lockBookingPrepayment(tx, bookingGroupId)
  await tx.$queryRaw`SELECT id FROM "Appointment" WHERE id = ${appointmentId} FOR UPDATE`
  const appointment = await tx.appointment.findFirst({
    where: { id: appointmentId, originalStripeMerchantId: null },
    select: { ...appointmentSelect, originalSquareMerchant: true },
  })
  const operation = appointment?.squarePayment
  const merchant = appointment?.originalSquareMerchant
  if (!appointment || !merchant || !operation || !hold?.expiresAt || hold.expiresAt > new Date()
    || (hold.state !== "AWAITING_PAYMENT" && hold.state !== "RELEASED")
    || !squareCheckoutHoldPolicies.includes(hold.policyVersion) || hold.anchorAppointmentId !== appointmentId
    || appointment.practiceId !== practiceId || appointment.bookingGroup?.practiceId !== practiceId
    || appointment.bookingGroupId !== bookingGroupId || appointment.originalMerchantPracticeId !== originalMerchantPracticeId
    || merchant.practiceId !== originalMerchantPracticeId || merchant.applicationId !== config.applicationId || merchant.mode !== config.mode
    || operation.id !== candidate.id || !operation.bookingPrepayment || operation.receptionPracticeId || !operation.dispatchStartedAt
    || operation.paidAt || (operation.orderCanceledAt && (!operation.expiryDeleteStartedAt || !operation.expiryCheckAfter))
    || operation.mode !== config.mode || operation.currency !== "USD"
    || operation.amountCents !== hold.amountCents || operation.merchantRef !== merchant.id || operation.merchantId !== merchant.merchantId
    || originalSquareBookingLocation(hold, merchant) !== operation.locationId) return null
  return { operation, merchant, hold }
}

type ExpiryScope = NonNullable<Awaited<ReturnType<typeof lockSquareExpiry>>>

/** Inspect every bounded, order-bound tender before treating a link as unpaid. */
async function readSquareExpiryOrder(config: SquareConfig, token: string, operation: AppointmentSquarePayment) {
  if (!operation.orderId) return null
  const { order } = await getSquareOrder(config, token, operation.orderId)
  if (!order || !squareOrderMatches(operation, order)) return null
  if (order.tenders !== undefined && (!Array.isArray(order.tenders) || order.tenders.length > 5)) return null
  const ids = new Set<string>()
  for (const tender of order.tenders ?? []) {
    if (!tender?.payment_id || !squareProviderId(tender.payment_id)) return null
    ids.add(tender.payment_id)
  }
  const results = await Promise.allSettled([...ids].map(async (id) => ({
    id, outcome: squarePaymentOutcome(operation, order, (await getSquarePayment(config, token, id)).payment, id),
  })))
  const paid = results.flatMap((result) => result.status === "fulfilled" && result.value.outcome === "paid" ? [result.value.id] : [])
  if (paid.length === 1) return { order, paidId: paid[0], unpaid: false }
  return { order, unpaid: results.every((result) => result.status === "fulfilled" && result.value.outcome === "unpaid") }
}

async function settleSquareExpiryOrder(tx: Prisma.TransactionClient, operation: AppointmentSquarePayment,
  result: Awaited<ReturnType<typeof readSquareExpiryOrder>>): Promise<ExpiryResult | null> {
  if (result?.paidId && operation.orderId) {
    await persistSquareOutcome(tx, operation, operation.orderId, result.paidId, "paid")
    return "paidReview"
  }
  if (result?.unpaid && result.order.state === "CANCELED" && operation.orderCanceledAt) {
    // One delayed reread covers tender projection lag after the immediate
    // canceled-order response. Later receipts can still arrive by webhook.
    await tx.appointmentSquarePayment.update({ where: { id: operation.id }, data: { expiryCheckAfter: null } })
    return "skipped"
  }
  if (result?.unpaid && await closeCanceledSquareOrder(tx, operation, result.order, true)) return "closed"
  return null
}

/** An expired hold releases locally even when Square cannot be reached. */
async function prepareSquareExpiry(tx: Prisma.TransactionClient, config: SquareConfig, current: ExpiryScope) {
  let { operation } = current
  if (operation.expiryCheckAfter && operation.expiryCheckAfter > new Date()) return "skipped" as const
  await settleBookingPrepayment(tx, current.hold, "EXPIRED")
  await tx.appointmentSquarePayment.update({ where: { id: operation.id },
    data: { expiryCheckAfter: new Date(Date.now() + expiryRetryMs) } })
  const retry = operation.expiryDeleteStartedAt ? "manualReview" as const : "pending" as const
  const token = await authorizedSquareSeller(tx, current.merchant, config).catch(() => null)
  if (!token) return retry
  if ((!operation.orderId || !operation.linkId) && !operation.expiryDeleteStartedAt) {
    const found = await findSquareCheckoutLink(tx, config, token, operation).catch(() => null)
    if (found) operation = { ...operation, ...found.link }
  }
  const before = await readSquareExpiryOrder(config, token, operation).catch(() => null)
  const settled = await settleSquareExpiryOrder(tx, operation, before)
  if (settled) return settled
  if (retry === "manualReview" || !before?.unpaid || !["DRAFT", "OPEN"].includes(before.order.state ?? "")
    || !operation.orderId || !operation.linkId || !squareProviderId(operation.linkId)) return retry
  const { payment_link: link } = await squareRequest<{ payment_link?: PaymentLink }>(config,
    PAYMENT_LINKS + "/" + encodeURIComponent(operation.linkId), token).catch(() => ({ payment_link: undefined }))
  if (link?.id !== operation.linkId || link.order_id !== operation.orderId) return retry
  const startedAt = new Date()
  await tx.appointmentSquarePayment.update({ where: { id: operation.id }, data: { expiryDeleteStartedAt: startedAt } })
  return { startedAt, linkId: operation.linkId, orderId: operation.orderId, expiresAt: current.hold.expiresAt?.getTime() }
}

async function expireSquareBookingPrepayment(config: SquareConfig, candidate: ExpiryCandidate): Promise<ExpiryResult> {
  const prepared = await prisma.$transaction(async (tx) => {
    const current = await lockSquareExpiry(tx, config, candidate)
    return current ? prepareSquareExpiry(tx, config, current) : "skipped"
  }, { timeout: 55_000 })
  if (typeof prepared === "string") return prepared

  // Commit the attempt before DELETE. A lost reply or process failure leaves
  // the row available for read-only recovery through this worker and webhooks.
  return prisma.$transaction(async (tx) => {
    const current = await lockSquareExpiry(tx, config, candidate)
    const operation = current?.operation
    if (!current || !operation || operation.orderCanceledAt
      || operation.expiryDeleteStartedAt?.getTime() !== prepared.startedAt.getTime()
      || operation.linkId !== prepared.linkId || operation.orderId !== prepared.orderId
      || current.hold.expiresAt?.getTime() !== prepared.expiresAt) return "skipped"
    const token = await authorizedSquareSeller(tx, current.merchant, config).catch(() => null)
    const before = token ? await readSquareExpiryOrder(config, token, operation).catch(() => null) : null
    if (!token || !before?.unpaid || !["DRAFT", "OPEN"].includes(before.order.state ?? "")) {
      // This invocation still owns the claim and has made no cancellation call.
      await tx.appointmentSquarePayment.update({ where: { id: operation.id }, data: { expiryDeleteStartedAt: null } })
      return await settleSquareExpiryOrder(tx, operation, before) ?? "pending"
    }
    const reply = await deleteSquarePaymentLink(config, token, prepared.linkId).catch(() => null)
    const after = await readSquareExpiryOrder(config, token, operation).catch(() => null)
    // Even an unsuccessful DELETE can race a receipt. The reread determines
    // the booking outcome, and an unexpected reply never targets another link.
    const settled = await settleSquareExpiryOrder(tx, operation, after)
    if (settled) return settled
    return reply?.id === prepared.linkId && reply.cancelled_order_id === prepared.orderId ? "pending" : "manualReview"
  }, { timeout: 50_000 })
}

/** Select a bounded batch by the persisted deadline, independent of any browser visit. */
export async function expireSquareBookingPrepayments(config: SquareConfig) {
  const now = new Date()
  const candidates = await prisma.appointmentSquarePayment.findMany({
    where: {
      mode: config.mode, merchant: { applicationId: config.applicationId }, bookingPrepayment: true,
      dispatchStartedAt: { not: null }, paidAt: null, receptionPracticeId: null,
      AND: [{ OR: [{ orderCanceledAt: null }, { expiryDeleteStartedAt: { not: null }, expiryCheckAfter: { not: null } }] }],
      OR: [{ expiryCheckAfter: null }, { expiryCheckAfter: { lte: now } }],
      appointment: {
        bookingGroupId: { not: null }, originalMerchantPracticeId: { not: null }, originalStripeMerchantId: null,
        bookingPrepaymentAnchor: { paymentProvider: "SQUARE", policyVersion: { in: squareCheckoutHoldPolicies },
          expiresAt: { lte: now }, state: { in: ["AWAITING_PAYMENT", "RELEASED"] } },
      },
    },
    orderBy: [{ expiryCheckAfter: { sort: "asc", nulls: "first" } }, { id: "asc" }], take: expiryBatchSize,
    select: { id: true, appointmentId: true, appointment: { select: {
      practiceId: true, originalMerchantPracticeId: true, bookingGroupId: true,
    } } },
  })
  const results = await Promise.allSettled(candidates.map((candidate) => expireSquareBookingPrepayment(config, candidate)))
  const counts = { closed: 0, paidReview: 0, pending: 0, manualReview: 0, skipped: 0, failed: 0 }
  for (const result of results) {
    if (result.status === "fulfilled") counts[result.value]++
    else counts.failed++
  }
  return counts
}

/** An explicitly requested status check repairs only the existing operation using its original seller. */
export async function refreshSquareAppointmentStatus(config: SquareConfig, scope: Scope, appointmentId: string) {
  const confirmed = await prisma.$transaction(async (tx) => {
    const current = await lockSquareAppointment(tx, scope, appointmentId, config)
    const operation = current?.appointment.squarePayment
    if (!current || !operation?.dispatchStartedAt || operation.paidAt || operation.orderCanceledAt) return
    const { merchant } = current
    if (operation.mode !== config.mode || operation.merchantRef !== merchant.id || operation.merchantId !== merchant.merchantId) return
    const token = await authorizedSquareSeller(tx, merchant, config)
    const found = operation.orderId ? null : await findSquareCheckoutLink(tx, config, token, operation)
    const orderId = operation.orderId ?? found?.link.orderId
    if (!orderId) return
    const order = found?.order ?? (await getSquareOrder(config, token, orderId)).order
    if (order?.id !== orderId || !squareOrderMatches(operation, order)) return
    if (await closeCanceledSquareOrder(tx, operation, order)) return
    const ids = Array.isArray(order.tenders) ? order.tenders.flatMap((tender) =>
      tender?.payment_id && squareProviderId(tender.payment_id) ? [tender.payment_id] : []) : []
    const candidates = await Promise.allSettled([...new Set(ids)].slice(0, 5).map(async (id) => ({
      id, outcome: squarePaymentOutcome(operation, order, (await getSquarePayment(config, token, id)).payment, id),
    })))
    const paid = candidates.flatMap((entry) => entry.status === "fulfilled" && entry.value.outcome === "paid" ? entry.value.id : [])
    if (paid.length === 1) {
      return persistSquareOutcome(tx, operation, orderId, paid[0], "paid")
    } else if (!operation.checkoutUrl && !found && order.state !== "CANCELED") {
      await findSquareCheckoutLink(tx, config, token, operation)
    }
  }, { timeout: 45_000 })
  await Promise.all((confirmed ?? []).map((id) => pushCalendarEventToGoogleBestEffort(id)))
  if (confirmed?.length) after(() => dispatchWaitlistCancellationReleases(confirmed))
}

export async function locateSquareReturn(config: SquareConfig, userId: string, id: string) {
  if (!/^[a-f0-9-]{36}$/.test(id)) return null
  const operation = await prisma.appointmentSquarePayment.findFirst({ where: { id, mode: config.mode },
    select: { appointmentId: true, receptionPracticeId: true, appointment: { select: { practiceId: true } } } })
  if (!operation) return null
  const { appointmentId, receptionPracticeId } = operation
  if (receptionPracticeId && await loadSquareAppointment({ userId, practiceId: receptionPracticeId }, appointmentId, config)) {
    return { appointmentId, practiceId: receptionPracticeId }
  }
  if (await loadSquareAppointment({ userId }, appointmentId, config)) return { appointmentId, practiceId: undefined }
  const practiceId = operation.appointment.practiceId
  const reception = !receptionPracticeId && await loadSquareAppointment({ userId, practiceId }, appointmentId, config)
  return reception ? { appointmentId, practiceId } : null
}

type SquareSignal = NonNullable<ReturnType<typeof readSquareEvent>>

/** Verify using the recorded seller's credentials, including recovery after a lost link reply. */
export async function reconcileSquareAppointmentEvent(config: SquareConfig, signal: SquareSignal) {
  const { merchantId, eventId, paymentId, orderId, type } = signal
  const revocation = type === "oauth.authorization.revoked"
  if (!revocation && ((type !== "payment.updated" && type !== "payment.created") || !paymentId || !orderId)) return
  const key = { mode: config.mode, eventId }
  const merchant = await prisma.practiceSquareMerchant.findFirst({ where: { merchantId, mode: config.mode, applicationId: config.applicationId },
    select: { practiceId: true } })
  if (!merchant) return
  // Resolve the booking scope before taking merchant and source locks in canonical order.
  const known = orderId && await prisma.appointmentSquarePayment.findUnique({
    where: { mode_orderId: { mode: config.mode, orderId } },
    select: { merchantId: true, bookingPrepayment: true, appointment: { select: { practiceId: true } } },
  })
  const sourcePracticeId = known && known.bookingPrepayment && known.merchantId === merchantId ? known.appointment.practiceId : undefined
  const confirmed = await prisma.$transaction(async (tx) => {
    await lockSquarePractices(tx, sourcePracticeId ?? merchant.practiceId, sourcePracticeId ? merchant.practiceId : undefined)
    const current = await tx.practiceSquareMerchant.findUniqueOrThrow({ where: { practiceId: merchant.practiceId } })
    if (current.merchantId !== merchantId || current.mode !== config.mode || current.applicationId !== config.applicationId
      || await tx.appointmentSquareEvent.findUnique({ where: { mode_eventId: key } })) return
    if (revocation) {
      const eventAt = new Date(signal.revokedAt ?? "")
      if (!Number.isFinite(eventAt.getTime())) return
      if ((!current.authorizedAt || eventAt >= current.authorizedAt) && (!current.revokedAt || eventAt >= current.revokedAt)) {
        await tx.practiceSquareMerchant.update({ where: { practiceId: current.practiceId }, data: {
          revokedAt: eventAt, collectionEnabled: false, cardReserveAuthorized: false, encryptedAccessToken: null, encryptedRefreshToken: null, tokenExpiresAt: null,
        } })
      }
      await tx.appointmentSquareEvent.create({ data: key })
      return
    }

    if (!paymentId || !orderId) return
    // Merchant scope plus order binding prevents unrelated Square activity from
    // triggering settlement. Unbound claims may still have created an order.
    if (!await tx.appointmentSquarePayment.findFirst({ where: { merchantRef: current.id, mode: config.mode, dispatchStartedAt: { not: null },
      OR: [{ orderId }, { orderId: null }] }, select: { id: true } })) return
    const token = await authorizedSquareSeller(tx, current, config)
    const { order } = await getSquareOrder(config, token, orderId)
    if (!order || order.id !== orderId) throw new Error("Square did not verify the requested order.")
    if (!squareProviderId(order.reference_id)) return
    const operation = await tx.appointmentSquarePayment.findFirst({ where: {
      id: order.reference_id, merchantRef: current.id, merchantId, mode: config.mode, dispatchStartedAt: { not: null },
    } })
    if (!operation || (operation.orderId && operation.orderId !== orderId)
      || (signal.locationId && signal.locationId !== operation.locationId)) return
    // A lost link may leave the order unbound. Prepayments take both practice locks
    // before any settlement; capture this binding and let the same signed event retry.
    if (!sourcePracticeId && operation.bookingPrepayment) {
      if (!squareOrderMatches(operation, order)) return
      if (!operation.orderId) await persistSquareOutcome(tx, operation, orderId, paymentId, "unpaid")
      return "retry" as const
    }
    let events: string[] = []
    if (!operation.paidAt || operation.paymentId !== paymentId) {
      const { payment } = await getSquarePayment(config, token, paymentId)
      const outcome = squarePaymentOutcome(operation, order, payment, paymentId)
      if (!outcome) {
        // Let Square retry a valid signal when its authoritative read has not converged.
        throw new Error("Square has not verified the payment outcome.")
      }
      if (operation.paidAt && outcome === "paid") throw new Error("Square reported a conflicting receipt.")
      if (!operation.paidAt) events = await persistSquareOutcome(tx, operation, orderId, paymentId, outcome)
    }
    await tx.appointmentSquareEvent.create({ data: key })
    return events
  }, { timeout: 32_000 })
  if (confirmed === "retry") throw new Error("Square booking payment binding is ready for reconciliation.")
  await Promise.all((confirmed ?? []).map((id) => pushCalendarEventToGoogleBestEffort(id)))
  if (confirmed?.length) after(() => dispatchWaitlistCancellationReleases(confirmed))
}
