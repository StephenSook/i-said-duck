// The coach writes here: the first sentence, the new sentence, and the last line. The same forms serve one person alone and a full room.
import type { Card, Goal, Shown } from '@duck/contracts'
import { useId, useLayoutEffect, useRef, useState, type FormEvent, type ReactNode } from 'react'
import { keep, kept } from '../local/keep.ts'
import type { World } from '../map/route.ts'
import { Picture } from '../reveal/Picture.tsx'
import { Reworded, RoundsSoFar } from '../reveal/Compare.tsx'
import { changeLine, changes, diffWords } from '../reveal/diff.ts'
import { countPlans, spotLine } from '../reveal/say.ts'
import { GOALS } from './words.ts'

export const HINT = 'Say who. Say when. Say what to do if it changes.'
export const FIRST_WORDS = 'Somebody clear the alarm box before we go in.'
const Fault = ({ why }: { why: string | null }) => why && <p className="fault m-0" role="alert">{why}</p>

/** A text that survives a reload of this tab. */
export function useKept(slot: string, first: string) {
  const [text, setText] = useState(() => kept<string>(slot) ?? first)
  const [saved, setSaved] = useState(true)
  return [text, (next: string) => { setText(next); setSaved(keep(slot, next)) }, saved] as const
}
const NotSaved = ({ saved }: { saved: boolean }) => !saved && <p className="fault m-0" role="alert">Not saved. If this page closes, your sentence is gone.</p>

export function PickGoals({ picked, onChange }: { picked: number[]; onChange: (picked: number[]) => void }) {
  return (
    <fieldset className="m-0 grid gap-2 border-0 p-0"><legend className="mb-1 p-0 font-black">Answers you would be happy with</legend>
      {GOALS.map((g, i) => (
        <label key={g.say} className="choice"><input type="checkbox" checked={picked.includes(i)} onChange={() => onChange(picked.includes(i) ? picked.filter((x) => x !== i) : [...picked, i].sort((a, b) => a - b))} />{g.say}</label>
      ))}
    </fieldset>
  )
}

export function FirstWords({ slot, first, fault, busy, onGo }: { slot: string; first: string; fault: string | null; busy: boolean; onGo: (wording: string, goals: Goal[]) => void }) {
  const id = useId()
  const [text, setText, saved] = useKept(slot, first)
  const [picked, setPicked] = useState([0])
  return (
    <form className="grid gap-4" onSubmit={(e) => { e.preventDefault(); onGo(text, picked.map((i) => GOALS[i]!.goal)) }}>
      <label className="grid gap-1" htmlFor={id}><b>One sentence for tomorrow</b>
        <textarea id={id} className="field" rows={2} maxLength={200} value={text} placeholder={HINT} onChange={(e) => setText(e.target.value)} />
      </label>
      {!text && <button type="button" className="toggle justify-self-start" onClick={() => setText(FIRST_WORDS)}>Use an example</button>}
      <PickGoals picked={picked} onChange={setPicked} />
      <Fault why={fault} /><NotSaved saved={saved} />
      <button className="button justify-self-start" disabled={busy}>Lock the words and send them</button>
    </form>
  )
}

/** What you write, with the last round next to it where there is room. A small screen never draws that second map. */
function Beside({ last, children }: { last: ReactNode; children: ReactNode }) {
  const box = useRef<HTMLDivElement>(null)
  const [wide, setWide] = useState(false)
  useLayoutEffect(() => {
    const el = box.current!
    const measure = () => setWide(el.clientWidth >= 56 * parseFloat(getComputedStyle(document.documentElement).fontSize))
    measure()
    const watch = new ResizeObserver(measure)
    watch.observe(el)
    return () => watch.disconnect()
  }, [])
  return <div ref={box} className="beside" data-wide={wide}><div className="card grid gap-4">{children}</div>{wide && <div className="card grid gap-3">{last}</div>}</div>
}
/** The round you are writing about, next to what you write. */
const Last = ({ world, shown }: { world: World; shown: Shown }) => (
  <>
    <p className="typed m-0 text-xl font-extrabold">"{shown.wording}"</p>
    <Picture world={world} shown={shown} />
    <p className="m-0"><b>{countPlans(shown.reading)}</b> {spotLine(shown)}</p>
  </>
)

const REWORDS = [
  { say: 'Say who', text: 'Seat 2, clear the alarm box before we go in.' },
  { say: 'Say when', text: 'Somebody clear the alarm box in the first five seconds.' },
]

export function NewWords({ world, slot, old, rounds, fault, busy, onGo, children }: {
  world: World; slot: string; old: Shown; rounds: Shown[]; fault: string | null; busy: boolean; onGo: (wording: string) => void; children?: ReactNode
}) {
  const id = useId()
  const ready = old.wording === FIRST_WORDS ? REWORDS : []
  const [text, setText, saved] = useKept(slot, ready[0]?.text ?? old.wording)
  const pieces = diffWords(old.wording, text)
  const submit = (e: FormEvent) => { e.preventDefault(); onGo(text) }
  return (
    <form className="@container" onSubmit={submit}>
      <h1 className="title title-lg">Change the words</h1>
      <Beside last={<Last world={world} shown={old} />}>
        <p className="m-0 @4xl:hidden"><b>{countPlans(old.reading)}</b> {spotLine(old)}</p>
        <fieldset className="m-0 grid gap-2 border-0 p-0"><legend className="mb-1 p-0 font-black">{ready.length ? 'Try one of these, or write your own' : 'Write your own, or send the same words'}</legend>
          {[...ready, { say: 'Same words again', text: old.wording }].map((r) => (
            <label key={r.say} className="choice"><input type="radio" name={id} checked={text === r.text} onChange={() => setText(r.text)} /><span><b>{r.say}.</b> "{r.text}"</span></label>
          ))}
        </fieldset>
        <label className="grid gap-1" htmlFor={`${id}-w`}><b>New sentence</b>
          <textarea id={`${id}-w`} className="field" rows={2} maxLength={200} value={text} onChange={(e) => setText(e.target.value)} />
        </label>
        <div className="grid gap-1" role="status">
          {changes(pieces) > 0 && <p className="typed m-0"><Reworded pieces={pieces} /></p>}
          <p className="m-0"><b>{changeLine(pieces)}</b></p>
        </div>
        {children}
        <p className="m-0">{HINT}</p>
        <Fault why={fault} /><NotSaved saved={saved} />
        <button className="button justify-self-start" disabled={busy}>Try it on a similar round</button>
      </Beside>
      {rounds.length > 1 && <div className="card mt-4 lg:mt-6"><RoundsSoFar rounds={rounds} /></div>}
    </form>
  )
}

export type Line = Pick<Card, 'who' | 'withWhat' | 'when' | 'skipIf' | 'leftOpen'>

export function LastLine({ world, slot, shown, fault, busy, onGo, onBack }: { world: World; slot: string; shown: Shown; fault: string | null; busy: boolean; onGo: (line: Line) => void; onBack: () => void }) {
  const id = useId()
  const [line, setLine] = useState<Line>(() => kept<Line>(slot) ?? {
    who: shown.reading.owner === 'one' ? `Seat ${shown.reading.seats[0]}` : 'Seat 2', withWhat: 'a drone', when: 'before anyone goes in', skipIf: 'you see it is not there', leftOpen: false,
  })
  const change = (more: Partial<Line>) => { const next = { ...line, ...more }; setLine(next); keep(slot, next) }
  const met = shown.reading.goalsMet.some(Boolean)
  const fields = [['who', 'Who checks it?'], ['withWhat', 'With what?'], ['when', 'When?'], ['skipIf', 'Skip it if']] as const
  return (
    <form className="@container" onSubmit={(e) => { e.preventDefault(); onGo(line) }}>
      <h1 className="title title-lg">The last line</h1>
      <Beside last={<Last world={world} shown={shown} />}>
        <p className="m-0">One line for the day before. Players may not bring it into an official match.</p>
        <div className="grid gap-4 sm:grid-cols-2">
          {fields.map(([key, name]) => (
            <label key={key} className="grid gap-1" htmlFor={`${id}-${key}`}><b>{name}</b>
              <input id={`${id}-${key}`} className="field" maxLength={60} value={line[key]} onChange={(e) => change({ [key]: e.target.value })} />
            </label>
          ))}
        </div>
        {!met && <label className="choice"><input type="checkbox" checked={line.leftOpen} onChange={(e) => change({ leftOpen: e.target.checked })} />These arrows do not match an answer you marked. Leave this open on purpose.</label>}
        <Fault why={fault} />
        <div className="flex flex-wrap gap-2"><button className="button" disabled={busy}>Make the card</button><button type="button" className="toggle" onClick={onBack}>Go back</button></div>
      </Beside>
    </form>
  )
}
