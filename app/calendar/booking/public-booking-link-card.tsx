"use client"

import { useState, useSyncExternalStore } from "react"
import { Copy, Download, ExternalLink, QrCode, Share2 } from "lucide-react"
import { AppInset } from "@/components/ui/app-surface"
import { BookingSettingsPanel } from "./booking-settings-panel"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { publicBookingEmbedCode } from "@/lib/public-booking-sharing"

type PublicBookingLinkCardProps = {
  name: string
  activePath: string
  legalPath?: string
  practitioner?: boolean
  locationName?: string
  socialBookingLinks?: { practicePath: string; serviceLinks: { path: string; label: string }[] }
}

const subscribeToOrigin = () => () => {}
const serverOrigin = () => ""
const browserOrigin = () => window.location.origin

function linkActionErrorMessage(error: unknown) {
  return error instanceof Error ? error.message : "Unknown error"
}

/** Shares only public destinations supplied by the authorized booking settings page. */
export function PublicBookingLinkCard({ name, activePath, legalPath, practitioner, locationName, socialBookingLinks }: PublicBookingLinkCardProps) {
  const origin = useSyncExternalStore(subscribeToOrigin, browserOrigin, serverOrigin)
  const [message, setMessage] = useState("")
  const [qr, setQr] = useState<{ url: string; image: string }>()
  const [selectedSocialPath, setSelectedSocialPath] = useState("")
  const activeUrl = origin + activePath
  const legalUrl = legalPath && origin + legalPath
  const embedCode = origin ? publicBookingEmbedCode(origin, activePath, name) : ""
  const title = practitioner ? `${name} booking page${locationName ? ` · ${locationName}` : ""}` : "Public booking page"
  const qrImage = qr?.url === activeUrl ? qr.image : undefined
  const socialPath = socialBookingLinks?.serviceLinks.find(({ path }) => path === selectedSocialPath)?.path ?? socialBookingLinks?.practicePath
  const socialUrl = socialPath && origin + socialPath

  async function copyActiveLink() {
    try {
      await navigator.clipboard.writeText(activeUrl)
      setMessage("Link copied.")
    } catch (error) {
      console.error("Failed to copy public booking link", error)
      setMessage(`Unable to copy link. ${linkActionErrorMessage(error)}`)
    }
  }

  async function copyEmbedCode() {
    try {
      await navigator.clipboard.writeText(embedCode)
      setMessage("Embed code copied.")
    } catch {
      setMessage("Unable to copy embed code. Select and copy it from the text area.")
    }
  }

  async function copySocialLink() {
    if (!socialUrl) return
    try {
      await navigator.clipboard.writeText(socialUrl)
      setMessage("Social booking link copied.")
    } catch {
      setMessage("Unable to copy the social booking link. Select and copy it from the URL field.")
    }
  }

  async function shareActiveLink() {
    if (navigator.share) {
      try {
        await navigator.share({ title: "Book an appointment", url: activeUrl })
        setMessage("Share sheet opened.")
      } catch (error) {
        console.error("Failed to share public booking link", error)
        setMessage(`Unable to share link. ${linkActionErrorMessage(error)}`)
      }
      return
    }

    await copyActiveLink()
  }

  async function showQr() {
    try {
      const { toDataURL } = await import("qrcode")
      const image = await toDataURL(activeUrl, { errorCorrectionLevel: "M", margin: 4, width: 320 })
      setQr({ url: activeUrl, image })
      setMessage("Booking QR code ready.")
    } catch {
      setMessage("Unable to generate QR code. You can still copy the booking link.")
    }
  }

  return (
    <section aria-label={title} className="min-w-0">
      <BookingSettingsPanel
        title={title}
        description={legalPath && legalPath !== activePath
          ? "Clients can book through either the branded link or the main booking link."
          : undefined}
      >
        <div className="grid gap-3">
          <AppInset className="p-3">
            <p className="text-xs font-medium uppercase text-muted-foreground">Active share link</p>
            <p className="mt-1 break-all text-sm">{activeUrl}</p>
          </AppInset>
          {legalUrl && legalUrl !== activeUrl ? (
            <AppInset className="p-3">
              <p className="text-xs font-medium uppercase text-muted-foreground">Main booking link</p>
              <p className="mt-1 break-all text-sm">{legalUrl}</p>
              <a className="mt-2 inline-block text-sm text-primary underline" href={legalPath}>Open main booking link</a>
            </AppInset>
          ) : null}
        </div>
        <div className="flex flex-wrap gap-2">
          <Button type="button" variant="outline" disabled={!origin} onClick={copyActiveLink}>
            <Copy className="size-4" />
            Copy
          </Button>
          <Button type="button" variant="outline" disabled={!origin} onClick={shareActiveLink}>
            <Share2 className="size-4" />
            Share
          </Button>
          <Button asChild variant="outline">
            <a href={activePath} target="_blank" rel="noreferrer">
              <ExternalLink className="size-4" />
              {practitioner ? "Open practitioner link" : "Open"}
            </a>
          </Button>
        </div>
        {socialBookingLinks && (
          <details className="min-w-0 rounded-md border border-border/70 p-3">
            <summary className="cursor-pointer text-sm font-medium">Social booking link</summary>
            <div className="mt-3 grid min-w-0 gap-3">
              <label className="grid min-w-0 gap-2 text-sm">
                Social link destination
                <select className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm sm:max-w-md"
                  value={socialPath} onChange={(event) => {
                    setSelectedSocialPath(event.target.value)
                    setMessage("")
                  }}>
                  <option value={socialBookingLinks.practicePath}>Practice booking page</option>
                  {socialBookingLinks.serviceLinks.map(({ path, label }) => <option key={path} value={path}>{label}</option>)}
                </select>
              </label>
              <label className="grid min-w-0 gap-2 text-sm">
                Social booking URL
                <Input readOnly value={socialUrl} />
              </label>
              <Button type="button" variant="outline" className="w-fit" disabled={!origin} onClick={copySocialLink}>
                <Copy className="size-4" />
                Copy social booking link
              </Button>
            </div>
          </details>
        )}
        <details className="min-w-0 rounded-md border border-border/70 p-3">
          <summary className="cursor-pointer text-sm font-medium">Website embed and QR code</summary>
          <div className="mt-3 grid min-w-0 gap-3">
            <label className="grid min-w-0 gap-2 text-sm">
              Website embed code
              <textarea className="w-full rounded-md border border-input bg-background p-2 font-mono text-xs"
                rows={4} value={embedCode} readOnly />
            </label>
            <div className="flex flex-wrap gap-2">
              <Button type="button" variant="outline" disabled={!embedCode} onClick={copyEmbedCode}>
                <Copy className="size-4" />
                Copy embed code
              </Button>
              <Button type="button" variant="outline" disabled={!origin} onClick={showQr}>
                <QrCode className="size-4" />
                Show QR code
              </Button>
            </div>
            {qrImage && (
              <div className="grid justify-items-start gap-3">
                {/* eslint-disable-next-line @next/next/no-img-element -- The generated PNG data URL needs no image optimization. */}
                <img src={qrImage} alt={`QR code to book with ${name}`} width={320} height={320} className="h-auto w-full max-w-60" />
                <Button asChild variant="outline">
                  <a href={qrImage} download="booking-qr.png"><Download className="size-4" />Download QR code</a>
                </Button>
              </div>
            )}
          </div>
        </details>
        <p role="status" className={message ? "text-sm text-muted-foreground" : "sr-only"}>{message}</p>
      </BookingSettingsPanel>
    </section>
  )
}
