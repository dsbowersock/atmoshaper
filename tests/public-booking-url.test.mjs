import assert from "node:assert/strict"
import { existsSync, readFileSync } from "node:fs"
import { describe, it } from "node:test"
import * as bookingPolicy from "../lib/booking-policy.js"
import * as prepaymentPolicy from "../lib/practice-payments/booking-prepayment.js"
import * as cardPolicy from "../lib/practice-payments/booking-card-reserve.js"
import * as publicBookingUrl from "../lib/public-booking-url.js"
import { createCompiledModuleLoader, findElement } from "./helpers/compiled-module.mjs"

const helperUrl = new URL("../lib/public-booking-url.js", import.meta.url)
const routeUrl = new URL("../app/book/[practiceSlug]/[bookingSlug]/page.tsx", import.meta.url)
const rendererUrl = new URL("../app/book/public-booking-page.tsx", import.meta.url)

describe("public booking branded urls", () => {
  it("ships a helper for state-prefixed branded booking urls", async () => {
    assert.equal(existsSync(helperUrl), true)
    const helper = readFileSync(helperUrl, "utf8")
    const {
      brandedPublicBookingPath,
      normalizePublicBookingSlug,
      normalizePublicBookingStateSlug,
      publicBookingPathForPractice,
    } = await import("../lib/public-booking-url.js")

    assert.match(helper, /export const US_STATE_SLUGS/)
    assert.match(helper, /ohio/)
    assert.match(helper, /district-of-columbia/)
    assert.match(helper, /export function normalizePublicBookingSlug/)
    assert.match(helper, /export function publicBookingPathForPractice/)
    assert.equal(normalizePublicBookingSlug(" Massage With Derrick! "), "massage-with-derrick")
    assert.equal(normalizePublicBookingStateSlug("Ohio"), "ohio")
    assert.equal(brandedPublicBookingPath("ohio", "Massage With Derrick"), "/book/ohio/massage-with-derrick")
    assert.equal(publicBookingPathForPractice({
      slug: "derrick-bowersock-lmt",
      publicBookingStateSlug: "ohio",
      publicBookingSlug: "massagewithderrick",
    }), "/book/ohio/massagewithderrick")
  })

  it("adds a branded state and slug route that reuses the public booking renderer", () => {
    assert.equal(existsSync(routeUrl), true)
    const route = readFileSync(routeUrl, "utf8")

    assert.match(route, /stateSlug/)
    assert.match(route, /bookingSlug/)
    assert.match(route, /renderPublicBookingPage/)
  })
})

it("uses the full saved practice address for legal and therapist booking links and lookups", async () => {
  const prefix = "a".repeat(80)
  const longSlug = `${prefix}-practice`
  const practices = new Map([prefix, longSlug].map((slug) => [slug, {
    id: `id-${slug}`,
    slug,
    name: `Practice ${slug}`,
    bookingPolicy: { enabled: true, publicRosterConfigured: true },
    serviceTypes: [],
    memberships: [{ userId: `therapist-${slug}`, user: { name: `Therapist ${slug}` } }],
    providerBookingPolicies: [{
      providerUserId: `therapist-${slug}`,
      practitionerSlug: "same-name",
      publiclyBookable: true,
    }],
  }]))
  const Link = () => null
  const load = createCompiledModuleLoader(import.meta.url)
  const appointmentOwnership = load(readFileSync(new URL("../lib/practice-appointment-ownership.ts", import.meta.url), "utf8"), "practice-appointment-ownership.ts")
  const { renderPublicBookingPage } = load(readFileSync(rendererUrl, "utf8"), "public-booking-page.tsx", {
    "next/link": Link,
    "next/navigation": { notFound: () => { throw new Error("not found") } },
    "lucide-react": {},
    "@/lib/rsc-session": { getCurrentRscSession: async () => null },
    "@/lib/booking-policy": bookingPolicy,
    "@/lib/practice-payments/booking-prepayment": prepaymentPolicy,
    "@/lib/practice-payments/booking-card-reserve": cardPolicy,
    "@/lib/calendar-readiness": { isCalendarDatabaseReady: async () => true },
    "@/lib/prisma": { prisma: { practice: { findFirst: async ({ where }) => practices.get(where.slug) } } },
    "@/lib/practice-scheduling-access": { hasPracticeClientScheduling: async () => true },
    "@/lib/public-booking-url": publicBookingUrl,
    "@/lib/practice-appointment-ownership": appointmentOwnership,
    "@/components/ui/app-surface": {},
    "@/components/ui/button": {},
    "@/app/calendar/actions/booking-publication": {},
    "./[practiceSlug]/booking-picker": {},
  })
  const legal = await renderPublicBookingPage({ lookup: { kind: "legal", practiceSlug: longSlug } })
  assert.equal(legal.props.practiceName, `Practice ${longSlug}`)
  assert.ok(findElement(legal, (node) => node.type === Link && node.props.href === `/book/${longSlug}/therapists/same-name`))
  assert.equal(publicBookingUrl.legalPublicBookingPath(practices.get(longSlug)), `/book/${longSlug}`)

  const therapist = await renderPublicBookingPage({
    lookup: { kind: "therapist", practiceSlug: longSlug, practitionerSlug: "same-name" },
  })
  assert.equal(therapist.props.practiceName, `Therapist ${longSlug}`)
  assert.ok(findElement(therapist, (node) => node.type === Link && node.props.href === `/book/${longSlug}`))
  await assert.rejects(renderPublicBookingPage({
    lookup: { kind: "therapist", practiceSlug: `${prefix}-missing`, practitionerSlug: "same-name" },
  }), /not found/)
})
