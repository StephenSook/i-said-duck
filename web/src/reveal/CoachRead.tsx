import type { Seat } from '@duck/contracts'
import { useId, useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import type { LocalShown, ReadRound } from '../local/room.ts'
import { resultTitle } from './say.ts'

const choices = ['One seat', 'Two or more seats', 'Nobody', 'I cannot tell'] as const

export function CoachRead({ shown, onRead, busy = false, children }: { shown: LocalShown; onRead: ReadRound; busy?: boolean; children?: ReactNode }) {
  const id = useId()
  const button = useRef<HTMLButtonElement>(null)
  const submit = useRef<HTMLButtonElement>(null)
  const [open, setOpen] = useState(false)
  const [choice, choose] = useState<typeof choices[number]>()
  const [seats, select] = useState<Seat[]>([])
  const one = choice === 'One seat'
  const many = choice === 'Two or more seats'
  const submitted = useRef(false)
  useLayoutEffect(() => {
    if (!busy && submitted.current) {
      submitted.current = false
      const target = submit.current ?? button.current
      target?.focus()
    }
  }, [busy, shown.coachReading])
  if (open && shown.coachReading) setOpen(false)
  const close = () => {
    setOpen(false)
    button.current?.focus()
  }
  if (!shown.answers.length) return null
  return <div className="result-options grid justify-items-start gap-2 print:hidden">
    <span className="sr-only" role="status">{resultTitle(shown)}</span>
    {!open && children}
    <button type="button" className="toggle" ref={button} disabled={busy} aria-expanded={shown.coachReading ? undefined : open}
      onClick={() => {
        if (shown.coachReading) { submitted.current = true; onRead(shown.id, null) }
        else if (open) close()
        else { choose(undefined); select([]); setOpen(true) }
      }}>
      {shown.coachReading ? 'Use our reading' : 'I read it differently'}
    </button>
    {open && <form className="grid min-w-0 gap-3" onKeyDown={e => {
      if (!busy && e.key === 'Escape') { e.stopPropagation(); close() }
    }} onSubmit={e => {
      e.preventDefault()
      if (busy) return
      submitted.current = true
      onRead(shown.id, choice === 'I cannot tell' ? 'unsure' : seats)
    }}>
      <fieldset disabled={busy} className="m-0 grid min-w-0 gap-2 border-0 p-0">
        <legend className="mb-2 font-black">Who clears the spot?</legend>
        {choices.map(label => <label className="choice" key={label}>
          <input type="radio" name={id} autoFocus={label === 'One seat'} checked={choice === label}
            disabled={label === 'Two or more seats' && shown.answers.length < 2}
            onChange={() => { choose(label); select([]) }} />
          <span>{label}</span>
        </label>)}
      </fieldset>
      {(one || many) && <fieldset disabled={busy} className="m-0 flex min-w-0 flex-wrap gap-2 border-0 p-0">
        <legend className="mb-2 font-black">{one ? 'Which seat?' : 'Which seats?'}</legend>
        {shown.answers.map(({ seat }) => <label className="choice" key={seat}>
          <input type={one ? 'radio' : 'checkbox'} name={id + '-seat'} checked={seats.includes(seat)}
            onChange={e => select(one ? [seat] : e.target.checked ? [...seats, seat] : seats.filter(n => n !== seat))} />
          Seat {seat}
        </label>)}
      </fieldset>}
      {children}
      <div className="flex flex-wrap gap-2">
        <button ref={submit} className="button" disabled={busy || !choice || (one && !seats.length) || (many && seats.length < 2)}>Use my reading</button>
        <button type="button" className="toggle" disabled={busy} onClick={close}>Cancel</button>
      </div>
    </form>}
  </div>
}
