import type { Seat } from '@duck/contracts'
import { useId, useRef, useState } from 'react'
import type { LocalShown, ReadRound } from '../local/room.ts'
import { resultTitle } from './say.ts'

const choices = ['One seat', 'Two or more seats', 'Nobody', 'I cannot tell'] as const

export function CoachRead({ shown, onRead }: { shown: LocalShown; onRead: ReadRound }) {
  const id = useId()
  const button = useRef<HTMLButtonElement>(null)
  const [open, setOpen] = useState(false)
  const [choice, choose] = useState<typeof choices[number]>()
  const [seats, select] = useState<Seat[]>([])
  const one = choice === 'One seat'
  const many = choice === 'Two or more seats'
  const close = () => {
    setOpen(false)
    choose(undefined)
    select([])
    button.current?.focus()
  }
  if (!shown.answers.length) return null
  return <div className="result-options grid justify-items-start gap-2 print:hidden">
    <span className="sr-only" role="status">{resultTitle(shown)}</span>
    <button type="button" className="toggle" ref={button} aria-expanded={shown.coachReading ? undefined : open}
      onClick={() => shown.coachReading ? onRead(shown.id, null) : open ? close() : setOpen(true)}>
      {shown.coachReading ? 'Use our reading' : 'I read it differently'}
    </button>
    {open && <form className="grid min-w-0 gap-3" onKeyDown={e => {
      if (e.key === 'Escape') { e.stopPropagation(); close() }
    }} onSubmit={e => {
      e.preventDefault()
      onRead(shown.id, choice === 'I cannot tell' ? 'unsure' : seats)
      close()
    }}>
      <fieldset className="m-0 grid min-w-0 gap-2 border-0 p-0">
        <legend className="mb-2 font-black">Who clears the spot?</legend>
        {choices.map(label => <label className="choice" key={label}>
          <input type="radio" name={id} autoFocus={label === 'One seat'} checked={choice === label}
            disabled={label === 'Two or more seats' && shown.answers.length < 2}
            onChange={() => { choose(label); select([]) }} />
          <span>{label}</span>
        </label>)}
      </fieldset>
      {(one || many) && <fieldset className="m-0 flex min-w-0 flex-wrap gap-2 border-0 p-0">
        <legend className="mb-2 font-black">{one ? 'Which seat?' : 'Which seats?'}</legend>
        {shown.answers.map(({ seat }) => <label className="choice" key={seat}>
          <input type={one ? 'radio' : 'checkbox'} name={id + '-seat'} checked={seats.includes(seat)}
            onChange={e => select(one ? [seat] : e.target.checked ? [...seats, seat] : seats.filter(n => n !== seat))} />
          Seat {seat}
        </label>)}
      </fieldset>}
      <div className="flex flex-wrap gap-2">
        <button className="button" disabled={!choice || (one && !seats.length) || (many && seats.length < 2)}>Use my reading</button>
        <button type="button" className="toggle" onClick={close}>Cancel</button>
      </div>
    </form>}
  </div>
}
