import { CalendarClock } from "lucide-react"
import { AppInset, appSurfaceClassName } from "@/components/ui/app-surface"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { getOutlookCalendarConfig } from "@/lib/outlook-calendar-config"
import { decryptCalendarSyncSecret } from "@/lib/calendar-sync-secrets"
import { prisma } from "@/lib/prisma"
import { disconnectOutlookCalendarAction, saveOutlookSettingsAction, syncOutlookCalendarAction } from "./outlook-actions"

const BUSY_REFRESH_FAILED = "Outlook busy time could not be refreshed. Existing blocks were kept."

const MESSAGES = {
  access: "Calendar sync is available to provider accounts with external sync access.",
  connected: "Outlook Calendar is connected. Choose which calendars to use.",
  "connect-error": "Outlook Calendar could not be connected. Disconnect a different Outlook account before connecting another.",
  expired: "Outlook Calendar authorization expired or was declined. Start again from this page.",
  unavailable: "Outlook Calendar sync is unavailable for this account or environment.",
  "settings-error": "Check your Outlook selections. Choose up to eight blocking calendars and a separate writable export calendar.",
  saved: "Outlook settings saved. Select Sync Outlook to apply the latest availability and export appointments.",
  "busy-error": `${BUSY_REFRESH_FAILED} Appointment export sync finished.`,
  "busy-export-error": `${BUSY_REFRESH_FAILED} Some appointment exports need another sync.`,
  "busy-more": `${BUSY_REFRESH_FAILED} Select Sync Outlook again to continue exporting appointments.`,
  "busy-reconciliation": `${BUSY_REFRESH_FAILED} Some canceled exports still need confirmation from Outlook. Select Sync Outlook later to check them again.`,
  "export-error": "Outlook busy time was refreshed. Some appointment exports need another sync.",
  more: "Outlook busy time was refreshed. Select Sync Outlook again to continue exporting appointments.",
  reconciliation: "Some canceled exports still need confirmation from Outlook. Select Sync Outlook later to check them again.",
  synced: "Outlook Calendar is up to date.",
  disconnected: "Outlook Calendar was disconnected.",
  "disconnect-error": "That Outlook Calendar connection could not be disconnected. If a sync is running, wait until it finishes and try again.",
} as const

function calendarLabel(label: string | null) {
  try {
    return label ? decryptCalendarSyncSecret(label) : "Outlook calendar"
  } catch {
    return "Outlook calendar"
  }
}

/** Show only the signed-in provider's Outlook settings and encrypted calendar display names. */
export async function OutlookCalendarCard({ userId, allowed, status }: { userId: string; allowed: boolean; status?: string }) {
  const configured = Boolean(getOutlookCalendarConfig())
  const connection = await prisma.calendarConnection.findFirst({
    where: { userId, provider: "OUTLOOK", status: "ACTIVE" },
    select: {
      id: true, dedicatedCalendarId: true, lastSyncedAt: true,
      sources: { select: { id: true, providerCalendarId: true, label: true, selectedForBusySync: true, outboundEligible: true } },
      eventLinks: { where: { provider: "OUTLOOK" }, select: { providerCalendarId: true }, distinct: ["providerCalendarId"] },
    },
  })
  const target = connection?.sources.find((source) => source.providerCalendarId === connection.dedicatedCalendarId)
  const exportCalendarIds = new Set([
    connection?.dedicatedCalendarId, ...(connection?.eventLinks.map(({ providerCalendarId }) => providerCalendarId) ?? []),
  ])
  const message = typeof status === "string" && Object.hasOwn(MESSAGES, status) ? MESSAGES[status as keyof typeof MESSAGES] : null
  return (
    <Card className={appSurfaceClassName}>
      <CardHeader>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <CardTitle className="flex items-center gap-2">
              <CalendarClock className="size-5" aria-hidden="true" /> Outlook Calendar
            </CardTitle>
            <CardDescription>Import private busy time and export generic appointments to a dedicated Outlook calendar.</CardDescription>
          </div>
          <Badge variant={connection ? "default" : "outline"}>
            {connection ? "Connected" : configured ? "Not connected" : "Not configured"}
          </Badge>
        </div>
      </CardHeader>
      <CardContent className="grid gap-4">
        {message && <AppInset className="p-4 text-sm text-muted-foreground"><p role="status">{message}</p></AppInset>}
        {configured && allowed && !connection && (
          <Button asChild className="w-fit">
            <a href="/api/calendar/outlook/connect">Connect Outlook Calendar</a>
          </Button>
        )}
        {configured && allowed && connection && (
          <>
            <p className="text-sm">Last busy time refresh {connection.lastSyncedAt?.toLocaleString() ?? "pending"}</p>
            <form action={saveOutlookSettingsAction} className="grid gap-3">
              <input type="hidden" name="connectionId" value={connection.id} />
              <fieldset className="grid gap-2">
                <legend className="text-sm font-medium">Outlook calendars that block scheduling</legend>
                {connection.sources.filter((source) => !exportCalendarIds.has(source.providerCalendarId)).map((source) => (
                  <label key={source.id} className="flex items-center gap-3 rounded-md border p-3 text-sm">
                    <input type="checkbox" name="outlookSourceId" value={source.id} defaultChecked={source.selectedForBusySync} />
                    {calendarLabel(source.label)}
                  </label>
                ))}
              </fieldset>
              {target?.outboundEligible ? (
                <p className="text-sm">Appointment export calendar {calendarLabel(target.label)}</p>
              ) : (
                <label className="grid gap-2 text-sm font-medium">
                  Calendar for appointment exports
                  <select name="outlookTargetId" className="w-full rounded-md border bg-background p-2">
                    <option value="">No calendar selected</option>
                    {connection.sources.filter((source) => source.outboundEligible).map((source) => (
                      <option key={source.id} value={source.id}>{calendarLabel(source.label)}</option>
                    ))}
                  </select>
                  <span className="font-normal text-muted-foreground">
                    {connection.dedicatedCalendarId
                      ? "The previous calendar is unavailable. Choose a replacement for new exports. Existing exports remain linked to the previous calendar."
                      : "Choose a separate Outlook calendar you created for AtmoShaper appointments. This choice is saved for this Outlook account."}
                  </span>
                </label>
              )}
              <Button type="submit" variant="secondary" className="w-fit">Save Outlook settings</Button>
            </form>
            <form action={syncOutlookCalendarAction}>
              <input type="hidden" name="connectionId" value={connection.id} />
              <Button type="submit" variant="outline">Sync Outlook</Button>
            </form>
          </>
        )}
        {connection && (
          <form action={disconnectOutlookCalendarAction} className="grid gap-2">
            <input type="hidden" name="connectionId" value={connection.id} />
            <Button type="submit" variant="outline" className="w-fit">Disconnect Outlook Calendar</Button>
            <p className="text-sm text-muted-foreground">Disconnect removes imported busy time. Exported appointments stay in Outlook.</p>
          </form>
        )}
      </CardContent>
    </Card>
  )
}
