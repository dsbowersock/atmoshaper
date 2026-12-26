// @ts-check

/** @typedef {(callback: (time: number) => void, ...args: any[]) => number} ScheduleMethod */
/** @typedef {{ scheduleOnce: ScheduleMethod, scheduleRepeat: ScheduleMethod, clear: (id: number) => unknown }} Transport */

const methods = /** @type {const} */ (["scheduleOnce", "scheduleRepeat"])

/** @type {WeakMap<Transport, Record<string, ScheduleMethod>>} */
const originalMethods = new WeakMap()

/**
 * The pinned station packages use only the synchronous Tone.Transport
 * scheduleOnce/scheduleRepeat API, including recursively scheduled callbacks.
 * Capture those real event IDs in a per-stage scope. Temporarily restore the
 * original methods while Tone schedules its own internal repeat events so the
 * repeat's own clear/dispose contract remains responsible for those IDs.
 * @param {Transport} transport
 * @param {{ transportAdvancing?: boolean, transportStopped?: boolean, pieceId?: string }} [options]
 */
export function createGenerativeFmScheduleScope(transport, { transportAdvancing = false, transportStopped = false, pieceId = "" } = {}) {
  let originals = originalMethods.get(transport)
  if (!originals) {
    originals = Object.fromEntries(methods.map((method) => [method, transport[method]]))
    originalMethods.set(transport, originals)
  }
  const base = originals
  /** @type {Set<number>} */
  const ids = new Set()
  let live = true

  /** @template T @param {() => T} task @param {boolean} [stageStart] @returns {T} */
  function run(task, stageStart = true) {
    /** @type {Record<string, ScheduleMethod>} */
    const scoped = {}
    for (const method of methods) {
      scoped[method] = (callback, ...args) => {
        if (!live) throw new Error("This station schedule has retired.")
        let id = -1
        const startIndex = method === "scheduleRepeat" ? 1 : 0
        if (stageStart) args[startIndex] = translateInitialStart(pieceId, method, args[startIndex], transportAdvancing, transportStopped)
        const scopedCallback = (/** @type {number} */ time) => {
          if (method === "scheduleOnce") ids.delete(id)
          if (live) run(() => callback(time), false)
        }
        const restoreWrappers = installMethods(transport, base)
        try {
          id = base[method].call(transport, scopedCallback, ...args)
        } finally {
          restoreWrappers()
        }
        ids.add(id)
        return id
      }
    }
    const restore = installMethods(transport, scoped)
    try {
      return task()
    } finally {
      restore()
    }
  }

  return {
    run,
    clear() {
      live = false
      let firstError
      for (const id of ids) {
        try { transport.clear(id) } catch (error) { firstError ??= error }
      }
      ids.clear()
      if (firstError) throw firstError
    },
  }
}

/**
 * Restore the exact original own-property descriptors. Tone's inherited
 * methods must remain inherited once a scoped synchronous call completes.
 * @param {Transport} transport @param {Record<string, ScheduleMethod>} replacements
 */
function installMethods(transport, replacements) {
  const restore = methods.map(method => installMethod(transport, method, replacements[method]))
  return () => restore.forEach(step => step())
}

/** @param {Transport} transport @param {"scheduleOnce" | "scheduleRepeat"} method @param {ScheduleMethod} replacement */
function installMethod(transport, method, replacement) {
  const previous = Object.getOwnPropertyDescriptor(transport, method)
  Object.defineProperty(transport, method, { configurable: true, writable: true, value: replacement })
  return () => {
    if (previous) Object.defineProperty(transport, method, previous)
    else Reflect.deleteProperty(transport, method)
  }
}

/** Execute the pinned stage-end disposal with its own cleanup clock. The
 * vendor's gain disposal must survive the final musical Transport stop.
 * @param {Transport} transport @param {ScheduleMethod} scheduleCleanup @param {() => unknown} endStage
 */
export function runGenerativeFmEndStage(transport, scheduleCleanup, endStage) {
  const restore = installMethod(transport, "scheduleOnce", scheduleCleanup)
  try { endStage() }
  finally { restore() }
}

const numericStageOffsets = new Set(["apoapsis", "observable-streams", "lemniscate", "townsend"])
const schedulingLeadSeconds = 0.05

/**
 * In the pinned modules these four pieces supply numeric stage-local start
 * offsets. Little Bells instead supplies Tone.now(), which is an audio-clock
 * absolute value and means an immediate repeat. An advancing Transport must
 * use the candidate's own stage position for those starts. A 50ms lead for
 * an immediate initial event prevents an already processed tick from skipping
 * a whole repeat interval. Recursive callbacks and nonadvancing initial
 * Transport starts retain the original arguments unless the score starts at
 * the reset timeline origin. Little Bells supplies audio-clock time; Spring
 * Again supplies implicit one-shots, A Viable System supplies three implicit
 * repeats and Stratospheric supplies a relative zero for the first event in
 * each sample group. In a stopped Transport, these initial starts can
 * inherit a fractional residue that floors to unreachable tick -1 in Tone.
 * @param {string} pieceId @param {string} method @param {unknown} start @param {boolean} transportAdvancing @param {boolean} transportStopped
 */
function translateInitialStart(pieceId, method, start, transportAdvancing, transportStopped) {
  if (pieceId === "little-bells" && method === "scheduleRepeat" && typeof start === "number") {
    return transportAdvancing ? `+${schedulingLeadSeconds}` : 0
  }
  if (transportStopped && !transportAdvancing) {
    if (method === "scheduleRepeat" && pieceId === "a-viable-system" && start === undefined) return 0
    if (method === "scheduleOnce" &&
        ((pieceId === "spring-again" && start === undefined) ||
         (pieceId === "stratospheric" && start === "+0"))) return 0
  }
  if (!transportAdvancing) return start
  if (start === undefined) return `+${schedulingLeadSeconds}`
  if (typeof start === "number") {
    if (numericStageOffsets.has(pieceId)) return `+${Math.max(schedulingLeadSeconds, start)}`
  }
  if (typeof start === "string" && start.startsWith("+") && Number(start) < schedulingLeadSeconds) {
    return `+${schedulingLeadSeconds}`
  }
  return start
}

/**
 * Own only the Transport clock this runtime actually starts. Other station
 * and mixer schedules in the same context share these leases. An already
 * advancing foreign Transport stays advancing when our final lease retires.
 */
export function createGenerativeFmTransportOwner() {
  /** @type {WeakMap<object, { scopes: Set<{clear: () => void}>, stopOwnedClock?: () => unknown }>} */
  const contexts = new WeakMap()
  return {
    /**
     * @param {object & {state: string}} transport
     * @param {{ clear: () => void }} scope
     * @param {{ start: () => unknown, stop: () => unknown }} operations
     */
    acquire(transport, scope, { start, stop }) {
      let entry = contexts.get(transport)
      if (!entry) {
        entry = { scopes: new Set() }
        contexts.set(transport, entry)
      }
      entry.scopes.add(scope)
      try {
        if (transport.state !== "started") {
          start()
          entry.stopOwnedClock = stop
        }
      } catch (error) {
        entry.scopes.delete(scope)
        if (!entry.scopes.size) {
          contexts.delete(transport)
          if (transport.state === "started") {
            try { stop() } catch { /* preserve the original startup failure */ }
          }
        }
        throw error
      }
    },
    /** @param {object} transport @param {{ clear: () => void }} scope */
    release(transport, scope) {
      try { scope.clear() }
      finally {
        const entry = contexts.get(transport)
        if (entry?.scopes.delete(scope) && !entry.scopes.size) {
          contexts.delete(transport)
          entry.stopOwnedClock?.()
        }
      }
    },
  }
}

/** One lease registry for all live musical stations and mixer foundations. */
export const generativeFmTransportOwner = createGenerativeFmTransportOwner()
