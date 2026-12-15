export type ConvergencePoint = { x: number; y: number; z: number }
export type ConvergenceSignal = {
  laneIndex: number
  speed: number
  progress: number
  history: ConvergencePoint[]
  color: string
}

export type ConvergenceScene = {
  phase: number
  slot: number
  seed: number
  signals: ConvergenceSignal[]
}

type FrameOptions = {
  frameDurationMs: number
  progressScale: number
  pathPoint: (progress: number, laneIndex: number, phase: number) => ConvergencePoint
  advanceSignals: (scene: ConvergenceScene, phase: number, stepScale: number) => void
}

/** Use the same floating-point boundary when advancing and restarting a scene. */
export function convergenceFrameSlot(timeMs: number, frameDurationMs: number) {
  return Math.floor((timeMs + 1e-7) / frameDurationMs)
}

/** Copy only mutable values. Published path points are immutable. */
export function copyConvergenceScene(target: ConvergenceScene, source: ConvergenceScene) {
  target.phase = source.phase
  target.slot = source.slot
  target.seed = source.seed
  for (let index = 0; index < source.signals.length; index++) {
    const stored = source.signals[index]
    const working = target.signals[index]
    working.laneIndex = stored.laneIndex
    working.progress = stored.progress
    working.color = stored.color
    working.history.length = 0
    working.history.push(...stored.history)
  }
}

/**
 * Keep the original 30 Hz simulation while allowing the compositor to
 * present an interpolated image at a 30 ms deadline on the measured device.
 */
export function createConvergenceTimeline({
  frameDurationMs,
  progressScale,
  pathPoint,
  advanceSignals,
}: FrameOptions) {
  const nominalScale = frameDurationMs / 16.67

  function interpolate(point: ConvergencePoint, next: ConvergencePoint, fraction: number) {
    return {
      x: point.x + (next.x - point.x) * fraction,
      y: point.y + (next.y - point.y) * fraction,
      z: point.z + (next.z - point.z) * fraction,
    }
  }

  return (scene: ConvergenceScene, timeMs: number) => {
    const slot = Math.max(scene.slot, convergenceFrameSlot(timeMs, frameDurationMs))
    const due = slot - scene.slot
    const logicalTimeMs = slot * frameDurationMs

    if (due > 30) {
      // An interrupted Clock window keeps work bounded at the next painted frame.
      advanceSignals(scene, timeMs / 1000, 2)
      scene.slot = slot
      scene.phase = timeMs / 1000
      return scene.signals
    }
    for (let next = scene.slot + 1; next <= slot; next++) {
      advanceSignals(scene, next * frameDurationMs / 1000, nominalScale)
    }
    scene.slot = slot
    scene.phase = timeMs / 1000

    const fraction = Math.max(0, (timeMs - logicalTimeMs) / frameDurationMs)
    if (fraction < 1e-8) return scene.signals
    return scene.signals.map(signal => {
      const progress = signal.progress + signal.speed * progressScale * nominalScale * fraction
      if (progress > 1) return signal
      const head = pathPoint(progress, signal.laneIndex, scene.phase)
      const history = signal.history.map((point, index) => {
        const next = signal.history[index + 1]
        return next ? interpolate(point, next, fraction) : head
      })
      return { ...signal, history }
    })
  }
}
