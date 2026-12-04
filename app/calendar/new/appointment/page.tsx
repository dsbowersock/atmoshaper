import Link from "next/link"
import { getCurrentRscSession as getCurrentSession } from "@/lib/rsc-session"
import { calendarAccessForMember, canChangeCalendarLocation } from "@/lib/calendar-location-permissions"
import { isCalendarDatabaseReady } from "@/lib/calendar-readiness"
import { prisma } from "@/lib/prisma"
import { AppSurface } from "@/components/ui/app-surface"
import { Button } from "@/components/ui/button"
import { CalendarOperatorShell } from "../../calendar-operator-shell"
import { walkInLocationWhere, walkInQueuePath } from "../../walk-ins/queue"
import { AppointmentComposer } from "./appointment-composer"

export default async function NewAppointmentPage({
  searchParams,
}: {
  searchParams?: Promise<{ startsAt?: string; practice?: string; walkIn?: string }>
}) {
  const session = await getCurrentSession()
  const params = await searchParams

  if (!session?.user?.id) {
    return <AppointmentShell><Notice title="Sign in to create appointments" description="Practice scheduling requires an account." /></AppointmentShell>
  }

  if (!(await isCalendarDatabaseReady())) {
    return <AppointmentShell><Notice title="Calendar is temporarily unavailable" description="Appointment creation is not available right now." /></AppointmentShell>
  }

  const membership = await prisma.practiceMembership.findFirst({
    // Preserve the chosen workspace while still verifying this actor's role.
    where: { userId: session.user.id, role: { in: ["OWNER", "THERAPIST", "STAFF"] }, ...(params?.practice ? { practiceId: params.practice } : {}) },
    include: { practice: true },
    orderBy: { createdAt: "asc" },
  })

  if (!membership) {
    return <AppointmentShell><Notice title="No practice calendar yet" description="Create or join a practice before creating appointments." /></AppointmentShell>
  }

  const access = calendarAccessForMember(membership)
  const canCreateUnassigned = canChangeCalendarLocation(access, null)
  const locations = (await prisma.practiceFixedLocation.findMany({
    where: { practiceId: membership.practiceId }, select: { id: true, name: true, timezone: true }, orderBy: { name: "asc" },
  })).filter(({ id }) => canChangeCalendarLocation(access, id))
  if (!canCreateUnassigned && locations.length === 0) {
    return <AppointmentShell practiceId={membership.practiceId}><Notice title="Appointment creation unavailable"
      description="You do not have booking changes at any location in this practice." /></AppointmentShell>
  }

  const walkIn = params?.walkIn ? await prisma.practiceWalkIn.findFirst({
    where: {
      id: params.walkIn, practiceId: membership.practiceId, status: "WAITING",
      ...walkInLocationWhere(access),
    },
    select: { id: true, clientName: true, fixedLocationId: true },
  }).catch(() => null) : null
  const queuePath = walkInQueuePath(membership.practiceId)
  if (params?.walkIn && !walkIn) {
    return <AppointmentShell queuePath={queuePath}><Notice title="Walk-in unavailable"
      description="Return to the queue to view the current status." /></AppointmentShell>
  }

  const [therapists, clients, services] = await Promise.all([
    prisma.practiceMembership.findMany({
      where: {
        practiceId: membership.practiceId,
        role: { in: ["OWNER", "THERAPIST"] },
        ...(membership.role === "THERAPIST" ? { userId: session.user.id } : {}),
      },
      include: { user: { select: { name: true, email: true } } },
      orderBy: { createdAt: "asc" },
    }),
    walkIn ? [] : prisma.practiceClient.findMany({
      where: { practiceId: membership.practiceId },
      orderBy: { updatedAt: "desc" },
      take: 100,
    }),
    prisma.serviceType.findMany({
      where: { practiceId: membership.practiceId, active: true },
      include: {
        variants: {
          where: { active: true },
          include: {
            resourceRequirements: {
              include: { resource: true },
            },
          },
          orderBy: [{ sortOrder: "asc" }, { durationMinutes: "asc" }],
        },
      },
      orderBy: { name: "asc" },
    }),
  ])
  const serviceOptions = services.flatMap((service) => service.variants.map((variant) => ({
    id: variant.id,
    serviceName: service.name,
    variantName: variant.name,
    label: `${service.name} - ${variant.name}`,
    durationMinutes: variant.durationMinutes,
    processingMinutes: variant.processingMinutes,
    bufferBeforeMinutes: variant.bufferBeforeMinutes,
    bufferAfterMinutes: variant.bufferAfterMinutes,
    priceCents: variant.priceCents,
    currency: variant.currency,
    eligibleProviderIds: service.eligibleProviderIds,
    offerProviderIds: variant.eligibleProviderIds,
    resourceNames: variant.resourceRequirements.map((requirement) => requirement.resource.name),
  })))
  const defaultStartsAt = params?.startsAt ?? ""

  return (
    <AppointmentShell practiceId={membership.practiceId} queuePath={walkIn ? queuePath : undefined}>
      {serviceOptions.length === 0 || therapists.length === 0 ? (
        <Notice title="Appointment setup needed" description="Appointment creation needs at least one active service and therapist. Clients can be created while scheduling an appointment." />
      ) : (
        <AppointmentComposer
          practiceId={membership.practiceId}
          therapists={therapists.map((therapist) => ({
            id: therapist.userId,
            label: therapist.user.name ?? therapist.user.email ?? "Provider",
          }))}
          clients={clients.map((client) => ({
            id: client.id,
            label: client.displayName ?? client.email ?? "Client account",
            email: client.email,
            phone: client.phone,
          }))}
          services={serviceOptions}
          defaultStartsAt={defaultStartsAt}
          practiceTimezone={membership.practice.timezone}
          canCreateUnassigned={canCreateUnassigned}
          locations={locations}
          walkIn={walkIn ?? undefined}
        />
      )}
    </AppointmentShell>
  )
}

function AppointmentShell({ children, practiceId, queuePath }: { children: React.ReactNode; practiceId?: string; queuePath?: string }) {
  return (
    <CalendarOperatorShell width="standard">
      <div className="flex justify-end">
        <Button asChild variant="outline"><Link href={queuePath ?? (practiceId ? `/calendar/new?practice=${encodeURIComponent(practiceId)}` : "/calendar/new")}>
          {queuePath ? "Back to walk-in queue" : "Creation menu"}
        </Link></Button>
      </div>
      {children}
    </CalendarOperatorShell>
  )
}

function Notice({ title, description }: { title: string; description: string }) {
  return <AppSurface title={title} description={description} />
}
