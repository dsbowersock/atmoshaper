import Link from "next/link"
import { notFound, redirect } from "next/navigation"
import { AppSurface } from "@/components/ui/app-surface"
import { Button } from "@/components/ui/button"
import { manageSquareReception } from "@/app/calendar/actions/square-appointment"
import { calendarPracticeHref } from "@/lib/calendar-practice-navigation"
import { canAccessAppointmentPilotRecord, canStartAppointmentPilotPayment, isAppointmentPilotPractice } from "@/lib/practice-payments/pilot-access"
import { prisma } from "@/lib/prisma"
import { getCurrentRscSession } from "@/lib/rsc-session"
import { listSquareAppointments, listSquareMerchantReviewReceipts } from "@/lib/practice-payments/square-appointment-service"
import { SQUARE_PAYMENT_PATH, SQUARE_RECEPTION_PATH, SQUARE_SETUP_PATH, squareConfig } from "@/lib/practice-payments/square-appointment-provider"

export default async function SquareReception({ searchParams }: {
  searchParams: Promise<{ practice?: string; status?: string; page?: string }>
}) {
  const config = squareConfig()
  if (!config) notFound()
  const { practice: practiceId, status, page: pageValue } = await searchParams
  if (typeof practiceId !== "string" || !practiceId || practiceId.length > 120) notFound()
  const userId = (await getCurrentRscSession())?.user?.id
  const here = calendarPracticeHref(SQUARE_RECEPTION_PATH, practiceId)
  if (!userId) redirect("/login?callbackUrl=" + encodeURIComponent(here))
  const member = await prisma.practiceMembership.findUnique({
    where: { practiceId_userId: { practiceId, userId } },
    select: { id: true, role: true, practitionerSquareOffer: true, practitionerSquareMerchantId: true,
      practice: { select: { name: true, timezone: true, bookingPaymentMode: true } } },
  })
  if (!member || !canAccessAppointmentPilotRecord("owner", userId, practiceId)
    || (isAppointmentPilotPractice(practiceId) && member.role !== "OWNER")) notFound()
  const canManageSettings = canStartAppointmentPilotPayment("owner", userId, practiceId)
  const cardRequired = member.practice.bookingPaymentMode === "CARD_TO_RESERVE"
  const page = typeof pageValue === "string" && /^[1-9][0-9]{0,3}$/.test(pageValue) ? Number(pageValue) : 1
  const pageHref = (next: number) => calendarPracticeHref(SQUARE_RECEPTION_PATH, practiceId, { page: String(next) })
  const merchant = config.enabled && member.role !== "STAFF" ? await prisma.practiceSquareMerchant.findFirst({
    where: { mode: config.mode, applicationId: config.applicationId, locationId: { not: null },
      ...(member.role === "OWNER" ? { practiceId } : {
        practiceId: { not: practiceId },
        practice: { independentOwnerId: userId, memberships: { some: { userId, role: "OWNER" } } },
      }) },
    select: { id: true, practiceId: true, collectionEnabled: true, sellerName: true, cardReserveAuthorized: true },
    orderBy: { practiceId: "asc" },
  }) : null
  const historical = member.role === "THERAPIST" && merchant && await prisma.appointment.findFirst({
    where: { practiceId, therapistId: userId, originalSquareMerchantId: merchant.id }, select: { id: true },
  })
  const manageGrants = Boolean(merchant && canStartAppointmentPilotPayment("owner", userId, practiceId, merchant.practiceId) && (member.role === "OWNER" || merchant.id === member.practitionerSquareMerchantId || historical))
  const team = config.enabled && canManageSettings && (member.role === "OWNER" || manageGrants) ? await prisma.practiceMembership.findMany({
    where: { practiceId, role: { in: member.role === "OWNER" ? ["THERAPIST", "STAFF"] : ["OWNER", "STAFF"] } },
    select: { id: true, role: true, practitionerMerchantId: true, practitionerSquareOffer: true, practitionerSquareMerchantId: true,
      user: { select: { name: true, email: true } },
      squareReceptionGrants: { where: { merchantId: merchant?.id ?? "" }, select: { merchantId: true } },
      squareNoShowGrants: { where: { merchantId: merchant?.id ?? "" }, select: { merchantId: true } },
    }, orderBy: { createdAt: "asc" },
  }) : []
  const collection = member.role !== "THERAPIST" ? await listSquareAppointments({ userId, practiceId }, config, page) : null
  const reviewReceipts = member.role === "OWNER" ? await listSquareMerchantReviewReceipts(userId, practiceId, config, page) : null
  const money = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" })
  const date = (value: Date) => value.toLocaleString("en-US", { dateStyle: "medium", timeStyle: "short", timeZone: member.practice.timezone })

  return <AppSurface title="Square reception payments" description={member.practice.name}>
    <div className="space-y-6">
      <Link className="underline" href={calendarPracticeHref("/calendar", practiceId)}>Back to practice Calendar</Link>
      {config.enabled && canManageSettings && member.role === "OWNER" && <Link className="block underline" href={calendarPracticeHref(SQUARE_SETUP_PATH, practiceId)}>Square payments setup</Link>}
      {status === "settings-saved" && <p role="status">Square reception settings saved.</p>}
      {status === "settings-unavailable" && <p role="status">Square reception settings could not be changed.</p>}
      {collection && <section className="space-y-3">
        <h2 className="text-lg font-semibold">Appointments</h2>
        {collection.rows.length ? <ul className="space-y-3">{collection.rows.map((row) => <li key={row.id}>
          <Link className="underline" href={calendarPracticeHref(SQUARE_PAYMENT_PATH, practiceId, { appointment: row.id })}>
            {row.practiceClient.displayName} · {row.serviceName || "Appointment"} · {date(row.startsAt)}
          </Link>
          <p>{row.originalMerchantLabel}{row.squarePayment?.paidAt ? " · Paid" : row.squarePayment?.orderCanceledAt ? " · Checkout canceled" : ""}</p>
        </li>)}</ul> : <p>No Square appointments are available within your collection permissions.</p>}
        {(page > 1 || collection.hasOlder) && <nav aria-label="Reception payment pages" className="flex gap-4">
          {page > 1 && <Link className="underline" href={pageHref(page - 1)}>Newer payments</Link>}
          {collection.hasOlder && page < 9999 && <Link className="underline" href={pageHref(page + 1)}>Older payments</Link>}
        </nav>}
      </section>}
      {reviewReceipts && (reviewReceipts.rows.length > 0 || page > 1) && <section className="space-y-3">
        <h2 className="text-lg font-semibold">Late prepayments to review</h2>
        <ul className="space-y-2">{reviewReceipts.rows.map((receipt) => <li key={receipt.id}>
          {money.format(receipt.amountCents / 100)} · {receipt.paidAt && date(receipt.paidAt)} · Square payment {receipt.paymentId}
        </li>)}</ul>
        {(page > 1 || reviewReceipts.hasOlder) && <nav aria-label="Merchant receipt pages" className="flex gap-4">
          {page > 1 && <Link className="underline" href={pageHref(page - 1)}>Newer receipts</Link>}
          {reviewReceipts.hasOlder && page < 9999 && <Link className="underline" href={pageHref(page + 1)}>Older receipts</Link>}
        </nav>}
      </section>}
      {config.enabled && canManageSettings && member.role === "THERAPIST" && member.practitionerSquareOffer && <section className="space-y-3">
        <h2 className="text-lg font-semibold">Collect through your own business</h2>
        {merchant?.collectionEnabled && (!cardRequired || (config.cardReserveEnabled && merchant.cardReserveAuthorized)) ? <form action={manageSquareReception} className="space-y-3">
          <p>Authorize {merchant.sellerName} to collect future bookings assigned to you at {member.practice.name} through Square.</p>
          <input type="hidden" name="practiceId" value={practiceId} />
          <input type="hidden" name="merchantPracticeId" value={merchant.practiceId} />
          <input type="hidden" name="membershipId" value={member.id} />
          <input type="hidden" name="offer" value={member.practitionerSquareOffer} />
          <Button type="submit" name="operation" value="accept">Authorize my Square business</Button>
        </form> : <p>Connect and confirm Square in your independent practice to accept.</p>}
      </section>}
      {team.some((target) => target.role === "THERAPIST" ? !target.practitionerMerchantId : manageGrants) && <section className="space-y-3">
        <h2 className="text-lg font-semibold">Square destinations and permissions</h2>
        {team.map((target) => {
          const isTherapist = target.role === "THERAPIST"
          const grant = target.squareReceptionGrants.length > 0
          const routed = Boolean(target.practitionerSquareMerchantId || target.practitionerSquareOffer)
          if (isTherapist ? target.practitionerMerchantId || (cardRequired && !config.cardReserveEnabled && !routed) : !manageGrants) return null
          const operation = isTherapist ? routed ? "reset" : "offer" : grant ? "revoke" : "grant"
          const label = isTherapist ? routed ? "Remove Square offer or route" : "Offer practitioner Square collection"
            : grant ? "Revoke Square collection" : "Grant Square collection"
          return <form key={target.id} action={manageSquareReception} className="space-y-2">
            <p>{target.user.name || target.user.email}{!isTherapist && merchant?.sellerName && " · " + merchant.sellerName}</p>
            <input type="hidden" name="practiceId" value={practiceId} />
            {merchant && <input type="hidden" name="merchantPracticeId" value={merchant.practiceId} />}
            <input type="hidden" name="membershipId" value={target.id} />
            <Button variant="outline" type="submit" name="operation" value={operation}>{label}</Button>
            {!isTherapist && (config.cardReserveEnabled || target.squareNoShowGrants.length > 0) &&
              <Button variant="outline" type="submit" name="operation" value={target.squareNoShowGrants.length ? "fee-revoke" : "fee-grant"}>
                {target.squareNoShowGrants.length ? "Revoke Square fee review" : "Grant Square fee review"}
              </Button>}
          </form>
        })}
      </section>}
    </div>
  </AppSurface>
}
