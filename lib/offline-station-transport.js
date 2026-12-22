/** Own registrations made by a piece's synchronous schedule function and its
 * Transport callbacks. Restore the shared methods immediately; ambient audio
 * and other owners keep their events. Piece deactivation runs outside this
 * scope so the upstream wrapper's final gain-disposal callback can still run.
 * @param {{ pieceId?: string, transportAdvancing?: boolean }} [options]
 */
export function createStationTransportScope(transport, { pieceId = "", transportAdvancing = false } = {}) {
  const events = new Set()
  let stopped = false
  function run(action, initial) {
    if (stopped) return undefined
    const originals = new Map()
    for (const name of ["schedule", "scheduleOnce", "scheduleRepeat"]) {
      const original = transport[name]
      originals.set(name, original)
      transport[name] = function (callback, ...args) {
        // Spring Again starts three implicit one-shots. While the shared
        // Transport is running, its current fractional tick can floor to
        // a tick the clock already dispatched. Use the website’s 50ms lead
        // only for those initial registrations.
        if (initial && pieceId === "spring-again" && transportAdvancing && name === "scheduleOnce" && args[0] === undefined) {
          args[0] = "+0.05"
        }
        const id = original.call(this, (...values) => {
          if (name === "scheduleOnce") events.delete(id)
          return run(() => callback(...values), false)
        }, ...args)
        events.add(id)
        return id
      }
    }
    try { return action() }
    finally { for (const [name, original] of originals) transport[name] = original }
  }
  return {
    run(action) { return run(action, true) },
    stop() {
      stopped = true
      for (const id of events) transport.clear(id)
      events.clear()
    },
  }
}
