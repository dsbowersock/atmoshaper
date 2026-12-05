"use client"

import { useId, useState, type ReactNode } from "react"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import type { BookingAttendee } from "@/lib/booking-attendee"

type Choice = BookingAttendee["attendeeKind"] | "SELF"

/** Only a guest supplies separate contact. Dependents use the purchaser's message preferences. */
export function BookingAttendeeFields({ guestEmailEnabled, requireOther = false, children }: {
  guestEmailEnabled: boolean
  requireOther?: boolean
  children: ReactNode
}) {
  const [choice, setChoice] = useState<Choice>(requireOther ? (guestEmailEnabled ? "GUEST" : "DEPENDENT") : "SELF")
  const nameId = useId()
  const emailId = useId()

  return (
    <div className="my-3 space-y-3">
      <fieldset className="grid gap-2 text-sm">
        <legend className="mb-1 font-medium">{requireOther ? "Who will attend with you?" : "Who is attending?"}</legend>
        <div className="flex flex-wrap gap-x-4 gap-y-2">
          {!requireOther && <label className="flex items-center gap-2">
            <input type="radio" name="attendeeKind" value="SELF" checked={choice === "SELF"} onChange={() => setChoice("SELF")} />
            Myself
          </label>}
          {guestEmailEnabled && <label className="flex items-center gap-2">
            <input type="radio" name="attendeeKind" value="GUEST" checked={choice === "GUEST"} onChange={() => setChoice("GUEST")} />
            A guest
          </label>}
          <label className="flex items-center gap-2">
            <input type="radio" name="attendeeKind" value="DEPENDENT" checked={choice === "DEPENDENT"} onChange={() => setChoice("DEPENDENT")} />
            My dependent
          </label>
        </div>
        {choice !== "SELF" && (
          <div key={choice} className="grid gap-2">
            <p>You’ll manage the booking and receive any payment receipt.</p>
            <Label htmlFor={nameId}>Attendee name</Label>
            <Input id={nameId} name="attendeeName" maxLength={191} required />
            {choice === "GUEST" && <>
              <Label htmlFor={emailId}>Attendee email</Label>
              <Input id={emailId} name="attendeeEmail" type="email" maxLength={254} required />
              <p>The practice will email your guest a link to their visit details.</p>
            </>}
            {choice === "DEPENDENT" && <p>Booking messages for your dependent go to you.</p>}
            <label className="flex items-start gap-2">
              <input className="mt-1" type="checkbox" name="attendeePermission" value="yes" required />
              <span>{choice === "GUEST"
                ? "I have this person’s permission to book and share their email for attendance messages."
                : "I have permission to book on behalf of my dependent."}</span>
            </label>
          </div>
        )}
      </fieldset>
      {(requireOther || choice !== "GUEST") && children}
    </div>
  )
}
