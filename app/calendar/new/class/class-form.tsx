"use client"

import { useActionState, useState } from "react"
import { createClassAction } from "@/app/calendar/actions"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { MAX_CLASS_OCCURRENCES } from "@/lib/class-recurrence"

type Option = { id: string; label: string }

export function ClassForm({ practiceId, timezone, defaultStartsAt, services, instructors, rooms, allowGroupPayment }: {
  practiceId: string
  timezone: string
  defaultStartsAt: string
  services: Option[]
  instructors: Option[]
  rooms: Option[]
  allowGroupPayment: boolean
}) {
  const [result, submit, pending] = useActionState(createClassAction, {})
  const [title, setTitle] = useState("")
  const [startsAt, setStartsAt] = useState(defaultStartsAt)
  const [service, setService] = useState(services[0]?.id ?? "")
  const [instructor, setInstructor] = useState(instructors[0]?.id ?? "")
  const [room, setRoom] = useState("")
  const [capacity, setCapacity] = useState("8")
  const [published, setPublished] = useState(false)
  const [repeat, setRepeat] = useState("none")
  const [sessionCount, setSessionCount] = useState("4")
  const [course, setCourse] = useState(false)
  const [dropIns, setDropIns] = useState(false)
  // Keep the choice through validation responses and while course enrollment hides payment.
  const [payment, setPayment] = useState<"none" | "organizer" | "attendee">("none")
  const recurring = repeat !== "none"
  const courseOffered = recurring && published && course
  const count = Number(sessionCount)
  const validCount = Number.isInteger(count) && count >= 2 && count <= MAX_CLASS_OCCURRENCES

  return (
    <form action={submit} className="grid gap-4">
      <input type="hidden" name="practiceId" value={practiceId} />
      <input type="hidden" name="scheduleTimezone" value={timezone} />
      <div className="grid gap-4 md:grid-cols-2">
        <div className="space-y-2">
          <Label htmlFor="title">Class title</Label>
          <Input id="title" name="title" value={title} onChange={(event) => setTitle(event.target.value)} placeholder="Mobility class" maxLength={120} required />
        </div>
        <ClassSelect label="Service" name="serviceVariantId" value={service} onChange={setService} options={services} required />
        <ClassSelect label="Instructor" name="instructorId" value={instructor} onChange={setInstructor} options={instructors} required />
        <div className="space-y-2">
          <Label htmlFor="startsAt">Starts</Label>
          <Input id="startsAt" name="startsAt" type="datetime-local" value={startsAt} onChange={(event) => setStartsAt(event.target.value)} required />
        </div>
        <div className="space-y-2">
          <Label htmlFor="capacity">Capacity</Label>
          <Input id="capacity" name="capacity" type="number" min="1" value={capacity} onChange={(event) => setCapacity(event.target.value)} required />
        </div>
        <ClassSelect label="Room or resource" name="roomResourceId" value={room} onChange={setRoom} options={rooms} required={published} />
        <div className="space-y-2">
          <Label htmlFor="repeat">Repeat</Label>
          <select id="repeat" name="repeat" value={repeat} onChange={(event) => setRepeat(event.target.value)}
            className="h-10 w-full rounded-md border border-input bg-background px-2 text-sm">
            <option value="none">Does not repeat</option>
            <option value="weekly">Weekly</option>
            <option value="every-other-week">Every other week</option>
          </select>
        </div>
        {recurring && (
          <div className="space-y-2">
            <Label htmlFor="sessionCount">Number of sessions</Label>
            <Input id="sessionCount" name="sessionCount" type="number" min="2" max={MAX_CLASS_OCCURRENCES}
              value={sessionCount} onChange={(event) => setSessionCount(event.target.value)} aria-describedby="sessionCountHint" required />
            <p id="sessionCountHint" className="text-sm text-muted-foreground">Includes the first session. All dates use the same local start time in {timezone}.</p>
          </div>
        )}
      </div>
      <label className="flex items-center gap-2 text-sm">
        <input type="checkbox" name="clientVisible" checked={published} onChange={(event) => setPublished(event.target.checked)} />
        Client-facing class
      </label>
      {published && recurring && (
        <fieldset className="space-y-2 text-sm">
          <legend className="mb-2 font-medium">Course enrollment</legend>
          <label className="flex items-center gap-2">
            <input type="checkbox" name="courseEnrollmentEnabled" checked={course} onChange={(event) => setCourse(event.target.checked)} />
            Offer enrollment for the full course
          </label>
          {courseOffered && (
            <>
              <label className="flex items-center gap-2">
                <input type="checkbox" name="courseDropInAllowed" checked={dropIns} onChange={(event) => setDropIns(event.target.checked)} />
                Allow drop-ins for individual sessions
              </label>
              <p className="text-muted-foreground">Course seats are reserved without online payment.</p>
            </>
          )}
        </fieldset>
      )}
      {published && allowGroupPayment && !courseOffered && (
        <fieldset className="space-y-2 text-sm">
          <legend className="mb-2 font-medium">Class payments</legend>
          <label className="flex items-start gap-2">
            <input className="mt-1" type="radio" name="classPayment" value="none" checked={payment === "none"} onChange={() => setPayment("none")} />
            Reserve seats without online payment.
          </label>
          <label className="flex items-start gap-2">
            <input className="mt-1" type="radio" name="classPayment" value="organizer" checked={payment === "organizer"} onChange={() => setPayment("organizer")} />
            Collect the service price per seat through one Stripe checkout for each group.
          </label>
          <label className="flex items-start gap-2">
            <input className="mt-1" type="radio" name="classPayment" value="attendee" checked={payment === "attendee"} onChange={() => setPayment("attendee")} />
            Let each named attendee pay for their own seat.
          </label>
        </fieldset>
      )}
      {published && rooms.length === 0 && <p className="text-sm text-muted-foreground">Add an active room in the service catalog to publish a client-facing class.</p>}
      {result.message && <p role="alert" className="text-sm text-destructive">{result.message}</p>}
      <Button type="submit" disabled={pending || (published && rooms.length === 0)}>
        {pending ? (recurring ? "Creating sessions…" : "Creating class…") : recurring ? (validCount ? `Create ${count} sessions` : "Create sessions") : "Create class"}
      </Button>
    </form>
  )
}

function ClassSelect({ label, name, value, onChange, options, required }: {
  label: string
  name: string
  value: string
  onChange: (value: string) => void
  options: Option[]
  required: boolean
}) {
  return (
    <div className="min-w-0 space-y-2">
      <Label htmlFor={name}>{label}</Label>
      <select id={name} name={name} value={value} onChange={(event) => onChange(event.target.value)} required={required}
        className="h-10 w-full rounded-md border border-input bg-background px-2 text-sm">
        <option value="">{required ? "Choose an option" : "No room selected"}</option>
        {options.map((option) => <option value={option.id} key={option.id}>{option.label}</option>)}
      </select>
    </div>
  )
}
