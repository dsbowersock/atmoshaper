import Link from "next/link"
import { notFound, redirect } from "next/navigation"
import { getCurrentRscSession } from "@/lib/rsc-session"
import { prisma } from "@/lib/prisma"
import { AppSurface } from "@/components/ui/app-surface"
import { Button } from "@/components/ui/button"
import { beginAppointmentStripePayment } from "@/app/calendar/actions/stripe-appointment"
import { calendarPracticeHref } from "@/lib/calendar-practice-navigation"
import {
  appointmentStripeQuote, confirmedAppointmentStripeSeller, loadPaymentAppointment, locateClientCheckoutReturn, locateReceptionCheckoutReturn, reconcileAppointmentCheckoutReturn, reconcileReceptionCheckoutReturn,
} from "@/lib/practice-payments/appointment-stripe-service"
import {
  APPOINTMENT_PAYMENT_PATH, PRACTICE_RECEPTION_PAYMENT_PATH, appointmentStripeConfig, appointmentStripeCreationConfig,
} from "@/lib/practice-payments/stripe-appointment-provider"
import { sweepExpiredBookingPrepayments } from "@/lib/practice-payments/booking-prepayment-service"
import { bookingPrepaymentCheckoutStartBy } from "@/lib/practice-payments/booking-prepayment"
import { appointmentCheckoutAttemptId, stripeCheckoutId } from "@/lib/practice-payments/stripe-appointment-checkout"

function dateLabel(value: Date, timeZone: string, timeStyle: "short" | "medium" = "short") {
  return value.toLocaleString("en-US", { dateStyle: "medium", timeStyle, timeZone })
}

function money(amountCents: number) {
  return new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" }).format(amountCents / 100)
}

export default async function AppointmentPayments({ searchParams }: {
  searchParams: Promise<{ appointment?: string; attempt?: string; session_id?: string; checkout?: string; status?: string }>
}) {
  const receiptConfig = appointmentStripeConfig()
  if (!receiptConfig) notFound()
  const params = await searchParams
  const cancelReturn = appointmentCheckoutAttemptId(params.checkout) ? params.checkout : undefined
  const successReturn = appointmentCheckoutAttemptId(params.attempt) && stripeCheckoutId(params.session_id) ? params.attempt : undefined
  const userId = (await getCurrentRscSession())?.user?.id
  if (!userId) {
    // The login callback can locate the saved receipt after authorization without carrying a Stripe Session ID.
    const reference = cancelReturn ?? successReturn
    const callback = reference ? APPOINTMENT_PAYMENT_PATH + "?checkout=" + encodeURIComponent(reference) : APPOINTMENT_PAYMENT_PATH
    redirect("/login?callbackUrl=" + encodeURIComponent(callback))
  }
  if (cancelReturn) {
    const buyer = await locateClientCheckoutReturn(userId, receiptConfig.livemode, cancelReturn).catch(() => null)
    if (buyer) redirect(APPOINTMENT_PAYMENT_PATH + "?appointment=" + encodeURIComponent(buyer))
    const reception = await locateReceptionCheckoutReturn(userId, receiptConfig.livemode, cancelReturn).catch(() => null)
    if (reception) redirect(calendarPracticeHref(PRACTICE_RECEPTION_PAYMENT_PATH, reception.practiceId, { appointment: reception.appointmentId }))
  }
  const creation = appointmentStripeCreationConfig()
  const returned = typeof params.attempt === "string" && typeof params.session_id === "string"
    ? await reconcileAppointmentCheckoutReturn(receiptConfig.stripe, receiptConfig.livemode, userId, params.attempt, params.session_id).catch(() => null)
    : null
  if (!returned && typeof params.attempt === "string" && typeof params.session_id === "string") {
    const reception = await reconcileReceptionCheckoutReturn(receiptConfig.stripe, receiptConfig.livemode, userId, params.attempt, params.session_id).catch(() => null)
    if (reception) redirect(calendarPracticeHref(PRACTICE_RECEPTION_PAYMENT_PATH, reception.practiceId, { appointment: reception.appointmentId }))
  }
  const appointmentId = returned || (typeof params.appointment === "string" ? params.appointment : "")
  await sweepExpiredBookingPrepayments(prisma, { bookingGroup: { practiceClient: { userId } } })
  if (!appointmentId) {
    const appointments = await prisma.appointment.findMany({
      where: {
        practiceClient: { userId },
        OR: [
          ...(creation ? [{ status: "CONFIRMED" as const, originalMerchantPracticeId: { not: null }, OR: [
            { practice: { stripeMerchant: { accountId: { not: null } } } }, { originalStripeMerchantId: { not: null } },
          ], AND: [{ OR: [{ bookingGroupId: null }, { bookingGroup: { prepayment: { is: null } } }] }] }] : []),
          { bookingPrepaymentAnchor: { isNot: null } },
          { stripePayment: { isNot: null } },
        ],
      },
      select: { id: true, startsAt: true, originalMerchantLabel: true, practice: { select: { name: true, timezone: true } } },
      orderBy: [{ startsAt: "desc" }, { id: "desc" }], take: 25,
    }).catch(() => null)
    return <AppSurface title="Appointment payments">
      <Link className="underline" href="/calendar">Back to Calendar</Link>
      {appointments === null ? <p role="status">Appointment payments are temporarily unavailable.</p>
        : appointments.length === 0 ? <p>You have no appointment payments to review.</p>
          : <ul className="space-y-3">{appointments.map((appointment) => (
            <li key={appointment.id}>
              <Link className="underline" href={APPOINTMENT_PAYMENT_PATH + "?appointment=" + encodeURIComponent(appointment.id)}>
                {appointment.originalMerchantLabel || appointment.practice.name} · {dateLabel(appointment.startsAt, appointment.practice.timezone)}
              </Link>
            </li>
          ))}</ul>}
    </AppSurface>
  }
  if (appointmentId.length > 120) notFound()
  const appointment = await loadPaymentAppointment(userId, appointmentId).catch(() => null)
  if (!appointment) notFound()
  const payment = appointment.stripePayment
  const attempt = payment?.attempts[0]
  const hold = appointment.bookingGroup?.prepayment
  if (hold && hold.anchorAppointmentId !== appointment.id) {
    redirect(APPOINTMENT_PAYMENT_PATH + "?appointment=" + encodeURIComponent(hold.anchorAppointmentId))
  }
  const quote = creation && appointmentStripeQuote(appointment)
  const seller = creation && quote && await confirmedAppointmentStripeSeller(appointment, quote, creation).catch(() => null)
  const summary = dateLabel(appointment.startsAt, appointment.practice.timezone)
  const waiting = attempt?.state === "PENDING"
  const unresolved = waiting || (attempt?.state === "RESERVED" && Boolean(attempt.dispatchStartedAt))
  const statusLink = attempt?.sessionId
    ? APPOINTMENT_PAYMENT_PATH + "?attempt=" + encodeURIComponent(attempt.id) + "&session_id=" + encodeURIComponent(attempt.sessionId)
    : null

  return (
    <AppSurface title="Appointment payment" description={summary}>
      <div className="space-y-4">
        <Link className="underline" href={APPOINTMENT_PAYMENT_PATH}>All appointment payments</Link>
        {payment?.paidAt && <p role="status">
          Stripe confirmed a payment of {money(payment.amountCents)}{payment.sellerName ? ` to ${payment.sellerName}` : ""}.
          {payment.statementDescriptor && ` Stripe’s statement descriptor was ${payment.statementDescriptor}.`}
        </p>}
        {hold?.state === "AWAITING_APPROVAL" && <p role="status">The practice needs to approve your request before payment opens.</p>}
        {hold?.state === "AWAITING_PAYMENT" && hold.expiresAt && <p role="status">
          {!unresolved && !attempt?.sessionId && <>Start Stripe Checkout before {dateLabel(bookingPrepaymentCheckoutStartBy(hold.expiresAt), appointment.practice.timezone, "medium")}. </>}
          Stripe must verify full payment by {dateLabel(hold.expiresAt, appointment.practice.timezone)} to confirm your booking.
        </p>}
        {hold?.state === "CONFIRMED" && <p role="status">Your booking is confirmed.</p>}
        {hold?.state === "RELEASED" && <p role="status">This booking hold ended. You can choose another available time.</p>}
        {hold?.state === "PAID_REVIEW" && <p role="status">A verified payment needs review by the collecting business. The appointment was not confirmed.</p>}
        {!payment?.paidAt && unresolved && (!hold || hold.state === "AWAITING_PAYMENT") && <p role="status">Stripe has yet to confirm the outcome of Checkout.</p>}
        {attempt?.state === "FAILED" && <p role="status">{hold ? "Stripe reported that payment failed." : "Stripe reported that payment failed. You can try again if online payment is available."}</p>}
        {attempt?.state === "EXPIRED" && <p role="status">The previous Stripe Checkout expired.</p>}
        {attempt?.state === "VOIDED" && <p role="status">The previous Checkout was closed before it reached Stripe.</p>}
        {!payment?.paidAt && statusLink && (waiting || params.status === "unavailable") && (
          <Link className="underline" href={statusLink}>Check with Stripe again</Link>
        )}
        {params.status === "unavailable" && <p role="status">Stripe Checkout could not be opened. Review the status before trying again.</p>}
        {seller && quote && (
          <form action={beginAppointmentStripePayment} className="space-y-3">
            <p>Pay {money(quote.amountCents)} to {seller.sellerName} through Stripe for your appointment with {quote.merchantLabel}.</p>
            <p>Stripe’s statement descriptor is {seller.statementDescriptor}.</p>
            <input type="hidden" name="appointmentId" value={appointment.id} />
            <input type="hidden" name="merchantRef" value={quote.merchant.id} />
            <input type="hidden" name="sellerName" value={seller.sellerName} />
            <input type="hidden" name="statementDescriptor" value={seller.statementDescriptor} />
            <input type="hidden" name="sellerIdentityKey" value={seller.sellerIdentityKey} />
            <input type="hidden" name="amountCents" value={quote.amountCents} />
            <Button type="submit">{waiting ? "Return to Stripe Checkout" : "Pay with Stripe"}</Button>
          </form>
        )}
        {!seller && !payment?.paidAt && !unresolved && (!hold || hold.state === "AWAITING_PAYMENT")
          && <p>{hold ? "Online prepayment is unavailable for this hold." : "Online payment is unavailable. Contact the practice about paying at the appointment."}</p>}
      </div>
    </AppSurface>
  )
}
