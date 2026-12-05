import { saveFixedPracticeLocation } from "../actions/fixed-locations"
import { AppSurface } from "@/components/ui/app-surface"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { FIXED_LOCATION_WEEKDAYS, type FixedLocation } from "@/lib/fixed-practice-locations"

function wallTime(minute: number) {
  return `${String(Math.floor(minute / 60)).padStart(2, "0")}:${String(minute % 60).padStart(2, "0")}`
}

type SettingsLocation = FixedLocation & { published: boolean; canEdit: boolean }

function FixedLocationForm({ practiceId, defaultTimezone, location }: {
  practiceId: string; defaultTimezone: string; location?: SettingsLocation
}) {
  const prefix = location?.id ?? "new-location"
  const hours = new Map(location?.weeklyHours.map((hour) => [hour.dayOfWeek, hour]))
  return (
    <AppSurface title={location?.name ?? "Add a fixed location"}>
      <form action={saveFixedPracticeLocation} className="grid gap-4">
        <input type="hidden" name="practiceId" value={practiceId} />
        {location && <input type="hidden" name="locationId" value={location.id} />}
        <div className="grid gap-3 sm:grid-cols-2">
          <div className="grid gap-2">
            <Label htmlFor={`${prefix}-name`}>Location name</Label>
            <Input id={`${prefix}-name`} name="name" required maxLength={120} defaultValue={location?.name} />
          </div>
          <div className="grid gap-2">
            <Label htmlFor={`${prefix}-timezone`}>Time zone</Label>
            <Input id={`${prefix}-timezone`} name="timezone" required maxLength={100}
              defaultValue={location?.timezone ?? defaultTimezone} aria-describedby={`${prefix}-timezone-help`} />
            <p id={`${prefix}-timezone-help`} className="text-xs text-muted-foreground">Use a time zone name such as America/New_York.</p>
          </div>
          <div className="grid gap-2 sm:col-span-2">
            <Label htmlFor={`${prefix}-address`}>Public address (optional)</Label>
            <Input id={`${prefix}-address`} name="address" maxLength={300} defaultValue={location?.address ?? ""} />
          </div>
        </div>
        <fieldset className="grid max-w-lg gap-2" aria-describedby={`${prefix}-hours-help`}>
          <legend className="font-medium">Weekly opening hours</legend>
          <p id={`${prefix}-hours-help`} className="text-sm text-muted-foreground">
            Use 24-hour time. Leave both times blank when closed. For overnight hours, end the first day at 24:00 and start the next at 00:00.
          </p>
          {FIXED_LOCATION_WEEKDAYS.map((day, index) => {
            const rule = hours.get(index)
            return <div key={day} className="grid grid-cols-[minmax(5.5rem,1fr)_minmax(4.5rem,1fr)_minmax(4.5rem,1fr)] items-center gap-2">
              <span className="text-sm">{day}</span>
              <Input name={`open-${index}`} aria-label={`${day} opens`} placeholder="09:00" maxLength={5}
                defaultValue={rule ? wallTime(rule.startMinute) : ""} />
              <Input name={`close-${index}`} aria-label={`${day} closes`} placeholder="17:00" maxLength={5}
                defaultValue={rule ? wallTime(rule.endMinute) : ""} />
            </div>
          })}
        </fieldset>
        <label className="flex items-center gap-2 text-sm">
          <input type="checkbox" name="published" defaultChecked={location?.published ?? true} className="accent-primary" />
          Offer this location on the booking page
        </label>
        <Button type="submit" className="w-fit">{location ? "Save location" : "Add location"}</Button>
      </form>
    </AppSurface>
  )
}

export function FixedLocationSettings({ practiceId, timezone, locations, canAdd, status }: {
  practiceId: string; timezone: string; locations: SettingsLocation[]; canAdd: boolean; status?: string
}) {
  return (
    <div className="space-y-4">
      {status === "saved" && <p role="status">Location saved.</p>}
      {status === "invalid" && <p role="alert">Enter a location name, a valid time zone, and complete opening hours for each open day.</p>}
      {locations.map((location) => location.canEdit
        ? <FixedLocationForm key={location.id} practiceId={practiceId} location={location} defaultTimezone={timezone} />
        : <AppSurface key={location.id} title={location.name} description={location.timezone} />)}
      {canAdd && <FixedLocationForm practiceId={practiceId} defaultTimezone={timezone} />}
      {!canAdd && locations.length === 0 && <p>No fixed locations are available to you.</p>}
    </div>
  )
}
