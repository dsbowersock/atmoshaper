"use server"

import { revalidatePath } from "next/cache"
import { getCurrentSession } from "@/auth"
import { authorizeAppointmentRefund, type RefundProvider } from "@/lib/practice-payments/refund-authorization"
import { fieldString } from "./access"

type RefundState = { status: "idle" | "saved" | "error"; message?: string }

/** The bound receipt represents the verified original seller, amount, mode and payment identity. */
export async function recordAppointmentRefundAuthorization(
  practiceId: string, appointmentId: string, provider: RefundProvider, receiptKey: string,
  _previousState: RefundState, formData: FormData,
): Promise<RefundState> {
  const userId = (await getCurrentSession())?.user?.id
  const dollars = fieldString(formData, "refundAmount")
  const amount = /^(\d{1,6})(?:\.(\d{1,2}))?$/.exec(dollars)
  if (!amount) return { status: "error", message: "Enter a valid refund amount." }
  const cents = Number(amount[1]) * 100 + Number((amount[2] ?? "").padEnd(2, "0"))
  const saved = userId && await authorizeAppointmentRefund({ userId, practiceId, appointmentId, provider }, receiptKey, cents)
    .catch(() => false)
  if (!saved) return { status: "error", message: "This refund authorization is unavailable. Review the current receipt and permissions." }
  revalidatePath(provider === "stripe" ? "/calendar/reception-payments" : "/calendar/square-appointment-payment")
  return { status: "saved", message: "Refund authorization recorded." }
}
