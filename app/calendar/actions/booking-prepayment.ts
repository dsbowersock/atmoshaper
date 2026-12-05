"use server"

import { redirect } from "next/navigation"
import { prisma } from "@/lib/prisma"
import { canAccessAppointmentPilotRecord, canStartAppointmentPilotPayment, canStartPublicStripeAppointmentPayment, canStartStripeAppointmentPayment } from "@/lib/practice-payments/pilot-access"
import { practitionerPrepaymentKey, prepaymentDeadline, stripeBookingDepositAvailable } from "@/lib/practice-payments/booking-prepayment-service"
import { appointmentStripeCreationConfig, publicStripeBookingReady } from "@/lib/practice-payments/stripe-appointment-provider"
import { cardReservePolicy, practiceCardReserveTerms } from "@/lib/practice-payments/booking-card-reserve"
import { practitionerCardReserveKey } from "@/lib/practice-payments/card-reserve-settings"
import { squareConfig } from "@/lib/practice-payments/square-appointment-provider"
import { bookingPaymentModeRouteAvailable, squareBookingDepositAvailable, squareBookingPolicyRoute, squarePractitionerPolicyKey } from "@/lib/practice-payments/square-booking-policy"
import { bookingDepositPolicy } from "@/lib/practice-payments/booking-prepayment"
import { parseMoneyCents } from "@/lib/practice-payments/domain"
import { currentUserId, fieldString, lockCalendarOperatorAccess } from "./access"
import { revalidateCalendarRoutes } from "./revalidation"

export type BookingPaymentPolicyResult = { status: "idle" | "saved" | "error"; message?: string }

/** Save the selected policy and only the terms that apply to it. */
export async function savePracticeBookingPaymentMode(
  _previous: BookingPaymentPolicyResult, formData: FormData,
): Promise<BookingPaymentPolicyResult> {
  const userId = await currentUserId()
  const practiceId = fieldString(formData, "practiceId")
  const mode = fieldString(formData, "bookingPaymentMode")
  if (mode !== "PAY_AT_APPOINTMENT" && mode !== "FULL_PREPAYMENT" && mode !== "CARD_TO_RESERVE" && mode !== "DEPOSIT") {
    return { status: "error", message: "Choose a booking payment policy." }
  }
  if (!(mode === "PAY_AT_APPOINTMENT" ? canAccessAppointmentPilotRecord("owner", userId, practiceId)
    : canStartStripeAppointmentPayment("owner", userId, practiceId))) {
    return { status: "error", message: "Booking payment settings are unavailable for this practice." }
  }
  const publicStripe = canStartPublicStripeAppointmentPayment(userId, practiceId)
  const square = publicStripe ? null : squareConfig()
  const stripe = appointmentStripeCreationConfig()
  const stripeAvailable = Boolean(stripe)
  if (mode !== "PAY_AT_APPOINTMENT" && ((!stripeAvailable && !(square?.enabled && (mode !== "CARD_TO_RESERVE" || square.cardReserveEnabled)))
    || !prepaymentDeadline(new Date(Date.now() + 86_400_000)))) {
    return { status: "error", message: "Online payment needs a configured payment account and checkout hold." }
  }
  const numberField = (name: string) => {
    const value = fieldString(formData, name)
    return /^\d{1,4}$/.test(value) ? Number(value) : Number.NaN
  }
  const moneyField = (name: string) => {
    try {
      return parseMoneyCents(fieldString(formData, name))
    } catch {
      return Number.NaN
    }
  }
  let depositSettings: Parameters<typeof bookingDepositPolicy>[0] | undefined
  if (mode === "DEPOSIT") {
    const kind = fieldString(formData, "depositKind")
    // A value such as 25.50 represents either $25.50 or 25.50% and stores as an integer.
    const amount = moneyField("depositValue")
    depositSettings = {
      bookingDepositFixedCents: kind === "fixed" ? amount : null,
      bookingDepositBasisPoints: kind === "percent" ? amount : null,
    }
    if (!bookingDepositPolicy(depositSettings)) {
      return { status: "error", message: "Enter a fixed deposit of at least $0.50 or a percentage from 0.01 to 99.99." }
    }
  }
  const terms = mode === "CARD_TO_RESERVE" ? {
    feeCents: moneyField("cardReserveFee"),
    cancelHours: numberField("cardReserveCancelHours"), graceMinutes: numberField("cardReserveGraceMinutes"),
  } : null
  if (terms && !cardReservePolicy(terms)) {
    return { status: "error", message: "Enter a fee of at least $0.50, a notice of 0 to 720 hours, and a grace period of 0 to 1,440 minutes." }
  }
  // Allow time for both Stripe account projections when verifying a public seller.
  const options = publicStripe && mode !== "PAY_AT_APPOINTMENT" ? { timeout: 20_000 } : undefined
  const practice = await prisma.$transaction(async (tx) => {
    await lockCalendarOperatorAccess(tx, practiceId, userId, ["OWNER"])
    if (publicStripe && mode !== "PAY_AT_APPOINTMENT") {
      if (!stripe || !await stripeBookingDepositAvailable(tx, practiceId, stripe.livemode, true)
        || !await publicStripeBookingReady(tx, practiceId, stripe)) return null
    } else if (mode === "DEPOSIT") {
      if (!await squareBookingDepositAvailable(tx, practiceId, square)
        && (!stripe || !await stripeBookingDepositAvailable(tx, practiceId, stripe.livemode))) return null
    } else if (mode !== "PAY_AT_APPOINTMENT") {
      const current = await tx.practiceSquareMerchant.findUnique({ where: { practiceId } })
      const practitioners = !current?.useForNewAppointments && !stripeAvailable ? await tx.practiceMembership.findMany({
        where: { practiceId, role: { in: ["OWNER", "THERAPIST"] }, practitionerSquareMerchantId: { not: null } },
        select: { userId: true, role: true, practitionerSquareMerchant: squareBookingPolicyRoute },
      }) : []
      if (!bookingPaymentModeRouteAvailable(current, practitioners, square, stripeAvailable, mode === "CARD_TO_RESERVE")) return null
    }
    return tx.practice.update({ where: { id: practiceId }, data: {
      bookingPaymentMode: mode,
      ...depositSettings,
      ...(terms && { cardReserveFeeCents: terms.feeCents, cardReserveCancelHours: terms.cancelHours,
        cardReserveGraceMinutes: terms.graceMinutes, waiveWaitlistBookingFees: fieldString(formData, "waiveWaitlistBookingFees") === "on" }),
    } })
  }, options).catch(() => undefined)
  if (practice === undefined) {
    return { status: "error", message: "Your booking payment policy could not be saved. Refresh the page and try again." }
  }
  if (!practice) {
    return { status: "error", message: "The collecting business is unavailable for this payment policy. Review its payment settings." }
  }
  revalidateCalendarRoutes(practice.slug)
  return { status: "saved", message: "Booking payment policy saved." }
}

/** Only the routed practitioner can accept prepayment terms for their own collecting business. */
export async function acceptPractitionerPrepaymentPolicy(formData: FormData) {
  const userId = await currentUserId()
  const practiceId = fieldString(formData, "practiceId")
  const displayedPolicyKey = fieldString(formData, "policyKey")
  await prisma.$transaction(async (tx) => {
    await lockCalendarOperatorAccess(tx, practiceId, userId, ["THERAPIST", "OWNER"])
    const where = { practiceId_userId: { practiceId, userId } }
    const member = await tx.practiceMembership.findUnique({ where, include: {
      practice: true,
      practitionerSquareMerchant: { include: { practice: { select: { independentOwnerId: true, memberships: {
        where: { userId, role: "OWNER" }, select: { id: true },
      } } } } },
      practitionerMerchant: { include: { practice: { select: { memberships: {
        where: { userId, role: "OWNER" }, select: { id: true },
      } } } } },
    } })
    const merchant = member?.practitionerMerchant
    const square = member?.practitionerSquareMerchant
    const startPayment = square ? canStartAppointmentPilotPayment : canStartStripeAppointmentPayment
    if (!startPayment("owner", userId, practiceId, (square ?? merchant)?.practiceId ?? null)) {
      throw new Error("Booking payment settings are unavailable.")
    }
    const squareOwner = square?.practice.independentOwnerId === userId && Boolean(square?.practice.memberships.length)
    const requiresDeposit = member?.practice.bookingPaymentMode === "DEPOSIT"
    const deposit = requiresDeposit && bookingDepositPolicy(member.practice)
    const currentPolicyKey = (!requiresDeposit || deposit) && (square
      ? squareOwner && squarePractitionerPolicyKey(square, deposit || undefined)
      : merchant?.practice.memberships.length && practitionerPrepaymentKey(merchant, deposit || undefined))
    if (!currentPolicyKey || currentPolicyKey !== displayedPolicyKey) {
      throw new Error("Review the current collecting business and payment policy.")
    }
    await tx.practiceMembership.update({ where, data: requiresDeposit
      ? { depositPolicyKey: currentPolicyKey } : { prepaymentPolicyKey: currentPolicyKey } })
  })
  redirect("/calendar/booking?practice=" + encodeURIComponent(practiceId))
}

/** A practice Owner cannot accept the proposed fee terms on the independent seller's behalf. */
export async function acceptPractitionerCardReservePolicy(formData: FormData) {
  const userId = await currentUserId()
  const practiceId = fieldString(formData, "practiceId")
  const displayedKey = fieldString(formData, "policyKey")
  await prisma.$transaction(async (tx) => {
    const where = { practiceId_userId: { practiceId, userId } }
    const route = await tx.practiceMembership.findUnique({ where, select: {
      practitionerMerchant: { select: { practiceId: true } },
      practitionerSquareMerchant: { select: { practiceId: true } },
    } })
    const sellerPracticeId = route?.practitionerSquareMerchant?.practiceId ?? route?.practitionerMerchant?.practiceId
    if (!sellerPracticeId) throw new Error("Review the collecting business and its card reserve terms.")
    const startPayment = route?.practitionerSquareMerchant ? canStartAppointmentPilotPayment : canStartStripeAppointmentPayment
    if (!startPayment("owner", userId, practiceId, sellerPracticeId)) throw new Error("Booking payment settings are unavailable.")
    await tx.$queryRaw`SELECT id FROM "Practice" WHERE id IN (${practiceId}, ${sellerPracticeId}) ORDER BY id FOR NO KEY UPDATE`
    await lockCalendarOperatorAccess(tx, practiceId, userId, ["THERAPIST", "OWNER"])
    const member = await tx.practiceMembership.findUnique({ where, include: {
      practice: true,
      practitionerSquareMerchant: { include: { practice: { select: { independentOwnerId: true, memberships: {
        where: { userId, role: "OWNER" }, select: { id: true },
      } } } } },
      practitionerMerchant: { include: { practice: { include: { memberships: {
        where: { userId, role: "OWNER" }, select: { id: true },
      } } } } },
    } })
    if (!member) throw new Error("Review the collecting business and its card reserve terms.")
    const square = member.practitionerSquareMerchant
    const merchant = square ?? member.practitionerMerchant
    const terms = practiceCardReserveTerms(member.practice)
    const key = square ? squarePractitionerPolicyKey(square, terms)
      : member.practitionerMerchant && practitionerCardReserveKey(member.practitionerMerchant, terms)
    if (!merchant || merchant.practiceId !== sellerPracticeId || merchant.practice.independentOwnerId !== userId
      || !merchant.practice.memberships.length || !key || key !== displayedKey || member.practice.bookingPaymentMode !== "CARD_TO_RESERVE") {
      throw new Error("Review the current collecting business and its card reserve terms.")
    }
    await tx.practiceMembership.update({ where, data: { cardReservePolicyKey: key } })
  })
  redirect("/calendar/booking?practice=" + encodeURIComponent(practiceId))
}
