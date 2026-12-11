type Options<State> = {
  initial: State
  spare: State
  copy: (target: State, source: State) => void
  paint: (state: State, deadline: number) => boolean
  show: () => boolean
}

/**
 * Late preparation must leave the visible wave and its signal random stream
 * unchanged. The two slots recycle state without allocating histories in
 * the compositor deadline callback.
 */
export function createConvergencePublishedState<State>({
  initial,
  spare,
  copy,
  paint,
  show,
}: Options<State>) {
  let visible = initial
  let next = spare
  let ready = false

  return {
    prepare(deadline: number) {
      ready = false
      copy(next, visible)
      ready = paint(next, deadline)
      return ready
    },
    publish() {
      if (!ready) return false
      ready = false
      if (!show()) return false
      const previous = visible
      visible = next
      next = previous
      return true
    },
    discard() {
      ready = false
    },
    current() {
      return visible
    },
  }
}
