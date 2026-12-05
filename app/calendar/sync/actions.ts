"use server"

import { revalidatePath } from "next/cache"
import { redirect } from "next/navigation"
import { getCurrentSession } from "@/auth"
import { assertGoogleCalendarSyncAccess } from "@/lib/calendar-sync-access"
import { GOOGLE_CALENDAR_CREATION_PENDING_REASON } from "@/lib/calendar-sync-constants"
import { syncGoogleConnectionSources } from "@/lib/calendar-sync-service"
import { lockPractitionerCalendar } from "@/lib/practitioner-calendar-lock"
import { prisma } from "@/lib/prisma"

/** Require the authenticated application user before any connection or source mutation. */
async function currentUserId() {
  const session = await getCurrentSession()
  if (!session?.user?.id) throw new Error("Sign in before managing calendar sync.")
  return session.user.id
}

/** Disconnect only owned, resolved attempts; deleting an uncertain intent permits duplicate creation. */
export async function disconnectGoogleCalendarAction(formData: FormData) {
  const userId = await currentUserId()
  const connectionId = String(formData.get("connectionId") ?? "")

  const deleted = await prisma.calendarConnection.deleteMany({
    // Apply the pending guard in the mutation itself, including nullable historical reasons.
    where: {
      id: connectionId, userId, provider: "GOOGLE",
      OR: [{ statusReason: null }, { statusReason: { not: GOOGLE_CALENDAR_CREATION_PENDING_REASON } }],
    },
  })
  if (!deleted.count) throw new Error("Choose a removable Google calendar connection. Unresolved creation requires reconciliation.")

  revalidatePath("/calendar/sync")
  revalidatePath("/calendar")
  redirect("/calendar/sync?google=disconnected")
}

/** Import busy time only for an owned active connection after checking external-sync access. */
export async function refreshGoogleCalendarAction(formData: FormData) {
  const userId = await currentUserId()
  await assertGoogleCalendarSyncAccess(userId)
  const connectionId = String(formData.get("connectionId") ?? "")
  const connection = await prisma.calendarConnection.findFirst({
    where: { id: connectionId, userId, provider: "GOOGLE", status: "ACTIVE" },
    select: { id: true },
  })
  if (!connection) throw new Error("Choose an active Google calendar connection.")

  await syncGoogleConnectionSources({ connectionId: connection.id })
  revalidatePath("/calendar/sync")
  revalidatePath("/calendar")
  redirect("/calendar/sync?google=refreshed")
}

/** Save the owned connection's source selection, reset cursors, then import its selected busy time. */
export async function saveGoogleCalendarSourceSelectionAction(formData: FormData) {
  const userId = await currentUserId()
  await assertGoogleCalendarSyncAccess(userId)
  const connectionId = String(formData.get("connectionId") ?? "")
  const selected = new Set(formData.getAll("sourceId").map(String))
  await prisma.$transaction(async (tx) => {
    // Match inbound lock order and invalidate public availability with the new selection.
    await lockPractitionerCalendar(tx, [userId])
    const [connection] = await tx.$queryRaw<Array<{ id: string }>>`
      SELECT id FROM "CalendarConnection"
      WHERE id = ${connectionId} AND "userId" = ${userId} AND "provider" = 'GOOGLE' AND "status" = 'ACTIVE'
      FOR UPDATE
    `
    if (!connection) throw new Error("Choose an active Google calendar connection.")
    const sources = await tx.externalCalendarSource.findMany({ where: { connectionId }, select: { id: true } })
    for (const source of sources) {
      await tx.externalCalendarSource.update({
        where: { id: source.id },
        data: { selectedForBusySync: selected.has(source.id), syncToken: null },
      })
    }
  })

  await syncGoogleConnectionSources({ connectionId })
  revalidatePath("/calendar/sync")
  revalidatePath("/calendar")
  redirect("/calendar/sync?google=saved")
}

export async function connectGoogleCalendarAction() {
  redirect("/api/calendar/google/connect")
}
