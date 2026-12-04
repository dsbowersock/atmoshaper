import { AppointmentRefundPanel } from "../appointment-refund-panel"
import { SQUARE_PAYMENT_PATH, SQUARE_RECEPTION_PATH, squareConfig } from "@/lib/practice-payments/square-appointment-provider"
import { loadSquareAppointment } from "@/lib/practice-payments/square-appointment-service"
import Link from "next/link"
import { notFound, redirect } from "next/navigation"
import { beginReceptionAppointmentPayment, manageReceptionPaymentSettings } from "@/app/calendar/actions/reception-payments"
import { AppSurface } from "@/components/ui/app-surface"
import { Button } from "@/components/ui/button"
import { calendarPracticeHref } from "@/lib/calendar-practice-navigation"
import { canAccessAppointmentPilotRecord, canStartAppointmentPilotPayment, isAppointmentPilotPractice } from "@/lib/practice-payments/pilot-access"
import { prisma } from "@/lib/prisma"
import { getCurrentRscSession } from "@/lib/rsc-session"
import { listIndependentMerchantReviewReceipts } from "@/lib/practice-payments/booking-prepayment-service"
import { NO_SHOW_FEE_PATH } from "@/lib/practice-payments/no-show-fee-review"
import {
  appointmentStripeAmount, appointmentStripeQuote, confirmedAppointmentStripeSeller, listReceptionAppointments, loadPaymentAppointment, paymentRequiredHold,
} from "@/lib/practice-payments/appointment-stripe-service"
import {
  APPOINTMENT_PAYMENT_PATH, PRACTICE_RECEPTION_PAYMENT_PATH, PRACTICE_STRIPE_PATH, appointmentStripeConfig, appointmentStripeCreationConfig,
} from "@/lib/practice-payments/stripe-appointment-provider"

const money = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" })
const receptionHref = (practiceId: string, appointment?: string) =>
  calendarPracticeHref(PRACTICE_RECEPTION_PAYMENT_PATH, practiceId, appointment ? { appointment } : undefined)

export default async function ReceptionPayments({ searchParams }: {
  searchParams: Promise<{ practice?: string; appointment?: string; status?: string; page?: string }>
}) {
  const config = appointmentStripeCreationConfig()
  const receiptConfig = config ?? appointmentStripeConfig()
  const square = squareConfig()
  const { practice: practiceId, appointment: appointmentId, status, page: pageValue } = await searchParams
  if (typeof practiceId !== "string" || !practiceId || practiceId.length > 120
    || (appointmentId !== undefined && (typeof appointmentId !== "string" || !appointmentId || appointmentId.length > 120))) notFound()
  const squareHref = appointmentId ? calendarPracticeHref(SQUARE_PAYMENT_PATH, practiceId, { appointment: appointmentId })
    : calendarPracticeHref(SQUARE_RECEPTION_PATH, practiceId)
  if (!receiptConfig) {
    if (square) redirect(squareHref)
    notFound()
  }
  const receiptMode = config ? undefined : receiptConfig.livemode
  const userId = (await getCurrentRscSession())?.user?.id
  if (!userId) redirect("/login?callbackUrl=" + encodeURIComponent(receptionHref(practiceId, appointmentId)))
  const member = await prisma.practiceMembership.findUnique({
    where: { practiceId_userId: { practiceId, userId } },
    select: {
      id: true, role: true, practitionerMerchantOffer: true, practitionerMerchantId: true,
      practice: { select: { name: true, timezone: true } },
    },
  })
  if (!member || !["OWNER", "THERAPIST", "STAFF"].includes(member.role)
    || !canAccessAppointmentPilotRecord("owner", userId, practiceId)
    || (isAppointmentPilotPractice(practiceId) && member.role !== "OWNER")) notFound()
  const canManageSettings = canStartAppointmentPilotPayment("owner", userId, practiceId)
  const dateLabel = (value: Date) => value.toLocaleString("en-US", { dateStyle: "medium", timeStyle: "short", timeZone: member.practice.timezone })
  const page = typeof pageValue === "string" && /^[1-9][0-9]{0,3}$/.test(pageValue) ? Number(pageValue) : 1
  const pageHref = (next: number) => calendarPracticeHref(PRACTICE_RECEPTION_PAYMENT_PATH, practiceId, { page: String(next) })

  if (appointmentId) {
    if (square && await loadSquareAppointment({ userId, practiceId }, appointmentId, square).catch(() => null)) redirect(squareHref)
    const appointment = await loadPaymentAppointment(userId, appointmentId, prisma, { practiceId, receiptMode })
    if (!appointment) notFound()
    const hold = paymentRequiredHold(appointment)
    if (hold && (hold.anchorAppointmentId !== appointment.id || !appointment.stripePayment?.paidAt)) notFound()
    const depositTotal = hold?.depositTotalCents
    const depositBalance = hold && depositTotal != null ? depositTotal - hold.amountCents : null
    const payment = appointment.stripePayment
    const attempt = payment?.attempts[0]
    const credit = appointment.bookingGroup?.creditRedemption
    const amount = payment?.amountCents ?? (credit?.giftState && credit.serviceAmountCents !== null
      ? credit.serviceAmountCents - credit.amountCents : credit ? null : appointmentStripeAmount(appointment))
    const outstanding = !payment?.paidAt && (attempt?.state === "PENDING" || (attempt?.state === "RESERVED" && Boolean(attempt.dispatchStartedAt)))
    const quote = config && appointmentStripeQuote(appointment, true)
    const seller = config && quote && await confirmedAppointmentStripeSeller(appointment, quote, config).catch(() => null)
    const check = attempt?.sessionId && APPOINTMENT_PAYMENT_PATH + "?attempt=" + encodeURIComponent(attempt.id) + "&session_id=" + encodeURIComponent(attempt.sessionId)

    return <AppSurface title="Collect appointment payment" description={dateLabel(appointment.startsAt)}>
      <div className="space-y-4">
        <Link className="underline" href={receptionHref(practiceId)}>Back to reception payments</Link>
        <p>{appointment.practiceClient.displayName} · {appointment.serviceName || "Appointment"}</p>
        <dl className="space-y-2">
          <div><dt className="font-medium">Collecting business</dt><dd>{appointment.originalMerchantLabel || "Unavailable"}</dd></div>
          <div><dt className="font-medium">{payment?.paidAt ? depositBalance !== null ? "Deposit paid" : "Amount paid" : credit?.giftState ? "Payment remainder" : "Appointment amount"}</dt>
            <dd>{amount === null ? "Unavailable" : money.format(amount / 100)}</dd></div>
          {depositBalance !== null && <div><dt className="font-medium">{appointment.status === "CANCELLED" ? "Original remaining balance" : "Remaining balance at the appointment"}</dt>
            <dd>{money.format(depositBalance / 100)}</dd></div>}
        </dl>
        {payment?.paidAt && <p role="status">Stripe confirmed payment{payment.sellerName ? " to " + payment.sellerName : ""}.</p>}
        {payment?.paidAt && <AppointmentRefundPanel userId={userId} practiceId={practiceId}
          appointmentId={appointment.id} provider="stripe" />}
        {hold?.state === "PAID_REVIEW" && <p role="status">Payment needs merchant review. The booking hold was released.</p>}
        {outstanding && <p role="status">Stripe has yet to confirm the outcome of Checkout.</p>}
        {!payment?.paidAt && check && outstanding && <Link className="underline" href={check}>Check payment with Stripe</Link>}
        {status === "checkout-unavailable" && <p role="status">Checkout could not be opened. Review the amount and collecting business before trying again.</p>}
        {!payment?.paidAt && !seller && <p role="status">
          {!config
            ? "Opening new Stripe Checkout is paused."
            : appointment.merchant?.collectionEnabled === false
              ? "This appointment’s collecting business has disabled Stripe collection."
              : ["CONFIRMED", "COMPLETED"].includes(appointment.status)
                ? "Stripe collection is unavailable for this appointment’s collecting business."
                : "This appointment is ineligible for ordinary payment collection."}
        </p>}
        {seller && quote && <form action={beginReceptionAppointmentPayment} className="space-y-3">
          <p>Open Stripe Checkout for the client to review and pay {money.format(quote.amountCents / 100)} to {seller.sellerName}.</p>
          <p>Stripe’s statement descriptor is {seller.statementDescriptor}.</p>
          <input type="hidden" name="practiceId" value={practiceId} />
          <input type="hidden" name="appointmentId" value={appointment.id} />
          <input type="hidden" name="merchantRef" value={quote.merchant.id} />
          <input type="hidden" name="sellerName" value={seller.sellerName} />
          <input type="hidden" name="statementDescriptor" value={seller.statementDescriptor} />
          <input type="hidden" name="sellerIdentityKey" value={seller.sellerIdentityKey} />
          <input type="hidden" name="amountCents" value={quote.amountCents} />
          <Button type="submit">{outstanding ? "Return to Stripe Checkout" : "Open Stripe Checkout"}</Button>
        </form>}
      </div>
    </AppSurface>
  }

  const [collection, merchantReviews, merchant] = await Promise.all([
    listReceptionAppointments(userId, practiceId, page, receiptMode),
    member.role === "OWNER" && listIndependentMerchantReviewReceipts(userId, practiceId, receiptConfig.livemode, page),
    !config || member.role === "STAFF" ? null : prisma.practiceStripeMerchant.findFirst({
      where: {
        accountId: { not: null }, livemode: config.livemode,
        ...(member.role === "OWNER" ? { practiceId } : {
          practiceId: { not: practiceId },
          practice: { independentOwnerId: userId, memberships: { some: { userId, role: "OWNER" } } },
        }),
      },
      select: { id: true, practiceId: true, collectionEnabled: true, practice: { select: { name: true } } },
      orderBy: [{ createdAt: "asc" }, { id: "asc" }],
    }),
  ])
  const practitionerRoute = member.role === "THERAPIST" && merchant?.id === member.practitionerMerchantId
  const historicalRoute = config && member.role === "THERAPIST" && merchant && await prisma.appointment.findFirst({
    where: { practiceId, therapistId: userId, originalStripeMerchantId: merchant.id },
    select: { id: true },
  })
  const canManageMerchant = Boolean(merchant && canStartAppointmentPilotPayment("owner", userId, practiceId, merchant.practiceId))
  const team = config && canManageSettings && (member.role === "OWNER" || practitionerRoute || historicalRoute)
    ? await prisma.practiceMembership.findMany({
      where: { practiceId, role: { in: member.role === "OWNER" ? ["THERAPIST", "STAFF"] : ["OWNER", "STAFF"] } },
      select: {
        id: true, role: true, practitionerMerchantOffer: true,
        practitionerMerchant: { select: { practice: { select: { name: true } } } },
        user: { select: { name: true, email: true } },
        receptionGrants: { where: { merchantId: merchant?.id ?? "" }, select: { merchantId: true } },
        noShowFeeGrants: { where: { merchantId: merchant?.id ?? "" }, select: { merchantId: true } },
      },
      orderBy: [{ createdAt: "asc" }, { id: "asc" }],
    }) : []

  return <AppSurface title="Reception payments" description={member.practice.name}>
    <div className="space-y-6">
      <Link className="underline" href={calendarPracticeHref("/calendar", practiceId)}>Back to practice Calendar</Link>
      <Link className="block underline" href={calendarPracticeHref(NO_SHOW_FEE_PATH, practiceId)}>Review no-show fees</Link>
      {square && <Link className="block underline" href={squareHref}>Square reception payments</Link>}
      {status === "settings-saved" && <p role="status">Payment settings saved.</p>}
      {status === "settings-unavailable" && <p role="status">Payment settings could not be changed. Review the current practice and connection.</p>}
      {merchantReviews && (merchantReviews.receipts.length > 0 || page > 1) && <section className="space-y-3">
        <h2 className="text-lg font-semibold">Prepayment receipts needing review</h2>
        <p>Stripe verified these payments after the booking could no longer be confirmed.</p>
        <ul className="space-y-3">{merchantReviews.receipts.map((receipt) => <li key={receipt.paymentIntentId}>
          <p>{money.format(receipt.amountCents / 100)} · {dateLabel(receipt.paidAt)}</p>
          <p>Stripe payment reference <code className="break-all">{receipt.paymentIntentId}</code></p>
        </li>)}</ul>
      </section>}
      {collection && <section className="space-y-3">
        <h2 className="text-lg font-semibold">Appointments</h2>
        {collection.appointments.length === 0 ? <p>No appointments are available within your collection permissions.</p>
          : <ul className="space-y-3">{collection.appointments.map((appointment) => <li key={appointment.id}>
            <Link className="underline" href={receptionHref(practiceId, appointment.id)}>
              {appointment.practiceClient.displayName} · {appointment.serviceName || "Appointment"} · {dateLabel(appointment.startsAt)}
            </Link>
            <p>{appointment.originalMerchantLabel || "Collecting business unavailable"}{appointment.stripePayment?.paidAt ? appointment.bookingPrepaymentAnchor?.depositTotalCents != null ? " · Deposit paid" : " · Paid" : ""}</p>
          </li>)}</ul>}
        {(page > 1 || collection.hasOlder || (merchantReviews && merchantReviews.hasOlder)) && <nav aria-label="Reception payment pages" className="flex gap-4">
          {page > 1 && <Link className="underline" href={pageHref(page - 1)}>Newer appointments</Link>}
          {(collection.hasOlder || (merchantReviews && merchantReviews.hasOlder)) && page < 9999 && <Link className="underline" href={pageHref(page + 1)}>Older payments</Link>}
        </nav>}
      </section>}
      {config && canManageSettings && member.role === "THERAPIST" && member.practitionerMerchantOffer && <section className="space-y-3">
        <h2 className="text-lg font-semibold">Collect through your own business</h2>
        {merchant?.collectionEnabled ? <form action={manageReceptionPaymentSettings} className="space-y-3">
          <p>Authorize {merchant.practice.name} to collect future bookings assigned to you at {member.practice.name} under its pay-at-appointment policy.</p>
          <input type="hidden" name="practiceId" value={practiceId} />
          <input type="hidden" name="merchantPracticeId" value={merchant.practiceId} />
          <input type="hidden" name="membershipId" value={member.id} />
          <input type="hidden" name="offer" value={member.practitionerMerchantOffer} />
          <Button type="submit" name="operation" value="accept">Authorize my business</Button>
        </form> : <p>Connect and confirm Stripe in your independent practice to accept.</p>}
      </section>}
      {config && canManageSettings && member.role === "OWNER" && <section className="space-y-3">
        <h2 className="text-lg font-semibold">Collecting business for future bookings</h2>
        {team.filter((teammate) => teammate.role === "THERAPIST").map((teammate) => (
          <form key={teammate.id} action={manageReceptionPaymentSettings} className="space-y-2">
            <p>{teammate.user.name || teammate.user.email || "Therapist"} · {teammate.practitionerMerchant?.practice.name || member.practice.name}
              {teammate.practitionerMerchantOffer && " · Awaiting practitioner authorization"}</p>
            <input type="hidden" name="practiceId" value={practiceId} />
            <input type="hidden" name="membershipId" value={teammate.id} />
            {teammate.practitionerMerchant || teammate.practitionerMerchantOffer
              ? <Button type="submit" variant="outline" name="operation" value="reset">Use practice business for future bookings</Button>
              : <Button type="submit" variant="outline" name="operation" value="offer">Offer practitioner collection</Button>}
          </form>
        ))}
        <Link className="underline" href={calendarPracticeHref(PRACTICE_STRIPE_PATH, practiceId)}>Manage practice Stripe connection</Link>
      </section>}
      {merchant && canManageMerchant && (member.role === "OWNER" || practitionerRoute || historicalRoute) && <section className="space-y-3">
        <h2 className="text-lg font-semibold">Reception permissions for {merchant.practice.name}</h2>
        <p>Grant ordinary appointment collection through this business to a member of {member.practice.name}.</p>
        {team.filter((teammate) => teammate.role === "STAFF" || teammate.role === "OWNER").map((teammate) => {
          const granted = teammate.receptionGrants.length > 0
          return <form key={teammate.id} action={manageReceptionPaymentSettings} className="space-y-2">
            <p>{teammate.user.name || teammate.user.email || "Practice member"} · {granted ? "Collection allowed" : "No collection access"}</p>
            <input type="hidden" name="practiceId" value={practiceId} />
            <input type="hidden" name="merchantPracticeId" value={merchant.practiceId} />
            <input type="hidden" name="membershipId" value={teammate.id} />
            <Button type="submit" variant="outline" name="operation" value={granted ? "revoke" : "grant"}>
              {granted ? "Revoke collection" : "Allow collection"}
            </Button>
          </form>
        })}
      </section>}
      {merchant && canManageMerchant && (member.role === "OWNER" || practitionerRoute || historicalRoute) && <section className="space-y-3">
        <h2 className="text-lg font-semibold">No-show fee permissions for {merchant.practice.name}</h2>
        <p>These permissions allow a practice member to review, charge or waive an eligible fee for this business.</p>
        {team.filter((teammate) => teammate.role === "STAFF" || teammate.role === "OWNER").map((teammate) => {
          const granted = teammate.noShowFeeGrants.length > 0
          return <form key={teammate.id} action={manageReceptionPaymentSettings} className="space-y-2">
            <p>{teammate.user.name || teammate.user.email || "Practice member"} · {granted ? "Fee review allowed" : "No fee authority"}</p>
            <input type="hidden" name="practiceId" value={practiceId} />
            <input type="hidden" name="merchantPracticeId" value={merchant.practiceId} />
            <input type="hidden" name="membershipId" value={teammate.id} />
            <Button type="submit" variant="outline" name="operation" value={granted ? "no-show-revoke" : "no-show-grant"}>
              {granted ? "Revoke fee authority" : "Allow fee review and collection"}
            </Button>
          </form>
        })}
      </section>}
    </div>
  </AppSurface>
}
