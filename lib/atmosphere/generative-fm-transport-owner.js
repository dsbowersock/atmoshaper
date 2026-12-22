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
 * @param {{ transportAdvancing?: boolean, pieceId?: string }} [options]
 */
export function createGenerativeFmScheduleScope(transport, { transportAdvancing = false, pieceId = "" } = {}) {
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
    const previous = Object.fromEntries(methods.map((method) => [method, transport[method]]))
    try {
      for (const method of methods) {
        transport[method] = (callback, ...args) => {
          if (!live) throw new Error("This station schedule has retired.")
          let id = -1
          const startIndex = method === "scheduleRepeat" ? 1 : 0
          if (transportAdvancing && stageStart) {
            args[startIndex] = translateInitialStart(pieceId, method, args[startIndex])
          }
          const scopedCallback = (/** @type {number} */ time) => {
            if (method === "scheduleOnce") ids.delete(id)
            if (live) run(() => callback(time), false)
          }
          const wrappers = Object.fromEntries(methods.map((key) => [key, transport[key]]))
          try {
            Object.assign(transport, base)
            id = base[method].call(transport, scopedCallback, ...args)
          } finally {
            Object.assign(transport, wrappers)
          }
          ids.add(id)
          return id
        }
      }
      return task()
    } finally {
      Object.assign(transport, previous)
    }
  }

  return {
    run,
    clear() {
      live = false
      for (const id of ids) transport.clear(id)
      ids.clear()
    },
  }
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
 * Transport starts retain every original time argument.
 * @param {string} pieceId @param {string} method @param {unknown} start
 */
function translateInitialStart(pieceId, method, start) {
  if (start === undefined) return `+${schedulingLeadSeconds}`
  if (typeof start === "number") {
    if (pieceId === "little-bells" && method === "scheduleRepeat") return `+${schedulingLeadSeconds}`
    if (numericStageOffsets.has(pieceId)) return `+${Math.max(schedulingLeadSeconds, start)}`
  }
  if (typeof start === "string" && start.startsWith("+") && Number(start) < schedulingLeadSeconds) {
    return `+${schedulingLeadSeconds}`
  }
  return start
}
