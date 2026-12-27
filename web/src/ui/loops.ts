// One switch for every small loop: blinks and loose wires. It is remembered for this visit.
import { useSyncExternalStore } from 'react'

const KEY = 'duck-loops-paused'
const tell = new Set<() => void>()
const read = () => { try { return sessionStorage.getItem(KEY) === 'yes' } catch { return false } }
let paused = read()
export const setPaused = (next: boolean) => {
  paused = next
  try { sessionStorage.setItem(KEY, next ? 'yes' : 'no') } catch { /* private window: it still works until the page closes */ }
  tell.forEach((f) => f())
}
export const usePaused = () => useSyncExternalStore((f) => { tell.add(f); return () => tell.delete(f) }, () => paused)

/** A callback ref for a whole drawing. Mounting, scrolling and switching tabs can happen in any order. */
export function watchIdle(node: Element | null) {
  if (!node) return
  return watchVisible(node, live => node.toggleAttribute('data-live', live))
}

export function watchVisible(node: Element, change: (live: boolean) => void) {
  let stopped = false
  let visible = false
  const update = () => change(visible && !document.hidden)
  const eye = new IntersectionObserver(entries => {
    if (stopped) return
    const last = entries.at(-1)!
    visible = last.isIntersecting && last.intersectionRatio > 0
    update()
  }, { threshold: [0, Number.EPSILON] })
  eye.observe(node)
  document.addEventListener('visibilitychange', update)
  return () => {
    stopped = true
    eye.disconnect()
    document.removeEventListener('visibilitychange', update)
    change(false)
  }
}

/** True the first time it is asked in a visit. */
export function firstTime(key: string): boolean {
  try {
    if (sessionStorage.getItem(key)) return false
    sessionStorage.setItem(key, 'yes')
  } catch { /* no storage: play it */ }
  return true
}
