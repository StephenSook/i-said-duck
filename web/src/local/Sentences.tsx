import { useEffect, useRef, useState } from 'react'
import { forgetSentence, keepingSentences, keepSentences, localDate, sentences, watchSentences } from './library.ts'

export function Sentences() {
  const [open, setOpen] = useState(false)
  const [rows, setRows] = useState(sentences)
  const [retry, setRetry] = useState<(() => boolean) | null>(null)
  const title = useRef<HTMLElement>(null)
  useEffect(() => watchSentences(() => setRows(sentences())), [])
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
        : !rows.length && <p className="m-0">No sentences saved here.</p>}
      {retry && <button type="button" className="toggle justify-self-start" onClick={() => update(retry)}>Try again</button>}
      {!!rows?.length && <>
        <ol className="m-0 grid list-none gap-2 p-0">
          {rows.map(r => <li key={r.id} className="round-row">
            <span>{localDate(r.date)}. {r.habit}.{r.madeUp && ' Made up.'}</span>
            <b>"{r.wording}"</b>
            <span>{r.result}</span>
            <button type="button" className="toggle justify-self-start" onClick={() => erase(r.id)}>Delete line<span className="sr-only"> {r.wording}</span></button>
          </li>)}
        </ol>
        <button type="button" className="toggle justify-self-start" onClick={() => erase()}>Delete all sentences</button>
      </>}
    </div>}
  </details>
}
