import type { Shown } from '@duck/contracts'
import { useEffect, useState } from 'react'
import { localDate } from '../local/library.ts'
import { CARD_USE } from '../ui/words.ts'
import { cardFor, jobs, markText, loadCards, marks, note, saveCard, chatEnding, type SavedCard } from './cards.ts'

function useCards() {
  const [cards, setCards] = useState(loadCards)
  const [failed, setFailed] = useState(false)
  useEffect(() => {
    const refresh = () => setCards(loadCards())
    window.addEventListener('storage', refresh)
    return () => window.removeEventListener('storage', refresh)
  }, [])
  function update(card: SavedCard, remove = false) {
    setFailed(!saveCard(card, remove))
    setCards(loadCards())
  }
  const fault = failed || !cards ? <p className="fault m-0" role="alert">This browser could not read or save the cards.</p> : null
  return { cards: cards ?? [], update, fault }
}

function Marks({ card, book }: { card: SavedCard; book: ReturnType<typeof useCards> }) {
  const history = book.cards.filter(c => c.habit === card.habit && c.madeUp === card.madeUp && (c.mark || c.job))
    .sort((a, b) => (a.marked ?? a.saved).localeCompare(b.marked ?? b.saved))
  return <div className="grid gap-2">
    <b>After the match</b>
    <div className="flex flex-wrap gap-2 print:hidden" role="group" aria-label="After the match">
      {marks.map(mark => <button type="button" className="toggle" key={mark} aria-pressed={card.mark === mark}
        onClick={() => book.update({ ...card, mark, marked: new Date().toISOString() })}>{mark}</button>)}
    </div>
    <b className="print:hidden">The job (optional)</b>
    <div className="flex flex-wrap gap-2 print:hidden" role="group" aria-label="The job">
      {jobs.map(job => <button type="button" className="toggle" key={job} aria-pressed={card.job === job}
        onClick={() => book.update({ ...card, job: card.job === job ? undefined : job })}>{job}</button>)}
    </div>
    <span role="status">{note(card)}</span>
    {history.length > 1 && <ul className="m-0 flex list-none flex-wrap gap-2 p-0 text-base print:hidden" aria-label="Same habit">
      {history.map(c => <li key={c.id} className="rounded-xl bg-paper p-2">{note(c)}{c.id === card.id && ' (this card)'}</li>)}
    </ul>}
    <button type="button" className="toggle justify-self-start print:hidden" onClick={() => book.update(card, true)}>Delete card</button>
  </div>
}

export function useTeamCard(shown: Shown, line: string, solo: boolean, done: string) {
  const book = useCards()
  const draft = cardFor(shown, line, solo ? shown.wording : undefined)
  const saved = book.cards.find(c => c.id === draft.id && c.line === line)
  return {
    ending: () => (done && '\n' + done) + markText(saved) + chatEnding(draft),
    controls: <div className="grid gap-2">
      {saved ? <Marks card={saved} book={book} /> : <div className="flex flex-wrap items-center gap-2 print:hidden">
        <button type="button" className="toggle" onClick={() => book.update({ ...draft, done, saved: new Date().toISOString() })}>Save this card</button>
        <span className="text-base">Open it after the match in Coach room on this browser. Leave names out.</span>
      </div>}
      {book.fault}
    </div>,
  }
}

function Reopened({ card, book }: { card: SavedCard; book: ReturnType<typeof useCards> }) {
  const [message, setMessage] = useState('')
  const label = card.title + (card.madeUp ? ' (made up)' : '')
  const copy = async () => {
    try {
      await navigator.clipboard.writeText([label, card.line, card.done, card.count, CARD_USE].filter(Boolean).join('\n') + markText(card) + chatEnding(card))
      setMessage('Copied.')
    } catch { setMessage('Copy did not work. Select the line and copy it by hand.') }
  }
  return <details data-saved-card="">
    <summary>{localDate(card.saved)}. {label}</summary>
    <div className="grid gap-3">
      <b className="typed text-xl">{card.line}</b>
      {card.done && <span className="typed">{card.done}</span>}
      <span>{card.count} {CARD_USE}</span>
      <Marks card={card} book={book} />
      <button type="button" className="button justify-self-start" onClick={copy}>Copy for team chat</button>
      <span role="status">{message}</span>
    </div>
  </details>
}

export function SavedCards() {
  const book = useCards()
  return <details className="card codes print:hidden">
    <summary>Saved cards</summary>
    {book.fault}
    {!book.fault && !book.cards.length && <p className="m-0">No cards saved in this browser.</p>}
    {book.cards.toSorted((a, b) => b.saved.localeCompare(a.saved)).map(c => <Reopened key={c.id} card={c} book={book} />)}
  </details>
}
