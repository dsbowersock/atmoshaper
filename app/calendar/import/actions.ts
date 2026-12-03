"use server"

import { revalidatePath } from "next/cache"
import { assertCalendarDatabaseReady } from "@/lib/calendar-readiness"
import { prisma } from "@/lib/prisma"
import { readPracticeImportSubmission, type PracticeImportKind, type PracticeImportRow } from "@/lib/practice-import-input"
import { PRACTICE_SCHEDULING_ROLES, assertPracticeAccess, currentUserId, lockCalendarOperatorAccess } from "../actions/access"
import { lockImportCatalog, planPracticeImport, writePracticeImport } from "./import-plan"
import { importTargetDigest, issueImportReview, verifyImportReview } from "./review-token"

const importAuditAction = "PRACTICE_RECORDS_IMPORTED"
const reviewAgain = "The import review has changed or expired. Preview the file again."

/** Previews valid, allowlisted rows against this operator's selected workspace without writes. */
export async function previewPracticeImport(practiceId: string, kind: PracticeImportKind, rows: PracticeImportRow[]) {
  const userId = await currentUserId()
  await assertCalendarDatabaseReady()
  await assertPracticeAccess(practiceId, userId, PRACTICE_SCHEDULING_ROLES)
  const input = readPracticeImportSubmission(kind, rows)
  if (!input) return { status: "error", message: "Choose a valid import file." } as const

  const plan = await planPracticeImport(prisma, practiceId, kind, input)
  const token = plan.ready.length
    ? issueImportReview({ userId, practiceId, kind, input: plan.ready }, plan.targets)
    : null
  return { status: "preview", rows: plan.rows, token } as const
}

/** Rechecks the reviewed write set while holding the workspace lock and records an atomic retry receipt. */
export async function applyPracticeImport(practiceId: string, kind: PracticeImportKind, rows: PracticeImportRow[], token: string) {
  const userId = await currentUserId()
  await assertCalendarDatabaseReady()
  const input = readPracticeImportSubmission(kind, rows)
  const review = input && verifyImportReview({ userId, practiceId, kind, input }, token)
  if (!input || !review) return { status: "error", message: reviewAgain } as const

  const applied = await prisma.$transaction(async (tx) => {
    await lockCalendarOperatorAccess(tx, practiceId, userId, PRACTICE_SCHEDULING_ROLES)
    const receipt = await tx.calendarAuditLog.findFirst({
      where: { id: review.receiptId, practiceId, actorUserId: userId, action: importAuditAction },
      select: { id: true },
    })
    if (receipt) return true

    if (kind === "services") await lockImportCatalog(tx, practiceId)
    const plan = await planPracticeImport(tx, practiceId, kind, input)
    if (plan.ready.length !== input.length || importTargetDigest(plan.targets) !== review.targets) return false
    await writePracticeImport(tx, practiceId, plan)
    await tx.calendarAuditLog.create({
      data: { id: review.receiptId, practiceId, actorUserId: userId, action: importAuditAction, metadata: { kind, count: plan.ready.length } },
    })
    return true
  })
  if (!applied) return { status: "error", message: reviewAgain } as const
  revalidatePath("/calendar")
  revalidatePath("/calendar/new/appointment")
  revalidatePath("/calendar/services")
  return { status: "applied", count: input.length } as const
}
