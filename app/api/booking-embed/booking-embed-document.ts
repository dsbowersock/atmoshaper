import { createHash } from "node:crypto"
import { escapeBookingHtml as escape } from "@/lib/public-booking-sharing"
import { publicBookingSelectionPath } from "@/lib/public-booking-url"

type EmbedChoice = { id: string; label: string }

type BookingEmbed = {
  name: string
  bookingPath: string
  services: EmbedChoice[]
  selectedService?: { id: string; cancellationPolicy: string | null; request?: boolean }
  locations: EmbedChoice[]
  selectedLocation?: string
  providers: EmbedChoice[]
  selectedProvider?: string
  rules: string[]
  availabilityMessage: string
  times: { startsAt: string; label: string }[]
}

const style = `
:root { color-scheme: light dark; font: 100%/1.5 system-ui, sans-serif; }
body { margin: 0; color: CanvasText; background: Canvas; overflow-wrap: anywhere; }
main { max-width: 44rem; margin: auto; padding: 1rem; }
h1, h2, p, ul, form { margin: 0 0 .875rem; }
h1 { font-size: 1.5rem; }
h2 { font-size: 1.125rem; margin-top: 1rem; }
form { display: grid; gap: .625rem; }
label { display: grid; gap: .25rem; min-width: 0; }
select, button, .book { box-sizing: border-box; min-height: 2.75rem; max-width: 100%; border: 1px solid; border-radius: .4rem; padding: .5rem .75rem; font: inherit; }
button, .book { cursor: pointer; }
select { width: 100%; }
.book { display: inline-flex; align-items: center; background: #a34019; color: #fff; font-weight: 600; }
a:focus-visible, button:focus-visible, select:focus-visible { outline: 3px solid Highlight; outline-offset: 2px; }
.policy { white-space: pre-line; }
`
const styleHash = createHash("sha256").update(style).digest("base64")
const contentSecurityPolicy = [
  "default-src 'none'",
  `style-src 'sha256-${styleHash}'`,
  "form-action 'self'",
  "base-uri 'none'",
  "frame-ancestors *",
  // The document enforces the same isolation even when a publisher omits the iframe sandbox.
  "sandbox allow-forms allow-popups allow-popups-to-escape-sandbox",
].join("; ")

function choicesMarkup(choices: EmbedChoice[], selected?: string) {
  return choices.map(({ id, label }) => `<option value="${escape(id)}"${id === selected ? " selected" : ""}>${escape(label)}</option>`).join("")
}

/** Returns a standalone public document with no app shell, scripts, account state or cached data. */
export function bookingEmbedResponse(model?: BookingEmbed, status = 200) {
  const title = model ? `Book with ${model.name}` : "Booking unavailable"
  const destination = model && publicBookingSelectionPath(model.bookingPath, {
    service: model.selectedService?.id,
    location: model.selectedLocation,
    provider: model.selectedProvider,
  })
  const content = model ? `
    ${model.services.length ? `<form method="get">
      <label>Service <select name="service">${choicesMarkup(model.services, model.selectedService?.id)}</select></label>
      ${model.locations.length ? `<label>Location <select name="location">${choicesMarkup(model.locations, model.selectedLocation)}</select></label>` : ""}
      ${model.providers.length > 1 ? `<label>Provider <select name="provider">${choicesMarkup(model.providers, model.selectedProvider)}</select></label>` : ""}
      <button type="submit">Check times</button>
    </form>` : ""}
    <h2>Availability</h2>
    ${model.availabilityMessage ? `<p>${escape(model.availabilityMessage)}</p>` : ""}
    ${model.times.length ? `<ul>${model.times.map(({ startsAt, label }) =>
      `<li><time datetime="${escape(startsAt)}">${escape(label)}</time></li>`).join("")}</ul>` : ""}
    <h2>Booking rules</h2>
    <ul>${model.rules.map((rule) => `<li>${escape(rule)}</li>`).join("")}</ul>
    ${model.selectedService?.cancellationPolicy ? `<p class="policy">Cancellation policy. ${escape(model.selectedService.cancellationPolicy)}</p>` : ""}
    ${destination ? `<a class="book" href="${escape(destination)}" target="_blank" rel="noopener noreferrer">${model.selectedService?.request ? "Continue to request" : "Continue to booking"}</a>` : ""}
  ` : "<p>Online booking is currently unavailable.</p>"
  return new Response(`<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>${escape(title)}</title><style>${style}</style></head>
<body><main><h1>${escape(title)}</h1>${content}</main></body></html>`, {
    status,
    headers: {
      "Cache-Control": "private, no-store",
      "Content-Security-Policy": contentSecurityPolicy,
      "Content-Type": "text/html; charset=utf-8",
      "Referrer-Policy": "no-referrer",
      "X-Content-Type-Options": "nosniff",
      "X-Robots-Tag": "noindex, nofollow",
    },
  })
}
