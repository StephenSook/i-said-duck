import { describe } from '../map/describe.ts'
import { instruction, ourTurret, perspective } from '../us.ts'
import type { Goal, HabitEarly, View } from '@duck/contracts'
import { lazy, Suspense, useCallback, useId, useLayoutEffect, useRef, useState, useSyncExternalStore } from 'react'
import { Link } from 'react-router'
import { approval, madeUp, type Content } from '../content.ts'
import { keep, kept } from '../local/keep.ts'
import { spotName } from '../local/lines.ts'
import { recordingsForScene, runLabel } from '../local/recorded.ts'
import { closest } from '../local/words.ts'
import { Opening } from '../reveal/Opening.tsx'
import { selected } from '../source/index.ts'
import { Poster } from '../ui/Poster.tsx'
import { firstWords, PickGoals, useSentence } from '../ui/Sentence.tsx'
import { Shell } from '../ui/Shell.tsx'
import { Title } from '../ui/Title.tsx'
import { useStill } from '../ui/motion.ts'
import { GOALS, nice, readable } from '../ui/words.ts'

const IdleDemo = lazy(() => import('../reveal/IdleDemo.tsx').catch(() => ({
  default: ({ open }: { open?: boolean }) => open ? <p role="alert">The example could not load. Reload to try again.</p> : <></>,
})))

// Match the displayed order when the phone puts the main action below the map.
const tall = () => matchMedia([
  '(width < 390px) and (height >= 900px)',
  '(390px <= width < 480px) and (height >= 840px)',
  '(480px <= width < 780px) and (height >= 970px)',
  '(780px <= width < 1024px) and (height >= 1140px)',
].join(', '))
function watchSize(tell: () => void) {
  const size = tall()
  size.addEventListener('change', tell)
  return () => size.removeEventListener('change', tell)
}

const filters = [
  ['map', 'Map', 'max-[390px]:hidden'],
  ['team', 'Opponent', 'max-[390px]:flex max-[390px]:flex-wrap max-[390px]:items-center max-[390px]:gap-2'],
  ['side', 'Side', '@max-[28rem]:hidden'],
  ['ability', 'Ability', '@max-[28rem]:hidden'],
] as const

export function RoundFilters({ content = madeUp, habit, onHabit, waiting }: {
  content?: Content
  habit: HabitEarly; onHabit: (id: string) => void; waiting: boolean
}) {
  const ready = content.habits.filter(h => content.scenes.some(s => s.habitId === h.id))
  return <div role="group" aria-label="Round filters" className="@container order-2 flex flex-wrap gap-2 text-base lg:order-none">
    {filters.map(([field, label, layout]) => {
      // Each option opens a playable round. Keep the current round for shared values.
      const choices = new Map(ready.map(h => [h[field], h.id]))
      choices.set(habit[field], habit.id)
      const fixed = choices.size === 1
      return <label key={field} className={`grid min-w-0 flex-auto ${layout}`}>
        <b>{label}</b>
        <select className={fixed ? 'min-h-12 appearance-none rounded-xl bg-paper px-2 font-extrabold text-ink opacity-100' : 'pick min-w-0 flex-auto'}
          value={habit.id} disabled={waiting || fixed} onChange={e => onHabit(e.target.value)}>
          {[...choices].map(([name, id]) => <option key={id} value={id}>{field === 'team' ? name : nice(name)}</option>)}
        </select>
      </label>
    })}
  </div>
}

/** The first page: the coach, her sentence, and the map she means. */
export function Start({ content, passing, onPass, slot, view, onHabit, onGo, fault, waiting }: { content: Content; passing: boolean; onPass: (passing: boolean) => void; slot: string; view: Extract<View, { phase: 'writing' }>; onHabit: (id: string) => void; onGo: (wording: string, goals: Goal[]) => void; fault: string | null; waiting: boolean }) {
  const { world } = content
  const id = useId()
  const editor = useRef<HTMLTextAreaElement>(null)
  const editButton = useRef<HTMLButtonElement>(null)
  const still = useStill()
  const [opens, setOpens] = useState(() => !still && !kept('duck-opened', true))
  const us = view.habit.id === ourTurret
  const first = us ? instruction : firstWords(view.habit)
  const { text, typed, setText, picked, setPicked, saved } = useSentence(slot, first)
  const [edit, setEdit] = useState(us || text !== first || picked.length !== 1 || picked[0] !== 0)
  // The pressed button goes away with its view, so the next key must already belong to what took its place.
  const turned = useRef(false)
  const turn = (to: boolean) => { turned.current = true; setEdit(to) }
  useLayoutEffect(() => {
    if (turned.current) (edit ? editor.current : editButton.current)?.focus()
    turned.current = false
  }, [edit])
  // A new size can move the main button. If the keyboard was on it, the keyboard goes with it.
  const main = useRef<HTMLButtonElement>(null)
  const trigger = useRef<HTMLButtonElement>(null)
  const [example, setExample] = useState(false)
  const held = useRef(false)
  const resized = useCallback((tell: () => void) => watchSize(() => {
    held.current = !!main.current && document.activeElement === main.current
    tell()
  }), [])
  const afterMap = useSyncExternalStore(resized, () => tall().matches, () => false) && !edit
  useLayoutEffect(() => {
    if (held.current) main.current?.focus({ preventScroll: true })
    held.current = false
  })
  const draw = <button ref={main} className="button main-button" aria-disabled={waiting}>{waiting ? 'One moment' : 'Draw what you would do'}</button>
  const canPlay = world.name === madeUp.world.name && !waiting && !passing && !edit && !typed
  const play = canPlay && <button type="button" ref={trigger} className="toggle max-sm:px-3 max-sm:text-base" aria-haspopup="dialog"
    onClick={() => setExample(true)}>Play the example</button>
  const { habit, notes } = view
  const rounds = selected?.opening?.habitId === habit.id ? selected.opening.rounds : []
  const note = readable(notes.text)
  const runs = edit && !us && !passing ? recordingsForScene(content, view.scene.id) : []
  const exact = runs.find(r => r.wording === text.trim())
  const near = !exact && closest(text, runs)
  // End the title and map together, leaving the event for the control that was pressed.
  useLayoutEffect(() => {
    keep('duck-opened', true)
    if (!opens) return
    const end = () => setOpens(false)
    const events = ['pointerdown', 'keydown', 'scroll', 'wheel'] as const
    for (const event of events) addEventListener(event, end, { passive: true, capture: true })
    return () => { for (const event of events) removeEventListener(event, end, true) }
  }, [opens])
  return (
    <Shell tone="sun" title={us ? "Coach the attackers" : "I Said Duck"} loops above={<Link to="/story" className="inline-flex min-h-12 items-center text-lg font-black">New here? See the story</Link>}>
      {canPlay && <Suspense fallback={null}><IdleDemo open={example} onClose={tryIt => {
        setExample(false)
        const target = tryIt ? main : trigger
        target.current?.focus()
      }} /></Suspense>}
      <div className={`start ${opens ? 'opens' : ''}`}>
        <Poster title={<>
          <Title lines={us ? ['Coach the', 'attackers'] : ['Same words.', 'Five', 'ways.']} size={us ? 'lg' : 'xl'} stack="narrow"
            className="max-[390px]:[--cap:24px] min-[390px]:max-sm:[--cap:36px]" />
          {!us && <p className="start-about">For VALORANT coaches. Say one sentence. Five players draw their moves. How many plans do you see?</p>}
        </>} coach={edit ? 'rewrites' : 'says'}>
          <form className="start-in max-lg:gap-2 max-[480px]:gap-1" onKeyDown={e => {
            if (e.key === 'Escape' && edit && !us && !waiting) {
              turn(false)
            }
          }} data-edit={edit} onSubmit={(e) => { e.preventDefault(); if (!waiting) onGo(text, picked.map((i) => GOALS[i]!.goal)) }}>
            <div className="start-say">
              {edit ? (
                <>
                  <label className="grid gap-1" htmlFor={`${id}-w`}><b>{us ? 'What should the attackers do?' : 'Your sentence'}</b>
                    <textarea ref={editor} id={`${id}-w`} className="field" rows={us ? 2 : 3} maxLength={200} disabled={waiting} value={text} onChange={(e) => setText(e.target.value)} />
                  </label>
                  {us ? <>
                    <p className="m-0 font-bold">{perspective(!passing)}</p>
                    <label className="choice"><input type="checkbox" checked={passing} disabled={waiting} onChange={e => onPass(e.target.checked)} />Pass between five players</label>
                  </> : exact ? <p className="m-0 text-base" role="status">{runLabel(exact)} Draw one arrow or skip.</p>
                    : near
                    ? <p className="typed m-0">Is this what you mean? "{near.wording}" <button type="button" className="toggle" disabled={waiting} onClick={() => { setText(near.wording); editor.current?.focus() }}>Yes, use it</button></p>
                    : <p className="m-0 text-base">Nobody has answered this yet. You draw all five arrows.</p>}
                  <PickGoals disabled={waiting} picked={picked} onChange={setPicked} />
                </>
              ) : <p className="sentence typed max-sm:text-xl max-sm:leading-tight"><small>The coach says</small>"{text}"</p>}
              <p className="note">{note}</p>
              {us && <p className="m-0 text-base">{approval(content.scenes.find(s => s.scene.id === view.scene.id))}</p>}
              {fault && <p className="fault m-0" role="alert">{fault}</p>}
              {!saved && <p className="fault m-0" role="status">Not saved. If this page closes, your sentence is gone.</p>}
              {!afterMap && draw}
            </div>
            <div className={edit ? 'start-side [&_[data-opening]]:order-2'
              : 'start-side gap-2 max-sm:[&_.map]:max-h-[max(130px,22svh)] sm:[&_.map]:max-h-[max(220px,36svh)] lg:[&_.map]:max-h-[max(180px,min(36svh,calc(100svh-528px)))]'}>
              {!us && <RoundFilters content={content} habit={habit} onHabit={onHabit} waiting={waiting} />}
              <Opening world={world} scene={view.scene} habit={habit} spot={notes.spot} play={opens && !still} rounds={rounds}
                label={rounds.length ? `The spot is near ${spotName(notes.spot, world.places)}.` : describe(world, view.scene, notes.spot)} />
              {!edit && <div className="order-3 flex flex-wrap items-center gap-2">
                <button type="button" className="toggle max-sm:px-3 max-sm:text-base" disabled={waiting} ref={editButton} onClick={() => turn(true)}>Use my words</button>
                {play}
              </div>}
            </div>
            {afterMap && draw}
          </form>
        </Poster>
      </div>
    </Shell>
  )
}
