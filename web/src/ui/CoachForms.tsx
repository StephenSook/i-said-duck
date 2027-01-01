// The coach writes here: the first sentence, the new sentence, and the last line. The same forms serve one person alone and a full room.
import type { Content } from '../content.ts'
import { RecordingChoice } from '../local/RecordingChoice.tsx'
import { openingFor } from '../local/opening.ts'
import { ourTurret } from '../us.ts'
import type { Card, Goal, Shown } from '@duck/contracts'
import { useId, useLayoutEffect, useRef, useState, type FormEvent, type ReactNode } from 'react'
import { assignedSeat, cardJob, clearedSeats, goalResult, teamPlans } from '../local/lines.ts'
import { SEATS, type LocalShown } from '../local/room.ts'
import { keep, kept, unsaved } from '../local/keep.ts'
import type { World } from '../map/route.ts'
import { FeelLine, Paths } from '../reveal/Paths.tsx'
import { Picture } from '../reveal/Picture.tsx'
import { Reworded, RoundsSoFar } from '../reveal/Compare.tsx'
import { changeLine, changes, diffWords } from '../reveal/diff.ts'
import { summary } from '../reveal/say.ts'
import { DraftWarning } from './StepShell.tsx'
import { Poster } from './Poster.tsx'
import { firstWords, PickGoals, useKept, useSentence } from './Sentence.tsx'
import { PickedBecause } from './SourceTag.tsx'
import { Title } from './Title.tsx'
import { CARD_USE, GOALS, goalsUsed } from './words.ts'

export const HINT = 'Say who. Say when. Say what to do if it changes.'
const Fault = ({ why }: { why: string | null }) => why && <p className="fault m-0" role="alert">{why}</p>

const NotSaved = ({ saved, what = 'sentence' }: { saved: boolean; what?: string }) => !saved && <DraftWarning>Not saved. If this page closes, your {what} is gone.</DraftWarning>

export function FirstWords({ runs, slot, sceneId, example: fallback, filled, fault, busy, review, onGo }: { review?: ReactNode; runs?: Content['recorded']; slot: string; sceneId: string; example: string; filled: boolean; fault: string | null; busy: boolean; onGo: (wording: string, goals: Goal[]) => void }) {
  const id = useId()
  const { pair, index } = openingFor(sceneId)
  const example = pair?.words ?? fallback
  const { text, setText, picked, setPicked, saved } = useSentence(slot, filled ? example : '', index)
  return (
    <form className="grid gap-4" onSubmit={(e) => { e.preventDefault(); if (!busy && !review) onGo(text, picked.map((i) => GOALS[i]!.goal)) }}>
      <label className="grid gap-1" htmlFor={id}><b>One sentence for tomorrow</b>
        <textarea id={id} className="field" disabled={busy} rows={2} maxLength={200} value={text} placeholder={HINT} onChange={(e) => setText(e.target.value)} />
      </label>
      {!text && <button type="button" disabled={busy} className="toggle justify-self-start" onClick={() => { setText(example); document.getElementById(id)?.focus() }}>Use an example</button>}
      {!!runs?.length && !!text.trim() && <RecordingChoice key={text} runs={runs} text={text} setText={setText} field={id} busy={busy} />}
      <PickGoals disabled={busy} picked={picked} onChange={setPicked} />
      {pair?.why && picked.length === 1 && picked[0] === index && <p className="m-0">{pair.why}</p>}
      <Fault why={fault} /><NotSaved saved={saved} />
      {review}
      <button className="button justify-self-start" disabled={!!review} aria-disabled={busy || undefined}>Lock the words and send them</button>
    </form>
  )
}

/** What you write, with the last round next to it where there is room. A small screen never draws that second map. */
function Beside({ last, children }: { last: ReactNode; children: ReactNode }) {
  const box = useRef<HTMLDivElement>(null)
  const [wide, setWide] = useState(false)
  useLayoutEffect(() => {
    const el = box.current!
    const measure = () => setWide(el.clientWidth >= 44 * parseFloat(getComputedStyle(document.documentElement).fontSize))
    measure()
    const watch = new ResizeObserver(measure)
    watch.observe(el)
    return () => watch.disconnect()
  }, [])
  return <div ref={box} className="beside" data-wide={wide}><div className="grid gap-3">{children}</div>{wide && <div className="grid gap-3">{last}</div>}</div>
}
/** The round you are writing about, next to what you write. */
const Last = ({ world, shown }: { world: World; shown: Shown }) => (
  <>
    <p className="typed m-0 text-xl font-extrabold">"{shown.wording}"</p>
    <div aria-hidden="true"><Picture world={world} shown={shown} /></div>
    <PickedBecause sceneId={shown.scene.id} />
    <p className="m-0">{summary(shown)}</p>
  </>
)

function rewords(shown: LocalShown) {
  const { habit, reading, answers } = shown
  const clears = clearedSeats(shown)
  const thing = habit.ability.toLowerCase()
  const rank = (a: Shown['reading']['arrivals'][number]) =>
    clears.includes(a.seat) ? 0 : reading.usedAbility.includes(a.seat) ? 1 : answers.some(x => x.seat === a.seat && x.stamp) ? 2 : 3
  const who = shown.coachReading === 'unsure' ? [] : reading.arrivals.filter(a => a.at !== null || rank(a) < 3)
    .sort((a, b) => rank(a) - rank(b) || (a.at ?? Infinity) - (b.at ?? Infinity) || a.seat - b.seat)
    .map(({ seat }) => ({ seat, words: `Seat ${seat}, clear the ${thing} before we go in.` }))
  return { who, when: `Somebody clear the ${thing} right away.` }
}

export function NewWords({ runs, recorded, world, slot, old, rounds, fault, busy, review, onGo, onBack, children }: {
  review?: ReactNode
  onBack?: () => void
  recorded?: { wording: string; sceneId: string }[]
  runs?: Content['recorded']; world: World; slot: string; old: Shown; rounds: Shown[]; fault: string | null; busy: boolean; onGo: (wording: string) => void; children?: ReactNode
}) {
  const id = useId()
  const ready = old.habit.id !== ourTurret && old.wording === firstWords(old.habit) ? rewords(old) : null
  const tried = recorded?.map(r => r.wording)
  const repeat = recorded?.some(r => r.sceneId === old.scene.id)
  const who = ready?.who.find(o => tried?.includes(o.words)) ?? ready?.who[0]
  const [text, setText, saved] = useKept(slot, tried?.[0] ?? who?.words ?? ready?.when ?? old.wording)
  const selected = ready?.who.some(o => o.words === text)
  const choices = new Map<string, string>()
  if (ready) choices.set(ready.when, 'Say when.')
  choices.set(old.wording, 'Same words again.')
  for (const words of tried ?? []) {
    if (!choices.has(words) && !ready?.who.some(o => o.words === words))
      choices.set(words, /^Seat [1-5],/.test(words) ? 'Say who.' : '')
  }
  const label = (say: string, words: string) => tried?.includes(words) ? (say + ' They tried this.').trim() : say
  const pieces = diffWords(old.wording, text)
  const submit = (e: FormEvent) => { e.preventDefault(); if (!busy && !review) onGo(text) }
  return (
    <form className="contents" onSubmit={submit}><Poster form coach="rewrites" title={<Title lines={['Change', 'the words']} />} below={rounds.length > 1 && <RoundsSoFar rounds={rounds} />}>
      <Beside last={<Last world={world} shown={old} />}>
        <FeelLine shown={old} />
        <Paths world={world} shown={old} />
        <p className="only-narrow m-0">{summary(old)}</p>
        <fieldset disabled={busy} className="m-0 grid gap-2 border-0 p-0"><legend className="sr-only">{ready ? 'Try one of these, or write your own' : 'Write your own, or send the same words'}</legend>
          {ready && who && <div className={tried ? 'grid gap-3 sm:flex sm:flex-wrap sm:items-center' : 'flex flex-wrap items-center gap-3'}>
            <label className="choice"><input type="radio" name={id} checked={selected} onChange={() => setText(who.words)} /><b>Say who</b></label>
            <select className="pick" aria-label="Seat to name" value={selected ? text : ''} onChange={e => setText(e.target.value)}>
              <option value="" disabled>Pick a seat</option>
              {ready.who.map(o => <option key={o.seat} value={o.words}>Seat {o.seat}{tried?.includes(o.words) && '. They tried this.'}</option>)}
            </select>
          </div>}
          {[...choices].map(([words, say]) => (
            <label key={words} className="choice"><input type="radio" name={id} checked={text === words} onChange={() => setText(words)} /><span className="typed"><b>{label(say, words)}</b> "{words}"</span></label>
          ))}
        </fieldset>
        <label className="grid gap-1" htmlFor={`${id}-w`}><b>New sentence</b>
          <textarea id={`${id}-w`} className="field" disabled={busy} rows={2} maxLength={200} value={text} onChange={(e) => setText(e.target.value)} />
        </label>
        <div className={tried ? 'grid gap-1 max-md:order-last' : 'grid gap-1'}>
          <p className="typed m-0">{changes(pieces) > 0 && <><Reworded pieces={pieces} />{' '}</>}<b>{changeLine(pieces)}</b></p>
        </div>
        {tried ? <p role="status" className="m-0 text-base max-md:min-h-12">{tried.includes(text.trim()) ? 'Draw one arrow or skip.' : 'Nobody has answered this yet.'}</p>
          : runs?.length && text.trim()
          ? <RecordingChoice key={text} runs={runs} text={text} setText={setText} field={`${id}-w`} busy={busy} />
          : <p className="m-0">{HINT}</p>}
        {children}
        <Fault why={fault} /><NotSaved saved={saved} />
        {onBack && <button type="button" className="toggle justify-self-start" disabled={busy} onClick={onBack}>Go back</button>}
        {review}
        <div className="retry"><button className="button" disabled={!!review} aria-disabled={busy || undefined}>{repeat ? 'Try these words' : 'Try it on a similar round'}</button></div>
      </Beside>
    </Poster></form>
  )
}

export type Line = Pick<Card, 'who' | 'withWhat' | 'when' | 'skipIf' | 'leftOpen'>

export const FINISH = 'Finish with these words'

export function suggestedLine(shown: LocalShown): Line {
  const { team, status } = goalResult(shown)
  const clears = clearedSeats(shown)
  if (team) return { who: '', withWhat: 'a drone', when: 'when we go in', skipIf: 'they move it', leftOpen: false }
  return {
    who: status === 'met' && clears.length === 1 ? `Seat ${clears[0]}` : '',
    withWhat: 'a drone', when: 'before anyone goes in', skipIf: 'you see it is not there', leftOpen: false,
  }
}

function lastStep(shown: LocalShown, recorded = false) {
  const result = goalResult(shown)
  return { ...result, canAssign: result.canAssign && !(recorded && result.status === 'uncertain') }
}

export function lastAction(shown: LocalShown, recorded = false) {
  return shown.habit.id === ourTurret || lastStep(shown, recorded).canAssign ? 'Write the last line' : FINISH
}

export function LastLine({ world, slot, shown, redo, recorded, fault, busy, onGo, onBack }: { world: World; slot: string; shown: LocalShown; redo?: Line; recorded?: boolean; fault: string | null; busy: boolean; onGo: (line: Line) => void; onBack: () => void }) {
  const id = useId()
  const { status: result, reason, canAssign, team } = lastStep(shown, recorded)
  const uncertain = result === 'uncertain'
  const lineSlot = shown.coachReading ? slot + '-coach-' + JSON.stringify(shown.coachReading) : redo ? slot + '-redo' : slot
  const pickSlot = lineSlot + '-pick'
  function readLine(): Line {
    const old = (slot ? kept<Line>(lineSlot) : null) ?? redo
    if (shown.habit.id === ourTurret) return {
      who: '', withWhat: typeof old?.withWhat === 'string' ? old.withWhat.slice(0, 120) : '', when: '', skipIf: '', leftOpen: false,
    }
    if (!canAssign && !redo) return { who: '', withWhat: '', when: '', skipIf: '', leftOpen: old?.leftOpen === true }
    if (old && [old.who, old.withWhat, old.when, old.skipIf].every(s => typeof s === 'string' && s.length <= 60)) {
      return { who: old.who, withWhat: old.withWhat, when: old.when, skipIf: old.skipIf, leftOpen: result !== 'met' && old.leftOpen === true }
    }
    return suggestedLine(shown)
  }
  // Another tab can change or undo the reading while this form stays open.
  const readDraft = () => ({ slot: lineSlot, line: readLine(), pick: !!slot && kept(pickSlot) === true })
  const [draft, setDraft] = useState(readDraft)
  const { line, pick } = draft.slot === lineSlot ? draft : readDraft()
  const change = (more: Partial<Line>) => {
    if (busy) return
    const next = { ...line, ...more }
    setDraft({ slot: lineSlot, line: next, pick })
    if (slot) keep(lineSlot, next)
  }
  const warning = <NotSaved saved={!unsaved(lineSlot) && !unsaved(pickSlot)} what="edit" />
  const seat = assignedSeat(line.who)
  const chooseSeat = (
    <label key="who" className="grid gap-1"><b>Which seat?</b>
      <select className="pick" required disabled={busy || line.leftOpen} value={seat ? `Seat ${seat}` : ''} onChange={(e) => change({ who: e.target.value })}>
        <option value="" disabled>Choose one seat</option>
        {SEATS.map(n => <option key={n}>Seat {n}</option>)}
      </select>
    </label>
  )
  const defence = shown.habit.id === ourTurret
  const submit = (e: FormEvent) => {
    e.preventDefault()
    if (!busy) onGo(defence ? line : { ...line, ...cardJob(team, line, pick) })
  }
  const actions = <div className="flex flex-wrap gap-2">
    <button className="button" aria-disabled={busy || undefined}>Make the card</button>
    <button type="button" className="toggle" disabled={busy} onClick={onBack}>Go back</button>
  </div>
  if (defence) return (
    <form className="contents" onSubmit={submit}>
      <Poster form coach="listens" title={<Title lines={['Back on', 'defence']} />}>
        <Beside last={<Last world={world} shown={shown} />}>
          <label className="grid gap-2"><b>What will we change on defence?</b>
            <textarea className="field" rows={3} required maxLength={120} readOnly={busy} value={line.withWhat}
              placeholder="Try a different spot or time for our turret." onChange={e => change({ withWhat: e.target.value })} />
          </label>
          <Fault why={fault} />{warning}
          {actions}
        </Beside>
      </Poster>
    </form>
  )
  const together = team && !pick
  const fields = together ? [['when', 'When?'], ['skipIf', 'Change this if']] as const
    : [['who', 'Who checks it?'], ['withWhat', 'With what?'], ['when', 'When?'], ['skipIf', 'Skip it if']] as const
  return (
    <form className="contents" onSubmit={submit}><Poster form coach="listens" title={<Title lines={canAssign ? ['The last', 'line'] : ['Finish', 'with these', 'words']} />}>
      <Beside last={<Last world={world} shown={shown} />}>
        {recorded && <p className="m-0">{goalsUsed(shown.goals)}</p>}
        <FeelLine shown={shown} />
        <Paths world={world} shown={shown} />
        {redo ? <p className="m-0 font-bold" role="status">The card rules changed.{canAssign && !uncertain && ' Make this card again.'}</p>
          : <p className={!canAssign || uncertain ? 'sr-only' : 'm-0'}>{CARD_USE}</p>}
        {!canAssign ? <p className="m-0"><b>{!shown.answers.length ? 'Nobody answered.' : reason ?? (uncertain ? 'Too close to call.' : 'The words left this open.')}</b> Change the words or leave the job open.</p>
          : uncertain && <p className="m-0"><b>{reason ?? 'Too close to call.'}</b> Choose who has the job or leave it open.</p>}
        {team && <>
          {together && <b>{teamPlans[team].line}.</b>}
          <label className="choice"><input type="checkbox" disabled={busy} checked={pick} onChange={e => {
            setDraft({ slot: lineSlot, line, pick: e.target.checked })
            if (slot) keep(pickSlot, e.target.checked)
          }} />Give one player the job instead</label>
        </>}
        {(canAssign || redo) && <div className="grid gap-4 sm:grid-cols-2">
          {fields.map(([key, name]) => key === 'who' && uncertain && canAssign ? chooseSeat : (
            <label key={key} className="grid gap-1" htmlFor={`${id}-${key}`}><b>{name}</b>
              <input readOnly={busy || !canAssign} id={`${id}-${key}`} className="field" maxLength={60} value={line[key]} onChange={(e) => change({ [key]: e.target.value })} />
            </label>
          ))}
        </div>}
        {canAssign && !together && !uncertain && !line.leftOpen && !seat && chooseSeat}
        {result !== 'met' && <label className="choice"><input type="checkbox" disabled={busy} required={!canAssign} checked={line.leftOpen} onChange={(e) => change({ leftOpen: e.target.checked })} />Leave this open on purpose.</label>}
        <Fault why={fault} />{warning}
        {actions}
      </Beside>
    </Poster></form>
  )
}
