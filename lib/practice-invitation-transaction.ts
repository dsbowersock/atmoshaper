import "server-only"

import type { Prisma } from "@prisma/client"
import { prisma } from "@/lib/prisma"

/** Retry only rolled-back serialization and unique-key races. SMTP runs after this commit. */
export async function withPracticeInvitationTransaction<T>(run: (tx: Prisma.TransactionClient) => Promise<T>) {
  for (let attempt = 0; ; attempt += 1) {
    try {
      return await prisma.$transaction(run, { isolationLevel: "Serializable" })
    } catch (error) {
      const code = typeof error === "object" && error && "code" in error ? error.code : undefined
      if (attempt === 2 || (code !== "P2034" && code !== "P2002")) throw error
    }
  }
}
