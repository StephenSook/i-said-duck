import { useCallback, useEffect, useState } from 'react'
import { loadHabits } from './data.ts'
import { useOnline } from '../ui/motion.ts'
import type { HabitData } from './join.ts'

export type Load = { is: 'waiting'; slow: boolean } | { is: 'ready'; data: HabitData } | { is: 'offline' } | { is: 'broken'; why: string }
const SLOW = 5000

/** Gets the counts, says when it is slow or offline, and tries again by itself when the connection is back. */
export function useHabits() {
  const [got, setLoad] = useState<Load>({ is: 'waiting', slow: false })
  const online = useOnline()
  // A browser may notice the lost connection a moment after the file failed.
  const load: Load = got.is === 'broken' && !online ? { is: 'offline' } : got
  const [turn, setTurn] = useState(0)
  const again = useCallback(() => { setLoad({ is: 'waiting', slow: false }); setTurn((n) => n + 1) }, [])
  useEffect(() => {
    const stop = new AbortController()
    const slow = setTimeout(() => setLoad((l) => (l.is === 'waiting' ? { is: 'waiting', slow: true } : l)), SLOW)
    loadHabits(stop.signal).then((data) => setLoad({ is: 'ready', data }), (e: unknown) => {
      if (stop.signal.aborted) return
      setLoad(navigator.onLine ? { is: 'broken', why: e instanceof TypeError ? 'We could not reach the site.' : e instanceof SyntaxError ? 'We could not read them.' : e instanceof Error ? e.message : '' } : { is: 'offline' })
    }).finally(() => clearTimeout(slow))
    return () => { stop.abort(); clearTimeout(slow) }
  }, [turn])
  useEffect(() => {
    if (got.is !== 'offline' && got.is !== 'broken') return
    addEventListener('online', again)
    return () => removeEventListener('online', again)
  }, [got.is, again])
  return [load, again] as const
}
