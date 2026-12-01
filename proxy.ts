import { NextResponse, type NextRequest } from "next/server"

/** Give the Square card document its own processor allowlist and a fresh Next.js script nonce. */
export function proxy(request: NextRequest) {
  const mode = process.env.ATMO_APPOINTMENT_SQUARE_MODE
  const params = request.nextUrl.searchParams
  if (process.env.ATMO_APPOINTMENT_SQUARE_CARD_RESERVE_ENABLED !== "1"
    || (mode !== "sandbox" && mode !== "production") || params.get("card") !== "1" || !params.get("appointment") || params.has("practice")
    || request.headers.has("RSC")) return NextResponse.next()

  const nonce = Buffer.from(crypto.randomUUID()).toString("base64")
  const cdn = mode === "sandbox" ? "https://sandbox.web.squarecdn.com" : "https://web.squarecdn.com"
  const pci = mode === "sandbox" ? "https://pci-connect.squareupsandbox.com" : "https://pci-connect.squareup.com"
  const dev = process.env.NODE_ENV === "development"
  const policy = [
    "default-src 'self'",
    `script-src 'self' 'nonce-${nonce}' ${cdn}${dev ? " 'unsafe-eval'" : ""}`,
    `frame-src ${cdn}`,
    `connect-src 'self' ${cdn} ${pci} https://o160250.ingest.sentry.io${dev ? " ws:" : ""}`,
    `style-src 'self' 'unsafe-inline' ${cdn}`,
    // The embedded card SDK also loads Square font styles and its own image assets.
    "font-src 'self' https://square-fonts-production-f.squarecdn.com https://d1g145x70srn7h.cloudfront.net https://cash-f.squarecdn.com",
    `img-src 'self' data: blob: ${cdn}`,
    "object-src 'none'",
    "base-uri 'none'",
    "frame-ancestors 'none'",
    "form-action 'self'",
  ].join("; ")

  const headers = new Headers(request.headers)
  // Next.js reads the request policy to nonce its inline hydration scripts.
  headers.set("Content-Security-Policy", policy)
  headers.set("x-square-card-document-nonce", nonce)
  const response = NextResponse.next({ request: { headers } })
  response.headers.set("Content-Security-Policy", policy)
  return response
}

export const config = { matcher: "/calendar/square-appointment-payment" }
