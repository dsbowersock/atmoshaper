"use server"

import { refresh } from "next/cache"
import { getCurrentSession } from "@/auth"
import { fieldString, lockCalendarOperatorAccess } from "@/app/calendar/actions/access"
import { appointmentMerchantTerms, practiceStripeMerchantSelection, squareMerchantSelection } from "@/lib/practice-appointment-ownership"
import { bookingCreditCurrency } from "@/lib/practice-payments/booking-credit-terms"
import { bookingCreditMerchant, classCreditMerchant } from "@/lib/practice-payments/booking-credits"
import { canAccessAppointmentPilotRecord } from "@/lib/practice-payments/pilot-access"
import { prisma } from "@/lib/prisma"

type State = { status: "idle" | "saved" | "error"; message?: string }

/** Record an already-settled purchase once under the practice owner's current authority. */
export async function recordBookingCreditPurchase(practiceId: string, _previous: State, form: FormData): Promise<State> {
  const userId = (await getCurrentSession())?.user?.id
  if (!userId || !canAccessAppointmentPilotRecord("owner", userId, practiceId)) {
    return { status: "error", message: "This purchase could not be recorded." }
  }

  const clientId = fieldString(form, "clientId")
  const label = fieldString(form, "label")
  const reference = fieldString(form, "reference")
  const unitCount = fieldString(form, "units")
  const kind = fieldString(form, "kind")
  const [target, serviceVariantId, ...extra] = fieldString(form, "coveredService").split(":")
  if (!clientId || clientId.length > 191 || !label || label.length > 100 || !reference || reference.length > 100
    || /[\r\n]/.test(label + reference) || !/^(?:[1-9][0-9]?|100)$/.test(unitCount)
    || (kind !== "PASS" && kind !== "PACKAGE") || (target !== "APPOINTMENT" && target !== "CLASS")
    || !serviceVariantId || serviceVariantId.length > 191 || extra.length || form.get("paid") !== "yes") {
    return { status: "error", message: "Review the client, covered service, units, and completed purchase details." }
  }

  const purchasedUnits = Number(unitCount)
  try {
    const result = await prisma.$transaction(async (tx) => {
      await lockCalendarOperatorAccess(tx, practiceId, userId, ["OWNER"])
      const client = await tx.practiceClient.findFirst({ where: { id: clientId, practiceId, userId: { not: null } }, select: { userId: true } })
      if (!client?.userId) return "unavailable"

      const accepted = await tx.bookingCredit.findUnique({
        where: { practiceId_purchaseReference: { practiceId, purchaseReference: reference } },
      })
      if (accepted) {
        return accepted.purchaserUserId === client.userId && accepted.label === label && accepted.kind === kind
          && accepted.target === target && accepted.serviceVariantId === serviceVariantId && accepted.purchasedUnits === purchasedUnits
          ? "saved" : "duplicate"
      }

      const variant = await tx.serviceVariant.findFirst({
        where: { id: serviceVariantId, active: true, serviceType: { practiceId, active: true,
          ...(target === "CLASS" ? { classEligible: true } : { bookingRole: "PRIMARY", clientVisible: true }),
        }, ...(target === "APPOINTMENT" && { clientVisible: true, priceCents: { gt: 0 } }) },
        select: { currency: true },
      })
      const currency = bookingCreditCurrency(variant?.currency)
      if (!currency || (target === "CLASS" && currency !== "USD")) {
        return "unavailable"
      }

      const practice = await tx.practice.findUniqueOrThrow({
        where: { id: practiceId },
        select: { id: true, name: true, stripeMerchant: practiceStripeMerchantSelection, squareMerchant: squareMerchantSelection },
      })
      const merchant = target === "CLASS" ? await classCreditMerchant(tx, practiceId)
        : await bookingCreditMerchant(tx, appointmentMerchantTerms(practice, null))
      if (!merchant) return "unavailable"

      const credit = await tx.bookingCredit.create({ data: {
        practiceId, purchaserUserId: client.userId, recordedById: userId, purchaseReference: reference,
        kind, target, label, serviceVariantId, merchantKey: merchant.key,
        merchantProvider: merchant.provider, merchantRef: merchant.ref, currency,
        purchasedUnits, remainingUnits: purchasedUnits,
      }, select: { id: true } })
      await tx.calendarAuditLog.create({
        data: { practiceId, actorUserId: userId, action: "calendar.booking_credit.record_purchase", metadata: { creditId: credit.id } },
      })
      return "saved"
    })
    if (result === "saved") {
      refresh()
      return { status: "saved", message: "Completed purchase recorded." }
    }
    if (result === "duplicate") return { status: "error", message: "This purchase reference is already in use." }
    return { status: "error", message: "The client, covered service, or collecting business is unavailable." }
  } catch {
    return { status: "error", message: "This purchase could not be recorded." }
  }
}
