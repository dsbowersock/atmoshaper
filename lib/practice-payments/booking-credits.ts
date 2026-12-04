import "server-only"

import { createHash } from "node:crypto"
import type { Prisma } from "@prisma/client"
import { appointmentMerchantTerms, practiceStripeMerchantSelection } from "@/lib/practice-appointment-ownership"
import { prisma } from "@/lib/prisma"
import { squareBookingSellerKey } from "./square-booking-policy"
import { bookingCreditCurrency, type BookingCreditReceipt, type BookingCreditSelection, type BookingCreditTarget, type BookingCreditTerms } from "./booking-credit-terms"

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

/** Bind the original business and its exact payment account, independently of collection availability. */
export async function bookingCreditMerchant(
  db: Db, terms: ReturnType<typeof appointmentMerchantTerms>,
): Promise<Merchant | null> {
  const { originalMerchantPracticeId: practiceId, originalMerchantLabel: label } = terms
  if (terms.originalSquareMerchantId) {
    const square = await db.practiceSquareMerchant.findUnique({ where: { id: terms.originalSquareMerchantId } })
    const seller = square && squareBookingSellerKey(square)
    return seller && square.practiceId === practiceId
      ? { practiceId, label, provider: "SQUARE", ref: square.id, key: merchantKey([practiceId, "SQUARE", seller]) } : null
  }
  if (terms.originalStripeMerchantId) {
    const stripe = await db.practiceStripeMerchant.findUnique({ where: { id: terms.originalStripeMerchantId },
      select: { id: true, practiceId: true, accountId: true, sellerIdentityKey: true, livemode: true } })
    return stripe?.practiceId === practiceId && stripe.accountId
      ? { practiceId, label, provider: "STRIPE", ref: stripe.id, key: merchantKey([practiceId, "STRIPE", stripe.id, stripe.accountId,
        stripe.livemode ? "live" : "test", stripe.sellerIdentityKey ?? ""]) } : null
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
    where: { practiceId, purchaserUserId, target, remainingUnits: { gt: 0 } },
    orderBy: [{ createdAt: "asc" }, { id: "asc" }],
    select: { id: true, label: true, kind: true, remainingUnits: true, target: true, serviceVariantId: true, merchantKey: true, currency: true },
  })
}

export const bookingCreditReceiptSelect = {
  creditId: true, amountCents: true, currency: true, remainingUnits: true, reviewedPaymentPolicy: true,
  credit: { select: { label: true, kind: true } },
} satisfies Prisma.BookingCreditRedemptionSelect

type Receipt = Prisma.BookingCreditRedemptionGetPayload<{ select: typeof bookingCreditReceiptSelect }>

export function bookingCreditReceipt({ amountCents, currency, remainingUnits, credit }: Receipt): BookingCreditReceipt {
  return { amountCents, currency, remainingUnits, ...credit }
}

export function matchesBookingCreditSelection(receipt: Receipt, selection: BookingCreditSelection) {
  return receipt.creditId === selection.id && receipt.amountCents === selection.amountCents && receipt.currency === selection.currency
}

export class BookingCreditUnavailableError extends Error {}

/**
 * Spend one unit inside the booking transaction. The conditional write locks the
 * credit across both appointment and class writers, even for different dates.
 */
export async function redeemBookingCredit(tx: Db, input: {
  practiceId: string
  userId: string
  selection: BookingCreditSelection
  terms: Omit<BookingCreditTerms, "merchantKey">
  merchant: Merchant | null
  commitment: { bookingGroupId: string; appointmentId: string; reviewedPaymentPolicy: string }
    | { classEnrollmentId: string; classId: string }
}) {
  const { selection, terms, merchant, practiceId, userId, commitment } = input
  if (!terms.serviceVariantId || !merchant || merchant.practiceId !== practiceId
    || terms.amountCents !== selection.amountCents || bookingCreditCurrency(terms.currency) !== selection.currency) {
    throw new BookingCreditUnavailableError()
  }
  const [balance] = await tx.bookingCredit.updateManyAndReturn({
    where: { id: selection.id, practiceId, purchaserUserId: userId, target: terms.target,
      serviceVariantId: terms.serviceVariantId, merchantKey: merchant.key, merchantProvider: merchant.provider, merchantRef: merchant.ref, currency: selection.currency, remainingUnits: { gt: 0 } },
    data: { remainingUnits: { decrement: 1 } },
    select: { id: true, remainingUnits: true },
  })
  if (!balance) throw new BookingCreditUnavailableError()

  const recorded = await tx.bookingCreditRedemption.create({
    data: {
      creditId: balance.id, remainingUnits: balance.remainingUnits, target: terms.target,
      merchantPracticeId: merchant.practiceId, merchantLabel: merchant.label, merchantKey: merchant.key,
      merchantProvider: merchant.provider, merchantRef: merchant.ref,
      amountCents: selection.amountCents, currency: selection.currency,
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
