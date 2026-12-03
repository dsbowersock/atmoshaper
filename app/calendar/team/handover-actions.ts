"use server"

import { revalidatePath } from "next/cache"
import { redirect } from "next/navigation"
import { getCurrentSession } from "@/auth"
import { isCalendarDatabaseReady } from "@/lib/calendar-readiness"
import { managePracticeHandover } from "@/lib/practice-handover"
import { prisma } from "@/lib/prisma"
import { withSupporterSponsorshipTransaction } from "@/lib/supporter-sponsorship/transaction"
import { fieldString } from "../actions/access"
import { revalidateCalendarRoutes } from "../actions/revalidation"

/** The submitted grant scope is used only when offering. Acceptance reads the persisted scope. */
export async function updatePracticeHandoverAction(form: FormData) {
  const session = await getCurrentSession()
  if (!session?.user?.id) redirect("/login")
  const actorId = session.user.id
  const practiceId = fieldString(form, "practiceId")
  const operation = fieldString(form, "operation")
  const scope = fieldString(form, "scope")
  const successorId = fieldString(form, "successorId")
  const offerId = fieldString(form, "offerId")
  let status = "unavailable"
  if (session.user.emailVerified && practiceId && await isCalendarDatabaseReady()) {
    const input = { practiceId, actorId }
    if (operation === "offer" && successorId && (scope === "ADMINISTRATION" || scope === "BILLING" || scope === "BOTH")) {
      status = await withSupporterSponsorshipTransaction(prisma, (tx) => managePracticeHandover(tx, { ...input, operation, successorId, scope }))
    } else if ((operation === "accept" || operation === "revoke") && offerId) {
      status = await withSupporterSponsorshipTransaction(prisma, (tx) => managePracticeHandover(tx, { ...input, operation, offerId }))
    }
  }
  revalidateCalendarRoutes()
  revalidatePath("/calendar/team")
  revalidatePath("/calendar/sponsorship")
  redirect(`/calendar/team?practice=${encodeURIComponent(practiceId)}&handover=${status}`)
}
