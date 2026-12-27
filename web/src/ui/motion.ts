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

/** Seconds since `on` became true, up to `end`. Starts still at the end when motion is off. */
export function useClock(on: boolean, end: number, still: boolean) {
  const [t, setT] = useState(still ? end : 0)
  const frame = useRef(0)
  useEffect(() => {
    if (!on || still) return
    let from = 0
    const tick = (now: number) => {
      from ||= now
      const next = Math.min(end, (now - from) / 1000)
      setT(next)
      if (next < end) frame.current = requestAnimationFrame(tick)
    }
    frame.current = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(frame.current)
  }, [on, end, still])
  const finish = useCallback(() => { cancelAnimationFrame(frame.current); setT(end) }, [end])
  return [still ? end : t, finish] as const
}
