type FixtureResource = { close(): Promise<unknown> }

/** Close every browser or provider fixture, remove synthetic rows, and retain the original test failure. */
export async function withBrowserFixtureCleanup(
  run: () => Promise<void>,
  resources: () => FixtureResource[],
  removeFixtures: () => Promise<void>,
) {
  const failures: unknown[] = []
  try {
    await run()
  } catch (error) {
    failures.push(error)
  }

  try {
    const closed = await Promise.allSettled(resources().map(async (fixture) => fixture.close()))
    for (const result of closed) {
      if (result.status === "rejected") failures.push(result.reason)
    }
  } catch (error) {
    failures.push(error)
  }
  try {
    await removeFixtures()
  } catch (error) {
    failures.push(error)
  }

  if (failures.length === 1) throw failures[0]
  if (failures.length > 1) throw new AggregateError(failures, "Browser test and fixture failures")
}
