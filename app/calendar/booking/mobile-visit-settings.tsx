import { BookingSettingsPanel } from "./booking-settings-panel"
import styles from "./booking-settings.module.css"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { FIXED_LOCATION_WEEKDAYS, fixedLocationHours } from "@/lib/fixed-practice-locations"
import { MAX_MOBILE_TRAVEL_MINUTES, type MobileVisitSettings as VisitSettings } from "@/lib/mobile-practice-visits"
import { saveMobileVisitSettings } from "../actions/mobile-visits"

function wallTime(minute: number) {
  return `${String(Math.floor(minute / 60)).padStart(2, "0")}:${String(minute % 60).padStart(2, "0")}`
}

export function MobileVisitSettings({ practiceId, timezone, settings, providers, services, status }: {
  practiceId: string
  timezone: string
  settings?: VisitSettings | null
  providers: { id: string; label: string }[]
  services: { id: string; label: string }[]
  status?: string
}) {
  const hours = new Map(fixedLocationHours(settings?.weeklyHours).map((hour) => [hour.dayOfWeek, hour]))
  return (
    <BookingSettingsPanel title="Mobile visits" description="Offer appointments at client addresses in a covered ZIP code.">
      {status === "saved" && <p role="status">Mobile visit settings saved.</p>}
      {status === "invalid" && <p role="alert">Review the ZIP codes, hours, travel time, providers, and services before saving.</p>}
      <form action={saveMobileVisitSettings} className="grid gap-4">
        <input type="hidden" name="practiceId" value={practiceId} />
        <div className={styles.field}>
          <Label htmlFor="mobile-postal-codes">Covered US ZIP codes</Label>
          <textarea id="mobile-postal-codes" name="postalCodes" maxLength={2250} rows={2}
            className="rounded-md border border-input bg-background px-3 py-2 text-sm"
            aria-describedby="mobile-postal-help" defaultValue={settings?.postalCodes.join(", ")} />
          <p id="mobile-postal-help" className="text-sm text-muted-foreground">Separate five-digit ZIP codes with commas or spaces.</p>
        </div>
        <div className={styles.field}>
          <Label htmlFor="mobile-travel-minutes">Travel minutes each way</Label>
          <Input id="mobile-travel-minutes" name="travelMinutes" type="number" min={5} max={MAX_MOBILE_TRAVEL_MINUTES} required
            aria-describedby="mobile-travel-help" defaultValue={settings?.travelMinutes ?? 30} />
          <p id="mobile-travel-help" className="text-sm text-muted-foreground">
            Choose an allowance that covers trips between your service area and other commitments.
          </p>
        </div>
        <fieldset className="grid gap-2">
          <legend className="font-medium">Mobile providers</legend>
          {providers.map(({ id, label }) => <label key={id} className="flex items-center gap-2 text-sm">
            <input type="checkbox" name="providerIds" value={id} defaultChecked={settings?.providerIds.includes(id)} /> {label}
          </label>)}
        </fieldset>
        <fieldset className="grid gap-2">
          <legend className="font-medium">Mobile services</legend>
          {services.map(({ id, label }) => <label key={id} className="flex items-center gap-2 text-sm">
            <input type="checkbox" name="serviceVariantIds" value={id} defaultChecked={settings?.serviceVariantIds.includes(id)} /> {label}
          </label>)}
          {services.length === 0 && <p className="text-sm text-muted-foreground">Add a public primary service without a room or equipment requirement first.</p>}
        </fieldset>
        <fieldset className="grid max-w-lg gap-2" aria-describedby="mobile-hours-help">
          <legend className="font-medium">Weekly mobile hours</legend>
          <p id="mobile-hours-help" className="text-sm text-muted-foreground">
            Hours use {timezone}. Enter 24-hour times and leave closed days blank. Use 24:00 for the end of an overnight day.
          </p>
          {FIXED_LOCATION_WEEKDAYS.map((day, index) => {
            const rule = hours.get(index)
            return <div key={day} className={styles.hoursRow}>
              <span className="text-sm">{day}</span>
              <Input name={`open-${index}`} aria-label={`${day} mobile opens`} placeholder="09:00" maxLength={5}
                defaultValue={rule ? wallTime(rule.startMinute) : ""} />
              <Input name={`close-${index}`} aria-label={`${day} mobile closes`} placeholder="17:00" maxLength={5}
                defaultValue={rule ? wallTime(rule.endMinute) : ""} />
            </div>
          })}
        </fieldset>
        <label className="flex items-center gap-2 text-sm">
          <input type="checkbox" name="published" defaultChecked={settings?.published} />
          Offer mobile visits on the booking page
        </label>
        <div className={styles.actions}>
          <Button type="submit">Save mobile visit settings</Button>
        </div>
      </form>
    </BookingSettingsPanel>
  )
}
