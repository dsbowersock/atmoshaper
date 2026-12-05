"use client"

import { useState } from "react"
import type { AppointmentActionState } from "@/app/calendar/actions/types"
import { appSurfaceClassName } from "@/components/ui/app-surface"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { appointmentOccurrenceTime } from "@/lib/appointment-series-display"

export function AppointmentSeriesPreview({
  preview, isPending,
}: {
  preview: NonNullable<AppointmentActionState["preview"]>
  isPending: boolean
}) {
  const [selection, setSelection] = useState<number[]>([])
  return (
    <Card className={appSurfaceClassName}>
      <CardHeader>
        <CardTitle>Review appointment dates</CardTitle>
        <CardDescription>
          {preview.token ? "Choose the available appointments to save." : "No dates in this series are available."} Times shown in {preview.timezone}.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        <input type="hidden" name="appointmentPreview" value={preview.token} />
        <ul className="space-y-2">
          {preview.occurrences.map(({ position, date, conflict, startsAt, endsAt }) => (
            <li key={position} className="rounded-md border p-3">
              <label className="flex items-start gap-3">
                <input type="checkbox" name="appointmentOccurrence" value={position}
                  className="mt-1 h-4 w-4 shrink-0 accent-primary"
                  checked={selection.includes(position)} disabled={Boolean(conflict) || isPending}
                  onChange={(event) => {
                    const checked = event.currentTarget.checked
                    setSelection((current) => checked ? [...current, position] : current.filter((item) => item !== position))
                  }} />
                <span className="min-w-0">
                  <span className="block font-medium">
                    {date}{startsAt && endsAt && ` · ${appointmentOccurrenceTime(startsAt, endsAt, preview.timezone)}`}
                  </span>
                  <span className="block text-sm text-muted-foreground">{conflict ? `Conflict. ${conflict}` : "Available"}</span>
                </span>
              </label>
            </li>
          ))}
        </ul>
        <Button type="submit" name="seriesIntent" value="save" disabled={isPending || !selection.length}>
          Save selected appointments
        </Button>
      </CardContent>
    </Card>
  )
}
