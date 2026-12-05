import Link from "next/link"
import { notFound } from "next/navigation"
import { getCurrentRscSession as getCurrentSession } from "@/lib/rsc-session"
import { isCalendarDatabaseReady } from "@/lib/calendar-readiness"
import { prisma } from "@/lib/prisma"
import { AppSurface } from "@/components/ui/app-surface"
import { Button } from "@/components/ui/button"
import { CalendarOperatorShell } from "../../calendar-operator-shell"
import { ServiceForm } from "../service-form"

export default async function EditServicePage({
  params,
  searchParams,
}: {
  params: Promise<{ serviceId: string }>
  searchParams?: Promise<{ practice?: string }>
}) {
  const session = await getCurrentSession()
  const requestedPractice = (await searchParams)?.practice
  const { serviceId } = await params

  if (!session?.user?.id) {
    return <ServiceShell practiceId={requestedPractice}><Notice title="Sign in to edit services" description="Service management requires an account." /></ServiceShell>
  }

  if (!(await isCalendarDatabaseReady())) {
    return <ServiceShell practiceId={requestedPractice}><Notice title="Calendar is temporarily unavailable" description="Service tools are not available right now." /></ServiceShell>
  }

  const membership = await prisma.practiceMembership.findFirst({
    // A route choice only narrows this actor's eligible memberships.
    where: { userId: session.user.id, role: { in: ["OWNER", "THERAPIST", "STAFF"] }, ...(requestedPractice ? { practiceId: requestedPractice } : {}) },
    include: { practice: true },
    orderBy: { createdAt: "asc" },
  })

  if (!membership) {
    return <ServiceShell practiceId={requestedPractice}><Notice title="No calendar workspace" description="Create or join a calendar workspace before editing services." /></ServiceShell>
  }

  const [service, providers, resources, pools, categories] = await Promise.all([
    prisma.serviceType.findFirst({
      where: { id: serviceId, practiceId: membership.practiceId },
      include: {
        roomMove: true,
        variants: {
          include: {
            resourceRequirements: { select: { resourceId: true } },
            resourcePoolRequirements: { select: { poolId: true } },
          },
          orderBy: [{ sortOrder: "asc" }, { durationMinutes: "asc" }],
        },
      },
    }),
    prisma.practiceMembership.findMany({
      where: {
        practiceId: membership.practiceId,
        role: { in: ["OWNER", "THERAPIST"] },
      },
      include: { user: { select: { name: true, email: true } } },
      orderBy: { createdAt: "asc" },
    }),
    prisma.calendarResource.findMany({
      where: { practiceId: membership.practiceId },
      select: { id: true, name: true, active: true },
      orderBy: [{ name: "asc" }, { id: "asc" }],
    }),
    prisma.calendarResourcePool.findMany({
      where: { practiceId: membership.practiceId },
      select: { id: true, name: true },
      orderBy: { name: "asc" },
    }),
    prisma.serviceCategory.findMany({
      where: { practiceId: membership.practiceId },
      select: { id: true, parentId: true, name: true },
      orderBy: [{ name: "asc" }, { id: "asc" }],
    }),
  ])

  if (!service) {
    notFound()
  }

  return (
    <ServiceShell practiceId={membership.practiceId} practiceName={membership.practice.name}>
      {/* A successful same-route save must replace drafts with persisted IDs. */}
      <ServiceForm key={service.updatedAt.toISOString()} practiceId={membership.practiceId} providers={providers} resources={resources} pools={pools} categories={categories} service={service} />
    </ServiceShell>
  )
}

function ServiceShell({ children, practiceId, practiceName }: { children: React.ReactNode; practiceId?: string; practiceName?: string }) {
  return (
    <CalendarOperatorShell width="standard">
      <div className="flex justify-end">
        <Button asChild variant="outline"><Link href={practiceId ? `/calendar/services?practice=${encodeURIComponent(practiceId)}` : "/calendar/services"}>Services</Link></Button>
      </div>
      {practiceName ? <p className="text-sm text-muted-foreground">Practice: {practiceName}</p> : null}
      {children}
    </CalendarOperatorShell>
  )
}

function Notice({ title, description }: { title: string; description: string }) {
  return <AppSurface title={title} description={description} />
}
