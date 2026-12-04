import Link from "next/link"
import { AppSurface } from "@/components/ui/app-surface"
import { Button } from "@/components/ui/button"
import { isCalendarDatabaseReady } from "@/lib/calendar-readiness"
import { prisma } from "@/lib/prisma"
import { getCurrentRscSession } from "@/lib/rsc-session"
import { PRACTICE_SCHEDULING_ROLES } from "../actions/access"
import { CalendarOperatorShell } from "../calendar-operator-shell"
import { PracticeImportForm } from "./practice-import-form"

export default async function PracticeImportPage({ searchParams }: { searchParams?: Promise<{ practice?: string | string[] }> }) {
  const practiceId = (await searchParams)?.practice
  const session = await getCurrentRscSession()
  if (!session?.user?.id) return <Notice title="Sign in to import practice records" />
  if (practiceId !== undefined && (typeof practiceId !== "string" || !practiceId.trim())) {
    return <Notice title="Choose one practice to import records" />
  }
  if (!(await isCalendarDatabaseReady())) return <Notice title="Calendar is temporarily unavailable" />

  const membership = await prisma.practiceMembership.findFirst({
    where: {
      ...(practiceId === undefined ? {} : { practiceId }),
      userId: session.user.id,
      role: { in: [...PRACTICE_SCHEDULING_ROLES] },
    },
    select: { practice: { select: { id: true, name: true } } },
    orderBy: { createdAt: "asc" },
  })
  if (!membership) return <Notice title="No access to practice import" />

  const { practice } = membership
  return (
    <CalendarOperatorShell width="standard">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-sm text-muted-foreground">{practice.name}</p>
        <Button asChild variant="outline">
          <Link href={`/calendar?practice=${encodeURIComponent(practice.id)}`}>Calendar</Link>
        </Button>
      </div>
      <AppSurface title="Import practice records" description="Preview the rows and their status before adding them to this practice.">
        <PracticeImportForm key={practice.id} practiceId={practice.id} />
      </AppSurface>
    </CalendarOperatorShell>
  )
}

function Notice({ title }: { title: string }) {
  return (
    <CalendarOperatorShell width="standard">
      <AppSurface title={title} />
    </CalendarOperatorShell>
  )
}
