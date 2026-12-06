import * as publicBookingEntry from "../lib/public-booking-entry-channel.ts"
import * as fixedPracticeLocations from "../lib/fixed-practice-locations.ts"
import assert from "node:assert/strict"
import { existsSync, readFileSync } from "node:fs"
import { describe, it } from "node:test"
import { createElement } from "react"
import { renderToStaticMarkup } from "react-dom/server"
import * as bookingClientEligibility from "../lib/booking-client-eligibility.ts"
import * as bookingPolicy from "../lib/booking-policy.js"
import * as publicServiceEntry from "../lib/public-service-entry.js"
import * as serviceCatalog from "../lib/service-catalog.js"
import * as calendarResourceAllocation from "../lib/calendar-resource-allocation.js"
import * as prepaymentPolicy from "../lib/practice-payments/booking-prepayment.js"
import * as cardPolicy from "../lib/practice-payments/booking-card-reserve.js"
import * as publicBookingUrl from "../lib/public-booking-url.js"
import { createAppointmentPilotModuleLoader, withAppointmentPilot } from "./helpers/appointment-pilot.mjs"
import { findElement } from "./helpers/compiled-module.mjs"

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

const Link = ({ href, children }) => createElement("a", { href }, children)
const ChildrenOnly = ({ children }) => children
const BookingPicker = () => null

function publicBookingRenderer(findPractice, currentViewer = () => null) {
  const load = createAppointmentPilotModuleLoader(import.meta.url)
  const appointmentOwnership = load(readFileSync(new URL("../lib/practice-appointment-ownership.ts", import.meta.url), "utf8"), "practice-appointment-ownership.ts")
  const { renderPublicBookingPage } = load(readFileSync(rendererUrl, "utf8"), "public-booking-page.tsx", {
    "next/link": Link,
    "next/navigation": { notFound: () => { throw new Error("not found") } },
    "lucide-react": {},
    "@/lib/rsc-session": { getCurrentRscSession: async () => {
      const viewerUserId = currentViewer()
      return viewerUserId ? { user: { id: viewerUserId } } : null
    } },
    "@/lib/booking-client-eligibility": bookingClientEligibility,
    "@/lib/public-booking-entry-channel": publicBookingEntry,
    "@/lib/auth-env": { getAuthSecret: () => "" },
    "@/lib/booking-policy": bookingPolicy,
    "@/lib/service-catalog": serviceCatalog,
    "@/lib/public-service-entry": publicServiceEntry,
    "@/lib/fixed-practice-locations": fixedPracticeLocations,
    "@/lib/calendar-resource-allocation.js": calendarResourceAllocation,
    "@/lib/public-booking-availability-cache": {},
    "@/lib/booking-waitlist-openings": {},
    "@/lib/booking-waitlist-sms": { hasWaitlistSmsDelivery: () => false },
    "@/lib/booking-waitlist-guest-proof": {},
    "@/app/appointment-waitlist/openings/[openingId]/guest-verification": {},
    "@/lib/booking-waitlist-mail": {},
    "@/app/appointment-waitlist/actions": {},
    "@/lib/client-booking-access": {},
    "@/lib/client-bookings": { listWaitlistReplacementBookings: async () => [] },
    "@/lib/practice-payments/stripe-appointment-provider": {},
    "@/lib/practice-payments/booking-prepayment": prepaymentPolicy,
    "@/lib/practice-payments/booking-card-reserve": cardPolicy,
    "@/lib/calendar-readiness": { isCalendarDatabaseReady: async () => true },
    "@/lib/prisma": { prisma: { practice: { findFirst: async ({ where, select }) => {
      const practice = findPractice(where)
      if (!practice || !select.practitionerBookingAddresses) return practice
      const { slug } = select.practitionerBookingAddresses.where
      const policy = practice.providerBookingPolicies.find(({ practitionerSlug }) => practitionerSlug === slug)
      return { ...practice, practitionerBookingAddresses: policy ? [{ providerUserId: policy.providerUserId }] : [] }
    } } } },
    "@/lib/practice-scheduling-access": { hasPracticeClientScheduling: async () => true },
    "@/lib/public-booking-url": publicBookingUrl,
    "@/lib/practice-appointment-ownership": appointmentOwnership,
    "@/lib/practice-payments/booking-credits": { listAvailableBookingCredits: async () => [] },
    "@/components/ui/app-surface": { AppSurface: ChildrenOnly },
    "@/components/ui/button": { Button: ChildrenOnly },
    "@/app/calendar/actions/booking-publication": {},
    "./[practiceSlug]/booking-picker": { BookingPicker },
    "./public-class-schedule": { PublicClassSchedule: () => null },
    "./booking-replacement-picker": {},
  })
  return renderPublicBookingPage
}

it("uses the full saved practice address for legal and therapist booking links and lookups", async () => {
  const prefix = "a".repeat(80)
  const longSlug = `${prefix}-practice`
  const practices = new Map([prefix, longSlug].map((slug) => [slug, {
    id: `id-${slug}`,
    slug,
    name: `Practice ${slug}`,
    bookingPolicy: { enabled: true, publicRosterConfigured: true },
    serviceTypes: [],
    fixedLocations: [],
    memberships: [{ userId: `therapist-${slug}`, user: { name: `Therapist ${slug}` } }],
    providerBookingPolicies: [{
      providerUserId: `therapist-${slug}`,
      practitionerSlug: "same-name",
      publiclyBookable: true,
    }],
  }]))
  let viewerUserId = null
  const pilotPractice = practices.get(longSlug)
  const renderPublicBookingPage = publicBookingRenderer((where) => {
    if (where.id === pilotPractice.id && where.memberships?.some.userId === "pilot-owner"
      && where.memberships?.none?.userId === "pilot-buyer") return pilotPractice
    return where.publicBookingSlug === "pilot" ? pilotPractice : practices.get(where.bookingAddresses?.some.slug)
  }, () => viewerUserId)
  const legal = await renderPublicBookingPage({ lookup: { kind: "legal", practiceSlug: longSlug } })
  assert.equal(legal.props.practiceName, `Practice ${longSlug}`)
  assert.ok(findElement(legal, (node) => node.type === Link && node.props.href === `/book/${longSlug}/same-name`))
  assert.equal(publicBookingUrl.legalPublicBookingPath(practices.get(longSlug)), `/book/${longSlug}`)

  const practitionerLookup = {
    kind: "therapist", practiceSlug: longSlug, practitionerSlug: "same-name", requestedPath: `/book/${longSlug}/same-name`,
  }
  const therapist = await renderPublicBookingPage({ lookup: practitionerLookup })
  assert.equal(therapist.props.practiceName, `Therapist ${longSlug}`)
  assert.ok(findElement(therapist, (node) => node.type === Link && node.props.href === `/book/${longSlug}`))
  await assert.rejects(renderPublicBookingPage({
    lookup: { ...practitionerLookup, practiceSlug: `${prefix}-missing` },
  }), /not found/)

  await withAppointmentPilot({ practiceId: pilotPractice.id, ownerId: "pilot-owner", buyerId: "pilot-buyer" }, async () => {
    const lookups = [
      { kind: "legal", practiceSlug: longSlug },
      { kind: "branded", stateSlug: "ohio", bookingSlug: "pilot" },
      practitionerLookup,
    ]
    for (const actor of [null, "pilot-owner", "other-buyer", "staff", "unrelated-owner"]) {
      viewerUserId = actor
      for (const lookup of lookups) await assert.rejects(renderPublicBookingPage({ lookup }), /not found/)
    }
    viewerUserId = "pilot-buyer"
    pilotPractice.bookingPolicy.enabled = false
    for (const lookup of lookups) {
      assert.match((await renderPublicBookingPage({ lookup })).props.practiceName, /Practice|Therapist/)
    }
    viewerUserId = null
    assert.equal((await renderPublicBookingPage({ lookup: { kind: "legal", practiceSlug: prefix } })).props.practiceName,
      `Practice ${prefix}`)
  })
})

it("keeps state-branded addresses distinct from short and location-specific practitioner addresses", () => {
  assert.equal(publicBookingUrl.practitionerPublicBookingPath("massage-lab", "derrick"), "/book/massage-lab/derrick")
  assert.equal(publicBookingUrl.practitionerPublicBookingPath("ohio", "derrick"), "/book/ohio/providers/derrick")
  assert.equal(publicBookingUrl.practitionerPublicBookingPath("ohio", "derrick", "downtown"), "/book/ohio/downtown/derrick")
  assert.equal(publicBookingUrl.brandedPublicBookingPath("ohio", "derrick"), "/book/ohio/derrick")
})

it("uses a person's public display name without exposing their email address", () => {
  const person = { name: "Derrick Bowersock", profile: { therapistName: "Massage Lab" }, email: "private@example.invalid" }
  assert.equal(publicBookingUrl.practitionerPublicName("Derrick", person), "Derrick")
  assert.equal(publicBookingUrl.practitionerPublicName(null, person), "Derrick Bowersock")
  assert.equal(publicBookingUrl.practitionerPublicName(null, { email: person.email }), "Practitioner")
})

it("keeps a saved Call contact off the public page and direct service link before publication and after withdrawal", async () => {
  const practice = {
    id: "call-practice", slug: "call-practice", name: "Call Practice",
    bookingPolicy: { enabled: false, publicRosterConfigured: true },
    fixedLocations: [],
    memberships: [{ userId: "owner", user: { name: "Owner" } }],
    providerBookingPolicies: [{ providerUserId: "owner", practitionerSlug: "owner", publiclyBookable: true }],
    serviceTypes: [{
      id: "service", name: "Phone consultation", bookingRole: "PRIMARY", eligibleProviderIds: [],
      publicEntryAction: "CALL", publicCallPhone: "+12025550102",
      variants: [{ id: "call-offer", active: true, clientVisible: true, eligibleProviderIds: [] }],
    }],
  }
  const renderPublicBookingPage = publicBookingRenderer((where) => where.bookingAddresses?.some.slug === practice.slug ? practice : null)
  const lookup = { kind: "legal", practiceSlug: practice.slug }
  const renderPractice = async () => renderToStaticMarkup(await renderPublicBookingPage({ lookup }))
  const renderDirect = async () => renderToStaticMarkup(await renderPublicBookingPage({
    lookup, requestedService: "call-offer", requestedSource: "owned-action",
  }))

  for (const enabled of [false, true, false]) {
    practice.bookingPolicy.enabled = enabled
    for (const render of [renderPractice, renderDirect]) {
      const page = await render()
      if (enabled) assert.match(page, /href="tel:\+12025550102">Call about Phone consultation/)
      else assert.doesNotMatch(page, /12025550102|Phone consultation/)
    }
  }
})

it("preserves tagged sign-in for a withdrawn social offer and blocks a withdrawn direct action", async () => {
  const practice = {
    id: "linked-practice", slug: "linked-practice", name: "Linked Practice", timezone: "UTC",
    bookingPolicy: { enabled: true, publicRosterConfigured: true },
    fixedLocations: [],
    memberships: [{ userId: "owner", user: { name: "Owner" } }],
    providerBookingPolicies: [{ providerUserId: "owner", practitionerSlug: "owner", publiclyBookable: true }],
    serviceTypes: [{
      id: "service", name: "Current service", bookingRole: "PRIMARY", eligibleProviderIds: [],
      variants: [{ id: "current-offer", active: true, clientVisible: true, eligibleProviderIds: [] }],
    }],
  }
  const render = publicBookingRenderer((where) => where.bookingAddresses?.some.slug === practice.slug ? practice : null)
  const lookup = { kind: "legal", practiceSlug: practice.slug }
  const picker = (tree) => findElement(tree, ({ type }) => type === BookingPicker)
  const linked = await render({ lookup, requestedService: "withdrawn-offer", requestedSource: "owned-action" })
  assert.equal(picker(linked), null)
  assert.match(renderToStaticMarkup(linked), /This service is currently unavailable for online booking/)
  assert.equal(findElement(linked, ({ type, props }) => type === Link && props.children === "See other services").props.href,
    "/book/linked-practice")
  assert.equal(picker(await render({ lookup })).props.model.primaryServices[0].variants[0].id, "current-offer")
  assert.equal(picker(await render({ lookup, requestedService: "current-offer" })).props.model.initialService, "current-offer")

  practice.bookingPolicy.requireClientAccount = true
  const social = await render({ lookup, requestedService: "withdrawn-offer", requestedSource: "social" })
  assert.match(renderToStaticMarkup(social), /href="\/login\?callbackUrl=%2Fbook%2Flinked-practice%3Fsource%3Dsocial">Sign in<\/a>/)
})

it("public booking links keep a recognized first-party source alongside service selection", () => {
  assert.equal(
    publicBookingUrl.publicBookingSelectionPath("/book/ohio/studio", { service: "offer", source: "discovery" }),
    "/book/ohio/studio?service=offer&source=discovery",
  )
  assert.equal(publicBookingUrl.publicBookingSelectionPath("/book/studio", { source: "google-partner" }), "/book/studio")
})
