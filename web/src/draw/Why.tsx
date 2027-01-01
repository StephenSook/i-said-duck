import type { Reason, Round } from '@duck/contracts'
import { useId, useState } from 'react'
import { reasonParts } from '../local/words.ts'

/** Asked right after the lock, before anybody sees another arrow. It never changes the reading. */
export function Why({ round, busy, onSay }: { round: Pick<Round, 'wording'>; busy: boolean; onSay: (reason: Reason) => void }) {
  const id = useId()
  const [word, setWord] = useState('')
  const [feel, setFeel] = useState<Reason['feel']>()
  const send = (basis: Reason['basis']) => onSay(feel ? { word, basis, feel } : { word, basis })
  const parts = reasonParts(round.wording)
  const seen = new Set<string>()
  return (
    <div className="grid gap-4">
      <h1 className="m-0 text-2xl font-black">Locked in. Which word did you act on?</h1>
      <div className="flex flex-wrap gap-2">
        {parts.map(({ label, key }) => {
          if (!key || seen.has(key)) return null
          seen.add(key)
          return <button key={key} type="button" className="word" aria-pressed={word === key} disabled={busy} onClick={() => setWord(key)}>{label}</button>
        })}
      </div>
      <div role="group" aria-labelledby={id + '-feel'} className="flex flex-wrap items-center gap-2">
        <b id={id + '-feel'}>Were you sure?</b>
        {(['sure', 'guessing'] as const).map(choice => (
          <button key={choice} type="button" className="toggle gap-2"
            aria-pressed={feel === choice} disabled={busy} onClick={() => setFeel(feel === choice ? undefined : choice)}>
            <svg aria-hidden="true" width="16" height="16" className={feel === choice ? '' : 'invisible'}>
              <path d="M2 8l4 4 8-9" fill="none" stroke="currentColor" strokeWidth="3" />
            </svg>
            {choice === 'sure' ? 'Sure' : 'Guessing'}
          </button>
        ))}
      </div>
      <div className="grid gap-2 sm:grid-cols-2">
        {([['took-it-this-way', 'I took it this way', 'I thought the words meant this.'], ['chose-it', 'I chose this', 'I picked the move myself.']] as const).map(([basis, say, means]) => (
          <div key={basis} className="grid gap-1">
            <button type="button" className="button" aria-describedby={id + basis} disabled={!word} aria-disabled={busy || undefined} onClick={() => !busy && send(basis)}>{say}</button>
            <span id={id + basis}>{means}</span>
          </div>
        ))}
      </div>
    </div>
  )
}
