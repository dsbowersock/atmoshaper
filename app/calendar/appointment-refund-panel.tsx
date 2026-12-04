import { loadAppointmentRefundHandoff, type RefundProvider } from "@/lib/practice-payments/refund-authorization"
import { RefundAuthorizationForm } from "./refund-authorization-form"

const money = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" })

/** Merchant-facing authorization lives alongside the gross payment receipt. */
export async function AppointmentRefundPanel({ userId, practiceId, appointmentId, provider }: {
  userId: string
  practiceId: string
  appointmentId: string
  provider: RefundProvider
}) {
  const refund = await loadAppointmentRefundHandoff({ userId, practiceId, appointmentId, provider })
  if (!refund) return null
  const processor = provider === "stripe" ? "Stripe" : "Square"
  return (
    <section className="space-y-3 rounded-md border p-3">
      <h2 className="font-semibold">Refund authorization</h2>
      {refund.approved ? <>
        <p role="status">{money.format(refund.approved.amountCents / 100)} authorized for {refund.merchant}.</p>
        <p>The original merchant verifies any prior refunds and issues the approved amount in {processor}.</p>
        <p className="break-all text-sm">{processor} payment reference <code>{refund.approved.paymentRef}</code></p>
        <p className="break-all text-sm">Authorization reference <code>{refund.approved.reference}</code></p>
      </> : <>
        <p>Record an approved amount for {refund.merchant} to review and issue in {processor}.</p>
        <RefundAuthorizationForm practiceId={practiceId} appointmentId={appointmentId} provider={provider}
          receiptKey={refund.receiptKey} paidAmountCents={refund.amountCents} />
      </>}
    </section>
  )
}
