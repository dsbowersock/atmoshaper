import Link from "next/link"
import { notFound } from "next/navigation"
import { CalendarOperatorShell } from "@/app/calendar/calendar-operator-shell"
import { AppSurface } from "@/components/ui/app-surface"
import { isCalendarDatabaseReady } from "@/lib/calendar-readiness"
import { formatPaymentMoney } from "@/lib/practice-payments/domain"
import { bookingCreditCurrency } from "@/lib/practice-payments/booking-credit-terms"
import { canAccessAppointmentPilotRecord } from "@/lib/practice-payments/pilot-access"
import { prisma } from "@/lib/prisma"
import { getCurrentRscSession } from "@/lib/rsc-session"
import { BookingCreditPurchaseForm } from "./form"

export default async function BookingCreditsPage({ searchParams }: { searchParams: Promise<{ practice?: string }> }) {
  const { practice: practiceId } = await searchParams
  const userId = (await getCurrentRscSession())?.user?.id
  if (!practiceId || !userId || !canAccessAppointmentPilotRecord("owner", userId, practiceId)
    || !await isCalendarDatabaseReady()) notFound()
  const practice = await prisma.practice.findFirst({
    where: { id: practiceId, memberships: { some: { userId, role: "OWNER" } } },
    select: {
      name: true,
      clients: { where: { userId: { not: null } }, orderBy: [{ displayName: "asc" }, { id: "asc" }],
        select: { id: true, displayName: true, user: { select: { name: true, email: true } } } },
      serviceTypes: { where: { active: true }, orderBy: { name: "asc" }, select: {
        name: true, bookingRole: true, classEligible: true, clientVisible: true,
        variants: { where: { active: true }, orderBy: { sortOrder: "asc" },
          select: { id: true, name: true, clientVisible: true, priceCents: true, currency: true } },
      } },
      bookingCredits: { orderBy: [{ createdAt: "desc" }, { id: "desc" }], take: 50,
        select: { id: true, label: true, kind: true, purchaseReference: true, remainingUnits: true, purchasedUnits: true, remainingCents: true, purchasedCents: true,
          purchaser: { select: { name: true, email: true } } } },
    },
  })
  if (!practice) notFound()

  const clients = practice.clients.map(({ id, displayName, user }) => ({
    value: id,
    label: [displayName || user?.name, user?.email].filter(Boolean).join(" · ") || "Client account",
  }))
  const services = practice.serviceTypes.flatMap((service) => service.variants.flatMap((variant) => {
    const label = `${service.name} · ${variant.name}`
    return [
      ...(service.bookingRole === "PRIMARY" && service.clientVisible && variant.clientVisible && (variant.priceCents ?? 0) > 0
        ? [{ value: `APPOINTMENT:${variant.id}`, label: `Appointment · ${label}` }] : []),
      ...(service.classEligible && bookingCreditCurrency(variant.currency) === "USD" ? [{ value: `CLASS:${variant.id}`, label: `Class · ${label}` }] : []),
    ]
  }))
  return (
    <CalendarOperatorShell width="standard">
      <Link className="text-sm text-primary underline" href={`/calendar/booking?practice=${encodeURIComponent(practiceId)}`}>Back to Online booking</Link>
      <AppSurface title={<h1>Passes, packages and gift credit</h1>} description={practice.name}>
        {clients.length
          ? <BookingCreditPurchaseForm practiceId={practiceId} clients={clients} services={services} />
          : <p className="text-sm">Add a client with an account before recording a purchase.</p>}
      </AppSurface>
      <AppSurface title={<h2>Recent purchases</h2>}>
        {practice.bookingCredits.length > 0 ? (
          <ul className="divide-y text-sm">
            {practice.bookingCredits.map(({ id, label, kind, purchaseReference, remainingUnits, purchasedUnits, remainingCents, purchasedCents, purchaser }) => (
              <li key={id} className="grid gap-1 py-2">
                <span className="break-words font-medium">{label} · {kind === "GIFT" ? "Gift credit" : kind === "PASS" ? "Pass" : "Package"}</span>
                <span className="break-words">{purchaser.name || purchaser.email || "Client account"} · {purchaseReference}</span>
                <span>{remainingCents != null && purchasedCents != null
                  ? `${formatPaymentMoney(remainingCents)} of ${formatPaymentMoney(purchasedCents)} remaining`
                  : `${remainingUnits} of ${purchasedUnits} units remaining`}</span>
              </li>
            ))}
          </ul>
        ) : <p className="text-sm">No completed purchases recorded.</p>}
      </AppSurface>
    </CalendarOperatorShell>
  )
}
