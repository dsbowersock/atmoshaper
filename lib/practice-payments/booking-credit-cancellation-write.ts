import "server-only"

import type { Prisma } from "@prisma/client"
import { creditCancellationOutcome, readCreditCancellationPolicy, restoresBookingCredit } from "./booking-credit-cancellation"

type CreditCommitment =
  | { appointmentId: string; bookingGroupId: string | null }
  | { classId: string; classEnrollmentId: string }

/** Finalize the applied credit in the transaction that cancels the booking or records the no-show. */
export async function recordBookingCreditCancellation(tx: Prisma.TransactionClient, input: {
  practiceId: string
  purchaserUserId: string | null
  commitment: CreditCommitment
  startsAt: Date
  recordedAt: Date
  reason: "cancel" | "no-show"
}) {
  const { practiceId, purchaserUserId, commitment, startsAt, recordedAt, reason } = input
  if (!purchaserUserId || ("appointmentId" in commitment && !commitment.bookingGroupId)) return null

  const scope: Prisma.BookingCreditRedemptionWhereInput = "appointmentId" in commitment
    ? { target: "APPOINTMENT", targetId: commitment.appointmentId, commitmentId: commitment.appointmentId, bookingGroupId: commitment.bookingGroupId }
    : { target: "CLASS", targetId: commitment.classId, commitmentId: commitment.classEnrollmentId, classEnrollmentId: commitment.classEnrollmentId }
  const redemption = await tx.bookingCreditRedemption.findFirst({
    where: { ...scope, merchantPracticeId: practiceId, credit: { practiceId, purchaserUserId } },
    select: { id: true, cancellationPolicy: true, cancellationOutcome: true, creditRestoredAt: true, creditId: true,
      giftState: true, amountCents: true, currency: true, merchantKey: true, merchantProvider: true, merchantRef: true, target: true },
  })
  const policy = readCreditCancellationPolicy(redemption?.cancellationPolicy)
  if (!redemption || !policy || (redemption.giftState && redemption.giftState !== "APPLIED")) return null
  if (redemption.cancellationOutcome) return { outcome: redemption.cancellationOutcome, restored: Boolean(redemption.creditRestoredAt) }

  const outcome = reason === "no-show" ? "NO_SHOW" : creditCancellationOutcome(policy, startsAt, recordedAt)
  const restored = restoresBookingCredit(policy, outcome)
  // The conditional marker and balance updates commit together. A competing retry
  // cannot win the marker after another transaction has recorded the outcome.
  const { count } = await tx.bookingCreditRedemption.updateMany({
    where: { id: redemption.id, cancellationOutcome: null, giftState: redemption.giftState },
    data: { cancellationOutcome: outcome, cancellationRecordedAt: recordedAt, ...(restored && { creditRestoredAt: recordedAt }) },
  })
  if (!count) return null
  if (restored) {
    const gift = redemption.giftState === "APPLIED"
    await tx.bookingCredit.update({
      where: { id: redemption.creditId, practiceId, purchaserUserId, target: redemption.target, currency: redemption.currency,
        merchantKey: redemption.merchantKey, merchantProvider: redemption.merchantProvider, merchantRef: redemption.merchantRef,
        kind: gift ? "GIFT" : { in: ["PASS", "PACKAGE"] } },
      data: gift ? { remainingCents: { increment: redemption.amountCents } } : { remainingUnits: { increment: 1 } },
    })
  }
  return { outcome, restored }
}
