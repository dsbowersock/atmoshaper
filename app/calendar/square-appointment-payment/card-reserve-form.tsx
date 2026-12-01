"use client"

import { useEffect, useRef, useState } from "react"
import Script from "next/script"
import { Button } from "@/components/ui/button"
import { saveSquareBookingCardAction } from "@/app/calendar/actions/square-appointment"

type SquareCard = {
  attach: (target: string) => Promise<void>
  destroy: () => Promise<void>
  tokenize: (options: { intent: "STORE"; customerInitiated: boolean; sellerKeyedIn: boolean;
    billingContact: { countryCode: "US" } }) => Promise<{ status: string; token?: string }>
}
type SquareWindow = Window & { Square?: { payments: (app: string, location: string) => { card: () => Promise<SquareCard> } } }

type Props = { mode: string; applicationId: string; locationId: string; appointmentId: string; termsKey: string;
  sellerKey: string; sellerName: string; locationName: string; maximumFee: string; cancelHours: number; graceMinutes: number }

/** Square renders card inputs and returns a token. AtmoShaper's form submits only the token and consent. */
export function SquareCardReserveForm(props: Props) {
  const { mode, applicationId, locationId, appointmentId, termsKey, sellerKey, sellerName, locationName, maximumFee, cancelHours, graceMinutes } = props
  const target = useRef<HTMLDivElement>(null)
  const nonce = useRef<HTMLInputElement>(null)
  const card = useRef<SquareCard | null>(null)
  const [sdkReady, setSdkReady] = useState(false)
  const [ready, setReady] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState("")
  useEffect(() => {
    const issuer = (window as SquareWindow).Square
    const container = target.current
    if (!sdkReady || !issuer || !container) return
    let active = true
    let mounted: SquareCard | undefined
    async function attach() {
      mounted = await issuer!.payments(applicationId, locationId).card()
      if (!active) {
        await mounted.destroy()
        return
      }
      await mounted.attach("#square-reservation-card")
      if (active) {
        card.current = mounted
        setReady(true)
      }
    }
    void attach().catch(() => { if (active) setError("Square could not load the card form. Reload this page to try again.") })
    return () => {
      active = false
      card.current = null
      if (mounted) void mounted.destroy().catch(() => undefined)
    }
  }, [sdkReady, applicationId, locationId])

  return <form action={saveSquareBookingCardAction} className="space-y-3" onSubmit={async (event) => {
    if (nonce.current?.value) return
    event.preventDefault()
    if (!card.current || busy) return
    const form = event.currentTarget
    setBusy(true)
    setError("")
    try {
      const result = await card.current.tokenize({ intent: "STORE", customerInitiated: true,
        sellerKeyedIn: false, billingContact: { countryCode: "US" } })
      if (result.status !== "OK" || !result.token || !nonce.current) throw new Error("No Square card token")
      nonce.current.value = result.token
      form.requestSubmit()
    } catch {
      setError("Square could not verify this card. Review your card details and try again.")
      setBusy(false)
    }
  }}>
    <Script src={mode === "sandbox" ? "https://sandbox.web.squarecdn.com/v1/square.js" : "https://web.squarecdn.com/v1/square.js"}
      onReady={() => setSdkReady(true)} onError={() => setError("Square could not load the card form. Reload this page to try again.")} />
    <input type="hidden" name="nonce" ref={nonce} />
    <input type="hidden" name="appointmentId" value={appointmentId} />
    <input type="hidden" name="termsKey" value={termsKey} />
    <input type="hidden" name="sellerKey" value={sellerKey} />
    <div id="square-reservation-card" ref={target} />
    <label className="flex items-start gap-2">
      <input className="mt-1" type="checkbox" name="consent" value="yes" required />
      <span>I authorize {sellerName} at {locationName} to save this card through Square and charge the accepted fee for this booking only.
        The maximum combined fee is {maximumFee}, with {cancelHours} hours of cancellation notice and a {graceMinutes}-minute no-show grace period.
        Nothing is due now.</span>
    </label>
    {!!error && <p role="alert">{error}</p>}
    <Button type="submit" disabled={!ready || busy}>{busy ? "Verifying card…" : "Save card with Square"}</Button>
  </form>
}
