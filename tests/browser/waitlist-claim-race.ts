import { expect, type Locator } from "@playwright/test"
import { prisma } from "../../lib/prisma"

/** Hold the shared practitioner write until both browser claims reach the database.
 * One claim can wait behind the other on an earlier lock, so count transitive waiters.
 */
export async function submitOverlappingWaitlistClaims(providerId: string, buttons: readonly Locator[]) {
  await Promise.all(buttons.map((button) => expect(button).toBeEnabled()))

  let submissions: Promise<PromiseSettledResult<void>[]> = Promise.resolve([])
  try {
    await prisma.$transaction(async (transaction) => {
      const [locker] = await transaction.$queryRaw<{ pid: number }[]>`
        SELECT pg_backend_pid() AS pid FROM "PractitionerCalendarRevision"
        WHERE "userId" = ${providerId} FOR UPDATE
      `
      if (!locker) throw new Error("Expected a practitioner revision from the fixture's cancellation.")

      submissions = Promise.allSettled(buttons.map((button) => button.click()))
      await expect.poll(async () => {
        const [observed] = await prisma.$queryRaw<{ count: number }[]>`
          WITH RECURSIVE waiters(pid) AS (
            SELECT ${locker.pid}::int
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
