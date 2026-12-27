import type { Reason, Round } from '@duck/contracts'
import { useState } from 'react'
import { words } from '../local/words.ts'

/** Asked right after the lock, before anybody sees another arrow. It never changes the reading. */
export function Why({ round, busy, onSay }: { round: Round; busy: boolean; onSay: (reason: Reason) => void }) {
  const [word, setWord] = useState('')
  return (
    <div className="grid gap-4">
      <h1 className="m-0 text-2xl font-black">Locked in. Which word did you act on?</h1>
      <div className="flex flex-wrap gap-2">
        {round.wording.split(/\s+/).map((w, i) => {
          const plain = words(w)[0] ?? ''
          return plain && <button key={i} type="button" className="word" aria-pressed={word === plain} onClick={() => setWord(plain)}>{w}</button>
        })}
      </div>
      <div className="grid gap-2 sm:grid-cols-2">
        <button type="button" className="button" disabled={!word || busy} onClick={() => onSay({ word, basis: 'took-it-this-way' })}>I took it this way</button>
        <button type="button" className="button" disabled={!word || busy} onClick={() => onSay({ word, basis: 'chose-it' })}>I chose this</button>
      </div>
    </div>
  )
}
