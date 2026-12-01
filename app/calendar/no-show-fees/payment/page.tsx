import Link from "next/link"
import { notFound, redirect } from "next/navigation"
import { AppSurface } from "@/components/ui/app-surface"
import { Button } from "@/components/ui/button"
import { getCurrentRscSession } from "@/lib/rsc-session"
import { formatPaymentMoney as money } from "@/lib/practice-payments/domain"
import { APPOINTMENT_PAYMENT_PATH, appointmentStripeConfig, appointmentStripeCreationConfig } from "@/lib/practice-payments/stripe-appointment-provider"
import { cardReserveScope, findBuyerFeeAppointment, hasOriginalFeeContext } from "@/lib/practice-payments/no-show-fee-review"
import { feeRecoveryPath, reconcileClientFeeRecovery } from "@/lib/practice-payments/no-show-fee-recovery"
import { beginNoShowFeeRecovery } from "@/app/calendar/actions/no-show-fees"

export default async function FeePayment({ searchParams }: {
  searchParams: Promise<{ appointment?: string; session_id?: string; status?: string }>
}) {
  const config = appointmentStripeConfig()
  const { appointment: appointmentId, session_id: sessionId, status } = await searchParams
  if (!config || !appointmentId || appointmentId.length > 120) notFound()
  const userId = (await getCurrentRscSession())?.user?.id
  if (!userId) redirect("/login?callbackUrl=" + encodeURIComponent(feeRecoveryPath(appointmentId)))
  if (sessionId) await reconcileClientFeeRecovery(config.stripe, config.livemode, userId, appointmentId, sessionId).catch(() => undefined)
  const row = await findBuyerFeeAppointment(userId, appointmentId)
  const scope = row && cardReserveScope(row)
  const fee = row?.noShowFee
  if (!row || !scope || !fee || scope.hold.livemode !== config.livemode) notFound()
  const canRecover = appointmentStripeCreationConfig() && hasOriginalFeeContext(row)
    && (fee.state === "RECOVERY_REQUIRED" || fee.state === "RECOVERY_READY")
  return <AppSurface title="Appointment fee">
    <div className="space-y-3">
      <Link className="underline" href={APPOINTMENT_PAYMENT_PATH}>All appointment payments</Link>
      <p>{fee.outcome === "NO_SHOW" ? "No-show fee" : "Late cancellation fee"} · {scope.consent.sellerName}</p>
      {fee.state === "PAID" && <p role="status">Stripe confirmed your payment of {money(fee.amountCents)}.</p>}
      {fee.state === "WAIVED" && <p role="status">The collecting business waived the fee.</p>}
      {fee.state === "RESERVED" && <p role="status">Stripe has yet to verify this fee.</p>}
      {status === "unavailable" && <p role="status">Stripe checkout could not be opened. Check the fee status before trying again.</p>}
      {canRecover && <form action={beginNoShowFeeRecovery} className="space-y-3">
        <p>Complete the fee of {money(fee.amountCents)} through Stripe. Stripe’s statement descriptor is {scope.consent.statementDescriptor}.</p>
        <input type="hidden" name="appointmentId" value={appointmentId} />
        <input type="hidden" name="amountCents" value={fee.amountCents} />
        <Button type="submit">{fee.recoverySessionId ? "Return to Stripe Checkout" : `Pay ${money(fee.amountCents)} with Stripe`}</Button>
      </form>}
      {canRecover && fee.recoverySessionId && <Link className="underline"
        href={feeRecoveryPath(appointmentId) + "&session_id=" + encodeURIComponent(fee.recoverySessionId)}>Check payment status</Link>}
    </div>
  </AppSurface>
}
