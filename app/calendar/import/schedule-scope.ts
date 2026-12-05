import "server-only"

import { Prisma } from "@prisma/client"

export type ImportReviewRow = { line: number; status: "ready" | "duplicate" | "invalid" | "conflict"; message: string }

/** Only practitioner memberships in the selected workspace can resolve provider accounts. */
export async function loadImportProviders(
  db: Prisma.TransactionClient, practiceId: string, input: { record: { providerEmail: string } }[],
) {
  const emails = [...new Set(input.map(({ record }) => record.providerEmail))]
  // Use the same stored-email expression as User_normalized_email_key.
  const members = emails.length ? await db.$queryRaw<Array<{ userId: string; email: string }>>`
    SELECT membership."userId", lower(btrim(account."email")) AS email
    FROM "PracticeMembership" membership
    JOIN "User" account ON account.id = membership."userId"
    WHERE membership."practiceId" = ${practiceId}
      AND membership.role IN ('OWNER', 'THERAPIST')
      AND lower(btrim(account."email")) IN (${Prisma.join(emails)})
  ` : []
  const matches = new Map<string, string | null>()
  for (const member of members) {
    matches.set(member.email, matches.has(member.email) ? null : member.userId)
  }
  return matches
}
