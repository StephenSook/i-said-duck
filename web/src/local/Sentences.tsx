import { useEffect, useRef, useState } from 'react'
import { forgetSentence, localDate, sentences, watchSentences } from './library.ts'

export function Sentences() {
  const [open, setOpen] = useState(false)
  const [rows, setRows] = useState(sentences)
  const [failed, setFailed] = useState(false)
  const title = useRef<HTMLElement>(null)
  useEffect(() => watchSentences(() => setRows(sentences())), [])
  function erase(id?: string) {
    setFailed(!forgetSentence(id))
    title.current?.focus()
  }
  return <details className="codes print:hidden" onToggle={event => setOpen(event.currentTarget.open)}>
    <summary ref={title}>Sentences tried here</summary>
    {open && <div className="grid gap-3">
      {rows === null || failed ? <p role="alert" className="fault m-0">This browser could not update your sentences.</p>
        : !rows.length && <p className="m-0">No sentences saved here.</p>}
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
