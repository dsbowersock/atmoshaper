"use server"

import { randomBytes } from "node:crypto"
import { revalidatePath } from "next/cache"
import { cookies } from "next/headers"
import { redirect } from "next/navigation"
import { after } from "next/server"
import { getCurrentSession } from "@/auth"
import { sendWaitlistGuestVerificationEmail } from "@/lib/auth-mail"
import { prisma } from "@/lib/prisma"
import { leaveWaitlistFromMessage } from "@/lib/booking-waitlist-message-leave"
import { dispatchWaitlistCancellationReleases } from "@/lib/booking-waitlist-mail"
import { validWaitlistOpeningId, waitlistOpeningPath } from "@/lib/booking-waitlist-openings"
import { declineWaitlistTimedOffer } from "@/lib/booking-waitlist-timed-offers"
import { leaveManagedWaitlistEntry, managedWaitlistScope, withdrawManagedWaitlistSms } from "@/lib/booking-waitlist-management"
import { openWaitlistEntryWhere, validWaitlistEntryId, waitlistGuestCookieName, waitlistManagementPath, WAITLIST_MANAGEMENT_PATH } from "@/lib/booking-waitlist"
import { waitlistGuestBookingCookie, waitlistGuestOpeningCookieName, waitlistGuestReceiptLifetimeSeconds } from "@/lib/booking-waitlist-guest-proof"
import { issueWaitlistGuestVerification, verifyWaitlistGuestContact } from "@/lib/booking-waitlist-guest-verification"
import { publicBookingPathForPractice } from "@/lib/public-booking-url"

/** Existing guest management cookies can renew proof for their own active entry before booking. */
export async function returnToWaitlistBookingAction(formData: FormData) {
  const entryId = formData.get("entryId")
  if (!validWaitlistEntryId(entryId)) redirect(WAITLIST_MANAGEMENT_PATH)

  const cookieStore = await cookies()
  const guestToken = cookieStore.get(waitlistGuestCookieName(entryId))?.value
  const bookingCookie = guestToken && waitlistGuestBookingCookie(entryId, guestToken)
  const scope = managedWaitlistScope({ entryId, userId: null, guestToken })
  if (!scope || !bookingCookie) redirect(waitlistManagementPath(entryId))

  const entry = await prisma.bookingWaitlistEntry.findFirst({
    where: { AND: [scope, openWaitlistEntryWhere(new Date())] },
    select: { practice: { select: { slug: true, primaryBookingSlug: true, publicBookingStateSlug: true, publicBookingSlug: true } } },
  })
  const bookingPath = entry && publicBookingPathForPractice(entry.practice)
  if (!bookingPath) redirect(waitlistManagementPath(entryId))

  cookieStore.set(bookingCookie)
  redirect(bookingPath)
}

export async function leaveWaitlistAction(form: FormData) {
  const entryId = form.get("entryId")
  if (!validWaitlistEntryId(entryId)) redirect(WAITLIST_MANAGEMENT_PATH)
  const entryPath = waitlistManagementPath(entryId)
  const [session, cookieStore] = await Promise.all([getCurrentSession(), cookies()])
  const changed = await leaveManagedWaitlistEntry(prisma, {
    entryId,
    userId: session?.user?.id ?? null,
    guestToken: cookieStore.get(waitlistGuestCookieName(entryId))?.value,
  })
  if (changed) {
    // The redirect can return to the same page, so invalidate its active status as well.
    revalidatePath(entryPath)
    revalidatePath(WAITLIST_MANAGEMENT_PATH)
    revalidatePath("/calendar/requests")
  }
  redirect(entryPath)
}

/** GET renders confirmation only so a message preview cannot cancel the entry. */
export async function leaveWaitlistFromMessageAction(form: FormData) {
  if (await leaveWaitlistFromMessage(prisma, form.get("token"))) {
    revalidatePath(WAITLIST_MANAGEMENT_PATH, "layout")
    revalidatePath("/calendar/requests")
  }
  redirect("/appointment-waitlist/leave/complete")
}

/** Uses the same account or entry-scoped guest proof as waitlist management. */
export async function withdrawWaitlistSmsAction(form: FormData) {
  const entryId = form.get("entryId")
  if (!validWaitlistEntryId(entryId)) redirect(WAITLIST_MANAGEMENT_PATH)
  const entryPath = waitlistManagementPath(entryId)
  const [session, cookieStore] = await Promise.all([getCurrentSession(), cookies()])
  const changed = await withdrawManagedWaitlistSms(prisma, {
    entryId,
    userId: session?.user?.id ?? null,
    guestToken: cookieStore.get(waitlistGuestCookieName(entryId))?.value,
  })
  if (changed) {
    revalidatePath(entryPath)
    revalidatePath(WAITLIST_MANAGEMENT_PATH)
  }
  redirect(entryPath)
}

/** Decline only the verified recipient's timed offer and queue the next recipient after commit. */
export async function declineWaitlistOpeningAction(form: FormData) {
  const openingId = form.get("openingId")
  if (typeof openingId !== "string" || !validWaitlistOpeningId(openingId)) redirect(WAITLIST_MANAGEMENT_PATH)
  const userId = (await getCurrentSession())?.user?.id ?? null
  const guestBrowserToken = userId ? undefined : (await cookies()).get(waitlistGuestOpeningCookieName(openingId))?.value
  const declined = await declineWaitlistTimedOffer(openingId, { userId, guestBrowserToken })
  if (!declined) redirect(waitlistOpeningPath(openingId))

  after(() => dispatchWaitlistCancellationReleases([declined.releaseId]))
  redirect(userId ? waitlistManagementPath(declined.entryId) : waitlistOpeningPath(openingId))
}

/** Return the same acknowledgement for any submitted notice reference. */
export async function requestWaitlistGuestCodeAction(_previous: string, form: FormData): Promise<string> {
  const openingId = form.get("openingId")
  if (typeof openingId === "string" && validWaitlistOpeningId(openingId) && !(await getCurrentSession())?.user?.id) {
    const browserToken = randomBytes(32).toString("hex")
    const challenge = await issueWaitlistGuestVerification(openingId, browserToken)
    if (challenge) {
      const cookieStore = await cookies()
      cookieStore.set(waitlistGuestOpeningCookieName(openingId), browserToken, {
        httpOnly: true, sameSite: "lax", secure: process.env.NODE_ENV === "production",
        path: waitlistOpeningPath(openingId),
        // Keep proof available to recover a committed receipt after the offer ends.
        expires: new Date(+challenge.offerExpiresAt + waitlistGuestReceiptLifetimeSeconds * 1000),
      })
      after(async () => {
        await sendWaitlistGuestVerificationEmail(challenge.email, challenge.code, challenge.practiceId)
      })
    }
  }
  return "If a guest opening is available, a code will be sent to the email on the entry."
}

/** Redeem a code in the same browser without exposing its authority in a URL. */
export async function verifyWaitlistGuestCodeAction(_previous: string, form: FormData): Promise<string> {
  const openingId = form.get("openingId")
  const code = form.get("code")
  if (typeof openingId === "string" && validWaitlistOpeningId(openingId)
    && typeof code === "string" && !(await getCurrentSession())?.user?.id) {
    const browserToken = (await cookies()).get(waitlistGuestOpeningCookieName(openingId))?.value
    if (await verifyWaitlistGuestContact(openingId, browserToken, code.trim())) redirect(waitlistOpeningPath(openingId))
  }
  return "This code is invalid or has expired. Request a new code if the offer is still available."
}
