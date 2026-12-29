import type { Shown } from '@duck/contracts'
import { useEffect, useRef, useState } from 'react'
import { forgetSentence, keepingSentences, keepSentences, localDate, sentences, watchSentences } from './library.ts'

function list(habit?: Shown['habit']) {
  const unreadable: unknown[] = []
  const rows = sentences(unreadable, habit)
  return { rows, skipped: unreadable.length }
}

export function Sentences({ habit }: { habit?: Shown['habit'] }) {
  const [open, setOpen] = useState(false)
  const [{ rows, skipped }, setList] = useState(() => list(habit))
  const [retry, setRetry] = useState<(() => boolean) | null>(null)
  const title = useRef<HTMLElement>(null)
  useEffect(() => watchSentences(() => setList(list(habit))), [habit])
  function update(action: () => boolean) {
    setRetry(action() ? null : () => action)
  }
  function erase(id?: string) {
    update(() => forgetSentence(id))
    title.current?.focus()
  }
  return <details className="codes print:hidden" onToggle={event => setOpen(event.currentTarget.open)}>
    <summary ref={title}>Sentences tried here</summary>
    {open && <div className="grid gap-3">
      <label className="choice"><input type="checkbox" checked={keepingSentences()}
        onChange={e => { const on = e.target.checked; update(() => keepSentences(on)) }} />Keep these on this computer</label>
      <p className="note m-0">This saves future sentences too. Untick to delete them all.</p>
      {rows === null || retry ? <p role="alert" className="fault m-0">This browser could not update your sentences.</p>
        : !rows.length && !skipped && <p className="m-0 empty-sentences">No sentences saved here.</p>}
      {skipped > 0 && <p role="alert" className="fault m-0">We could not read {skipped} saved {skipped === 1 ? 'line' : 'lines'}. We kept {skipped === 1 ? 'it' : 'them'}.</p>}
      {retry && <button type="button" className="button justify-self-start" onClick={() => update(retry)}>Try again</button>}
      {!!rows?.length && (
        <ol className="m-0 grid list-none gap-2 p-0">
          {rows.map(r => <li key={r.id} className="round-row">
            <span>{localDate(r.date)}. {r.habit}.{r.madeUp && ' Made up.'}</span>
            <b>"{r.wording}"</b>
            <span>{r.result}</span>
            <button type="button" className="toggle justify-self-start" onClick={() => erase(r.id)}>Delete line<span className="sr-only"> {r.wording}</span></button>
          </li>)}
        </ol>
      )}
      {(!!rows?.length || skipped > 0) && <button type="button" className="toggle justify-self-start" onClick={() => erase()}>Delete all sentences</button>}
    </div>}
  </details>
}
