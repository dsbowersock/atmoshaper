"use server"

import { revalidatePath } from "next/cache"
import { cookies } from "next/headers"
import { redirect } from "next/navigation"
import { getCurrentSession } from "@/auth"
import { prisma } from "@/lib/prisma"
import { leaveManagedWaitlistEntry } from "@/lib/booking-waitlist-management"
import { validWaitlistEntryId, waitlistGuestCookieName, waitlistManagementPath, WAITLIST_MANAGEMENT_PATH } from "@/lib/booking-waitlist"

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
