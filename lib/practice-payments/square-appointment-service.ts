import "server-only"
import { randomUUID } from "node:crypto"
import type { Prisma, PracticeSquareMerchant } from "@prisma/client"
import { prisma } from "@/lib/prisma"
import { appointmentStripeAmount } from "./appointment-stripe-service"
import { lockBookingPrepayment } from "./booking-prepayment-service"
import { authorizedSquareSeller, lockSquarePractices, verifySquareCollection } from "./square-appointment-merchant"
import { readSquareEvent, squareCheckoutRequest, squarePaymentMatches, squareProviderId } from "./square-appointment-contract"
import { SQUARE_PAYMENT_PATH, squareHostedUrl, squareRequest, type SquareConfig } from "./square-appointment-provider"

const appointmentSelect = {
  id: true, practiceId: true, status: true, startsAt: true, serviceName: true,
  originalMerchantPracticeId: true, originalMerchantLabel: true, originalSquareMerchantId: true, originalStripeMerchantId: true,
  servicePriceCents: true, serviceCurrency: true, bookingGroupId: true,
  serviceItems: { select: { servicePriceCents: true, serviceCurrency: true } },
  practice: { select: { timezone: true } },
  practiceClient: { select: { displayName: true } },
  bookingGroup: { select: { prepayment: { select: { state: true } } } },
  departures: { where: { state: { notIn: ["RESOLVED", "CANCELLED"] } },
    select: { state: true, proposedMerchantPracticeId: true, proposedMerchantLabel: true } },
  stripePayment: { select: { appointmentId: true } },
  squarePayment: true,
} satisfies Prisma.AppointmentSelect

type Appointment = Prisma.AppointmentGetPayload<{ select: typeof appointmentSelect }>
type Consent = { merchantRef: string; amountCents: number; sellerName: string; locationName: string }
type Scope = { userId: string; practiceId?: string }
type VerifiedMerchant = PracticeSquareMerchant & { merchantId: string; locationId: string; sellerName: string; locationName: string }
type CheckoutLink = { payment_link?: { id?: string; order_id?: string; url?: string } }
type SquareMoney = { amount?: number; currency?: string }
type Order = { id?: string; reference_id?: string; location_id?: string; total_money?: SquareMoney }
type Payment = { id?: string; order_id?: string; location_id?: string; status?: string; amount_money?: SquareMoney; total_money?: SquareMoney }

/** Current membership and the exact Square grant are checked in the appointment read. */
function squareAppointmentScope(scope: Scope, config: SquareConfig): Prisma.AppointmentWhereInput {
  const seller = { mode: config.mode, applicationId: config.applicationId }
  const base = { originalStripeMerchantId: null }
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

export async function loadSquareAppointment(scope: Scope, appointmentId: string, config: SquareConfig, db: Prisma.TransactionClient = prisma) {
  const current = await db.appointment.findFirst({
    where: { id: appointmentId, ...squareAppointmentScope(scope, config) },
    select: { ...appointmentSelect, originalSquareMerchant: true },
  })
  if (!current) return null
  const { originalSquareMerchant: merchant, ...appointment } = current
  return merchant && merchant.practiceId === appointment.originalMerchantPracticeId ? { appointment, merchant } : null
}

/** The list includes only the recorded seller's balances and verified receipts. */
export async function listSquareAppointments(scope: Scope, config: SquareConfig, page = 1) {
  const pageSize = 30
  const rows = await prisma.appointment.findMany({
    where: { AND: [squareAppointmentScope(scope, config), { OR: [
      { status: { in: scope.practiceId ? ["CONFIRMED", "COMPLETED"] : ["CONFIRMED"] },
        departures: { none: { state: "TRANSFERRED" } },
        OR: [{ bookingGroupId: null }, { bookingGroup: { prepayment: { is: null } } }] },
      { squarePayment: { isNot: null } },
    ] }] },
    select: { id: true, startsAt: true, originalMerchantLabel: true, serviceName: true,
      practiceClient: { select: { displayName: true } }, practice: { select: { timezone: true } },
      squarePayment: { select: { paidAt: true } } },
    orderBy: [{ startsAt: "desc" }, { id: "desc" }], skip: (page - 1) * pageSize, take: pageSize + 1,
  })
  return { rows: rows.slice(0, pageSize), hasOlder: rows.length > pageSize }
}

export function squareAppointmentQuote(appointment: Appointment, merchant: PracticeSquareMerchant, reception: boolean) {
  if ((appointment.status !== "CONFIRMED" && !(reception && appointment.status === "COMPLETED"))
    || appointment.bookingGroup?.prepayment || appointment.stripePayment || appointment.squarePayment?.paidAt
    || !appointment.originalMerchantLabel || !merchant.collectionEnabled || merchant.revokedAt
    || !merchant.merchantId || !merchant.locationId || !merchant.sellerName || !merchant.locationName
    || appointment.originalMerchantLabel !== merchant.sellerName
    || appointment.departures.some((departure) => departure.state === "TRANSFERRED"
      || (departure.proposedMerchantPracticeId && departure.proposedMerchantPracticeId !== appointment.originalMerchantPracticeId)
      || (departure.proposedMerchantLabel && departure.proposedMerchantLabel !== appointment.originalMerchantLabel))) return null
  const amountCents = appointmentStripeAmount(appointment)
  return amountCents === null ? null : { amountCents, merchant: merchant as VerifiedMerchant }
}

async function lockSquareAppointment(tx: Prisma.TransactionClient, scope: Scope, appointmentId: string, config: SquareConfig) {
  const initial = await tx.appointment.findFirst({ where: { id: appointmentId, ...squareAppointmentScope(scope, config) },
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

function quoteForConsent(current: Awaited<ReturnType<typeof loadSquareAppointment>>, consent: Consent, reception: boolean) {
  if (!current) return null
  const quote = squareAppointmentQuote(current.appointment, current.merchant, reception)
  return quote && quote.amountCents === consent.amountCents && quote.merchant.id === consent.merchantRef
    && quote.merchant.sellerName === consent.sellerName && quote.merchant.locationName === consent.locationName ? quote : null
}

function checkoutReturn(config: SquareConfig, id: string) {
  return config.origin + SQUARE_PAYMENT_PATH + "?operation=" + encodeURIComponent(id)
}

/** One durable claim per appointment. Ambiguous POSTs never get a replacement or automatic replay. */
export async function openSquareAppointmentCheckout(config: SquareConfig, scope: Scope, appointmentId: string, consent: Consent) {
  if (!config.enabled) return null
  const id = randomUUID()
  const prepared = await prisma.$transaction(async (tx) => {
    const current = await lockSquareAppointment(tx, scope, appointmentId, config)
    const quote = quoteForConsent(current, consent, Boolean(scope.practiceId))
    if (!current || !quote) return null
    const { merchant, amountCents } = quote
    const existing = current.appointment.squarePayment
    if (existing && (existing.mode !== config.mode || existing.merchantRef !== merchant.id
      || existing.merchantId !== merchant.merchantId || existing.locationId !== merchant.locationId
      || existing.amountCents !== amountCents || existing.sellerName !== merchant.sellerName)) return null
    if (existing) {
      if (!existing.checkoutUrl || !existing.linkId || !existing.orderId) return null
      await verifySquareCollection(tx, merchant, config)
      return existing
    }
    return tx.appointmentSquarePayment.create({ data: { id, appointmentId, merchantRef: merchant.id,
      merchantId: merchant.merchantId, locationId: merchant.locationId, mode: config.mode, sellerName: merchant.sellerName,
      amountCents, currency: "USD", receptionPracticeId: scope.practiceId } })
  }, { timeout: 25_000 })
  if (!prepared || prepared.id !== id) return squareHostedUrl(config, prepared?.checkoutUrl)

  // Hold the same authority locks through dispatch. Other callers can recover a persisted
  // URL, but cannot send the POST while this owner holds the only fresh claim.
  const result = await prisma.$transaction(async (tx) => {
    const current = await lockSquareAppointment(tx, scope, appointmentId, config)
    const quote = quoteForConsent(current, consent, Boolean(scope.practiceId))
    if (current?.appointment.squarePayment?.paidAt) return null
    const token = quote && current?.appointment.squarePayment?.id === id
      ? await verifySquareCollection(tx, quote.merchant, config).catch(() => null) : null
    if (!token) {
      // Only this request owns the unspent claim. After any POST, keep it for reconciliation.
      await tx.appointmentSquarePayment.deleteMany({ where: { id, linkId: null, orderId: null, paidAt: null } })
      return null
    }
    const { payment_link: link } = await squareRequest<CheckoutLink>(config, "/v2/online-checkout/payment-links",
      token, squareCheckoutRequest(prepared, checkoutReturn(config, id)))
    const checkoutUrl = squareHostedUrl(config, link?.url)
    if (!link?.id || !squareProviderId(link.id) || !link.order_id || !squareProviderId(link.order_id) || !checkoutUrl) return null
    await tx.appointmentSquarePayment.update({ where: { id }, data: { linkId: link.id, orderId: link.order_id, checkoutUrl } })
    return checkoutUrl
  }, { timeout: 32_000 })
  return result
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
  await prisma.$transaction(async (tx) => {
    await lockSquarePractices(tx, merchant.practiceId)
    const current = await tx.practiceSquareMerchant.findUniqueOrThrow({ where: { practiceId: merchant.practiceId } })
    if (current.merchantId !== merchantId || current.mode !== config.mode || current.applicationId !== config.applicationId
      || await tx.appointmentSquareEvent.findUnique({ where: { mode_eventId: key } })) return
    if (revocation) {
      const eventAt = new Date(signal.createdAt ?? "")
      if (!Number.isFinite(eventAt.getTime())) return
      if (!current.authorizedAt || eventAt.getTime() + 999 >= current.authorizedAt.getTime()) {
        await tx.practiceSquareMerchant.update({ where: { practiceId: current.practiceId }, data: {
          revokedAt: eventAt, collectionEnabled: false, encryptedAccessToken: null, encryptedRefreshToken: null, tokenExpiresAt: null,
        } })
      }
      await tx.appointmentSquareEvent.create({ data: key })
      return
    }

    if (!paymentId || !orderId) return
    // Merchant scope plus order binding prevents unrelated Square activity from
    // triggering settlement. Unbound claims may still have created an order.
    if (!await tx.appointmentSquarePayment.findFirst({ where: { merchantRef: current.id, mode: config.mode,
      OR: [{ orderId }, { orderId: null }] }, select: { id: true } })) return
    const token = await authorizedSquareSeller(tx, current, config)
    const { order } = await squareRequest<{ order?: Order }>(config, "/v2/orders/" + encodeURIComponent(orderId), token)
    if (!order || order.id !== orderId) throw new Error("Square did not verify the requested order.")
    if (!squareProviderId(order.reference_id)) return
    const operation = await tx.appointmentSquarePayment.findFirst({ where: {
      id: order.reference_id, merchantRef: current.id, merchantId, mode: config.mode,
    } })
    if (!operation || (operation.orderId && operation.orderId !== orderId)
      || (signal.locationId && signal.locationId !== operation.locationId)) return
    if (!operation.paidAt) {
      const { payment } = await squareRequest<{ payment?: Payment }>(config, "/v2/payments/" + encodeURIComponent(paymentId), token)
      if (!payment || !squarePaymentMatches(operation, order, payment, paymentId)) {
        // Let Square retry a valid signal when its authoritative read has not converged.
        throw new Error("Square has not verified the complete payment.")
      }
      await tx.appointmentSquarePayment.update({ where: { id: operation.id }, data: {
        orderId, paymentId, paidAt: new Date(),
      } })
    } else if (operation.paymentId !== paymentId) {
      throw new Error("Square reported a conflicting receipt.")
    }
    await tx.appointmentSquareEvent.create({ data: key })
  }, { timeout: 32_000 })
}
