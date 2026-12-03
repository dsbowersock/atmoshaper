import "server-only"

import type { Prisma } from "@prisma/client"

export type ImportReviewRow = { line: number; status: "ready" | "duplicate" | "invalid" | "conflict"; message: string }

/** Only practitioner memberships in the selected workspace can resolve provider accounts. */
export async function loadImportProviders(
  db: Prisma.TransactionClient, practiceId: string, input: { record: { providerEmail: string } }[],
) {
  const emails = [...new Set(input.map(({ record }) => record.providerEmail))]
  const members = emails.length ? await db.practiceMembership.findMany({
    where: { practiceId, role: { in: ["OWNER", "THERAPIST"] }, user: { email: { in: emails, mode: "insensitive" } } },
    select: { userId: true, user: { select: { email: true } } },
  }) : []
  const matches = new Map<string, string | null>()
  for (const member of members) {
    const email = member.user.email?.trim().toLowerCase()
    if (email) matches.set(email, matches.has(email) ? null : member.userId)
  }
  return matches
}
