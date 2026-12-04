"use client"

import { useId, useState } from "react"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import type { AppointmentNoticeChoice } from "@/lib/appointment-notice-preferences"

export function AppointmentNoticeFields({ smsEnabled, initial }: {
  smsEnabled: boolean
  initial?: AppointmentNoticeChoice
}) {
  const phoneId = useId()
  const [channel, setChannel] = useState(initial?.channel ?? "OFF")
  const [phone, setPhone] = useState(initial?.phone ?? "")

  return (
    <fieldset className="grid gap-2 text-sm">
      <legend className="mb-1 font-medium">Booking messages</legend>
      <div className="flex flex-wrap gap-x-4 gap-y-2">
        <label className="flex items-center gap-2">
          <input type="radio" name="appointmentNoticeChannel" value="OFF"
            checked={channel === "OFF"} onChange={() => setChannel("OFF")} />
          No messages
        </label>
        <label className="flex items-center gap-2">
          <input type="radio" name="appointmentNoticeChannel" value="EMAIL"
            checked={channel === "EMAIL"} onChange={() => setChannel("EMAIL")} />
          Email messages
        </label>
        {(smsEnabled || initial?.channel === "SMS") && <label className="flex items-center gap-2">
          <input type="radio" name="appointmentNoticeChannel" value="SMS" disabled={!smsEnabled}
            checked={channel === "SMS"} onChange={() => setChannel("SMS")} />
          Text messages (SMS)
        </label>}
      </div>
      {channel === "SMS" && smsEnabled && <>
        <Label htmlFor={phoneId}>Text message phone number</Label>
        <Input id={phoneId} name="appointmentNoticePhone" type="tel" autoComplete="tel" maxLength={32}
          value={phone} onChange={(event) => setPhone(event.target.value)} required />
        <label className="flex items-start gap-2">
          <input className="mt-1" type="checkbox" name="appointmentNoticeConsent" value="yes" required />
          <span>I agree to receive booking confirmations and reminders at this number. I can turn them off in Manage booking.</span>
        </label>
      </>}
      {channel === "SMS" && !smsEnabled && <p>Text messages are currently unavailable.</p>}
    </fieldset>
  )
}
