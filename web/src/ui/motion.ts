import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from 'react'

const query = '(prefers-reduced-motion: reduce)'
export const useStill = () => useSyncExternalStore(
  (tell) => { const m = matchMedia(query); m.addEventListener('change', tell); return () => m.removeEventListener('change', tell) },
  () => matchMedia(query).matches,
)

export const useOnline = () => useSyncExternalStore(
  (tell) => { addEventListener('online', tell); addEventListener('offline', tell); return () => { removeEventListener('online', tell); removeEventListener('offline', tell) } },
  () => navigator.onLine,
)

/** Seconds spent playing, up to `end`. Starts still at the end when motion is off. */
export function useClock(on: boolean, end: number, still: boolean) {
  const [t, setT] = useState(still ? end : 0)
  const frame = useRef(0)
  const elapsed = useRef(0)
  const running = on && !still && t < end
  useEffect(() => {
    if (!running) return
    let from: number | undefined
    const tick = (now: number) => {
      from ??= now - elapsed.current * 1000
      const next = Math.min(end, (now - from) / 1000)
      elapsed.current = next
      setT(next)
      if (next < end) frame.current = requestAnimationFrame(tick)
    }
    frame.current = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(frame.current)
  }, [running, end])
  const finish = useCallback(() => { cancelAnimationFrame(frame.current); elapsed.current = end; setT(end) }, [end])
  const replay = () => { elapsed.current = 0; setT(0) }
  return [still ? end : t, finish, replay] as const
}
