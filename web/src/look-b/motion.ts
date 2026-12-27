import { useGSAP } from '@gsap/react'
import gsap from 'gsap'
import { useSyncExternalStore, type RefObject } from 'react'

gsap.registerPlugin(useGSAP)
export { gsap, useGSAP }

/** Motion starts only when the device allows it. Everything is already in its final place without it. */
export const MOVES = '(prefers-reduced-motion: no-preference)'

// One switch for every loop on the page. It is remembered for this visit.
const KEY = 'look-b-paused'
const tell = new Set<() => void>()
const read = () => { try { return sessionStorage.getItem(KEY) === 'yes' } catch { return false } }
let paused = read()
export const setPaused = (next: boolean) => {
  paused = next
  try { sessionStorage.setItem(KEY, next ? 'yes' : 'no') } catch { /* private window: it still works until the page closes */ }
  tell.forEach((f) => f())
}
export const usePaused = () => useSyncExternalStore((f) => { tell.add(f); return () => tell.delete(f) }, () => paused)

/** True the first time it is asked in a visit. */
export function firstTime(key: string): boolean {
  try {
    if (sessionStorage.getItem(key)) return false
    sessionStorage.setItem(key, 'yes')
  } catch { /* no storage: play it */ }
  return true
}

/** Small loops: blinks, a slow turn of the head, loose wires. They run only on screen and stop with the one button. */
export function useIdle(scope: RefObject<HTMLElement | null>, off: boolean) {
  useGSAP(() => {
    const mm = gsap.matchMedia()
    mm.add(MOVES, () => {
      const box = scope.current
      if (!box || off) return
      const loops: gsap.core.Animation[] = []
      box.querySelectorAll('[data-part="face"]').forEach((face, i) => {
        loops.push(gsap.timeline({ repeat: -1, repeatDelay: 4 + ((i * 7) % 5) * 0.8, delay: 2 + ((i * 5) % 7) * 0.7 })
          .to(face.querySelectorAll('[data-part="eye"]'), { scaleY: 0.08, transformOrigin: '50% 60%', duration: 0.08, ease: 'power2.in' })
          .to(face.querySelectorAll('[data-part="eye"]'), { scaleY: 1, duration: 0.14, ease: 'power2.out' }))
      })
      box.querySelectorAll('[data-sway]').forEach((part, i) => {
        loops.push(gsap.to(part, { rotation: `+=${i % 2 ? -3 : 3}`, svgOrigin: '0 0', duration: 2.6 + (i % 5) * 0.35, ease: 'sine.inOut', yoyo: true, repeat: -1, delay: 1.6 }))
      })
      const seen = new IntersectionObserver(([entry]) => loops.forEach((l) => l.paused(!entry!.isIntersecting)))
      seen.observe(box)
      return () => seen.disconnect()
    })
  }, { scope, dependencies: [off], revertOnUpdate: true })
}
