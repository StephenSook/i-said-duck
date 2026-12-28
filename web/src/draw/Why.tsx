import type { Reason, Round } from '@duck/contracts'
import { useContext, useId, useState } from 'react'
import { InLiveRoom } from '../local/inLiveRoom.ts'
import { liveParts, reasonParts } from '../local/words.ts'

/** Asked right after the lock, before anybody sees another arrow. It never changes the reading. */
export function Why({ round, busy, onSay }: { round: Pick<Round, 'wording'>; busy: boolean; onSay: (reason: Reason) => void }) {
  const id = useId()
  const [word, setWord] = useState('')
  const parts = (useContext(InLiveRoom) ? liveParts : reasonParts)(round.wording)
  const seen = new Set<string>()
  return (
    <div className="grid gap-4">
      <h1 className="m-0 text-2xl font-black">Locked in. Which word did you act on?</h1>
      <div className="flex flex-wrap gap-2">
        {parts.map(({ label, key }) => {
          if (!key || seen.has(key)) return null
          seen.add(key)
          return <button key={key} type="button" className="word" aria-pressed={word === key} onClick={() => setWord(key)}>{label}</button>
        })}
      </div>
      <div className="grid gap-2 sm:grid-cols-2">
        <div className="grid gap-1">
          <button type="button" className="button" aria-describedby={id} disabled={!word || busy} onClick={() => onSay({ word, basis: 'took-it-this-way' })}>I took it this way</button>
          <span id={id}>I thought the words meant this.</span>
        </div>
        <div className="grid gap-1">
          <button type="button" className="button" aria-describedby={id + '-choice'} disabled={!word || busy} onClick={() => onSay({ word, basis: 'chose-it' })}>I chose this</button>
          <span id={id + '-choice'}>I picked the move myself.</span>
        </div>
      </div>
    </div>
  )
}
