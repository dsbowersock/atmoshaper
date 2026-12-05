import { BookingCreditReceiptSummary } from "@/app/book/booking-credit-choice"
import { bookingCreditReceipt } from "@/lib/practice-payments/booking-credits"
import { FixedLocationDetails } from "@/app/book/fixed-location-details"
import { bookedFixedLocation } from "@/lib/fixed-practice-locations"
import { SQUARE_PAYMENT_PATH, squareConfig } from "@/lib/practice-payments/square-appointment-provider"
import { loadSquareAppointment } from "@/lib/practice-payments/square-appointment-service"
import Link from "next/link"
import { notFound, redirect } from "next/navigation"
import { getCurrentRscSession } from "@/lib/rsc-session"
import { appointmentPilotReceiptScope, canStartStripeAppointmentPayment } from "@/lib/practice-payments/pilot-access"
import { prisma } from "@/lib/prisma"
import { AppSurface } from "@/components/ui/app-surface"
import { Button } from "@/components/ui/button"
import { beginAppointmentStripePayment } from "@/app/calendar/actions/stripe-appointment"
import { beginBookingCardSetup } from "@/app/calendar/actions/booking-card-reserve"
import { confirmedCardReserveSeller, loadClientCardHold, reconcileClientCardSetup } from "@/lib/practice-payments/booking-card-stripe"
import { CARD_RESERVE_POLICY } from "@/lib/practice-payments/booking-card-reserve"
import { feeRecoveryPath } from "@/lib/practice-payments/no-show-fee-recovery"
import { calendarPracticeHref } from "@/lib/calendar-practice-navigation"
import {
  appointmentStripeQuote, canStartClientStripeCheckout, confirmedAppointmentStripeSeller, loadPaymentAppointment, locateClientCheckoutReturn, locateReceptionCheckoutReturn, reconcileAppointmentCheckoutReturn, reconcileReceptionCheckoutReturn,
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
  searchParams: Promise<{ appointment?: string; attempt?: string; session_id?: string; checkout?: string; status?: string; card_session?: string }>
}) {
  const receiptConfig = appointmentStripeConfig()
  const square = squareConfig()
  const params = await searchParams
  const squareAppointment = typeof params.appointment === "string" && params.appointment.length <= 120 ? params.appointment : ""
  const squareHref = SQUARE_PAYMENT_PATH + (squareAppointment ? "?appointment=" + encodeURIComponent(squareAppointment) : "")
  if (!receiptConfig) {
    if (square) redirect(squareHref)
    notFound()
  }
  const cancelReturn = appointmentCheckoutAttemptId(params.checkout) ? params.checkout : undefined
  const successReturn = appointmentCheckoutAttemptId(params.attempt) && stripeCheckoutId(params.session_id) ? params.attempt : undefined
  const userId = (await getCurrentRscSession())?.user?.id
  if (!userId) {
    // The login callback can locate the saved receipt after authorization without carrying a Stripe Session ID.
    const reference = cancelReturn ?? successReturn
    const callback = reference ? APPOINTMENT_PAYMENT_PATH + "?checkout=" + encodeURIComponent(reference)
      : typeof params.appointment === "string" && params.appointment.length <= 120
        ? APPOINTMENT_PAYMENT_PATH + "?appointment=" + encodeURIComponent(params.appointment) : APPOINTMENT_PAYMENT_PATH
    redirect("/login?callbackUrl=" + encodeURIComponent(callback))
  }
  if (square && squareAppointment && await loadSquareAppointment({ userId }, squareAppointment, square).catch(() => null)) redirect(squareHref)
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
  if (appointmentId && typeof params.card_session === "string") {
    await reconcileClientCardSetup(receiptConfig.stripe, receiptConfig.livemode, userId, appointmentId, params.card_session).catch(() => undefined)
  }
  await sweepExpiredBookingPrepayments(prisma, { bookingGroup: { practiceClient: { userId } } })
  if (!appointmentId) {
    const appointments = await prisma.appointment.findMany({
      where: {
        ...appointmentPilotReceiptScope("buyer", userId),
        practiceClient: { userId },
        originalSquareMerchantId: null,
        OR: [
          ...(creation ? [{ status: "CONFIRMED" as const, originalMerchantPracticeId: { not: null }, originalStripeMerchantId: { not: null }, AND: [{ OR: [
            { bookingGroupId: null }, { bookingGroup: { prepayment: { is: null } } },
            { bookingGroup: { prepayment: { policyVersion: CARD_RESERVE_POLICY, state: "CONFIRMED" as const,
              cardConsent: { verifiedAt: { not: null } } } } },
          ] }] }] : []),
          { bookingPrepaymentAnchor: { isNot: null } },
          { stripePayment: { isNot: null } },
        ],
      },
      select: { id: true, startsAt: true, bookingTimezone: true, originalMerchantLabel: true, practice: { select: { name: true, timezone: true } } },
      orderBy: [{ startsAt: "desc" }, { id: "desc" }], take: 25,
    }).catch(() => null)
    return <AppSurface title="Appointment payments">
      <Link className="underline" href="/calendar">Back to Calendar</Link>
      {square && <Link className="block underline" href={SQUARE_PAYMENT_PATH}>Review Square payments</Link>}
      {appointments === null ? <p role="status">Appointment payments are temporarily unavailable.</p>
        : appointments.length === 0 ? <p>You have no appointment payments to review.</p>
          : <ul className="space-y-3">{appointments.map((appointment) => (
            <li key={appointment.id}>
              <Link className="underline" href={APPOINTMENT_PAYMENT_PATH + "?appointment=" + encodeURIComponent(appointment.id)}>
                {appointment.originalMerchantLabel || appointment.practice.name} · {dateLabel(appointment.startsAt, appointment.bookingTimezone ?? appointment.practice.timezone)}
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
  const bookingHold = appointment.bookingGroup?.prepayment
  const credit = appointment.bookingGroup?.creditRedemption
  const card = bookingHold?.policyVersion === CARD_RESERVE_POLICY
  const hold = card ? null : bookingHold
  if (hold && hold.anchorAppointmentId !== appointment.id) {
    redirect(APPOINTMENT_PAYMENT_PATH + "?appointment=" + encodeURIComponent(hold.anchorAppointmentId))
  }
  const depositTotal = hold?.depositTotalCents
  const depositBalance = hold && depositTotal != null ? depositTotal - hold.amountCents : null
  const quote = creation && canStartClientStripeCheckout(appointment, userId) && appointmentStripeQuote(appointment)
  const cardHold = card && await loadClientCardHold(userId, appointmentId)
  const cardSeller = creation && cardHold && canStartStripeAppointmentPayment("buyer", userId,
    cardHold.anchorAppointment.practiceId, cardHold.anchorAppointment.originalMerchantPracticeId)
    && await confirmedCardReserveSeller(cardHold, creation).catch(() => null)
  const feeAppointments = cardHold && cardHold.state === "CONFIRMED" && cardHold.livemode === receiptConfig.livemode
    ? await prisma.appointment.findMany({
      where: { bookingGroupId: cardHold.bookingGroupId, practiceClient: { userId }, noShowFee: { isNot: null } },
      select: { id: true, serviceName: true },
    }) : []
  const seller = creation && quote && await confirmedAppointmentStripeSeller(appointment, quote, creation).catch(() => null)
  const location = bookedFixedLocation(appointment)
  const bookingTimeZone = appointment.bookingTimezone ?? appointment.practice.timezone
  const summary = dateLabel(appointment.startsAt, bookingTimeZone)
  const waiting = attempt?.state === "PENDING"
  const unresolved = waiting || (attempt?.state === "RESERVED" && Boolean(attempt.dispatchStartedAt))
  const statusLink = attempt?.sessionId
    ? APPOINTMENT_PAYMENT_PATH + "?attempt=" + encodeURIComponent(attempt.id) + "&session_id=" + encodeURIComponent(attempt.sessionId)
    : null

  return (
    <AppSurface title={card ? "Card to reserve" : depositBalance !== null ? "Appointment deposit" : "Appointment payment"} description={summary}>
      <div className="space-y-4">
        <Link className="underline" href={APPOINTMENT_PAYMENT_PATH}>All appointment payments</Link>
        {location && <FixedLocationDetails location={location} />}
        {credit?.giftState && <BookingCreditReceiptSummary credit={bookingCreditReceipt(credit)} remainderPaid={Boolean(payment?.paidAt)} />}
        {cardHold && <>
          {cardHold.cardConsent?.waitlistFeeWaiverOpeningId && <p>Late cancellation and no-show fees are waived for this waitlist booking ($0.00).</p>}
          {cardHold.state === "AWAITING_APPROVAL" && <p role="status">The practice needs to approve your request before card setup opens.</p>}
          {cardHold.state === "AWAITING_PAYMENT" && cardHold.expiresAt && <p role="status">
            {!cardHold.cardConsent?.dispatchStartedAt && <>Start Stripe Checkout before {dateLabel(bookingPrepaymentCheckoutStartBy(cardHold.expiresAt), bookingTimeZone, "medium")}. </>}
            Stripe must verify card setup by {dateLabel(cardHold.expiresAt, bookingTimeZone)} to confirm your booking.
          </p>}
          {cardHold.state === "RELEASED" && <p role="status">This booking hold ended. You can choose another available time.</p>}
          {feeAppointments.length > 0 && <ul className="space-y-1">{feeAppointments.map((row) => <li key={row.id}>
            <Link className="underline" href={feeRecoveryPath(row.id)}>Review fee · {row.serviceName ?? "Appointment"}</Link>
          </li>)}</ul>}
          {params.status === "card-setup-unavailable" && <p role="status">Stripe setup could not be opened. Check the setup status or retry using the same booking.</p>}
          {cardHold.state === "AWAITING_PAYMENT" && cardHold.cardConsent?.sessionId && <Link className="underline"
            href={APPOINTMENT_PAYMENT_PATH + "?appointment=" + encodeURIComponent(appointment.id) + "&card_session=" + encodeURIComponent(cardHold.cardConsent.sessionId)}>
            Check card setup status</Link>}
          {cardSeller && cardHold.cardConsent && <form action={beginBookingCardSetup} className="space-y-3">
            <p>Save a card for {cardSeller.sellerName} through Stripe.
              {!cardHold.cardConsent.waitlistFeeWaiverOpeningId && <> The statement descriptor for any authorized fee is {cardSeller.statementDescriptor}.</>}</p>
            {!cardHold.cardConsent.waitlistFeeWaiverOpeningId && <p>The accepted fee is up to {money(cardHold.cardConsent.feeCents)} per appointment, capped at its displayed price. Give {cardHold.cardConsent.cancelHours} hours of cancellation notice. The no-show grace period is {cardHold.cardConsent.graceMinutes} minutes.</p>}
            <p>Card setup charges $0 and holds no funds.</p>
            <input type="hidden" name="appointmentId" value={appointment.id} />
            <input type="hidden" name="sellerName" value={cardSeller.sellerName} />
            <input type="hidden" name="statementDescriptor" value={cardSeller.statementDescriptor} />
            <label className="flex items-start gap-2">
              <input className="mt-1" type="checkbox" name="cardSetupAuthorized" value="yes" required />
              <span>{cardHold.cardConsent.waitlistFeeWaiverOpeningId
                ? "I authorize this business to save my card to confirm this waitlist booking."
                : "I authorize this business to save my card for the late cancellation and no-show fees I accepted when booking."}</span>
            </label>
            <Button type="submit">{cardHold.cardConsent.sessionId ? "Return to Stripe card setup" : "Save card with Stripe"}</Button>
          </form>}
        </>}
        {card && bookingHold.state === "CONFIRMED" && appointment.status === "CONFIRMED"
          && <p role="status">Stripe verified your card setup. Your appointment is confirmed.</p>}
        {appointment.status === "NO_SHOW" && <p role="status">The practice marked this appointment as a no-show.</p>}
        {appointment.status === "CANCELLED" && <p role="status">This appointment was canceled.</p>}
        {hold && depositBalance !== null && depositTotal != null && <dl className="grid gap-2">
          <div><dt>Booking total</dt><dd>{money(depositTotal)}</dd></div>
          <div><dt>Deposit</dt><dd>{money(hold.amountCents)}</dd></div>
          <div><dt>{appointment.status === "CANCELLED" ? "Original remaining balance" : "Remaining balance at the appointment"}</dt>
            <dd>{money(depositBalance)}</dd></div>
        </dl>}
        {payment?.paidAt && <p role="status">
          Stripe confirmed a {depositBalance !== null ? "deposit" : "payment"} of {money(payment.amountCents)}{payment.sellerName ? ` to ${payment.sellerName}` : ""}.
          {payment.statementDescriptor && ` Stripe’s statement descriptor was ${payment.statementDescriptor}.`}
        </p>}
        {hold?.state === "AWAITING_APPROVAL" && <p role="status">The practice needs to approve your request before payment opens.</p>}
        {hold?.state === "AWAITING_PAYMENT" && hold.expiresAt && <p role="status">
          {!unresolved && !attempt?.sessionId && <>Start Stripe Checkout before {dateLabel(bookingPrepaymentCheckoutStartBy(hold.expiresAt), bookingTimeZone, "medium")}. </>}
          Stripe must verify {depositBalance !== null ? "the deposit" : credit?.giftState ? "the remaining payment" : "full payment"} by {dateLabel(hold.expiresAt, bookingTimeZone)} to confirm your booking.
        </p>}
        {hold?.state === "CONFIRMED" && appointment.status === "CONFIRMED" && <p role="status">Your booking is confirmed.</p>}
        {(depositBalance !== null || credit?.giftState) && (appointment.status === "REQUESTED" || appointment.status === "CONFIRMED")
          && <Link className="underline" href={"/calendar/my-bookings?appointment=" + encodeURIComponent(appointment.id)}>Manage booking</Link>}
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
            <Button type="submit">{waiting ? "Return to Stripe Checkout" : depositBalance !== null ? "Pay deposit with Stripe" : "Pay with Stripe"}</Button>
          </form>
        )}
        {!card && !seller && !payment?.paidAt && !unresolved && (!hold || hold.state === "AWAITING_PAYMENT")
          && <p>{hold ? "Online prepayment is unavailable for this hold." : "Online payment is unavailable. Contact the practice about paying at the appointment."}</p>}
      </div>
    </AppSurface>
  )
}
