const MiB = 1024 * 1024
const NATIVE_SAMPLE_PIPELINES = 2
const NATIVE_PENDING_SAMPLE_BYTES = 16 * MiB
const NATIVE_RETAINED_PCM_BYTES = 16 * MiB

/**
 * Admit a small number of compressed read/decode pipelines, including work
 * retiring after a superseded Play. Exceptional large samples remain playable
 * alone within the media integrity limit. Abort removes queued work promptly,
 * but active work holds its admission until the browser actually settles it.
 */
export function createNativePreparationQueue(maxActive = NATIVE_SAMPLE_PIPELINES, maxBytes = NATIVE_PENDING_SAMPLE_BYTES) {
  const pending = []
  let active = 0
  let activeBytes = 0
  let peakActive = 0
  let peakBytes = 0

  function pump() {
    while (pending.length && active < maxActive) {
      const entry = pending[0]
      if (active && activeBytes + entry.bytes > maxBytes) break
      pending.shift()
      entry.detach()
      active++
      activeBytes += entry.bytes
      peakActive = Math.max(peakActive, active)
      peakBytes = Math.max(peakBytes, activeBytes)
      void execute(entry)
    }
  }

  async function execute(entry) {
    try {
      entry.signal?.throwIfAborted()
      const result = await entry.task()
      entry.signal?.throwIfAborted()
      entry.resolve(result)
    } catch (error) {
      entry.reject(error)
    } finally {
      active--
      activeBytes -= entry.bytes
      pump()
    }
  }

  return {
    /** @template T @param {() => Promise<T>} task @param {number} bytes @param {AbortSignal} [signal] @returns {Promise<T>} */
    run(task, bytes, signal) {
      return new Promise((resolve, reject) => {
        if (signal?.aborted) { reject(signal.reason); return }
        const cancel = () => {
          const index = pending.indexOf(entry)
          if (index < 0) return
          pending.splice(index, 1)
          entry.detach()
          reject(signal.reason)
          pump()
        }
        const entry = { task, bytes, signal, resolve, reject, detach: () => signal?.removeEventListener("abort", cancel) }
        pending.push(entry)
        signal?.addEventListener("abort", cancel, { once: true })
        pump()
      })
    },
    snapshot() { return { active, activeBytes, peakActive, peakBytes, pending: pending.length } },
  }
}

/** Reuse a small amount of exact source PCM within the live service context.
 * Generators may reverse or modify their buffers, so retain a pristine copy
 * and give each playback its own copy. A same-station working set larger than
 * the budget keeps its admitted subset instead of evicting it on every pass.
 * Neither cache admission nor a cache-copy failure can prevent normal decode.
 */
export function createNativeDecodedSampleCache(maxBytes = NATIVE_RETAINED_PCM_BYTES, maxEntries = 64) {
  const entries = new Map()
  let context
  let retainedBytes = 0
  let peakBytes = 0

  function alignContext(raw) {
    if (context === raw) return
    entries.clear()
    retainedBytes = 0
    context = raw
  }

  function copy(raw, buffer) {
    const result = raw.createBuffer(buffer.numberOfChannels, buffer.length, buffer.sampleRate)
    for (let channel = 0; channel < buffer.numberOfChannels; channel++) {
      result.copyToChannel(buffer.getChannelData(channel), channel)
    }
    return result
  }

  function remove(key) {
    retainedBytes -= entries.get(key).bytes
    entries.delete(key)
  }

  return {
    /** @returns {AudioBuffer | undefined} */
    get(raw, key, owner) {
      alignContext(raw)
      const entry = entries.get(key)
      if (!entry) return undefined
      try {
        const result = copy(raw, entry.buffer)
        entry.owner = owner
        return result
      } catch {
        remove(key)
        return undefined
      }
    },
    put(raw, key, owner, buffer) {
      alignContext(raw)
      if (entries.has(key)) return
      const bytes = buffer.length * buffer.numberOfChannels * 4
      if (!(bytes > 0 && bytes <= maxBytes)) return
      for (const [oldKey, entry] of entries) {
        if (retainedBytes + bytes <= maxBytes && entries.size < maxEntries) break
        if (entry.owner !== owner) remove(oldKey)
      }
      if (retainedBytes + bytes > maxBytes || entries.size >= maxEntries) return
      try {
        const pristine = copy(raw, buffer)
        entries.set(key, { owner, bytes, buffer: pristine })
        retainedBytes += bytes
        peakBytes = Math.max(peakBytes, retainedBytes)
      } catch { /* Cache allocation is optional; the decoded playback buffer remains valid. */ }
    },
    clear() { entries.clear(); retainedBytes = 0; context = undefined },
    snapshot() { return { retainedBytes, peakBytes, entries: entries.size, maxBytes } },
  }
}
