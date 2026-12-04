import Link from "next/link"
import { AppSurface } from "@/components/ui/app-surface"
import { Button } from "@/components/ui/button"
import { isCalendarDatabaseReady } from "@/lib/calendar-readiness"
import { prisma } from "@/lib/prisma"
import { getCurrentRscSession } from "@/lib/rsc-session"
import { CalendarOperatorShell } from "../../calendar-operator-shell"
import { STAFF_ROLES } from "../../actions/access"
import { ConcurrentPackageForm } from "./package-form"

export default async function ConcurrentPackagesPage({ searchParams }: {
  searchParams: Promise<{ practice?: string; lead?: string }>
}) {
  const session = await getCurrentRscSession()
  const { practice, lead } = await searchParams
  const membership = session?.user?.id && await isCalendarDatabaseReady() ? await prisma.practiceMembership.findFirst({
    where: { userId: session.user.id, role: { in: [...STAFF_ROLES] }, ...(practice && { practiceId: practice }) },
    orderBy: { createdAt: "asc" },
    select: { practiceId: true },
  }) : null
  if (!membership) return <CalendarOperatorShell width="standard">
    <AppSurface title="Concurrent packages unavailable" description="Sign in with access to the practice service catalog." />
  </CalendarOperatorShell>

  const practiceId = membership.practiceId
  const servicesPath = `/calendar/services?practice=${encodeURIComponent(practiceId)}`
  const packagePath = `/calendar/services/packages?practice=${encodeURIComponent(practiceId)}`
  const variants = await prisma.serviceVariant.findMany({
    where: { serviceType: { practiceId }, OR: [
      { concurrentPackageName: { not: null } },
      { active: true, clientVisible: true, serviceType: { active: true, clientVisible: true, bookingRole: "PRIMARY" } },
    ] },
    select: { id: true, name: true, active: true, clientVisible: true, concurrentPackageName: true,
      concurrentPackageVariantIds: true, updatedAt: true,
      serviceType: { select: { name: true, active: true, clientVisible: true, bookingRole: true } } },
    orderBy: [{ serviceType: { name: "asc" } }, { sortOrder: "asc" }, { id: "asc" }],
  })
  const label = (variant: typeof variants[number]) => `${variant.serviceType.name} · ${variant.name}`
  const publicPrimary = variants.filter(({ active, clientVisible, serviceType }) =>
    active && clientVisible && serviceType.active && serviceType.clientVisible && serviceType.bookingRole === "PRIMARY")
  const serviceChoices = publicPrimary.map((variant) => ({ id: variant.id, label: label(variant) }))
  const published = variants.filter(({ concurrentPackageName }) => concurrentPackageName)
  const selected = published.find(({ id }) => id === lead)
  const leadChoices = publicPrimary.filter(({ concurrentPackageName }) => !concurrentPackageName)
  return <CalendarOperatorShell width="standard">
    <div className="flex justify-end">
      <Button asChild variant="outline"><Link href={servicesPath}>Services</Link></Button>
    </div>
    {published.length > 0 && <AppSurface title="Published concurrent packages">
      <ul className="grid gap-2 text-sm">
        {published.map((entry) => <li key={entry.id}>
          <Link className="text-primary underline" href={`${packagePath}&lead=${encodeURIComponent(entry.id)}`}>
            {entry.concurrentPackageName}
          </Link>
          <span> · {label(entry)}</span>
        </li>)}
      </ul>
      {selected && <Link className="text-sm text-primary underline" href={packagePath}>New package</Link>}
    </AppSurface>}
    {selected?.concurrentPackageName ? <ConcurrentPackageForm key={selected.id} practiceId={practiceId}
      leadChoices={[]} services={serviceChoices}
      existing={{ leadId: selected.id, name: selected.concurrentPackageName, companionIds: selected.concurrentPackageVariantIds,
        editorVersion: selected.updatedAt.toISOString() }} />
      : publicPrimary.length > 1 && leadChoices.length > 0 ? <ConcurrentPackageForm key="new" practiceId={practiceId}
        leadChoices={leadChoices.map((variant) => ({ id: variant.id, label: label(variant) }))}
        services={serviceChoices} />
      : <AppSurface title="Concurrent packages" description="Add at least two bookable primary variants with an available lead service to publish a package." />}
  </CalendarOperatorShell>
}
