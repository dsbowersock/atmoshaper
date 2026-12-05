import "server-only"

import { createHash, createHmac, randomUUID, timingSafeEqual } from "node:crypto"
import { getAuthSecret } from "@/lib/auth-env"
import type { PracticeImportKind, readPracticeImportSubmission } from "@/lib/practice-import-input"

const reviewLifetime = 30 * 60_000
const receiptRecoveryLifetime = 24 * 60 * 60_000
const shaPattern = /^[a-zA-Z0-9_-]{43}$/

type Review = {
  userId: string
  practiceId: string
  kind: PracticeImportKind
  input: NonNullable<ReturnType<typeof readPracticeImportSubmission>>
}

/** The digest seals row destinations without exposing workspace record IDs in the review. */
export function importTargetDigest(targets: (string | null)[]) {
  return createHash("sha256").update(JSON.stringify(targets)).digest("base64url")
}

function signReview(secret: string, review: Review, body: string) {
  return createHmac("sha256", secret)
    .update(JSON.stringify(["practice-import-review-v1", review.userId, review.practiceId, review.kind, review.input, body]))
    .digest("base64url")
}

/** Seals the actual reviewed rows for this actor, workspace and import type. */
export function issueImportReview(review: Review, targets: (string | null)[]) {
  const secret = getAuthSecret()
  if (!secret) throw new Error("Practice import review requires an authentication secret.")
  const body = `${randomUUID()}.${Date.now() + reviewLifetime}.${importTargetDigest(targets)}`
  return `${body}.${signReview(secret, review, body)}`
}

export function verifyImportReview(review: Review, token: string) {
  const secret = getAuthSecret()
  if (!secret || typeof token !== "string" || token.length > 150) return null
  const [id, expiresAt, targets, signature, extra] = token.split(".")
  if (extra !== undefined || !/^[a-f0-9-]{36}$/.test(id) || !/^\d{13}$/.test(expiresAt)
    || Date.now() >= Number(expiresAt) + receiptRecoveryLifetime || !shaPattern.test(targets) || !shaPattern.test(signature)) return null
  const expected = signReview(secret, review, `${id}.${expiresAt}.${targets}`)
  if (!timingSafeEqual(Buffer.from(signature), Buffer.from(expected))) return null
  // Expired previews can still recover an existing receipt after access is rechecked.
  return { receiptId: `practice-import-${id}`, targets, expiresAt: Number(expiresAt) }
}
