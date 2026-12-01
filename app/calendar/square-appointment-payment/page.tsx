import Link from "next/link"
import { notFound, redirect } from "next/navigation"
import { AppSurface } from "@/components/ui/app-surface"
import { Button } from "@/components/ui/button"
import { beginSquareAppointmentPayment } from "@/app/calendar/actions/square-appointment"
import { calendarPracticeHref } from "@/lib/calendar-practice-navigation"
import { getCurrentRscSession } from "@/lib/rsc-session"
import { listSquareAppointments, loadSquareAppointment, locateSquareReturn, squareAppointmentQuote } from "@/lib/practice-payments/square-appointment-service"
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
  if (!appointmentId) {
    if (practiceId) redirect(calendarPracticeHref(SQUARE_RECEPTION_PATH, practiceId))
    const page = typeof pageValue === "string" && /^[1-9][0-9]{0,3}$/.test(pageValue) ? Number(pageValue) : 1
    const { rows, hasOlder } = await listSquareAppointments({ userId }, config, page)
    return <AppSurface title="Square appointment payments">
      <Link className="underline" href="/calendar">Back to Calendar</Link>
      {rows.length ? <ul className="space-y-3">{rows.map((row) => <li key={row.id}>
        <Link className="underline" href={paymentHref(row.id)}>{row.originalMerchantLabel} · {date(row.startsAt, row.practice.timezone)}</Link>
        {row.squarePayment?.paidAt && <span> · Paid</span>}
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
  const receipt = appointment.squarePayment
  const quote = config.enabled && squareAppointmentQuote(appointment, merchant, Boolean(practiceId))
  const amountCents = receipt?.amountCents ?? (quote ? quote.amountCents : null)
  return <AppSurface title={practiceId ? "Collect appointment payment" : "Appointment payment"} description={date(appointment.startsAt, appointment.practice.timezone)}>
    <div className="space-y-4">
      <Link className="underline" href={practiceId ? calendarPracticeHref(SQUARE_RECEPTION_PATH, practiceId) : SQUARE_PAYMENT_PATH}>
        {practiceId ? "Back to Square reception payments" : "All Square appointment payments"}
      </Link>
      {practiceId && <p>{appointment.practiceClient.displayName} · {appointment.serviceName || "Appointment"}</p>}
      <dl className="space-y-2">
        <div><dt className="font-medium">Collecting business</dt><dd>{receipt?.sellerName ?? appointment.originalMerchantLabel}</dd></div>
        {amountCents !== null && <div><dt className="font-medium">{receipt?.paidAt ? "Amount paid" : "Appointment amount"}</dt>
          <dd>{money.format(amountCents / 100)}</dd></div>}
      </dl>
      {receipt?.paidAt && <p role="status">Square confirmed payment to {receipt.sellerName}.</p>}
      {receipt && !receipt.paidAt && <p role="status">Square has yet to confirm this payment.</p>}
      {receipt && !receipt.paidAt && <Link className="underline" href={paymentHref(appointmentId, practiceId)}>Check payment status</Link>}
      {status === "checkout-unavailable" && <p role="status">Square Checkout could not be opened. Review the original payment status before trying again.</p>}
      {!receipt?.paidAt && !quote && <p role="status">Square collection is unavailable for this appointment’s collecting business.</p>}
      {quote && (!receipt || receipt.checkoutUrl) && <form action={beginSquareAppointmentPayment} className="space-y-3">
        <p>{practiceId ? "Open Square Checkout for the client to review and pay" : "Pay"} {money.format(quote.amountCents / 100)} to {quote.merchant.sellerName} at {quote.merchant.locationName} through Square.</p>
        <input type="hidden" name="appointmentId" value={appointment.id} />
        {practiceId && <input type="hidden" name="practiceId" value={practiceId} />}
        <input type="hidden" name="amountCents" value={quote.amountCents} />
        <input type="hidden" name="merchantRef" value={quote.merchant.id} />
        <input type="hidden" name="sellerName" value={quote.merchant.sellerName} />
        <input type="hidden" name="locationName" value={quote.merchant.locationName} />
        <Button type="submit">{receipt ? "Return to Square Checkout" : practiceId ? "Open Square Checkout" : "Pay with Square"}</Button>
      </form>}
    </div>
  </AppSurface>
}
