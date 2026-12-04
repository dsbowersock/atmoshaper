import Link from "next/link"
import { getCurrentRscSession } from "@/lib/rsc-session"
import { isCalendarDatabaseReady } from "@/lib/calendar-readiness"
import { prisma } from "@/lib/prisma"
import { AppSurface } from "@/components/ui/app-surface"
import { Button } from "@/components/ui/button"
import { CalendarOperatorShell } from "../../calendar-operator-shell"
import { STAFF_ROLES } from "../../actions/access"
import { ResourcePoolForm } from "./pool-form"

export default async function ResourcePoolsPage({ searchParams }: { searchParams?: Promise<{ practice?: string }> }) {
  const session = await getCurrentRscSession()
  const practiceId = (await searchParams)?.practice
  if (!session?.user?.id || !practiceId || !await isCalendarDatabaseReady()) {
    return <CalendarOperatorShell width="standard"><AppSurface title="Resource pools are unavailable" /></CalendarOperatorShell>
  }
  const membership = await prisma.practiceMembership.findFirst({
    where: { practiceId, userId: session.user.id, role: { in: [...STAFF_ROLES] } },
    select: { id: true },
  })
  if (!membership) {
    return <CalendarOperatorShell width="standard"><AppSurface title="Resource pools are unavailable" /></CalendarOperatorShell>
  }
  const [resources, pools] = await Promise.all([
    prisma.calendarResource.findMany({ where: { practiceId }, orderBy: [{ name: "asc" }, { id: "asc" }],
      select: { id: true, name: true, active: true } }),
    prisma.calendarResourcePool.findMany({ where: { practiceId }, orderBy: { name: "asc" },
      select: { id: true, name: true, members: { select: { resourceId: true } } } }),
  ])
  return (
    <CalendarOperatorShell width="standard">
      <div className="space-y-4">
        <Button asChild variant="outline"><Link href={`/calendar/services?practice=${encodeURIComponent(practiceId)}`}>Services</Link></Button>
        <AppSurface title="Resource pools" description="Group interchangeable rooms or equipment. A booking reserves one available item from each pool its service requires.">
          <ResourcePoolForm practiceId={practiceId} resources={resources} />
        </AppSurface>
        {pools.map((pool) => (
          <AppSurface key={pool.id} title={pool.name}>
            <ResourcePoolForm key={JSON.stringify(pool)} practiceId={practiceId} resources={resources} pool={pool} />
          </AppSurface>
        ))}
      </div>
    </CalendarOperatorShell>
  )
}
