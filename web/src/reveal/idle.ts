const events = ['pointerdown', 'mousedown', 'touchstart', 'touchmove', 'pointermove', 'mousemove', 'keydown',
  'wheel', 'scroll', 'click', 'focusin', 'focusout', 'input', 'close', 'visibilitychange']

/** The same timer waits for quiet, ends the example and leaves a full gap before a repeat. */
export function idlePlayback(target: EventTarget, play: (on: boolean) => void, repeat = false, blocked = () => false) {
  let playing = false
  let timer: ReturnType<typeof setTimeout>
  const stop = () => {
    clearTimeout(timer)
    for (const event of events) target.removeEventListener(event, reset, true)
  }
  const schedule = () => {
    clearTimeout(timer)
    timer = setTimeout(() => {
      if (playing) return reset()
      if (blocked()) return
      playing = true
      play(true)
      schedule()
    }, playing ? 16_000 : 20_000)
  }
  function reset(event?: Event) {
    if (playing) {
      // On touch devices cancel touchstart itself so the tap cannot generate a click.
      if (event?.type === 'pointerdown' && (event as PointerEvent).pointerType === 'touch' && 'ontouchstart' in target) return
      if (event?.cancelable) {
        event.preventDefault()
        event.stopPropagation()
      }
      playing = false
      play(false)
      if (!repeat) return stop()
    }
    schedule()
  }
  for (const event of events) target.addEventListener(event, reset, { capture: true, passive: false })
  schedule()
  return stop
}
