import { activeWaitlistOccupancyVersion } from "@/lib/waitlist-timed-occupancy.js"
import { NextResponse } from "next/server"
import { getCurrentSession } from "@/auth"
import { authRequestNetworkIdentifier } from "@/lib/auth-request"
import { normalizeBookingPolicy } from "@/lib/booking-policy"
import { consumeOperationalRateLimit } from "@/lib/operational-rate-limit"
import {
  projectPublicBookingOptions,
  publicAvailabilityCacheKey,
  readPublicAvailabilityCache,
  writePublicAvailabilityCache,
} from "@/lib/public-booking-availability-cache"
import {
  cachedPublicBookingSequenceOptions,
  MAX_PUBLIC_ADD_ONS,
  MobileVisitOutsideServiceAreaError,
  normalizePublicBookingSequenceDescriptor,
  publicBookingSequenceOptions,
  PUBLIC_SEQUENCE_PICKER_MAX_OPTIONS,
  PublicBookingCatalogUnavailableError,
} from "@/lib/public-booking-sequences"
import { mobilePostalCode } from "@/lib/mobile-practice-visits"
import { prisma } from "@/lib/prisma"
import { hasPracticeClientScheduling } from "@/lib/practice-scheduling-access"
import { appointmentPilotBookingAccess, isAppointmentPilotPractice } from "@/lib/practice-payments/pilot-access"

const MAX_PUBLIC_AVAILABILITY_JSON_BYTES = 4096
const MAX_PUBLIC_BOOKING_IDENTIFIER_LENGTH = 191

export async function POST(
  request: Request,
  { params }: { params: Promise<{ practiceSlug: string }> },
) {
  const body = await readPublicAvailabilityJsonObject(request)
  let descriptor: ReturnType<typeof normalizePublicBookingSequenceDescriptor>

  if (!body || !publicAvailabilityDescriptorIsBounded(body)) {
    return NextResponse.json({ error: "Unable to load booking options." }, { status: 400 })
  }

  try {
    descriptor = normalizePublicBookingSequenceDescriptor(body)
  } catch {
    return NextResponse.json({ error: "Unable to load booking options." }, { status: 400 })
  }

  const { practiceSlug } = await params
  const publicPractice = await prisma.practice.findUnique({
    where: { slug: practiceSlug },
    select: { id: true, updatedAt: true, bookingPolicy: { select: { enabled: true, updatedAt: true, clientEligibility: true } } },
  })

  const privateBooking = Boolean(publicPractice && isAppointmentPilotPractice(publicPractice.id))
  if (!publicPractice || (!privateBooking && publicPractice.bookingPolicy?.enabled !== true)) {
    return NextResponse.json({ error: "Practice not found" }, { status: 404 })
  }

  let pilotViewerUserId = ""
  try {
    if (privateBooking) {
      pilotViewerUserId = (await getCurrentSession())?.user?.id ?? ""
      if (await appointmentPilotBookingAccess(prisma, publicPractice.id, pilotViewerUserId) !== "private") {
        return NextResponse.json({ error: "Practice not found" }, { status: 404 })
      }
    }
    if (!(await hasPracticeClientScheduling(prisma, publicPractice.id))) {
      return NextResponse.json({ error: "Practice not found" }, { status: 404 })
    }
  } catch {
    return NextResponse.json({ error: "Booking availability is temporarily unavailable." }, { status: 503 })
  }

  const networkIdentifier = authRequestNetworkIdentifier(request)
  const viewerUserId = privateBooking ? pilotViewerUserId : (await getCurrentSession())?.user?.id ?? ""
  const limiterDecision = await consumeOperationalRateLimit({
    operation: "BOOKING_AVAILABILITY",
    networkIdentifier,
    practiceId: publicPractice.id,
    ...(viewerUserId
      ? { account: { kind: "ACCOUNT_ID" as const, value: viewerUserId } }
      : {}),
  })

  if (!limiterDecision.allowed && limiterDecision.reason === "RATE_LIMITED") {
    return NextResponse.json(
      { error: "Too many booking availability requests. Please try again later." },
      {
        status: 429,
        headers: { "Retry-After": String(Math.max(1, Math.ceil(limiterDecision.retryAfterSeconds))) },
      },
    )
  }

  // Private availability uses the same solver with unpublished policy, outside shared caches.
  if (privateBooking) {
    const headers = { "Cache-Control": "private, no-store" }
    if (!limiterDecision.allowed) {
      return NextResponse.json({ error: "Booking availability is temporarily unavailable." }, { status: 503, headers })
    }
    try {
      const { options } = await publicBookingSequenceOptions({
        practiceId: publicPractice.id, ...descriptor, viewerUserId,
        maxOptions: PUBLIC_SEQUENCE_PICKER_MAX_OPTIONS, draftPreview: true, requireFixedLocation: true,
      })
      return NextResponse.json({ options: projectPublicBookingOptions(options) }, { headers })
    } catch {
      return NextResponse.json({ error: "Unable to load booking options." }, { status: 400, headers })
    }
  }

  if (descriptor.mobilePostalCode) {
    const headers = { "Cache-Control": "private, no-store" }
    if (!limiterDecision.allowed) {
      return NextResponse.json({ error: "Booking availability is temporarily unavailable." }, { status: 503, headers })
    }
    try {
      const { options, allowGuestBooking } = await publicBookingSequenceOptions({
        practiceId: publicPractice.id, ...descriptor, viewerUserId,
        maxOptions: PUBLIC_SEQUENCE_PICKER_MAX_OPTIONS, requireFixedLocation: true,
      })
      if (!allowGuestBooking) {
        return NextResponse.json({ error: "Sign in to load mobile appointment times." }, { status: 401, headers })
      }
      return NextResponse.json({ options: projectPublicBookingOptions(options) }, { headers })
    } catch (error) {
      const copy = error instanceof MobileVisitOutsideServiceAreaError
        ? "Mobile visits are unavailable in this service area." : "Unable to load mobile appointment times."
      return NextResponse.json({ error: copy }, { status: 400, headers })
    }
  }

  // Restricted availability depends on private visit history and must never be
  // shared or served from the signed-in availability cache during an outage.
  if (publicPractice.bookingPolicy?.clientEligibility && publicPractice.bookingPolicy.clientEligibility !== "ANY_CLIENT") {
    const headers = { "Cache-Control": "private, no-store" }
    if (!viewerUserId) {
      return NextResponse.json({ error: "Sign in to load appointment times for this practice.", code: "account-required" }, { status: 401, headers })
    }
    if (!limiterDecision.allowed) {
      return NextResponse.json({ error: "Booking availability is temporarily unavailable." }, { status: 503, headers })
    }
    try {
      const { options } = await publicBookingSequenceOptions({
        practiceId: publicPractice.id, ...descriptor, viewerUserId,
        maxOptions: PUBLIC_SEQUENCE_PICKER_MAX_OPTIONS, requireFixedLocation: true,
      })
      return NextResponse.json({ options: projectPublicBookingOptions(options) }, { headers })
    } catch {
      return NextResponse.json({ error: "Unable to load booking options." }, { status: 400, headers })
    }
  }

  let calendarRevision: string
  try {
    const providers = await prisma.practiceMembership.findMany({
      where: { practiceId: publicPractice.id, role: { in: ["OWNER", "THERAPIST"] } },
      orderBy: { userId: "asc" },
      select: {
        userId: true,
        user: { select: { practitionerCalendarRevision: { select: { revision: true } } } },
      },
    })
    // Check current scheduling even during a limiter outage. This signature
    // contains no appointment data and changes after bookings in any practice.
    const timedOccupancy = await activeWaitlistOccupancyVersion(prisma, publicPractice.id, providers.map(({ userId }) => userId))
    calendarRevision = JSON.stringify([
      providers.map(({ userId, user }) => [userId, user.practitionerCalendarRevision?.revision.toString()]),
      timedOccupancy,
      publicPractice.updatedAt?.toISOString(),
    ])
  } catch {
    return NextResponse.json({ error: "Booking availability is temporarily unavailable." }, { status: 503 })
  }

  const availabilityCacheKey = publicAvailabilityCacheKey({
    practiceId: publicPractice.id,
    accountMode: viewerUserId ? "signed-in" : "guest",
    descriptor,
    maxOptions: PUBLIC_SEQUENCE_PICKER_MAX_OPTIONS,
    policyRevision: publicPractice.bookingPolicy?.updatedAt?.toISOString(),
    calendarRevision,
  })

  if (!limiterDecision.allowed) {
    const cachedOptions = readPublicAvailabilityCache(availabilityCacheKey, { allowStale: true })
    if (cachedOptions !== null) {
      return NextResponse.json({ options: cachedOptions })
    }
    return NextResponse.json(
      { error: "Booking availability is temporarily unavailable." },
      { status: 503 },
    )
  }

  try {
    const practice = await prisma.practice.findUnique({
      where: { id: publicPractice.id },
      select: {
        id: true,
        bookingPolicy: true,
        providerBookingPolicies: {
          select: {
            providerUserId: true,
            requireClientAccount: true,
          },
        },
      },
    })

    if (!practice || practice.bookingPolicy?.enabled !== true) {
      return NextResponse.json({ error: "Practice not found" }, { status: 404 })
    }

    const policy = normalizeBookingPolicy(practice.bookingPolicy)
    if (!viewerUserId && policy.requireClientAccount) {
      return NextResponse.json({ error: "Sign in to load appointment times for this practice.", code: "account-required" }, { status: 401 })
    }
    if (!viewerUserId && descriptor.preferredProviderId) {
      const selectedProviders = new Set([descriptor.preferredProviderId, ...descriptor.successiveServices?.map(({ providerId }) => providerId) ?? []])
      if (practice.providerBookingPolicies.some(({ providerUserId, requireClientAccount }) =>
        requireClientAccount && selectedProviders.has(providerUserId))) {
        return NextResponse.json({ error: "Sign in to book this provider.", code: "account-required" }, { status: 401 })
      }
    }

    const context = await cachedPublicBookingSequenceOptions({
      practiceId: practice.id,
      ...descriptor,
      viewerUserId,
      maxOptions: PUBLIC_SEQUENCE_PICKER_MAX_OPTIONS,
    })

    const options = writePublicAvailabilityCache(availabilityCacheKey, context.options)
    return NextResponse.json({ options })
  } catch (error) {
    if (!(error instanceof PublicBookingCatalogUnavailableError)) console.error("Unable to load public booking sequence options", error)
    return NextResponse.json({ error: "Unable to load booking options." }, { status: 400 })
  }
}

/**
 * Reads the public availability payload without allowing declared or streamed
 * body size to exceed the route's small JSON budget.
 */
async function readPublicAvailabilityJsonObject(request: Request): Promise<Record<string, unknown> | null> {
  const mediaType = (request.headers.get("content-type") ?? "")
    .split(";", 1)[0]
    .trim()
    .toLowerCase()
  if (mediaType !== "application/json") return null

  const declaredLength = request.headers.get("content-length")
  if (declaredLength !== null) {
    const normalizedLength = declaredLength.trim()
    if (!/^\d+$/.test(normalizedLength)) return null
    const byteLength = Number(normalizedLength)
    if (!Number.isSafeInteger(byteLength) || byteLength > MAX_PUBLIC_AVAILABILITY_JSON_BYTES) return null
  }

  const reader = request.body?.getReader()
  if (!reader) return null

  const chunks: Uint8Array[] = []
  let totalBytes = 0
  try {
    while (true) {
      const { done, value } = await reader.read()
      if (done) break
      totalBytes += value.byteLength
      if (totalBytes > MAX_PUBLIC_AVAILABILITY_JSON_BYTES) {
        await reader.cancel().catch(() => undefined)
        return null
      }
      chunks.push(value)
    }
  } catch {
    return null
  } finally {
    reader.releaseLock()
  }

  const bytes = new Uint8Array(totalBytes)
  let offset = 0
  for (const chunk of chunks) {
    bytes.set(chunk, offset)
    offset += chunk.byteLength
  }

  try {
    const parsed: unknown = JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(bytes))
    return parsed && typeof parsed === "object" && !Array.isArray(parsed)
      ? parsed as Record<string, unknown>
      : null
  } catch {
    return null
  }
}

/** Rejects oversized identifiers and add-on collections before reusable normalization. */
function publicAvailabilityDescriptorIsBounded(body: Record<string, unknown>): boolean {
  if (!publicBookingIdentifierIsBounded(body.primaryServiceVariantId, false)) return false

  const addOnIds = body.addOnServiceVariantIds
  if (addOnIds !== undefined) {
    if (!Array.isArray(addOnIds) || addOnIds.length > MAX_PUBLIC_ADD_ONS) return false
    if (addOnIds.some((value) => !publicBookingIdentifierIsBounded(value, false))) return false
  }

  if (body.mobilePostalCode !== undefined && (typeof body.mobilePostalCode !== "string"
    || body.mobilePostalCode.length !== 5 || !mobilePostalCode(body.mobilePostalCode))) return false
  if (body.fixedLocationId !== undefined && !publicBookingIdentifierIsBounded(body.fixedLocationId, true)) return false
  return body.preferredProviderId === undefined
    || body.preferredProviderId === null
    || publicBookingIdentifierIsBounded(body.preferredProviderId, true)
}

function publicBookingIdentifierIsBounded(value: unknown, allowEmpty: boolean): boolean {
  if (typeof value !== "string" || value.length > MAX_PUBLIC_BOOKING_IDENTIFIER_LENGTH) return false
  const canonicalLength = value.trim().length
  return allowEmpty || canonicalLength > 0
}
