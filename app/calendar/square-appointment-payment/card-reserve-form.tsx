"use client"

import { useEffect, useRef, useState, useSyncExternalStore } from "react"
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
  sellerKey: string; sellerName: string; locationName: string; waitlistFeeWaived: boolean; maximumFee: string; cancelHours: number; graceMinutes: number }

const subscribeToDocument = () => () => undefined
const getCardDocumentState = () => document.documentElement.hasAttribute("data-square-card-document") ? "protected"
  : new URLSearchParams(window.location.search).get("card") === "1" ? "unavailable" : "redirect"

/** Square renders card inputs and returns a token. AtmoShaper's form submits only the token and consent. */
export function SquareCardReserveForm(props: Props) {
  const { mode, applicationId, locationId, appointmentId, termsKey, sellerKey, sellerName, locationName, waitlistFeeWaived, maximumFee, cancelHours, graceMinutes } = props
  const target = useRef<HTMLDivElement>(null)
  const card = useRef<SquareCard | null>(null)
  const inFlight = useRef(false)
  const documentState = useSyncExternalStore(subscribeToDocument, getCardDocumentState, () => "initial")
  const [sdkReady, setSdkReady] = useState(false)
  const [ready, setReady] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState("")
  useEffect(() => {
    // Client navigation does not replace the current document's CSP.
    if (documentState !== "redirect") return
    const url = new URL(window.location.href)
    url.searchParams.set("card", "1")
    window.location.replace(url)
  }, [documentState])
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

  return <form className="space-y-3" action={async (formData) => {
    if (!card.current || inFlight.current) return
    inFlight.current = true
    setBusy(true)
    setError("")
    try {
      try {
        const result = await card.current.tokenize({ intent: "STORE", customerInitiated: true,
          sellerKeyedIn: false, billingContact: { countryCode: "US" } })
        if (result.status !== "OK" || !result.token) throw new Error("No Square card token")
        formData.set("nonce", result.token)
      } catch {
        setError("Square could not verify this card. Review your card details and try again.")
        return
      }
      // The single-use token stays out of the DOM and drops when this action completes.
      await saveSquareBookingCardAction(formData)
    } finally {
      inFlight.current = false
      setBusy(false)
    }
  }}>
    {documentState === "protected" && <Script src={mode === "sandbox" ? "https://sandbox.web.squarecdn.com/v1/square.js" : "https://web.squarecdn.com/v1/square.js"}
      onReady={() => setSdkReady(true)} onError={() => setError("Square could not load the card form. Reload this page to try again.")} />}
    <input type="hidden" name="appointmentId" value={appointmentId} />
    <input type="hidden" name="termsKey" value={termsKey} />
    <input type="hidden" name="sellerKey" value={sellerKey} />
    <div id="square-reservation-card" ref={target} />
    <label className="flex items-start gap-2">
      <input className="mt-1" type="checkbox" name="consent" value="yes" required />
      <span>I authorize {sellerName} at {locationName} to save this card through Square
        {waitlistFeeWaived ? " to confirm this waitlist booking." : <> and charge the accepted fee for this booking only.
          The maximum combined fee is {maximumFee}, with {cancelHours} hours of cancellation notice and a {graceMinutes}-minute no-show grace period.</>}
        {" Nothing is due now."}</span>
    </label>
    {documentState === "unavailable" && <p role="alert">Square’s secure card form is unavailable. Reload this page to try again.</p>}
    {!!error && <p role="alert">{error}</p>}
    <Button type="submit" disabled={!ready || busy}>{busy ? "Verifying card…" : "Save card with Square"}</Button>
  </form>
}
