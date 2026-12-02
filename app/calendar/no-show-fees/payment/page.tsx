import Link from "next/link"
import { notFound, redirect } from "next/navigation"
import { AppSurface } from "@/components/ui/app-surface"
import { Button } from "@/components/ui/button"
import { getCurrentRscSession } from "@/lib/rsc-session"
import { formatPaymentMoney as money } from "@/lib/practice-payments/domain"
import { APPOINTMENT_PAYMENT_PATH, appointmentStripeConfig, appointmentStripeCreationConfig } from "@/lib/practice-payments/stripe-appointment-provider"
import { cardReserveScope, findBuyerFeeAppointment, hasOriginalFeeContext } from "@/lib/practice-payments/no-show-fee-review"
import { feeRecoveryPath, reconcileClientFeeRecovery } from "@/lib/practice-payments/no-show-fee-recovery"
import { squareConfig } from "@/lib/practice-payments/square-appointment-provider"
import { beginNoShowFeeRecovery } from "@/app/calendar/actions/no-show-fees"

export default async function FeePayment({ searchParams }: {
  searchParams: Promise<{ appointment?: string; session_id?: string; status?: string }>
}) {
  const config = appointmentStripeConfig()
  const { appointment: appointmentId, session_id: sessionId, status } = await searchParams
  if (!appointmentId || appointmentId.length > 120) notFound()
  const userId = (await getCurrentRscSession())?.user?.id
  if (!userId) redirect("/login?callbackUrl=" + encodeURIComponent(feeRecoveryPath(appointmentId)))
  let row = await findBuyerFeeAppointment(userId, appointmentId)
  const square = row?.bookingGroup?.prepayment?.paymentProvider === "SQUARE"
  if (sessionId && config && !square) {
    await reconcileClientFeeRecovery(config.stripe, config.livemode, userId, appointmentId, sessionId).catch(() => undefined)
    row = await findBuyerFeeAppointment(userId, appointmentId)
  }
  const scope = row && cardReserveScope(row)
  const fee = row?.noShowFee
  const squareMode = squareConfig()?.mode
  if (!row || !scope || !fee || (square ? !squareMode || (squareMode === "production") !== scope.hold.livemode
    : scope.hold.livemode !== config?.livemode)) notFound()
  const processorName = square ? "Square" : "Stripe"
  // The buyer can check an existing Stripe session while new Checkout is paused.
  const recoveryAvailable = !square && hasOriginalFeeContext(row)
    && (fee.state === "RECOVERY_REQUIRED" || fee.state === "RECOVERY_READY")
  const canOpenCheckout = recoveryAvailable && appointmentStripeCreationConfig()
  return <AppSurface title="Appointment fee">
    <div className="space-y-3">
      <Link className="underline" href={APPOINTMENT_PAYMENT_PATH}>All appointment payments</Link>
      <p>{fee.outcome === "NO_SHOW" ? "No-show fee" : "Late cancellation fee"} · {scope.consent.sellerName}</p>
      {square && (fee.state === "RESERVED" || fee.state === "WAIVED") && <dl>
        <dt className="font-medium">Fee amount</dt>
        <dd>{money(fee.amountCents)}</dd>
      </dl>}
      {fee.state === "PAID" && <p role="status">{processorName} confirmed your payment of {money(fee.amountCents)}.</p>}
      {fee.state === "WAIVED" && <p role="status">The collecting business waived the fee.</p>}
      {fee.state === "RESERVED" && <p role="status">{processorName} has yet to verify this fee.</p>}
      {square && fee.state === "RECOVERY_READY" && <p role="status">Square did not collect this fee. Contact the collecting business about the remaining {money(fee.amountCents)}.</p>}
      {!square && status === "unavailable" && <p role="status">Stripe checkout could not be opened. Check the fee status before trying again.</p>}
      {canOpenCheckout && <form action={beginNoShowFeeRecovery} className="space-y-3">
        <p>Complete the fee of {money(fee.amountCents)} through Stripe. Stripe’s statement descriptor is {scope.consent.statementDescriptor}.</p>
        <input type="hidden" name="appointmentId" value={appointmentId} />
        <input type="hidden" name="amountCents" value={fee.amountCents} />
        <Button type="submit">{fee.recoverySessionId ? "Return to Stripe Checkout" : `Pay ${money(fee.amountCents)} with Stripe`}</Button>
      </form>}
      {recoveryAvailable && fee.recoverySessionId && <Link className="underline"
        href={feeRecoveryPath(appointmentId) + "&session_id=" + encodeURIComponent(fee.recoverySessionId)}>Check payment status</Link>}
    </div>
  </AppSurface>
}
