import type { Prisma, PrismaClient } from "@prisma/client"

/** Retries only rolled-back races on the invitation, consent, or funding claim. */
export async function withSupporterSponsorshipTransaction<T>(
  db: Pick<PrismaClient, "$transaction">, run: (tx: Prisma.TransactionClient) => Promise<T>,
) {
  for (let attempt = 0; ; attempt += 1) {
    try {
      return await db.$transaction(run, { isolationLevel: "Serializable" })
    } catch (error) {
      const code = typeof error === "object" && error && "code" in error ? error.code : undefined
      if (attempt === 2 || (code !== "P2034" && code !== "P2002")) throw error
    }
  }
}
