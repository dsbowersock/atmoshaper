type Closeable = { close(): Promise<unknown> }

/** Release synthetic database rows even if a browser context or capture fails to close. */
export async function cleanUpWaitlistFixtures(
  closeables: readonly (Closeable | undefined)[],
  deleteFixtures: () => Promise<void>,
) {
  const results = await Promise.allSettled(closeables.map(async (fixture) => fixture?.close()))
  const failures = results.filter((result) => result.status === "rejected").map(({ reason }) => reason)
  try {
    await deleteFixtures()
  } catch (error) {
    failures.push(error)
  }
  if (failures.length) throw new AggregateError(failures, "Waitlist fixture cleanup failed.")
}
