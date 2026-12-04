"use client"

import { useActionState, useId } from "react"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover"
import { SAVED_CALENDAR_VIEW_NAME_LENGTH, SAVED_CALENDAR_VIEW_RANGES, type ActiveCalendarSavedView, type CalendarSavedView, type CalendarSavedViewOptions } from "@/lib/calendar-saved-views"
import { changeSavedCalendarView } from "./saved-view-actions"

export type SavedCalendarViewsState = {
  options: CalendarSavedViewOptions | null
  views: Pick<CalendarSavedView, "id" | "name">[]
  active: ActiveCalendarSavedView | null
  missing: boolean
}

type Option = { id: string; label: string }

/** Opens through a document navigation so each named view resolves current membership and venue grants. */
export function SavedCalendarViews({ data, practiceId, date, range }: {
  data: SavedCalendarViewsState; practiceId: string; date?: string; range: string
}) {
  const [message, submit, pending] = useActionState(changeSavedCalendarView, "")
  const nameId = useId()
  const { options, views, active, missing } = data
  const filters = active && !("unavailable" in active) ? active : null
  const draftRange = SAVED_CALENDAR_VIEW_RANGES.find((item) => item === range) ?? "week"
  const context = <><input type="hidden" name="practice" value={practiceId} />{date && <input type="hidden" name="date" value={date} />}</>

  return (
    <div className="flex flex-wrap items-center gap-2">
      {options && (
        <Popover>
          <PopoverTrigger asChild>
            <Button type="button" size="sm" variant="calendar" className="h-10">Saved views</Button>
          </PopoverTrigger>
          <PopoverContent align="start" className="grid max-h-[min(70dvh,32rem)] w-72 max-w-[calc(100vw-2rem)] gap-4 overflow-y-auto">
            <form action="/calendar" method="get" className="grid gap-1">
              {context}
              {views.map(({ id, name }) => (
                <Button key={id} type="submit" name="savedView" value={id} variant="ghost" className="h-auto min-h-9 justify-start whitespace-normal text-left" aria-current={active?.id === id ? "true" : undefined}>
                  {name}
                </Button>
              ))}
            </form>
            <form action={submit} className="grid gap-3">
              {context}
              <div className="grid gap-1.5">
                <Label htmlFor={nameId}>View name</Label>
                <Input id={nameId} name="name" defaultValue={active?.name ?? ""} required maxLength={SAVED_CALENDAR_VIEW_NAME_LENGTH} />
              </div>
              <SavedViewSelect label="Saved view range" name="range" value={draftRange} options={SAVED_CALENDAR_VIEW_RANGES.map((id) => ({ id, label: id[0].toUpperCase() + id.slice(1) }))} />
              <SavedViewSelect label="Staff" name="providerId" value={filters?.providerId ?? ""} options={options.providers} all="All visible staff" />
              <SavedViewSelect label="Location" name="location" value={filters?.location ?? ""} options={options.locations} all="All visible locations" />
              <SavedViewSelect label="Resource" name="resourceId" value={filters?.resourceId ?? ""} options={options.resources} all="All visible resources" />
              <Button type="submit" disabled={pending} size="sm">{pending ? "Saving…" : "Save view"}</Button>
            </form>
            {active && (
              <form action={submit}>
                {context}
                <input type="hidden" name="savedView" value={active.id} />
                <Button type="submit" name="intent" value="remove" variant="outline" disabled={pending} size="sm">Remove this saved view</Button>
              </form>
            )}
            {message && <p role="status" className="text-sm text-destructive">{message}</p>}
          </PopoverContent>
        </Popover>
      )}
      {(active || missing) && (
        <form action="/calendar" method="get" className="flex min-w-0 items-center gap-2">
          {context}
          {active && <span className="max-w-40 truncate text-sm font-medium" title={active.name}>{active.name}</span>}
          <Button type="submit" variant="ghost" size="sm">Clear saved view</Button>
        </form>
      )}
    </div>
  )
}

function SavedViewSelect({ label, name, value, options, all }: { label: string; name: string; value: string; options: Option[]; all?: string }) {
  const id = useId()
  return (
    <div className="grid gap-1.5">
      <Label htmlFor={id}>{label}</Label>
      <select id={id} name={name} defaultValue={value} className="h-9 min-w-0 rounded-md border border-input bg-background px-2 text-sm">
        {all && <option value="">{all}</option>}
        {options.map(({ id, label }) => <option key={id} value={id}>{label}</option>)}
      </select>
    </div>
  )
}
