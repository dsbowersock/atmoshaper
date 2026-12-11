type Callbacks = {
  prepare: (presentationTimeMs: number) => boolean
  present: () => void
}

type Clock = {
  now: () => number
  schedule: (callback: () => void, delayMs: number) => number
  cancel: (id: number) => void
}

const browserClock = {
  now: () => performance.now(),
  schedule: (callback: () => void, delayMs: number) => window.setTimeout(callback, delayMs),
  cancel: (id: number) => window.clearTimeout(id),
}

/**
 * Separates preparation from the absolute presentation deadline. An overrun
 * skips stale work while later frames still use the same elapsed timeline.
 */
export function createConvergenceFrameClock({ prepare, present }: Callbacks, clock: Clock = browserClock) {
  const intervalMs = 30
  let origin: number | undefined
  let dispatch: number | undefined
  let publication: number | undefined

  function queue(lastDeadline: number) {
    if (origin === undefined) return
    const now = clock.now()
    const deadline = Math.max(lastDeadline + intervalMs,
      origin + (Math.floor((now - origin + 1) / intervalMs) + 1) * intervalMs)
    let ready = false
    dispatch = clock.schedule(() => {
      dispatch = undefined
      if (clock.now() <= deadline + intervalMs) ready = prepare(deadline)
    }, 0)
    publication = clock.schedule(() => {
      publication = undefined
      if (ready && clock.now() <= deadline + intervalMs) present()
      queue(deadline)
    }, Math.max(0, deadline - now))
  }

  return {
    start() {
      if (origin !== undefined) return
      origin = clock.now()
      queue(origin)
    },
    stop() {
      origin = undefined
      if (dispatch !== undefined) clock.cancel(dispatch)
      if (publication !== undefined) clock.cancel(publication)
      dispatch = publication = undefined
    },
  }
}
