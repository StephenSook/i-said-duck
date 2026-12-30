const events = ['pointerdown', 'mousedown', 'touchstart', 'touchmove', 'pointermove', 'mousemove', 'keydown',
  'wheel', 'scroll', 'click', 'focusin', 'focusout', 'input', 'close', 'visibilitychange']

export const changeAt = 8
export const demoDuration = (rounds: number) => (rounds * changeAt + 5) * 1000

/** The same timer waits for quiet, ends the example and leaves a full gap before a repeat. */
export function idlePlayback(target: EventTarget, play: (on: boolean) => void, repeat = false, blocked = () => false, load?: (signal: AbortSignal) => Promise<number>) {
  let playing: AbortController | undefined
  let timer: ReturnType<typeof setTimeout>
  const stop = () => {
    playing?.abort()
    clearTimeout(timer)
    for (const event of events) target.removeEventListener(event, reset, true)
  }
  // Somebody on the start page may be reading. An empty table on the big screen gets its picture sooner.
  const quiet = repeat ? 20_000 : 60_000
  const schedule = (delay = quiet) => {
    clearTimeout(timer)
    timer = setTimeout(() => {
      if (playing) return reset()
      if (blocked()) return
      playing = new AbortController()
      const { signal } = playing
      play(true)
      const end = (duration: number) => {
        if (!signal.aborted) schedule(duration)
      }
      if (load) void load(signal).then(end, () => end(0))
      else end(demoDuration(2))
    }, delay)
  }
  function reset(event?: Event) {
    if (playing) {
      // On touch devices cancel touchstart itself so the tap cannot generate a click.
      if (event?.type === 'pointerdown' && (event as PointerEvent).pointerType === 'touch' && 'ontouchstart' in target) return
      if (event?.cancelable) {
        event.preventDefault()
        event.stopPropagation()
      }
      playing.abort()
      playing = undefined
      play(false)
      if (!repeat) return stop()
    }
    schedule()
  }
  for (const event of events) target.addEventListener(event, reset, { capture: true, passive: false })
  schedule()
  return stop
}
