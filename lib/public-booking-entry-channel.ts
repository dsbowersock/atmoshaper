import { createHmac, timingSafeEqual } from "node:crypto"
import type { BookingEntryChannel } from "@prisma/client"
import { publicBookingLinkSource } from "./public-booking-url.js"

const channelBySource = {
  discovery: "DISCOVERY",
  social: "SOCIAL_LINK",
  "owned-action": "OWNED_ACTION",
} as const satisfies Record<string, BookingEntryChannel>

/** Bind a first-party landing label to the practice that rendered the booking form. */
export function createPublicBookingEntryToken(source: unknown, practiceId: string, secret: string): string {
  const label = publicBookingLinkSource(source)
  if (!label || !secret) return ""
  const signature = createHmac("sha256", secret)
    .update(JSON.stringify(["public-booking-entry:v1", practiceId, label]))
    .digest("hex")
  return `${label}.${signature}`
}

/** A recognized and signed label is attribution to a tagged link, independent of partner eligibility. */
export function publicBookingEntryChannel(value: unknown, practiceId: string, secret: string): BookingEntryChannel | null {
  if (typeof value !== "string" || value.length > 80 || !/^[a-z-]+\.[a-f0-9]{64}$/.test(value)) return null
  const label = publicBookingLinkSource(value.split(".")[0])
  if (!label) return null
  const expected = createPublicBookingEntryToken(label, practiceId, secret)
  return expected.length === value.length && timingSafeEqual(Buffer.from(expected), Buffer.from(value))
    ? channelBySource[label]
    : null
}
