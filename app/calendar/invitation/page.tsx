import type { Metadata } from "next"
import Link from "next/link"
import { cookies } from "next/headers"
import { readPracticeInvitationHandoff } from "@/lib/practice-invitation-handoff"
import { getCurrentRscSession } from "@/lib/rsc-session"
import { validPracticeInviteToken } from "@/lib/practice-invitations"
import { PRIVATE_ROUTE_METADATA } from "@/lib/seo"
import { AppSurface } from "@/components/ui/app-surface"
import { Button } from "@/components/ui/button"
import { CalendarOperatorShell } from "../calendar-operator-shell"
import { acceptPracticeInvitationAction } from "../team/actions"

export const metadata: Metadata = { ...PRIVATE_ROUTE_METADATA, referrer: "no-referrer" }

/** Provides a confirmation form without reading or exposing invitation details on link visits. */
export default async function PracticeInvitationPage({ searchParams }: {
  searchParams: Promise<{ token?: string; status?: string }>
}) {
  const params = await searchParams
  const token = typeof params.token === "string" && validPracticeInviteToken(params.token) ? params.token : null
  const session = params.status ? null : await getCurrentRscSession()
  const hasHandoff = !token && !params.status && Boolean(readPracticeInvitationHandoff(await cookies()))
  const hasInvitation = Boolean(token || hasHandoff)

  return (
    <CalendarOperatorShell width="standard">
      <AppSurface title="Practice invitation" description={
        params.status === "duplicate" ? "This invitation has already been used."
          : hasInvitation ? "Accept this invitation using the verified email address it was sent to."
            : "This invitation is unavailable. Check that you are signed in with the invited verified address, or ask the practice owner for a current link."
      }>
        {hasInvitation ? (
          <form action={acceptPracticeInvitationAction}>
            {token ? <input type="hidden" name="token" value={token} /> : null}
            <Button type="submit">{session?.user?.id ? "Accept invitation" : "Sign in to accept"}</Button>
          </form>
        ) : (
          <Button asChild variant="outline"><Link href="/calendar">Open Calendar</Link></Button>
        )}
      </AppSurface>
    </CalendarOperatorShell>
  )
}
