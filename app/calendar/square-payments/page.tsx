import Link from "next/link"
import { notFound, redirect } from "next/navigation"
import { AppSurface } from "@/components/ui/app-surface"
import { Button } from "@/components/ui/button"
import { connectAppointmentSquare, confirmAppointmentSquareLocation, manageSquareReception } from "@/app/calendar/actions/square-appointment"
import { calendarPracticeHref } from "@/lib/calendar-practice-navigation"
import { prisma } from "@/lib/prisma"
import { canStartAppointmentPilotPayment } from "@/lib/practice-payments/pilot-access"
import { getCurrentRscSession } from "@/lib/rsc-session"
import { squareLocationChoices } from "@/lib/practice-payments/square-appointment-merchant"
import { SQUARE_RECEPTION_PATH, SQUARE_SETUP_PATH, squareConfig } from "@/lib/practice-payments/square-appointment-provider"

export default async function SquarePayments({ searchParams }: { searchParams: Promise<{ practice?: string; status?: string }> }) {
  const config = squareConfig()
  if (!config?.enabled) notFound()
  const { practice: practiceId, status } = await searchParams
  if (typeof practiceId !== "string" || !practiceId || practiceId.length > 120) notFound()
  const userId = (await getCurrentRscSession())?.user?.id
  if (!userId) redirect("/login?callbackUrl=" + encodeURIComponent(calendarPracticeHref(SQUARE_SETUP_PATH, practiceId)))
  if (!canStartAppointmentPilotPayment("owner", userId, practiceId)) notFound()
  const owned = await prisma.practice.findFirst({
    where: { id: practiceId, memberships: { some: { userId, role: "OWNER" } } },
    select: { name: true, bookingPaymentMode: true, squareMerchant: { select: { applicationId: true, mode: true, merchantId: true,
      locationId: true, locationName: true, sellerName: true, collectionEnabled: true, useForNewAppointments: true,
      revokedAt: true, confirmedById: true, cardReserveAuthorized: true } } },
  })
  if (!owned) notFound()
  const merchant = owned.squareMerchant
  const compatible = !merchant || (merchant.mode === config.mode && merchant.applicationId === config.applicationId)
  const locations = merchant?.merchantId && compatible
    ? await squareLocationChoices(config, practiceId, userId).catch(() => []) : []
  const confirmed = merchant?.confirmedById && await prisma.practiceMembership.findFirst({
    where: { practiceId, userId: merchant.confirmedById, role: "OWNER" }, select: { id: true },
  })
  const ready = Boolean(confirmed && locations.some((location) => location.id === merchant?.locationId
    && location.sellerName === merchant?.sellerName && location.locationName === merchant?.locationName))
  const cardRequired = owned.bookingPaymentMode === "CARD_TO_RESERVE"
  const readyForPolicy = ready && (!cardRequired || (config.cardReserveEnabled && merchant?.cardReserveAuthorized))

  return <AppSurface title="Square appointment payments" description={owned.name}>
    <div className="space-y-4">
      <Link className="underline" href={calendarPracticeHref("/calendar", practiceId)}>Back to practice Calendar</Link>
      <Link className="block underline" href={calendarPracticeHref(SQUARE_RECEPTION_PATH, practiceId)}>Square reception payments</Link>
      {status === "unavailable" && <p role="status">Square setup could not be completed. Review the connection and try again.</p>}
      {status === "different-seller" && <p role="status">Choose the originally authorized Square seller to reconnect this practice.</p>}
      {status === "declined" && <p role="status">Square authorization was declined.</p>}
      {status === "settings-unavailable" && <p role="status">Square payment settings could not be changed.</p>}
      {status === "settings-saved" && <p role="status">Square payment settings saved.</p>}
      {!compatible && <p role="status">The original Square application is unavailable.</p>}
      {compatible && (!merchant?.merchantId || !locations.length || merchant.revokedAt) && <form action={connectAppointmentSquare} className="space-y-3">
        <p>Authorize your business in Square. If you need a seller account, finish account setup in Square before connecting.</p>
        <input type="hidden" name="practiceId" value={practiceId} />
        <Button type="submit">{merchant?.merchantId ? "Reconnect Square" : "Connect Square"}</Button>
      </form>}
      {compatible && merchant?.merchantId && config.cardReserveEnabled && <form action={connectAppointmentSquare} className="space-y-3">
        <p>Allow access to booking-specific Square customer records for card reservations.</p>
        <input type="hidden" name="practiceId" value={practiceId} />
        <input type="hidden" name="cardReserve" value="yes" />
        <Button type="submit">{merchant.cardReserveAuthorized ? "Refresh Square card-reserve permissions" : "Authorize Square card reservations"}</Button>
      </form>}
      {merchant?.merchantId && compatible && !locations.length && <p role="status">Square could not verify an active USD location with card processing.</p>}
      {merchant?.locationId && <p>{merchant.sellerName} · {merchant.locationName}</p>}
      {ready && <p role="status">Square verified the confirmed location and card payment readiness.</p>}
      {!ready && locations.filter((location) => !merchant?.locationId || merchant.locationId === location.id).map((location) => (
        <form action={confirmAppointmentSquareLocation} className="space-y-2" key={location.id}>
          <p>{location.sellerName} · {location.locationName}</p>
          <input type="hidden" name="practiceId" value={practiceId} />
          <input type="hidden" name="locationId" value={location.id} />
          <input type="hidden" name="sellerName" value={location.sellerName} />
          <input type="hidden" name="locationName" value={location.locationName} />
          <Button type="submit">Confirm Square location</Button>
        </form>
      ))}
      {compatible && merchant?.locationId && <form action={manageSquareReception} className="space-y-2">
        <input type="hidden" name="practiceId" value={practiceId} />
        <p>{merchant.collectionEnabled ? "Pausing collection blocks new Square Checkout requests." : "Square collection is paused."}</p>
        {(merchant.collectionEnabled || ready) && <Button type="submit" variant="outline" name="operation"
          value={merchant.collectionEnabled ? "disable" : "enable"}>{merchant.collectionEnabled ? "Pause Square collection" : "Enable Square collection"}</Button>}
      </form>}
      {compatible && merchant?.locationId && (readyForPolicy && merchant.collectionEnabled || merchant.useForNewAppointments) &&
        <form action={manageSquareReception} className="space-y-2">
          <input type="hidden" name="practiceId" value={practiceId} />
          {merchant.useForNewAppointments && <p>Square is the practice’s collecting destination for new bookings.</p>}
          <Button type="submit" variant="outline" name="operation" value={merchant.useForNewAppointments ? "clear-default" : "default"}>
            {merchant.useForNewAppointments ? "Stop using Square for new appointments" : "Use Square for new appointments"}
          </Button>
        </form>}
    </div>
  </AppSurface>
}
