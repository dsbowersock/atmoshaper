import Link from "next/link"
import { Settings2 } from "lucide-react"
import { getCurrentRscSession as getCurrentSession } from "@/lib/rsc-session"
import { isCalendarDatabaseReady } from "@/lib/calendar-readiness"
import { prisma } from "@/lib/prisma"
import { AppInset, AppSurface, appSurfaceClassName } from "@/components/ui/app-surface"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { CalendarOperatorShell } from "../calendar-operator-shell"

export default async function ServicesPage({ searchParams }: { searchParams?: Promise<{ practice?: string }> }) {
  const session = await getCurrentSession()
  const requestedPractice = (await searchParams)?.practice

  if (!session?.user?.id) {
    return <ServicesShell practiceId={requestedPractice}><Notice title="Sign in to manage services" description="Service management requires an account." /></ServicesShell>
  }

  if (!(await isCalendarDatabaseReady())) {
    return <ServicesShell practiceId={requestedPractice}><Notice title="Calendar is temporarily unavailable" description="Service tools are not available right now." /></ServicesShell>
  }

  const membership = await prisma.practiceMembership.findFirst({
    // A route choice only narrows this actor's eligible memberships.
    where: { userId: session.user.id, role: { in: ["OWNER", "THERAPIST", "STAFF"] }, ...(requestedPractice ? { practiceId: requestedPractice } : {}) },
    include: { practice: true },
    orderBy: { createdAt: "asc" },
  })

  if (!membership) {
    return <ServicesShell practiceId={requestedPractice}><Notice title="No calendar workspace" description="Create or join a calendar workspace before managing services." /></ServicesShell>
  }

  const services = await prisma.serviceType.findMany({
    where: { practiceId: membership.practiceId },
    include: {
      variants: {
        orderBy: [{ sortOrder: "asc" }, { durationMinutes: "asc" }],
      },
    },
    orderBy: { name: "asc" },
  })

  return (
    <ServicesShell practiceId={membership.practiceId} practiceName={membership.practice.name}>
      <Card className={appSurfaceClassName}>
        <CardHeader className="flex flex-row items-start justify-between gap-4 space-y-0">
          <div>
            <CardTitle className="flex items-center gap-2">
              <Settings2 className="h-5 w-5 text-brand-orange" />
              Services
            </CardTitle>
            <CardDescription>Service variants drive appointment and class duration, buffers, pricing display, and resources.</CardDescription>
          </div>
          <div className="flex flex-wrap gap-2">
            <Button asChild variant="outline">
              <Link href={`/calendar/services/packages?practice=${encodeURIComponent(membership.practiceId)}`}>Concurrent packages</Link>
            </Button>
            <Button asChild variant="outline">
              <Link href={`/calendar/services/resource-pools?practice=${encodeURIComponent(membership.practiceId)}`}>Resource pools</Link>
            </Button>
            <Button asChild className="bg-primary hover:bg-brand-orange-glow">
              <Link href={`/calendar/services/new?practice=${encodeURIComponent(membership.practiceId)}`}>New service</Link>
            </Button>
          </div>
        </CardHeader>
        <CardContent className="space-y-3">
          {services.length > 0 ? services.map((service) => (
            <Link
              key={service.id}
              href={`/calendar/services/${service.id}?practice=${encodeURIComponent(membership.practiceId)}`}
              className="block rounded-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-orange focus-visible:ring-offset-2 focus-visible:ring-offset-background"
            >
              <AppInset className="block p-4 transition hover:border-brand-orange/60">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <p className="font-medium">{service.name}</p>
                  <p className="text-sm text-muted-foreground">
                    {service.category ?? "Uncategorized"} · {service.modality ?? "No modality"} · {service.variants.length} variant{service.variants.length === 1 ? "" : "s"}
                  </p>
                  {service.bodyRegions.length > 0 ? (
                    <p className="text-xs text-muted-foreground">{service.bodyRegions.join(", ")}</p>
                  ) : null}
                </div>
                <span className="rounded-sm border border-neutral-700 px-2 py-1 text-xs text-muted-foreground">
                  {service.active ? "Active" : "Inactive"} · {service.clientVisible ? "Bookable" : "Internal"}
                </span>
              </div>
              </AppInset>
            </Link>
          )) : (
            <p className="text-sm text-muted-foreground">No services yet. Add a service before opening client booking.</p>
          )}
        </CardContent>
      </Card>
    </ServicesShell>
  )
}

function ServicesShell({ children, practiceId, practiceName }: { children: React.ReactNode; practiceId?: string; practiceName?: string }) {
  return (
    <CalendarOperatorShell width="standard">
      <div className="flex justify-end">
        <Button asChild variant="outline"><Link href={practiceId ? `/calendar?practice=${encodeURIComponent(practiceId)}` : "/calendar"}>Calendar</Link></Button>
      </div>
      {practiceName ? <p className="text-sm text-muted-foreground">Practice: {practiceName}</p> : null}
      {children}
    </CalendarOperatorShell>
  )
}

function Notice({ title, description }: { title: string; description: string }) {
  return (
    <AppSurface title={title} description={description} />
  )
}
