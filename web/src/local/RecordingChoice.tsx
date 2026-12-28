import { useState } from 'react'
import type { Content } from '../content.ts'
import { runLabel } from './recorded.ts'
import { closest } from './words.ts'

export function RecordingChoice({ runs, text, setText, field, busy }: {
  runs: Content['recorded']; text: string; setText: (words: string) => void; field: string; busy: boolean
}) {
  const [declined, decline] = useState(false)
  const exact = runs.find(r => r.wording === text.trim())
  if (exact) return <p className="m-0 text-base" role="status">{runLabel(exact)} Draw one arrow or skip.</p>
  const near = !declined && closest(text, runs)
  // Said aloud only after a No. As a status all the time, it would be read again at every key.
  if (!near) return <p className="m-0 text-base" role={declined ? 'status' : undefined}>Nobody has answered this yet. You draw all five arrows.</p>
  const answer = (yes: boolean) => {
    if (yes) setText(near.wording)
    else decline(true)
    document.getElementById(field)?.focus()
  }
  return <p className="typed m-0">Is this what you mean? "{near.wording}"{' '}
    <button type="button" className="toggle" disabled={busy} onClick={() => answer(true)}>Yes, use it</button>{' '}
    <button type="button" className="toggle" disabled={busy} onClick={() => answer(false)}>No</button>
  </p>
}
