import { expect, type Locator } from "@playwright/test"
import type { Prisma } from "@prisma/client"
import { prisma } from "../../lib/prisma"

/** Hold a fixture's shared write until every browser claim reaches the database.
 * Count transitive waiters when an earlier application lock serializes arrival at the held row.
 */
export async function submitOverlappingClaims(
  buttons: readonly Locator[],
  lock: (transaction: Prisma.TransactionClient) => Promise<number>,
) {
  await Promise.all(buttons.map((button) => expect(button).toBeEnabled()))

  let submissions: Promise<PromiseSettledResult<void>[]> = Promise.resolve([])
  try {
    await prisma.$transaction(async (transaction) => {
      const lockerPid = await lock(transaction)

      submissions = Promise.allSettled(buttons.map((button) => button.click()))
      await expect.poll(async () => {
        const [observed] = await prisma.$queryRaw<{ count: number }[]>`
          WITH RECURSIVE waiters(pid) AS (
            SELECT ${lockerPid}::int
            UNION
            SELECT activity.pid FROM pg_stat_activity activity
            JOIN waiters ON waiters.pid = ANY(pg_blocking_pids(activity.pid))
            WHERE activity.datname = current_database()
          )
          SELECT (count(*) - 1)::int AS count FROM waiters
        `
        return observed.count
      }, { timeout: 3_500, intervals: [50, 100, 200] }).toBe(buttons.length)
    }, { timeout: 8_000 })
  } catch (error) {
    await submissions
    throw error
  }

  for (const result of await submissions) if (result.status === "rejected") throw result.reason
}

/** Use the practitioner revision written by the synthetic cancellation as the waitlist barrier. */
export async function submitOverlappingWaitlistClaims(providerId: string, buttons: readonly Locator[]) {
  await submitOverlappingClaims(buttons, async (transaction) => {
    const [locker] = await transaction.$queryRaw<{ pid: number }[]>`
      SELECT pg_backend_pid() AS pid FROM "PractitionerCalendarRevision"
      WHERE "userId" = ${providerId} FOR UPDATE
    `
    if (!locker) throw new Error("Expected a practitioner revision from the fixture's cancellation.")
    return locker.pid
  })
}
