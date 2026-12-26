import { Gain } from "tone/build/esm/core/context/Gain"
import { Meter } from "tone/build/esm/component/analysis/Meter"
import type { InputNode } from "tone/build/esm/core/context/ToneAudioNode"

let nextQaGraphId = 1
const SIGNAL_RMS = 0.0001
const SIGNAL_WAIT_MS = 120_000
export const STATION_FADE_SECONDS = 1.2

/** Preserve the established -60 to -12 dB music volume curve with true mute. */
function musicGain(volume: number) {
  const value = Math.min(1, Math.max(0, Number.isFinite(volume) ? volume : 0.75))
  return value === 0 ? 0 : 10 ** ((-60 + value * 48) / 20)
}

/**
 * Independent user volume and transition gain avoid competing automation.
 * A pending candidate can be scheduled with a completely muted output, then
 * independently checked for source signal before the incumbent fades out.
 */
export function createStationOutput(stationId: string, volume: number, destination?: InputNode) {
  const source = new Gain(1)
  const user = new Gain(musicGain(volume))
  const output = new Gain(0)
  source.connect(user)
  user.connect(output)
  if (destination) output.connect(destination)
  else output.toDestination()
  let disposed = false

  const qaRequest = process.env.NEXT_PUBLIC_ATMOSHAPER_BROWSER_QA === "1"
    && ["localhost", "127.0.0.1", "[::1]"].includes(window.location.hostname)
    && Reflect.get(window, "__massagelabStationOutputQa")?.enabled === true
  const graphId = qaRequest ? nextQaGraphId++ : null
  if (qaRequest) {
    window.dispatchEvent(new CustomEvent("massagelab:atmosphere-station-output", {
      detail: { graphId, stationId, route: destination ? "mixer-station" : "direct-station", source: source.output, output: output.output },
    }))
  }

  const report = (phase: string, detail: Record<string, unknown> = {}) => {
    if (qaRequest) {
      window.dispatchEvent(new CustomEvent("massagelab:atmosphere-handoff", {
        detail: { graphId, stationId, phase, ...detail, audioTime: output.context.rawContext.currentTime },
      }))
    }
  }

  return {
    source,
    output,
    report,
    setVolume(nextVolume: number, seconds = 0.08) {
      if (disposed) return
      user.gain.rampTo(musicGain(nextVolume), seconds, user.context.immediate())
      report("volume", { volume: nextVolume, seconds })
    },
    fadeTo(value: number, seconds: number) {
      if (disposed) return
      output.gain.rampTo(value, seconds, output.context.immediate())
      report("fade", { gain: value, seconds })
    },
    /** The local pre-gain meter sees only this candidate's source, even on mute. */
    async waitForSignal(signal: AbortSignal) {
      signal.throwIfAborted()
      const meter = new Meter({ normalRange: true, smoothing: 0, channelCount: 2 })
      source.connect(meter)
      try {
        await new Promise<void>((resolve, reject) => {
          const startedAt = performance.now()
          let timer: number | undefined
          const finish = (error?: unknown) => {
            if (timer !== undefined) window.clearTimeout(timer)
            signal.removeEventListener("abort", abort)
            if (error) reject(error)
            else resolve()
          }
          const abort = () => finish(signal.reason)
          const read = () => {
            try {
              const value = meter.getValue()
              const rms = Math.max(...(Array.isArray(value) ? value : [value]))
              if (rms >= SIGNAL_RMS) {
                report("source-signal", { rms })
                finish()
              } else if (performance.now() - startedAt >= SIGNAL_WAIT_MS) {
                finish(new Error("No output was observed from the prepared station. Try again."))
              } else {
                timer = window.setTimeout(read, 20)
              }
            } catch (error) {
              finish(error)
            }
          }
          signal.addEventListener("abort", abort, { once: true })
          read()
        })
      } finally {
        source.disconnect(meter)
        meter.dispose()
      }
    },
    dispose() {
      if (disposed) return
      disposed = true
      report("disposed")
      source.dispose()
      user.dispose()
      output.dispose()
    },
  }
}

/** Keep a single retirement promise aligned with the latest gain ramp. */
export function waitForStationFade(seconds: number) {
  let timer: number | undefined
  let finish: () => void = () => undefined
  const promise = new Promise<void>((resolve) => { finish = resolve })

  function schedule(duration: number) {
    timer = window.setTimeout(() => {
      timer = undefined
      finish()
    }, Math.ceil(duration * 1000 + 20))
  }
  schedule(seconds)

  return {
    promise,
    reschedule(duration: number) {
      if (timer === undefined) return
      window.clearTimeout(timer)
      schedule(duration)
    },
  }
}
