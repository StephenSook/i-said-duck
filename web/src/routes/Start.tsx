import { instruction, ourTurret, perspective } from '../us.ts'
import type { World } from '../map/route.ts'
import type { Goal, View } from '@duck/contracts'
import { useEffect, useId, useRef, useState } from 'react'
import { Link } from 'react-router'
import { madeUp } from '../content.ts'
import { closest } from '../local/words.ts'
import { Opening } from '../reveal/Opening.tsx'
import { Poster } from '../ui/Poster.tsx'
import { FIRST_WORDS, PickGoals, useSentence } from '../ui/Sentence.tsx'
import { Shell } from '../ui/Shell.tsx'
import { Title } from '../ui/Title.tsx'
import { firstTime } from '../ui/loops.ts'
import { GOALS, readable } from '../ui/words.ts'

/** The first page: the coach, her sentence, and the map she means. */
export function Start({ world, passing, onPass, slot, view, onHabit, onGo, fault, waiting }: { world: World; passing: boolean; onPass: (passing: boolean) => void; slot: string; view: Extract<View, { phase: 'writing' }>; onHabit: (id: string) => void; onGo: (wording: string, goals: Goal[]) => void; fault: string | null; waiting: boolean }) {
  const id = useId()
  const box = useRef<HTMLDivElement>(null)
  const [opens] = useState(() => firstTime('duck-opened'))
  const us = view.habit.id === ourTurret
  const ready = madeUp.habits.filter((h) => madeUp.scenes.some((s) => s.habitId === h.id))
  const { text, setText, picked, setPicked, saved } = useSentence(slot, us ? instruction : FIRST_WORDS)
  const [edit, setEdit] = useState(us || text !== FIRST_WORDS || picked.length !== 1 || picked[0] !== 0)
  const { habit, notes } = view
  const note = readable(notes.text)
  const near = !us && edit && text !== FIRST_WORDS ? closest(text, madeUp.recorded) : null
  // The first press or key ends the opening, so it never makes anybody wait.
  useEffect(() => {
    if (!opens) return
    const end = () => box.current?.getAnimations({ subtree: true }).forEach((a) => { if (a.effect?.getTiming().iterations !== Infinity) a.finish() })
    addEventListener('pointerdown', end, { once: true, capture: true })
    addEventListener('keydown', end, { once: true, capture: true })
    return () => { removeEventListener('pointerdown', end, true); removeEventListener('keydown', end, true) }
  }, [opens])
  return (
    <Shell tone="sun" title={us ? "Coach the attackers" : "I Said Duck"} loops above={<Link to="/story" className="inline-flex min-h-12 items-center text-lg font-black">New here? See the story</Link>}>
      <div ref={box} className={`start ${opens ? 'opens' : ''}`}>
        <Poster title={<Title lines={us ? ['Coach the', 'attackers'] : ['Same words.', 'Five', 'ways.']} size={us ? 'lg' : 'xl'} stack="narrow" />} coach={edit ? 'rewrites' : 'says'}>
          <form className="start-in" data-edit={edit} onSubmit={(e) => { e.preventDefault(); if (!waiting) onGo(text, picked.map((i) => GOALS[i]!.goal)) }}>
            <div className="start-say">
              {edit ? (
                <>
                  <label className="grid gap-1" htmlFor={`${id}-w`}><b>{us ? 'What should the attackers do?' : 'Your sentence'}</b>
                    <textarea id={`${id}-w`} className="field" rows={us ? 2 : 3} maxLength={200} disabled={waiting} value={text} onChange={(e) => setText(e.target.value)} />
                  </label>
                  {us ? <>
                    <p className="m-0 font-bold">{perspective(!passing)}</p>
                    <label className="choice"><input type="checkbox" checked={passing} disabled={waiting} onChange={e => onPass(e.target.checked)} />Pass between five players</label>
                  </> : near && near.wording !== text
                    ? <p className="typed m-0" role="status">Is this what you mean? "{near.wording}" <button type="button" className="toggle" disabled={waiting} onClick={() => setText(near.wording)}>Yes, use it</button></p>
                    : <p className="m-0 text-base" role="status">Nobody has answered this yet, so you draw all five.</p>}
                  <PickGoals disabled={waiting} picked={picked} onChange={setPicked} />
                </>
              ) : <p className="sentence typed"><small>The coach says</small>"{text}"</p>}
              <p className="note">{note}</p>
              {fault && <p className="fault m-0" role="alert">{fault}</p>}
              {!saved && <p className="fault m-0" role="status">Not saved. If this page closes, your sentence is gone.</p>}
              <button className="button main-button" aria-disabled={waiting}>{waiting ? 'One moment' : 'Draw what you would do'}</button>
            </div>
            <div className="start-side">
              <Opening world={world} scene={view.scene} habit={habit} spot={notes.spot} label={note} />
              {!us && <div className="start-picks">
                <label htmlFor={`${id}-h`}><b>Opponent</b>
                  <select id={`${id}-h`} className="pick" disabled={waiting} value={habit.id} onChange={(e) => onHabit(e.target.value)}>
                    {ready.map((h) => <option key={h.id} value={h.id}>{h.team}, {h.map}</option>)}
                  </select>
                </label>
                {!edit && <button type="button" className="toggle" disabled={waiting} onClick={() => setEdit(true)}>Use my words</button>}
              </div>}
            </div>
          </form>
        </Poster>
      </div>
    </Shell>
  )
}
