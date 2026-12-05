import Link from "next/link"
import { UsersRound } from "lucide-react"
import { getCurrentRscSession as getCurrentSession } from "@/lib/rsc-session"
import { isCalendarDatabaseReady } from "@/lib/calendar-readiness"
import { prisma } from "@/lib/prisma"
import { canPublishClassGroupPayment } from "@/lib/practice-payments/class-group-service"
import { AppSurface, appSurfaceClassName } from "@/components/ui/app-surface"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { CalendarOperatorShell } from "../../calendar-operator-shell"
import { ClassForm } from "./class-form"

export default async function NewClassPage({
  searchParams,
}: {
  searchParams?: Promise<{ startsAt?: string; practice?: string }>
}) {
  const session = await getCurrentSession()
  const params = await searchParams
  const defaultStartsAt = params?.startsAt ?? ""

  if (!session?.user?.id) {
    return <ClassShell practiceId={params?.practice}><Notice title="Sign in to create classes" description="Class creation belongs to practice scheduling." /></ClassShell>
  }

  if (!(await isCalendarDatabaseReady())) {
    return <ClassShell practiceId={params?.practice}><Notice title="Calendar is temporarily unavailable" description="Class creation is not available right now." /></ClassShell>
  }

  const membership = await prisma.practiceMembership.findFirst({
    // Workspace choice narrows this actor's eligible memberships.
    where: { userId: session.user.id, role: { in: ["OWNER", "STAFF"] }, ...(params?.practice ? { practiceId: params.practice } : {}) },
    include: { practice: true },
    orderBy: { createdAt: "asc" },
  })

  if (!membership) {
    return <ClassShell practiceId={params?.practice}><Notice title="Practice scheduling access required" description="Owners and staff can create class events." /></ClassShell>
  }

  const [instructors, services, rooms, groupPolicy, merchantReady] = await Promise.all([
    prisma.practiceMembership.findMany({
      where: { practiceId: membership.practiceId, role: { in: ["OWNER", "THERAPIST"] } },
      include: { user: { select: { name: true, email: true } } },
      orderBy: { createdAt: "asc" },
    }),
    prisma.serviceType.findMany({
      where: { practiceId: membership.practiceId, active: true, classEligible: true },
      include: {
        variants: {
          where: { active: true },
          orderBy: [{ sortOrder: "asc" }, { durationMinutes: "asc" }],
        },
      },
      orderBy: { name: "asc" },
    }),
    prisma.calendarResource.findMany({
      where: { practiceId: membership.practiceId, active: true },
      orderBy: [{ name: "asc" }, { id: "asc" }],
      select: { id: true, name: true },
    }),
    // Unavailable payment reads disable paid options while scheduling reads still have to succeed.
    prisma.bookingPolicy.findUnique({ where: { practiceId: membership.practiceId }, select: { allowBookingForOthers: true } }).catch(() => null),
    canPublishClassGroupPayment(membership.practiceId).catch(() => false),
  ])
  const serviceOptions = services.flatMap((service) => service.variants.map((variant) => ({
    id: variant.id,
    label: `${service.name} - ${variant.name} (${variant.durationMinutes} min)`,
  })))

  return (
    <ClassShell practiceId={membership.practiceId}>
      <Card className={appSurfaceClassName}>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <UsersRound className="h-5 w-5 text-brand-orange" aria-hidden="true" />
            Class
          </CardTitle>
          <CardDescription>Create a one-off class or a schedule of repeated sessions.</CardDescription>
        </CardHeader>
        <CardContent>
          {serviceOptions.length === 0 ? (
            <p className="text-sm text-muted-foreground">
              Create a class-eligible service before adding class events. Service variants set class duration, buffers, and required resources.
            </p>
          ) : (
            <ClassForm practiceId={membership.practiceId} timezone={membership.practice.timezone} defaultStartsAt={defaultStartsAt}
              services={serviceOptions} allowGroupPayment={Boolean(groupPolicy?.allowBookingForOthers && merchantReady)}
              instructors={instructors.map(({ userId, user }) => ({ id: userId, label: user.name ?? user.email ?? "Instructor" }))}
              rooms={rooms.map(({ id, name }) => ({ id, label: name }))} />
          )}
        </CardContent>
      </Card>
    </ClassShell>
  )
}

function ClassShell({ children, practiceId }: { children: React.ReactNode; practiceId?: string }) {
  return (
    <CalendarOperatorShell width="standard">
      <div className="flex justify-end">
        <Button asChild variant="outline"><Link href={practiceId ? `/calendar/new?practice=${encodeURIComponent(practiceId)}` : "/calendar/new"}>Creation menu</Link></Button>
      </div>
      {children}
    </CalendarOperatorShell>
  )
}

function Notice({ title, description }: { title: string; description: string }) {
  return <AppSurface title={title} description={description} />
}
