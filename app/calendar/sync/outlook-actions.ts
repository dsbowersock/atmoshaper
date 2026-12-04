"use server"

import { revalidatePath } from "next/cache"
import { redirect } from "next/navigation"
import { getCurrentSession } from "@/auth"
import { getExternalCalendarSyncAccess } from "@/lib/calendar-sync-access"
import { getOutlookCalendarConfig } from "@/lib/outlook-calendar-config"
import { disconnectOutlookCalendar, refreshOutlookBusyTime, saveOutlookCalendarSettings } from "@/lib/outlook-calendar-connection"
import { exportOutlookAppointments } from "@/lib/outlook-calendar-export"

async function ownConnection(formData: FormData, requireAccess = true) {
  const session = await getCurrentSession()
  if (!session?.user?.id) redirect("/login")
  const userId = session.user.id
  if (requireAccess && (!getOutlookCalendarConfig() || !(await getExternalCalendarSyncAccess(userId)).allowed)) {
    redirect("/calendar/sync?outlook=unavailable")
  }
  return { userId, connectionId: String(formData.get("connectionId") ?? "") }
}

function finish(status: string): never {
  revalidatePath("/calendar/sync")
  revalidatePath("/calendar")
  redirect(`/calendar/sync?outlook=${status}`)
}

/** Accept only calendar source selections validated against the owned Outlook connection. */
export async function saveOutlookSettingsAction(formData: FormData) {
  const key = await ownConnection(formData)
  try {
    await saveOutlookCalendarSettings({
      key,
      sourceIds: formData.getAll("outlookSourceId").map(String),
      targetSourceId: String(formData.get("outlookTargetId") ?? "") || undefined,
    })
  } catch {
    finish("settings-error")
  }
  finish("saved")
}

/** Refresh private busy time and run the next bounded batch of generic appointments. */
export async function syncOutlookCalendarAction(formData: FormData) {
  const key = await ownConnection(formData)
  let busyRefreshed = true
  try {
    await refreshOutlookBusyTime({ key })
  } catch {
    busyRefreshed = false
  }
  let exportStatus = "export-error"
  try {
    const result = await exportOutlookAppointments({ key })
    exportStatus = result.incomplete ? "export-error" : result.more ? "more" : result.reconciliationRequired ? "reconciliation" : "synced"
  } catch {
    // Export and busy refresh each verify ownership and can complete independently.
  }
  finish(busyRefreshed ? exportStatus : exportStatus === "synced" ? "busy-error" : `busy-${exportStatus}`)
}

/** Owner-authorized credential removal stays available when external sync access is disabled. */
export async function disconnectOutlookCalendarAction(formData: FormData) {
  const key = await ownConnection(formData, false)
  try {
    await disconnectOutlookCalendar(key)
  } catch {
    finish("disconnect-error")
  }
  finish("disconnected")
}
