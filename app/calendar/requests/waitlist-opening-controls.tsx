import { randomUUID } from "node:crypto"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { sendStaffWaitlistOpening, withdrawStaffWaitlistOpeningAction } from "./waitlist-actions"
import { StaffWaitlistOpeningTimeFields } from "./waitlist-opening-time-fields"

type Notice = { id: string; startsAt: Date; providerUserId: string; serviceLabel?: string; locationLabel?: string; timezone: string; timedOffer: { expiresAt: Date } | null }
type Provider = { userId: string; user: { name: string | null; email: string | null } }

export function StaffWaitlistOpeningControls({
  practiceId, entryId, client, providers, providerId, venues, preferredLocationId, notices,
}: {
  practiceId: string
  entryId: string
  client: string
  providers: Provider[]
  providerId?: string | null
  venues: Array<{ id: string; name: string; timezone: string }>
  preferredLocationId: string
  notices: Notice[]
}) {
  const name = (provider: Provider) => provider.user.name ?? provider.user.email ?? "Provider"
  const defaultVenue = venues.find(({ id }) => id === preferredLocationId) ?? venues[0]
  const openingId = randomUUID()

  return (
    <div className="space-y-4">
      {providers.length > 0 && defaultVenue && <form action={sendStaffWaitlistOpening} aria-label={`Send opening to ${client}`} className="grid gap-3">
        <input type="hidden" name="practiceId" value={practiceId} />
        <input type="hidden" name="entryId" value={entryId} />
        <input type="hidden" name="openingId" value={openingId} />
        <StaffWaitlistOpeningTimeFields key={openingId} entryId={entryId} venues={venues} defaultVenue={defaultVenue} />
        <div className="grid gap-2">
          <Label htmlFor={`opening-provider-${entryId}`}>Opening provider</Label>
          <select
            id={`opening-provider-${entryId}`}
            name="providerUserId"
            defaultValue={providers.find(({ userId }) => userId === providerId)?.userId ?? providers[0].userId}
            className="flex h-10 w-full rounded-md border border-input bg-background px-3 py-2 text-sm"
          >
            {providers.map((provider) => <option key={provider.userId} value={provider.userId}>{name(provider)}</option>)}
          </select>
        </div>
        <div className="grid gap-2">
          <Label htmlFor={`opening-mode-${entryId}`}>Opening type</Label>
          <select id={`opening-mode-${entryId}`} name="mode" className="flex h-10 w-full rounded-md border border-input bg-background px-3 py-2 text-sm">
            <option value="ALERT">First-come alert</option>
            <option value="TIMED">Timed offer</option>
          </select>
        </div>
        <div className="grid gap-2">
          <Label htmlFor={`opening-reason-${entryId}`}>Selection reason</Label>
          <Input id={`opening-reason-${entryId}`} name="reason" maxLength={300} required />
        </div>
        <Button type="submit" size="sm" variant="outline">Send opening</Button>
      </form>}
      {notices.map((notice) => {
        const format = new Intl.DateTimeFormat(undefined, {
          timeZone: notice.timezone, weekday: "short", month: "short", day: "numeric", hour: "numeric", minute: "2-digit", timeZoneName: "short",
        })
        const startsAt = format.format(notice.startsAt)
        const provider = providers.find(({ userId }) => userId === notice.providerUserId)
        const kind = notice.timedOffer ? "Timed offer" : "First-come alert"
        return <form key={notice.id} action={withdrawStaffWaitlistOpeningAction} aria-label={`Withdraw ${kind.toLowerCase()} on ${startsAt} for ${client}`} className="grid gap-2 rounded-md border p-3">
          <input type="hidden" name="practiceId" value={practiceId} />
          <input type="hidden" name="noticeId" value={notice.id} />
          <p className="text-sm font-medium">{kind} · <time dateTime={notice.startsAt.toISOString()}>{startsAt}</time>{provider && ` · ${name(provider)}`}</p>
          {notice.serviceLabel && <p className="text-sm">{notice.serviceLabel}</p>}
          {notice.locationLabel && <p className="text-sm">{notice.locationLabel}</p>}
          {notice.timedOffer && <p className="text-xs text-muted-foreground">
            Reserved until <time dateTime={notice.timedOffer.expiresAt.toISOString()}>{format.format(notice.timedOffer.expiresAt)}</time>
          </p>}
          <Label htmlFor={`withdrawal-reason-${notice.id}`}>Withdrawal reason</Label>
          <Input id={`withdrawal-reason-${notice.id}`} name="reason" maxLength={300} required />
          <Button type="submit" size="sm" variant="outline">Withdraw opening</Button>
        </form>
      })}
    </div>
  )
}
