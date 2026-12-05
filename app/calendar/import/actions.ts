"use server"

import { Prisma } from "@prisma/client"
import { after } from "next/server"
import { revalidatePath } from "next/cache"
import { dispatchWaitlistCancellationReleases } from "@/lib/booking-waitlist-mail"
import { assertCalendarDatabaseReady } from "@/lib/calendar-readiness"
import { hasGoogleCalendarSyncConfig } from "@/lib/calendar-sync-env"
import { pushCalendarEventToGoogleBestEffort } from "@/lib/calendar-sync-service"
import { lockPractitionerCalendar } from "@/lib/practitioner-calendar-lock"
import { prisma } from "@/lib/prisma"
import { isImportEmail, readPracticeImportSubmission, type PracticeImportKind, type PracticeImportRow } from "@/lib/practice-import-input"
import { PRACTICE_SCHEDULING_ROLES, assertCalendarLocationChange, assertPracticeAccess, currentUserId, lockCalendarOperatorAccess } from "../actions/access"
import { canDeliverImportEmail, deliverImportEmails } from "./import-notice-delivery"
import { revalidateCalendarRoutes } from "../actions/revalidation"
import { AppointmentImportStartedError, lockAppointmentImportSlots } from "./appointment-import"
import { lockImportCatalog, planPracticeImport, writePracticeImport } from "./import-plan"
import { loadImportProviders } from "./schedule-scope"
import { importTargetDigest, issueImportReview, verifyImportReview } from "./review-token"

const importAuditAction = "PRACTICE_RECORDS_IMPORTED"
const reviewAgain = "The import review has changed or expired. Preview the file again."
const googleExportBatchSize = 5

function readNoticeCounts(metadata: Prisma.JsonValue) {
  if (!metadata || Array.isArray(metadata) || typeof metadata !== "object") return null
  const { accountNotices, emailNotices, missedNotices } = metadata
  return typeof accountNotices === "number" && typeof emailNotices === "number" && typeof missedNotices === "number"
    ? { accountNotices, emailNotices, missedNotices }
    : null
}

/** Previews valid, allowlisted rows against this operator's selected workspace without writes. */
export async function previewPracticeImport(practiceId: string, kind: PracticeImportKind, rows: PracticeImportRow[]) {
  const userId = await currentUserId()
  await assertCalendarDatabaseReady()
  await assertPracticeAccess(practiceId, userId, PRACTICE_SCHEDULING_ROLES)
  const input = readPracticeImportSubmission(kind, rows)
  if (!input) return { status: "error", message: "Choose a valid import file." } as const

  if (kind === "appointments" || kind === "schedules") await assertCalendarLocationChange(prisma, practiceId, userId, null)
  const plan = await planPracticeImport(prisma, practiceId, kind, input)
  const token = plan.ready.length
    ? issueImportReview({ userId, practiceId, kind, input: plan.ready }, plan.targets)
    : null
  return { status: "preview", rows: plan.rows, token } as const
}

/** Rechecks the reviewed write set while holding the workspace lock and records an atomic retry receipt. */
export async function applyPracticeImport(practiceId: string, kind: PracticeImportKind, rows: PracticeImportRow[], token: string, sendNotices = false) {
  const userId = await currentUserId()
  await assertCalendarDatabaseReady()
  const input = readPracticeImportSubmission(kind, rows)
  const review = input && verifyImportReview({ userId, practiceId, kind, input }, token)
  if (!input || !review || typeof sendNotices !== "boolean" || (sendNotices && kind !== "appointments")) return { status: "error", message: reviewAgain } as const

  const applied = await prisma.$transaction(async (tx) => {
    const schedulingRows = input.flatMap(({ record }) => record.kind === "schedules" || record.kind === "appointments" ? [{ record }] : [])
    const providerIds = schedulingRows.length
      ? [...(await loadImportProviders(tx, practiceId, schedulingRows)).values()].filter((id) => id !== null)
      : []
    await lockPractitionerCalendar(tx, providerIds)
    await lockCalendarOperatorAccess(tx, practiceId, userId, PRACTICE_SCHEDULING_ROLES)
    if (kind === "appointments" || kind === "schedules") await assertCalendarLocationChange(tx, practiceId, userId, null)
    const receipt = await tx.calendarAuditLog.findFirst({
      where: { id: review.receiptId, practiceId, actorUserId: userId, action: importAuditAction },
      select: { metadata: true },
    })
    if (receipt) return { notices: readNoticeCounts(receipt.metadata) }
    if (review.expiresAt <= Date.now()) return false

    if (kind === "services" || kind === "appointments") await lockImportCatalog(tx, practiceId)
    const matchesReview = (plan: Awaited<ReturnType<typeof planPracticeImport>>) =>
      plan.ready.length === input.length && importTargetDigest(plan.targets) === review.targets
    let plan = await planPracticeImport(tx, practiceId, kind, input)
    if (!matchesReview(plan)) return false
    if (plan.kind === "appointments") {
      if (plan.slots.some(({ therapistId }) => !providerIds.includes(therapistId))) return false
      await lockAppointmentImportSlots(tx, practiceId, plan)
      const clientIds = [...new Set(plan.slots.map(({ client }) => client.id))]
      await tx.$queryRaw(Prisma.sql`
        SELECT id FROM "PracticeClient" WHERE "practiceId" = ${practiceId}
        AND id IN (${Prisma.join(clientIds)}) ORDER BY id FOR NO KEY UPDATE
      `)
      plan = await planPracticeImport(tx, practiceId, kind, input)
      if (!matchesReview(plan)) return false
    }
    if (plan.kind === "schedules" && plan.groups.some(({ therapistId }) => !providerIds.includes(therapistId))) return false
    if (review.expiresAt <= Date.now()) return false
    let notices = null
    if (plan.kind === "appointments" && sendNotices) {
      const accountNotices = plan.slots.filter(({ client }) => client.userId).length
      const emailNotices = plan.slots.filter(({ client }) => !client.userId && isImportEmail(client.email?.trim() ?? "")).length
      notices = { accountNotices, emailNotices, missedNotices: plan.slots.length - accountNotices - emailNotices }
    }
    await tx.calendarAuditLog.create({
      data: {
        id: review.receiptId, practiceId, actorUserId: userId, action: importAuditAction,
        metadata: { kind, count: plan.ready.length, ...notices },
      },
    })
    const effects = await writePracticeImport(tx, practiceId, userId, plan, notices ? review.receiptId : null)
    return { notices, ...effects }
  }, { timeout: 15_000 }).catch((error) => {
    if (error instanceof AppointmentImportStartedError) return false as const
    throw error
  })
  if (!applied) return { status: "error", message: reviewAgain } as const
  const { createdAppointmentEventIds = [], waitlistReleaseIds = [] } = applied
  if (createdAppointmentEventIds.length && hasGoogleCalendarSyncConfig()) {
    // Use the generic outbound path, which checks the event owner's active dedicated connection.
    // Keep provider waits outside the transaction and the response for large imports.
    after(async () => {
      for (let offset = 0; offset < createdAppointmentEventIds.length; offset += googleExportBatchSize) {
        const batch = createdAppointmentEventIds.slice(offset, offset + googleExportBatchSize)
        await Promise.allSettled(batch.map((eventId) => pushCalendarEventToGoogleBestEffort(eventId)))
      }
    })
  }
  if (applied.notices?.emailNotices && canDeliverImportEmail()) {
    after(async () => { await deliverImportEmails(review.receiptId).catch(() => {}) })
  }
  if (waitlistReleaseIds.length) after(() => dispatchWaitlistCancellationReleases(waitlistReleaseIds))
  revalidateCalendarRoutes()
  revalidatePath("/calendar/new/appointment")
  revalidatePath("/calendar/services")
  revalidatePath("/calendar/my-bookings")
  return { status: "applied", count: input.length, notices: applied.notices } as const
}
