"use client"

import { useId, useState } from "react"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"

export function WaitlistNoticeFields({ smsEnabled, disabled }: { smsEnabled: boolean; disabled: boolean }) {
  const id = useId()
  const [channel, setChannel] = useState("EMAIL")
  const [phone, setPhone] = useState("")
  const [consent, setConsent] = useState(false)

  if (!smsEnabled) return <p className="text-sm text-muted-foreground">Opening notices are sent by email.</p>

  return (
    <fieldset className="grid min-w-0 gap-3" disabled={disabled}>
      <legend className="sr-only">Waitlist opening notices</legend>
      <div className="grid gap-2">
        <Label htmlFor={id}>Opening notices</Label>
        <select id={id} name="waitlistNoticeChannel" value={channel} onChange={(event) => setChannel(event.target.value)}
          className="h-10 rounded-md border border-input bg-background px-3">
          <option value="EMAIL">Email</option>
          <option value="SMS">SMS</option>
          <option value="BOTH">Email and SMS</option>
        </select>
      </div>
      {channel !== "EMAIL" && (
        <>
          <div className="grid gap-2">
            <Label htmlFor={`${id}-phone`}>Mobile number for notices</Label>
            <Input id={`${id}-phone`} type="tel" name="waitlistSmsPhone" autoComplete="tel" value={phone}
              onChange={(event) => { setPhone(event.target.value); setConsent(false) }}
              aria-describedby={`${id}-phone-help`} maxLength={40} required />
            <p id={`${id}-phone-help`} className="text-sm text-muted-foreground">Include the country code, for example +1 for the US or Canada.</p>
          </div>
          <label className="flex items-start gap-2 text-sm">
            <input type="checkbox" name="waitlistSmsConsent" value="yes" className="mt-1"
              checked={consent} onChange={(event) => setConsent(event.target.checked)} required />
            I agree to receive waitlist opening texts at this number. I can turn them off in my waitlist entry.
          </label>
        </>
      )}
    </fieldset>
  )
}
