import { BookingCreditReceiptSummary } from "@/app/book/booking-credit-choice"
import { bookingCreditReceipt } from "@/lib/practice-payments/booking-credits"
import { AppointmentRefundPanel } from "../appointment-refund-panel"
import { FixedLocationDetails } from "@/app/book/fixed-location-details"
import { bookedFixedLocation } from "@/lib/fixed-practice-locations"
import Link from "next/link"
import { notFound, redirect } from "next/navigation"
import { AppSurface } from "@/components/ui/app-surface"
import { Button } from "@/components/ui/button"
import { beginSquareAppointmentPayment, checkSquareAppointmentStatus, checkSquareBookingCardAction } from "@/app/calendar/actions/square-appointment"
import { calendarPracticeHref } from "@/lib/calendar-practice-navigation"
import { getCurrentRscSession } from "@/lib/rsc-session"
import { listSquareAppointments, loadSquareAppointment, locateSquareReturn, squareAppointmentQuote } from "@/lib/practice-payments/square-appointment-service"
import { CARD_RESERVE_POLICY, cardReserveQuote } from "@/lib/practice-payments/booking-card-reserve"
import { currentSquareCardHold, originalSquareCardHold } from "@/lib/practice-payments/booking-card-square"
import { BOOKING_DEPOSIT_POLICY } from "@/lib/practice-payments/booking-prepayment"
import { sweepExpiredBookingPrepayments } from "@/lib/practice-payments/booking-prepayment-service"
import { NO_SHOW_FEE_PAYMENT_PATH } from "@/lib/practice-payments/no-show-fee-review"
import { prisma } from "@/lib/prisma"
import { SquareCardReserveForm } from "./card-reserve-form"
import { SQUARE_PAYMENT_PATH, SQUARE_RECEPTION_PATH, squareConfig } from "@/lib/practice-payments/square-appointment-provider"

const money = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" })
const date = (value: Date, timeZone: string) => value.toLocaleString("en-US", { dateStyle: "medium", timeStyle: "short", timeZone })

function paymentHref(appointmentId: string, practiceId?: string) {
  const params = new URLSearchParams({ appointment: appointmentId })
  if (practiceId) params.set("practice", practiceId)
  return SQUARE_PAYMENT_PATH + "?" + params
}

export default async function SquareAppointmentPayment({ searchParams }: {
  searchParams: Promise<{ appointment?: string; practice?: string; operation?: string; status?: string; page?: string }>
}) {
  const config = squareConfig()
  if (!config) notFound()
  const { appointment: appointmentId, practice: practiceId, operation, status, page: pageValue } = await searchParams
  if ([appointmentId, practiceId, operation].some((id) => id !== undefined && (typeof id !== "string" || !id || id.length > 120))) notFound()
  const userId = (await getCurrentRscSession())?.user?.id
  if (!userId) {
    const callback = operation ? SQUARE_PAYMENT_PATH + "?operation=" + encodeURIComponent(operation)
      : appointmentId ? paymentHref(appointmentId, practiceId) : SQUARE_PAYMENT_PATH
    redirect("/login?callbackUrl=" + encodeURIComponent(callback))
  }
  if (operation) {
    const result = await locateSquareReturn(config, userId, operation)
    if (!result) notFound()
    redirect(paymentHref(result.appointmentId, result.practiceId))
  }
  if (!practiceId) await sweepExpiredBookingPrepayments(prisma, { paymentProvider: "SQUARE", bookingGroup: { practiceClient: { userId } } })
  if (!appointmentId) {
    if (practiceId) redirect(calendarPracticeHref(SQUARE_RECEPTION_PATH, practiceId))
    const page = typeof pageValue === "string" && /^[1-9][0-9]{0,3}$/.test(pageValue) ? Number(pageValue) : 1
    const { rows, hasOlder } = await listSquareAppointments({ userId }, config, page)
    return <AppSurface title="Square appointment payments">
      <Link className="underline" href="/calendar">Back to Calendar</Link>
      {rows.length ? <ul className="space-y-3">{rows.map((row) => <li key={row.id}>
        <Link className="underline" href={paymentHref(row.id)}>{row.originalMerchantLabel} · {date(row.startsAt, row.bookingTimezone ?? row.practice.timezone)}</Link>
        {row.squarePayment?.paidAt ? <span> · Paid</span> : row.squarePayment?.orderCanceledAt && <span> · Checkout canceled</span>}
      </li>)}</ul> : <p>You have no Square appointment payments to review.</p>}
      {(page > 1 || hasOlder) && <nav aria-label="Appointment payment pages" className="flex gap-4">
        {page > 1 && <Link className="underline" href={SQUARE_PAYMENT_PATH + "?page=" + (page - 1)}>Newer payments</Link>}
        {hasOlder && page < 9999 && <Link className="underline" href={SQUARE_PAYMENT_PATH + "?page=" + (page + 1)}>Older payments</Link>}
      </nav>}
    </AppSurface>
  }
  const current = await loadSquareAppointment({ userId, practiceId }, appointmentId, config)
  if (!current) notFound()
  const { appointment, merchant } = current
  const hold = appointment.bookingGroup?.prepayment
  const originalHold = hold?.paymentProvider === "SQUARE" && !practiceId
  const cardHold = originalHold && hold.policyVersion === CARD_RESERVE_POLICY
  const depositHold = hold?.paymentProvider === "SQUARE" && hold.policyVersion === BOOKING_DEPOSIT_POLICY ? hold : null
  if (originalHold && hold.anchorAppointmentId !== appointment.id && (depositHold || hold.state !== "CONFIRMED")) {
    redirect(paymentHref(hold.anchorAppointmentId))
  }
  // Only the anchor carries the grouped Square receipt. Show the terms frozen with that hold.
  const deposit = depositHold?.anchorAppointmentId === appointment.id && depositHold.depositTotalCents != null
    ? { totalCents: depositHold.depositTotalCents, amountCents: depositHold.amountCents,
        balanceCents: depositHold.depositTotalCents - depositHold.amountCents, location: depositHold.squareLocationName } : null
  const consent = cardHold && hold.anchorAppointmentId === appointment.id
    ? await prisma.bookingCardConsent.findUnique({ where: { bookingGroupId: hold.bookingGroupId } }) : null
  const cardRows = consent ? await prisma.appointment.findMany({
    where: { bookingGroupId: hold!.bookingGroupId, practiceClient: { userId } },
    orderBy: { bookingGroupOrder: "asc" },
    select: { servicePriceCents: true, serviceCurrency: true, originalSquareMerchantId: true },
  }) : []
  const waitlistFeeWaived = Boolean(consent?.waitlistFeeWaiverOpeningId)
  const cardQuote = consent && cardReserveQuote(cardRows.map((row) => ({ amountCents: row.servicePriceCents,
    currency: row.serviceCurrency, merchantRef: row.originalSquareMerchantId })), consent, waitlistFeeWaived)
  const showCard = cardHold && consent?.sellerName && cardQuote && currentSquareCardHold(hold, merchant, config, consent.sellerName)
    && hold.squareLocationId && hold.squareLocationName
    && { locationId: hold.squareLocationId, locationName: hold.squareLocationName, sellerName: consent.sellerName }
  const showCardCheck = cardHold && consent?.dispatchStartedAt && originalSquareCardHold(hold, merchant, config)
  const fees = cardHold && hold.state === "CONFIRMED" ? await prisma.appointment.findMany({
    where: { bookingGroupId: hold.bookingGroupId, practiceClient: { userId }, noShowFee: { isNot: null } },
    select: { id: true, serviceName: true },
  }) : []
  const receipt = appointment.squarePayment
  const credit = appointment.bookingGroup?.creditRedemption
  const checkoutPending = receipt?.dispatchStartedAt && !receipt.paidAt && !receipt.orderCanceledAt
  const statusLabel = receipt?.checkoutUrl ? "Check payment status"
    : receipt?.checkoutSearchCursor || receipt?.checkoutSearchOffset ? "Continue looking for the original checkout"
      : "Check for the original Square Checkout"
  const quote = config.enabled && squareAppointmentQuote(appointment, merchant, Boolean(practiceId))
  const amountCents = receipt?.amountCents ?? deposit?.amountCents ?? (quote ? quote.amountCents : !cardHold && originalHold ? hold.amountCents : null)
  const cancelled = appointment.status === "CANCELLED"
  const location = bookedFixedLocation(appointment)
  return <AppSurface title={deposit ? "Appointment deposit" : practiceId ? "Collect appointment payment" : cardHold ? "Card to reserve" : "Appointment payment"} description={date(appointment.startsAt, appointment.bookingTimezone ?? appointment.practice.timezone)}>
    <div className="space-y-4">
      <Link className="underline" href={practiceId ? calendarPracticeHref(SQUARE_RECEPTION_PATH, practiceId) : SQUARE_PAYMENT_PATH}>
        {practiceId ? "Back to Square reception payments" : "All Square appointment payments"}
      </Link>
      {location && <FixedLocationDetails location={location} />}
      {practiceId && <p>{appointment.practiceClient.displayName} · {appointment.serviceName || "Appointment"}</p>}
      {credit?.giftState && <BookingCreditReceiptSummary credit={bookingCreditReceipt(credit)} remainderPaid={Boolean(receipt?.paidAt)} />}
      <dl className="space-y-2">
        <div><dt className="font-medium">Collecting business</dt><dd>{receipt?.sellerName ?? appointment.originalMerchantLabel}</dd></div>
        {deposit?.location && <div><dt className="font-medium">Square location</dt><dd>{deposit.location}</dd></div>}
        {deposit && <div><dt className="font-medium">Booking total</dt><dd>{money.format(deposit.totalCents / 100)}</dd></div>}
        {amountCents !== null && <div><dt className="font-medium">{deposit ? receipt?.paidAt ? "Deposit paid" : "Deposit"
          : receipt?.paidAt ? "Amount paid" : credit?.giftState ? "Payment remainder" : "Appointment amount"}</dt>
          <dd>{money.format(amountCents / 100)}</dd></div>}
        {deposit && <div><dt className="font-medium">{cancelled ? "Original remaining balance" : "Remaining balance at the appointment"}</dt>
          <dd>{money.format(deposit.balanceCents / 100)}</dd></div>}
      </dl>
      {originalHold && hold.state === "AWAITING_APPROVAL" && <p role="status">The practice needs to approve your request before {cardHold ? "card setup" : "payment"} opens.</p>}
      {originalHold && hold.state === "AWAITING_PAYMENT" && hold.expiresAt && <p>
        Complete {cardHold ? "card setup" : deposit ? "the deposit payment" : "payment"} before {date(hold.expiresAt, appointment.practice.timezone)} ({appointment.practice.timezone}) to confirm this booking.
      </p>}
      {originalHold && hold.state === "RELEASED" && <p role="status">This booking hold ended. Choose another available time to book.</p>}
      {originalHold && hold.state === "PAID_REVIEW" && <p role="status">Square reported payment after the booking could no longer be confirmed. Contact the collecting business to review your payment.</p>}
      {practiceId && hold?.paymentProvider === "SQUARE" && hold.state === "PAID_REVIEW" && receipt?.paidAt
        && <p role="status">This late payment needs review by the collecting business. The booking hold ended.</p>}
      {originalHold && hold.state === "CONFIRMED" && (!deposit || appointment.status === "CONFIRMED")
        && <p role="status">{cardHold ? "Square verified the saved card. Your booking is confirmed."
          : deposit ? "Your booking is confirmed." : "Your prepaid booking is confirmed."}</p>}
      {deposit && cancelled && <p role="status">This appointment was canceled.</p>}
      {originalHold && (deposit || credit?.giftState) && (appointment.status === "REQUESTED" || appointment.status === "CONFIRMED")
        && <Link className="underline" href={"/calendar/my-bookings?appointment=" + encodeURIComponent(appointment.id)}>Manage booking</Link>}
      {waitlistFeeWaived && <p>Late cancellation and no-show fees are waived for this waitlist booking ($0.00).</p>}
      {showCardCheck && <form action={checkSquareBookingCardAction} className="space-y-2">
        <p role="status">Square has yet to verify the card. Check the original setup before continuing.</p>
        <input type="hidden" name="appointmentId" value={appointment.id} />
        <Button type="submit" variant="outline">Check Square card setup</Button>
      </form>}
      {showCard && !consent.dispatchStartedAt && <SquareCardReserveForm mode={config.mode} applicationId={config.applicationId}
        {...showCard} appointmentId={appointment.id} termsKey={consent.termsKey} sellerKey={hold.sellerIdentityKey}
        waitlistFeeWaived={waitlistFeeWaived} maximumFee={money.format(cardQuote.maximumFeeCents / 100)} cancelHours={consent.cancelHours} graceMinutes={consent.graceMinutes} />}
      {status === "card-unavailable" && <p role="status">Square could not verify this card setup. Review the current setup status.</p>}
      {fees.map((fee) => <Link key={fee.id} className="block underline"
        href={NO_SHOW_FEE_PAYMENT_PATH + "?appointment=" + encodeURIComponent(fee.id)}>Review fee · {fee.serviceName ?? "Appointment"}</Link>)}
      {receipt?.paidAt && <p role="status">{deposit
        ? `Square confirmed a deposit of ${money.format(receipt.amountCents / 100)} to ${receipt.sellerName}.`
        : `Square confirmed payment to ${receipt.sellerName}.`}</p>}
      {practiceId && receipt?.paidAt && <AppointmentRefundPanel userId={userId} practiceId={practiceId}
        appointmentId={appointment.id} provider="square" />}
      {receipt?.orderCanceledAt && !receipt.paidAt && <p role="status">Square confirmed the original checkout was canceled without payment.</p>}
      {checkoutPending && <p role="status">Square has yet to confirm this payment.</p>}
      {checkoutPending && <form action={checkSquareAppointmentStatus}>
        <input type="hidden" name="appointmentId" value={appointment.id} />
        {practiceId && <input type="hidden" name="practiceId" value={practiceId} />}
        <Button type="submit" variant="outline">{statusLabel}</Button>
      </form>}
      {status === "check-unavailable" && <p role="status">Square could not verify the original payment. You can check again.</p>}
      {!receipt?.orderCanceledAt && status === "checkout-unavailable" && <p role="status">{receipt?.dispatchStartedAt
        ? "Square Checkout could not be opened. Check for the original checkout or payment."
        : "Square Checkout could not be opened. You can try again."}</p>}
      {!receipt?.paidAt && !receipt?.orderCanceledAt && !quote && (!originalHold || (hold.state === "AWAITING_PAYMENT" && !showCard && !showCardCheck)) && <p role="status">Square collection is unavailable for this appointment’s collecting business.</p>}
      {quote && (!receipt?.dispatchStartedAt || receipt.checkoutUrl) && <form action={beginSquareAppointmentPayment} className="space-y-3">
        <p>{practiceId ? "Open Square Checkout for the client to review and pay" : "Pay"} {money.format(quote.amountCents / 100)} to {quote.merchant.sellerName} at {quote.merchant.locationName} through Square.</p>
        <input type="hidden" name="appointmentId" value={appointment.id} />
        {practiceId && <input type="hidden" name="practiceId" value={practiceId} />}
        <input type="hidden" name="amountCents" value={quote.amountCents} />
        <input type="hidden" name="merchantRef" value={quote.merchant.id} />
        <input type="hidden" name="sellerName" value={quote.merchant.sellerName} />
        <input type="hidden" name="locationName" value={quote.merchant.locationName} />
        <Button type="submit">{receipt?.checkoutUrl ? "Return to Square Checkout" : practiceId ? "Open Square Checkout"
          : deposit ? "Pay deposit with Square" : "Pay with Square"}</Button>
      </form>}
    </div>
  </AppSurface>
}
