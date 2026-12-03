"use server"

import { revalidatePath } from "next/cache"
import { cookies } from "next/headers"
import { redirect } from "next/navigation"
import { getCurrentSession } from "@/auth"
import { prisma } from "@/lib/prisma"
import { leaveManagedWaitlistEntry, managedWaitlistScope } from "@/lib/booking-waitlist-management"
import { openWaitlistEntryWhere, validWaitlistEntryId, waitlistGuestCookieName, waitlistManagementPath, WAITLIST_MANAGEMENT_PATH } from "@/lib/booking-waitlist"
import { waitlistGuestBookingCookie } from "@/lib/booking-waitlist-guest-proof"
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
    select: { practice: { select: { slug: true, publicBookingStateSlug: true, publicBookingSlug: true } } },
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
