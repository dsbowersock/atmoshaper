"use client"

import { CircleAlert, CircleCheck } from "lucide-react"
import { unstable_rethrow } from "next/navigation"
import { useActionState, useId, useState } from "react"
import { savePracticeBookingIdentity, savePractitionerBookingIdentity, type BookingIdentityResult } from "@/app/calendar/actions/booking-publication"
import { Alert, AlertDescription } from "@/components/ui/alert"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import styles from "./booking-settings.module.css"

export function BookingIdentityForm({ practiceId, providerUserId, savedName, savedSlug, pathPrefixes }: {
  practiceId: string
  providerUserId?: string
  savedName: string
  savedSlug: string
  pathPrefixes: { path: string; locationName?: string }[]
}) {
  const id = useId()
  const [name, setName] = useState(savedName)
  const [slug, setSlug] = useState(savedSlug)
  const [showResult, setShowResult] = useState(true)
  const saveIdentity = providerUserId ? savePractitionerBookingIdentity : savePracticeBookingIdentity
  const [result, submit, pending] = useActionState<BookingIdentityResult, FormData>(async (previous, data) => {
    setShowResult(true)
    try {
      return await saveIdentity(previous, data)
    } catch (error) {
      unstable_rethrow(error)
      return { status: "error", message: "The save could not be confirmed. Try again." }
    }
  }, { status: "idle" })

  return (
    <form action={submit} className="grid gap-3" onChange={() => setShowResult(false)}>
      <input type="hidden" name="practiceId" value={practiceId} />
      {providerUserId && <input type="hidden" name="providerUserId" value={providerUserId} />}
      <fieldset disabled={pending} className={styles.rows}>
        <div className={styles.field}>
          <Label htmlFor={`${id}-name`}>{providerUserId ? "Practitioner public name" : "Business name"}</Label>
          <Input id={`${id}-name`} name="name" value={name} onChange={(event) => setName(event.target.value)} maxLength={120} required />
        </div>
        <div className={styles.field}>
          <Label htmlFor={`${id}-slug`}>{providerUserId ? "Practitioner URL name" : "Main booking URL name"}</Label>
          <Input id={`${id}-slug`} name="bookingSlug" value={slug} onChange={(event) => setSlug(event.target.value)}
            autoCapitalize="none" spellCheck={false} aria-describedby={`${id}-url-help`} required={!providerUserId || Boolean(savedSlug)} />
          <p id={`${id}-url-help`} className="text-sm text-muted-foreground">
            Use lowercase letters, numbers, and hyphens.{" "}
            {!providerUserId
              ? "After a change, old links redirect here for at least 90 days. Then another practice can claim the address, and old links can open their page. Update your shared links before then."
              : savedSlug
                ? "Old practitioner links keep working while the practice address still points here."
                : "Leave it blank to assign a URL name when this person joins the public roster."}
          </p>
          {pathPrefixes.map(({ path, locationName }) => <p key={path} className="break-all text-sm">
            <span className="text-muted-foreground">{locationName ?? "Booking address"} </span>{path}{slug || "your-url-name"}
          </p>)}
        </div>
      </fieldset>
      {showResult && result.status !== "idle" && (
        <Alert variant={result.status === "error" ? "destructive" : "default"} role={result.status === "error" ? "alert" : "status"}>
          {result.status === "error" ? <CircleAlert className="size-4" /> : <CircleCheck className="size-4" />}
          <AlertDescription>{result.message}</AlertDescription>
        </Alert>
      )}
      <div className={styles.actions}>
        <Button type="submit" disabled={pending}>
          {pending ? "Saving…" : providerUserId ? "Save practitioner details" : "Save practice details"}
        </Button>
      </div>
    </form>
  )
}
