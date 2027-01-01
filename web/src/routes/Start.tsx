import extra from '../../../content/made-up/season/choices.json'
import { describe, spotName } from '../map/describe.ts'
import { oldSetup, openingFor } from '../local/opening.ts'
import { ourTurret, perspective } from '../us.ts'
import type { Goal, HabitEarly, View } from '@duck/contracts'
import { lazy, Suspense, useCallback, useContext, useId, useLayoutEffect, useRef, useState, useSyncExternalStore } from 'react'
import { Link } from 'react-router'
import { approval, madeUp, headers, type Content } from '../content.ts'
import { keep, kept } from '../local/keep.ts'
import { Opening } from '../reveal/Opening.tsx'
import { selected } from '../source/index.ts'
import { Poster } from '../ui/Poster.tsx'
import { firstWords, PickGoals, useSentence } from '../ui/Sentence.tsx'
import { ExampleAnswers, SourceTag } from '../ui/SourceTag.tsx'
import { StepShell } from '../ui/StepShell.tsx'
import { Title } from '../ui/Title.tsx'
import { useStill } from '../ui/motion.ts'
import { GOALS, nice, readable } from '../ui/words.ts'

const unavailable = () => <p role="alert">Recordings did not load. Reload to try again.</p>
const RecordingLinks = lazy(() => import('../local/RecordingLinks.tsx').catch(() => ({ default: unavailable })))
// The demo starts after 60 quiet seconds. The step somebody is waiting for comes down the line first.
const IdleDemo = lazy(() => import('./Steps.tsx').catch(() => null).then(() => import('../reveal/IdleDemo.tsx')).catch(() => ({
  default: ({ open }: { open?: boolean }) => open ? <p role="alert">The example could not load. Reload to try again.</p> : <></>,
})))

// Match the displayed order when the phone puts the main action below the map.
const tall = () => matchMedia([
  '(width < 390px) and (height >= 900px)',
  '(390px <= width < 480px) and (height >= 840px)',
  '(480px <= width < 780px) and (height >= 970px)',
  '(780px <= width < 1024px) and (height >= 1140px)',
].join(', '))

const filters = [['map', 'Map'], ['side', 'Side'], ['ability', 'Ability'], ['team', 'Opponent']] as const
type Choice = { id: string; map: string; team: string; side: string; ability: string }
const playable = (c: Content) => c.habits.filter(h => c.scenes.some(s => s.habitId === h.id))
const choicesForSeason = selected ? selected.examples.flatMap(playable) : [...playable(madeUp), ...extra.choices]

export function RoundFilters({ content, habit, onHabit, waiting }: {
  content?: Content
  habit: HabitEarly; onHabit: (id: string) => void; waiting: boolean
}) {
  const [open, setOpen] = useState(false)
  const ready = content ? playable(content) : choicesForSeason
  const score = (h: Choice) => filters.filter(([key]) => h[key] === habit[key]).length
  return <div role="group" aria-label="Round filters" className="order-2 flex flex-wrap items-end gap-2 text-base lg:order-none">
    <button type="button" className="toggle min-w-24 flex-1 px-2 text-sm sm:hidden" aria-expanded={open}
      onClick={() => setOpen(!open)}>Change the round</button>
    {filters.map(([field, label]) => {
      const choices = new Map<string, Choice>()
      for (const h of ready) {
        const best = choices.get(h[field])
        if (!best || score(h) > score(best)) choices.set(h[field], h)
      }
      choices.set(habit[field], habit)
      const hide = !open && field !== 'team' ? 'max-sm:hidden' : ''
      return <label key={field} className={`grid min-w-0 flex-auto ${hide}`}>
        <b className={open ? '' : 'max-[390px]:hidden'}>{label}</b>
        <select aria-label={label} className="pick min-w-0 lg:pl-1 lg:pr-6 lg:text-sm" value={habit.id} aria-disabled={waiting} onChange={e => !waiting && onHabit(e.target.value)}>
          {[...choices].map(([value, h]) => <option key={value} value={h.id}>{field === 'team' ? value : nice(value)}</option>)}
        </select>
      </label>
    })}
    <span className="sr-only" role="status">{filters.map(([key]) => nice(habit[key])).join(', ')}</span>
  </div>
}

/** The first page: the coach, her sentence, and the map she means. */
export function Start({ children, stepSaved = true, content, passing, onPass, slot, view, onHabit, onGo, fault, waiting, retry }: { children?: React.ReactNode; stepSaved?: boolean; content: Content; passing: boolean; onPass: (passing: boolean) => void; slot: string; view: Extract<View, { phase: 'writing' }>; onHabit: (id: string) => void; onGo: (wording: string, goals: Goal[]) => void; fault: string | null; waiting: boolean; retry?: boolean }) {
  const tour = useContext(ExampleAnswers)
  const { world } = content
  const id = useId()
  const editor = useRef<HTMLTextAreaElement>(null)
  const editButton = useRef<HTMLButtonElement>(null)
  const still = useStill()
  const [opens, setOpens] = useState(() => !tour && !still && !kept('duck-opened', true))
  const us = view.habit.id === ourTurret
  const { pair, index } = tour ? { index: 0, pair: undefined } : openingFor(view.scene.id)
  const first = pair?.words ?? firstWords(view.habit)
  const { text, typed, setText, picked, setPicked, saved } = useSentence(tour ? '' : slot, first, index)
  const suggested = picked.length === 1 && picked[0] === index
  const [editing, setEdit] = useState(text !== first || !suggested)
  const edit = us || editing
  // The direct "Play as the attackers" link has its own form. Keep the filters when arriving here by a pick.
  const [showFilters] = useState(!us)
  // The pressed button goes away with its view, so the next key must already belong to what took its place.
  const turned = useRef(false)
  const turn = (to: boolean) => { turned.current = true; setEdit(to) }
  useLayoutEffect(() => {
    if (turned.current) (edit ? editor.current : editButton.current)?.focus()
    turned.current = false
  }, [edit])
  // Keep the buttons together in tab order. A resize can replace all three nodes.
  const main = useRef<HTMLButtonElement>(null)
  const trigger = useRef<HTMLButtonElement>(null)
  const [example, setExample] = useState(false)
  const held = useRef<typeof main | undefined>(undefined)
  const resized = useCallback((tell: () => void) => {
    const size = tall()
    const move = () => {
      held.current = [main, trigger, editButton].find(button => button.current === document.activeElement)
      tell()
    }
    size.addEventListener('change', move)
    return () => size.removeEventListener('change', move)
  }, [])
  const afterMap = useSyncExternalStore(resized, () => tall().matches, () => false) && !edit
  useLayoutEffect(() => {
    held.current?.current?.focus({ preventScroll: true })
    held.current = undefined
  })
  const draw = <button ref={main} className="button main-button" aria-disabled={waiting}>{waiting ? 'One moment' : 'Draw what you would do'}</button>
  const canPlay = !tour && index === 0 && world.name === madeUp.world.name && !waiting && !passing && !edit && !typed
  const more = !edit && <div className="order-7 flex flex-wrap items-center gap-2">
    {canPlay && <button type="button" ref={trigger} className="toggle max-sm:px-3 max-sm:text-base" aria-haspopup="dialog"
      onClick={() => setExample(true)}>Play the example</button>}
    <button type="button" className="toggle max-sm:px-3 max-sm:text-base" disabled={waiting} ref={editButton} onClick={() => turn(true)}>Use my words</button>
  </div>
  const { habit, notes } = view
  const rounds = content === selected?.content && selected?.opening?.habitId === habit.id ? selected.opening.rounds : []
  const old = content.habits.some(h => h.id === habit.id && oldSetup(h))
  const setup = <p className="note">
    {readable(notes.text.replace(/\. \d+ patches,.*/, '.'))}{old && <b> This note may be out of date.</b>}
    {suggested && pair?.why && ' ' + pair.why} <SourceTag from="counted" madeUp={view.scene.madeUp} />
  </p>
  // End the title and map together, leaving the event for the control that was pressed.
  useLayoutEffect(() => {
    if (!tour) keep('duck-opened', true)
    if (!opens) return
    const end = () => setOpens(false)
    const events = ['pointerdown', 'keydown', 'scroll', 'wheel'] as const
    for (const event of events) addEventListener(event, end, { passive: true, capture: true })
    return () => { for (const event of events) removeEventListener(event, end, true) }
  }, [opens, tour])
  return (
    <StepShell saved={stepSaved} tone="sun" title={us ? "Coach the attackers" : "I Said Duck"} loops above={<>
      <Link to="/story" className="inline-flex min-h-12 items-center text-lg font-black">New here? See the story</Link>
      {!tour && !passing && <Link to="/#tour" className="inline-flex min-h-12 items-center text-lg font-black">Watch the whole round (1 minute)</Link>}
      {!tour && !passing && selected?.data.ownTeam && <Link to="/habits?view=us" className="inline-flex min-h-12 items-center text-lg font-black">What {selected.data.ownTeam} does</Link>}
    </>}>
      {canPlay && <Suspense fallback={null}><IdleDemo content={content} sceneId={view.scene.id} open={example} onClose={tryIt => {
        setExample(false)
        const target = tryIt ? main : trigger
        target.current?.focus()
      }} /></Suspense>}
      <div className={`start ${opens ? 'opens' : ''}`}>
        <Poster title={<>
          <Title lines={us ? ['Coach the', 'attackers'] : ['Same words.', 'Five', 'ways.']} size={us ? 'lg' : 'xl'} stack="narrow"
            className="max-[390px]:[--cap:24px] min-[390px]:max-sm:[--cap:36px]" />
          {!us && !edit && <p className="start-about">For VALORANT coaches. Say one sentence. Five players draw their moves. How many plans do you see?</p>}
        </>} coach={edit ? 'rewrites' : 'says'}>
          <form className="start-in max-lg:gap-2 max-[480px]:gap-1" onKeyDown={e => {
            if (e.key === 'Escape' && edit && !us && !waiting) {
              turn(false)
            }
          }} data-edit={edit} onSubmit={(e) => { e.preventDefault(); if (!waiting) onGo(text, picked.map((i) => GOALS[i]!.goal)) }}>
            <div className="start-say">
              {old && edit && setup}
              {edit ? (
                <>
                  <label className="grid gap-1" htmlFor={`${id}-w`}><b>{us ? 'What should the attackers do?' : 'Your sentence'}</b>
                    <textarea ref={editor} id={`${id}-w`} className="field" rows={us ? 2 : 3} maxLength={200} disabled={waiting} value={text} onChange={(e) => setText(e.target.value)} />
                  </label>
                  {us ? <>
                    <p className="m-0 font-bold">{perspective(!passing)}</p>
                    <label className="choice"><input type="checkbox" checked={passing} disabled={waiting} onChange={e => onPass(e.target.checked)} />Pass between five players</label>
                  </> : <Suspense fallback={<div className="min-h-12" />}><RecordingLinks key={text} editor={{ content, sceneId: passing ? null : view.scene.id, text, setText, field: `${id}-w`, busy: waiting }} /></Suspense>}
                  <PickGoals disabled={waiting} picked={picked} onChange={setPicked} />
                </>
              ) : <p className="sentence typed max-sm:text-xl max-sm:leading-tight"><small>The coach says</small>"{text}"</p>}
              {(!old || !edit) && setup}
              {us && <p className="m-0 text-base">{approval(content.scenes.find(s => s.scene.id === view.scene.id))}</p>}
              {fault && <div className="fault">
                <p className="m-0" role="alert">{fault}</p>
                {retry && <button type="submit" className="button mt-2" aria-disabled={waiting}>{waiting ? 'One moment' : 'Try again'}</button>}
              </div>}
              {stepSaved && !saved && <p className="fault m-0" role="status">Not saved. If this page closes, your sentence is gone.</p>}
              {!afterMap && draw}
            </div>
            <div className={edit ? 'start-side [&_[data-opening]]:order-2'
              : 'start-side gap-2 max-sm:[&_.map]:max-h-[max(130px,22svh)] sm:[&_.map]:max-h-[max(220px,36svh)] lg:[&_.map]:max-h-[max(180px,min(36svh,calc(100svh-528px)))]'}>
              {!afterMap && more}
              {showFilters && <RoundFilters content={tour || content !== madeUp && content.recorded.length ? content : undefined}
                habit={habit} onHabit={onHabit} waiting={waiting} />}
              {children}
              <Opening world={world} scene={view.scene} habit={habit} spot={notes.spot} play={opens && !still} rounds={rounds}
                label={rounds.length ? `The spot is near ${spotName(notes.spot, world.places)}.` : describe(world, view.scene, notes.spot)} />
              {afterMap && draw}
              {afterMap && more}
            </div>
          </form>
        </Poster>
        {!passing && !edit && headers.length > 0 && <Suspense fallback={null}><RecordingLinks /></Suspense>}
      </div>
    </StepShell>
  )
}
