"use client"

import { useActionState, useState } from "react"
import type { CalendarClassAttendance } from "@prisma/client"
import { Button } from "@/components/ui/button"
import { recordClassAttendance } from "../../actions/class-roster"

export function AttendanceForm({ practiceId, eventId, enrollmentId, attendance, options }: {
  practiceId: string
  eventId: string
  enrollmentId: string
  attendance: CalendarClassAttendance
  options: [string, string][]
}) {
  const [value, setValue] = useState(attendance)
  const [result, submit, pending] = useActionState(recordClassAttendance.bind(null, practiceId, eventId, enrollmentId), { status: "idle" })
  return (
    <form action={submit} className="flex flex-wrap items-center gap-2">
      <label className="text-sm">
        <span className="sr-only">Attendance</span>
        <select name="attendance" value={value} onChange={(event) => setValue(event.target.value as CalendarClassAttendance)}
          className="h-9 rounded-md border border-input bg-background px-2">
          {options.map(([status, label]) => <option value={status} key={status}>{label}</option>)}
        </select>
      </label>
      <Button type="submit" variant="outline" size="sm" disabled={pending}>{pending ? "Saving…" : "Save attendance"}</Button>
      {result.message && <p role={result.status === "error" ? "alert" : "status"} className="text-sm">{result.message}</p>}
    </form>
  )
}
