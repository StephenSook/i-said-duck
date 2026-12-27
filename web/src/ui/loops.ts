// One switch for every small loop: blinks and loose wires. It is remembered for this visit.
// The loops themselves are plain CSS in frame.css, so they run off the main thread and a browser rests them when they are out of view.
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

/** True the first time it is asked in a visit. */
export function firstTime(key: string): boolean {
  try {
    if (sessionStorage.getItem(key)) return false
    sessionStorage.setItem(key, 'yes')
  } catch { /* no storage: play it */ }
  return true
}
