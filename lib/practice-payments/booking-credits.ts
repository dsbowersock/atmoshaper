import "server-only"

import { createHash } from "node:crypto"
import type { Prisma, PracticeSquareMerchant, PracticeStripeMerchant } from "@prisma/client"
import { appointmentMerchantTerms, practiceStripeMerchantSelection } from "@/lib/practice-appointment-ownership"
import { prisma } from "@/lib/prisma"
import { squareBookingSellerKey } from "./square-booking-policy"
import { creditCancellationPolicyKey, readCreditCancellationPolicy } from "./booking-credit-cancellation"
import { bookingCreditCurrency, giftCreditAmountDue, type BookingCreditReceipt, type BookingCreditSelection, type BookingCreditTarget, type BookingCreditTerms } from "./booking-credit-terms"

const MIN_GIFT_PAYMENT_CENTS = 50

type Db = Prisma.TransactionClient
type Merchant = {
  practiceId: string
  label: string
  key: string
  provider: "PRACTICE" | "STRIPE" | "SQUARE"
  ref: string
}

function merchantKey(parts: string[]) {
  return createHash("sha256").update(JSON.stringify(parts)).digest("hex")
}

/** The recorded seller fingerprint also protects a remaining payment against a reconnected account. */
export function stripeBookingCreditMerchantKey(stripe: Pick<PracticeStripeMerchant, "practiceId" | "id" | "accountId" | "livemode" | "sellerIdentityKey">) {
  return stripe.accountId ? merchantKey([stripe.practiceId, "STRIPE", stripe.id, stripe.accountId,
    stripe.livemode ? "live" : "test", stripe.sellerIdentityKey ?? ""]) : null
}

export function squareBookingCreditMerchantKey(square: PracticeSquareMerchant) {
  const seller = squareBookingSellerKey(square)
  return seller ? merchantKey([square.practiceId, "SQUARE", seller]) : null
}

export const bookingCreditPaymentSelect = {
  commitmentId: true, merchantPracticeId: true, merchantProvider: true, merchantRef: true, merchantKey: true,
  giftState: true, amountCents: true, serviceAmountCents: true, currency: true,
} satisfies Prisma.BookingCreditRedemptionSelect

type PaymentCredit = Prisma.BookingCreditRedemptionGetPayload<{ select: typeof bookingCreditPaymentSelect }>

/** Charge only the stored USD remainder for this commitment and original seller. */
export function giftCreditPaymentRemainder(credit: PaymentCredit, appointmentId: string,
  provider: "STRIPE" | "SQUARE", seller: { id: string; practiceId: string }, sellerKey: string | null) {
  if (!credit.giftState || credit.giftState === "RELEASED" || credit.serviceAmountCents === null
    || credit.commitmentId !== appointmentId || credit.merchantPracticeId !== seller.practiceId
    || credit.merchantProvider !== provider || credit.merchantRef !== seller.id || credit.merchantKey !== sellerKey
    || credit.currency !== "USD") return null
  const due = credit.serviceAmountCents - credit.amountCents
  return due >= MIN_GIFT_PAYMENT_CENTS ? due : null
}

/** Bind the original business and its exact payment account, independently of collection availability. */
export async function bookingCreditMerchant(
  db: Db, terms: ReturnType<typeof appointmentMerchantTerms>,
): Promise<Merchant | null> {
  const { originalMerchantPracticeId: practiceId, originalMerchantLabel: label } = terms
  if (terms.originalSquareMerchantId) {
    const square = await db.practiceSquareMerchant.findUnique({ where: { id: terms.originalSquareMerchantId } })
    const key = square && squareBookingCreditMerchantKey(square)
    return key && square.practiceId === practiceId
      ? { practiceId, label, provider: "SQUARE", ref: square.id, key } : null
  }
  if (terms.originalStripeMerchantId) {
    const stripe = await db.practiceStripeMerchant.findUnique({ where: { id: terms.originalStripeMerchantId },
      select: { id: true, practiceId: true, accountId: true, sellerIdentityKey: true, livemode: true } })
    const key = stripe && stripeBookingCreditMerchantKey(stripe)
    return key && stripe.practiceId === practiceId
      ? { practiceId, label, provider: "STRIPE", ref: stripe.id, key } : null
  }
  return { practiceId, label, provider: "PRACTICE", ref: practiceId, key: merchantKey([practiceId, "PRACTICE"]) }
}

/** Paid individual class seats use the same practice-owned business as group checkout. */
export async function classCreditMerchant(db: Db, practiceId: string) {
  const practice = await db.practice.findUnique({
    where: { id: practiceId }, select: { id: true, name: true, stripeMerchant: practiceStripeMerchantSelection },
  })
  return practice?.stripeMerchant?.accountId ? bookingCreditMerchant(db, appointmentMerchantTerms(practice, null)) : null
}

export function listAvailableBookingCredits(practiceId: string, purchaserUserId: string, target: BookingCreditTarget) {
  return prisma.bookingCredit.findMany({
    where: { practiceId, purchaserUserId, target, OR: [{ remainingUnits: { gt: 0 } }, { remainingCents: { gt: 0 } }] },
    orderBy: [{ createdAt: "asc" }, { id: "asc" }],
    select: { id: true, label: true, kind: true, remainingUnits: true, remainingCents: true, target: true, serviceVariantId: true, merchantKey: true, currency: true },
  })
}

export const bookingCreditReceiptSelect = {
  creditId: true, amountCents: true, currency: true, remainingUnits: true, reviewedPaymentPolicy: true,
  remainingCents: true, serviceAmountCents: true, giftState: true,
  cancellationPolicy: true, cancellationOutcome: true, creditRestoredAt: true,
  credit: { select: { label: true, kind: true } },
} satisfies Prisma.BookingCreditRedemptionSelect

type Receipt = Prisma.BookingCreditRedemptionGetPayload<{ select: typeof bookingCreditReceiptSelect }>

export function bookingCreditReceipt(receipt: Receipt): BookingCreditReceipt {
  const { amountCents, currency, remainingUnits, remainingCents, serviceAmountCents, giftState, credit } = receipt
  const cancellationPolicy = readCreditCancellationPolicy(receipt.cancellationPolicy)
  return { amountCents, currency, remainingUnits, ...credit,
    ...(giftState && remainingCents != null && serviceAmountCents != null && { remainingCents, serviceAmountCents, giftState }),
    ...(cancellationPolicy && { cancellationPolicy }),
    ...(receipt.cancellationOutcome && { cancellation: receipt.creditRestoredAt ? "restored" : "retained" }),
  }
}

export function matchesBookingCreditSelection(receipt: Receipt, selection: BookingCreditSelection) {
  return receipt.creditId === selection.id && receipt.amountCents === selection.amountCents && receipt.currency === selection.currency
    && creditCancellationPolicyKey(readCreditCancellationPolicy(receipt.cancellationPolicy)) === selection.cancellationPolicyKey
    && (receipt.serviceAmountCents ?? undefined) === selection.serviceAmountCents
    && (receipt.remainingCents == null ? undefined : receipt.remainingCents + receipt.amountCents) === selection.remainingCents
}

export class BookingCreditUnavailableError extends Error {}

/**
 * Commit the reviewed credit inside the booking transaction. The conditional write locks the
 * credit across both appointment and class writers, even for different dates.
 */
export async function redeemBookingCredit(tx: Db, input: {
  practiceId: string
  userId: string
  selection: BookingCreditSelection
  terms: Omit<BookingCreditTerms, "merchantKey">
  merchant: Merchant | null
  commitment: { bookingGroupId: string; appointmentId: string; reviewedPaymentPolicy: string; reserveGift?: boolean }
    | { classEnrollmentId: string; classId: string }
}) {
  const { selection, terms, merchant, practiceId, userId, commitment } = input
  const gift = selection.serviceAmountCents !== undefined
  if (!terms.serviceVariantId || !merchant || merchant.practiceId !== practiceId
    || terms.amountCents !== (selection.serviceAmountCents ?? selection.amountCents)
    || bookingCreditCurrency(terms.currency) !== selection.currency
    || (gift && (terms.target !== "APPOINTMENT" || !("appointmentId" in commitment)
      || !selection.remainingCents || selection.amountCents !== Math.min(selection.remainingCents, terms.amountCents)))) {
    throw new BookingCreditUnavailableError()
  }
  // Only hosted checkout needs the processor minimum. In-person collection can settle smaller remainders.
  const due = giftCreditAmountDue(selection)
  if ("appointmentId" in commitment && commitment.reserveGift && due > 0 && due < MIN_GIFT_PAYMENT_CENTS) {
    throw new BookingCreditUnavailableError()
  }

  // The practice lock serializes the settings writer even when this practice has no policy row yet.
  await tx.$queryRaw`SELECT id FROM "BookingPolicy" WHERE "practiceId" = ${practiceId} FOR SHARE`
  const policyRow = await tx.bookingPolicy.findUnique({ where: { practiceId }, select: { creditCancellationPolicy: true } })
  const cancellationPolicy = readCreditCancellationPolicy(policyRow?.creditCancellationPolicy)
  if (creditCancellationPolicyKey(cancellationPolicy) !== selection.cancellationPolicyKey) throw new BookingCreditUnavailableError()

  const [balance] = await tx.bookingCredit.updateManyAndReturn({
    where: { id: selection.id, practiceId, purchaserUserId: userId, target: terms.target,
      merchantKey: merchant.key, merchantProvider: merchant.provider, merchantRef: merchant.ref, currency: selection.currency,
      ...(gift ? { kind: "GIFT", remainingCents: selection.remainingCents }
        : { kind: { in: ["PASS", "PACKAGE"] }, serviceVariantId: terms.serviceVariantId, remainingUnits: { gt: 0 } }),
    },
    data: gift ? { remainingCents: { decrement: selection.amountCents } } : { remainingUnits: { decrement: 1 } },
    select: { id: true, remainingUnits: true, remainingCents: true },
  })
  if (!balance) throw new BookingCreditUnavailableError()

  const recorded = await tx.bookingCreditRedemption.create({
    data: {
      creditId: balance.id, remainingUnits: balance.remainingUnits, target: terms.target,
      merchantPracticeId: merchant.practiceId, merchantLabel: merchant.label, merchantKey: merchant.key,
      merchantProvider: merchant.provider, merchantRef: merchant.ref,
      amountCents: selection.amountCents, currency: selection.currency,
      ...(cancellationPolicy && { cancellationPolicy }),
      ...(gift && "appointmentId" in commitment && {
        remainingCents: balance.remainingCents, serviceAmountCents: selection.serviceAmountCents,
        giftState: commitment.reserveGift ? "RESERVED" : "APPLIED",
      }),
      ...("appointmentId" in commitment ? {
        bookingGroupId: commitment.bookingGroupId, commitmentId: commitment.appointmentId,
        targetId: commitment.appointmentId, reviewedPaymentPolicy: commitment.reviewedPaymentPolicy,
      } : {
        classEnrollmentId: commitment.classEnrollmentId, commitmentId: commitment.classEnrollmentId, targetId: commitment.classId,
      }),
    },
    select: bookingCreditReceiptSelect,
  })
  return bookingCreditReceipt(recorded)
}

/** Close an uncommitted gift reservation once while holding the booking payment lock. */
export async function finishGiftCreditReservation(tx: Db, bookingGroupId: string, confirmed: boolean) {
  const [reservation] = await tx.bookingCreditRedemption.updateManyAndReturn({
    where: { bookingGroupId, giftState: "RESERVED" },
    data: { giftState: confirmed ? "APPLIED" : "RELEASED" },
    select: { creditId: true, amountCents: true },
  })
  if (!confirmed && reservation) {
    await tx.bookingCredit.update({
      where: { id: reservation.creditId },
      data: { remainingCents: { increment: reservation.amountCents } },
    })
  }
}
