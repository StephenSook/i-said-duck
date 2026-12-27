import { useEffect } from 'react'

/** A mouse wheel jumps in fixed steps. A trackpad and a finger already move smoothly, and the browser does that best. */
const steps = (e: WheelEvent) => {
  const old = (e as unknown as { wheelDeltaY?: number }).wheelDeltaY ?? 0
  return !e.ctrlKey && !e.deltaX && Math.abs(old) >= 120 && Math.abs(old) % 120 === 0 && Math.abs(old) !== Math.abs(e.deltaY * 3)
}

/**
 * Softens the steps of a mouse wheel on this page. It leaves everything else alone: the first key, press or touch ends it,
 * and so does anything else that scrolls. While somebody uses a trackpad, not even a listener is in the way.
 */
export function useWheel(on: boolean) {
  useEffect(() => {
    if (!on) return
    let goal = 0
    let last = 0
    let frame = 0
    let held = false
    const stop = () => { cancelAnimationFrame(frame); frame = 0 }
    const move = () => {
      // Something else scrolled the page, so it wins.
      if (Math.abs(scrollY - last) > 2) return stop()
      const next = last + (goal - last) * 0.18
      last = Math.abs(goal - next) < 0.5 ? goal : next
      scrollTo({ top: last, behavior: 'instant' })
      frame = last === goal ? 0 : requestAnimationFrame(move)
    }
    const take = (e: WheelEvent) => {
      if (!steps(e)) { stop(); return let_go() }
      if (e.defaultPrevented || document.querySelector(':modal')) return
      e.preventDefault()
      if (!frame) { goal = last = scrollY }
      goal = Math.max(0, Math.min(document.documentElement.scrollHeight - innerHeight, goal + e.deltaY * (e.deltaMode === 1 ? 32 : 1)))
      if (!frame) frame = requestAnimationFrame(move)
    }
    const look = (e: WheelEvent) => { if (!held && steps(e)) { held = true; addEventListener('wheel', take, { passive: false }) } }
    const let_go = () => { held = false; removeEventListener('wheel', take) }
    const ends = ['keydown', 'pointerdown', 'touchstart', 'focusin'] as const
    addEventListener('wheel', look, { passive: true })
    ends.forEach((name) => addEventListener(name, stop, { passive: true, capture: true }))
    return () => {
      stop(); let_go(); removeEventListener('wheel', look)
      ends.forEach((name) => removeEventListener(name, stop, { capture: true }))
    }
  }, [on])
}
