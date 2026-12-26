import type { Card, Goal, Shown, View } from '@duck/contracts'
import { useEffect, useId, useRef, useState, type CSSProperties } from 'react'
import { madeUp } from '../content.ts'
import { DrawPad } from '../draw/DrawPad.tsx'
import { SEATS, roundEnds, words } from '../local/room.ts'
import { useRoom } from '../local/useRoom.ts'
import { MapView, Spot } from '../map/MapView.tsx'
import { Picture, Reveal } from '../reveal/Reveal.tsx'
import { KIND, countPlans, spotLine } from '../reveal/say.ts'
import { Shell } from '../ui/Shell.tsx'
import { GOALS, dates, habitLine, share } from '../ui/words.ts'

const FIRST_WORDS = 'Somebody clear the alarm box before we go in.'
export const ABILITIES = ['Drone', 'Flash', 'Smoke']
const lines = (n: number) => ({ '--lines': n }) as CSSProperties
type Of<P extends View['phase']> = Extract<View, { phase: P }>

export function Solo() {
  const { room, view, send, restart } = useRoom(madeUp)
  const [fault, setFault] = useState<string | null>(null)
  const [comparing, setComparing] = useState(false)
  const [closing, setClosing] = useState(false)
  const top = useRef<HTMLDivElement>(null)
  const coach = view('coach')
  const seat = SEATS.find((s) => !room.now.answers.some((a) => a.seat === s))
  const where = `${coach.phase}-${seat}-${room.shown.length}-${comparing}-${closing}`
  useEffect(() => { scrollTo({ top: 0 }); top.current?.focus({ preventScroll: true }) }, [where])

  const tell = async (...args: Parameters<typeof send>) => { const why = await send(...args); setFault(why); return !why }
  const again = (habit?: string) => { setComparing(false); setClosing(false); setFault(null); restart(habit) }
  const roundId = room.now.id
  const shown = room.shown[room.shown.length - 1]

  let page
  if (coach.phase === 'writing' && !room.shown.length) {
    page = <Start view={coach} onHabit={again} fault={fault} onGo={(wording, goals) => tell('coach', { type: 'seal', roundId, wording, goals })} />
  } else if (coach.phase === 'writing') {
    page = <NewWords old={shown!} fault={fault} onGo={(wording) => tell('coach', { type: 'seal', roundId, wording, goals: shown!.goals })} />
  } else if (coach.phase === 'coach-waiting') {
    const me = seat ? view(seat) as Of<'drawing'> : null
    page = (
      <Shell tone="sun" title={me ? `Seat ${seat}` : 'Ready'}>
        {me ? (
          <div className="grid items-start gap-6 lg:grid-cols-12">
            <div className="card lg:order-2 lg:col-span-8">
              <DrawPad key={`${roundId}-${seat}`} world={madeUp.world} round={me.round} seat={seat!} places={madeUp.places[me.round.scene.id]!} roundEndsAt={roundEnds(room.now.record)} abilities={ABILITIES} fault={fault}
                onLock={(draft) => tell(seat!, { type: 'lock', roundId, draft })} />
            </div>
            <div className="grid gap-4 lg:col-span-4">
              <h1 className="title title-lg">Seat {seat} of 5</h1>
              <p className="card m-0 text-2xl font-extrabold">"{me.round.wording}"</p>
              <p className="m-0">{me.round.notes.text} Where would seat {seat} go?</p>
              <p className="m-0">Nobody has answered this yet, so you draw all five. <b>All five are you.</b></p>
              {room.now.answers.length > 0 && <button type="button" className="button quiet justify-self-start text-ink" onClick={() => tell('coach', { type: 'reveal', roundId }, true)}>Show it with {room.now.answers.length} of 5</button>}
            </div>
          </div>
        ) : (
          <div className="grid max-w-[34rem] gap-6 pt-6">
            <h1 className="title title-xl" style={lines(2)}>Five arrows locked</h1>
            <p className="m-0 text-xl">Same sentence, five seats. Now see them together.</p>
            <button type="button" className="button justify-self-start" onClick={() => tell('coach', { type: 'reveal', roundId })}>Show all five</button>
          </div>
        )}
      </Shell>
    )
  } else if (coach.phase === 'revealed') {
    const { now, before } = coach
    if (closing) page = <LastLine shown={now} fault={fault} onBack={() => { setFault(null); setClosing(false) }} onGo={(card) => tell('coach', { type: 'finish', roundId, ...card })} />
    else if (comparing && before) page = <Compare before={before} now={now} onGo={() => setClosing(true)} />
    else page = (
      <Shell tone="sky" title="All five arrows">
        <Reveal key={now.id} world={madeUp.world} shown={now}>
          <div className="card grid gap-3">
            <span className="tag justify-self-start">All five were you</span>
            <p className="m-0">{habitLine(now.habit)}</p>
            {before
              ? <button type="button" className="button" onClick={() => setComparing(true)}>Put both side by side</button>
              : <button type="button" className="button" onClick={() => tell('coach', { type: 'next', roundId })}>Change the words</button>}
          </div>
          {!before && <button type="button" className="button quiet" onClick={() => setClosing(true)}>Finish with these words</button>}
        </Reveal>
      </Shell>
    )
  } else if (coach.phase === 'finished') {
    page = <Result line={coach.line} card={coach.card} shown={shown!} onAgain={again} />
  }
  return <div ref={top} tabIndex={-1} className="outline-none">{page}</div>
}

function Start({ view, onHabit, onGo, fault }: { view: Of<'writing'>; onHabit: (id: string) => void; onGo: (wording: string, goals: Goal[]) => void; fault: string | null }) {
  const id = useId()
  const ready = madeUp.habits.filter((h) => madeUp.scenes.some((s) => s.habitId === h.id))
  const [text, setText] = useState(FIRST_WORDS)
  const [edit, setEdit] = useState(false)
  const [picked, setPicked] = useState([0])
  const { habit, notes } = view
  return (
    <Shell tone="sun" title="I Said Duck">
      <div className="relative grid grid-cols-1 lg:grid-cols-12 lg:gap-x-6">
        <h1 className="title title-xl lg:col-span-7" style={lines(2)}>Same words.<br />Five ways.</h1>
        <div className="card relative z-10 grid gap-4 lg:col-span-8 lg:grid-cols-[1.25fr_1fr]">
          <MapView world={madeUp.world} scene={view.scene} label={`${notes.text} ${dates(notes.early)}`} showNames={false}>
            <Spot points={notes.spot} word={share(notes.early)} />
          </MapView>
          <div className="flex flex-col gap-3">
            <label className="flex flex-wrap items-center gap-2" htmlFor={`${id}-h`}><b>Opponent</b>
              <select id={`${id}-h`} className="pick min-w-0 flex-1" value={habit.id} onChange={(e) => onHabit(e.target.value)}>
                {ready.map((h) => <option key={h.id} value={h.id}>{h.team}, {h.map}</option>)}
              </select>
            </label>
            <p className="m-0">{notes.text} <span className="block text-base">{dates(notes.early)}</span></p>
            {edit ? (
              <label className="grid gap-1" htmlFor={`${id}-w`}><b>Your sentence</b>
                <textarea id={`${id}-w`} className="field" rows={2} maxLength={200} value={text} onChange={(e) => setText(e.target.value)} />
              </label>
            ) : <p className="m-0 text-2xl leading-tight font-black">The coach says: "{text}"</p>}
            {edit && (
              <fieldset className="m-0 grid gap-2 border-0 p-0"><legend className="mb-1 p-0 font-black">Answers you would be happy with</legend>
                {GOALS.map((g, i) => (
                  <label key={g.say} className="choice"><input type="checkbox" checked={picked.includes(i)} onChange={() => setPicked((old) => (old.includes(i) ? old.filter((x) => x !== i) : [...old, i]))} />{g.say}</label>
                ))}
              </fieldset>
            )}
            {fault && <p className="fault m-0" role="alert">{fault}</p>}
            <div className="mt-auto flex flex-wrap gap-2">
              <button type="button" className="button flex-1 whitespace-nowrap" onClick={() => onGo(text, picked.map((i) => GOALS[i]!.goal))}>Draw what you would do</button>
              {!edit && <button type="button" className="button quiet" onClick={() => setEdit(true)}>Use my words</button>}
            </div>
          </div>
        </div>
        <img src="/coach-and-five.webp" alt="" width={900} height={869} className="pointer-events-none absolute right-[-24px] bottom-[-48px] hidden w-[40%] max-w-[560px] lg:block" />
      </div>
    </Shell>
  )
}

const REWORDS = [
  { say: 'Say who', text: 'Seat 2 clears the alarm box with a drone. Everyone else waits for it.' },
  { say: 'Say when', text: 'Clear the alarm box in the first five seconds, then we all go in.' },
]

function NewWords({ old, onGo, fault }: { old: Shown; onGo: (wording: string) => void; fault: string | null }) {
  const id = useId()
  const [text, setText] = useState(REWORDS[0]!.text)
  const had = new Set(words(old.wording))
  return (
    <Shell tone="sky" title="Change the words">
      <div className="grid max-w-[52rem] gap-6">
        <h1 className="title title-lg">Change the words</h1>
        <div className="card grid gap-4">
          <p className="m-0">You said: "{old.wording}" {countPlans(old.reading)}</p>
          <fieldset className="m-0 grid gap-2 border-0 p-0"><legend className="mb-1 p-0 font-black">Try one of these, or write your own</legend>
            {[...REWORDS, { say: 'Same words again', text: old.wording }].map((r) => (
              <label key={r.say} className="choice"><input type="radio" name={id} checked={text === r.text} onChange={() => setText(r.text)} /><span><b>{r.say}.</b> "{r.text}"</span></label>
            ))}
          </fieldset>
          <label className="grid gap-1" htmlFor={`${id}-w`}><b>New sentence</b>
            <textarea id={`${id}-w`} className="field" rows={2} maxLength={200} value={text} onChange={(e) => setText(e.target.value)} />
          </label>
          <p className="m-0" aria-live="polite">New words: {text.split(/\s+/).filter((w) => w && !had.has(words(w)[0] ?? '')).join(' ') || 'none, this is the same sentence'}</p>
          <p className="m-0">Say who. Say when. Say what to do if it changes.</p>
          {fault && <p className="fault m-0" role="alert">{fault}</p>}
          <button type="button" className="button justify-self-start" onClick={() => onGo(text)}>Try it on a similar round</button>
        </div>
      </div>
    </Shell>
  )
}

function Compare({ before, now, onGo }: { before: Shown; now: Shown; onGo: () => void }) {
  return (
    <Shell tone="sky" title="Side by side">
      <h1 className="title title-lg">Side by side</h1>
      <div className="grid gap-6 lg:grid-cols-2">
        {[before, now].map((s) => (
          <section key={s.id} className="card grid content-start gap-3">
            <h2 className="m-0 text-2xl font-black">{KIND[s.kind]}</h2>
            <p className="m-0 min-h-[3em]">"{s.wording}"</p>
            <Picture world={madeUp.world} shown={s} />
            <p className="m-0 text-xl font-extrabold">{countPlans(s.reading)} {spotLine(s)}</p>
          </section>
        ))}
      </div>
      <div className="card mt-6 grid gap-3 md:flex md:items-center md:justify-between">
        <p className="m-0 max-w-[65ch]">Two similar rounds, not the same one. All ten arrows were you, so this shows how the test works. It does not show that new words help.</p>
        <button type="button" className="button shrink-0" onClick={onGo}>Write the last line</button>
      </div>
    </Shell>
  )
}

type Line = Pick<Card, 'who' | 'withWhat' | 'when' | 'skipIf' | 'leftOpen'>

function LastLine({ shown, onGo, onBack, fault }: { shown: Shown; onGo: (line: Line) => void; onBack: () => void; fault: string | null }) {
  const id = useId()
  const [line, setLine] = useState<Line>({ who: shown.reading.owner === 'one' ? `Seat ${shown.reading.seats[0]}` : 'Seat 2', withWhat: 'a drone', when: 'before anyone goes in', skipIf: 'you see it is not there', leftOpen: false })
  const met = shown.reading.goalsMet.some(Boolean)
  const fields = [['who', 'Who checks it?'], ['withWhat', 'With what?'], ['when', 'When?'], ['skipIf', 'Skip it if']] as const
  return (
    <Shell tone="sky" title="The last line">
      <form className="grid max-w-[52rem] gap-6" onSubmit={(e) => { e.preventDefault(); onGo(line) }}>
        <h1 className="title title-lg">The last line</h1>
        <div className="card grid gap-4">
          <p className="m-0">One line for the day before. Players may not bring it into an official match.</p>
          <div className="grid gap-4 sm:grid-cols-2">
            {fields.map(([key, name]) => (
              <label key={key} className="grid gap-1" htmlFor={`${id}-${key}`}><b>{name}</b>
                <input id={`${id}-${key}`} className="field" maxLength={60} value={line[key]} onChange={(e) => setLine({ ...line, [key]: e.target.value })} />
              </label>
            ))}
          </div>
          {!met && <label className="choice"><input type="checkbox" checked={line.leftOpen} onChange={(e) => setLine({ ...line, leftOpen: e.target.checked })} />These arrows do not match an answer you marked. Leave this open on purpose.</label>}
          {fault && <p className="fault m-0" role="alert">{fault}</p>}
          <div className="flex flex-wrap gap-2"><button className="button">Make the card</button><button type="button" className="button quiet" onClick={onBack}>Go back</button></div>
        </div>
      </form>
    </Shell>
  )
}

function Result({ line, card, shown, onAgain }: { line: string; card: Card; shown: Shown; onAgain: (habit?: string) => void }) {
  const { habit } = shown
  const gone = habit.state === 'dead'
  const [copied, setCopied] = useState('')
  const other = madeUp.scenes.find((s) => s.habitId !== habit.id)?.habitId
  const text = gone ? `We rarely saw it set from this spot: ${share(card.later)}, ${dates(card.later)}. Skip this check unless you see it.` : line
  const copy = () => navigator.clipboard.writeText(`${text} (${habit.team}: ${share(card.early)}, then ${share(card.later)})`).then(() => setCopied('Copied'), () => setCopied('Copy did not work. Select the line and copy it by hand.'))
  return (
    <Shell tone="night" title="The answer">
      <div className="card print mx-auto grid max-w-[60rem] gap-6 md:p-12">
        <h1 className="title title-xl" style={lines(2)}>{gone ? 'These notes are old' : card.leftOpen ? 'Still open' : 'One job, one person'}</h1>
        <p className="m-0 text-2xl font-extrabold">{text}</p>
        <table className="w-full text-left"><tbody>
          {([['Before', card.early], ['After', card.later], ['Other teams', card.others]] as const).map(([name, c]) => (
            <tr key={name}><th scope="row" className="py-2 pr-4 font-black">{name}</th><td className="py-2 pr-4 whitespace-nowrap">{gone && name === 'Before' ? <s>{share(c)}</s> : share(c)}</td><td className="py-2 text-base">{dates(c)}</td></tr>
          ))}
        </tbody></table>
        {gone && <p className="m-0">Even if everyone follows the words, the notes can be out of date.</p>}
        <div className="flex flex-wrap items-center gap-2 print:hidden">
          <button type="button" className="button" onClick={() => onAgain(other)}>{gone ? 'Back to the first team' : 'Try another team'}</button>
          <button type="button" className="button quiet" onClick={() => print()}>Print it</button>
          <button type="button" className="button quiet" onClick={copy}>Copy for team chat</button>
          <span role="status">{copied}</span>
        </div>
      </div>
    </Shell>
  )
}

