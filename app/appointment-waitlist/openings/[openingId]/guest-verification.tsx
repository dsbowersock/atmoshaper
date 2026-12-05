"use client"

import { useActionState } from "react"
import { requestWaitlistGuestCodeAction, verifyWaitlistGuestCodeAction } from "@/app/appointment-waitlist/actions"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"

export function WaitlistGuestVerification({ openingId }: { openingId: string }) {
  const [delivery, requestCode, sending] = useActionState(requestWaitlistGuestCodeAction, "")
  const [verification, verifyCode, verifying] = useActionState(verifyWaitlistGuestCodeAction, "")
  return (
    <div className="max-w-md space-y-4">
      <p className="text-sm">To open a guest notice, verify the email address on your waitlist entry.</p>
      <form action={requestCode} className="space-y-2">
        <input type="hidden" name="openingId" value={openingId} />
        <Button type="submit" variant="outline" disabled={sending}>Send verification code</Button>
        {delivery && <p role="status" className="text-sm">{delivery}</p>}
      </form>
      <form action={verifyCode} className="grid gap-2">
        <input type="hidden" name="openingId" value={openingId} />
        <Label htmlFor="waitlistVerificationCode">Verification code</Label>
        <Input id="waitlistVerificationCode" name="code" autoComplete="one-time-code" autoCapitalize="none"
          spellCheck={false} maxLength={12} required />
        <Button type="submit" className="w-fit" disabled={verifying}>Verify email</Button>
        {verification && <p role="status" className="text-sm">{verification}</p>}
      </form>
    </div>
  )
}
