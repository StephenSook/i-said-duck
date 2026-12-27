import { useState } from 'react'

const KEY = 'duck-hints-seen'
type Step = 'drag' | 'when' | 'done'

/** First visit only: "Drag from your dot", then "Set when". The browser remembers that they were seen, and nothing else. */
export function useHints() {
  const [step, setStep] = useState<Step>(() => { try { return localStorage.getItem(KEY) ? 'done' : 'drag' } catch { return 'drag' } })
  const did = (what: 'drag' | 'when') => setStep((now) => {
    if (what === 'drag') return now === 'drag' ? 'when' : now
    if (now === 'when') { try { localStorage.setItem(KEY, '1') } catch { /* it shows again next time */ } return 'done' }
    return now
  })
  return [step, did] as const
}
