import { useEffect, useState } from 'react'
import { useStill } from '../ui/motion.ts'

const KEY = 'duck-hints-seen'
let seenHere = false

/** Remember the first pad even if the player keeps the default time or leaves early. */
export function useHints(guess: boolean, ready: boolean, hold: boolean) {
  const still = useStill()
  const [first] = useState(() => {
    if (guess || ready || seenHere) return false
    try { return !localStorage.getItem(KEY) } catch { return true }
  })
  const [stopped, setStopped] = useState(false)
  const [timed, setTimed] = useState(false)
  const [drawn, setDrawn] = useState(false)
  if (first && ready && !drawn) setDrawn(true)
  const show = first && !stopped && !drawn
  useEffect(() => {
    if (!show) return
    seenHere = true
    try { localStorage.setItem(KEY, '1') } catch { /* This page still remembers. */ }
    const stop = () => setStopped(true)
    window.addEventListener('pointerdown', stop, true)
    window.addEventListener('keydown', stop, true)
    return () => {
      window.removeEventListener('pointerdown', stop, true)
      window.removeEventListener('keydown', stop, true)
    }
  }, [show])
  const hint = !first || hold ? '' : !drawn ? 'Drag where you go' : ready && !timed ? 'Set when' : ''
  return { show, still, hint, stop: () => setStopped(true), setTime: () => setTimed(true) }
}
