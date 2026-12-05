"use client"

import { useActionState } from "react"
import { reserveClassCourse } from "@/app/calendar/actions/class-roster"
import { Button } from "@/components/ui/button"
import type { CourseSessionTime } from "@/lib/class-booking"

export function CourseEnrollmentForm({ practiceId, seriesId, sessions }: {
  practiceId: string
  seriesId: string
  sessions: CourseSessionTime[]
}) {
  const [result, submit, pending] = useActionState(reserveClassCourse.bind(null, practiceId, seriesId, sessions), { status: "idle" })

  if (result.status === "reserved") return <p role="status" className="text-sm">Your place in all {sessions.length} sessions is reserved.</p>

  return (
    <form action={submit} className="space-y-2">
      <Button type="submit" size="sm" disabled={pending}>{pending ? "Enrolling…" : "Enroll in course"}</Button>
      {result.message && <p role="alert" className="text-sm text-destructive">{result.message}</p>}
    </form>
  )
}
