import Link from "next/link"
import { notFound, redirect } from "next/navigation"
import { AppSurface } from "@/components/ui/app-surface"
import { Button } from "@/components/ui/button"
import { getCurrentRscSession } from "@/lib/rsc-session"
import { calendarPracticeHref } from "@/lib/calendar-practice-navigation"
import { formatPaymentMoney as money } from "@/lib/practice-payments/domain"
import { appointmentStripeConfig, appointmentStripeCreationConfig, PRACTICE_RECEPTION_PAYMENT_PATH } from "@/lib/practice-payments/stripe-appointment-provider"
import {
  cardReserveOutcomeWindow, feeCalendarRole, feeMerchantAccess, findFeeAppointment, listFeeAppointments, NO_SHOW_FEE_PATH, reviewedAppointmentFee,
} from "@/lib/practice-payments/no-show-fee-review"
import { recordCardReserveAppointmentOutcome, reviewAppointmentNoShowFee } from "@/app/calendar/actions/no-show-fees"
import { mayWaiveFeeOperation } from "@/lib/practice-payments/no-show-fee-stripe"

const reviewHref = (practiceId: string, appointment: string) => calendarPracticeHref(NO_SHOW_FEE_PATH, practiceId, { appointment })
const date = (startsAt: Date, timeZone: string, timeStyle: "short" | "medium" = "short") =>
  startsAt.toLocaleString("en-US", { dateStyle: "medium", timeStyle, timeZone })

export default async function NoShowFees({ searchParams }: {
  searchParams: Promise<{ practice?: string; appointment?: string; status?: string; page?: string }>
}) {
  const userId = (await getCurrentRscSession())?.user?.id
  if (!userId) redirect("/login")
  const { practice: practiceId, appointment: appointmentId, status, page: pageValue } = await searchParams
  if (!practiceId || practiceId.length > 120 || (appointmentId !== undefined && appointmentId.length > 120)) notFound()
  const member = await feeCalendarRole(userId, practiceId)
  if (!member) notFound()
  const page = pageValue && /^\d{1,4}$/.test(pageValue) ? Math.max(1, Number(pageValue)) : 1
  if (!appointmentId) {
    const rows = await listFeeAppointments(userId, practiceId, member.role, page)
    return <AppSurface title="No-show fee review">
      <Link className="underline" href={calendarPracticeHref("/calendar", practiceId)}>Back to practice Calendar</Link>
      <Link className="block underline" href={calendarPracticeHref(PRACTICE_RECEPTION_PAYMENT_PATH, practiceId)}>Manage fee permissions</Link>
      {rows.length === 0 ? <p>No card-reserved appointments to review.</p> : <ul className="space-y-2">
        {rows.slice(0, 30).map((row) => <li key={row.id}>
          <Link className="underline" href={reviewHref(practiceId, row.id)}>{row.serviceName ?? "Appointment"} · {date(row.startsAt, row.practice.timezone)}</Link>
          {row.status !== "CONFIRMED" && <span> · {row.status === "NO_SHOW" ? "No-show" : "Canceled"}</span>}
        </li>)}
      </ul>}
      {(page > 1 || rows.length > 30) && <nav className="flex gap-4" aria-label="Fee review pages">
        {page > 1 && <Link className="underline" href={calendarPracticeHref(NO_SHOW_FEE_PATH, practiceId, { page: String(page - 1) })}>Newer appointments</Link>}
        {rows.length > 30 && page < 9999 && <Link className="underline" href={calendarPracticeHref(NO_SHOW_FEE_PATH, practiceId, { page: String(page + 1) })}>Older appointments</Link>}
      </nav>}
    </AppSurface>
  }
  const appointment = await findFeeAppointment({ id: appointmentId, practiceId,
    ...(member.role === "THERAPIST" && { therapistId: userId }) })
  if (!appointment || appointment.departures.length) notFound()
  const scope = await feeMerchantAccess(appointment, userId)
  const review = scope && reviewedAppointmentFee(appointment)
  const operation = scope && appointment.noShowFee
  const config = appointmentStripeCreationConfig()
  const processor = appointmentStripeConfig()
  const { graceEndsAt, hasUnresolvedCheckout } = cardReserveOutcomeWindow(appointment)
  const canRecordNoShow = graceEndsAt && graceEndsAt <= new Date()
  const canCharge = review?.eligible && review.additionalChargeCents >= 50 && config && scope?.merchant.collectionEnabled
    && config.livemode === scope.hold.livemode && (!operation || operation.state === "RESERVED")
  const canWaive = scope && (operation || review?.eligible)
    && mayWaiveFeeOperation(operation, processor?.livemode === scope.hold.livemode)
  return <AppSurface title="No-show fee review" description={date(appointment.startsAt, appointment.practice.timezone)}>
    <div className="space-y-3">
      <Link className="underline" href={calendarPracticeHref(NO_SHOW_FEE_PATH, practiceId)}>All card-reserved appointments</Link>
      {status === "outcome-saved" && <p role="status">Appointment outcome recorded.</p>}
      {status === "unavailable" && <p role="status">The request could not be completed. Review the current appointment and fee status.</p>}
      {status === "invalid-cancellation-time" && <p role="status">Enter a valid past cancellation time in {appointment.practice.timezone}. Leave it blank if the time is unknown.</p>}
      {status === "grace-pending" && !canRecordNoShow && <p role="status">The accepted no-show grace period is still in effect.</p>}
      <p>{appointment.serviceName ?? "Appointment"}</p>
      {appointment.status === "CONFIRMED" && (hasUnresolvedCheckout
        ? <p role="status">Resolve the existing Stripe Checkout through Appointment payments or Reception payments before recording an outcome.</p>
        : <>
          {canRecordNoShow ? <form action={recordCardReserveAppointmentOutcome}>
            <input type="hidden" name="practiceId" value={practiceId} />
            <input type="hidden" name="appointmentId" value={appointmentId} />
            <Button type="submit" name="outcome" value="NO_SHOW" variant="outline">Record no-show</Button>
          </form> : graceEndsAt && <p>Record a no-show from {date(graceEndsAt, appointment.practice.timezone)} ({appointment.practice.timezone}).</p>}
          <form action={recordCardReserveAppointmentOutcome} className="space-y-2">
            <input type="hidden" name="practiceId" value={practiceId} />
            <input type="hidden" name="appointmentId" value={appointmentId} />
            {appointment.cardReserveCancelledAt
              ? <p>Client cancellation reported at {date(appointment.cardReserveCancelledAt, appointment.practice.timezone, "medium")} ({appointment.practice.timezone}).</p>
              : <>
                <label className="block" htmlFor="cancellationTime">When the client canceled ({appointment.practice.timezone})</label>
                <input className="block rounded-md border bg-background px-3 py-2" id="cancellationTime" name="cancellationTime"
                  type="datetime-local" step={1} aria-describedby="cancellationTimeHelp" />
                <p id="cancellationTimeHelp">Leave the time blank if it is unknown. Fee collection requires the original cancellation time.</p>
              </>}
            <Button type="submit" name="outcome" value="CANCELLED" variant="outline">Record client cancellation</Button>
          </form>
        </>)}
      {!scope && <p>Fee review requires authority for the original collecting business and unchanged booking terms.</p>}
      {scope && <>
        <p>Collecting business {scope.consent.sellerName}. Stripe statement descriptor {scope.consent.statementDescriptor}.</p>
        <p>Accepted fee up to {money(Math.min(scope.consent.feeCents, scope.priceCents))}.
          Cancellation notice {scope.consent.cancelHours} hours. No-show grace {scope.consent.graceMinutes} minutes.</p>
        {appointment.status === "NO_SHOW" && <p>Recorded outcome · No-show</p>}
        {appointment.status === "CANCELLED" && <p>Recorded outcome · Client cancellation</p>}
        {appointment.status === "CANCELLED" && !appointment.cardReserveCancelledAt && <p>The original cancellation time is unknown. Fee collection is unavailable.</p>}
        {operation?.state === "PAID" && <p role="status">Stripe verified the fee payment of {money(operation.amountCents)}.</p>}
        {operation?.state === "WAIVED" && <p role="status">Fee waived.</p>}
        {operation?.state === "RESERVED" && <p role="status">Stripe has yet to verify this fee. Rechecking uses the original operation.</p>}
        {(operation?.state === "RECOVERY_REQUIRED" || operation?.state === "RECOVERY_READY") && <p role="status">The buyer can complete the fee in Appointment payments.</p>}
        {review && !review.eligible && !operation && <p>{review.reason}</p>}
        {review?.eligible && (!operation || operation.state === "RESERVED") && <>
          <p>Prior payment applied {money(review.creditCents)}. Additional fee {money(review.additionalChargeCents)}.</p>
          {review.refundReviewCents > 0 && <p>The prior payment exceeds the fee by {money(review.refundReviewCents)}. Review any refund separately.</p>}
        </>}
        {(canCharge || canWaive) && <form action={reviewAppointmentNoShowFee} className="flex flex-wrap gap-3">
          <input type="hidden" name="practiceId" value={practiceId} />
          <input type="hidden" name="appointmentId" value={appointmentId} />
          <input type="hidden" name="amountCents" value={operation?.amountCents ?? review?.additionalChargeCents} />
          {canCharge && review && <Button type="submit" name="decision" value="charge">
            {operation ? "Check original fee with Stripe" : `Charge ${money(review.additionalChargeCents)}`}
          </Button>}
          {canWaive && <Button type="submit" name="decision" value="waive" variant="outline">Waive fee</Button>}
        </form>}
      </>}
    </div>
  </AppSurface>
}
