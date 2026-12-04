"use client"

import { useState } from "react"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { staffWaitlistOpeningStarts } from "@/lib/booking-waitlist-staff-opening-time"

type Venue = { id: string; name: string; timezone: string }

export function StaffWaitlistOpeningTimeFields({ entryId, venues, defaultVenue }: {
  entryId: string
  venues: Venue[]
  defaultVenue: Venue
}) {
  const [venueId, setVenueId] = useState(defaultVenue.id)
  const [localStart, setLocalStart] = useState("")
  const venue = venues.find(({ id }) => id === venueId) ?? defaultVenue
  const starts = staffWaitlistOpeningStarts(localStart, venue.timezone, Boolean(venue.id))
  const offsetLabel = starts.length > 1 ? new Intl.DateTimeFormat(undefined, {
    timeZone: venue.timezone, timeZoneName: "shortOffset",
  }) : null

  return <>
    {venues.length > 1 ? <div className="grid gap-2">
      <Label htmlFor={`opening-venue-${entryId}`}>Opening location</Label>
      <select id={`opening-venue-${entryId}`} name="fixedLocationId" value={venue.id}
        onChange={(event) => setVenueId(event.target.value)}
        className="h-10 w-full rounded-md border border-input bg-background px-3 text-sm">
        {venues.map(({ id, name, timezone }) => <option key={id} value={id}>{name} ({timezone})</option>)}
      </select>
    </div> : <input type="hidden" name="fixedLocationId" value={defaultVenue.id} />}
    <div className="grid min-w-0 gap-2">
      <Label htmlFor={`opening-start-${entryId}`}>Opening start</Label>
      <Input id={`opening-start-${entryId}`} name="startsAt" type="datetime-local" value={localStart}
        aria-describedby={`opening-zone-${entryId}`} onChange={(event) => setLocalStart(event.target.value)} required />
      <p id={`opening-zone-${entryId}`} className="text-xs text-muted-foreground">
        {venues.length > 1 ? "Enter the start time in the selected location’s time zone."
          : `Enter the start time in ${defaultVenue.timezone}${defaultVenue.id ? ` at ${defaultVenue.name}` : ""}.`}
      </p>
    </div>
    {offsetLabel && <div className="grid gap-2" key={`${venue.id}:${venue.timezone}:${localStart}`}>
      <Label htmlFor={`opening-instant-${entryId}`}>Repeated opening time</Label>
      <select id={`opening-instant-${entryId}`} name="openingInstant" defaultValue="" required
        className="h-10 w-full rounded-md border border-input bg-background px-3 text-sm">
        <option value="">Choose which occurrence</option>
        {starts.map((start, index) => {
          const offset = offsetLabel.formatToParts(start).find(({ type }) => type === "timeZoneName")?.value
          return <option key={start.toISOString()} value={start.toISOString()}>
            {index === 0 ? "First occurrence" : "Second occurrence"} ({offset})
          </option>
        })}
      </select>
    </div>}
  </>
}
