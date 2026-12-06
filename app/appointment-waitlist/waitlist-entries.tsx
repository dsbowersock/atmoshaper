import type { Prisma } from "@prisma/client"
import Link from "next/link"
import { cookies } from "next/headers"
import { getCurrentRscSession } from "@/lib/rsc-session"
import { prisma } from "@/lib/prisma"
import { managedWaitlistScope, managedWaitlistStatus } from "@/lib/booking-waitlist-management"
import { formatWaitlistWindows, openWaitlistEntryWhere, validWaitlistEntryId, waitlistGuestCookieName, WAITLIST_MANAGEMENT_PATH } from "@/lib/booking-waitlist"
import { practitionerPublicName, publicBookingPathForPractice } from "@/lib/public-booking-url"
import { AppSurface } from "@/components/ui/app-surface"
import { Button } from "@/components/ui/button"
import { leaveWaitlistAction, returnToWaitlistBookingAction, withdrawWaitlistSmsAction } from "./actions"

const statusLabels = { OPEN: "Active", EXPIRED: "Expired", CANCELLED: "Left waitlist", BOOKED: "Booked" }

const entryQuery = {
  select: {
    id: true, status: true, expiresAt: true, emailNotices: true, smsConsentedAt: true, smsWithdrawnAt: true, requestedPressureLevel: true, primaryServiceVariantId: true,
    requestedCategory: { select: { name: true, parent: { select: { name: true } } } },
    addOnServiceVariantIds: true, preferredStartsAt: true, preferredProviderId: true, providerPreference: true,
    preferredLocationId: true, locationPreference: true, requestWindows: true, requestTimeZone: true,
    practice: { select: { id: true, name: true, slug: true, timezone: true, publicLocationLabel: true,
      primaryBookingSlug: true, publicBookingStateSlug: true, publicBookingSlug: true,
      fixedLocations: { where: { published: true }, select: { id: true, name: true } },
      bookingPolicy: { select: { staffVisibility: true } },
      providerBookingPolicies: { where: { publiclyBookable: true }, select: { providerUserId: true, displayLabel: true } },
      memberships: { where: { role: { in: ["OWNER", "THERAPIST"] } }, select: {
        userId: true, user: { select: { name: true, profile: { select: { therapistName: true } } } },
      } },
    } },
  },
  orderBy: [{ createdAt: "desc" }, { id: "desc" }],
} satisfies Prisma.BookingWaitlistEntryFindManyArgs

/** Keep active entries manageable even when the account has a long history. */
async function loadEntries(scope: Prisma.BookingWaitlistEntryWhereInput | null, entryId: string | undefined, now: Date) {
  if (!scope) return []
  if (entryId) return prisma.bookingWaitlistEntry.findMany({ ...entryQuery, where: scope })
  const active = openWaitlistEntryWhere(now)
  // Read both groups in one snapshot so a concurrent leave cannot duplicate or hide a row.
  const [open, history] = await prisma.$transaction([
    prisma.bookingWaitlistEntry.findMany({ ...entryQuery, where: { AND: [scope, active] } }),
    prisma.bookingWaitlistEntry.findMany({ ...entryQuery, where: { AND: [scope, { NOT: active }] }, take: 50 }),
  ], { isolationLevel: "RepeatableRead" })
  return [...open, ...history]
}

export async function WaitlistEntries({ entryId }: { entryId?: string }) {
  const [session, cookieStore] = await Promise.all([getCurrentRscSession(), cookies()])
  const userId = session?.user?.id ?? null
  const guestToken = validWaitlistEntryId(entryId) ? cookieStore.get(waitlistGuestCookieName(entryId))?.value : undefined
  const scope = managedWaitlistScope({ userId, entryId, guestToken })
  const now = new Date()
  const entries = await loadEntries(scope, entryId, now)
  const variantIds = [...new Set(entries.flatMap((row) => [
    ...(row.primaryServiceVariantId ? [row.primaryServiceVariantId] : []),
    ...row.addOnServiceVariantIds,
  ]))]
  const variants = variantIds.length ? await prisma.serviceVariant.findMany({
    where: { id: { in: variantIds }, serviceType: { practiceId: { in: entries.map((row) => row.practice.id) } } },
    select: { id: true, name: true, serviceType: { select: { name: true } } },
  }) : []
  const variantLabels = new Map(variants.map((variant) => [variant.id, `${variant.serviceType.name} · ${variant.name}`]))
  return (
    <section className="mx-auto grid w-full max-w-3xl gap-4 px-4 py-8 sm:px-6">
      <h1 className="text-2xl font-semibold">Appointment waitlist</h1>
      {!userId && entries.length ? <p className="text-sm text-muted-foreground">Bookmark this page to manage this entry in this browser.</p> : null}
      {entryId && userId ? <Link className="w-fit text-sm text-primary underline" href={WAITLIST_MANAGEMENT_PATH}>My waitlist entries</Link> : null}
      {!entries.length ? <p className="text-sm text-muted-foreground">{entryId
        ? "This waitlist entry is unavailable."
        : userId ? "You have no waitlist entries." : "Open the waitlist link in the browser used to join, or sign in to view entries joined from your account."}</p> : null}
      {entries.map((row) => {
        const status = managedWaitlistStatus(row, now)
        const practice = row.practice
        const bookingPath = publicBookingPathForPractice(practice)
        const windows = formatWaitlistWindows(row.requestWindows, row.requestTimeZone ?? practice.timezone)
        const providerPolicy = practice.providerBookingPolicies.find(({ providerUserId }) => providerUserId === row.preferredProviderId)
        const member = practice.memberships.find(({ userId }) => userId === row.preferredProviderId)
        const providerName = practice.bookingPolicy?.staffVisibility === "PUBLIC_LABELS" && providerPolicy && member
          ? practitionerPublicName(providerPolicy.displayLabel, member.user)
          : null
        const locationName = row.preferredLocationId === practice.id ? practice.publicLocationLabel
          : practice.fixedLocations.find(({ id }) => id === row.preferredLocationId)?.name
        return (
          <AppSurface key={row.id} title={practice.name} description={statusLabels[status]} contentClassName="grid gap-3">
            {row.requestedCategory ? <p>Any service in {row.requestedCategory.parent
              ? `${row.requestedCategory.parent.name} / ${row.requestedCategory.name}` : row.requestedCategory.name}</p>
              : row.primaryServiceVariantId ? <p>{variantLabels.get(row.primaryServiceVariantId) ?? "Requested service"}</p> : null}
            {row.addOnServiceVariantIds.length ? (
              <p className="text-sm">Add-ons {row.addOnServiceVariantIds.map((id) => variantLabels.get(id) ?? "Requested add-on").join(", ")}</p>
            ) : null}
            {windows.length ? (
              <div className="grid gap-1 text-sm">
                <p className="font-medium">Requested windows ({row.requestTimeZone ?? practice.timezone})</p>
                <ul className="list-disc space-y-1 pl-5">{windows.map((window) => <li key={window}>{window}</li>)}</ul>
              </div>
            ) : row.preferredStartsAt ? <p className="text-sm">Preferred start {new Intl.DateTimeFormat(undefined, {
              dateStyle: "medium", timeStyle: "short", timeZone: practice.timezone,
            }).format(row.preferredStartsAt)}</p> : null}
            {row.preferredProviderId ? <p className="text-sm">{row.providerPreference === "REQUIRED" ? "Required" : "Preferred"} provider {providerName || "Selected provider"}</p> : null}
            {row.preferredLocationId ? <p className="text-sm">{row.locationPreference === "REQUIRED" ? "Required" : "Preferred"} location {locationName || "Selected practice location"}</p> : null}
            <p className="text-sm">Pressure preference {row.requestedPressureLevel}</p>
            <p className="text-sm">Opening notices {row.smsConsentedAt && !row.smsWithdrawnAt
              ? row.emailNotices ? "Email and SMS" : "SMS"
              : row.emailNotices ? "Email" : "Off"}</p>
            <div className="flex flex-wrap items-center gap-3">
              {status === "OPEN" ? (
                <form action={leaveWaitlistAction}>
                  <input type="hidden" name="entryId" value={row.id} />
                  <Button type="submit" variant="outline">Leave waitlist</Button>
                </form>
              ) : null}
              {status === "OPEN" && row.smsConsentedAt && !row.smsWithdrawnAt ? (
                <form action={withdrawWaitlistSmsAction}>
                  <input type="hidden" name="entryId" value={row.id} />
                  <Button type="submit" variant="outline">Turn off SMS notices</Button>
                </form>
              ) : null}
              {bookingPath && (!userId && status === "OPEN" ? (
                <form action={returnToWaitlistBookingAction}>
                  <input type="hidden" name="entryId" value={row.id} />
                  <Button type="submit" variant="link" className="h-auto p-0 underline">Back to booking</Button>
                </form>
              ) : <Link className="text-sm text-primary underline" href={bookingPath}>Back to booking</Link>)}
            </div>
          </AppSurface>
        )
      })}
    </section>
  )
}
