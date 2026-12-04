"use client"

import { useActionState, useState } from "react"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import type { SeriesChangeState } from "../../actions/appointment-series-management"

const scopeLabels = {
  one: "This appointment",
  following: "This and future appointments",
  series: "Entire series",
}

export function AppointmentSeriesChangeForm({ action, date, startsAt, timezone, options }: {
  action: (previous: SeriesChangeState, formData: FormData) => Promise<SeriesChangeState>
  date: string
  startsAt: string
  timezone: string
  options: { scope: keyof typeof scopeLabels; count: number; revision: string }[]
}) {
  const [state, submit, pending] = useActionState(action, { error: "" })
  const [scope, setScope] = useState("one")
  const [change, setChange] = useState("move")
  const [newStart, setNewStart] = useState(startsAt)
  const selected = options.find((option) => option.scope === scope) ?? options[0]
  const cancel = change === "cancel"

  return (
    <details className="w-full">
      <summary className="cursor-pointer py-1 font-medium">Manage appointment on {date}</summary>
      <form action={submit} className="mt-2 grid max-w-lg gap-3">
        <input name="revision" type="hidden" value={selected.revision} />
        <label className="grid gap-1">
          Change
          <select name="change" className="rounded-md border bg-background p-2" value={change}
            onChange={(event) => setChange(event.target.value)}>
            <option value="move">Edit date and time</option>
            <option value="cancel">Cancel</option>
          </select>
        </label>
        <label className="grid gap-1">
          Apply to
          <select name="scope" className="rounded-md border bg-background p-2" value={selected.scope}
            onChange={(event) => setScope(event.target.value)}>
            {options.map(({ scope, count }) => <option value={scope} key={scope}>{scopeLabels[scope]} ({count})</option>)}
          </select>
          {selected.scope === "following" && <span className="text-sm text-muted-foreground">Uses the original repeat order.</span>}
        </label>
        {cancel ? (
          <p className="text-sm">Cancel {selected.count === 1 ? "this appointment" : `these ${selected.count} appointments`} and release the reserved time.</p>
        ) : (
          <label className="grid min-w-0 gap-1">
            New date and time ({timezone})
            <Input name="startsAt" type="datetime-local" required value={newStart}
              onChange={(event) => setNewStart(event.target.value)} />
            {selected.count > 1 && <span className="text-sm text-muted-foreground">The other appointments move by the same local time difference.</span>}
          </label>
        )}
        {state.error && <p role="alert" className="text-sm text-destructive">{state.error}</p>}
        <Button type="submit" className="w-fit" variant={cancel ? "destructive" : "default"} disabled={pending}>
          {pending ? "Saving…" : cancel ? (selected.count === 1 ? "Cancel appointment" : "Cancel appointments") : "Save change"}
        </Button>
      </form>
    </details>
  )
}
